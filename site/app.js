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
  let Q = null, REF = 2026.93, onLive = null;
  const state = { q: "", sector: "", ratedOnly: false, grade: "", evidence: "", stage: "", country: "", kind: "", scn: "baseline", sort: "value", dir: -1, shown: 60 };
  const PAGE = 60;
  const SCN = ["early", "baseline", "late"];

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
    document.getElementById("foot-meta").textContent = `Grades are ${Q.status}. ${Q.version}, built ${Q.generatedAt.slice(0, 10)}, ${Q.entities.length} entities. Feeds: ${FEEDS.map(([id]) => `${live.labels[id]} ${live.status[id]?.ok ? "ok" : "off"}`).join(", ")}.`;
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
  };
  const load = async () => {
    const r = await fetch("data/latest/quantum.json", { cache: "no-store" });
    if (!r.ok) throw new Error("missing");
    Q = await r.json(); hydrate();
  };
  // Pick up a newer build without a reload.
  const recheck = async () => {
    try { const r = await fetch("data/latest/quantum.json", { cache: "no-store" }); if (!r.ok) return; const n = await r.json(); if (n.generatedAt !== Q.generatedAt) { Q = n; hydrate(); route(true); liveTick(); } } catch { /* offline */ }
  };
  const links = (ss) => (ss && ss.length ? `<span class="links">${ss.map((s) => `<a href="${esc(s.url)}" rel="noopener">${esc(s.title)}</a>`).join("")}</span>` : '<span class="dim">none</span>');
  const sectorName = (e) => SECTOR[e.sector] ?? e.sector;
  const yr = (t) => Math.floor(REF + t);
  const scnName = (k) => ({ early: "Early", baseline: "Baseline", late: "Late" }[k]);

  // Model, mirrored from packages/qel so the page can draw it. Numbers shown come from the data file.
  const f = (t, m, s) => (t <= 0 ? 0 : Math.exp(-((Math.log(t) - Math.log(m)) ** 2) / (2 * s * s)) / (t * s * Math.sqrt(2 * Math.PI)));
  const expo = (t, p) => (t <= p.availYears ? p.e0 : p.dormant + (p.e0 - p.dormant) * Math.pow(2, -(t - p.availYears) / p.halfLifeYears));

  // Chart geometry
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

  // Home figure: when a capable quantum computer arrives, three scenarios
  const heroChart = () => {
    W = 720; H = 300; AF = 12;
    const small = window.innerWidth < 640; if (small) { W = 420; AF = 14; }
    const sc = Q.scenarios, ids = ["early", "baseline", "late"];
    const peak = Math.max(...ids.map((k) => { let m = 0; for (let t = 0.1; t <= SPAN; t += 0.25) m = Math.max(m, f(t, sc[k].medianYears, sc[k].sigma)); return m; }));
    const H0 = (t, k) => Y((f(t, sc[k].medianYears, sc[k].sigma) / peak) * 0.94);
    const col = { early: "var(--loss)", baseline: "var(--arrive)", late: "var(--expo)" };
    const name = { early: "Early", baseline: "Baseline", late: "Late" };
    const paths = ids.map((k) => { const a = pts((t) => H0(t, k)); return `<path d="${area(a)}" fill="${col[k]}" opacity="${k === "baseline" ? 0.16 : 0.07}"/><path class="draw" pathLength="1" d="${line(a)}" fill="none" stroke="${col[k]}" stroke-width="2.6" stroke-linejoin="round"/>`; }).join("");
    const marks = ids.map((k) => { const x = X(sc[k].medianYears); return `<line class="fade" x1="${x}" x2="${x}" y1="${Y(0)}" y2="${T + 4}" stroke="${col[k]}" stroke-dasharray="3 4" opacity=".8"/>`; }).join("");
    const svg = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Chance a capable quantum computer arrives in each year, for three scenarios. Medians: early ${yr(sc.early.medianYears)}, baseline ${yr(sc.baseline.medianYears)}, late ${yr(sc.late.medianYears)}.">${axes(false)}${paths}${marks}</svg>`;
    W = 720; H = 300; AF = 12;
    const leg = ids.map((k) => `<span><i style="background:${col[k]}"></i>${name[k]}, median ${yr(sc[k].medianYears)}</span>`).join("");
    return `<figure class="figure"><div class="legend">${leg}</div>${svg}<figcaption>When a capable quantum computer could arrive. Each curve is one scenario and the dashed line marks its median year. The baseline follows a 2025 expert survey.</figcaption></figure>`;
  };

  // Entity figure: arrival shape, exposed share, and the part that becomes expected loss
  const simP = (p, sc) => { let q = 0; for (let t = 0.0125; t < 150; t += 0.025) q += expo(t, p) * f(t, sc.medianYears, sc.sigma) * 0.025; return q; };
  const sim = (e, sc) => simP(e.params, sc);
  const entityChart = (e, k) => {
    const small = window.innerWidth < 640;
    W = small ? 420 : 720; H = 300; AF = small ? 14 : 12;
    const sc = Q.scenarios[k], p = e.params;
    let peak = 0; for (let t = 0.1; t < SPAN; t += 0.25) peak = Math.max(peak, f(t, sc.medianYears, sc.sigma));
    const dens = pts((t) => Y((f(t, sc.medianYears, sc.sigma) / peak) * 0.92));
    const loss = pts((t) => Y((expo(t, p) * f(t, sc.medianYears, sc.sigma) / peak) * 0.92));
    const ex = pts((t) => Y(expo(t, p)));
    const xm = X(sc.medianYears), xp = X(p.availYears);
    return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(e.name)}: exposed share over time against the chance of quantum arrival in the ${esc(sc.label)} scenario. Expected loss ${(sim(e, sc) * 100).toFixed(1)} percent.">${axes(true)}
      <path d="${area(dens)}" fill="var(--arrive-a)"/><path d="${line(dens)}" fill="none" stroke="var(--arrive)" stroke-width="1.6"/>
      <path d="${area(loss)}" fill="var(--loss-a)"/>
      <path d="${line(ex)}" fill="none" stroke="var(--expo)" stroke-width="2.6" stroke-linejoin="round"/>
      <line x1="${xp}" x2="${xp}" y1="${T}" y2="${Y(0)}" stroke="var(--ok)" stroke-dasharray="4 4"/><text x="${xp + 6}" y="${T + 12}" class="lbl" font-size="${small ? 14 : 12.5}" font-weight="600" fill="var(--ok)">${small ? "Path live" : "Post-quantum path live"} ${yr(p.availYears)}</text>
      <line x1="${xm}" x2="${xm}" y1="${T + 22}" y2="${Y(0)}" stroke="var(--arrive)" stroke-dasharray="4 4"/><text x="${xm + 6}" y="${T + 34}" class="lbl" font-size="${small ? 14 : 12.5}" font-weight="600" fill="var(--arrive)">${small ? "Median" : "Median arrival"} ${yr(sc.medianYears)}</text></svg>`;
  };

  // Gauge: five equal bands from Q-A to Q-E, each drawn as concentric rings, with a needle at the value.
  const barPos = (q) => { const b = [0, 0.01, 0.05, 0.15, 0.35, 0.6]; for (let i = 0; i < 5; i++) if (q <= b[i + 1]) return (i + (q - b[i]) / (b[i + 1] - b[i])) / 5; return 1; };
  const gradeOf = (q) => { for (const b of Q.gradeBands) if (b.below == null || q < b.below) return b.grade; return "Q-E"; };
  const gauge = (q, small) => {
    const cx = 160, cy = 150, r0 = 128, rings = small ? 3 : 4, gap = 0.035, pos = barPos(q), on = Math.min(4, Math.floor(pos * 5 - 1e-9));
    const pt = (r, a) => [cx + r * Math.cos(Math.PI * (1 - a)), cy - r * Math.sin(Math.PI * (1 - a))];
    const arc = (r, a0, a1) => { const [x0, y0] = pt(r, a0), [x1, y1] = pt(r, a1); return `M${x0.toFixed(1)} ${y0.toFixed(1)}A${r} ${r} 0 0 1 ${x1.toFixed(1)} ${y1.toFixed(1)}`; };
    let s = "";
    for (let i = 0; i < 5; i++) for (let k = 0; k < rings; k++) s += `<path d="${arc(r0 - k * 8, i / 5 + gap, (i + 1) / 5 - gap)}" fill="none" stroke="${GC["ABCDE"[i]]}" stroke-width="4.5" stroke-linecap="round" opacity="${i === on ? 1 : 0.3}"/>`;
    const [nx, ny] = pt(r0 - rings * 8 - 6, pos), [bx, by] = pt(r0 - rings * 8 + 4, pos);
    const tick = ["Q-A", "Q-B", "Q-C", "Q-D", "Q-E"].map((n, i) => { const [x, y] = pt(r0 + 16, (i + 0.5) / 5); return `<text x="${x.toFixed(1)}" y="${(y + 4).toFixed(1)}" text-anchor="middle" font-size="11" font-family="var(--font-mono)" fill="var(--muted)">${n}</text>`; }).join("");
    return `<svg class="gauge" viewBox="0 0 320 178" role="img" aria-label="Expected loss ${(q * 100).toFixed(1)} percent, band ${gradeOf(q)}">${s}${tick}<line x1="${cx}" y1="${cy}" x2="${nx.toFixed(1)}" y2="${ny.toFixed(1)}" stroke="var(--text)" stroke-width="2.4" stroke-linecap="round"/><circle cx="${cx}" cy="${cy}" r="6" fill="var(--text)"/><circle cx="${bx.toFixed(1)}" cy="${by.toFixed(1)}" r="3.5" fill="var(--accent)"/></svg>`;
  };

  // Halftone field: orange dots follow the baseline arrival curve, dense on the curve and thinning above it.
  const halftone = () => {
    const cv = document.querySelector(".halftone");
    if (!cv) return;
    const w = cv.clientWidth, h = cv.clientHeight, dpr = Math.min(window.devicePixelRatio || 1, 2);
    cv.width = w * dpr; cv.height = h * dpr;
    const c = cv.getContext("2d"); c.scale(dpr, dpr); c.clearRect(0, 0, w, h);
    const rgb = getComputedStyle(document.documentElement).getPropertyValue("--halftone").trim() || "234,88,12";
    const sc = Q.scenarios.baseline; let peak = 0; for (let t = 0.1; t < SPAN; t += 0.1) peak = Math.max(peak, f(t, sc.medianYears, sc.sigma));
    let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const cell = w < 700 ? 7 : 8;
    for (let y = 0; y < h; y += cell) for (let x = 0; x < w; x += cell) {
      const t = (x / w) * SPAN, yc = h * (1 - 0.1 - 0.72 * (f(t, sc.medianYears, sc.sigma) / peak));
      const dy = (yc - y) / h;
      const v = Math.min(1, dy >= 0 ? Math.exp(-((dy / 0.07) ** 2)) + Math.exp(-dy / 0.12) * 0.3 : Math.exp(-((dy / 0.26) ** 2)) * 0.9);
      if (rnd() > v * 1.05) continue;
      const r = cell * 0.5 * (0.28 + 0.72 * v) * (0.7 + rnd() * 0.5);
      c.fillStyle = `rgba(${rgb},${0.3 + 0.6 * v})`; c.beginPath(); c.arc(x + cell / 2, y + cell / 2, r, 0, 6.2832); c.fill();
    }
  };
  let ht; window.addEventListener("resize", () => { clearTimeout(ht); ht = setTimeout(halftone, 120); });

  // Theme and header
  const themeBtn = document.getElementById("theme"), bar = document.getElementById("topbar");
  themeBtn.addEventListener("click", () => {
    const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    document.querySelector('meta[name="theme-color"]').setAttribute("content", next === "dark" ? "#0e0f0c" : "#f2f1ec");
    try { localStorage.setItem("theme", next); } catch { /* storage can be unavailable */ }
    halftone();
  });
  const scrolled = () => bar.toggleAttribute("data-scrolled", window.scrollY > 24);
  scrolled(); window.addEventListener("scroll", scrolled, { passive: true });

  // Aggregates over live values
  const assets = () => Q.entities.filter((e) => e.sector === "asset" && e.rated);
  const weighted = (k) => {
    let w = 0, s = 0, n = 0;
    assets().forEach((e) => { const v = val(e); if (v > 0) { w += v; s += v * e.qel[k]; n++; } });
    return { q: w ? s / w : 0, value: w, exposed: s, n };
  };
  const seg = (name, cur, attr) => `<div class="seg" role="group" aria-label="${name}">${SCN.map((k) => `<button type="button" ${attr}="${k}" aria-pressed="${k === cur}">${scnName(k)}</button>`).join("")}</div>`;

  const donut = (parts, centre, sub) => {
    const r = 46, C = 2 * Math.PI * r, tot = parts.reduce((a, p) => a + p.n, 0) || 1; let off = 0;
    const segs = parts.filter((p) => p.n > 0).map((p) => { const len = (p.n / tot) * C, d = `<circle cx="60" cy="60" r="${r}" fill="none" stroke="${p.color}" stroke-width="12" stroke-dasharray="${Math.max(0, len - 2).toFixed(2)} ${(C - Math.max(0, len - 2)).toFixed(2)}" stroke-dashoffset="${(-off).toFixed(2)}" transform="rotate(-90 60 60)"/>`; off += len; return d; }).join("");
    return `<svg class="donut" viewBox="0 0 120 120" role="img" aria-label="${esc(centre)} ${esc(sub)}"><circle cx="60" cy="60" r="${r}" fill="none" stroke="var(--fill-2)" stroke-width="12"/>${segs}<text x="60" y="60" text-anchor="middle" font-family="var(--font-mono)" font-size="19" font-weight="500" fill="var(--text)">${esc(centre)}</text><text x="60" y="76" text-anchor="middle" font-size="9.5" fill="var(--muted)">${esc(sub)}</text></svg>`;
  };
  const arrowBtn = (href, label, scroll) => `<a class="go" href="${href}" ${scroll ? `data-scroll="${scroll}"` : ""} aria-label="${esc(label)}"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 17L17 7M8 7h9v9"/></svg></a>`;
  const tag = (t, cls) => `<span class="tag ${cls ?? ""}">${esc(t)}</span>`;

  // Home
  const homeView = () => {
    const ents = Q.entities, rated = ents.filter((e) => e.rated).length;
    const sectorCards = Q.sectors.map((s) => `<a class="card ${state.sector === s.id ? "on" : ""}" href="#/s/${s.id}">${esc(s.label)} <span>${s.count}</span></a>`).join("");
    const chains = ents.filter((e) => e.sector === "chain"), sourcedChains = chains.filter((e) => e.stageStatus !== "default").length;
    const countries = [...new Set(ents.map((e) => e.country).filter(Boolean))].sort();
    const kinds = [...new Set(ents.filter((e) => e.sector === "asset").map((e) => e.assetKind))].sort();
    const stageCount = Math.max(Q.stageScale.length, Q.institutionStageScale.length);
    view.innerHTML = `<section class="hero"><canvas class="halftone" aria-hidden="true"></canvas>
      <div class="hero-grid"><div class="hero-copy">
        <h1>Quantum readiness for <em>finance</em> and crypto</h1>
        <p class="lede">How much of a bank, payment network, asset or blockchain is still exposed on the day a quantum computer can break today's signatures. Every grade links to its evidence, and an entity with no reviewed evidence gets no grade.</p>
        <button type="button" class="herosearch" id="herosearch"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg><span>Search ${ents.length} banks, chains, assets and more</span></button>
      </div>
      <div class="gauge-card" id="gcard"></div></div></section>
    <div class="tiles" id="tiles"></div>
    <div class="trio">
      <div class="panel"><div class="ph"><h3>Evidence mix</h3>${arrowBtn("#/method", "How evidence is graded")}</div><div id="evmix"></div></div>
      <div class="panel"><div class="ph"><h3>Value by migration stage</h3>${arrowBtn("#/method", "How stages are scored")}</div><div id="bystage"></div></div>
      <div class="panel"><div class="ph"><h3>Most value exposed</h3>${arrowBtn("#/", "Browse every entity", "list")}</div><div id="top"></div></div>
    </div>
    <h2>When quantum arrives</h2><p class="sec-sub">Grades average over a range of arrival dates. These three scenarios are the ones every entity is scored against.</p>${heroChart()}
    <div class="notice">${new Set(ents.filter((e) => e.rated).map((e) => e.grade)).size === 1 ? `Every graded entity lands in ${ents.find((e) => e.rated).grade} today` : "Most graded entities land in one band today"}, so read the expected loss, the migration stage and the evidence together. Institutions are graded from public statements only and say nothing about internal systems.</div>
    <h2 id="list">Browse and filter</h2>
    <div class="cards"><a class="card ${state.sector === "" ? "on" : ""}" href="#/">All <span>${ents.length}</span></a>${sectorCards}</div>
    <div class="filters">
      <input type="search" id="q" placeholder="Search by name, symbol or country" aria-label="Search entities" value="${esc(state.q)}">
      <select id="fgrade" aria-label="Grade"><option value="">Any grade</option>${Q.gradeBands.map((b) => `<option value="${b.grade}">${b.grade}</option>`).join("")}<option value="none">Not rated</option></select>
      <select id="fev" aria-label="Evidence"><option value="">Any evidence</option>${Object.keys(Q.statusKey).map((k) => `<option value="${k}">${k}</option>`).join("")}</select>
      <select id="fstage" aria-label="Migration stage"><option value="">Any stage</option>${Array.from({ length: stageCount }, (_, i) => `<option value="${i}">Stage ${i}</option>`).join("")}</select>
      <select id="fkind" aria-label="Asset type"><option value="">Any asset type</option>${kinds.map((k) => `<option value="${esc(k)}">${esc(k)}</option>`).join("")}</select>
      <select id="fcountry" aria-label="Country or region"><option value="">Any country</option>${countries.map((c) => `<option value="${esc(c)}">${esc(c)}</option>`).join("")}</select>
      <select id="sec" aria-label="Sector"><option value="">All sectors</option>${Q.sectors.map((s) => `<option value="${s.id}">${esc(s.label)}</option>`).join("")}</select>
      <label class="check"><input type="checkbox" id="ro"> Graded only</label>
      <button type="button" class="ghost" id="clear">Clear filters</button>
      ${seg("Scenario for the table", state.scn, "data-s")}
    </div>
    <div class="table-wrap"><table id="tbl"><thead><tr><th class="l sortable" data-k="name">Entity</th><th class="l sortable" data-k="grade">Grade</th><th class="sortable" data-k="qel">Expected loss</th><th class="sortable" data-k="value">Value, live</th><th class="sortable hide-s" data-k="exposed">Value exposed</th><th class="l hide-s sortable" data-k="stage">Migration stage</th><th class="l hide-s sortable" data-k="stageStatus">Evidence</th></tr></thead><tbody id="rows"></tbody></table></div>
    <div class="more"><button type="button" class="pillbtn" id="more">Show more</button></div>
    <p class="note-s" id="count"></p>`;
    const set = (id, v) => { document.getElementById(id).value = v; };
    const syncControls = () => { set("q", state.q); set("fgrade", state.grade); set("fev", state.evidence); set("fstage", state.stage); set("fkind", state.kind); set("fcountry", state.country); set("sec", state.sector); document.getElementById("ro").checked = state.ratedOnly;
      document.querySelectorAll(".cards .card").forEach((c) => c.classList.toggle("on", c.getAttribute("href") === (state.sector ? "#/s/" + state.sector : "#/")));
      document.querySelectorAll("[data-s]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.s === state.scn))); };

    const top = () => {
      const w = weighted(state.scn), g = gradeOf(w.q);
      document.getElementById("gcard").innerHTML = `<div class="gh"><h2>Market view</h2>${seg("Scenario", state.scn, "data-g")}</div>${gauge(w.q, false)}
        <div class="gnum"><b>${(w.q * 100).toFixed(1)}%</b><span>${grade(g)}</span></div>
        <p class="gsub">Value weighted expected loss across ${w.n} assets, ${scnName(state.scn).toLowerCase()} arrival.</p>
        <button type="button" class="blackbtn" id="refresh">Refresh live feeds</button>`;
      document.querySelectorAll("[data-g]").forEach((b) => b.addEventListener("click", () => { state.scn = b.dataset.g; top(); syncControls(); draw(); }));
      document.getElementById("refresh").addEventListener("click", async (ev) => { ev.target.disabled = true; ev.target.textContent = "Refreshing"; await refreshAll(); const b = document.getElementById("refresh"); if (b) { b.disabled = false; b.textContent = "Refresh live feeds"; } });
      const w1 = weighted(state.scn);
      document.getElementById("tiles").innerHTML = [
        ["Graded entities", `${rated} of ${ents.length}`, `${ents.length - rated} awaiting evidence`, "", "#/"],
        ["Value tracked", money(w1.value), "assets, live", "live", "#/s/asset"],
        ["Value exposed", money(w1.exposed), `${scnName(state.scn).toLowerCase()} arrival, rate times value`, "", "#/s/asset"],
        ["Chains with a sourced stage", `${sourcedChains} of ${chains.length}`, "others held at stage 0", sourcedChains < chains.length / 2 ? "low" : "", "#/s/chain"],
      ].map(([t, n, s, cls, h]) => `<div class="tile"><div class="th"><span>${t}</span>${arrowBtn(h, t)}</div><b>${n}</b><small>${s}</small>${cls ? tag(cls === "live" ? "Live" : "Mostly default", cls === "live" ? "lime" : "orange") : ""}</div>`).join("");
      // evidence mix
      const base = ents.filter((e) => e.sector !== "asset"), n = (k) => base.filter((e) => e.stageStatus === k).length;
      const parts = [["primary", "var(--verdigris)"], ["inherited", "var(--amber)"], ["secondary", "var(--accent)"], ["default", "var(--ember)"], ["unrated", "var(--muted-2)"]].map(([k, color]) => ({ k, color, n: n(k) }));
      const srcd = n("primary") + n("inherited");
      document.getElementById("evmix").innerHTML = `<div class="donutbox">${donut(parts, `${Math.round((srcd / base.length) * 100)}%`, "sourced")}<ul class="leg">${parts.map((p) => `<li><i style="background:${p.color}"></i>${p.k}<b>${p.n}</b></li>`).join("")}</ul></div><p class="mini">Chains, banks, payments, market infrastructure, central banks and crypto firms. Assets inherit from their chains.</p>`;
      // value by stage
      const byStage = {}; assets().forEach((e) => { const v = val(e); if (v > 0) byStage[e.stage] = (byStage[e.stage] || 0) + v; });
      const tv = Object.values(byStage).reduce((a, b) => a + b, 0) || 1;
      document.getElementById("bystage").innerHTML = Object.keys(byStage).sort().map((s) => `<div class="prow"><div><span>Stage ${s}, ${esc((Q.stageScale[s] || "").toLowerCase())}</span><b>${((byStage[s] / tv) * 100).toFixed(1)}%</b></div><div class="prog"><i style="width:${((byStage[s] / tv) * 100).toFixed(1)}%"></i></div><small>${money(byStage[s])}</small></div>`).join("") + '<p class="mini">Share of tracked asset value by the migration stage of its weakest chain.</p>';
      // top exposed
      const rows = assets().map((e) => ({ e, x: (val(e) || 0) * e.qel[state.scn] })).sort((a, b) => b.x - a.x).slice(0, 5);
      document.getElementById("top").innerHTML = rows.map(({ e, x }) => `<a class="lrow" href="#/e/${esc(e.id)}"><span class="mark">${esc((e.symbol || e.name).slice(0, 3))}</span><span class="lname"><b>${esc(e.name)}</b><small>${esc(MKIND[e.market.kind])} ${money(val(e))}, ${(e.qel[state.scn] * 100).toFixed(1)}% loss</small></span><span class="lval"><b>${money(x)}</b>${grade(e.grade)}</span></a>`).join("");
    };

    const KEYS = { name: (e) => e.name.toLowerCase(), grade: (e) => e.grade ?? "~", qel: (e) => e.qel?.[state.scn] ?? 9, value: (e) => val(e) ?? -1, exposed: (e) => (e.qel && val(e) ? val(e) * e.qel[state.scn] : -1), stage: (e) => e.stage ?? -1, stageStatus: (e) => e.stageStatus };
    const filtered = () => {
      const needle = state.q.trim().toLowerCase();
      return Q.entities.filter((e) => (!state.sector || e.sector === state.sector) && (!state.ratedOnly || e.rated)
        && (!state.grade || (state.grade === "none" ? !e.rated : e.grade === state.grade)) && (!state.evidence || e.stageStatus === state.evidence)
        && (state.stage === "" || String(e.stage) === state.stage) && (!state.country || e.country === state.country) && (!state.kind || e.assetKind === state.kind)
        && (!needle || `${e.name} ${e.symbol ?? ""} ${e.country ?? ""}`.toLowerCase().includes(needle)));
    };
    const draw = () => {
      const key = KEYS[state.sort];
      const xs = filtered().sort((a, b) => { const x = key(a), y = key(b); return (x < y ? -1 : x > y ? 1 : a.name.localeCompare(b.name)) * (x === y ? 1 : state.dir); });
      document.getElementById("rows").innerHTML = xs.slice(0, state.shown).map((e) => {
        const sub = [sectorName(e), e.assetKind, e.symbol, e.country].filter(Boolean).join(", ");
        const q = e.qel?.[state.scn], g = e.qel ? { early: e.gradeEarly, baseline: e.grade, late: e.gradeLate }[state.scn] : null, v = val(e);
        const exp = e.qel ? `<div class="exp"><div class="bar" aria-hidden="true"><b style="width:${(barPos(q) * 100).toFixed(1)}%;background:${GC[g.slice(-1)]}"></b></div><span>${(q * 100).toFixed(1)}%</span></div>` : '<span class="dim">n/a</span>';
        const pips = e.stage == null ? '<span class="dim">n/a</span>' : `<span class="pips" title="Stage ${e.stage} of 5">${[0, 1, 2, 3, 4, 5].map((i) => `<i class="${i <= e.stage ? "f" : ""}"></i>`).join("")}</span>`;
        const vc = v == null ? '<span class="dim">n/a</span>' : `${money(v)}<small class="kind">${MKIND[e.market.kind]}</small>`;
        const ex = v != null && e.qel ? money(v * q) : '<span class="dim">n/a</span>';
        return `<tr><td class="l who"><a href="#/e/${esc(e.id)}">${esc(e.name)}</a><small>${esc(sub)}</small></td><td class="l">${grade(g)}</td><td>${exp}</td><td>${vc}</td><td class="hide-s">${ex}</td><td class="l hide-s">${pips}</td><td class="l hide-s"><span class="ev ${KIND[e.stageStatus] ?? ""}"><i></i>${esc(e.stageStatus)}</span></td></tr>`;
      }).join("") || '<tr><td class="l" colspan="7">No entity matches. Clear the search or the filters.</td></tr>';
      document.getElementById("more").hidden = xs.length <= state.shown;
      document.querySelectorAll("#tbl th.sortable").forEach((th) => (th.dataset.k === state.sort ? th.setAttribute("aria-sort", state.dir > 0 ? "ascending" : "descending") : th.removeAttribute("aria-sort")));
      document.getElementById("count").textContent = `${Math.min(xs.length, state.shown)} of ${xs.length} matching entities shown, ${Q.entities.length} tracked. On the loss bar each grade band takes an equal width. Stage runs 0 to 5 on a scale that differs for chains and institutions, see the method page.`;
    };
    top(); syncControls(); draw(); halftone();
    document.querySelectorAll("[data-scroll]").forEach((a) => a.addEventListener("click", (ev) => { ev.preventDefault(); document.getElementById(a.dataset.scroll).scrollIntoView({ behavior: "smooth" }); }));
    onLive = () => { if (document.getElementById("rows")) { top(); draw(); } };
    const bind = (id, key) => document.getElementById(id).addEventListener("change", (ev) => { state[key] = ev.target.value; state.shown = PAGE; if (key === "sector") syncControls(); draw(); });
    bind("fgrade", "grade"); bind("fev", "evidence"); bind("fstage", "stage"); bind("fkind", "kind"); bind("fcountry", "country"); bind("sec", "sector");
    document.getElementById("herosearch").addEventListener("click", () => { document.getElementById("list").scrollIntoView({ behavior: "smooth" }); setTimeout(() => document.getElementById("q").focus({ preventScroll: true }), 350); });
    document.getElementById("q").addEventListener("input", (ev) => { state.q = ev.target.value; state.shown = PAGE; draw(); });
    document.getElementById("ro").addEventListener("change", (ev) => { state.ratedOnly = ev.target.checked; state.shown = PAGE; draw(); });
    document.getElementById("clear").addEventListener("click", () => { Object.assign(state, { q: "", sector: "", ratedOnly: false, grade: "", evidence: "", stage: "", country: "", kind: "", shown: PAGE }); syncControls(); draw(); });
    document.getElementById("more").addEventListener("click", () => { state.shown += PAGE; draw(); });
    document.querySelectorAll("[data-s]").forEach((b) => b.addEventListener("click", () => { state.scn = b.dataset.s; top(); syncControls(); draw(); }));
    document.querySelectorAll("#tbl th.sortable").forEach((th) => th.addEventListener("click", () => { const k = th.dataset.k; state.dir = state.sort === k ? -state.dir : k === "name" || k === "grade" || k === "stageStatus" ? 1 : -1; state.sort = k; draw(); }));
  };

  // Entity
  const entityView = (id) => {
    const e = Q.byId.get(id);
    onLive = null;
    if (!e) { view.innerHTML = `<p class="empty">No entity with that id. <a href="#/">Back to the grades</a>.</p>`; return; }
    const scale = e.stageScale === "institution" ? Q.institutionStageScale : Q.stageScale;
    const crumb = `<div class="crumb"><a href="#/">Grades</a><i>/</i><a href="#/s/${esc(e.sector)}">${esc(sectorName(e))}</a><i>/</i>${esc(e.name)}</div>`;
    const sub = [sectorName(e), e.assetKind, e.symbol, e.country].filter(Boolean).join(", ");
    if (!e.rated) {
      view.innerHTML = `${crumb}<div class="ehead"><div><h1>${esc(e.name)}</h1><p>${esc(sub)}</p></div><div class="big">${grade(null)}</div></div>
      <p class="sub">${esc(e.stageBasis)} A grade needs at least one reviewed public document on the entity's migration plan. Evidence can be submitted through the source repository.</p>${roadBox(e)}`;
      return;
    }
    const sc = Q.scenarios;
    const track = `<div class="track">${scale.map((n, i) => `<div class="${i < e.stage ? "f" : i === e.stage ? "now" : ""}"><span class="node">${i < e.stage ? '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>' : i}</span>${esc(n)}</div>`).join("")}</div>`;
    const scen = `<div class="table-wrap"><table><thead><tr><th class="l">Arrival of a capable quantum computer</th><th>Median</th><th>Expected loss</th><th class="l">Grade</th></tr></thead><tbody>
      ${[["early", e.gradeEarly], ["baseline", e.grade], ["late", e.gradeLate]].map(([k, g]) => `<tr><td class="l">${k === "baseline" ? "<b>" : ""}${esc(sc[k].label)}${k === "baseline" ? "</b>" : ""}</td><td>${yr(sc[k].medianYears)}</td><td>${pct(e.qel[k])}</td><td class="l">${grade(g)}</td></tr>`).join("")}</tbody></table></div>`;
    const brk = `<div class="table-wrap"><table><thead><tr><th class="l">Input</th><th class="l">Kind</th><th>Value</th><th class="l">Basis</th><th class="l">Sources</th></tr></thead><tbody>${e.breakdown.map((b) => `<tr><td class="l">${esc(b.label)}</td><td class="l">${chip(b.kind)}</td><td>${esc(b.value)}</td><td class="l dim wrap-cell">${esc(b.basis)}</td><td class="l">${links(b.sources)}</td></tr>`).join("")}</tbody></table></div>`;
    const s = e.sensitivity, rng = (a) => `${pct(a[0])} to ${pct(a[1])}`;
    const sens = `<p class="sub">Baseline expected loss when one input moves to the end of its published range: years per stage ${rng(s.yearsPerStage)}, half-life ${rng(s.halfLifeYears)}, dormant floor ${rng(s.dormant)}${s.e0 ? `, exposed share ${rng(s.e0)}` : ""}.</p>`;
    let extra = "";
    if (e.sector === "asset") {
      const cs = e.chains.map((c) => ({ ...Q.byId.get(c.id), share: c.share }));
      extra = `<h2>Chains tracked</h2><p class="sub">${esc(e.note)}</p><div class="table-wrap"><table><thead><tr><th class="l">Chain</th><th class="l">Grade</th><th>Expected loss</th><th>Stage</th><th>Share of supply</th><th class="l">Evidence</th></tr></thead><tbody>${cs.map((c) => `<tr><td class="l who"><a href="#/e/${esc(c.id)}">${esc(c.name)}</a></td><td class="l">${grade(c.grade)}</td><td>${pct(c.qel.baseline)}</td><td>${c.stage}</td><td>${c.share == null ? '<span class="dim">n/a</span>' : pct(c.share)}</td><td class="l"><span class="ev ${KIND[c.stageStatus] ?? ""}"><i></i>${esc(c.stageStatus)}</span></td></tr>`).join("")}</tbody></table></div>`;
      extra += e.issuer ? `<h2>Issuer</h2><p class="sub"><a href="#/e/${esc(e.issuer.id)}"><b>${esc(e.issuer.name)}</b></a> issues this asset. ${e.issuer.rated ? `Its own migration stage is ${e.issuer.stage} (${esc(e.issuer.stageStatus)}). The issuer's key surface is shown here and not scored.` : "Its migration plan has not been reviewed yet."}</p>` : `<h2>Issuer</h2><p class="sub">${e.assetKind === "native" ? "This asset has no issuer. Its keys sit with holders." : "No issuer is linked yet, so its key surface is not assessed."}</p>`;
    }
    const note = e.indicative ? `<div class="notice">Indicative grade. This institution is scored with the same arrival model as chains. The migration stage comes from public statements, and the exposed share is an assumption of 1. It says nothing about internal systems.</div>` : "";
    // Side cards: position among peers, next stage, value exposed
    const peers = Q.entities.filter((x) => x.sector === e.sector && x.rated), better = peers.filter((x) => x.qel.baseline > e.qel.baseline).length;
    const yps = Q.parameters.yearsPerStage.value, nextStage = e.stage + 1;
    const nextQ = nextStage < scale.length ? simP({ ...e.params, availYears: Math.max(0, 3 - nextStage) * yps }, sc.baseline) : null;
    const ring = (p) => { const r = 20, C = 2 * Math.PI * r; return `<svg width="52" height="52" viewBox="0 0 52 52" aria-hidden="true"><circle cx="26" cy="26" r="${r}" fill="none" stroke="var(--fill-2)" stroke-width="6"/><circle cx="26" cy="26" r="${r}" fill="none" stroke="var(--text)" stroke-width="6" stroke-linecap="round" stroke-dasharray="${(p * C).toFixed(1)} ${C.toFixed(1)}" transform="rotate(-90 26 26)"/><text x="26" y="30" text-anchor="middle" font-size="11" font-family="var(--font-mono)" fill="var(--text)">${Math.round(p * 100)}%</text></svg>`; };
    const sideCards = () => {
      const v = val(e), q = quote(e), ex = v ? v * e.qel[state.scn] : null;
      const mcard = e.market && v != null ? `<div class="scard"><div class="sh"><span class="mark dark"></span><div><b>${esc(MKIND[e.market.kind])}</b><small>${q.price != null ? `Price $${q.price >= 1 ? q.price.toLocaleString("en-US", { maximumFractionDigits: 2 }) : q.price.toPrecision(3)}${q.change24h != null ? `, ${q.change24h >= 0 ? "up" : "down"} ${Math.abs(q.change24h).toFixed(1)}% in 24h` : ""}` : "Live market value"}</small></div></div>
        <div class="msum"><b>${money(ex)}</b><span>exposed</span><em>of ${money(v)}</em></div><div class="prog big"><i style="width:${Math.min(100, e.qel[state.scn] * 100).toFixed(1)}%"></i></div>
        <p class="mini">Expected loss rate of ${(e.qel[state.scn] * 100).toFixed(1)}% applied to the live value. It sizes the exposure and does not forecast a loss.</p></div>` : "";
      return mcard + `<div class="scard row"><div class="ringbox">${ring(peers.length ? better / peers.length : 0)}</div><div><b>Lower expected loss than ${Math.round((peers.length ? better / peers.length : 0) * 100)}% of graded ${esc(sectorName(e).toLowerCase())}.</b><small>${peers.length} graded in this group, baseline arrival.</small></div></div>
        <div class="scard row"><span class="mark lime">${nextStage < scale.length ? nextStage : "+"}</span><div><small>Next stage</small><b>${nextStage < scale.length ? esc(scale[nextStage]) : "Top of the scale"}</b>${nextQ != null && nextStage <= 3 ? `<small>Reaches baseline loss of ${(nextQ * 100).toFixed(1)}%, from ${(e.qel.baseline * 100).toFixed(1)}%.</small>` : nextQ != null ? "<small>Later stages do not move the loss further. The path is already live.</small>" : ""}</div></div>`;
    };
    view.innerHTML = `${crumb}<div class="ehead"><div><h1>${esc(e.name)}</h1><p>${esc(sub)}</p></div></div>
      <div class="egrid"><div class="gauge-card" id="egauge"></div><div class="side" id="side"></div></div>
      <figure class="figure"><div class="legend"><span><i style="background:var(--arrive-a);border:1px solid var(--arrive)"></i>Chance of arrival in each year</span><span><i style="background:var(--expo)"></i>Share still exposed</span><span><i style="background:var(--loss-a)"></i>Expected loss</span></div><div id="chart"></div>
      <figcaption>Expected loss is the red area as a share of the blue area. It grows when exposure stays high through the years a quantum computer is likely to arrive, and shrinks when a post-quantum path goes live early. Change the scenario to see how the answer moves.</figcaption></figure>
      <p class="sub">${esc(Q.statusKey[e.stageStatus])}. Evidence share ${Math.round(e.evidenceCoverage * 100)}%. A post-quantum path is assumed live around ${yr(e.params.availYears)}.</p>${note}
      <h2>Why this stage</h2>${track}<p class="sub">${esc(e.stageBasis)}</p><p class="src">${links(e.sources)}</p>
      ${roadBox(e)}
      <h2>Expected loss by arrival scenario</h2>${scen}
      <h2>Breakdown and sensitivity</h2>${brk}${sens}${extra}`;
    const paint = (k) => {
      state.scn = k;
      const g = { early: e.gradeEarly, baseline: e.grade, late: e.gradeLate }[k], q = e.qel[k];
      document.getElementById("egauge").innerHTML = `<div class="gh"><h2>Quantum expected loss</h2>${seg("Arrival scenario", k, "data-k")}</div>${gauge(q, false)}
        <div class="gnum"><b>${(q * 100).toFixed(1)}%</b><span>${grade(g)}</span></div>
        <p class="gsub">${esc(sc[k].label.split(",")[0])} arrival, median ${yr(sc[k].medianYears)}. Rated ${esc(g)}, so ${esc(({ "Q-A": "under 1%", "Q-B": "1 to 5%", "Q-C": "5 to 15%", "Q-D": "15 to 35%", "Q-E": "35% or more" })[g])} of value is still exposed.</p>
        <div class="infobox"><div><small>Evidence</small><b>${esc(e.stageStatus)}</b></div><div><small>Stage</small><b>${e.stage} of 5</b></div><div><small>Path live</small><b>${yr(e.params.availYears)}</b></div></div>
        <a class="textlink" href="#/method">What does this grade mean?</a>`;
      document.getElementById("chart").innerHTML = entityChart(e, k);
      document.querySelectorAll("#egauge .seg button").forEach((b) => b.addEventListener("click", () => paint(b.dataset.k)));
      document.getElementById("side").innerHTML = sideCards();
    };
    paint(state.scn);
    onLive = () => { if (document.getElementById("side")) document.getElementById("side").innerHTML = sideCards(); };
  };

  // Roadmap: third party tracker rows (postAIstatus.com, CC BY 4.0). Context only, never moves a grade.
  const T0 = Date.UTC(2026, 0, 1), T1 = Date.UTC(2030, 0, 1);
  const RST = { live: ["Live", "ok"], in_progress: ["In progress", "warn"], planned: ["Planned", ""], research: ["Research", ""], no_public_plan: ["No public plan", ""], not_established: ["Unconfirmed", ""] };
  const tpos = (ms) => Math.max(0, Math.min(100, ((ms - T0) / (T1 - T0)) * 100));
  const rtrack = (r) => {
    const now = tpos(new Date(Q.referenceDate + "T00:00:00Z").getTime());
    const tgt = r.date ? tpos(new Date(r.date + "T00:00:00Z").getTime()) : null;
    return `<div class="rtrack" aria-hidden="true">${[0, 25, 50, 75].map((x) => `<i style="left:${x}%"></i>`).join("")}<i class="now" style="left:${now}%"></i>${tgt != null && r.status !== "live" ? `<b style="left:${Math.min(now, tgt)}%;width:${Math.abs(tgt - now)}%"></b>` : ""}${tgt != null ? `<em style="left:${tgt}%"></em>` : ""}</div>`;
  };
  const roadRow = (r, open) => {
    const [lab, cls] = RST[r.status] ?? [r.status, ""], e = r.entity && Q.byId.get(r.entity);
    const detail = `<div class="rdet"><p>${esc(r.now)}</p>${r.next ? `<p><b>${r.kind === "chain" ? "Still missing." : "Next."}</b> ${esc(r.next)}</p>` : ""}${r.protects ? `<p><b>Covers.</b> ${esc(r.protects.toLowerCase())}${r.control ? `. <b>Who can stop it.</b> ${esc(r.control.toLowerCase())}` : ""}</p>` : ""}<p class="src">${links(r.links)}</p></div>`;
    return `<details class="rrow"${open ? " open" : ""}><summary><span class="rname"><b>${e ? `<a href="#/e/${esc(e.id)}">${esc(r.name)}</a>` : esc(r.name)}</b><small>${esc(r.headline)}</small></span>${rtrack(r)}<span class="rdate">${esc(r.dateLabel ?? "No date")}</span>${chip(lab, cls)}</summary>${detail}</details>`;
  };
  const roadBox = (e) => {
    const r = Q.tracker?.rows.find((x) => x.entity === e.id);
    return r ? `<h2>Public roadmap</h2><div class="rbox">${roadRow(r, true)}</div><p class="sub">From ${esc(Q.tracker.source)} (${esc(Q.tracker.license)}), checked ${esc(Q.tracker.checked)}. Shown for context. It does not set this grade. <span class="src"><a href="#/roadmap">All roadmaps</a></span></p>` : "";
  };
  const roadmapView = () => {
    onLive = null;
    const T = Q.tracker; if (!T) { view.innerHTML = '<p class="empty">The roadmap is not available in this build.</p>'; return; }
    let tab = "chain";
    const draw = () => {
      const rows = T.rows.filter((r) => r.kind === tab);
      const rank = (r) => (r.status === "live" ? 0 : r.date ? 1 : 2);
      rows.sort((a, b) => rank(a) - rank(b) || (a.date ?? "9").localeCompare(b.date ?? "9") || a.name.localeCompare(b.name));
      const live = rows.filter((r) => r.status === "live").length;
      document.getElementById("rmbody").innerHTML = `<p class="sub">${rows.length} ${tab === "chain" ? "chains" : "companies and protocols"}, ${live} with post-quantum live in some form. The bar runs from the build date to the date each team has published. A name links to our entity page when we track it.</p>
        <div class="rbox"><div class="rhead"><span>${tab === "chain" ? "Chain" : "Company"}</span><span class="ryears"><b>2026</b><b>2027</b><b>2028</b><b>2029</b></span><span>Date</span><span>Status</span></div>${rows.map((r) => roadRow(r)).join("")}</div>`;
    };
    view.innerHTML = `<h1>Roadmap</h1>
      <p class="lede">What each chain and infrastructure provider says is live and when the rest is planned. This is a third party tracker shown for context. It never changes a grade here, which moves only on a document we have reviewed.</p>
      <div class="seg" role="group" aria-label="Roadmap group" id="rmtabs"><button type="button" data-t="chain" aria-pressed="true">Chains</button><button type="button" data-t="infra" aria-pressed="false">Infrastructure</button></div><div id="rmbody"></div>
      <p class="sub">Data from <span class="src"><a href="${esc(T.url)}" rel="noopener">${esc(T.source)}</a></span> by ${esc(T.author)}, licensed ${esc(T.license)}, checked ${esc(T.checked)}. Rows are the author's summaries with their own source links, and may be wrong.</p>`;
    draw();
    document.querySelectorAll("#rmtabs button").forEach((b) => b.addEventListener("click", () => { tab = b.dataset.t; document.querySelectorAll("#rmtabs button").forEach((x) => x.setAttribute("aria-pressed", String(x === b))); draw(); }));
  };

  // Changes: every build compares itself with the last one
  const chgRow = (c) => `<li><span class="k">${esc(c.kind)}</span><span>${c.id && Q.byId.get(c.id) ? `<a href="#/e/${esc(c.id)}">${esc(c.name)}</a>${esc(c.text.slice(c.name.length))}` : esc(c.text)}</span></li>`;
  const changesView = () => {
    onLive = null;
    const by = {}; (Q.changes ?? []).forEach((c) => (by[c.date] = by[c.date] || []).push(c));
    view.innerHTML = `<h1>Changes</h1>
      <p class="lede">Every build compares itself with the last one. Stage, evidence and grade changes and new entities appear here. Market values move all day and are not logged.</p>
      ${Object.keys(by).sort().reverse().map((d) => `<div class="panel chgbox"><div class="ph"><h3>${esc(d)}</h3></div><ul class="chg">${by[d].map(chgRow).join("")}</ul></div>`).join("") || '<p class="empty">No changes logged yet.</p>'}`;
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
    view.innerHTML = `<h1>Method and sources</h1>
    <p class="lede">Quantum expected loss, QEL, is the share of an entity's value still exposed when a quantum computer can break its signatures. It is averaged over a published range of arrival dates.</p>
    <h2>Model</h2>
    <p class="sub">QEL integrates the exposed share E(t) against the arrival density f(t). Exposure stays at E0 until a post-quantum path is live, then halves every h years toward a dormant floor. Bands: ${esc(bands)}.</p>
    <p class="sub">Arrival is lognormal. The baseline median is ${sc.baseline.medianYears.toFixed(1)} years, fitted to the Global Risk Institute 2025 expert survey. Early uses a 2030 median and late a 2042 median, both with the baseline spread.</p>
    <p class="sub">Chain stage scale: ${list(Q.stageScale)}. Institution stage scale: ${list(Q.institutionStageScale)}. The stage sets how soon a post-quantum path is live.</p>
    <p class="sub">Grades cluster in one band today because every tracked entity is early on the stage scale. The expected loss bar shows the gap inside a band. Finer bands or scenario based grades are not added yet.</p>
    <h2>Evidence</h2>
    <div class="table-wrap"><table><tbody>${Object.entries(Q.statusKey).map(([k, v]) => `<tr><td class="l">${chip(k)}</td><td class="l">${esc(v)}</td></tr>`).join("")}</tbody></table></div>
    <h2>Live feeds and coverage</h2>
    <p class="sub">The page reads three public feeds in your browser: DefiLlama chains for TVL, CoinGecko for token market caps and DefiLlama stablecoins for supply. Chains and tokens refresh every 90 seconds and stablecoins every 10 minutes. A feed that fails keeps the last good value and the header shows Snapshot.</p>
    <p class="sub">The grades rebuild every six hours from the same feeds. They also age with the clock, because arrival years are counted from the build date. A stage changes only when a person reviews a new public document, so feeds move values and never move a stage.</p>
    <p class="sub">The chain list is every chain DefiLlama tracks, ${n("chain")} today. A chain with no reviewed evidence is held at stage 0. Assets are each chain's own token plus the largest USD stablecoins. A stablecoin is tracked on every chain holding 5% or more of its supply and skipped when graded chains hold under half. Tokens with no published supply per chain are not tracked yet.</p>
    <p class="sub">Institutions are listed by name from public registers of large banks, payment networks, exchanges, central banks and crypto firms, ${n("bank") + n("payments") + n("market_infra") + n("central_bank") + n("crypto_firm")} in all. A listing is not a finding. Each stays unrated until someone reviews a public document on its migration plan.</p>
    <h2>Roadmap data and the change log</h2>
    <p class="sub">The Roadmap page and the roadmap panel on an entity page use the postAIstatus.com tracker by Adithya, licensed CC BY 4.0, which we copy every six hours. Its rows are one person's summary with source links and can be wrong. They give context and review leads. They never set a stage or a grade here.</p>
    <p class="sub">The <span class="src"><a href="#/changes">Changes page</a></span> logs every stage, evidence and grade change and every new entity, computed by each build against the last one.</p>
    <h2>Parameters and sources</h2>
    <p class="sub">Kind says how solid each input is. Structural follows from how the system works, measured comes from dated data, proxy is measured on an analog, assumption is stated and not measured.</p>
    <div class="table-wrap"><table><thead><tr><th class="l">Input</th><th class="l">Kind</th><th>Value</th><th>Range</th><th class="l">Basis</th><th class="l">Sources</th></tr></thead><tbody>${prow}</tbody></table></div>
    <p class="sub">Latency data behind years per stage, from each change's draft date to its mainnet fork.</p>
    <div class="table-wrap"><table><thead><tr><th class="l">Change</th><th>Drafted</th><th>Live</th><th>Years</th></tr></thead><tbody>${ds}</tbody></table></div>
    <h2>Limits</h2>
    <p class="sub">Latency rests on three Ethereum upgrades and is applied to every entity as a proxy. Half-life is a Bitcoin analog. The dormant floor and the institutional exposed share are assumptions. Oracle signers, asset issuer keys and administrator keys are not scored.</p><p class="sub">A chain with no evidence found is held at stage 0. An institution with no reviewed evidence gets no grade, because silence from an institution is not a finding. Treat every grade as a provisional estimate and use the ranges.</p>
    <h2>Independence</h2>
    <p class="sub">No entity pays for a grade or a change to one. The maintainer does business development for onchain lending teams, and none of them is graded here. Any entity with a commercial tie to the maintainer will carry a disclosure next to its grade.</p>`;
  };

  const route = (keep) => {
    if (!Q) return;
    const h = location.hash.replace(/^#\/?/, "");
    const [a, b] = h.split("/");
    document.querySelectorAll("#nav a[data-r]").forEach((n) => n.classList.toggle("on", n.dataset.r === (a === "method" || a === "roadmap" ? a : a === "changes" ? "" : "home")));
    if (a === "e" && b) entityView(decodeURIComponent(b));
    else if (a === "method") methodView();
    else if (a === "roadmap") roadmapView();
    else if (a === "changes") changesView();
    else { if (a === "s" && b) state.sector = b; else if (a === "") state.sector = ""; state.shown = PAGE; homeView(); }
    if (keep !== true) window.scrollTo(0, 0);
  };
  window.addEventListener("hashchange", () => route());
  load().then(() => { route(); refreshAll(); FEEDS.forEach(([id, ms]) => setInterval(() => runFeed(FEEDS.find((x) => x[0] === id)).then(liveTick), ms)); setInterval(recheck, 600e3); setInterval(liveTick, 15e3); })
    .catch(() => { view.innerHTML = '<p class="empty">The grades could not be loaded. Try again shortly.</p>'; });
})();
