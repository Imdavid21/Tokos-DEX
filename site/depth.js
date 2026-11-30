/* Depth layer: what the book depends on, how collateral moves together, named scenarios,
   a portfolio you can share, side by side comparison, position sizing and benchmark rates.
   Loaded after app.js, charts.js and journey.js; uses their globals. */

/* ---------- collateral families ---------- */
const FAMILIES = ["ETH", "Staked ETH", "BTC", "Major stablecoins", "Synthetic and yield dollars", "Pendle PTs", "RWA and funds", "SOL", "HYPE", "XRP", "Other"];
const RWA_RE = /^(PRIME|PST|mGLO|wmGLO|mGLOeuro|mF-ONE|mM1|mHyper|USPC|EUTBL|USTB|USCC|JAAA|VBILL|BUIDL|USYC|OUSG|ACRED|XAUt|nOPAL|wFalconX|AA_Falcon|HINC|mWIN|mGLOBAL|steakEURCV|CarryTrade)/i;
function famOf(sym = "", arch) {
  const s = String(sym);
  if (/^PT-/i.test(s) || arch === "principal-token") return "Pendle PTs";
  if (RWA_RE.test(s)) return "RWA and funds";
  if (/^(WETH|ETH|WETH\.e)$/i.test(s)) return "ETH";
  if (arch === "lst" || arch === "lrt" || /(stETH|wstETH|weETH|^rETH|cbETH|ezETH|rsETH|osETH|ETHx|^mETH|pufETH|wrsETH|swETH|frxETH|eETH|OETH|savETH|sETHv|tETH|msETH|vbETH)/i.test(s)) return "Staked ETH";
  if (arch === "wrapped-btc" || /BTC/i.test(s)) return "BTC";
  if (/^(USDC|USDT|USDT0|USD₮0|USDt|PYUSD|RLUSD|USDG|FDUSD|DAI|USDS|GHO|AUSD|EURC|EURCV|EURe|USDC\.e|DAI\.e|LUSD|WXDAI|vbUSDC|vbUSDT|USDtb|crvUSD|USD1|frxUSD)$/i.test(s) || arch === "stable-fiat") return "Major stablecoins";
  if (arch === "stable-synthetic" || /USD|DAI|EUR/i.test(s)) return "Synthetic and yield dollars";
  if (/SOL/i.test(s)) return "SOL";
  if (/HYPE/i.test(s)) return "HYPE";
  if (/XRP/i.test(s)) return "XRP";
  if (arch === "major") return /BTC/i.test(s) ? "BTC" : "ETH";
  return "Other";
}
const archOf = (m) => state.rating.get(m.id)?.inputs?.find((i) => i.key === "collateral_archetype")?.value;
const famColl = (m) => (m.collateralSymbol ? famOf(m.collateralSymbol, archOf(m)) : null);
const famLoan = (m) => famOf(m.loanSymbol);

/* ---------- scenarios ---------- */
const SCENARIOS = {
  eth40: { label: "ETH falls 40%", note: "ETH down 40%, staked ETH a little more, BTC and other volatile assets follow.", shocks: { ETH: 0.4, "Staked ETH": 0.43, BTC: 0.25, SOL: 0.5, HYPE: 0.5, XRP: 0.5, Other: 0.5 } },
  btc30: { label: "BTC falls 30%", note: "BTC down 30%, ETH down 35%, other volatile assets down 45%.", shocks: { BTC: 0.3, ETH: 0.35, "Staked ETH": 0.37, SOL: 0.45, HYPE: 0.45, XRP: 0.45, Other: 0.45 } },
  crash: { label: "March 2020 sized crash", note: "Every volatile asset halves in days and synthetic dollars wobble. Sized on March 2020, not a replay of it.", shocks: { ETH: 0.5, "Staked ETH": 0.53, BTC: 0.45, SOL: 0.6, HYPE: 0.6, XRP: 0.6, Other: 0.6, "Synthetic and yield dollars": 0.08, "Pendle PTs": 0.1, "RWA and funds": 0.03 } },
  dollars: { label: "Synthetic dollars lose 15%", note: "Synthetic and yield bearing dollars trade 15% under par. PTs on them lose 12%.", shocks: { "Synthetic and yield dollars": 0.15, "Pendle PTs": 0.12 } },
  lst: { label: "Staked ETH trades 10% under ETH", note: "Liquid staking and restaking tokens trade 10% under ETH while ETH holds.", shocks: { "Staked ETH": 0.1 } },
  rwa: { label: "Tokenized funds mark down 10%", note: "RWA and fund tokens reprice 10% lower.", shocks: { "RWA and funds": 0.1 } },
};
function dropFor(m, shocks) {
  const sc = shocks[famColl(m)] ?? 0, sl = shocks[famLoan(m)] ?? 0;
  return Math.max(0, Math.min(0.95, 1 - (1 - sc) / (1 - sl)));
}
function runScenario(shocks, mult = 3) {
  const rows = [];
  for (const m of live()) {
    const r = state.rating.get(m.id);
    if (!r?.depth || !famColl(m)) continue;
    const d = dropFor(m, shocks);
    const res = d > 0 ? stressMarket(m, r, d, mult) : { loss: 0, liquidated: 0 };
    if (res) rows.push({ m, d, ...res });
  }
  return rows;
}

