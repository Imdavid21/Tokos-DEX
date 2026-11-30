/* Charts for the lending site. Plain SVG, no dependencies. Loaded after app.js and reads its globals. */

const SVGNS = 'xmlns="http://www.w3.org/2000/svg"';
const gcls = (g) => (g ? gradeClass(g) : "nr");
const fmtPct0 = (v) => `${Math.round(v * 100)}%`;

/* ---- squarified treemap ---- */
function treemapLayout(items, W, H) {
  const total = items.reduce((a, i) => a + i.v, 0) || 1, k = (W * H) / total;
  const nodes = items.map((i) => ({ ...i, a: i.v * k })), out = [];
  let x = 0, y = 0, w = W, h = H, row = [];
  const worst = (r, len) => { const s = r.reduce((a, n) => a + n.a, 0), mx = Math.max(...r.map((n) => n.a)), mn = Math.min(...r.map((n) => n.a)); return Math.max((len * len * mx) / (s * s), (s * s) / (len * len * mn)); };
  const place = (r) => {
    const s = r.reduce((a, n) => a + n.a, 0);
    if (w >= h) { const rw = s / h; let cy = y; for (const n of r) { const nh = n.a / rw; out.push({ ...n, x, y: cy, w: rw, h: nh }); cy += nh; } x += rw; w -= rw; }
    else { const rh = s / w; let cx = x; for (const n of r) { const nw = n.a / rh; out.push({ ...n, x: cx, y, w: nw, h: rh }); cx += nw; } y += rh; h -= rh; }
  };
  for (const n of nodes) { const len = Math.min(w, h); if (!row.length || worst([...row, n], len) <= worst(row, len)) row.push(n); else { place(row); row = [n]; } }
  if (row.length) place(row);
  return out;
}

function treemapSvg(rows, { limit = 140, W = 1000, H = 420 } = {}) {
  const items = [...rows].filter((m) => (m.supplyUsd ?? 0) > 0 && m.collateralSymbol).sort((a, b) => b.supplyUsd - a.supplyUsd).slice(0, limit).map((m) => ({ v: m.supplyUsd, m }));
  if (!items.length) return "";
  const cells = treemapLayout(items, W, H).map((n) => {
    const m = n.m, c = gcls(m.grade), label = n.w > 64 && n.h > 30;
    const name = m.collateralSymbol ? `${m.collateralSymbol}/${m.loanSymbol}` : m.loanSymbol;
    return `<a href="#/market/${enc(m.id)}"><g><title>${esc(name)} | ${esc(m.protocolName)} on ${esc(m.chain)} | ${usd(m.supplyUsd)} | ${m.grade ?? "not rated"}</title>
      <rect class="tm ${c}" rx="${Math.min(6, n.w / 5, n.h / 5).toFixed(1)}" x="${n.x.toFixed(1)}" y="${n.y.toFixed(1)}" width="${Math.max(0, n.w - 1.5).toFixed(1)}" height="${Math.max(0, n.h - 1.5).toFixed(1)}"/>
      ${label ? `<text class="tm-t" x="${(n.x + 6).toFixed(1)}" y="${(n.y + 15).toFixed(1)}">${esc(name.length > Math.floor(n.w / 7) ? name.slice(0, Math.floor(n.w / 7)) : name)}</text>${n.h > 46 ? `<text class="tm-s" x="${(n.x + 6).toFixed(1)}" y="${(n.y + 29).toFixed(1)}">${usd(m.supplyUsd)}${m.grade ? ` | ${m.grade}` : ""}</text>` : ""}` : ""}</g></a>`;
  }).join("");
  return `<svg ${SVGNS} class="ch treemap" viewBox="0 0 ${W} ${H}" role="img" aria-label="Markets sized by supply and colored by grade">${cells}</svg>`;
}
const legendGrades = () => `<div class="legend"><span><i class="sw ig"></i>investment grade</span><span><i class="sw sp"></i>BB, B</span><span><i class="sw ds"></i>CCC and below</span><span><i class="sw nr"></i>not rated</span></div>`;

