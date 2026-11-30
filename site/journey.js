/* Journey layer: find yield for a risk level, read a verdict, watch what matters, see what changed.
   Loaded after app.js and charts.js; uses their globals. */

/* ---- watchlist (per browser, light convenience only) ---- */
const WKEY = "lending.watch";
function watchList() { try { return JSON.parse(localStorage.getItem(WKEY) || "[]"); } catch { return []; } }
function setWatch(ids) { try { localStorage.setItem(WKEY, JSON.stringify(ids)); } catch { /* storage blocked */ } }
const isWatched = (id) => watchList().includes(id);
const star = (id) => `<button type="button" class="star${isWatched(id) ? " on" : ""}" data-w="${esc(id)}" title="watch" aria-label="watch">${isWatched(id) ? "★" : "☆"}</button>`;
document.addEventListener("click", (e) => {
  const b = e.target.closest?.(".star");
  if (!b) return;
  e.preventDefault();
  const id = b.dataset.w, cur = watchList(), next = cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id];
  setWatch(next);
  document.querySelectorAll(`.star[data-w="${CSS.escape(id)}"]`).forEach((x) => { x.classList.toggle("on", next.includes(id)); x.textContent = next.includes(id) ? "★" : "☆"; });
  const w = $("watch-box"); if (w) w.innerHTML = watchBox();
});

/* ---- find yield for your risk ---- */
const RISK = { cons: { label: "Conservative", sub: "BBB or better", max: 3 }, bal: { label: "Balanced", sub: "BB or better", max: 5 }, any: { label: "Any rated", sub: "all grades", max: 99 } };
const earn = { asset: null, risk: "cons" };
const gIdx = (g) => GRADE_ORDER.indexOf(g);
const ratedLive = () => live().filter((m) => m.grade && m.grade !== "NR" && state.rating.get(m.id)?.riskAdjustedApy != null);

function earnAssets() {
  const t = new Map(); for (const m of ratedLive()) t.set(m.loanSymbol, (t.get(m.loanSymbol) ?? 0) + (m.supplyUsd ?? 0));
  return [...t.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6).map((x) => x[0]);
}
function earnRows() {
  const lim = RISK[earn.risk].max;
  return ratedLive().filter((m) => (!earn.asset || m.loanSymbol === earn.asset) && gIdx(m.grade) <= lim && (m.supplyUsd ?? 0) >= 1e6 && m.supplyApy < 0.5)
    .sort((a, b) => state.rating.get(b.id).riskAdjustedApy - state.rating.get(a.id).riskAdjustedApy);
}
function earnTable() {
  const rows = earnRows().slice(0, 10);
  if (!rows.length) return `<p class="notice">No ${RISK[earn.risk].sub.toLowerCase()} market for ${esc(earn.asset ?? "any asset")} right now. Nothing in this set clears the bar right now. Try Balanced, or another asset.</p>`;
  return `<div class="table-wrap"><table class="grid"><thead><tr><th></th><th class="t-left">Grade</th><th class="t-left">Market</th><th class="t-left">Venue</th><th class="t-num">Supplied</th><th class="t-num">Supply APY</th><th class="t-num">Expected loss</th><th class="t-num">Risk adjusted</th></tr></thead><tbody>${rows.map((m) => { const r = state.rating.get(m.id); return `<tr><td>${star(m.id)}</td><td class="t-left">${gradeBadge(m.grade, m)}</td><td class="t-left sym"><a class="row-link" href="#/market/${enc(m.id)}">${esc(m.collateralSymbol)} / ${esc(m.loanSymbol)}</a></td><td class="t-left dim">${esc(m.protocolName)} ${esc(m.chain)}</td><td>${usd(m.supplyUsd)}</td><td>${apy(m.supplyApy)}</td><td>${pct(r.expectedLoss, 2)}</td><td><b>${apy(r.riskAdjustedApy)}</b></td></tr>`; }).join("")}</tbody></table></div>`;
}
function earnPanel() {
  const assets = earnAssets(); if (!earn.asset) earn.asset = assets.includes("USDC") ? "USDC" : assets[0] ?? null;
  return `<h2 class="section-title">Where should it go?</h2>
  <p class="d-sub">Pick the asset you lend and the risk you accept. Markets rank by yield after modeled losses, not by headline APY.</p>
  <div class="chips">${assets.map((a) => `<button type="button" class="chip${earn.asset === a ? " on" : ""}" data-asset="${esc(a)}">${esc(a)}</button>`).join("")}</div>
  <div class="chips">${Object.entries(RISK).map(([k, v]) => `<button type="button" class="chip${earn.risk === k ? " on" : ""}" data-risk="${k}">${v.label} <span class="dim">${v.sub}</span></button>`).join("")}</div>
  <div id="earn-table">${earnTable()}</div>
  <p class="d-sub" style="margin-top:10px">Risk adjusted APY is supply APY minus modeled expected loss. Grades are provisional and cover isolated markets only. Open a market before you deposit.</p>`;
}

