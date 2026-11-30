/**
 * Indenture PSL ratings for isolated lending markets, produced by the real engine in packages/ratings.
 *
 * Observed inputs, all from free keyless sources:
 *   - collateral/loan ratio volatility from 90 days of daily prices (coins.llama.fi chart)
 *   - collateral exit depth from a Paraswap SELL quote (price impact at a size tied to market size)
 *   - LLTV, utilisation, supply and liquidity from the contract reads already in the snapshot
 * Anything not observed stays null so the engine substitutes its published prior and lowers coverage.
 * Pooled reserves are not rated: the borrower collateral mix is not modelled, and a grade on a guess is worse than none.
 */
import fs from "node:fs/promises";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { llamaKey } from "./chains.mjs";
import { readJson, writeJson } from "./write.mjs";
import { positionsFor, liquidationsFor } from "./positions.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ENGINE = path.resolve(HERE, "../../packages/ratings/dist/index.js");
const DATA = path.resolve(HERE, "../../data");
export const MIN_RATED_USD = 1_000_000;
const PARASWAP_NETWORKS = new Set([1, 10, 56, 100, 137, 8453, 42161, 43114]);

async function sleep(ms) { await new Promise((r) => setTimeout(r, ms)); }
async function getJson(url, tries = 2) {
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(url, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(20000) });
      if (r.ok) return await r.json();
      if (r.status === 429) await sleep(1500 * (i + 1));
    } catch { /* retry */ }
  }
  return null;
}

/**
 * One year of daily collateral/loan ratio, reduced to two things:
 *   vol: annualised volatility over the last 90 days (feeds the model)
 *   bt:  realised worst moves over the full window and the share of borrower debt that a replay of those moves
 *        would have pushed past liquidation (a stress replay for checking grades, not a loss history)
 * Null when there is too little history or the series looks broken.
 */

/**
 * Protocol level annual loss probability from a published scorecard (data/protocol-risk.json).
 * Starts at 1.5% for an unseasoned unaudited protocol and falls with age, audits, formal verification,
 * immutability, governance quality and a live bounty. Each loss incident multiplies it by 2.
 * Floor 0.05%, cap 5%. Unknown protocols return null so the engine uses its flat prior and coverage drops.
 */