/* ---- scatter ---- */
function scatter({ pts, W = 640, H = 380, xlab, ylab, xmin = 0, xmax = 1, ymin = 0, ymax = 1, xt, yt, xf = (v) => v, extra = "" }) {
  const L = 52, R = 14, T = 12, B = 40, pw = W - L - R, ph = H - T - B;
  const X = (v) => L + ((xf(v) - xf(xmin)) / (xf(xmax) - xf(xmin))) * pw, Y = (v) => T + ph - ((v - ymin) / (ymax - ymin)) * ph;
  const maxS = Math.max(...pts.map((p) => p.s), 1);
  const grid = [...xt.map(([v, t]) => `<line class="gl" x1="${X(v)}" x2="${X(v)}" y1="${T}" y2="${T + ph}"/><text x="${X(v)}" y="${H - 22}" text-anchor="middle">${t}</text>`), ...yt.map(([v, t]) => `<line class="gl" y1="${Y(v)}" y2="${Y(v)}" x1="${L}" x2="${L + pw}"/><text x="${L - 6}" y="${Y(v) + 4}" text-anchor="end">${t}</text>`)].join("");
  const dots = [...pts].sort((a, b) => b.s - a.s).map((p) => `<a href="${p.href}"><circle class="dot ${p.c}" cx="${X(p.x).toFixed(1)}" cy="${Y(p.y).toFixed(1)}" r="${(3 + Math.sqrt(p.s / maxS) * 15).toFixed(1)}"><title>${esc(p.t)}</title></circle></a>`).join("");
  return `<svg ${SVGNS} class="ch" viewBox="0 0 ${W} ${H}" role="img">${grid}<text x="${L + pw / 2}" y="${H - 4}" text-anchor="middle">${xlab}</text><text transform="translate(12 ${T + ph / 2}) rotate(-90)" text-anchor="middle">${ylab}</text>${extra.replaceAll("__X", "").length ? extra : ""}${dots}</svg>`;
}
const marketTitle = (m) => `${m.collateralSymbol ? m.collateralSymbol + "/" : ""}${m.loanSymbol} | ${m.protocolName} ${m.chain} | ${usd(m.supplyUsd)} supplied | util ${pct(m.utilization, 0)} | LLTV ${m.lltv ? pct(m.lltv, 0) : "?"} | ${m.grade ?? "not rated"}`;

function riskMap(rows) {
  const pts = rows.filter((m) => (m.supplyUsd ?? 0) >= 1e6 && m.utilization != null && m.lltv).map((m) => ({ x: m.utilization, y: m.lltv, s: m.supplyUsd, c: gcls(m.grade), href: `#/market/${enc(m.id)}`, t: marketTitle(m) }));
  const lo = Math.max(0, Math.floor(Math.min(...pts.map((p) => p.y)) * 20) / 20 - 0.05);
  return `<h3 class="sub-title">Risk map</h3><p class="d-sub">Utilization against LLTV, sized by supply. Markets in the top right lend the most against thin collateral buffers.</p>${scatter({ pts, xlab: "utilization", ylab: "liquidation LTV", xmin: 0, xmax: 1, ymin: lo, ymax: 1, xt: [0, 0.25, 0.5, 0.75, 1].map((v) => [v, fmtPct0(v)]), yt: [0.5, 0.6, 0.7, 0.8, 0.9, 1].filter((v) => v >= lo).map((v) => [v, fmtPct0(v)]) })}${legendGrades()}`;
}

