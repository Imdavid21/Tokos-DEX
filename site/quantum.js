/* Quantum readiness view. Reads data/latest/quantum.json, committed by the build. */
(() => {
  const qgrade = (g) => `<span class="grade ${g === "Q-A" || g === "Q-B" ? "ig" : g === "Q-C" ? "sp" : "ds"}">${esc(g)}</span>`;
  const p = (n) => (n == null ? '<span class="na">—</span>' : `${(n * 100).toFixed(1)}%`);
  window.quantumView = async function () {
    let q = null;
    try { const r = await fetch("data/latest/quantum.json", { cache: "no-store" }); q = r.ok ? await r.json() : null; } catch { /* missing */ }
    const crumb = `<div class="crumb"><a href="#/">Earn</a><span>/</span><span>Quantum</span></div>`;
    if (!q) return `${crumb}<h1 class="d-title">Quantum readiness</h1><p class="empty"><b>No data yet</b><span>The quantum file has not been published.</span></p>`;
    const rows = q.chains.map((c) => `<tr>
      <td class="t-left sym"><a class="row-link" href="#/chain/${c.chainId}">${esc(c.chain)}</a></td>
      <td>${qgrade(c.grade)}</td><td>${p(c.qel.baseline)}</td><td>${p(c.qel.early)} <span class="dim">${esc(c.gradeEarly)}</span></td><td>${p(c.qel.late)} <span class="dim">${esc(c.gradeLate)}</span></td>
      <td title="${esc(c.stageBasis)}">${c.stage} <span class="dim">${esc(c.stageStatus)}</span></td><td>${c.params.availYears.toFixed(1)}y</td><td>${usd(c.supplyUsd)}</td></tr>`).join("");
    const L = q.layers, mk = L.markets;
    const prow = L.protocols.map((x) => `<tr><td class="t-left sym"><a class="row-link" href="#/protocol/${encodeURIComponent(x.protocol)}">${esc(x.protocolName)}</a></td><td>${qgrade(x.grade)}</td><td>${p(x.qel.baseline)}</td><td>${p(x.qel.early)}</td><td>${p(x.qel.late)}</td><td class="t-left dim">${esc(x.chains.join(", "))}</td><td>${usd(x.supplyUsd)}</td></tr>`).join("");
    const vrow = L.vaults.slice().sort((a, b) => (b.totalAssetsUsd ?? 0) - (a.totalAssetsUsd ?? 0)).slice(0, 25).map((v) => `<tr><td class="t-left sym"><a class="row-link" href="#/vault/${encodeURIComponent(v.id)}">${esc(v.name)}</a></td><td>${qgrade(v.grade)}</td><td>${p(v.qel.baseline)}</td><td class="t-left dim">${esc(v.chain)}</td><td>${usd(v.totalAssetsUsd)}</td></tr>`).join("");
    const KIND = { structural: "ig", measured: "ig", sourced: "ig", inherited: "ig", proxy: "sp", assumption: "ds", default: "ds" };
    const kindTag = (k) => `<span class="grade ${KIND[k] || "nr"}">${esc(k)}</span>`;
    const links = (ss) => (ss && ss.length ? ss.map((s) => `<a class="row-link" href="${esc(s.url)}" rel="noopener">${esc(s.title)}</a>`).join("<br>") : '<span class="na">none</span>');
    const P = q.parameters;
    const prow2 = Object.keys(P).map((k) => `<tr><td class="t-left sym">${esc(P[k].label)}</td><td>${kindTag(P[k].kind)}</td><td>${P[k].value}</td><td>${P[k].range ? `${P[k].range[0]} to ${P[k].range[1]}` : '<span class="na">—</span>'}</td><td class="t-left dim">${esc(P[k].basis)}<br><span class="na">Limits: ${esc(P[k].limits)}</span></td><td class="t-left">${links(P[k].sources)}</td></tr>`).join("");
    const ds = P.yearsPerStage.dataset.map((d) => `<tr><td class="t-left">${esc(d.item)}</td><td>${esc(d.created)}</td><td>${esc(d.activated)} <span class="dim">${esc(d.fork)}</span></td><td>${d.years.toFixed(2)}</td></tr>`).join("");
    const brk = q.chains.map((c) => `<details class="inputs"><summary class="sub-title">${esc(c.chain)} ${qgrade(c.grade)} ${p(c.qel.baseline)}, path live about ${c.pathLiveYear}, evidence ${(c.evidenceCoverage * 100).toFixed(0)}%</summary>
      <div class="table-wrap"><table class="grid"><thead><tr><th class="t-left">Input</th><th class="t-left">Kind</th><th class="t-num">Value</th><th class="t-left">Basis</th><th class="t-left">Sources</th></tr></thead><tbody>${c.breakdown.map((b) => `<tr><td class="t-left sym">${esc(b.label)}</td><td class="t-left">${kindTag(b.kind)}</td><td>${b.value}</td><td class="t-left dim">${esc(b.basis)}</td><td class="t-left">${links(b.sources)}</td></tr>`).join("")}</tbody></table></div>
      <p class="d-sub">Sensitivity at baseline arrival, one input moved to the end of its range: years per stage ${p(c.sensitivity.yearsPerStage[0])} to ${p(c.sensitivity.yearsPerStage[1])}, half-life ${p(c.sensitivity.halfLifeYears[0])} to ${p(c.sensitivity.halfLifeYears[1])}, dormant floor ${p(c.sensitivity.dormant[0])} to ${p(c.sensitivity.dormant[1])}.</p></details>`).join("");
    const bands = q.gradeBands.map((b) => `${b.grade} ${b.below == null ? "35% or more" : "under " + (b.below * 100) + "%"}`).join(", ");
    const sc = q.scenarios;
    return `${crumb}<h1 class="d-title">Quantum readiness</h1>
    <p class="d-sub">Quantum expected loss: the share of a chain's value still exposed on the day a quantum computer can break its signatures, averaged over a published range of arrival dates. Shown beside the loss grades, never inside them.</p>
    <p class="d-sub"><b>${esc(q.version)}, ${esc(q.status)}.</b> ${esc(q.note)}</p>
    <div class="table-wrap"><table class="grid"><thead><tr><th class="t-left">Chain</th><th class="t-left">Grade</th><th class="t-num">QEL baseline</th><th class="t-num">Early</th><th class="t-num">Late</th><th class="t-num">Stage</th><th class="t-num">Path live in</th><th class="t-num">Supplied</th></tr></thead><tbody>${rows}</tbody></table></div>
    <section class="section"><h2 class="section-title">Markets</h2>
    <p class="d-sub">${mk.count.toLocaleString()} live markets holding ${usd(mk.supplyUsd)}, weighted QEL ${p(mk.qelBaseline)}. ${esc(mk.rule)}</p></section>
    <section class="section"><h2 class="section-title">Protocols</h2>
    <p class="d-sub">Supply weighted across each protocol's markets.</p>
    <div class="table-wrap"><table class="grid"><thead><tr><th class="t-left">Protocol</th><th class="t-left">Grade</th><th class="t-num">QEL baseline</th><th class="t-num">Early</th><th class="t-num">Late</th><th class="t-left">Chains</th><th class="t-num">Supplied</th></tr></thead><tbody>${prow}</tbody></table></div></section>
    <section class="section"><h2 class="section-title">Vaults</h2>
    <p class="d-sub">Largest 25 of ${L.vaults.length}. A vault takes its chain's QEL. The curator key is not assessed yet.</p>
    <div class="table-wrap"><table class="grid"><thead><tr><th class="t-left">Vault</th><th class="t-left">Grade</th><th class="t-num">QEL baseline</th><th class="t-left">Chain</th><th class="t-num">Assets</th></tr></thead><tbody>${vrow}</tbody></table></div></section>
    <section class="section"><h2 class="section-title">Parameters and sources</h2>
    <p class="d-sub">Every score uses these inputs. Kind says how solid each one is: structural follows from how the system works, measured comes from dated data, proxy is measured on an analog, assumption is stated and not measured.</p>
    <div class="table-wrap"><table class="grid"><thead><tr><th class="t-left">Input</th><th class="t-left">Kind</th><th class="t-num">Value</th><th class="t-num">Range</th><th class="t-left">Basis</th><th class="t-left">Sources</th></tr></thead><tbody>${prow2}</tbody></table></div>
    <p class="d-sub">Latency data behind years per stage, from each change's draft date to its mainnet fork.</p>
    <div class="table-wrap"><table class="grid"><thead><tr><th class="t-left">Change</th><th class="t-num">Drafted</th><th class="t-num">Live</th><th class="t-num">Years</th></tr></thead><tbody>${ds}</tbody></table></div></section>
    <section class="section"><h2 class="section-title">Breakdown by chain</h2>
    <p class="d-sub">Open a chain to see each input, its source and how far the score moves across the published ranges.</p>${brk}</section>
    <section class="section"><h2 class="section-title">Method</h2>
    <p class="d-sub">QEL integrates the exposed share E(t) against the arrival density f(t). Exposure stays at E0 until a post-quantum path is live, then halves every h years toward a dormant floor. Bands: ${esc(bands)}.</p>
    <p class="d-sub">Arrival is lognormal. Baseline median ${sc.baseline.medianYears.toFixed(1)} years, fit to the Global Risk Institute 2025 survey. Early uses a 2030 median and late a 2042 median, both with the baseline spread.</p>
    <p class="d-sub">Stage scale: ${q.stageScale.map((s, i) => `${i} ${esc(s.toLowerCase())}`).join(", ")}. Hover a stage for its evidence. Evidence kinds: primary (the chain's own material), inherited (from its parent stack), default (nothing found, stage 0 assumed).</p>
    <p class="d-sub">Oracle signers, asset issuers and admin keys are not assessed. The dormant floor is assumed zero, half-life is a Bitcoin proxy and latency comes from three Ethereum upgrades, so read grades as provisional estimates and use the ranges. The data is <a class="row-link" href="data/latest/quantum.json">quantum.json</a>.</p></section>`;
  };

  // Home strip: headline numbers from the same file, shown under the hero.
  window.quantumHome = function (st) {
    const el = document.getElementById("qhome"); const q = st.quantum; if (!el || !q) return;
    const L = q.layers, ev = q.chains.filter((c) => c.stageStatus === "primary" || c.stageStatus === "inherited").length;
    el.innerHTML = `${tiles([{ label: "Weighted QEL", value: p(L.markets.qelBaseline), sub: "supply weighted, baseline arrival" }, { label: "Chains with sourced stage", value: `${ev} of ${q.chains.length}`, sub: "others assumed stage 0" }, { label: "Grade status", value: esc(q.status), sub: "provisional, see parameter sources" }])}<p class="d-sub"><a class="row-link" href="#/quantum">Open the quantum readiness tables</a></p>`;
  };
})();
