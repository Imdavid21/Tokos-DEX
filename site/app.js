/* Indenture: quantum readiness for finance and crypto. Reads data/latest/quantum.json, committed by the build. */
(() => {
  const view = document.getElementById("view");
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const pct = (n) => (n == null ? '<span class="dim">n/a</span>' : `${(n * 100).toFixed(1)}%`);
  const KIND = { structural: "ig", measured: "ig", sourced: "ig", inherited: "ig", primary: "ig", secondary: "sp", proxy: "sp", assumption: "bad", default: "bad", unrated: "" };
  const chip = (t, cls) => `<span class="chip ${cls ?? KIND[t] ?? ""}">${esc(t)}</span>`;
  const grade = (e) => (e.grade ? `<span class="chip sp">${esc(e.grade)}</span>` : '<span class="chip">not rated</span>');
  const SECTOR = {};
  let Q = null;
  const state = { q: "", sector: "", ratedOnly: false, sort: "name", dir: 1 };

  const load = async () => {
    const r = await fetch("data/latest/quantum.json", { cache: "no-store" });
    if (!r.ok) throw new Error("missing");
    Q = await r.json();
    Q.sectors.forEach((s) => (SECTOR[s.id] = s.label));
    document.getElementById("foot-meta").textContent = `${Q.version}, ${Q.status}, built ${Q.generatedAt.slice(0, 10)}`;
  };

  const links = (ss) => (ss && ss.length ? ss.map((s) => `<a href="${esc(s.url)}" rel="noopener">${esc(s.title)}</a>`).join("<br>") : '<span class="dim">none</span>');
  const sectorName = (e) => SECTOR[e.sector] ?? e.sector;

  // Home
  const homeView = () => {
    const ents = Q.entities, rated = ents.filter((e) => e.rated).length;
    const cards = Q.sectors.map((s) => `<a class="card ${state.sector === s.id ? "on" : ""}" href="#/s/${s.id}"><b>${esc(s.label)}</b><span>${s.rated} graded of ${s.count}</span></a>`).join("");
    view.innerHTML = `<h1>Quantum readiness for finance and crypto</h1>
    <p class="lede">An open grade for how much of an institution's, asset's or blockchain's value is still exposed on the day a quantum computer can break today's signatures. Every grade links to its evidence, and an entity with no reviewed evidence gets no grade.</p>
    <div class="tiles"><div class="tile"><b>${ents.length}</b><span>entities tracked</span></div><div class="tile"><b>${rated}</b><span>with a grade</span></div><div class="tile"><b>${Q.sectors.length}</b><span>sectors</span></div><div class="tile"><b>${esc(Q.status)}</b><span>grade status, ${esc(Q.version)}</span></div></div>
    <div class="notice">Most graded entities land in Q-C under the published bands, so read the expected loss, the migration stage and the evidence share together. Institutions are graded from public statements only and say nothing about internal systems.</div>
    <h2>Sectors</h2><div class="cards">${cards}</div>
    <h2>Entities</h2>
    <div class="controls"><input type="search" id="q" placeholder="Search by name, symbol or country" aria-label="Search entities" value="${esc(state.q)}"><select id="sec" aria-label="Sector"><option value="">All sectors</option>${Q.sectors.map((s) => `<option value="${s.id}" ${state.sector === s.id ? "selected" : ""}>${esc(s.label)}</option>`).join("")}</select><label class="check"><input type="checkbox" id="ro" ${state.ratedOnly ? "checked" : ""}> graded only</label></div>
    <div class="table-wrap"><table id="tbl"><thead><tr><th class="l sortable" data-k="name">Entity</th><th class="l sortable" data-k="sector">Sector</th><th class="l hide-s sortable" data-k="country">Country</th><th class="l sortable" data-k="grade">Grade</th><th class="sortable" data-k="qel">QEL baseline</th><th class="sortable" data-k="stage">Stage</th><th class="l hide-s sortable" data-k="stageStatus">Evidence</th><th class="hide-s sortable" data-k="cov">Evidence share</th></tr></thead><tbody id="rows"></tbody></table></div>
    <p class="sub" id="count"></p>`;
    const draw = () => {
      const key = { name: (e) => e.name.toLowerCase(), sector: (e) => sectorName(e), country: (e) => e.country ?? "~", grade: (e) => e.grade ?? "~", qel: (e) => e.qel?.baseline ?? 9, stage: (e) => e.stage ?? -1, stageStatus: (e) => e.stageStatus, cov: (e) => e.evidenceCoverage ?? -1 }[state.sort];
      const needle = state.q.trim().toLowerCase();
      const xs = Q.entities.filter((e) => (!state.sector || e.sector === state.sector) && (!state.ratedOnly || e.rated) && (!needle || `${e.name} ${e.symbol ?? ""} ${e.country ?? ""}`.toLowerCase().includes(needle)))
        .sort((a, b) => { const x = key(a), y = key(b); return (x < y ? -1 : x > y ? 1 : 0) * state.dir; });
      document.getElementById("rows").innerHTML = xs.map((e) => `<tr><td class="l"><a href="#/e/${esc(e.id)}">${esc(e.name)}</a>${e.symbol ? ` <span class="dim mono">${esc(e.symbol)}</span>` : ""}</td><td class="l dim">${esc(sectorName(e))}</td><td class="l dim hide-s">${esc(e.country ?? "")}</td><td class="l">${grade(e)}</td><td class="num">${pct(e.qel?.baseline)}</td><td class="num">${e.stage ?? '<span class="dim">n/a</span>'}</td><td class="l hide-s">${chip(e.stageStatus)}</td><td class="num hide-s">${e.evidenceCoverage == null ? '<span class="dim">n/a</span>' : Math.round(e.evidenceCoverage * 100) + "%"}</td></tr>`).join("") || '<tr><td class="l" colspan="8">No entity matches.</td></tr>';
      document.getElementById("count").textContent = `${xs.length} of ${Q.entities.length} entities shown. Stage runs 0 to 5 on a scale that differs for chains and institutions, see the method page.`;
    };
    draw();
    document.getElementById("q").addEventListener("input", (ev) => { state.q = ev.target.value; draw(); });
    document.getElementById("sec").addEventListener("change", (ev) => { state.sector = ev.target.value; draw(); });
    document.getElementById("ro").addEventListener("change", (ev) => { state.ratedOnly = ev.target.checked; draw(); });
    document.querySelectorAll("#tbl th.sortable").forEach((th) => th.addEventListener("click", () => { const k = th.dataset.k; state.dir = state.sort === k ? -state.dir : 1; state.sort = k; draw(); }));
  };

  // Entity
  const entityView = (id) => {
    const e = Q.entities.find((x) => x.id === id);
    if (!e) { view.innerHTML = `<p class="empty">No entity with that id. <a href="#/">Back to the list</a>.</p>`; return; }
    const scale = e.stageScale === "institution" ? Q.institutionStageScale : Q.stageScale;
    const crumb = `<div class="crumb"><a href="#/">Entities</a><span>/</span><a href="#/s/${esc(e.sector)}">${esc(sectorName(e))}</a><span>/</span>${esc(e.name)}</div>`;
    const head = `<h1>${esc(e.name)}${e.symbol ? ` <span class="dim mono">${esc(e.symbol)}</span>` : ""}</h1><p class="lede">${esc(sectorName(e))}${e.country ? `, ${esc(e.country)}` : ""}</p>`;
    if (!e.rated) {
      view.innerHTML = `${crumb}${head}<div class="grade-line"><span class="grade-big nr">not rated</span></div>
      <p class="sub">${esc(e.stageBasis)} A grade needs at least one reviewed public document on the entity's migration plan. Evidence can be submitted through the source repository.</p>`;
      return;
    }
    const sc = Q.scenarios;
    const scen = `<div class="table-wrap"><table><thead><tr><th class="l">Arrival of a capable quantum computer</th><th>Median</th><th>QEL</th><th class="l">Grade</th></tr></thead><tbody>
      <tr><td class="l">${esc(sc.early.label)}</td><td class="num">${sc.early.medianYears.toFixed(1)} years</td><td class="num">${pct(e.qel.early)}</td><td class="l">${chip(e.gradeEarly, "sp")}</td></tr>
      <tr><td class="l"><b>${esc(sc.baseline.label)}</b></td><td class="num">${sc.baseline.medianYears.toFixed(1)} years</td><td class="num"><b>${pct(e.qel.baseline)}</b></td><td class="l">${chip(e.grade, "sp")}</td></tr>
      <tr><td class="l">${esc(sc.late.label)}</td><td class="num">${sc.late.medianYears.toFixed(1)} years</td><td class="num">${pct(e.qel.late)}</td><td class="l">${chip(e.gradeLate, "sp")}</td></tr></tbody></table></div>`;
    const brk = `<div class="table-wrap"><table><thead><tr><th class="l">Input</th><th class="l">Kind</th><th>Value</th><th class="l">Basis</th><th class="l">Sources</th></tr></thead><tbody>${e.breakdown.map((b) => `<tr><td class="l">${esc(b.label)}</td><td class="l">${chip(b.kind)}</td><td class="num">${esc(b.value)}</td><td class="l dim wrap-cell">${esc(b.basis)}</td><td class="l">${links(b.sources)}</td></tr>`).join("")}</tbody></table></div>`;
    const s = e.sensitivity, rng = (a) => `${pct(a[0])} to ${pct(a[1])}`;
    const sens = `<p class="sub">Baseline QEL when one input moves to the end of its published range: years per stage ${rng(s.yearsPerStage)}, half-life ${rng(s.halfLifeYears)}, dormant floor ${rng(s.dormant)}${s.e0 ? `, exposed share ${rng(s.e0)}` : ""}.</p>`;
    let extra = "";
    if (e.sector === "asset") {
      extra = `<h2>Chains tracked</h2><p class="sub">${esc(e.note)}</p><div class="table-wrap"><table><thead><tr><th class="l">Chain</th><th class="l">Grade</th><th>QEL baseline</th><th>Stage</th><th class="l">Evidence</th></tr></thead><tbody>${e.chains.map((c) => `<tr><td class="l"><a href="#/e/${esc(c.id)}">${esc(c.name)}</a></td><td class="l">${grade(c)}</td><td class="num">${pct(c.qel)}</td><td class="num">${c.stage}</td><td class="l">${chip(c.stageStatus)}</td></tr>`).join("")}</tbody></table></div>`;
      extra += e.issuer ? `<h2>Issuer</h2><p class="sub"><a href="#/e/${esc(e.issuer.id)}">${esc(e.issuer.name)}</a> issues this asset. ${e.issuer.rated ? `Its own migration stage is ${e.issuer.stage} (${esc(e.issuer.stageStatus)}). The issuer's key surface is shown here and not scored.` : "Its migration plan has not been reviewed yet."}</p>` : "";
    }
    const note = e.indicative ? `<div class="notice">Indicative grade. This institution is scored with the same arrival model as chains. The migration stage comes from public statements, and the exposed share is an assumption of 1. It says nothing about internal systems.</div>` : "";
    view.innerHTML = `${crumb}${head}<div class="grade-line"><span class="grade-big">${esc(e.grade)}</span><span>${pct(e.qel.baseline)} baseline QEL, migration stage ${e.stage} of 5 (${esc(scale[e.stage])})</span></div>
    <p class="sub">${esc(Q.statusKey[e.stageStatus])}. Evidence share ${Math.round(e.evidenceCoverage * 100)}%. A post-quantum path is assumed live in about ${e.pathLiveYear}.</p>${note}
    <h2>Expected loss by arrival scenario</h2>${scen}
    <h2>Why this stage</h2><p class="sub">${esc(e.stageBasis)}</p><p class="sub">${links(e.sources)}</p>
    <h2>Breakdown and sensitivity</h2>${brk}${sens}${extra}`;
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
