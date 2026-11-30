/**
 * Borrower positions for Morpho Blue markets, read on chain.
 *
 * Who borrows is found from Morpho's Borrow events. The scan is incremental: each run starts where the last
 * one stopped, and a cache in data/cache keeps the borrower list per market, so after the first backfill a run
 * costs one or two log requests per chain. How much each borrower owes and posts comes from `position()` and
 * the market's own oracle, so the LTV of every position is exact at the block read.
 *
 * Until a chain's backfill reaches the head, its markets keep the published borrower prior.
 */
import { createPublicClient, decodeEventLog, fallback, http, parseAbi, parseAbiItem, toEventSelector } from "viem";
import { addressesRegistry, deployments } from "@morpho-org/blue-sdk";
import { rpcClient } from "./chains.mjs";
import { readJson, writeJson } from "./write.mjs";
import { topBorrowers, badDebtByMarket } from "./morpho-api.mjs";

const BORROW = parseAbiItem("event Borrow(bytes32 indexed id, address caller, address indexed onBehalf, address indexed receiver, uint256 assets, uint256 shares)");
const LIQUIDATE = parseAbiItem("event Liquidate(bytes32 indexed id, address indexed caller, address indexed borrower, uint256 repaidAssets, uint256 repaidShares, uint256 seizedAssets, uint256 badDebtAssets, uint256 badDebtShares)");
const BLUE = parseAbi([
  "function position(bytes32 id, address user) view returns (uint256 supplyShares, uint128 borrowShares, uint128 collateral)",
  "function market(bytes32 id) view returns (uint128 totalSupplyAssets, uint128 totalSupplyShares, uint128 totalBorrowAssets, uint128 totalBorrowShares, uint128 lastUpdate, uint128 fee)",
]);
const TOPIC_BORROW = toEventSelector(BORROW), TOPIC_LIQ = toEventSelector(LIQUIDATE);
const ORACLE = parseAbi(["function price() view returns (uint256)"]);
const SCAN_BUDGET_MS = 170_000;
// Free public RPCs refuse eth_getLogs on most chains. Blockscout's keyless API serves the same logs, 1,000 at a
// time, so it is the fallback wherever the RPC says no.
const BLOCKSCOUT = { 1: "https://eth.blockscout.com", 8453: "https://base.blockscout.com", 42161: "https://arbitrum.blockscout.com", 10: "https://optimism.blockscout.com", 130: "https://unichain.blockscout.com", 137: "https://polygon.blockscout.com" };
// Keyless RPCs that have served eth_getLogs over wide ranges. Tried after the chain's default RPCs refuse.
const LOG_RPCS = {
  8453: ["https://base.llamarpc.com", "https://base-mainnet.public.blastapi.io", "https://1rpc.io/base", "https://base.meowrpc.com"],
  42161: ["https://arbitrum.llamarpc.com", "https://arbitrum-one.public.blastapi.io", "https://1rpc.io/arb"],
  999: ["https://rpc.hyperliquid.xyz/evm", "https://hyperliquid.drpc.org"],
};
const logClient = (chainId) => LOG_RPCS[chainId] ? createPublicClient({ transport: fallback(LOG_RPCS[chainId].map((u) => http(u, { timeout: 30_000, retryCount: 1 })), { rank: false }) }) : null;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function blockscoutLogs(chainId, address, topic0, from, to) {
  const base = BLOCKSCOUT[chainId];
  if (!base) throw new Error("no blockscout host");
  const url = `${base}/api?module=logs&action=getLogs&address=${address}&topic0=${topic0}&fromBlock=${from}&toBlock=${to}`;
  for (let i = 0; i < 4; i++) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(30000), headers: { accept: "application/json" } });
      if (r.status === 429) { await sleep(1500 * (i + 1)); continue; }
      const j = await r.json();
      if (j.status === "0" && /no records/i.test(j.message ?? "")) return [];
      if (!Array.isArray(j.result)) throw new Error(String(j.message ?? j.result).slice(0, 120));
      return j.result;
    } catch (e) { if (i === 3) throw e; await sleep(800 * (i + 1)); }
  }
  return [];
}
const EDGES = [0.5, 0.7, 0.8, 0.85, 0.9, 0.95, 0.98, 1.0];

const scans = new Map();
let apiWarned = false, badDebtMemo = null;
function scanChain(chainId) {
  if (!scans.has(chainId)) scans.set(chainId, doScan(chainId).catch((e) => { console.log(`  positions: chain ${chainId} scan failed: ${e.shortMessage ?? e.message}`); return null; }));
  return scans.get(chainId);
}

