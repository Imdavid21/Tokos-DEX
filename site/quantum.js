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
    const bands = q.gradeBands.map((b) => `${b.grade} ${b.below == null ? "35% or more" : "under " + (b.below * 100) + "%"}`).join(", ");
    const sc = q.scenarios;
    return `${crumb}<h1 class="d-title">Quantum readiness</h1>
    <p class="d-sub">Quantum Expected Loss: the share of a chain's value still exposed on the day a quantum computer can break its signatures, averaged over a published range of arrival dates. Shown beside the loss grades, never inside them.</p>
    <p class="d-sub"><b>${esc(q.version)}, ${esc(q.status)}.</b> ${esc(q.note)}</p>
    <div class="table-wrap"><table class="grid"><thead><tr><th class="t-left">Chain</th><th class="t-left">Grade</th><th class="t-num">QEL baseline</th><th class="t-num">Early</th><th class="t-num">Late</th><th class="t-num">Stage</th><th class="t-num">Path live in</th><th class="t-num">Supplied</th></tr></thead><tbody>${rows}</tbody></table></div>
    <section class="section"><h2 class="section-title">Method</h2>
    <p class="d-sub">QEL integrates the exposed share E(t) against the arrival density f(t). Exposure stays at E0 until a post-quantum path is live, then halves every h years toward a dormant floor. Bands: ${esc(bands)}.</p>
    <p class="d-sub">Arrival is lognormal. Baseline median ${sc.baseline.medianYears.toFixed(1)} years, fit to the Global Risk Institute 2025 survey. Early uses a 2030 median and late a 2042 median, both with the baseline spread.</p>
    <p class="d-sub">Stage scale: ${q.stageScale.map((s, i) => `${i} ${esc(s.toLowerCase())}`).join(", ")}. Hover a stage for its evidence. A stage marked default has no primary-source check yet.</p>
    <p class="d-sub">Not yet measured, so set to stated defaults: share of value with an exposed key (1), dormant floor (0), adoption half-life (3 years) and years per stage (1.5). Grades are therefore upper bounds. The data is <a class="row-link" href="data/latest/quantum.json">quantum.json</a>.</p></section>`;
  };
})();