let SCORECARD = null;
function protocolPd(id) {
  if (SCORECARD === null) { try { SCORECARD = JSON.parse(readFileSync(new URL("../../data/protocol-risk.json", import.meta.url), "utf8")); } catch { SCORECARD = false; } }
  const p = SCORECARD?.protocols?.[id];
  if (!p) return null;
  let pd = 0.015;
  pd *= Math.exp(-0.25 * Math.min(p.age, 5));
  pd *= Math.pow(0.9, Math.min(p.audits, 8));
  if (p.formalVerification) pd *= 0.8;
  if (p.immutable) pd *= 0.7;
  pd *= 1.3 - 0.4 * (p.governanceScore ?? 0.5);
  if (p.bounty) pd *= 0.85;
  pd *= Math.pow(2, p.lossIncidents ?? 0);
  return Math.min(0.05, Math.max(0.0005, pd));
}
const BUCKETS = [[0.6, 0.35], [0.8, 0.35], [0.9, 0.2], [0.96, 0.1]];
async function ratioStats(m) {
  const ck = llamaKey(m.chainId);
  if (!ck || !m.collateral?.address || !m.loan?.address) return { vol: null, volLong: null, dd: null, bt: null };
  const a = `${ck}:${m.collateral.address.toLowerCase()}`, b = `${ck}:${m.loan.address.toLowerCase()}`;
  // The long window is for the backtest. If the API refuses it, fall back to shorter windows so volatility still arrives.
  let pa, pb;
  for (const span of [365, 180, 90]) {
    const start = Math.floor(Date.now() / 1000) - (span + 5) * 86400;
    const j = await getJson(`https://coins.llama.fi/chart/${a},${b}?start=${start}&span=${span}&period=1d`);
    pa = j?.coins?.[a]?.prices; pb = j?.coins?.[b]?.prices;
    if (pa?.length && pb?.length) break;
  }
  if (!pa || !pb) return { vol: null, volLong: null, dd: null, bt: null };
  const bm = new Map(pb.map((p) => [Math.round(p.timestamp / 86400), p.price]));
  const ratio = pa.map((p) => { const d = bm.get(Math.round(p.timestamp / 86400)); return d ? p.price / d : null; }).filter((x) => x && x > 0);
  if (ratio.length < 30) return { vol: null, volLong: null, dd: null, bt: null };
  // Daily moves beyond 30% are almost always bad price points, not markets. Clip so one glitch cannot dominate.
  const rets = ratio.slice(1).map((x, i) => Math.max(-0.3, Math.min(0.3, Math.log(x / ratio[i]))));
  const sd = (arr) => { const mean = arr.reduce((s2, x) => s2 + x, 0) / arr.length; return Math.sqrt(arr.reduce((s2, x) => s2 + (x - mean) ** 2, 0) / (arr.length - 1)); };
  const ann = sd(rets.slice(-90)) * Math.sqrt(365);
  // Above 250% annualised the series is broken (depeg glitch or thin oracle); fall back to the archetype prior instead.
  const vol = Number.isFinite(ann) && ann > 0 && ann <= 2.5 ? ann : null;
  const annLong = sd(rets) * Math.sqrt(365);
  const volLong = rets.length >= 120 && Number.isFinite(annLong) && annLong > 0 && annLong <= 2.5 ? annLong : null;
  if (vol == null) return { vol: null, volLong: null, dd: null, bt: null };
  const worst = (k) => { let w = 0; for (let i = k; i < ratio.length; i++) w = Math.max(w, 1 - ratio[i] / ratio[i - k]); return w; };
  let peak = ratio[0], dd = 0;
  for (const x of ratio) { peak = Math.max(peak, x); dd = Math.max(dd, 1 - x / peak); }
  const w1 = worst(1), w7 = worst(7), w30 = worst(30);
  // A drop of x pushes a borrower at (ltvOfLltv * lltv) to liquidation when 1 - ltvOfLltv <= x.
  const hit = (x) => BUCKETS.reduce((t, [o, sh]) => t + (1 - o <= x ? sh : 0), 0);
  const cx = pa.map((p) => [Math.round(p.timestamp / 86400), p.price]).filter((x) => x[1] > 0);
  return { vol, volLong, dd: rets.length >= 120 ? dd : null, cx, bt: ratio.length < 150 ? null : { days: ratio.length, worst1d: w1, worst7d: w7, worst30d: w30, maxDrawdown: dd, liquidatableShare1d: hit(w1), liquidatableShare7d: hit(w7), liquidatableShare30d: hit(w30) } };
}

/** Price impact (fraction) of selling `notionalUsd` of collateral into the loan asset. */
async function depth(m) {
  if (!PARASWAP_NETWORKS.has(m.chainId) || !m.collateral?.address || !m.collateral.priceUsd || !m.collateral.decimals || !m.loan?.decimals) return null;
  const notional = Math.min(Math.max(m.supplyUsd * 0.1, 100_000), 5_000_000);
  const amount = BigInt(Math.floor((notional / m.collateral.priceUsd) * 10 ** Math.min(m.collateral.decimals, 12))) * 10n ** BigInt(Math.max(0, m.collateral.decimals - 12));
  const url = `https://api.paraswap.io/prices?srcToken=${m.collateral.address}&destToken=${m.loan.address}&amount=${amount}&srcDecimals=${m.collateral.decimals}&destDecimals=${m.loan.decimals}&side=SELL&network=${m.chainId}`;
  const j = await getJson(url);
  const r = j?.priceRoute;
  const src = Number(r?.srcUSD), dst = Number(r?.destUSD);
  if (!(src > 0) || !(dst > 0)) return null;
  return { priceImpact: Math.max(0, 1 - dst / src), depthNotionalUsd: src };
}