/* ---------- small helpers ---------- */
const gradeFromPsl = (p) => { if (p == null) return null; for (const b of state.ratingsFile?.scale ?? []) if (p <= b.maxPsl) return b.grade; return "D"; };
const qs = () => new URLSearchParams((location.hash.split("?")[1] ?? ""));
const mName = (m) => `${m.collateralSymbol ? m.collateralSymbol + " / " : ""}${m.loanSymbol}`;
const venue = (m) => `${m.protocolName} ${m.chain}`;
const mLink = (m) => `<a class="row-link" href="#/market/${enc(m.id)}">${esc(mName(m))}</a>`;
const hhi = (vals) => { const t = vals.reduce((a, v) => a + v, 0) || 1; return vals.reduce((a, v) => a + (v / t) ** 2, 0); };
const bars = (entries, fmt = usd, cls = () => "") => { const mx = Math.max(...entries.map((e) => e[1]), 1); return `<div class="bars">${entries.map(([k, v]) => `<div class="bar-row drv"><span>${esc(k)}</span><div class="track"><div class="fill ${cls(k)}" style="width:${((v / mx) * 100).toFixed(1)}%"></div></div><span class="val mono">${fmt(v)}</span></div>`).join("")}</div>`; };
const empty = (title, body) => `<div class="empty"><b>${title}</b><span>${body}</span></div>`;
function pickerOptions() {
  return live().filter((m) => (m.supplyUsd ?? 0) >= 1e5).sort((a, b) => (b.supplyUsd ?? 0) - (a.supplyUsd ?? 0)).slice(0, 600)
    .map((m) => `<option value="${esc(mName(m))} · ${esc(venue(m))}" data-id="${esc(m.id)}"></option>`).join("");
}
function idFromPicker(input) {
  const v = input.value, o = [...document.querySelectorAll("#dl-markets option")].find((x) => x.value === v);
  return o?.dataset.id ?? null;
}
const picker = (id, ph) => `<input class="pick" id="${id}" list="dl-markets" placeholder="${ph}" autocomplete="off"><datalist id="dl-markets">${pickerOptions()}</datalist>`;

/* ---------- exposure page ---------- */
let CORR = undefined;
async function loadCorr() { if (CORR !== undefined) return CORR; try { const r = await fetch("data/latest/correlations.json"); CORR = r.ok ? await r.json() : null; } catch { CORR = null; } return CORR; }