const sq = (v) => Math.sqrt(v);
const pslTicks = [0.001, 0.01, 0.05, 0.2, 0.5, 1].map((v) => [v, v < 0.01 ? "0.1%" : fmtPct0(v)]);
function rateRisk(rows) {
  const rated = rows.filter((m) => m.grade && m.grade !== "NR" && m.supplyApy != null && m.supplyApy < 0.4 && (m.supplyUsd ?? 0) >= 1e6);
  if (!rated.length) return "";
  const pts = rated.map((m) => ({ x: m.psl, y: m.supplyApy, s: m.supplyUsd, c: gcls(m.grade), href: `#/market/${enc(m.id)}`, t: `${marketTitle(m)} | supply APY ${pct(m.supplyApy, 2)} | PSL ${pslFmt(m.psl)}` }));
  const ymax = Math.max(0.1, Math.ceil(Math.max(...pts.map((p) => p.y)) * 20) / 20);
  const W = 640, H = 380, L = 52, R = 14, T = 12, B = 40, pw = W - L - R, ph = H - T - B;
  const X = (v) => L + (sq(v) / sq(1)) * pw, Y = (v) => T + ph - (v / ymax) * ph;
  let best = 0, d = "";
  for (const p of [...pts].sort((a, b) => a.x - b.x)) { if (p.y > best) { d += `${d ? "L" : "M"}${X(p.x)},${Y(best || p.y)}L${X(p.x)},${Y(p.y)}`; best = p.y; } }
  d += `L${L + pw},${Y(best)}`;
  return `<h3 class="sub-title">Rate against risk</h3><p class="d-sub">Supply APY against loss probability. The line is the best rate available at or below each risk level.</p>${scatter({ pts, xlab: "probability of significant loss (square root scale)", ylab: "supply APY", xmin: 0, xmax: 1, ymin: 0, ymax, xf: sq, xt: pslTicks, yt: Array.from({ length: 5 }, (_, i) => [(ymax / 4) * i, fmtPct0((ymax / 4) * i)]), extra: `<path class="frontier" d="${d}"/>` })}${legendGrades()}`;
}

function calibration(rows) {
  const k = state.ratingsFile?.calibration;
  const head = k ? tiles([
    { label: "Rank correlation with worst 7 day move", value: k.rhoWorst7d != null ? k.rhoWorst7d.toFixed(2) : "n/a", sub: `${k.backtested} markets, 1 is perfect, 0 is no skill` },
    { label: "Realized bad debt, AUC", value: k.realized?.auc != null ? k.realized.auc.toFixed(2) : "n/a", sub: k.realized ? `${k.realized.withBadDebt} of ${k.realized.markets} markets lost lender money` : "after the onchain history backfill" },
    { label: "Methodology", value: esc(state.ratingsFile?.methodologyVersion ?? ""), sub: "published with every run" },
  ]) : "";
  return head + calibrationChart(rows);
}
function calibrationChart(rows) {
  const pts = rows.filter((m) => m.grade && m.grade !== "NR").map((m) => ({ m, bt: state.rating.get(m.id)?.backtest })).filter((x) => x.bt);
  if (pts.length < 8) return `<p class="d-sub">The one year stress replay appears after the next data update.</p>`;
  const rank = (a) => { const o = a.map((v, i) => [v, i]).sort((x, y) => x[0] - y[0]), r = []; let i = 0; while (i < o.length) { let j = i; while (j + 1 < o.length && o[j + 1][0] === o[i][0]) j++; for (let k = i; k <= j; k++) r[o[k][1]] = (i + j) / 2; i = j + 1; } return r; };
  const xs = rank(pts.map((p) => p.m.psl)), ys = rank(pts.map((p) => p.bt.liquidatableShare7d)), n = xs.length;
  const mx = xs.reduce((a, b) => a + b, 0) / n, my = ys.reduce((a, b) => a + b, 0) / n;
  const rho = xs.reduce((a, x, i) => a + (x - mx) * (ys[i] - my), 0) / Math.sqrt(xs.reduce((a, x) => a + (x - mx) ** 2, 0) * ys.reduce((a, y) => a + (y - my) ** 2, 0) || 1);
  const dots = pts.map((p) => ({ x: p.m.psl, y: p.bt.liquidatableShare7d, s: p.m.supplyUsd, c: gcls(p.m.grade), href: `#/market/${enc(p.m.id)}`, t: `${marketTitle(p.m)} · worst 7 day move ${pct(p.bt.worst7d, 1)} · ${pct(p.bt.liquidatableShare7d, 0)} of debt liquidatable` }));
  const noInfo = rho < 0.3;
  return `<p class="d-sub">Each dot is a rated market. Horizontal is the model's loss probability, vertical is the share of borrower debt that its worst one year, seven day collateral move would have pushed past liquidation. If grades mean something, dots should climb to the right.</p>
    ${scatter({ pts: dots, xlab: "model PSL (square root scale)", ylab: "debt liquidatable in worst 7 days of last year", xmin: 0, xmax: 1, ymin: 0, ymax: 1, xf: sq, xt: pslTicks, yt: [0, 0.25, 0.5, 0.75, 1].map((v) => [v, fmtPct0(v)]) })}
    <p class="notice" style="margin-top:10px">Rank correlation ${rho.toFixed(2)} across ${n} markets. ${noInfo ? "That is weak. Grades do not yet line up with what last year's price moves would have done to borrowers, so treat them as unproven." : "Grades and last year's price moves broadly agree. This is a price replay, not a record of realized losses."}</p>`;
}