async function pool(items, size, fn) {
  const out = new Array(items.length);
  let i = 0;
  await Promise.all(Array.from({ length: size }, async () => { while (i < items.length) { const k = i++; out[k] = await fn(items[k], k); } }));
  return out;
}

async function readPrevious() {
  try { return JSON.parse(await fs.readFile(path.join(DATA, "latest/ratings.json"), "utf8")); } catch { return null; }
}
async function readActions() {
  try { return JSON.parse(await fs.readFile(path.join(DATA, "latest/actions.json"), "utf8")).actions ?? []; } catch { return []; }
}

export async function rateMarkets(markets) {
  const engine = await import(ENGINE);
  const prev = await readPrevious();
  const prevById = new Map((prev?.ratings ?? []).map((r) => [r.id, r]));
  const now = new Date().toISOString();

  const candidates = markets.filter((m) => !m.degenerate && m.kind === "isolated" && m.collateral && (m.supplyUsd ?? 0) >= MIN_RATED_USD);
  console.log(`  rating ${candidates.length} isolated markets over $${MIN_RATED_USD / 1e6}M`);

  const facts = await pool(candidates, 6, async (m) => {
    const [{ vol, volLong, dd, bt, cx }, d, pos, liq] = await Promise.all([ratioStats(m), depth(m), positionsFor(m), liquidationsFor(m)]);
    return { m, vol, volLong, dd, bt, cx, d, pos, liq };
  });
  console.log(`  observed volatility for ${facts.filter((x) => x.vol != null).length}, depth for ${facts.filter((x) => x.d).length}`);

  const ratings = [], actions = await readActions();
  for (const { m, vol, volLong, dd, bt, d, pos, liq } of facts) {
    const p = prevById.get(m.id);
    const out = engine.rateMarket({
      marketId: m.id, marketName: m.marketName, provider: m.protocol, protocolSlug: m.protocol,
      loanSymbol: m.loan.symbol, collateralSymbol: m.collateral.symbol, marketType: "lending",
      supplyUsd: m.supplyUsd, utilization: m.utilization, lltv: m.lltv, liquidationBonus: m.liquidationBonus,
      observedVol: vol, observedVolLong: volLong, observedMaxDrawdown: dd, borrowerBuckets: pos?.buckets ?? null, priceImpact: d?.priceImpact ?? null, depthNotionalUsd: d?.depthNotionalUsd ?? null,
      liquidityUsd: m.availableUsd, rateVolatility30d: null, oracleLagDays: null, protocolPd: protocolPd(m.protocol), supplyApy: m.supplyApy,
    }, { previous: p && p.grade !== "NR" ? { grade: p.grade, psl: p.psl, outlook: p.outlook } : null });
    const graded = out.coverage >= engine.COVERAGE_FLOOR;
    const row = {
      id: m.id, grade: graded ? out.grade : "NR", outlook: out.outlook, psl: out.psl, pslLow: out.pslLow, pslHigh: out.pslHigh,
      lgd: out.lgd, expectedLoss: out.expectedLoss, riskAdjustedApy: out.riskAdjustedApy, coverage: out.coverage,
      stabilityHeld: out.stabilityHeld, topDriver: out.drivers[0]?.label ?? null,
      drivers: out.drivers.map((x) => ({ key: x.key, label: x.label, share: x.share, detail: x.detail })),
      inputs: out.inputs, limitations: out.limitations, methodologyVersion: out.methodologyVersion, seed: out.seed, paths: out.paths,
      observed: { volatility: vol != null, depth: d != null, positions: !!pos?.buckets }, rawVol: vol, rawVolLong: volLong, history: liq, positions: pos ? { borrowers: pos.borrowers, debtUsd: pos.debtUsd, coverage: pos.coverage ?? null, source: pos.source, buckets: pos.buckets } : null, replay: replay(bt, pos?.buckets, m), depth: d ? { priceImpact: d.priceImpact, notionalUsd: d.depthNotionalUsd } : null, backtest: bt, computedAt: now,
    };
    ratings.push(row);
    if (p && p.grade !== row.grade && p.grade !== "NR" && row.grade !== "NR") {
      actions.push({ id: `${m.id}@${now}`, entityId: m.id, action: engine.gradeRank(row.grade) < engine.gradeRank(p.grade) ? "upgrade" : "downgrade", fromGrade: p.grade, toGrade: row.grade, fromPsl: p.psl, toPsl: row.psl, notches: Math.abs(engine.notchDelta(p.grade, row.grade)), observedAt: now });
    } else if (!p && row.grade !== "NR") {
      actions.push({ id: `${m.id}@${now}`, entityId: m.id, action: "initiate", fromGrade: null, toGrade: row.grade, fromPsl: null, toPsl: row.psl, notches: 0, observedAt: now });
    }
  }
  const cutoff = Date.now() - 365 * 86400000;
  const kept = actions.filter((a) => Date.parse(a.observedAt) >= cutoff).slice(-5000);
  const calibration = calibrate(ratings);
  try {
    const hist = (await readJson("latest/calibration.json", null))?.runs ?? [];
    hist.push({ at: now, methodologyVersion: engine.METHODOLOGY_VERSION, ...calibration });
    await writeJson("latest/calibration.json", { runs: hist.slice(-240) });
  } catch (e) { console.log(`  calibration history skipped: ${e.message}`); }
  console.log(`  calibration: rho vs worst 7d move ${calibration.rhoWorst7d}, markets with realized bad debt ${calibration.realized?.withBadDebt ?? "n/a"}`);
  await writeJson("latest/ratings.json", { generatedAt: now, methodologyVersion: engine.METHODOLOGY_VERSION, calibration, floor: engine.COVERAGE_FLOOR, scale: engine.BANDS, lossThreshold: engine.LOSS_THRESHOLD, horizonDays: engine.HORIZON_DAYS, count: ratings.length, ratings });
  await writeJson("latest/actions.json", { generatedAt: now, actions: kept });
  try { await writeCorrelations(facts, ratings, now); } catch (e) { console.log(`  correlations skipped: ${e.message}`); }
  try { await writeFeed(kept, candidates, now); } catch (e) { console.log(`  feed skipped: ${e.message}`); }
  // Carry the grade onto each market row so markets.json and the daily history record it.
  const byId = new Map(ratings.map((r) => [r.id, r]));
  for (const m of markets) { const r = byId.get(m.id); if (r && r.grade !== "NR") { m.grade = r.grade; m.psl = r.psl; } }
  const g = {};
  for (const r of ratings) g[r.grade] = (g[r.grade] ?? 0) + 1;
  console.log("  grades:", JSON.stringify(g));
  return { rated: ratings.filter((r) => r.grade !== "NR").length, considered: ratings.length, grades: g, observedVol: facts.filter((x) => x.vol != null).length, observedDepth: facts.filter((x) => x.d).length };
}