function exposureView() {
  const iso = live().filter((m) => m.collateralSymbol && (m.supplyUsd ?? 0) > 0);
  const byFam = new Map(), loanFam = new Map(), cell = new Map(), oracles = new Map();
  for (const m of iso) {
    const f = famColl(m), l = famLoan(m);
    byFam.set(f, (byFam.get(f) ?? 0) + m.supplyUsd);
    const k = `${l}|${f}`; cell.set(k, (cell.get(k) ?? 0) + m.supplyUsd);
    if (m.oracle) { const o = oracles.get(m.oracle) ?? { usd: 0, n: 0, m }; o.usd += m.supplyUsd; o.n++; oracles.set(m.oracle, o); }
  }
  for (const m of live()) if ((m.supplyUsd ?? 0) > 0) loanFam.set(famLoan(m), (loanFam.get(famLoan(m)) ?? 0) + m.supplyUsd);
  const fams = [...byFam.entries()].sort((a, b) => b[1] - a[1]);
  const total = fams.reduce((a, e) => a + e[1], 0) || 1;
  const volatile = fams.filter(([f]) => !["Major stablecoins", "Synthetic and yield dollars", "RWA and funds", "Pendle PTs"].includes(f)).reduce((a, e) => a + e[1], 0);
  const lf = [...loanFam.entries()].sort((a, b) => b[1] - a[1]);
  const rowsF = lf.slice(0, 6).map((e) => e[0]), colsF = fams.slice(0, 8).map((e) => e[0]);
  const mx = Math.max(...cell.values(), 1);
  const matrix = `<div class="table-wrap"><table class="grid hm"><thead><tr><th class="t-left">Lenders of</th>${colsF.map((c) => `<th>${esc(c)}</th>`).join("")}</tr></thead><tbody>${rowsF.map((r) => `<tr><td class="t-left">${esc(r)}</td>${colsF.map((c) => { const v = cell.get(`${r}|${c}`); return `<td style="background:${v ? `color-mix(in srgb, var(--accent) ${Math.round(8 + 60 * Math.sqrt(v / mx))}%, transparent)` : "transparent"}">${v ? usd(v) : ""}</td>`; }).join("")}</tr>`).join("")}</tbody></table></div>`;
  const topO = [...oracles.entries()].sort((a, b) => b[1].usd - a[1].usd).slice(0, 8);
  return `<div class="crumb"><a href="#/">Earn</a><span>/</span><span>Exposure</span></div>
  <h1 class="d-title">Exposure</h1><p class="d-sub">What the isolated lending book depends on. Many small markets can share one underlying, one price feed, or one direction of travel.</p>
  ${tiles([
    { label: "Lent against volatile collateral", value: pct(volatile / total, 0), sub: `${usd(volatile)} of ${usd(total)} in isolated markets` },
    { label: "Largest collateral family", value: esc(fams[0]?.[0] ?? "n/a"), sub: fams[0] ? `${pct(fams[0][1] / total, 0)} of isolated supply` : "" },
    { label: "Family concentration", value: hhi(fams.map((e) => e[1])).toFixed(2), sub: "HHI, 1 means one family holds everything" },
    { label: "Price feeds in use", value: oracles.size.toLocaleString(), sub: topO[0] ? `largest secures ${usd(topO[0][1].usd)}` : "" },
  ])}
  <section class="section"><div class="two"><div><h3 class="sub-title">Collateral families</h3><p class="d-sub">Supply lent against each family.</p>${bars(fams)}</div>
  <div><h3 class="sub-title">What lenders hold</h3><p class="d-sub">Supply by loan asset family, pooled reserves included.</p>${bars(lf)}</div></div></section>
  <section class="section">${riskMap(live())}</section>
  <section class="section"><h2 class="section-title">Who lends against what</h2><p class="d-sub">Loan family down the side, collateral family across the top. Darker cells hold more supply.</p>${matrix}</section>
  <section class="section"><h2 class="section-title">Collateral that moves together</h2><div id="corr">${empty("Loading correlations", "Daily returns over 90 days.")}</div></section>
  <section class="section"><h2 class="section-title">Shared price feeds</h2><p class="d-sub">Oracles that secure the most isolated supply. One bad feed reaches every market that reads it.</p>
  <div class="table-wrap"><table class="grid"><thead><tr><th class="t-left">Oracle</th><th class="t-left">Example market</th><th class="t-num">Markets</th><th class="t-num">Supply secured</th></tr></thead><tbody>${topO.map(([a, o]) => `<tr><td class="t-left mono">${addr(o.m.chainId, a)}</td><td class="t-left">${mLink(o.m)} <span class="dim">${esc(o.m.chain)}</span></td><td>${o.n}</td><td>${usd(o.usd)}</td></tr>`).join("")}</tbody></table></div></section>`;
}
async function wireExposure() {
  const c = await loadCorr(), el = $("corr");
  if (!el) return;
  if (!c?.assets?.length) { el.innerHTML = empty("Correlations appear after the next data update", "We compute them from 90 days of daily collateral prices."); return; }
  const a = c.assets, n = a.length, cw = Math.max(34, Math.min(52, 760 / n)), L = 92, T = 92, W = L + n * cw + 4, H = T + n * cw + 4;
  const col = (v) => v == null ? "transparent" : v >= 0 ? `color-mix(in srgb, var(--warn) ${Math.round(Math.abs(v) * 85)}%, transparent)` : `color-mix(in srgb, var(--accent) ${Math.round(Math.abs(v) * 85)}%, transparent)`;
  const cells = a.map((ra, i) => a.map((rb, j) => { const v = c.matrix[i][j]; return `<g><title>${esc(ra.symbol)} and ${esc(rb.symbol)}: ${v == null ? "not enough shared days" : v.toFixed(2)} over ${c.n[i][j]} days</title><rect x="${L + j * cw}" y="${T + i * cw}" width="${cw - 2}" height="${cw - 2}" rx="4" style="fill:${col(v)}"/>${cw >= 40 && v != null && i !== j ? `<text class="hm-t" x="${L + j * cw + cw / 2 - 1}" y="${T + i * cw + cw / 2 + 3}" text-anchor="middle">${v.toFixed(2)}</text>` : ""}</g>`; }).join("")).join("");
  const heads = a.map((x, i) => `<text x="${L + i * cw + cw / 2}" y="${T - 8}" transform="rotate(-45 ${L + i * cw + cw / 2} ${T - 8})">${esc(x.symbol.slice(0, 10))}</text><text x="${L - 8}" y="${T + i * cw + cw / 2 + 4}" text-anchor="end">${esc(x.symbol.slice(0, 11))}</text>`).join("");
  const pairs = [];
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) if (c.matrix[i][j] != null && famOf(a[i].symbol) !== famOf(a[j].symbol)) pairs.push([a[i].symbol, a[j].symbol, c.matrix[i][j]]);
  pairs.sort((x, y) => y[2] - x[2]);
  el.innerHTML = `<p class="d-sub">Correlation of daily price moves over the last 90 days. Orange pairs fall together, blue pairs offset. Same family pairs sit near 1 by design.</p>
  <div class="two"><div><svg xmlns="http://www.w3.org/2000/svg" class="ch" viewBox="0 0 ${W} ${H}">${heads}${cells}</svg></div>
  <div><h3 class="sub-title">Strongest links across families</h3><div class="table-wrap"><table class="grid"><tbody>${pairs.slice(0, 8).map((p) => `<tr><td class="t-left">${esc(p[0])}</td><td class="t-left">${esc(p[1])}</td><td>${p[2].toFixed(2)}</td></tr>`).join("")}</tbody></table></div>
  <h3 class="sub-title" style="margin-top:20px">Collateral risk</h3><div class="table-wrap"><table class="grid"><thead><tr><th class="t-left">Asset</th><th class="t-num">90 day volatility</th><th class="t-num">Worst drawdown</th><th class="t-num">Graded supply</th></tr></thead><tbody>${a.map((x) => `<tr><td class="t-left">${esc(x.symbol)} <span class="dim">${esc(famOf(x.symbol))}</span></td><td>${pct(x.vol90d, 0)}</td><td>${pct(x.maxDrawdown90d, 0)}</td><td>${usd(x.ratedSupplyUsd)}</td></tr>`).join("")}</tbody></table></div></div></div>`;
}