async function doScan(chainId) {
  // The SDK keeps the deployment block under deployments[chain].blue and the address in the registry.
  const start = deployments?.[chainId]?.blue, blue = addressesRegistry?.[chainId]?.blue;
  if (!blue || start == null) return null;
  const c = rpcClient(chainId);
  const file = `cache/morpho-borrowers-${chainId}.json`;
  const cache = (await readJson(file, null)) ?? { lastBlock: Number(start) - 1, pairs: {}, liq: {} };
  cache.liq ??= {};
  // Caches written before sources were tracked: chains without Blockscout were only ever scanned over RPC.
  cache.sources ??= BLOCKSCOUT[chainId] ? ["unknown"] : ["rpc"];
  const head = Number(await c.getBlockNumber());
  let from = cache.lastBlock + 1, step = 20_000;
  const t0 = Date.now();
  let added = 0, mode = BLOCKSCOUT[chainId] ? "blockscout" : "rpc", lc = c;
  const tried = new Set();
  const ingestLog = (l) => {
    const id = l.args.id.toLowerCase();
    if (l.eventName === "Liquidate") {
      const q = (cache.liq[id] ??= { n: 0, repaid: "0", badDebt: "0" });
      q.n++; q.repaid = (BigInt(q.repaid) + l.args.repaidAssets).toString(); q.badDebt = (BigInt(q.badDebt) + l.args.badDebtAssets).toString();
      return;
    }
    const who = l.args.onBehalf.toLowerCase();
    const set = (cache.pairs[id] ??= []);
    if (!set.includes(who)) { set.push(who); added++; }
  };
  while (from <= head && Date.now() - t0 < SCAN_BUDGET_MS) {
    const to = Math.min(head, from + step - 1);
    try {
      let logs = [];
      if (mode === "rpc") {
        // One event per request: some RPCs reject topic OR lists.
        for (const ev of [BORROW, LIQUIDATE]) logs.push(...(await lc.getLogs({ address: blue, event: ev, fromBlock: BigInt(from), toBlock: BigInt(to) })));
      } else {
        // Blockscout returns at most 1,000 logs per request. Ranges are chunked and halved whenever a page is full,
        // so nothing is skipped whatever order the API returns rows in.
        const raw = [];
        let full = false;
        for (const t of [TOPIC_BORROW, TOPIC_LIQ]) { const r = await blockscoutLogs(chainId, blue, t, from, to); if (r.length >= 1000) full = true; raw.push(...r); }
        if (full) { if (step <= 500) throw new Error(`more than 1000 logs within 500 blocks at ${from}`); step = Math.max(500, Math.floor(step / 4)); continue; }
        logs = raw.map((x) => decodeEventLog({ abi: [BORROW, LIQUIDATE], data: x.data, topics: x.topics.filter(Boolean) }));
        await sleep(150);
      }
      for (const l of logs) ingestLog(l);
      cache.lastBlock = to; from = to + 1;
      if (logs.length < 300) step = Math.min(mode === "rpc" ? 200_000 : 2_000_000, step * 2);
    } catch (e) {
      const why = String(e.shortMessage ?? e.message).slice(0, 100);
      if (mode === "rpc" && step > 1_000) { step = Math.max(1_000, Math.floor(step / 4)); continue; }
      tried.add(mode === "rpc" ? `rpc:${lc === c ? "default" : "logs"}` : "blockscout");
      // Fall through the sources in order: Blockscout, extra log RPCs, the chain's default RPCs.
      if (BLOCKSCOUT[chainId] && !tried.has("blockscout")) { mode = "blockscout"; }
      else if (logClient(chainId) && !tried.has("rpc:logs")) { mode = "rpc"; lc = logClient(chainId); step = 2_000; }
      else if (!tried.has("rpc:default")) { mode = "rpc"; lc = c; step = 2_000; }
      else throw new Error(`no log source worked at block ${from}: ${why}`);
      console.log(`  positions: chain ${chainId} switching log source after: ${why}`);
    }
  }
  cache.caughtUp = head - cache.lastBlock < 5_000;
  cache.sources = [...new Set([...(cache.sources ?? []), mode])];
  cache.head = head;
  for (const k of Object.keys(cache.pairs)) cache.pairs[k].sort();
  await writeJson(file, cache);
  console.log(`  positions: chain ${chainId} scanned to ${cache.lastBlock} of ${head}, ${added} new borrowers, ${cache.caughtUp ? "caught up" : "backfilling"}`);
  return { blue, cache };
}