/* ---- home and entity hydration ---- */
function renderHomeCharts() {
  const el = $("charts-home");
  if (!el) return;
  const rows = live();
  el.innerHTML = `<h2 class="section-title">Isolated markets by grade</h2><p class="d-sub">Every graded Morpho market, sized by supply and colored by grade. Aave and Spark pools share collateral, so they are not graded or shown here.</p>${treemapSvg(rows)}${legendGrades()}
    <div style="margin-top:28px">${rateRisk(rows)}</div>`;
}
function hydrateCharts() {
  const tm = document.querySelector("[data-treemap]");
  if (tm) { const ids = new Set(tm.dataset.treemap.split("|")); tm.innerHTML = treemapSvg(live().filter((m) => ids.has(m.id)), { limit: 90, H: 320 }) + legendGrades(); }
  const c = $("calib");
  if (c) c.innerHTML = calibration(live());
}

const STRESS_BUCKETS = [[0.6, 0.35], [0.8, 0.35], [0.9, 0.2], [0.96, 0.1]], GAS = 0.002;
function stressMarket(m, r, d, mult) {
  const dp = r?.depth;
  if (!dp || !(m.borrowUsd > 0) || !m.lltv) return null;
  let loss = 0, liquidated = 0;
  for (const [o, share] of STRESS_BUCKETS) {
    const debt = m.borrowUsd * share, ltv1 = (m.lltv * o) / (1 - d);
    if (ltv1 < m.lltv) continue;
    liquidated += debt;
    const coll = debt / ltv1, slip = Math.min(0.95, dp.priceImpact * mult * Math.sqrt(coll / dp.notionalUsd));
    loss += Math.max(0, debt - coll * (1 - slip - GAS));
  }
  return { loss: Math.min(loss, m.supplyUsd), liquidated };
}
/* ---- vaults ---- */
function vaultsView() {
  const v = [...(state.vaults ?? [])].sort((a, b) => b.totalAssetsUsd - a.totalAssetsUsd);
  const crumb = `<div class="crumb"><a href="#/">Earn</a><span>/</span><span>Vaults</span></div>`;
  if (!v.length) return `${crumb}<h1 class="d-title">Vaults</h1><p class="notice">Vault data appears after the next data update.</p>`;
  const tot = sum(v, "totalAssetsUsd"), graded = v.filter((x) => x.grade);
  const mix = (x) => { const e = Object.entries(x.gradeMix ?? {}); return `<div class="mixbar">${e.map(([g, s]) => `<i class="${gradeClass(g)}" style="width:${(s * 100).toFixed(1)}%" title="${g} ${(s * 100).toFixed(0)}%"></i>`).join("")}${x.ratedShare < 1 ? `<i class="nr" style="width:${((1 - x.ratedShare) * 100).toFixed(1)}%" title="not graded ${((1 - x.ratedShare) * 100).toFixed(0)}%"></i>` : ""}</div>`; };
  const name = (id) => state.chains.find((c) => String(c.chainId) === String(id))?.chain ?? id;
  const days = (s) => (s == null ? "n/a" : s >= 86400 ? `${Math.round(s / 86400)}d` : s >= 3600 ? `${Math.round(s / 3600)}h` : `${s}s`);
  const why = (x) => (x.factors ?? []).map((f) => esc(f.note)).join("; ") || "no adjustment";
  const chip = (x) => (x.grade ? `<span class="grade ${gradeClass(x.grade)}" title="${why(x)}">${x.grade}</span>` : `<span class="grade nr" title="${why(x)}">NR</span>`);
  return `${crumb}<h1 class="d-title">Vaults</h1><p class="d-sub">A vault's grade starts from the supply weighted PSL of the graded markets it holds, then moves for concentration, timelock and whether a curator is set. Vaults with less than 80% of deposits in graded markets are not graded. Hover a grade for its adjustments.</p>
  ${tiles([{ label: "Vaults tracked", value: v.length.toLocaleString(), sub: "above $250K" }, { label: "Deposits", value: usd(tot), sub: "across all vaults" }, { label: "Graded", value: `${graded.length}`, sub: `${usd(sum(graded, "totalAssetsUsd"))} of deposits` }])}
  <div class="table-wrap scroll" style="margin-top:20px"><table class="grid"><thead><tr><th class="t-left">Grade</th><th class="t-left">Vault</th><th class="t-left">Chain</th><th class="t-num">Deposits</th><th class="t-num">Net APY</th><th class="t-num">PSL</th><th class="t-left">Mix</th><th class="t-num">Top market</th><th class="t-num">Timelock</th><th class="t-left">Adjustments</th></tr></thead><tbody>${v.slice(0, 300).map((x) => `<tr><td class="t-left">${chip(x)}</td><td class="t-left sym">${esc(x.name)}<div class="dim mono">${esc(x.asset ?? "")}</div></td><td class="t-left">${esc(name(x.chainId))}</td><td>${usd(x.totalAssetsUsd)}</td><td>${x.netApy != null ? pct(x.netApy, 2) : "n/a"}</td><td>${pslFmt(x.gradePsl ?? x.psl)}</td><td class="t-left">${mix(x)}</td><td>${x.topShare != null ? pct(x.topShare, 0) : "n/a"}</td><td>${days(x.timelockSeconds)}</td><td class="t-left dim">${why(x)}</td></tr>`).join("")}</tbody></table></div>`;
}