/**
 * Pairwise correlation of daily log returns for the largest collateral assets, over the last 90 days.
 * Answers "which collateral falls together", which is what turns several small losses into one large one.
 */
async function writeCorrelations(facts, ratings, now) {
  const graded = new Set(ratings.filter((r) => r.grade !== "NR").map((r) => r.id));
  const bySym = new Map();
  for (const f of facts) {
    const sym = f.m.collateral?.symbol ?? f.m.collateralSymbol;
    if (!sym || !f.cx?.length) continue;
    const e = bySym.get(sym) ?? { sym, usd: 0, cx: null };
    e.usd += graded.has(f.m.id) ? f.m.supplyUsd ?? 0 : 0;
    if (!e.cx || f.cx.length > e.cx.length) e.cx = f.cx;
    bySym.set(sym, e);
  }
  const assets = [...bySym.values()].filter((e) => e.usd > 0 && e.cx.length >= 40).sort((a, b) => b.usd - a.usd).slice(0, 18);
  if (assets.length < 3) throw new Error("not enough collateral history");
  const rets = assets.map((e) => {
    const m = new Map(e.cx.slice(-91).map(([d, p]) => [d, p]));
    const out = new Map();
    for (const [d, p] of m) { const q = m.get(d - 1); if (q) out.set(d, Math.max(-0.3, Math.min(0.3, Math.log(p / q)))); }
    return out;
  });
  const corr = (a, b) => {
    const xs = [], ys = [];
    for (const [d, x] of a) { const y = b.get(d); if (y != null) { xs.push(x); ys.push(y); } }
    if (xs.length < 30) return [null, xs.length];
    const mx = xs.reduce((s, v) => s + v, 0) / xs.length, my = ys.reduce((s, v) => s + v, 0) / ys.length;
    let sxy = 0, sxx = 0, syy = 0;
    for (let i = 0; i < xs.length; i++) { sxy += (xs[i] - mx) * (ys[i] - my); sxx += (xs[i] - mx) ** 2; syy += (ys[i] - my) ** 2; }
    return [sxx && syy ? Math.round((sxy / Math.sqrt(sxx * syy)) * 1000) / 1000 : null, xs.length];
  };
  const matrix = [], n = [];
  for (let i = 0; i < assets.length; i++) { matrix.push([]); n.push([]); for (let j = 0; j < assets.length; j++) { const [c, k] = i === j ? [1, rets[i].size] : corr(rets[i], rets[j]); matrix[i].push(c); n[i].push(k); } }
  const stats = assets.map((e, i) => {
    const r = [...rets[i].values()], mean = r.reduce((s, v) => s + v, 0) / (r.length || 1);
    const vol = Math.sqrt(r.reduce((s, v) => s + (v - mean) ** 2, 0) / Math.max(1, r.length - 1)) * Math.sqrt(365);
    let peak = 0, dd = 0; for (const [, p] of e.cx.slice(-91)) { peak = Math.max(peak, p); dd = Math.max(dd, 1 - p / peak); }
    return { symbol: e.sym, ratedSupplyUsd: e.usd, vol90d: Math.round(vol * 1000) / 1000, maxDrawdown90d: Math.round(dd * 1000) / 1000, days: r.length };
  });
  await writeJson("latest/correlations.json", { generatedAt: now, window: "90d daily log returns, clipped at 30%", assets: stats, matrix, n });
}