/** Debt weighted LTV over LLTV buckets for one market, or null when positions are not available yet. */
export async function positionsFor(m) {
  if (m.protocol !== "morpho-blue" || !m.marketId || !m.oracle || !m.lltv) return null;
  const s = await scanChain(m.chainId);
  const blue = s?.blue ?? addressesRegistry?.[m.chainId]?.blue;
  if (!blue) return null;
  // Union of every source of borrower addresses. Coverage below decides whether the result is complete enough.
  const users = new Set(s?.cache?.pairs?.[m.marketId.toLowerCase()] ?? []);
  try { for (const u of await topBorrowers(m.chainId, m.marketId)) users.add(u); } catch (e) { if (!apiWarned) { apiWarned = true; console.log(`  positions: API discovery unavailable: ${e.message.slice(0, 160)}`); } }
  if (!users.size) return null;
  const c = rpcClient(m.chainId);
  try {
    const [mk, price] = await c.multicall({ contracts: [{ address: blue, abi: BLUE, functionName: "market", args: [m.marketId] }, { address: m.oracle, abi: ORACLE, functionName: "price" }], allowFailure: false });
    const [, , tba, tbs] = mk;
    if (tbs === 0n || price === 0n) return null;
    const list = [...users], res = [];
    for (let i = 0; i < list.length; i += 150) res.push(...(await c.multicall({ contracts: list.slice(i, i + 150).map((u) => ({ address: blue, abi: BLUE, functionName: "position", args: [m.marketId, u] })), allowFailure: true })));
    const lltv = m.lltv, dec = m.loan?.decimals ?? 18, px = m.loan?.priceUsd ?? null;
    const bins = EDGES.map(() => ({ debt: 0n, wsum: 0 }));
    let total = 0n, n = 0;
    for (const r of res) {
      if (r.status !== "success") continue;
      const [, bs, coll] = r.result;
      if (bs === 0n) continue;
      const debt = (bs * tba + tbs - 1n) / tbs;
      const collInLoan = (coll * price) / 10n ** 36n;
      const ltv = collInLoan > 0n ? Number((debt * 1_000_000n) / collInLoan) / 1e6 : 9;
      const rel = ltv / lltv;
      let k = EDGES.findIndex((e) => rel <= e); if (k < 0) k = EDGES.length - 1;
      bins[k].debt += debt; bins[k].wsum += Math.min(rel, 1.2) * Number(debt / 10n ** BigInt(Math.max(0, dec - 6)));
      total += debt; n++;
    }
    if (total === 0n || n === 0) return null;
    // Only trust the distribution when the positions found account for nearly all of the market's debt.
    const coverage = Number((total * 10_000n) / tba) / 10_000;
    if (coverage < 0.9) return { buckets: null, borrowers: n, coverage, debtUsd: null, source: "incomplete" };
    const scale = (v) => Number(v / 10n ** BigInt(Math.max(0, dec - 6)));
    const tot = scale(total);
    const buckets = bins.filter((b) => b.debt > 0n).map((b) => ({ ltvOfLltv: Math.round((b.wsum / scale(b.debt)) * 1000) / 1000, debtShare: Math.round((scale(b.debt) / tot) * 10000) / 10000 }));
    return { buckets, borrowers: n, coverage: Math.min(1, coverage), debtUsd: px != null ? (tot / 1e6) * px : null, source: "onchain" };
  } catch (e) {
    console.log(`  positions: ${m.id} read failed: ${e.shortMessage ?? e.message}`);
    return null;
  }
}

/**
 * Lender loss history for a market. Bad debt comes from the Morpho API's record of each market; liquidation counts
 * come from our own event scan, and only when that scan read exact RPC logs from deployment to now.
 */
export async function liquidationsFor(m) {
  if (m.protocol !== "morpho-blue" || !m.marketId) return null;
  badDebtMemo ??= badDebtByMarket([1, 8453, 10, 42161, 130, 137, 999, 747474]).catch((e) => { console.log(`  history: bad debt unavailable: ${e.message.slice(0, 160)}`); return null; });
  const [bd, sc] = await Promise.all([badDebtMemo, scanChain(m.chainId)]);
  const rec = bd?.get(m.marketId.toLowerCase());
  const exact = sc?.cache?.caughtUp && (sc.cache.sources ?? []).every((x) => x === "rpc");
  const q = exact ? sc.cache.liq[m.marketId.toLowerCase()] : null;
  if (!rec && !exact) return null;
  const dec = m.loan?.decimals ?? 18, px = m.loan?.priceUsd ?? null;
  const usdOf = (raw) => (px == null ? null : (Number(BigInt(raw) / 10n ** BigInt(Math.max(0, dec - 6))) / 1e6) * px);
  const scanned = q ? usdOf(q.badDebt) : exact ? 0 : null;
  const badDebtUsd = rec ? (rec.realizedUsd ?? 0) + (rec.openUsd ?? 0) : scanned;
  return { liquidations: exact ? (q?.n ?? 0) : null, repaidUsd: exact ? (q ? usdOf(q.repaid) : 0) : null, badDebtUsd, source: rec ? "morpho api" : "onchain events" };
}