/* ---------- stress page with named scenarios ---------- */
const stressState = { key: "eth40", shocks: { ...SCENARIOS.eth40.shocks }, mult: 3 };
function stressView2() {
  const fams = FAMILIES.filter((f) => live().some((m) => famColl(m) === f));
  return `<div class="crumb"><a href="#/">Earn</a><span>/</span><span>Stress</span></div>
  <h1 class="d-title">Stress test</h1><p class="d-sub">Pick a scenario or set each family's drop yourself. We push today's positions through it and sell collateral at each market's observed exit depth.</p>
  <div class="chips">${Object.entries(SCENARIOS).map(([k, s]) => `<button type="button" class="chip${stressState.key === k ? " on" : ""}" data-scen="${k}">${esc(s.label)}</button>`).join("")}<button type="button" class="chip${stressState.key === "custom" ? " on" : ""}" data-scen="custom">Custom</button></div>
  <p class="d-sub" id="s-note">${esc(SCENARIOS[stressState.key]?.note ?? "Your own drops by family.")}</p>
  <div class="shock-grid">${fams.map((f) => `<label class="shock"><span>${esc(f)}</span><input type="range" min="0" max="80" step="1" data-fam="${esc(f)}" value="${Math.round((stressState.shocks[f] ?? 0) * 100)}"><b class="mono">${Math.round((stressState.shocks[f] ?? 0) * 100)}%</b></label>`).join("")}</div>
  <div class="chips"><span class="dim mono" style="align-self:center">Exit cost</span>${[[1, "Calm markets"], [3, "Stressed, 3x"], [6, "Severe, 6x"]].map(([v, t]) => `<button type="button" class="chip${stressState.mult === v ? " on" : ""}" data-mult="${v}">${t}</button>`).join("")}</div>
  <div id="s-out2"></div>`;
}
function renderStress2() {
  const rows = runScenario(stressState.shocks, stressState.mult), out = $("s-out2");
  if (!out) return;
  if (!rows.length) { out.innerHTML = empty("Exit depth appears after the next data update", "Stress needs an observed exit quote for each market."); return; }
  const total = rows.reduce((a, x) => a + x.loss, 0), supply = rows.reduce((a, x) => a + (x.m.supplyUsd ?? 0), 0), hit = rows.filter((x) => x.loss > 1000);
  const byP = new Map(), byF = new Map();
  for (const x of rows) { byP.set(venue(x.m), (byP.get(venue(x.m)) ?? 0) + x.loss); byF.set(famColl(x.m), (byF.get(famColl(x.m)) ?? 0) + x.loss); }
  const top = [...rows].sort((a, b) => b.loss - a.loss).filter((x) => x.loss > 0).slice(0, 15);
  out.innerHTML = `${tiles([
    { label: "Modeled lender loss", value: usd(total), sub: `${pct(total / (supply || 1), 2)} of tested supply` },
    { label: "Markets with a loss", value: `${hit.length}`, sub: `of ${rows.length} with exit depth` },
    { label: "Debt liquidated", value: usd(rows.reduce((a, x) => a + x.liquidated, 0)), sub: "pushed past LLTV" },
  ])}
  <div class="two" style="margin-top:24px"><div><h3 class="sub-title">Loss by collateral family</h3>${total ? bars([...byF.entries()].filter((e) => e[1] > 0).sort((a, b) => b[1] - a[1]), usd, () => "ds") : '<p class="d-sub">No family loses money in this scenario.</p>'}
  <h3 class="sub-title" style="margin-top:20px">Loss by venue</h3>${total ? bars([...byP.entries()].filter((e) => e[1] > 0).sort((a, b) => b[1] - a[1]).slice(0, 8), usd, () => "ds") : ""}</div>
  <div><h3 class="sub-title">Largest losses</h3>${top.length ? `<div class="table-wrap"><table class="grid"><thead><tr><th class="t-left">Market</th><th class="t-left">Grade</th><th class="t-num">Drop</th><th class="t-num">Loss</th><th class="t-num">Of supply</th></tr></thead><tbody>${top.map((x) => `<tr><td class="t-left">${mLink(x.m)}</td><td class="t-left">${gradeBadge(x.m.grade, x.m)}</td><td>${pct(x.d, 0)}</td><td>${usd(x.loss)}</td><td>${pct(x.loss / x.m.supplyUsd, 2)}</td></tr>`).join("")}</tbody></table></div>` : '<p class="d-sub">No tested market loses money in this scenario.</p>'}</div></div>`;
}
function wireStress2() {
  const page = $("view-detail");
  page.querySelectorAll("[data-scen]").forEach((b) => b.addEventListener("click", () => {
    const k = b.dataset.scen; stressState.key = k;
    if (SCENARIOS[k]) stressState.shocks = { ...SCENARIOS[k].shocks };
    page.innerHTML = stressView2(); wireStress2();
  }));
  page.querySelectorAll("[data-mult]").forEach((b) => b.addEventListener("click", () => { stressState.mult = Number(b.dataset.mult); page.innerHTML = stressView2(); wireStress2(); }));
  page.querySelectorAll("[data-fam]").forEach((i) => i.addEventListener("input", () => {
    stressState.shocks[i.dataset.fam] = Number(i.value) / 100; stressState.key = "custom";
    i.nextElementSibling.textContent = `${i.value}%`;
    page.querySelectorAll("[data-scen]").forEach((b) => b.classList.toggle("on", b.dataset.scen === "custom"));
    $("s-note").textContent = "Your own drops by family.";
    renderStress2();
  }));
  renderStress2();
}