/* ---- what changed and what you watch ---- */
function watchBox() {
  const ids = watchList(), rows = ids.map((id) => state.markets.find((m) => m.id === id)).filter(Boolean);
  if (!rows.length) return `<p class="d-sub">Star a market to keep it here. The list stays in this browser.</p>`;
  return `<div class="table-wrap"><table class="grid"><tbody>${rows.map((m) => `<tr><td>${star(m.id)}</td><td class="t-left">${gradeBadge(m.grade, m)}</td><td class="t-left sym"><a class="row-link" href="#/market/${enc(m.id)}">${esc(m.collateralSymbol ? m.collateralSymbol + " / " : "")}${esc(m.loanSymbol)}</a></td><td>${apy(m.supplyApy)}</td></tr>`).join("")}</tbody></table></div>`;
}
function changesBox() {
  const ch = state.actions.filter((a) => a.action !== "initiate").slice(-8).reverse().map((a) => ({ ...a, m: state.markets.find((x) => x.id === a.entityId) })).filter((a) => a.m);
  if (!ch.length) {
    const first = state.actions.length ? state.actions[0].observedAt.slice(0, 10) : null;
    return `<p class="d-sub">No grade has changed yet${first ? `. Ratings were first issued ${first}` : ""}. Upgrades and downgrades appear here after each data update.</p>`;
  }
  return `<div class="table-wrap"><table class="grid"><tbody>${ch.map((a) => `<tr><td class="t-left mono dim">${a.observedAt.slice(0, 10)}</td><td class="t-left sym"><a class="row-link" href="#/market/${enc(a.m.id)}">${esc(a.m.collateralSymbol)} / ${esc(a.m.loanSymbol)}</a></td><td class="t-left">${a.fromGrade ?? "?"} to ${a.toGrade}</td><td class="t-left ${gIdx(a.toGrade) > gIdx(a.fromGrade) ? "down" : "up"}">${gIdx(a.toGrade) > gIdx(a.fromGrade) ? "downgrade" : "upgrade"}</td></tr>`).join("")}</tbody></table></div>`;
}

function renderJourney() {
  const e = $("earn"); if (!e) return;
  e.innerHTML = earnPanel();
  const w = $("follow"); if (w) w.innerHTML = `<div class="two"><div><h3 class="sub-title">What changed</h3>${changesBox()}</div><div><h3 class="sub-title">Your watchlist</h3><div id="watch-box">${watchBox()}</div></div></div>`;
}
document.addEventListener("click", (e) => {
  const c = e.target.closest?.(".chip"); if (!c || !$("earn")?.contains(c)) return;
  if (c.dataset.asset) earn.asset = c.dataset.asset; if (c.dataset.risk) earn.risk = c.dataset.risk;
  $("earn").innerHTML = earnPanel();
});

