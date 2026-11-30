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
import { decodeEventLog, parseAbi, parseAbiItem, toEventSelector } from "viem";
import { addressesRegistry, deployments } from "@morpho-org/blue-sdk";
import { rpcClient } from "./chains.mjs";
import { readJson, writeJson } from "./write.mjs";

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
  const head = Number(await c.getBlockNumber());
  let from = cache.lastBlock + 1, step = 50_000;
  const t0 = Date.now();
  let added = 0, mode = BLOCKSCOUT[chainId] && chainId !== 747474 ? "blockscout" : "rpc";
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
      let logs;
      if (mode === "rpc") logs = await c.getLogs({ address: blue, events: [BORROW, LIQUIDATE], fromBlock: BigInt(from), toBlock: BigInt(to) });
      else {
        // Blockscout pages by count, not range: ask for both events from `from` to head and move to the last block seen.
        const raw = [];
        for (const t of [TOPIC_BORROW, TOPIC_LIQ]) raw.push(...(await blockscoutLogs(chainId, blue, t, from, head)));
        const lastFull = raw.length ? Math.min(...[TOPIC_BORROW, TOPIC_LIQ].map((t) => { const r = raw.filter((x) => x.topics[0] === t); return r.length >= 1000 ? Number(r[r.length - 1].blockNumber) - 1 : head; })) : head;
        if (lastFull < from) throw new Error(`more than 1000 logs in block ${from}`);
        logs = raw.filter((x) => Number(x.blockNumber) <= lastFull).map((x) => ({ ...decodeEventLog({ abi: [BORROW, LIQUIDATE], data: x.data, topics: x.topics.filter(Boolean) }) }));
        cache.lastBlock = Math.max(cache.lastBlock, lastFull); from = lastFull + 1;
        for (const l of logs) ingestLog(l);
        await sleep(250);
        continue;
      }
      for (const l of logs) ingestLog(l);
      cache.lastBlock = to; from = to + 1;
      if (step < 200_000 && logs.length < 2_000) step = Math.min(200_000, step * 2);
    } catch (e) {
      if (mode === "rpc" && step <= 1_000) {
        if (!BLOCKSCOUT[chainId]) throw new Error(`getLogs refused at ${from}: ${String(e.shortMessage ?? e.message).slice(0, 120)}`);
        console.log(`  positions: chain ${chainId} RPC refused logs (${String(e.shortMessage ?? e.message).slice(0, 80)}), using Blockscout`);
        mode = "blockscout"; continue;
      }
      if (mode === "blockscout") throw e;
      step = Math.max(1_000, Math.floor(step / 4));
    }
  }
  cache.caughtUp = head - cache.lastBlock < 5_000;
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
  if (!s?.cache?.caughtUp) return null;
  const users = s.cache.pairs[m.marketId.toLowerCase()] ?? [];
  if (!users.length) return null;
  const c = rpcClient(m.chainId);
  try {
    const [mk, price] = await c.multicall({ contracts: [{ address: s.blue, abi: BLUE, functionName: "market", args: [m.marketId] }, { address: m.oracle, abi: ORACLE, functionName: "price" }], allowFailure: false });
    const [, , tba, tbs] = mk;
    if (tbs === 0n || price === 0n) return null;
    const res = await c.multicall({ contracts: users.map((u) => ({ address: s.blue, abi: BLUE, functionName: "position", args: [m.marketId, u] })), allowFailure: true });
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
    const scale = (v) => Number(v / 10n ** BigInt(Math.max(0, dec - 6)));
    const tot = scale(total);
    const buckets = bins.filter((b) => b.debt > 0n).map((b) => ({ ltvOfLltv: Math.round((b.wsum / scale(b.debt)) * 1000) / 1000, debtShare: Math.round((scale(b.debt) / tot) * 10000) / 10000 }));
    return { buckets, borrowers: n, debtUsd: px != null ? (tot / 1e6) * px : null, source: "onchain" };
  } catch (e) {
    console.log(`  positions: ${m.id} read failed: ${e.shortMessage ?? e.message}`);
    return null;
  }
}

/** Realized liquidation history for a market, in loan asset units, once its chain has been scanned to the head. */
export async function liquidationsFor(m) {
  if (m.protocol !== "morpho-blue" || !m.marketId) return null;
  const s = await scanChain(m.chainId);
  if (!s?.cache?.caughtUp) return null;
  const q = s.cache.liq[m.marketId.toLowerCase()];
  const dec = m.loan?.decimals ?? 18, px = m.loan?.priceUsd ?? null;
  const usdOf = (raw) => (px == null ? null : (Number(BigInt(raw) / 10n ** BigInt(Math.max(0, dec - 6))) / 1e6) * px);
  return { liquidations: q?.n ?? 0, repaidUsd: q ? usdOf(q.repaid) : 0, badDebtUsd: q ? usdOf(q.badDebt) : 0, since: "market creation" };
}
