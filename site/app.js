/* Indenture: quantum readiness for finance and crypto. Reads data/latest/quantum.json, committed by the build. */
(() => {
  const view = document.getElementById("view");
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const pct = (n) => (n == null ? '<span class="dim">n/a</span>' : `${(n * 100).toFixed(1)}%`);
  const KIND = { structural: "ok", measured: "ok", sourced: "ok", inherited: "ok", primary: "ok", secondary: "warn", proxy: "warn", assumption: "bad", default: "bad", unrated: "" };
  const chip = (t, cls) => `<span class="chip ${cls ?? KIND[t] ?? ""}">${esc(t)}</span>`;
  const gcls = (g) => (g ? "g" + g.slice(-1) : "");
  const grade = (g) => (g ? `<span class="grade ${gcls(g)}">${esc(g)}</span>` : '<span class="grade nr">Not rated</span>');
  const SECTOR = {};
  let Q = null, REF = 2026.93;
  const state = { q: "", sector: "", ratedOnly: false, sort: "name", dir: 1 };

  const load = async () => {
    const r = await fetch("data/latest/quantum.json", { cache: "no-store" });
    if (!r.ok) throw new Error("missing");
    Q = await r.json();
    Q.sectors.forEach((s) => (SECTOR[s.id] = s.label));
    const d = new Date(Q.referenceDate + "T00:00:00Z");
    REF = d.getUTCFullYear() + (d - Date.UTC(d.getUTCFullYear(), 0, 1)) / 31557600000;
    document.getElementById("foot-meta").textContent = `Grades are ${Q.status}. ${Q.version}, built ${Q.generatedAt.slice(0, 10)}.`;
  };
  const links = (ss) => (ss && ss.length ? `<span class="links">${ss.map((s) => `<a href="${esc(s.url)}" rel="noopener">${esc(s.title)}</a>`).join("")}</span>` : '<span class="dim">none</span>');
  const sectorName = (e) => SECTOR[e.sector] ?? e.sector;
  const yr = (t) => Math.floor(REF + t);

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
    W = 560; H = 330; AF = 15;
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
  const sim = (e, sc) => {
    const p = e.params; let q = 0;
    for (let t = 0.0125; t < 150; t += 0.025) q += expo(t, p) * f(t, sc.medianYears, sc.sigma) * 0.025;
    return q;
  };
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

  // Home
  const barPos = (q) => { const b = [0, 0.01, 0.05, 0.15, 0.35, 0.6]; for (let i = 0; i < 5; i++) if (q <= b[i + 1]) return (i + (q - b[i]) / (b[i + 1] - b[i])) / 5; return 1; };
  const GC = { A: "var(--gA)", B: "var(--gB)", C: "var(--gC)", D: "var(--gD)", E: "var(--gE)" };
  const homeView = () => {
    const ents = Q.entities, rated = ents.filter((e) => e.rated).length;
    const cards = Q.sectors.map((s) => `<a class="card ${state.sector === s.id ? "on" : ""}" href="#/s/${s.id}">${esc(s.label)} <span>${s.rated} of ${s.count} graded</span></a>`).join("");
    const sourced = ents.filter((e) => e.sector === "chain" && e.stageStatus !== "default").length, chains = ents.filter((e) => e.sector === "chain").length;
    view.innerHTML = `<section class="hero"><canvas class="halftone" aria-hidden="true"></canvas>
      <h1>Quantum readiness for <em>finance</em> and crypto</h1>
      <p class="lede">How much of a bank, payment network, asset or blockchain is still exposed on the day a quantum computer can break today's signatures. Every grade links to its evidence, and an entity with no reviewed evidence gets no grade.</p>
      <div class="facts"><div class="stat"><span>Entities graded</span><b>${rated} of ${ents.length}</b><small>${Q.sectors.length} sectors tracked</small></div><div class="stat"><span>Chains with a sourced stage</span><b>${sourced} of ${chains}</b><small>others held at stage 0</small></div><div class="stat"><span>Grade status</span><b>${esc(Q.status)}</b><small>see method for inputs</small></div></div>
      <button type="button" class="herosearch" id="herosearch"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg><span>Search banks, chains and assets</span></button></section>
    <h2>When quantum arrives</h2><p class="sec-sub">Grades average over a range of arrival dates. These three scenarios are the ones every entity is scored against.</p>${heroChart()}
    <div class="notice">Most graded entities land in Q-C, so read the expected loss, the migration stage and the evidence together. Institutions are graded from public statements only and say nothing about internal systems.</div>
    <h2 id="list">Sectors</h2><div class="cards"><a class="card ${state.sector === "" ? "on" : ""}" href="#/">All sectors <span>${ents.length}</span></a>${cards}</div>
    <div class="controls"><input type="search" id="q" placeholder="Search by name, symbol or country" aria-label="Search entities" value="${esc(state.q)}"><select id="sec" aria-label="Sector"><option value="">All sectors</option>${Q.sectors.map((s) => `<option value="${s.id}" ${state.sector === s.id ? "selected" : ""}>${esc(s.label)}</option>`).join("")}</select><label class="check"><input type="checkbox" id="ro" ${state.ratedOnly ? "checked" : ""}> Graded only</label></div>
    <div class="table-wrap"><table id="tbl"><thead><tr><th class="l sortable" data-k="name">Entity</th><th class="l sortable" data-k="grade">Grade</th><th class="sortable" data-k="qel">Expected loss</th><th class="l hide-s sortable" data-k="stage">Migration stage</th><th class="l hide-s sortable" data-k="stageStatus">Evidence</th></tr></thead><tbody id="rows"></tbody></table></div>
    <p class="note-s" id="count"></p>`;
    const draw = () => {
      const key = { name: (e) => e.name.toLowerCase(), grade: (e) => e.grade ?? "~", qel: (e) => e.qel?.baseline ?? 9, stage: (e) => e.stage ?? -1, stageStatus: (e) => e.stageStatus }[state.sort];
      const needle = state.q.trim().toLowerCase();
      const xs = Q.entities.filter((e) => (!state.sector || e.sector === state.sector) && (!state.ratedOnly || e.rated) && (!needle || `${e.name} ${e.symbol ?? ""} ${e.country ?? ""}`.toLowerCase().includes(needle)))
        .sort((a, b) => { const x = key(a), y = key(b); return (x < y ? -1 : x > y ? 1 : 0) * state.dir; });
      document.getElementById("rows").innerHTML = xs.map((e) => {
        const sub = [sectorName(e), e.symbol, e.country].filter(Boolean).join(", ");
        const exp = e.qel ? `<div class="exp"><div class="bar" aria-hidden="true"><b style="width:${(barPos(e.qel.baseline) * 100).toFixed(1)}%;background:${GC[e.grade.slice(-1)]}"></b></div><span>${(e.qel.baseline * 100).toFixed(1)}%</span></div>` : '<span class="dim">n/a</span>';
        const pips = e.stage == null ? '<span class="dim">n/a</span>' : `<span class="pips" title="Stage ${e.stage} of 5">${[0, 1, 2, 3, 4, 5].map((i) => `<i class="${i <= e.stage ? "f" : ""}"></i>`).join("")}</span>`;
        return `<tr><td class="l who"><a href="#/e/${esc(e.id)}">${esc(e.name)}</a><small>${esc(sub)}</small></td><td class="l">${grade(e.grade)}</td><td>${exp}</td><td class="l hide-s">${pips}</td><td class="l hide-s"><span class="ev ${KIND[e.stageStatus] ?? ""}"><i></i>${esc(e.stageStatus)}</span></td></tr>`;
      }).join("") || '<tr><td class="l" colspan="5">No entity matches. Clear the search or the filters.</td></tr>';
      document.querySelectorAll("#tbl th.sortable").forEach((th) => th.toggleAttribute("aria-sort", th.dataset.k === state.sort) || th.removeAttribute("aria-sort"));
      document.getElementById("count").textContent = `${xs.length} of ${Q.entities.length} entities shown. On the loss bar each grade band takes an equal width, so the five bands read evenly. Stage runs 0 to 5 on a scale that differs for chains and institutions, see the method page.`;
    };
    draw();
    halftone();
    document.getElementById("herosearch").addEventListener("click", () => { document.getElementById("list").scrollIntoView({ behavior: "smooth" }); setTimeout(() => document.getElementById("q").focus({ preventScroll: true }), 350); });
    document.getElementById("q").addEventListener("input", (ev) => { state.q = ev.target.value; draw(); });
    document.getElementById("sec").addEventListener("change", (ev) => { state.sector = ev.target.value; draw(); document.querySelectorAll(".card").forEach((c) => c.classList.toggle("on", c.getAttribute("href") === (state.sector ? "#/s/" + state.sector : "#/"))); });
    document.getElementById("ro").addEventListener("change", (ev) => { state.ratedOnly = ev.target.checked; draw(); });
    document.querySelectorAll("#tbl th.sortable").forEach((th) => th.addEventListener("click", () => { const k = th.dataset.k; state.dir = state.sort === k ? -state.dir : 1; state.sort = k; draw(); }));
  };

  // Entity
  const entityView = (id) => {
    const e = Q.entities.find((x) => x.id === id);
    if (!e) { view.innerHTML = `<p class="empty">No entity with that id. <a href="#/">Back to the grades</a>.</p>`; return; }
    const scale = e.stageScale === "institution" ? Q.institutionStageScale : Q.stageScale;
    const crumb = `<div class="crumb"><a href="#/">Grades</a><i>/</i><a href="#/s/${esc(e.sector)}">${esc(sectorName(e))}</a><i>/</i>${esc(e.name)}</div>`;
    const sub = [sectorName(e), e.symbol, e.country].filter(Boolean).join(", ");
    if (!e.rated) {
      view.innerHTML = `${crumb}<div class="ehead"><div><h1>${esc(e.name)}</h1><p>${esc(sub)}</p></div><div class="big">${grade(null)}</div></div>
      <p class="sub">${esc(e.stageBasis)} A grade needs at least one reviewed public document on the entity's migration plan. Evidence can be submitted through the source repository.</p>`;
      return;
    }
    const sc = Q.scenarios;
    const track = `<div class="track">${scale.map((n, i) => `<div class="${i < e.stage ? "f" : i === e.stage ? "now" : ""}">${esc(n)}</div>`).join("")}</div>`;
    const scen = `<div class="table-wrap"><table><thead><tr><th class="l">Arrival of a capable quantum computer</th><th>Median</th><th>Expected loss</th><th class="l">Grade</th></tr></thead><tbody>
      ${[["early", e.gradeEarly], ["baseline", e.grade], ["late", e.gradeLate]].map(([k, g]) => `<tr><td class="l">${k === "baseline" ? "<b>" : ""}${esc(sc[k].label)}${k === "baseline" ? "</b>" : ""}</td><td>${yr(sc[k].medianYears)}</td><td>${pct(e.qel[k])}</td><td class="l">${grade(g)}</td></tr>`).join("")}</tbody></table></div>`;
    const brk = `<div class="table-wrap"><table><thead><tr><th class="l">Input</th><th class="l">Kind</th><th>Value</th><th class="l">Basis</th><th class="l">Sources</th></tr></thead><tbody>${e.breakdown.map((b) => `<tr><td class="l">${esc(b.label)}</td><td class="l">${chip(b.kind)}</td><td>${esc(b.value)}</td><td class="l dim wrap-cell">${esc(b.basis)}</td><td class="l">${links(b.sources)}</td></tr>`).join("")}</tbody></table></div>`;
    const s = e.sensitivity, rng = (a) => `${pct(a[0])} to ${pct(a[1])}`;
    const sens = `<p class="sub">Baseline expected loss when one input moves to the end of its published range: years per stage ${rng(s.yearsPerStage)}, half-life ${rng(s.halfLifeYears)}, dormant floor ${rng(s.dormant)}${s.e0 ? `, exposed share ${rng(s.e0)}` : ""}.</p>`;
    let extra = "";
    if (e.sector === "asset") {
      extra = `<h2>Chains tracked</h2><p class="sub">${esc(e.note)}</p><div class="table-wrap"><table><thead><tr><th class="l">Chain</th><th class="l">Grade</th><th>Expected loss</th><th>Stage</th><th class="l">Evidence</th></tr></thead><tbody>${e.chains.map((c) => `<tr><td class="l who"><a href="#/e/${esc(c.id)}">${esc(c.name)}</a></td><td class="l">${grade(c.grade)}</td><td>${pct(c.qel)}</td><td>${c.stage}</td><td class="l"><span class="ev ${KIND[c.stageStatus] ?? ""}"><i></i>${esc(c.stageStatus)}</span></td></tr>`).join("")}</tbody></table></div>`;
      extra += e.issuer ? `<h2>Issuer</h2><p class="sub"><a href="#/e/${esc(e.issuer.id)}"><b>${esc(e.issuer.name)}</b></a> issues this asset. ${e.issuer.rated ? `Its own migration stage is ${e.issuer.stage} (${esc(e.issuer.stageStatus)}). The issuer's key surface is shown here and not scored.` : "Its migration plan has not been reviewed yet."}</p>` : "";
    }
    const note = e.indicative ? `<div class="notice">Indicative grade. This institution is scored with the same arrival model as chains. The migration stage comes from public statements, and the exposed share is an assumption of 1. It says nothing about internal systems.</div>` : "";
    view.innerHTML = `${crumb}<div class="ehead"><div><h1>${esc(e.name)}</h1><p>${esc(sub)}</p></div>
      <div class="big" id="bigGrade"></div></div>
      <div class="seg" role="group" aria-label="Arrival scenario">${["early", "baseline", "late"].map((k) => `<button type="button" data-k="${k}" aria-pressed="${k === "baseline"}">${k[0].toUpperCase() + k.slice(1)}, ${yr(sc[k].medianYears)}</button>`).join("")}</div>
      <figure class="figure"><div class="legend"><span><i style="background:var(--arrive-a);border:1px solid var(--arrive)"></i>Chance of arrival in each year</span><span><i style="background:var(--expo)"></i>Share still exposed</span><span><i style="background:var(--loss-a)"></i>Expected loss</span></div><div id="chart"></div>
      <figcaption>Expected loss is the red area as a share of the blue area. It grows when exposure stays high through the years a quantum computer is likely to arrive, and shrinks when a post-quantum path goes live early. Change the scenario to see how the answer moves.</figcaption></figure>
      <p class="sub">${esc(Q.statusKey[e.stageStatus])}. Evidence share ${Math.round(e.evidenceCoverage * 100)}%. A post-quantum path is assumed live around ${yr(e.params.availYears)}.</p>${note}
      <h2>Why this stage</h2>${track}<p class="sub">${esc(e.stageBasis)}</p><p class="src">${links(e.sources)}</p>
      <h2>Expected loss by arrival scenario</h2>${scen}
      <h2>Breakdown and sensitivity</h2>${brk}${sens}${extra}`;
    const paint = (k) => {
      const g = { early: e.gradeEarly, baseline: e.grade, late: e.gradeLate }[k];
      document.getElementById("chart").innerHTML = entityChart(e, k);
      document.getElementById("bigGrade").innerHTML = `${grade(g)}<div><b>${pct(e.qel[k])}</b><span>expected loss, ${esc(sc[k].label.split(",")[0].toLowerCase())} arrival</span></div>`;
      document.querySelectorAll(".seg button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.k === k)));
    };
    paint("baseline");
    document.querySelectorAll(".seg button").forEach((b) => b.addEventListener("click", () => paint(b.dataset.k)));
  };

  // Method
  const methodView = () => {
    const P = Q.parameters, sc = Q.scenarios;
    const prow = Object.keys(P).map((k) => `<tr><td class="l">${esc(P[k].label)}</td><td class="l">${chip(P[k].kind)}</td><td class="num">${P[k].value}</td><td class="num">${P[k].range ? `${P[k].range[0]} to ${P[k].range[1]}` : '<span class="dim">n/a</span>'}</td><td class="l dim wrap-cell">${esc(P[k].basis)}<br><span class="dim">Limits: ${esc(P[k].limits)}</span></td><td class="l">${links(P[k].sources)}</td></tr>`).join("");
    const ds = P.yearsPerStage.dataset.map((d) => `<tr><td class="l">${esc(d.item)}</td><td class="num">${esc(d.created)}</td><td class="num">${esc(d.activated)}</td><td class="num">${d.years.toFixed(2)}</td></tr>`).join("");
    const bands = Q.gradeBands.map((b) => `${b.grade} ${b.below == null ? "35% or more" : "under " + b.below * 100 + "%"}`).join(", ");
    const list = (a) => a.map((s, i) => `${i} ${esc(s.toLowerCase())}`).join(", ");
    view.innerHTML = `<h1>Method and sources</h1>
    <p class="lede">Quantum expected loss, QEL, is the share of an entity's value still exposed when a quantum computer can break its signatures. It is averaged over a published range of arrival dates.</p>
    <h2>Model</h2>
    <p class="sub">QEL integrates the exposed share E(t) against the arrival density f(t). Exposure stays at E0 until a post-quantum path is live, then halves every h years toward a dormant floor. Bands: ${esc(bands)}.</p>
    <p class="sub">Arrival is lognormal. The baseline median is ${sc.baseline.medianYears.toFixed(1)} years, fitted to the Global Risk Institute 2025 expert survey. Early uses a 2030 median and late a 2042 median, both with the baseline spread.</p>
    <p class="sub">Chain stage scale: ${list(Q.stageScale)}. Institution stage scale: ${list(Q.institutionStageScale)}. The stage sets how soon a post-quantum path is live.</p>
    <h2>Evidence</h2>
    <div class="table-wrap"><table><tbody>${Object.entries(Q.statusKey).map(([k, v]) => `<tr><td class="l">${chip(k)}</td><td class="l">${esc(v)}</td></tr>`).join("")}</tbody></table></div>
    <h2>Parameters and sources</h2>
    <p class="sub">Kind says how solid each input is. Structural follows from how the system works, measured comes from dated data, proxy is measured on an analog, assumption is stated and not measured.</p>
    <div class="table-wrap"><table><thead><tr><th class="l">Input</th><th class="l">Kind</th><th>Value</th><th>Range</th><th class="l">Basis</th><th class="l">Sources</th></tr></thead><tbody>${prow}</tbody></table></div>
    <p class="sub">Latency data behind years per stage, from each change's draft date to its mainnet fork.</p>
    <div class="table-wrap"><table><thead><tr><th class="l">Change</th><th>Drafted</th><th>Live</th><th>Years</th></tr></thead><tbody>${ds}</tbody></table></div>
    <h2>Limits</h2>
    <p class="sub">Latency rests on three Ethereum upgrades and is applied to every entity as a proxy. Half-life is a Bitcoin analog. The dormant floor and the institutional exposed share are assumptions. Oracle signers, asset issuer keys and administrator keys are not scored.</p><p class="sub">A chain with no evidence found is held at stage 0. An institution with no reviewed evidence gets no grade, because silence from an institution is not a finding. Treat every grade as a provisional estimate and use the ranges.</p>
    <h2>Independence</h2>
    <p class="sub">No entity pays for a grade or a change to one. The maintainer does business development for onchain lending teams, and none of them is graded here. Any entity with a commercial tie to the maintainer will carry a disclosure next to its grade.</p>
    <p class="sub">Data: <a href="data/latest/quantum.json">quantum.json</a> and <a href="data/latest/entities.csv">entities.csv</a>.</p>`;
  };

  const route = () => {
    if (!Q) return;
    const h = location.hash.replace(/^#\/?/, "");
    const [a, b] = h.split("/");
    document.querySelectorAll("#nav a[data-r]").forEach((n) => n.classList.toggle("on", n.dataset.r === (a === "method" ? "method" : "home")));
    if (a === "e" && b) entityView(decodeURIComponent(b));
    else if (a === "method") methodView();
    else { if (a === "s" && b) state.sector = b; else if (a === "") state.sector = ""; homeView(); }
    window.scrollTo(0, 0);
  };
  window.addEventListener("hashchange", route);
  load().then(route).catch(() => { view.innerHTML = '<p class="empty">The grades could not be loaded. Try again shortly.</p>'; });
})();