/* ---------- portfolio ---------- */
let PF = [];
const pfEncode = () => PF.map((p) => `${encodeURIComponent(p.id)}~${Math.round(p.usd)}`).join(",");
function pfDecode() { const p = qs().get("p"); PF = p ? p.split(",").map((x) => { const [id, v] = x.split("~"); return { id: decodeURIComponent(id), usd: Number(v) || 0 }; }).filter((x) => state.markets.some((m) => m.id === x.id)) : PF; }
function pfSync() { history.replaceState(null, "", `#/portfolio${PF.length ? `?p=${pfEncode()}` : ""}`); }
function portfolioView() {
  pfDecode();
  return `<div class="crumb"><a href="#/">Earn</a><span>/</span><span>Portfolio</span></div>
  <h1 class="d-title">Portfolio</h1><p class="d-sub">Build an allocation across markets and see its grade, expected loss, concentration, exit capacity and scenario loss. Nothing connects to a wallet. The link holds the whole portfolio.</p>
  <div class="controls" style="margin:14px 0">${picker("pf-pick", "Add a market: WBTC / USDC")}<input class="pick num" id="pf-amt" type="number" min="0" step="1000" value="100000" style="width:140px;border-radius:999px" aria-label="Amount in USD"><button type="button" class="btn" id="pf-add">Add</button><button type="button" class="btn" id="pf-watch">Add watchlist</button><button type="button" class="btn" id="pf-share">Copy link</button></div>
  <div id="pf-out"></div>`;
}
function renderPortfolio() {
  const out = $("pf-out"); if (!out) return;
  const rows = PF.map((p) => ({ ...p, m: state.markets.find((x) => x.id === p.id), r: state.rating.get(p.id) })).filter((x) => x.m);
  if (!rows.length) { out.innerHTML = empty("No positions yet", "Add a market above, or add every market on your watchlist."); return; }
  const tot = rows.reduce((a, x) => a + x.usd, 0) || 1;
  const sc = SCENARIOS[stressState.key]?.shocks ?? stressState.shocks;
  for (const x of rows) {
    x.apy = x.m.supplyApy ?? 0; x.el = x.r?.expectedLoss ?? null; x.psl = x.r?.psl ?? null;
    x.share = x.usd / ((x.m.supplyUsd ?? 0) + x.usd); x.exit = Math.min(x.usd, x.m.availableUsd ?? 0);
    const d = famColl(x.m) ? dropFor(x.m, sc) : 0, res = d > 0 && x.r?.depth ? stressMarket(x.m, x.r, d, stressState.mult) : null;
    x.scen = res ? x.usd * (res.loss / (x.m.supplyUsd || 1)) : 0; x.scenKnown = !!x.r?.depth || d === 0;
  }
  const graded = rows.filter((x) => x.psl != null), gw = graded.reduce((a, x) => a + x.usd, 0);
  const wpsl = gw ? graded.reduce((a, x) => a + x.psl * x.usd, 0) / gw : null;
  const earn = rows.reduce((a, x) => a + x.usd * x.apy, 0), elUsd = graded.reduce((a, x) => a + x.usd * x.el, 0);
  const fam = new Map(); for (const x of rows) { const f = famColl(x.m) ?? "Pooled reserve"; fam.set(f, (fam.get(f) ?? 0) + x.usd); }
  const exit = rows.reduce((a, x) => a + x.exit, 0), scen = rows.reduce((a, x) => a + x.scen, 0);
  const g = gradeFromPsl(wpsl);
  out.innerHTML = `<section class="verdict ${gradeClass(g)}"><div class="v-grade ${gradeClass(g)}">${g ?? "NR"}</div><div class="v-body">
    <p class="v-line"><b>${usd(tot)} across ${rows.length} markets.</b> Supply weighted PSL is ${pslFmt(wpsl)}${gw < tot ? `, on the ${pct(gw / tot, 0)} that is graded` : ""}.</p>
    <p class="v-line dim">You earn about ${usd(earn)} a year (${pct(earn / tot, 2)}). Modeled expected loss is ${usd(elUsd)}, so ${earn >= elUsd ? `after losses you keep about ${usd(earn - elUsd)}` : `modeled losses exceed interest by ${usd(elUsd - earn)}`}.</p></div></section>
  ${tiles([
    { label: "Exit now", value: pct(exit / tot, 0), sub: `${usd(exit)} withdrawable at current liquidity` },
    { label: "Market concentration", value: hhi(rows.map((x) => x.usd)).toFixed(2), sub: "HHI across positions" },
    { label: "Largest family", value: esc([...fam.entries()].sort((a, b) => b[1] - a[1])[0][0]), sub: pct(Math.max(...fam.values()) / tot, 0) + " of the portfolio" },
    { label: SCENARIOS[stressState.key]?.label ?? "Custom scenario", value: usd(scen), sub: `${pct(scen / tot, 2)} modeled loss` },
  ])}
  <div class="chips" style="margin-top:14px"><span class="dim mono" style="align-self:center">Scenario</span>${Object.entries(SCENARIOS).map(([k, s]) => `<button type="button" class="chip${stressState.key === k ? " on" : ""}" data-pscen="${k}">${esc(s.label)}</button>`).join("")}</div>
  <section class="section"><div class="table-wrap"><table class="grid"><thead><tr><th class="t-left">Market</th><th class="t-left">Grade</th><th class="t-num">Amount</th><th class="t-num">Supply APY</th><th class="t-num">Expected loss</th><th class="t-num">Your share</th><th class="t-num">Exit now</th><th class="t-num">Scenario loss</th><th></th></tr></thead><tbody>${rows.map((x, i) => `<tr><td class="t-left">${mLink(x.m)} <span class="dim">${esc(venue(x.m))}</span></td><td class="t-left">${gradeBadge(x.m.grade, x.m)}</td><td><input class="pick num" type="number" min="0" step="1000" value="${Math.round(x.usd)}" data-pf="${i}" aria-label="Amount for ${esc(mName(x.m))}"></td><td>${apy(x.apy)}</td><td>${x.el != null ? usd(x.usd * x.el) : "n/a"}</td><td>${pct(x.share, 2)}</td><td>${pct(x.exit / (x.usd || 1), 0)}</td><td>${x.scenKnown ? usd(x.scen) : "n/a"}</td><td><button type="button" class="btn" data-rm="${i}" aria-label="Remove">Remove</button></td></tr>`).join("")}</tbody></table></div></section>
  <section class="section"><h3 class="sub-title">By collateral family</h3>${bars([...fam.entries()].sort((a, b) => b[1] - a[1]))}</section>`;
  out.querySelectorAll("[data-pf]").forEach((i) => i.addEventListener("change", () => { PF[Number(i.dataset.pf)].usd = Number(i.value) || 0; pfSync(); renderPortfolio(); }));
  out.querySelectorAll("[data-rm]").forEach((b) => b.addEventListener("click", () => { PF.splice(Number(b.dataset.rm), 1); pfSync(); renderPortfolio(); }));
  out.querySelectorAll("[data-pscen]").forEach((b) => b.addEventListener("click", () => { stressState.key = b.dataset.pscen; stressState.shocks = { ...SCENARIOS[b.dataset.pscen].shocks }; renderPortfolio(); }));
}
function wirePortfolio() {
  const add = (id, usdv) => { if (!id) return; const e = PF.find((p) => p.id === id); if (e) e.usd += usdv; else PF.push({ id, usd: usdv }); pfSync(); renderPortfolio(); };
  $("pf-add").addEventListener("click", () => { const id = idFromPicker($("pf-pick")); if (!id) { toast("Pick a market from the list"); return; } add(id, Number($("pf-amt").value) || 0); $("pf-pick").value = ""; });
  $("pf-watch").addEventListener("click", () => { const ids = watchList(); if (!ids.length) { toast("Your watchlist is empty"); return; } ids.forEach((id) => add(id, Number($("pf-amt").value) || 0)); toast(`Added ${ids.length} markets`); });
  $("pf-share").addEventListener("click", async () => { try { await navigator.clipboard.writeText(location.href); toast("Link copied"); } catch { toast("Copy the address bar to share"); } });
  renderPortfolio();
}