/* ---- screener filters, csv, global search, deltas, fee estimate ---- */
function initScreener() {
  const g = $("f-grade");
  if (!g || g.dataset.ready) return;
  g.dataset.ready = "1";
  const cnt = new Map(); for (const m of live()) if (m.grade && m.grade !== "NR") cnt.set(m.grade, (cnt.get(m.grade) ?? 0) + 1);
  g.insertAdjacentHTML("beforeend", GRADE_ORDER.filter((x) => cnt.has(x)).map((x) => `<option value="${x}">${x} (${cnt.get(x)})</option>`).join("") + `<option value="NR">not rated</option>`);
  $("csv").addEventListener("click", () => downloadCsv(state.view ?? live(), "lending-markets.csv"));
}
function downloadCsv(rows, name) {
  const cols = ["id", "protocolName", "chain", "marketName", "loanSymbol", "collateralSymbol", "grade", "psl", "supplyUsd", "borrowUsd", "utilization", "supplyApy", "borrowApy", "lltv"];
  const q = (v) => (v == null ? "" : `"${String(v).replaceAll('"', '""')}"`);
  const csv = [cols.join(","), ...rows.map((m) => cols.map((c) => q(m[c])).join(","))].join("\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" })); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

function openSearch() {
  if ($("gs")) { $("gs-q").focus(); return; }
  document.body.insertAdjacentHTML("beforeend", `<div id="gs" class="gs"><div class="gs-box"><input id="gs-q" type="search" placeholder="search markets, protocols, chains, assets" autocomplete="off" spellcheck="false"><div id="gs-r"></div></div></div>`);
  const close = () => $("gs")?.remove();
  $("gs").addEventListener("click", (e) => { if (e.target.id === "gs") close(); });
  const input = $("gs-q"); input.focus();
  const run = () => {
    const q = input.value.trim().toLowerCase();
    if (!q) { $("gs-r").innerHTML = ""; return; }
    const hits = [];
    for (const p of state.protocols) if (p.protocolName.toLowerCase().includes(q)) hits.push([`#/protocol/${enc(p.protocol)}`, p.protocolName, "protocol"]);
    for (const c of state.chains) if (c.chain.toLowerCase().includes(q)) hits.push([`#/chain/${c.chainId}`, c.chain, "chain"]);
    const syms = new Set(); for (const m of live()) if (m.loanSymbol && m.loanSymbol.toLowerCase() === q) syms.add(m.loanSymbol);
    for (const s of syms) hits.push([`#/asset/${enc(s)}`, s, "asset"]);
    const ms = live().filter((m) => m.search.includes(q)).sort((a, b) => (b.supplyUsd ?? 0) - (a.supplyUsd ?? 0)).slice(0, 8);
    for (const m of ms) hits.push([`#/market/${enc(m.id)}`, `${m.collateralSymbol ? m.collateralSymbol + "/" : ""}${m.loanSymbol} | ${m.protocolName} ${m.chain}`, `market ${usd(m.supplyUsd)}${m.grade ? " " + m.grade : ""}`]);
    $("gs-r").innerHTML = hits.slice(0, 12).map((h, i) => `<a class="gs-hit${i ? "" : " on"}" href="${h[0]}"><span>${esc(h[1])}</span><span class="mono dim">${esc(h[2])}</span></a>`).join("") || `<p class="d-sub" style="padding:12px">No match.</p>`;
  };
  input.addEventListener("input", run);
  input.addEventListener("keydown", (e) => { if (e.key === "Escape") close(); if (e.key === "Enter") { const a = document.querySelector("#gs-r .gs-hit"); if (a) { location.hash = a.getAttribute("href"); close(); } } });
  $("gs-r").addEventListener("click", () => setTimeout(close, 0));
}
document.addEventListener("keydown", (e) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); openSearch(); } });

