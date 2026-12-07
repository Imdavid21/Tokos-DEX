/* Indenture: quantum readiness for finance and crypto. Grades come from the committed build, market values from live public feeds. */
(() => {
  const view = document.getElementById("view");
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const pct = (n) => (n == null ? '<span class="dim">n/a</span>' : `${(n * 100).toFixed(1)}%`);
  const KIND = { structural: "ok", measured: "ok", sourced: "ok", inherited: "ok", primary: "ok", secondary: "warn", proxy: "warn", assumption: "bad", default: "bad", unrated: "" };
  const chip = (t, cls) => `<span class="chip ${cls ?? KIND[t] ?? ""}">${esc(t)}</span>`;
  const gcls = (g) => (g ? "g" + g.slice(-1) : "");
  const grade = (g) => (g ? `<span class="grade ${gcls(g)}">${esc(g)}</span>` : '<span class="grade nr">Not rated</span>');
  const GC = { A: "var(--gA)", B: "var(--gB)", C: "var(--gC)", D: "var(--gD)", E: "var(--gE)" };
  const SECTOR = {};
  const SCN = ["early", "baseline", "late"];
  const PAGE = 50;
  let Q = null, REF = 2026.93, onLive = null;
  const state = { q: "", sector: "", ratedOnly: false, grade: "", evidence: "", stage: "", country: "", kind: "", scn: "baseline", sort: "exposed", dir: -1, shown: PAGE };

  // Live feeds. Market values refresh in the browser from public APIs. A failed feed keeps the last good value.
  const live = { chains: null, coins: null, stable: null, status: {}, labels: { chains: "DefiLlama chains", coins: "CoinGecko markets", stable: "DefiLlama stablecoins" } };
  const getJ = async (u) => { const c = new AbortController(), t = setTimeout(() => c.abort(), 12000); try { const r = await fetch(u, { signal: c.signal }); if (!r.ok) throw new Error(r.status); return await r.json(); } finally { clearTimeout(t); } };
  const FEEDS = [
    ["chains", 90e3, async () => { const m = {}; (await getJ("https://api.llama.fi/v2/chains")).forEach((c) => { m[c.name] = c.tvl; }); live.chains = m; }],
    ["coins", 90e3, async () => {
      const ids = [...new Set(Q.entities.map((e) => e.feed).filter((x) => x && x.startsWith("gecko:")).map((x) => x.slice(6)))], m = {};
      for (let i = 0; i < ids.length; i += 200) (await getJ(`https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&ids=${ids.slice(i, i + 200).join(",")}&per_page=250&page=1&sparkline=false`)).forEach((r) => { m[r.id] = { marketCap: r.market_cap, price: r.current_price, change24h: r.price_change_percentage_24h }; });
      live.coins = m;
    }],
    ["stable", 600e3, async () => { const m = {}; (await getJ("https://stablecoins.llama.fi/stablecoins?includePrices=false")).peggedAssets.forEach((a) => { m[a.id] = a.circulating?.peggedUSD; }); live.stable = m; }],
  ];
  const runFeed = async ([id, , fn]) => { try { await fn(); live.status[id] = { ok: true, at: Date.now() }; } catch (e) { live.status[id] = { ok: false, at: live.status[id]?.at ?? 0, err: String(e.message || e) }; } };
  const refreshAll = async () => { await Promise.all(FEEDS.map(runFeed)); liveTick(); };
  const ago = (t) => { const s = Math.max(0, Math.round((Date.now() - t) / 1000)); return s < 60 ? `${s}s ago` : s < 3600 ? `${Math.round(s / 60)}m ago` : `${Math.round(s / 3600)}h ago`; };
  const liveTick = () => {
    if (!Q) return;
    const ok = FEEDS.filter(([id]) => live.status[id]?.ok), pill = document.getElementById("live");
    const last = Math.max(0, ...ok.map(([id]) => live.status[id].at));
    pill.className = "live " + (ok.length === FEEDS.length ? "on" : ok.length ? "part" : "off");
    pill.innerHTML = `<i></i><b>${ok.length ? "Live" : "Snapshot"}</b><small>${ok.length ? ago(last) : "build data"}</small>`;
    pill.title = FEEDS.map(([id]) => `${live.labels[id]}: ${live.status[id]?.ok ? "ok, " + ago(live.status[id].at) : "unavailable"}`).join("\n");
    document.getElementById("foot-meta").textContent = `Grades are ${Q.status}. ${Q.version}, built ${Q.generatedAt.slice(0, 10)}, ${Q.entities.length} entities.`;
    if (onLive) onLive();
  };
  const val = (e) => {
    const m = e.market; if (!m) return null; let v = null;
    if (e.sector === "chain") v = live.chains?.[e.llama];
    else if (e.feed?.startsWith("gecko:")) v = live.coins?.[e.feed.slice(6)]?.marketCap;
    else if (e.feed?.startsWith("stable:")) v = live.stable?.[e.feed.slice(7)];
    return Number.isFinite(v) && v > 0 ? v : m.value;
  };
  const quote = (e) => (e.feed?.startsWith("gecko:") && live.coins?.[e.feed.slice(6)]) || { price: e.market?.price, change24h: e.market?.change24h };
  const money = (n) => (n == null ? "n/a" : n >= 1e12 ? `$${(n / 1e12).toFixed(2)}T` : n >= 1e9 ? `$${(n / 1e9).toFixed(1)}B` : n >= 1e6 ? `$${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `$${(n / 1e3).toFixed(0)}K` : `$${Math.round(n)}`);
  const full = (n) => (n == null ? "n/a" : `$${Math.round(n).toLocaleString("en-US")}`);
  const MKIND = { tvl: "TVL", cap: "Market cap", supply: "Supply" };

  const hydrate = () => {
    Q.sectors.forEach((s) => (SECTOR[s.id] = s.label));
    const d = new Date(Q.referenceDate + "T00:00:00Z");
    REF = d.getUTCFullYear() + (d - Date.UTC(d.getUTCFullYear(), 0, 1)) / 31557600000;
    const kindOf = { primary: "sourced", inherited: "sourced", secondary: "secondary" };
    Q.byId = new Map();
    Q.entities.forEach((e) => {
      if (e.p) { Object.assign(e, Q.profiles[e.p]); e.breakdown = [{ label: "Migration stage", kind: kindOf[e.stageStatus] ?? "default", value: e.stage, basis: e.stageBasis, sources: e.sources }, ...e.inputs]; }
      Q.byId.set(e.id, e);
    });
    buildNav();
  };
  const load = async () => {
    const r = await fetch("data/latest/quantum.json", { cache: "no-store" });
    if (!r.ok) throw new Error("missing");
    Q = await r.json(); hydrate();
  };
  const recheck = async () => {
    try { const r = await fetch("data/latest/quantum.json", { cache: "no-store" }); if (!r.ok) return; const n = await r.json(); if (n.generatedAt !== Q.generatedAt) { Q = n; hydrate(); route(true); liveTick(); } } catch { /* offline */ }
  };
  const links = (ss) => (ss && ss.length ? `<span class="links">${ss.map((s) => `<a href="${esc(s.url)}" rel="noopener">${esc(s.title)}</a>`).join("")}</span>` : '<span class="dim">none</span>');
  const sectorName = (e) => SECTOR[e.sector] ?? e.sector;
  const yr = (t) => Math.floor(REF + t);
  const scnName = (k) => ({ early: "Early", baseline: "Baseline", late: "Late" }[k]);
  const gradeFor = (e, k) => ({ early: e.gradeEarly, baseline: e.grade, late: e.gradeLate }[k]);
  const stamp = () => `Grades built ${Q.generatedAt.slice(0, 10)}, arrival counted from ${Q.referenceDate}. Market values as of ${live.status.coins?.ok || live.status.chains?.ok ? "now, live" : "the build"}.`;

  // Model, mirrored from packages/qel so the page can draw it. Numbers shown come from the data file.
  const f = (t, m, s) => (t <= 0 ? 0 : Math.exp(-((Math.log(t) - Math.log(m)) ** 2) / (2 * s * s)) / (t * s * Math.sqrt(2 * Math.PI)));
  const expo = (t, p) => (t <= p.availYears ? p.e0 : p.dormant + (p.e0 - p.dormant) * Math.pow(2, -(t - p.availYears) / p.halfLifeYears));
  const simP = (p, sc) => { let q = 0; for (let t = 0.0125; t < 150; t += 0.025) q += expo(t, p) * f(t, sc.medianYears, sc.sigma) * 0.025; return q; };

  // Charts
  let W = 720, H = 300, AF = 12;
  const L = 46, R = 14, T = 14, B = 34, SPAN = 34;
  const X = (t) => L + (t / SPAN) * (W - L - R);
  const Y = (v) => T + (1 - v) * (H - T - B);
  const axes = (yAxis) => {
    let s = "";
    for (let y = Math.ceil(REF / 5) * 5; y <= REF + SPAN; y += 5) s += `<line x1="${X(y - REF)}" x2="${X(y - REF)}" y1="${T}" y2="${H - B}" stroke="var(--line)"/><text x="${X(y - REF)}" y="${H - 12}" text-anchor="middle" font-size="${AF}" fill="var(--dim)">${y}</text>`;
    if (yAxis) [0, 0.5, 1].forEach((v) => (s += `<line x1="${L}" x2="${W - R}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--line)" ${v === 0 ? "" : 'stroke-dasharray="3 4"'}/><text x="${L - 8}" y="${Y(v) + 4}" text-anchor="end" font-size="${AF}" fill="var(--dim)">${Math.round(v * 100)}%</text>`));
    else s += `<line x1="${L}" x2="${W - R}" y1="${Y(0)}" y2="${Y(0)}" stroke="var(--line)"/>`;
    return s;
  };
  const pts = (fn) => { const a = []; for (let t = 0.1; t <= SPAN; t += 0.25) a.push([X(t), fn(t)]); return a; };
  const line = (a) => a.map((p, i) => `${i ? "L" : "M"}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join("");
  const area = (a) => `${line(a)}L${a[a.length - 1][0].toFixed(1)} ${Y(0)}L${a[0][0].toFixed(1)} ${Y(0)}Z`;
  const arrivalChart = () => {
    const small = window.innerWidth < 640; W = small ? 420 : 720; H = 300; AF = small ? 14 : 12;
    const sc = Q.scenarios, ids = SCN;
    const peak = Math.max(...ids.map((k) => { let m = 0; for (let t = 0.1; t <= SPAN; t += 0.25) m = Math.max(m, f(t, sc[k].medianYears, sc[k].sigma)); return m; }));
    const col = { early: "var(--loss)", baseline: "var(--arrive)", late: "var(--expo)" };
    const paths = ids.map((k) => { const a = pts((t) => Y((f(t, sc[k].medianYears, sc[k].sigma) / peak) * 0.94)); return `<path d="${area(a)}" fill="${col[k]}" opacity="${k === "baseline" ? 0.16 : 0.07}"/><path class="draw" pathLength="1" d="${line(a)}" fill="none" stroke="${col[k]}" stroke-width="2.4" stroke-linejoin="round"/>`; }).join("");
    const marks = ids.map((k) => { const x = X(sc[k].medianYears); return `<line class="fade" x1="${x}" x2="${x}" y1="${Y(0)}" y2="${T + 4}" stroke="${col[k]}" stroke-dasharray="3 4" opacity=".8"/>`; }).join("");
    const svg = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Chance a capable quantum computer arrives in each year, for three scenarios. Medians: early ${yr(sc.early.medianYears)}, baseline ${yr(sc.baseline.medianYears)}, late ${yr(sc.late.medianYears)}.">${axes(false)}${paths}${marks}</svg>`;
    const leg = ids.map((k) => `<span><i style="background:${col[k]}"></i>${scnName(k)}, median ${yr(sc[k].medianYears)}</span>`).join("");
    return `<figure class="figure"><div class="legend">${leg}</div>${svg}<figcaption>When a capable quantum computer could arrive. Each curve is one scenario and the dashed line marks its median year. The baseline follows a 2025 expert survey.</figcaption></figure>`;
  };
  const entityChart = (e, k) => {
    const small = window.innerWidth < 640; W = small ? 420 : 720; H = 300; AF = small ? 14 : 12;
    const sc = Q.scenarios[k], p = e.params;
    let peak = 0; for (let t = 0.1; t < SPAN; t += 0.25) peak = Math.max(peak, f(t, sc.medianYears, sc.sigma));
    const dens = pts((t) => Y((f(t, sc.medianYears, sc.sigma) / peak) * 0.92));
    const loss = pts((t) => Y((expo(t, p) * f(t, sc.medianYears, sc.sigma) / peak) * 0.92));
    const ex = pts((t) => Y(expo(t, p)));
    const xm = X(sc.medianYears), xp = X(p.availYears);
    return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(e.name)}: exposed share over time against the chance of quantum arrival in the ${esc(sc.label)} scenario. Expected loss ${(simP(p, sc) * 100).toFixed(1)} percent.">${axes(true)}
      <path d="${area(dens)}" fill="var(--arrive-a)"/><path d="${line(dens)}" fill="none" stroke="var(--arrive)" stroke-width="1.6"/>
      <path d="${area(loss)}" fill="var(--loss-a)"/>
      <path d="${line(ex)}" fill="none" stroke="var(--expo)" stroke-width="2.4" stroke-linejoin="round"/>
      <line x1="${xp}" x2="${xp}" y1="${T}" y2="${Y(0)}" stroke="var(--ok)" stroke-dasharray="4 4"/><text x="${xp + 6}" y="${T + 12}" class="lbl" font-size="${small ? 14 : 12.5}" font-weight="600" fill="var(--ok)">${small ? "Path live" : "Post-quantum path live"} ${yr(p.availYears)}</text>
      <line x1="${xm}" x2="${xm}" y1="${T + 22}" y2="${Y(0)}" stroke="var(--arrive)" stroke-dasharray="4 4"/><text x="${xm + 6}" y="${T + 34}" class="lbl" font-size="${small ? 14 : 12.5}" font-weight="600" fill="var(--arrive)">${small ? "Median" : "Median arrival"} ${yr(sc.medianYears)}</text></svg>`;
  };

  // Theme
  const themeBtn = document.getElementById("theme");
  themeBtn.addEventListener("click", () => {
    const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    document.querySelector('meta[name="theme-color"]').setAttribute("content", next === "dark" ? "#0e0f0c" : "#f2f1ec");
    try { localStorage.setItem("theme", next); } catch { /* storage can be unavailable */ }
  });

  // Navigation, grouped by taxonomy with counts
  const buildNav = () => {
    const sec = (id) => Q.sectors.find((s) => s.id === id);
    const item = (r, href, label, n) => `<a href="${href}" data-r="${r}">${esc(label)}${n != null ? `<em>${n}</em>` : ""}</a>`;
    document.getElementById("nav").innerHTML = `<div class="ng">Latest</div>${item("home", "#/", "Overview")}${item("changes", "#/changes", "Changes", Math.min(Q.changes?.length ?? 0, 99))}${Q.tracker ? item("roadmap", "#/roadmap", "Roadmap", Q.tracker.rows.length) : ""}
      <div class="ng">Onchain</div>${["chain", "asset"].map((id) => item("s/" + id, "#/s/" + id, sec(id).label, sec(id).count)).join("")}
      <div class="ng">Institutions</div>${["bank", "payments", "market_infra", "central_bank", "crypto_firm"].map((id) => item("s/" + id, "#/s/" + id, sec(id).label, sec(id).count)).join("")}
      <div class="ng">Reference</div>${item("all", "#/all", "All entities", Q.entities.length)}${item("method", "#/method", "Method and sources")}`;
  };

  // Shared pieces
  const barPos = (q) => { const b = [0, 0.01, 0.05, 0.15, 0.35, 0.6]; for (let i = 0; i < 5; i++) if (q <= b[i + 1]) return (i + (q - b[i]) / (b[i + 1] - b[i])) / 5; return 1; };
  const gradeOf = (q) => { for (const b of Q.gradeBands) if (b.below == null || q < b.below) return b.grade; return "Q-E"; };
  const verdict = (g) => { const L = g ? g.slice(-1) : ""; return L === "A" || L === "B" ? ["Contained", "ok"] : L === "C" ? ["At risk", "warn"] : ["Exposed", "bad"]; };
  const vhtml = (pair) => `<span class="v ${pair[1]}"><i></i>${pair[0]}</span>`;
  const rail = (q) => {
    const on = Math.min(4, Math.floor(barPos(q) * 5 - 1e-9)), edges = ["", "1%", "5%", "15%", "35%"];
    return `<div class="rail" role="img" aria-label="Expected loss ${(q * 100).toFixed(1)} percent, band ${gradeOf(q)}"><div class="segs">${"ABCDE".split("").map((l, i) => `<i class="${i === on ? "on" : ""}" style="background:${GC[l]}"></i>`).join("")}</div><i class="mk" style="left:${(barPos(q) * 100).toFixed(2)}%"></i>
      <div class="lab">${["Q-A", "Q-B", "Q-C", "Q-D", "Q-E"].map((n, i) => `<span>${n}<small>${i === 0 ? "under 1%" : i === 4 ? "35% or more" : `from ${edges[i]}`}</small></span>`).join("")}</div></div>`;
  };
  const seg = (name, cur, attr) => `<div class="seg" role="group" aria-label="${name}">${SCN.map((k) => `<button type="button" ${attr}="${k}" aria-pressed="${k === cur}">${scnName(k)}</button>`).join("")}</div>`;
  const stagebar = (e) => (e.stage == null ? '<span class="dim">n/a</span>' : `<span class="stagebar" title="Stage ${e.stage} of 5">${[0, 1, 2, 3, 4, 5].map((i) => `<i class="${i <= e.stage ? "f" : ""}"></i>`).join("")}</span>`);
  const assets = () => Q.entities.filter((e) => e.sector === "asset" && e.rated);
  const weighted = (k, set) => { let w = 0, s = 0, n = 0, ex = 0; (set ?? assets()).forEach((e) => { const v = val(e); if (v > 0) { w += v; s += v * e.qel[k]; n++; } }); ex = s; return { q: w ? s / w : 0, value: w, exposed: ex, n }; };
  const rowHtml = (e, i) => {
    const q = e.qel?.[state.scn], g = e.qel ? gradeFor(e, state.scn) : null, v = val(e);
    const exposedCell = v == null || !e.qel ? '<span class="dim">n/a</span>' : money(v * q);
    const sub = [sectorName(e), e.assetKind, e.symbol, e.country].filter(Boolean).join(", ");
    const exp = e.qel ? `<div class="exp"><div class="bar" aria-hidden="true"><b style="width:${(barPos(q) * 100).toFixed(1)}%;background:${GC[g.slice(-1)]}"></b></div><span>${(q * 100).toFixed(1)}%</span></div>` : '<span class="dim">n/a</span>';
    return `<tr>${i != null ? `<td class="rk">${i + 1}</td>` : ""}<td class="l who"><a href="#/e/${esc(e.id)}">${esc(e.name)}</a><small>${esc(sub)}</small></td><td class="l">${grade(g)}</td><td>${exp}</td><td>${v == null ? '<span class="dim">n/a</span>' : `${money(v)}<small class="kind">${MKIND[e.market.kind]}</small>`}</td><td class="hide-s">${exposedCell}</td><td class="l hide-s">${stagebar(e)}</td><td class="l hide-s"><span class="ev ${KIND[e.stageStatus] ?? ""}"><i></i>${esc(e.stageStatus)}</span></td></tr>`;
  };
  const head = (cols) => `<thead><tr>${cols.map(([k, label, cls]) => `<th class="${cls ?? ""} ${k ? "sortable" : ""}" ${k ? `data-k="${k}"` : ""}>${label}</th>`).join("")}</tr></thead>`;
  const COLS = [["name", "Entity", "l"], ["grade", "Grade", "l"], ["qel", "Expected loss"], ["value", "Value, live"], ["exposed", "Value exposed", "hide-s"], ["stage", "Migration stage", "l hide-s"], ["stageStatus", "Evidence", "l hide-s"]];
  const KEYS = { name: (e) => e.name.toLowerCase(), grade: (e) => e.grade ?? "~", qel: (e) => e.qel?.[state.scn] ?? 9, value: (e) => val(e) ?? -1, exposed: (e) => (e.qel && val(e) ? val(e) * e.qel[state.scn] : -1), stage: (e) => e.stage ?? -1, stageStatus: (e) => e.stageStatus };
  const sorter = (key, dir) => (a, b) => { const x = key(a), y = key(b); return x === y ? a.name.localeCompare(b.name) : (x < y ? -1 : 1) * dir; };

  // Overview
  const homeView = () => {
   
    const ents = Q.entities, rated = ents.filter((e) => e.rated).length, chains = ents.filter((e) => e.sector === "chain");
    const sourced = chains.filter((e) => e.stageStatus !== "default").length;
    let tab = "chain";
    view.innerHTML = `<div class="pagehead"><h1>Quantum readiness of finance and crypto</h1>
      <p class="lede">How much of a bank, payment network, asset or blockchain is still exposed on the day a quantum computer can break today's signatures. Every grade links to its evidence, and an entity with no reviewed evidence gets no grade.</p><div class="stamp" id="stamp"></div></div>
    <div class="cols"><section class="panel" aria-labelledby="mp"><div class="ph"><h2 id="mp">Market position</h2>${seg("Scenario", state.scn, "data-g")}</div><div id="mpbody"></div></section>
    <section class="panel" aria-labelledby="kf"><div class="ph"><h2 id="kf">Key figures</h2></div><dl class="kv" id="kfbody"></dl></section></div>
    <section class="sec"><div class="sechead"><h2>Leaderboard by value exposed</h2><a href="#/all" id="alllink">All entities</a></div>
      <div class="tabs" role="tablist" id="lbtabs"><button role="tab" data-t="chain" aria-selected="true">Blockchains</button><button role="tab" data-t="asset" aria-selected="false">Assets</button><button role="tab" data-t="stable" aria-selected="false">Stablecoins</button></div>
      <div class="table-wrap"><table>${head([[null, "#", "l"], ...COLS.map(([, l, c]) => [null, l, c])])}<tbody id="lb"></tbody></table></div>
      <p class="note-s">Ranked by market value times expected loss for the selected scenario. Chains use TVL, assets use market cap or supply. Both refresh live.</p></section>
    <section class="sec"><div class="sechead"><h2>Sectors</h2></div><div class="table-wrap"><table><thead><tr><th class="l">Sector</th><th>Entities</th><th>Graded</th><th>Sourced stage</th><th class="hide-s">Value, live</th></tr></thead><tbody id="sectors"></tbody></table></div></section>
    <div class="cols even sec"><section class="panel"><div class="ph"><h2>Recent changes</h2><a class="textlink" href="#/changes">All changes</a></div><ul class="chg" id="rchg"></ul></section>
    <section class="panel"><div class="ph"><h2>Data feeds</h2><button type="button" class="pillbtn" id="refresh">Refresh now</button></div><div id="feeds"></div></section></div>
    <section class="sec"><div class="sechead"><h2>When quantum arrives</h2></div><p class="sec-sub">Grades average over a range of arrival dates. These three scenarios are the ones every entity is scored against.</p>${arrivalChart()}</section>
    <div class="notice"><b>${new Set(ents.filter((e) => e.rated).map((e) => e.grade)).size === 1 ? `Every graded entity is ${ents.find((e) => e.rated).grade} today.` : "Most graded entities share one band today."}</b> Read the expected loss, the migration stage and the evidence together. Institutions are graded from public statements only and say nothing about internal systems.</div>`;
    const paint = () => {
      document.getElementById("stamp").textContent = stamp();
      const w = weighted(state.scn), g = gradeOf(w.q);
      document.getElementById("mpbody").innerHTML = `<div class="bigq"><b>${(w.q * 100).toFixed(1)}%</b>${grade(g)}<span class="dim">value weighted expected loss, ${w.n} assets</span></div>${rail(w.q)}
        <div class="table-wrap" style="margin-top:14px"><table><thead><tr><th class="l">Arrival of a capable quantum computer</th><th>Median</th><th>Expected loss</th><th class="l">Verdict</th></tr></thead><tbody>${SCN.map((k) => { const x = weighted(k), gg = gradeOf(x.q); return `<tr><td class="l">${esc(Q.scenarios[k].label)}</td><td>${yr(Q.scenarios[k].medianYears)}</td><td>${(x.q * 100).toFixed(1)}%</td><td class="l">${vhtml(verdict(gg))} ${grade(gg)}</td></tr>`; }).join("")}</tbody></table></div>`;
      const w1 = weighted(state.scn), pathYears = ents.filter((e) => e.rated && e.sector === "chain").map((e) => e.params.availYears).sort((a, b) => a - b);
      document.getElementById("kfbody").innerHTML = [
        ["Graded entities", `${rated} of ${ents.length}`, `${ents.length - rated} wait for evidence`],
        ["Value tracked", money(w1.value), "assets, live"],
        ["Value exposed", money(w1.exposed), `${scnName(state.scn).toLowerCase()} arrival`],
        ["Chains with a sourced stage", `${sourced} of ${chains.length}`, "others held at stage 0"],
        ["Median chain path live", String(yr(pathYears[Math.floor(pathYears.length / 2)])), "assumed from stage"],
        ["Changes logged", String(Q.changes?.length ?? 0), "since the first build"],
      ].map(([a, b, c]) => `<dt>${a}<small>${c}</small></dt><dd>${b}</dd>`).join("");
      const tabRows = () => {
        let xs;
        if (tab === "chain") xs = ents.filter((e) => e.sector === "chain");
        else if (tab === "asset") xs = assets().filter((e) => e.assetKind !== "stablecoin");
        else xs = assets().filter((e) => e.assetKind === "stablecoin");
        return xs.sort(sorter(KEYS.exposed, -1)).slice(0, 10);
      };
      document.getElementById("lb").innerHTML = tabRows().map((e, i) => rowHtml(e, i)).join("");
      document.getElementById("alllink").setAttribute("href", `#/s/${tab === "chain" ? "chain" : "asset"}`);
      document.getElementById("sectors").innerHTML = Q.sectors.map((s) => { const xs = ents.filter((e) => e.sector === s.id), vv = xs.reduce((a, e) => a + (e.sector === "asset" ? 0 : val(e) || 0), 0); const sr = xs.filter((e) => e.stageStatus !== "default" && e.stageStatus !== "unrated").length; return `<tr><td class="l who"><a href="#/s/${s.id}">${esc(s.label)}</a></td><td>${s.count}</td><td>${s.rated}</td><td>${sr}</td><td class="hide-s">${s.id === "asset" ? money(w1.value) : s.id === "chain" ? money(vv) : '<span class="dim">n/a</span>'}</td></tr>`; }).join("");
      document.getElementById("rchg").innerHTML = (Q.changes ?? []).slice(0, 6).map(chgRow).join("") || '<li><span class="dim">No changes yet.</span></li>';
      document.getElementById("feeds").innerHTML = `<div class="table-wrap" style="border:0"><table><thead><tr><th class="l">Feed</th><th class="l">State</th><th>Updated</th><th class="hide-s">Cadence</th></tr></thead><tbody>${FEEDS.map(([id, ms]) => { const s = live.status[id]; return `<tr><td class="l">${live.labels[id]}</td><td class="l">${s ? vhtml(s.ok ? ["ok", "ok"] : ["unavailable", "bad"]) : '<span class="dim">waiting</span>'}</td><td>${s?.at ? ago(s.at) : "n/a"}</td><td class="hide-s">${ms >= 6e5 ? "10 min" : "90 s"}</td></tr>`; }).join("")}</tbody></table></div><p class="note-s">A failed feed keeps its last good value. Grades rebuild every six hours.</p>`;
    };
    paint();
    onLive = () => { if (document.getElementById("lb")) paint(); };
    document.querySelectorAll("[data-g]").forEach((b) => b.addEventListener("click", () => { state.scn = b.dataset.g; document.querySelectorAll("[data-g]").forEach((x) => x.setAttribute("aria-pressed", String(x === b))); paint(); }));
    document.querySelectorAll("#lbtabs button").forEach((b) => b.addEventListener("click", () => { tab = b.dataset.t; document.querySelectorAll("#lbtabs button").forEach((x) => x.setAttribute("aria-selected", String(x === b))); paint(); }));
    document.getElementById("refresh").addEventListener("click", async (ev) => { ev.target.disabled = true; ev.target.textContent = "Refreshing"; await refreshAll(); const b = document.getElementById("refresh"); if (b) { b.disabled = false; b.textContent = "Refresh now"; } });
  };
  const chgRow = (c) => `<li><time>${esc(c.date)}</time><span class="k">${esc(c.kind)}</span><span>${c.id ? `<a href="#/e/${esc(c.id)}">${esc(c.name)}</a>${esc(c.text.slice(c.name.length))}` : esc(c.text)}</span></li>`;

  // Sector and all-entity lists
  const SECTOR_INTRO = {
    chain: "Every chain DefiLlama tracks with at least $100,000 of TVL. A chain with no reviewed evidence is held at stage 0 until a public document is cited.",
    asset: "Each chain's own token plus the largest USD stablecoins. An asset takes the worst expected loss among the chains that hold it.",
    bank: "Large banks listed from public registers. A bank stays unrated until someone reviews a public document on its migration plan.",
    payments: "Card networks, processors and national payment rails. Unrated until a public migration document is reviewed.",
    market_infra: "Exchanges, clearing houses and depositories. Unrated until a public migration document is reviewed.",
    central_bank: "Central banks and the BIS. Unrated until a public migration document is reviewed.",
    crypto_firm: "Exchanges, custodians and issuers. Unrated until a public migration document is reviewed.",
  };
  const listView = (sector) => {
    if (state.sector !== sector) Object.assign(state, { q: "", ratedOnly: false, grade: "", evidence: "", stage: "", country: "", kind: "" });
    state.sector = sector; state.shown = PAGE;
    const scope = () => Q.entities.filter((e) => !sector || e.sector === sector);
    const title = sector ? SECTOR[sector] : "All entities";
    view.innerHTML = `<div class="pagehead"><h1>${esc(title)}</h1><p class="lede">${esc(sector ? SECTOR_INTRO[sector] : "Every chain, asset and institution tracked, with the same filters across sectors.")}</p><div class="stamp" id="stamp"></div></div>
    <div class="list"><aside class="facets" aria-label="Filters"><input type="search" id="q" placeholder="Search name, symbol or country" aria-label="Search entities" value="${esc(state.q)}"><div class="fgs" id="fgs"></div><button type="button" class="ghost" id="clear">Clear filters</button></aside>
    <div><div class="listtop"><span id="count"></span>${seg("Scenario for the table", state.scn, "data-s")}</div>
    <div class="table-wrap"><table id="tbl">${head(COLS)}<tbody id="rows"></tbody></table></div><div class="more"><button type="button" class="pillbtn" id="more">Show more</button></div>
    <p class="note-s">On the loss bar each grade band takes an equal width. Stage runs 0 to 5 on a scale that differs for chains and institutions, see the method page.</p></div></div>`;
    const match = (e, skip) => {
      const needle = state.q.trim().toLowerCase();
      return (skip === "grade" || !state.grade || (state.grade === "none" ? !e.rated : e.grade === state.grade)) && (skip === "evidence" || !state.evidence || e.stageStatus === state.evidence)
        && (skip === "stage" || state.stage === "" || String(e.stage) === state.stage) && (skip === "country" || !state.country || e.country === state.country)
        && (skip === "kind" || !state.kind || e.assetKind === state.kind) && (skip === "rated" || !state.ratedOnly || e.rated)
        && (!needle || `${e.name} ${e.symbol ?? ""} ${e.country ?? ""}`.toLowerCase().includes(needle));
    };
    const facets = () => {
      const base = scope(), groups = [];
      const grp = (key, label, opts, getter) => { const counts = {}; base.filter((e) => match(e, key)).forEach((e) => { const k = getter(e); if (k != null && k !== "") counts[k] = (counts[k] || 0) + 1; }); groups.push(`<div class="fg"><h3>${label}</h3>${opts.map(([v, l]) => `<button type="button" data-f="${key}" data-v="${esc(v)}" aria-pressed="${state[key] === v}" ${!counts[v] && state[key] !== v ? "disabled" : ""}>${esc(l)}<em>${counts[v] || 0}</em></button>`).join("")}</div>`); };
      grp("grade", "Grade", [...Q.gradeBands.map((b) => [b.grade, b.grade]), ["none", "Not rated"]], (e) => (e.rated ? e.grade : "none"));
      grp("evidence", "Evidence", Object.keys(Q.statusKey).map((k) => [k, k]), (e) => e.stageStatus);
      grp("stage", "Migration stage", [0, 1, 2, 3, 4, 5].map((i) => [String(i), `Stage ${i}`]), (e) => (e.stage == null ? null : String(e.stage)));
      const kinds = [...new Set(base.map((e) => e.assetKind).filter(Boolean))].sort();
      if (kinds.length) grp("kind", "Asset type", kinds.map((k) => [k, k]), (e) => e.assetKind);
      const cs = {}; base.forEach((e) => { if (e.country) cs[e.country] = (cs[e.country] || 0) + 1; });
      if (Object.keys(cs).length) groups.push(`<div class="fg"><h3>Country or region</h3><select id="fcountry" aria-label="Country or region"><option value="">Any country</option>${Object.keys(cs).sort().map((c) => `<option value="${esc(c)}" ${state.country === c ? "selected" : ""}>${esc(c)} (${cs[c]})</option>`).join("")}</select></div>`);
      groups.push(`<label class="check"><input type="checkbox" id="ro" ${state.ratedOnly ? "checked" : ""}> Graded only</label>`);
      document.getElementById("fgs").innerHTML = groups.join("");
      document.querySelectorAll("[data-f]").forEach((b) => b.addEventListener("click", () => { const k = b.dataset.f; state[k] = state[k] === b.dataset.v ? "" : b.dataset.v; state.shown = PAGE; facets(); draw(); }));
      const fc = document.getElementById("fcountry"); if (fc) fc.addEventListener("change", (ev) => { state.country = ev.target.value; state.shown = PAGE; facets(); draw(); });
      document.getElementById("ro").addEventListener("change", (ev) => { state.ratedOnly = ev.target.checked; state.shown = PAGE; facets(); draw(); });
    };
    const draw = () => {
      document.getElementById("stamp").textContent = stamp();
      const xs = scope().filter((e) => match(e)).sort(sorter(KEYS[state.sort], state.dir));
      document.getElementById("rows").innerHTML = xs.slice(0, state.shown).map((e) => rowHtml(e)).join("") || '<tr><td class="l" colspan="7">No entity matches. Clear the search or the filters.</td></tr>';
      document.getElementById("more").hidden = xs.length <= state.shown;
      document.querySelectorAll("#tbl th.sortable").forEach((th) => (th.dataset.k === state.sort ? th.setAttribute("aria-sort", state.dir > 0 ? "ascending" : "descending") : th.removeAttribute("aria-sort")));
      document.getElementById("count").textContent = `${Math.min(xs.length, state.shown)} of ${xs.length} matching entities shown, ${scope().length} in ${title.toLowerCase()}.`;
    };
    facets(); draw();
    onLive = () => { if (document.getElementById("rows")) draw(); };
    document.getElementById("q").addEventListener("input", (ev) => { state.q = ev.target.value; state.shown = PAGE; facets(); draw(); });
    document.getElementById("clear").addEventListener("click", () => { Object.assign(state, { q: "", ratedOnly: false, grade: "", evidence: "", stage: "", country: "", kind: "", shown: PAGE }); document.getElementById("q").value = ""; facets(); draw(); });
    document.getElementById("more").addEventListener("click", () => { state.shown += PAGE; draw(); });
    document.querySelectorAll("[data-s]").forEach((b) => b.addEventListener("click", () => { state.scn = b.dataset.s; document.querySelectorAll("[data-s]").forEach((x) => x.setAttribute("aria-pressed", String(x === b))); draw(); }));
    document.querySelectorAll("#tbl th.sortable").forEach((th) => th.addEventListener("click", () => { const k = th.dataset.k; state.dir = state.sort === k ? -state.dir : k === "name" || k === "grade" || k === "stageStatus" ? 1 : -1; state.sort = k; draw(); }));
  };

  // Entity
  const entityView = (id) => {
    const e = Q.byId.get(id);
    onLive = null;
    if (!e) { view.innerHTML = `<p class="empty">No entity with that id. <a href="#/all">Back to all entities</a>.</p>`; return; }
    const scale = e.stageScale === "institution" ? Q.institutionStageScale : Q.stageScale;
    const crumb = `<div class="crumb"><a href="#/">Overview</a><i>/</i><a href="#/s/${esc(e.sector)}">${esc(sectorName(e))}</a><i>/</i>${esc(e.name)}</div>`;
    const tags = [sectorName(e), e.assetKind, e.symbol, e.country].filter(Boolean).map((t) => `<span class="tag">${esc(t)}</span>`).join("");
    if (!e.rated) {
      view.innerHTML = `${crumb}<div class="ehead"><div><h1>${esc(e.name)}</h1><p>${tags}</p></div><div class="big">${grade(null)}</div></div>
      <p class="sub">${esc(e.stageBasis)} A grade needs at least one reviewed public document on the entity's migration plan. Evidence can be submitted through the source repository.</p>`;
      return;
    }
    const sc = Q.scenarios, P = e.params;
    const yps = Q.parameters.yearsPerStage.value, nextStage = e.stage + 1;
    const nextQ = nextStage < scale.length ? simP({ ...P, availYears: Math.max(0, 3 - nextStage) * yps }, sc.baseline) : null;
    const peers = Q.entities.filter((x) => x.sector === e.sector && x.rated), better = peers.filter((x) => x.qel.baseline > e.qel.baseline).length;
    let tab = "overview";
    const tabs = [["overview", "Overview"], ["evidence", "Evidence"], ...(e.sector === "asset" ? [["chains", "Chains and issuer"]] : [])];
    const kfig = () => {
      const v = val(e), q = quote(e), k = state.scn, ex = v ? v * e.qel[k] : null;
      return `<dl class="kv">${[
        [`Expected loss, ${scnName(k).toLowerCase()}`, `${(e.qel[k] * 100).toFixed(1)}%`, `${gradeFor(e, k)}, median arrival ${yr(sc[k].medianYears)}`],
        ...(v != null ? [[MKIND[e.market.kind], full(v), q.price != null ? `Price $${q.price >= 1 ? q.price.toLocaleString("en-US", { maximumFractionDigits: 2 }) : q.price.toPrecision(3)}${q.change24h != null ? `, ${q.change24h >= 0 ? "up" : "down"} ${Math.abs(q.change24h).toFixed(1)}% in 24h` : ""}` : "live"], ["Value exposed", full(ex), "loss rate times value, not a forecast"]] : []),
        ["Migration stage", `${e.stage} of 5`, scale[e.stage]],
        ["Post-quantum path live", String(yr(P.availYears)), "assumed from the stage"],
        ["Position", `${Math.round((peers.length ? better / peers.length : 0) * 100)}%`, `lower loss than this share of ${peers.length} graded ${sectorName(e).toLowerCase()}`],
        ...(nextQ != null ? [["Next stage", nextStage < scale.length ? scale[nextStage] : "Top", nextStage <= 3 ? `baseline loss ${(nextQ * 100).toFixed(1)}%, from ${(e.qel.baseline * 100).toFixed(1)}%` : "later stages do not move the loss"]] : []),
      ].map(([a, b, c]) => `<dt>${esc(a)}<small>${esc(c)}</small></dt><dd>${esc(b)}</dd>`).join("")}</dl>`;
    };
    const advers = `<div class="table-wrap"><table><thead><tr><th class="l">Arrival of a capable quantum computer</th><th>Median</th><th>Exposed then</th><th>Expected loss</th><th class="l">Verdict</th></tr></thead><tbody>${SCN.map((k) => `<tr><td class="l">${esc(sc[k].label)}</td><td>${yr(sc[k].medianYears)}</td><td>${((expo(sc[k].medianYears, P)) * 100).toFixed(0)}%</td><td>${pct(e.qel[k])}</td><td class="l">${vhtml(verdict(gradeFor(e, k)))} ${grade(gradeFor(e, k))}</td></tr>`).join("")}</tbody></table></div>`;
    const pathV = P.availYears <= sc.early.medianYears ? ["Before the early median", "ok"] : P.availYears <= sc.baseline.medianYears ? ["Before the baseline median", "warn"] : ["After the baseline median", "bad"];
    const dims = [
      ["Signatures today", `${Math.round(P.e0 * 100)}% of value exposed`, P.e0 >= 0.5 ? ["Exposed", "bad"] : ["Contained", "ok"], "Holders expose a public key when they sign."],
      ["Migration plan", scale[e.stage], e.stage === 0 ? ["None", "bad"] : e.stage < 3 ? ["Early", "warn"] : ["Live", "ok"], "Stage from the reviewed document."],
      ["Post-quantum path live", String(yr(P.availYears)), pathV, "Compared with the early and baseline median arrival."],
      ["Evidence", e.stageStatus, KIND[e.stageStatus] === "ok" ? ["Sourced", "ok"] : KIND[e.stageStatus] === "warn" ? ["Secondary", "warn"] : ["Unsourced", "bad"], Q.statusKey[e.stageStatus]],
      ["Dormant keys", `${Math.round(P.dormant * 100)}% never migrate`, ["Assumed", "warn"], "Assumed, not measured. Shown with a 5% sensitivity case."],
    ];
    const risk = `<div class="table-wrap"><table><thead><tr><th class="l">Dimension</th><th class="l">Value</th><th class="l">Verdict</th><th class="l hide-s">Basis</th></tr></thead><tbody>${dims.map(([a, b, c, d]) => `<tr><td class="l">${esc(a)}</td><td class="l">${esc(b)}</td><td class="l">${vhtml(c)}</td><td class="l dim hide-s wrap-cell">${esc(d)}</td></tr>`).join("")}</tbody></table></div>`;
    const stages = `<div class="stages">${scale.map((n, i) => `<div class="${i < e.stage ? "f" : i === e.stage ? "now" : ""}">${i === e.stage ? "<small>Now</small>" : ""}${esc(n)}</div>`).join("")}</div>`;
    const brk = `<div class="table-wrap"><table><thead><tr><th class="l">Input</th><th class="l">Kind</th><th>Value</th><th class="l">Basis</th><th class="l">Sources</th></tr></thead><tbody>${e.breakdown.map((b) => `<tr><td class="l">${esc(b.label)}</td><td class="l">${chip(b.kind)}</td><td>${esc(b.value)}</td><td class="l dim wrap-cell">${esc(b.basis)}</td><td class="l">${links(b.sources)}</td></tr>`).join("")}</tbody></table></div>`;
    const s = e.sensitivity, rng = (a) => `${pct(a[0])} to ${pct(a[1])}`;
    const note = e.indicative ? `<div class="notice"><b>Indicative grade.</b> This institution is scored with the same arrival model as chains. The migration stage comes from public statements, and the exposed share is an assumption of 1. It says nothing about internal systems.</div>` : "";
    const panels = () => {
      if (tab === "evidence") return `<h2>Why this stage</h2>${stages}<p class="sub">${esc(e.stageBasis)}</p><p class="src">${links(e.sources)}</p>${note}<p class="sub">${esc(Q.statusKey[e.stageStatus])}. Evidence share ${Math.round(e.evidenceCoverage * 100)}%.</p>
        <h2 style="margin-top:22px">Breakdown and sensitivity</h2><div style="margin-top:8px">${brk}</div><p class="sub">Baseline expected loss when one input moves to the end of its published range: years per stage ${rng(s.yearsPerStage)}, half-life ${rng(s.halfLifeYears)}, dormant floor ${rng(s.dormant)}${s.e0 ? `, exposed share ${rng(s.e0)}` : ""}.</p>`;
      if (tab === "chains") {
        const cs = e.chains.map((c) => ({ ...Q.byId.get(c.id), share: c.share }));
        return `<h2>Chains tracked</h2><p class="sub">${esc(e.note)}</p><div class="table-wrap"><table><thead><tr><th class="l">Chain</th><th class="l">Grade</th><th>Expected loss</th><th>Stage</th><th>Share of supply</th><th class="l">Evidence</th></tr></thead><tbody>${cs.map((c) => `<tr><td class="l who"><a href="#/e/${esc(c.id)}">${esc(c.name)}</a></td><td class="l">${grade(c.grade)}</td><td>${pct(c.qel.baseline)}</td><td>${c.stage}</td><td>${c.share == null ? '<span class="dim">n/a</span>' : pct(c.share)}</td><td class="l"><span class="ev ${KIND[c.stageStatus] ?? ""}"><i></i>${esc(c.stageStatus)}</span></td></tr>`).join("")}</tbody></table></div>
          <h2 style="margin-top:22px">Issuer</h2>${e.issuer ? `<p class="sub"><a class="textlink" href="#/e/${esc(e.issuer.id)}"><b>${esc(e.issuer.name)}</b></a> issues this asset. ${e.issuer.rated ? `Its own migration stage is ${e.issuer.stage} (${esc(e.issuer.stageStatus)}). The issuer's key surface is shown here and not scored.` : "Its migration plan has not been reviewed yet."}</p>` : `<p class="sub">${e.assetKind === "native" ? "This asset has no issuer. Its keys sit with holders." : "No issuer is linked yet, so its key surface is not assessed."}</p>`}`;
      }
      return `<div class="cols rev"><section class="panel"><div class="ph"><h2>Key figures</h2>${seg("Arrival scenario", state.scn, "data-k")}</div><div id="kfig">${kfig()}</div></section>
        <section class="panel"><div class="ph"><h2>Quantum adversary model</h2></div>${rail(e.qel[state.scn])}<p class="note-s" style="margin-top:0">${scnName(state.scn)} arrival: ${(e.qel[state.scn] * 100).toFixed(1)}% expected loss.</p>${advers}</section></div>
        ${(() => { const r = Q.tracker?.rows.find((x) => x.entity === e.id); return r ? `<section class="sec"><div class="sechead"><h2>Public roadmap</h2><a href="#/roadmap">All roadmaps</a></div><div class="rbox">${roadRow(r).replace("<details", "<details open")}</div><p class="sub">From ${esc(Q.tracker.source)} (${esc(Q.tracker.license)}), checked ${esc(Q.tracker.checked)}. Shown for context. It does not set this grade.</p></section>` : ""; })()}
        <section class="sec"><div class="sechead"><h2>Risk dimensions</h2></div>${risk}</section>
        <figure class="figure"><div class="legend"><span><i style="background:var(--arrive-a);border:1px solid var(--arrive)"></i>Chance of arrival in each year</span><span><i style="background:var(--expo)"></i>Share still exposed</span><span><i style="background:var(--loss-a)"></i>Expected loss</span></div><div id="chart">${entityChart(e, state.scn)}</div>
        <figcaption>Expected loss is the red area as a share of the grey area. It grows when exposure stays high through the years a quantum computer is likely to arrive, and shrinks when a post-quantum path goes live early.</figcaption></figure>`;
    };
    const g0 = gradeFor(e, state.scn);
    view.innerHTML = `${crumb}<div class="ehead"><div><h1>${esc(e.name)}</h1><p>${tags}</p></div><div class="big" id="bigGrade"></div></div>
      <div class="tabs" role="tablist" id="etabs">${tabs.map(([k, l]) => `<button role="tab" data-t="${k}" aria-selected="${k === tab}">${l}</button>`).join("")}</div><div id="panel"></div>`;
    const bind = () => {
      document.querySelectorAll("#panel [data-k]").forEach((b) => b.addEventListener("click", () => { state.scn = b.dataset.k; big(); document.getElementById("panel").innerHTML = panels(); bind(); }));
    };
    const big = () => { const k = state.scn, g = gradeFor(e, k); document.getElementById("bigGrade").innerHTML = `${grade(g)}<div><b>${(e.qel[k] * 100).toFixed(1)}%</b><span>expected loss, ${scnName(k).toLowerCase()} arrival</span></div>`; };
    big(); void g0;
    document.getElementById("panel").innerHTML = panels(); bind();
    document.querySelectorAll("#etabs button").forEach((b) => b.addEventListener("click", () => { tab = b.dataset.t; document.querySelectorAll("#etabs button").forEach((x) => x.setAttribute("aria-selected", String(x === b))); document.getElementById("panel").innerHTML = panels(); bind(); }));
    onLive = () => { const el = document.getElementById("kfig"); if (el) el.innerHTML = kfig(); };
  };

  // Roadmap: third party tracker rows (postAIstatus.com, CC BY 4.0). Context only, never moves a grade.
  const T0 = Date.UTC(2026, 0, 1), T1 = Date.UTC(2030, 0, 1);
  const ST = { live: ["Live", "ok"], in_progress: ["In progress", "warn"], planned: ["Planned", ""], research: ["Research", ""], no_public_plan: ["No public plan", ""], not_established: ["Unconfirmed", ""] };
  const tpos = (ms) => Math.max(0, Math.min(100, ((ms - T0) / (T1 - T0)) * 100));
  const trackOf = (r) => {
    const now = tpos(new Date(Q.referenceDate + "T00:00:00Z").getTime());
    const tgt = r.date ? tpos(new Date(r.date + "T00:00:00Z").getTime()) : null;
    const done = r.status === "live";
    return `<div class="track" aria-hidden="true">${[0, 25, 50, 75].map((x) => `<i style="left:${x}%"></i>`).join("")}<i class="now" style="left:${now}%"></i>${tgt != null && !done ? `<b style="left:${Math.min(now, tgt)}%;width:${Math.abs(tgt - now)}%"></b>` : ""}${tgt != null ? `<em style="left:${tgt}%"></em>` : ""}</div>`;
  };
  const roadDetail = (r) => `<div class="rdet"><p>${esc(r.now)}</p>${r.next ? `<p><b>${r.kind === "chain" ? "Still missing." : "Next."}</b> ${esc(r.next)}</p>` : ""}${r.protects ? `<p><b>Covers.</b> ${esc(r.protects.toLowerCase())}${r.control ? `. <b>Who can stop it.</b> ${esc(r.control.toLowerCase())}` : ""}</p>` : ""}<p class="src">${links(r.links)}</p></div>`;
  const roadRow = (r) => { const [lab, cls] = ST[r.status] ?? [r.status, ""]; const e = r.entity && Q.byId.get(r.entity);
    return `<details class="rrow"><summary><span class="rname">${e ? `<a href="#/e/${esc(e.id)}">${esc(r.name)}</a>` : esc(r.name)}<small>${esc(r.headline)}</small></span>${trackOf(r)}<span class="rdate">${esc(r.dateLabel ?? "No date")}</span>${chip(lab, cls)}</summary>${roadDetail(r)}</details>`; };
  const roadmapView = () => {
    onLive = null;
    const T = Q.tracker; if (!T) { view.innerHTML = '<p class="empty">The roadmap is not available in this build.</p>'; return; }
    let tab = "chain";
    const draw = () => {
      const rows = T.rows.filter((r) => r.kind === tab);
      const rank = (r) => (r.status === "live" ? 0 : r.date ? 1 : 2);
      rows.sort((a, b) => rank(a) - rank(b) || (a.date ?? "9").localeCompare(b.date ?? "9") || a.name.localeCompare(b.name));
      const live = rows.filter((r) => r.status === "live").length;
      document.getElementById("rmbody").innerHTML = `<p class="sub">${rows.length} ${tab === "chain" ? "chains" : "companies and protocols"}, ${live} with post-quantum live in some form. The bar runs from the build date to the date each team has published. Rows link to our entity page when we track it.</p>
        <div class="rhead"><span>${tab === "chain" ? "Chain" : "Company"}</span><span class="ryears"><b>2026</b><b>2027</b><b>2028</b><b>2029</b></span><span>Date</span><span>Status</span></div>${rows.map(roadRow).join("")}`;
    };
    view.innerHTML = `<div class="pagehead"><h1>Roadmap</h1><p class="lede">What each chain and infrastructure provider says is live and when the rest is planned. This is a third party tracker shown for context. It never changes a grade here, which moves only on a document we have reviewed.</p></div>
      <div class="tabs" role="tablist" id="rmtabs"><button role="tab" data-t="chain" aria-selected="true">Chains</button><button role="tab" data-t="infra" aria-selected="false">Infrastructure</button></div><div id="rmbody"></div>
      <p class="sub">Data from <a class="textlink" href="${esc(T.url)}" rel="noopener">${esc(T.source)}</a> by ${esc(T.author)}, licensed ${esc(T.license)}, checked ${esc(T.checked)}. Rows are the author's summaries with their own source links, and may be wrong.</p>`;
    draw();
    document.querySelectorAll("#rmtabs button").forEach((b) => b.addEventListener("click", () => { tab = b.dataset.t; document.querySelectorAll("#rmtabs button").forEach((x) => x.setAttribute("aria-selected", String(x === b))); draw(); }));
  };

  // Changes
  const changesView = () => {
    onLive = null;
    const by = {}; (Q.changes ?? []).forEach((c) => (by[c.date] = by[c.date] || []).push(c));
    view.innerHTML = `<div class="pagehead"><h1>Changes</h1><p class="lede">Every build compares itself with the last one. Stage, evidence and grade changes and new entities appear here. Market values move all day and are not logged.</p></div>
      ${Object.keys(by).sort().reverse().map((d) => `<section class="panel" style="margin-bottom:12px"><div class="ph"><h2>${esc(d)}</h2></div><ul class="chg">${by[d].map(chgRow).join("")}</ul></section>`).join("") || '<p class="empty">No changes logged yet.</p>'}`;
  };

  // Method
  const methodView = () => {
    onLive = null;
    const P = Q.parameters, sc = Q.scenarios;
    const prow = Object.keys(P).map((k) => `<tr><td class="l">${esc(P[k].label)}</td><td class="l">${chip(P[k].kind)}</td><td class="num">${P[k].value}</td><td class="num">${P[k].range ? `${P[k].range[0]} to ${P[k].range[1]}` : '<span class="dim">n/a</span>'}</td><td class="l dim wrap-cell">${esc(P[k].basis)}<br><span class="dim">Limits: ${esc(P[k].limits)}</span></td><td class="l">${links(P[k].sources)}</td></tr>`).join("");
    const ds = P.yearsPerStage.dataset.map((d) => `<tr><td class="l">${esc(d.item)}</td><td class="num">${esc(d.created)}</td><td class="num">${esc(d.activated)}</td><td class="num">${d.years.toFixed(2)}</td></tr>`).join("");
    const bands = Q.gradeBands.map((b) => `${b.grade} ${b.below == null ? "35% or more" : "under " + b.below * 100 + "%"}`).join(", ");
    const list = (a) => a.map((s, i) => `${i} ${esc(s.toLowerCase())}`).join(", ");
    const n = (id) => Q.sectors.find((s) => s.id === id)?.count ?? 0;
    view.innerHTML = `<div class="pagehead"><h1>Method and sources</h1>
    <p class="lede">Quantum expected loss, QEL, is the share of an entity's value still exposed when a quantum computer can break its signatures. It is averaged over a published range of arrival dates.</p></div>
    <h2>Model</h2>
    <p class="sub">QEL integrates the exposed share E(t) against the arrival density f(t). Exposure stays at E0 until a post-quantum path is live, then halves every h years toward a dormant floor. Bands: ${esc(bands)}.</p>
    <p class="sub">Arrival is lognormal. The baseline median is ${sc.baseline.medianYears.toFixed(1)} years, fitted to the Global Risk Institute 2025 expert survey. Early uses a 2030 median and late a 2042 median, both with the baseline spread.</p>
    <p class="sub">Chain stage scale: ${list(Q.stageScale)}. Institution stage scale: ${list(Q.institutionStageScale)}. The stage sets how soon a post-quantum path is live.</p>
    <p class="sub">Grades cluster in one band today because every tracked entity is early on the stage scale. The expected loss bar shows the gap inside a band. Finer bands or scenario based grades are not added yet.</p>
    <h2 style="margin-top:26px">Verdicts</h2>
    <p class="sub">A verdict restates a grade in one word. Q-A and Q-B read Contained, Q-C reads At risk, Q-D and Q-E read Exposed. Risk dimensions on an entity page are derived from its inputs and carry no extra evidence.</p>
    <h2 style="margin-top:26px">Evidence</h2>
    <div class="table-wrap" style="margin-top:8px"><table><tbody>${Object.entries(Q.statusKey).map(([k, v]) => `<tr><td class="l">${chip(k)}</td><td class="l">${esc(v)}</td></tr>`).join("")}</tbody></table></div>
    <h2 style="margin-top:26px">Live feeds and coverage</h2>
    <p class="sub">The page reads three public feeds in your browser: DefiLlama chains for TVL, CoinGecko for token market caps and DefiLlama stablecoins for supply. Chains and tokens refresh every 90 seconds and stablecoins every 10 minutes. A feed that fails keeps the last good value and the sidebar shows Snapshot.</p>
    <p class="sub">The grades rebuild every six hours from the same feeds. They also age with the clock, because arrival years are counted from the build date. A stage changes only when a person reviews a new public document, so feeds move values and never move a stage. The Changes page logs every stage, evidence and grade change between builds.</p>
    <p class="sub">The chain list is every chain DefiLlama tracks, ${n("chain")} today. A chain with no reviewed evidence is held at stage 0. Assets are each chain's own token plus the largest USD stablecoins. A stablecoin is tracked on every chain holding 5% or more of its supply and skipped when graded chains hold under half. Tokens with no published supply per chain are not tracked yet.</p>
    <p class="sub">Institutions are listed by name from public registers of large banks, payment networks, exchanges, central banks and crypto firms, ${n("bank") + n("payments") + n("market_infra") + n("central_bank") + n("crypto_firm")} in all. A listing is not a finding. Each stays unrated until someone reviews a public document on its migration plan.</p>
    <h2 style="margin-top:26px">Roadmap data</h2>
    <p class="sub">The Roadmap page and the roadmap panel on an entity page use the postAIstatus.com tracker by Adithya, licensed CC BY 4.0, which we copy every six hours. Its rows are one person's summary with source links and can be wrong. They give context and review leads. They never set a stage or a grade here.</p>
    <h2 style="margin-top:26px">Parameters and sources</h2>
    <p class="sub">Kind says how solid each input is. Structural follows from how the system works, measured comes from dated data, proxy is measured on an analog, assumption is stated and not measured.</p>
    <div class="table-wrap"><table><thead><tr><th class="l">Input</th><th class="l">Kind</th><th>Value</th><th>Range</th><th class="l">Basis</th><th class="l">Sources</th></tr></thead><tbody>${prow}</tbody></table></div>
    <p class="sub">Latency data behind years per stage, from each change's draft date to its mainnet fork.</p>
    <div class="table-wrap"><table><thead><tr><th class="l">Change</th><th>Drafted</th><th>Live</th><th>Years</th></tr></thead><tbody>${ds}</tbody></table></div>
    <h2 style="margin-top:26px">Limits</h2>
    <p class="sub">Latency rests on three Ethereum upgrades and is applied to every entity as a proxy. Half-life is a Bitcoin analog. The dormant floor and the institutional exposed share are assumptions. Oracle signers, asset issuer keys and administrator keys are not scored.</p><p class="sub">A chain with no evidence found is held at stage 0. An institution with no reviewed evidence gets no grade, because silence from an institution is not a finding. Treat every grade as a provisional estimate and use the ranges.</p>
    <h2 style="margin-top:26px">Independence</h2>
    <p class="sub">No entity pays for a grade or a change to one. The maintainer does business development for onchain lending teams, and none of them is graded here. Any entity with a commercial tie to the maintainer will carry a disclosure next to its grade.</p>`;
  };

  // Search palette
  const pal = document.getElementById("pal"), palQ = document.getElementById("pal-q"), palL = document.getElementById("pal-list");
  let palSel = 0, palHits = [];
  const palDraw = () => {
    const n = palQ.value.trim().toLowerCase();
    const score = (e) => { const nm = e.name.toLowerCase(), sy = (e.symbol ?? "").toLowerCase(); return nm === n || sy === n ? 0 : nm.startsWith(n) || sy.startsWith(n) ? 1 : nm.includes(n) ? 2 : sy.includes(n) || (e.country ?? "").toLowerCase().includes(n) ? 3 : 9; };
    palHits = (n ? Q.entities.map((e) => [score(e), e]).filter(([s]) => s < 9).sort((a, b) => a[0] - b[0] || (val(b[1]) || 0) - (val(a[1]) || 0)).map(([, e]) => e) : Q.entities.filter((e) => e.rated).sort(sorter(KEYS.exposed, -1))).slice(0, 10);
    palSel = Math.min(palSel, Math.max(0, palHits.length - 1));
    palL.innerHTML = palHits.map((e, i) => `<li role="option" class="${i === palSel ? "sel" : ""}" aria-selected="${i === palSel}"><a href="#/e/${esc(e.id)}">${esc(e.name)}<small>${esc([sectorName(e), e.symbol].filter(Boolean).join(", "))}</small></a></li>`).join("") || '<li><a href="#/all">No match. Open all entities</a></li>';
  };
  const palOpen = () => { if (!Q) return; pal.hidden = false; palQ.value = ""; palSel = 0; palDraw(); palQ.focus(); };
  const palClose = () => { pal.hidden = true; };
  document.getElementById("cmdk").addEventListener("click", palOpen);
  pal.addEventListener("click", (ev) => { if (ev.target === pal || ev.target.closest("a")) palClose(); });
  palQ.addEventListener("input", () => { palSel = 0; palDraw(); });
  palQ.addEventListener("keydown", (ev) => {
    if (ev.key === "ArrowDown") { palSel = Math.min(palHits.length - 1, palSel + 1); palDraw(); ev.preventDefault(); }
    else if (ev.key === "ArrowUp") { palSel = Math.max(0, palSel - 1); palDraw(); ev.preventDefault(); }
    else if (ev.key === "Enter" && palHits[palSel]) { location.hash = "#/e/" + palHits[palSel].id; palClose(); }
  });
  document.addEventListener("keydown", (ev) => {
    if ((ev.key === "k" && (ev.ctrlKey || ev.metaKey)) || (ev.key === "/" && !/INPUT|SELECT|TEXTAREA/.test(document.activeElement?.tagName))) { ev.preventDefault(); palOpen(); }
    else if (ev.key === "Escape" && !pal.hidden) palClose();
  });

  const route = (keep) => {
    if (!Q) return;
    const h = location.hash.replace(/^#\/?/, "");
    const [a, b] = h.split("/");
    const cur = a === "e" ? "" : a === "s" && b ? "s/" + b : a === "" ? "home" : a;
    document.querySelectorAll("#nav a[data-r]").forEach((n) => n.classList.toggle("on", n.dataset.r === cur));
    if (a === "e" && b) entityView(decodeURIComponent(b));
    else if (a === "method") methodView();
    else if (a === "changes") changesView();
    else if (a === "roadmap") roadmapView();
    else if (a === "all") listView("");
    else if (a === "s" && b && SECTOR[b]) listView(b);
    else homeView();
    if (keep !== true) window.scrollTo(0, 0);
  };
  window.addEventListener("hashchange", () => route());
  load().then(() => { route(); refreshAll(); FEEDS.forEach(([id, ms]) => setInterval(() => runFeed(FEEDS.find((x) => x[0] === id)).then(liveTick), ms)); setInterval(recheck, 600e3); setInterval(liveTick, 15e3); })
    .catch(() => { view.innerHTML = '<p class="empty">The grades could not be loaded. Try again shortly.</p>'; });
})();