/* ---------- compare ---------- */
function compareIds() { const q = qs().get("ids"); return (q ? q.split(",").map(decodeURIComponent) : watchList()).filter((id) => state.markets.some((m) => m.id === id)).slice(0, 5); }
function compareView() {
  const ids = compareIds(), ms = ids.map((id) => state.markets.find((m) => m.id === id));
  const head = `<div class="crumb"><a href="#/">Earn</a><span>/</span><span>Compare</span></div><h1 class="d-title">Compare</h1><p class="d-sub">Up to five markets side by side. The best value in each row is marked. Starred markets load by default.</p>
  <div class="controls" style="margin:14px 0">${picker("cmp-pick", "Add a market to compare")}<button type="button" class="btn" id="cmp-add">Add</button>${ms.length ? '<button type="button" class="btn" id="cmp-clear">Clear</button>' : ""}</div>`;
  if (!ms.length) return head + empty("Nothing to compare yet", "Star markets on any table, or add them above.");
  const R = (m) => state.rating.get(m.id) ?? {};
  const rows = [
    ["Grade", (m) => gradeBadge(m.grade, m), null],
    ["PSL", (m) => pslFmt(R(m).psl), (m) => R(m).psl, "min"],
    ["PSL range", (m) => R(m).psl != null ? `${pslFmt(R(m).pslLow)} to ${pslFmt(R(m).pslHigh)}` : "n/a", null],
    ["Expected loss", (m) => R(m).expectedLoss != null ? pct(R(m).expectedLoss, 2) : "n/a", (m) => R(m).expectedLoss, "min"],
    ["Risk adjusted APY", (m) => R(m).riskAdjustedApy != null ? apy(R(m).riskAdjustedApy) : "n/a", (m) => R(m).riskAdjustedApy, "max"],
    ["Supply APY", (m) => apy(m.supplyApy), (m) => m.supplyApy, "max"],
    ["Borrow APY", (m) => apy(m.borrowApy), null],
    ["Supplied", (m) => usd(m.supplyUsd), (m) => m.supplyUsd, "max"],
    ["Available to withdraw", (m) => usd(m.availableUsd), (m) => m.availableUsd, "max"],
    ["Utilization", (m) => pct(m.utilization, 1), (m) => m.utilization, "min"],
    ["LLTV", (m) => (m.lltv ? pct(m.lltv, 1) : "n/a"), (m) => m.lltv, "min"],
    ["Collateral family", (m) => esc(famColl(m) ?? "Pooled"), null],
    ["Main driver", (m) => esc(R(m).drivers?.[0]?.label ?? "n/a"), null],
    ["Exit price impact", (m) => R(m).depth ? `${pct(R(m).depth.priceImpact, 2)} at ${usd(R(m).depth.notionalUsd)}` : "n/a", (m) => R(m).depth?.priceImpact, "min"],
    ["Worst 7 day drop, last year", (m) => R(m).backtest ? pct(R(m).backtest.worst7d, 1) : "n/a", (m) => R(m).backtest?.worst7d, "min"],
    ["Coverage", (m) => R(m).coverage != null ? pct(R(m).coverage, 0) : "n/a", (m) => R(m).coverage, "max"],
    ["Venue", (m) => esc(venue(m)), null],
  ];
  const body = rows.map(([label, f, v, dir]) => {
    let best = null;
    if (v) { const vals = ms.map(v).filter((x) => x != null); if (vals.length > 1) best = dir === "min" ? Math.min(...vals) : Math.max(...vals); }
    return `<tr><td class="t-left dim">${label}</td>${ms.map((m) => `<td class="${best != null && v(m) === best ? "best" : ""}">${f(m)}</td>`).join("")}</tr>`;
  }).join("");
  return head + `<div class="table-wrap"><table class="grid cmp"><thead><tr><th></th>${ms.map((m) => `<th>${mLink(m)}<div class="dim">${esc(venue(m))}</div></th>`).join("")}</tr></thead><tbody>${body}</tbody></table></div>`;
}
function wireCompare() {
  $("cmp-add")?.addEventListener("click", () => { const id = idFromPicker($("cmp-pick")); if (!id) { toast("Pick a market from the list"); return; } const ids = [...new Set([...compareIds(), id])].slice(0, 5); location.hash = `#/compare?ids=${ids.map(encodeURIComponent).join(",")}`; });
  $("cmp-clear")?.addEventListener("click", () => { location.hash = "#/compare?ids="; });
}