/** Atom feed of rating actions, so anyone can subscribe to upgrades and downgrades in a feed reader. */
async function writeFeed(actions, markets, now) {
  const name = new Map(markets.map((m) => [m.id, `${m.collateral?.symbol ?? m.collateralSymbol ?? "?"} / ${m.loan?.symbol ?? m.loanSymbol ?? "?"} on ${m.protocolName ?? m.protocol} ${m.chain ?? ""}`.trim()]));
  const x = (v) => String(v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const items = actions.slice(-60).reverse().map((a) => {
    const title = a.action === "initiate" ? `${a.toGrade} initiated: ${name.get(a.entityId) ?? a.entityId}` : `${a.fromGrade} to ${a.toGrade}: ${name.get(a.entityId) ?? a.entityId}`;
    return `<entry><id>urn:indenture:${x(a.id)}</id><title>${x(title)}</title><updated>${a.observedAt}</updated><link href="https://tokos-lending.vercel.app/#/market/${encodeURIComponent(a.entityId)}"/><summary>${x(`PSL ${a.fromPsl ?? "n/a"} to ${a.toPsl}`)}</summary></entry>`;
  }).join("");
  const xml = `<?xml version="1.0" encoding="utf-8"?><feed xmlns="http://www.w3.org/2005/Atom"><title>Indenture rating actions</title><id>urn:indenture:actions</id><updated>${now}</updated>${items}</feed>\n`;
  await fs.writeFile(path.join(DATA, "latest/actions.atom"), xml, "utf8");
}


/**
 * How well grades line up with what happened. Two checks, both published with every run:
 *   1. Rank correlation between PSL and each market's worst seven day collateral move over the last year.
 *   2. Realized bad debt from Morpho's own Liquidate events since each market was created: do markets that
 *      actually lost lender money carry higher PSL than those that did not (AUC, 0.5 means no skill).
 */
function calibrate(ratings) {
  const g = ratings.filter((r) => r.grade !== "NR");
  const rank = (a) => { const o = a.map((v, i) => [v, i]).sort((x, y) => x[0] - y[0]), out = []; let i = 0; while (i < o.length) { let j = i; while (j + 1 < o.length && o[j + 1][0] === o[i][0]) j++; for (let k = i; k <= j; k++) out[o[k][1]] = (i + j) / 2; i = j + 1; } return out; };
  const rho = (a, b) => { if (a.length < 8) return null; const x = rank(a), y = rank(b), n = x.length, mx = x.reduce((s, v) => s + v, 0) / n, my = y.reduce((s, v) => s + v, 0) / n; let s = 0, sx = 0, sy = 0; for (let i = 0; i < n; i++) { s += (x[i] - mx) * (y[i] - my); sx += (x[i] - mx) ** 2; sy += (y[i] - my) ** 2; } return sx && sy ? Math.round((s / Math.sqrt(sx * sy)) * 100) / 100 : null; };
  const bt = g.filter((r) => r.backtest);
  const out = { graded: g.length, backtested: bt.length, rhoWorst7d: rho(bt.map((r) => r.psl), bt.map((r) => r.backtest.worst7d)), rhoLiquidatable7d: rho(bt.map((r) => r.psl), bt.map((r) => r.backtest.liquidatableShare7d)) };
  const rp = g.filter((r) => r.replay);
  out.rhoUnderwater1d = rho(rp.map((r) => r.psl), rp.map((r) => r.replay.underwater1d));
  out.rhoUnderwater7d = rho(rp.map((r) => r.psl), rp.map((r) => r.replay.underwater7d));
  out.meanPsl = g.length ? Math.round((g.reduce((a, r) => a + r.psl, 0) / g.length) * 1000) / 1000 : null;
  const h = g.filter((r) => r.history && r.history.badDebtUsd != null);
  if (h.length >= 8) {
    const bad = h.filter((r) => r.history.badDebtUsd > 1000), good = h.filter((r) => !(r.history.badDebtUsd > 1000));
    let wins = 0, pairs = 0;
    for (const b of bad) for (const o of good) { pairs++; wins += b.psl > o.psl ? 1 : b.psl === o.psl ? 0.5 : 0; }
    out.realized = { markets: h.length, withBadDebt: bad.length, badDebtUsd: Math.round(bad.reduce((a, r) => a + r.history.badDebtUsd, 0)), auc: pairs ? Math.round((wins / pairs) * 100) / 100 : null };
  }
  return out;
}

/**
 * Stress replay against real positions: the share of debt that last year's worst one day and seven day collateral
 * moves would have pushed underwater, net of the liquidation bonus, with today's borrowers. Underwater means the
 * collateral, after paying the liquidator, no longer covers the debt. Uses observed positions when available.
 */
function replay(bt, buckets, m) {
  if (!bt || !m.lltv) return null;
  const b = buckets?.length ? buckets : [{ ltvOfLltv: 0.6, debtShare: 0.35 }, { ltvOfLltv: 0.8, debtShare: 0.35 }, { ltvOfLltv: 0.9, debtShare: 0.2 }, { ltvOfLltv: 0.96, debtShare: 0.1 }];
  const bonus = m.liquidationBonus ?? 0.05;
  const under = (d) => b.reduce((a, x) => a + (d > 1 - Math.min(1, x.ltvOfLltv * m.lltv) * (1 + bonus) ? x.debtShare : 0), 0);
  return { underwater1d: Math.round(under(bt.worst1d) * 1000) / 1000, underwater7d: Math.round(under(bt.worst7d) * 1000) / 1000, positions: buckets?.length ? "observed" : "assumed" };
}