/* ---- market verdict and alternatives ---- */
function verdict(m) {
  const r = state.rating.get(m.id);
  if (!r) return "";
  const d = r.drivers?.[0], cls = gradeClass(r.grade);
  const tone = cls === "ig" ? "Collateral buffers cover lenders in nearly every modeled path" : cls === "sp" ? "Loss is possible but not the likely outcome" : "Loss is a material possibility. Treat as speculative";
  const bt = r.backtest;
  return `<section class="verdict ${cls}"><div class="v-grade ${cls}">${esc(r.grade)}</div><div class="v-body">
    <p class="v-line"><b>${tone}.</b> The model puts the chance of losing more than 1% of principal at <b>${pslFmt(r.psl)}</b> a year${d ? `, driven mostly by ${esc(d.label.toLowerCase())} (${(d.share * 100).toFixed(0)}%)` : ""}.</p>
    <p class="v-line dim">You earn ${apy(m.supplyApy)}. After ${pct(r.expectedLoss, 2)} expected loss that is <b>${apy(r.riskAdjustedApy)}</b>.${bt ? ` Its worst 7 day collateral drop in the last year was ${pct(bt.worst7d, 0)}.` : ""} PSL range ${pslFmt(r.pslLow)} to ${pslFmt(r.pslHigh)}, ${pct(r.lgd, 0)} lost when a loss happens. Outlook ${esc(r.outlook)}, coverage ${(r.coverage * 100).toFixed(0)}%${r.stabilityHeld ? ", held by the stability rule" : ""}.</p></div><div class="v-act">${star(m.id)}</div></section>`;
}
function alternatives(m) {
  const r = state.rating.get(m.id);
  if (!r) return "";
  const alts = ratedLive().filter((x) => x.id !== m.id && x.loanSymbol === m.loanSymbol && state.rating.get(x.id).psl <= r.psl && state.rating.get(x.id).riskAdjustedApy > r.riskAdjustedApy && (x.supplyUsd ?? 0) >= 1e6)
    .sort((a, b) => state.rating.get(b.id).riskAdjustedApy - state.rating.get(a.id).riskAdjustedApy).slice(0, 4);
  return `<section class="section"><h2 class="section-title">Same asset, same or lower risk, better yield</h2>${alts.length ? `<div class="table-wrap"><table class="grid"><thead><tr><th class="t-left">Grade</th><th class="t-left">Market</th><th class="t-left">Venue</th><th class="t-num">Supplied</th><th class="t-num">Risk adjusted</th></tr></thead><tbody>${alts.map((x) => `<tr><td class="t-left">${gradeBadge(x.grade, x)}</td><td class="t-left sym"><a class="row-link" href="#/market/${enc(x.id)}">${esc(x.collateralSymbol)} / ${esc(x.loanSymbol)}</a></td><td class="t-left dim">${esc(x.protocolName)} ${esc(x.chain)}</td><td>${usd(x.supplyUsd)}</td><td><b>${apy(state.rating.get(x.id).riskAdjustedApy)}</b></td></tr>`).join("")}</tbody></table></div>` : `<p class="d-sub">No graded market beats this one at its risk level for ${esc(m.loanSymbol)}.</p>`}</section>`;
}

/* hook the home render and the market view */
const _rh = window.renderHomeCharts;
window.renderHomeCharts = function () { _rh(); renderJourney(); };
const _mv = marketView;
marketView = async function (id) {
  const html = await _mv(id), m = state.markets.find((x) => x.id === id);
  if (!m || typeof html !== "string") return html;
  const i = html.indexOf('<section class="metrics"'), v = verdict(m);
  let out = v && i > -1 ? html.slice(0, i) + v + html.slice(i) : html;
  const j = out.indexOf('<section class="section"><h2 class="section-title">Parameters');
  const a = alternatives(m);
  return a && j > -1 ? out.slice(0, j) + a + out.slice(j) : out;
};