/* ---------- market page: your position and dependencies ---------- */
function positionPanel(m) {
  const r = state.rating.get(m.id);
  const peers = m.oracle ? live().filter((x) => x.oracle === m.oracle && x.id !== m.id) : [];
  const f = famColl(m);
  const famUsd = f ? live().filter((x) => famColl(x) === f).reduce((a, x) => a + (x.supplyUsd ?? 0), 0) : 0;
  return `<section class="section"><h2 class="section-title">Your position</h2>
  <div class="two"><div><label class="mono dim">Deposit <input class="pick" id="pos-amt" type="number" min="0" step="10000" value="250000" style="width:150px"></label><div id="pos-out" style="margin-top:12px"></div>
  <div class="chips"><a class="chip" href="#/compare?ids=${[...new Set([...watchList(), m.id])].slice(-5).map(encodeURIComponent).join(",")}">Compare with watchlist</a><a class="chip" href="#/portfolio?p=${encodeURIComponent(m.id)}~250000">Open in portfolio</a></div></div>
  <div><h3 class="sub-title">What it depends on</h3><dl class="kv">
    <div><dt>Collateral family</dt><dd>${f ? `${esc(f)}, ${usd(famUsd)} lent against it across all markets` : "Pooled reserve, mixed collateral"}</dd></div>
    <div><dt>Loan asset family</dt><dd>${esc(famLoan(m))}</dd></div>
    <div><dt>Price feed</dt><dd>${m.oracle ? `${addr(m.chainId, m.oracle)}${peers.length ? `, also read by ${peers.length} other markets holding ${usd(peers.reduce((a, x) => a + (x.supplyUsd ?? 0), 0))}` : ", not shared"}` : "protocol oracle"}</dd></div>
    ${r?.positions?.source === "onchain" ? `<div><dt>Borrowers</dt><dd>${r.positions.borrowers.toLocaleString()} open positions${r.positions.debtUsd != null ? `, ${usd(r.positions.debtUsd)} owed` : ""}, ${pct(r.inputs.find((i) => i.key === "borrowers_near_liquidation")?.value ?? 0, 0)} of debt within 10% of LLTV</dd></div>` : ""}
    ${r?.history && r.history.badDebtUsd != null ? `<div><dt>Loss history</dt><dd>${r.history.liquidations != null ? `${r.history.liquidations.toLocaleString()} liquidations since launch, ` : ""}${r.history.badDebtUsd > 1000 ? `<span class="down">${usd(r.history.badDebtUsd)} bad debt on record</span>` : "no bad debt on record"}</dd></div>` : ""}
    ${r?.depth ? `<div><dt>Exit depth</dt><dd>${pct(r.depth.priceImpact, 2)} price impact to sell ${usd(r.depth.notionalUsd)} of collateral</dd></div>` : ""}
  </dl></div></div></section>`;
}
function wirePosition(m) {
  const inp = $("pos-amt"); if (!inp) return;
  const r = state.rating.get(m.id);
  const run = () => {
    const a = Number(inp.value) || 0, share = a / ((m.supplyUsd ?? 0) + a), exit = Math.min(a, m.availableUsd ?? 0);
    const earn = a * (m.supplyApy ?? 0), el = r ? a * r.expectedLoss : null;
    const d30 = famColl(m) && r?.depth ? stressMarket(m, r, 0.3, 3) : null;
    $("pos-out").innerHTML = `<dl class="kv">
      <div><dt>Your share of supply</dt><dd>${pct(share, 2)}</dd></div>
      <div><dt>Withdrawable right now</dt><dd>${usd(exit)} (${pct(exit / (a || 1), 0)})</dd></div>
      <div><dt>Interest a year</dt><dd>${usd(earn)}</dd></div>
      ${el != null ? `<div><dt>Modeled expected loss a year</dt><dd>${usd(el)}, so you keep about ${usd(earn - el)}</dd></div>` : ""}
      ${d30 ? `<div><dt>If collateral falls 30% in stress</dt><dd>${usd(a * (d30.loss / (m.supplyUsd || 1)))} modeled loss</dd></div>` : ""}
    </dl>`;
  };
  inp.addEventListener("input", run); run();
}