async function renderDeltas() {
  const box = $("metrics");
  if (!box || box.dataset.d) return;
  const ids = new Set(live().map((m) => m.id));
  const hist = await loadHistory(), byDay = new Map();
  for (const [id, arr] of hist) { if (!ids.has(id)) continue; for (const r of arr) { const d = byDay.get(r.d) ?? { s: 0, b: 0 }; d.s += r.s ?? 0; d.b += r.b ?? 0; byDay.set(r.d, d); } }
  const days = [...byDay.keys()].sort();
  const first = byDay.get(days[0]), last = byDay.get(days[days.length - 1]);
  const cards = box.querySelectorAll(".metric");
  const tag = (el, a, b) => { if (!el || !a || days.length < 2) return; const ch = b / a - 1; el.insertAdjacentHTML("beforeend", `<div class="metric-sub mono ${ch >= 0 ? "up" : "down"}">${ch >= 0 ? "▲" : "▼"} ${(Math.abs(ch) * 100).toFixed(1)}% since ${days[0]}</div>`); };
  tag(cards[0], first?.s, last?.s); tag(cards[1], first?.b, last?.b);
  box.dataset.d = "1";
}
const _renderHomeCharts = renderHomeCharts;
window.renderHomeCharts = function () { _renderHomeCharts(); initScreener(); renderDeltas().catch(() => {}); };