/* ---------- benchmark rates on the home page ---------- */
function benchStrip() {
  const ig = (sym) => {
    const rows = live().filter((m) => m.loanSymbol === sym && m.grade && GRADE_ORDER.indexOf(m.grade) <= 3 && state.rating.get(m.id)?.riskAdjustedApy != null && (m.supplyUsd ?? 0) >= 1e6);
    const w = rows.reduce((a, m) => a + m.supplyUsd, 0);
    return w ? { v: rows.reduce((a, m) => a + state.rating.get(m.id).riskAdjustedApy * m.supplyUsd, 0) / w, n: rows.length, w } : null;
  };
  const aave = live().find((m) => m.protocol === "aave-v3" && m.chainId === 1 && m.loanSymbol === "USDC" && /Ethereum$/.test(m.marketName ?? ""));
  const cards = [["USDC", ig("USDC")], ["USDT", ig("USDT")], ["WETH", ig("WETH")]].filter((x) => x[1]).map(([s, x]) => ({ label: `Investment grade ${s} rate`, value: apy(x.v), sub: x.v < 0 ? `below zero: supply rates sit under modeled loss, ${x.n} markets` : `after modeled loss, ${x.n} markets, ${usd(x.w)}` }));
  if (aave) cards.push({ label: "Aave V3 USDC on Ethereum", value: apy(aave.supplyApy), sub: "pooled supply rate, for reference" });
  return cards.length ? `<h2 class="section-title">Benchmark rates</h2><p class="d-sub">What investment grade lending pays after modeled losses, weighted by supply.</p>${tiles(cards)}` : "";
}

/* ---------- routing ---------- */
const PAGES = {
  exposure: { title: "Exposure", view: exposureView, wire: wireExposure },
  stress: { title: "Stress test", view: stressView2, wire: wireStress2 },
  portfolio: { title: "Portfolio", view: portfolioView, wire: wirePortfolio },
  compare: { title: "Compare", view: compareView, wire: wireCompare },
};
setNav = function () {
  const vn = document.querySelector('#nav a[href="#/vaults"]'); if (vn) vn.hidden = !(state.vaults?.length);
  const h = (location.hash || "#/").split("?")[0];
  const sec = h === "#/" ? "#/" : /^#\/(ratings|market)/.test(h) ? "#/ratings" : /^#\/(vaults)/.test(h) ? "#/vaults" : /^#\/(stress)/.test(h) ? "#/stress" : /^#\/(exposure)/.test(h) ? "#/exposure" : /^#\/(portfolio|compare)/.test(h) ? "#/portfolio" : /^#\/(methodology)/.test(h) ? "#/methodology" : "#/protocols";
  document.querySelectorAll("#nav a").forEach((a) => a.classList.toggle("on", a.getAttribute("href") === sec));
};
const _route = route;
route = async function () {
  const key = (location.hash.match(/^#\/([a-z]+)/) ?? [])[1];
  const pg = PAGES[key];
  if (!pg) {
    await _route();
    const mm = location.hash.match(/^#\/market\/([^?]+)/);
    if (mm) { const m = state.markets.find((x) => x.id === decodeURIComponent(mm[1])); const anchor = document.querySelector('#view-detail section.section h2.section-title'); if (m && !$("pos-amt")) { const target = [...document.querySelectorAll("#view-detail section.section")].find((s) => /Parameters/.test(s.textContent)); (target ?? anchor?.parentElement)?.insertAdjacentHTML("beforebegin", positionPanel(m)); wirePosition(m); } }
    if (key === "methodology") appendDataToMethod();
    return;
  }
  setNav();
  $("view-detail").innerHTML = pg.view(); $("view-home").hidden = true; $("view-detail").hidden = false;
  document.title = `${pg.title} · Indenture`; if (!location.hash.includes("?")) window.scrollTo(0, 0);
  await pg.wire();
};

/* Method page carries the raw data table so there is one place for "how" and "where from". */
function appendDataToMethod() {
  const api = $("api"); const page = $("view-detail");
  if (!api || !page || page.querySelector("#method-data")) return;
  page.insertAdjacentHTML("beforeend", `<section class="section" id="method-data"><h2 class="section-title">Raw data</h2><p class="d-sub">Every number here is a JSON file in a public repository. No key and no rate limit. Rating actions are also an <a class="row-link" href="data/latest/actions.atom">Atom feed</a> for any feed reader.</p><div class="table-wrap"><table class="grid">${api.innerHTML}</table></div></section>`);
}

/* home: benchmark strip and directory cards replace the repeated tables */
const _rh2 = window.renderHomeCharts;
window.renderHomeCharts = function () {
  _rh2();
  const b = $("bench"); if (b) b.innerHTML = benchStrip();
  const d = $("dir-cards");
  if (d) d.innerHTML = tiles([
    { label: "Protocols", value: `<a class="row-link" href="#/protocols">${state.protocols.length}</a>`, sub: state.protocols.map((p) => p.protocolName).join(", ") },
    { label: "Chains", value: `<a class="row-link" href="#/chains">${state.chains.length}</a>`, sub: state.chains.slice(0, 4).map((c) => c.chain).join(", ") + (state.chains.length > 4 ? " and more" : "") },
    { label: "Loan assets", value: `<a class="row-link" href="#/assets">${new Set(live().map((m) => m.loanSymbol)).size}</a>`, sub: "with the best rate per venue" },
    { label: "Exposure", value: `<a class="row-link" href="#/exposure">${new Set(live().map((m) => famColl(m)).filter(Boolean)).size} families</a>`, sub: "collateral, correlation and price feeds" },
  ]);
};
