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
import { parseAbi, parseAbiItem } from "viem";
import { addressesRegistry, deployments } from "@morpho-org/blue-sdk";
import { rpcClient } from "./chains.mjs";
import { readJson, writeJson } from "./write.mjs";

const BORROW = parseAbiItem("event Borrow(bytes32 indexed id, address caller, address indexed onBehalf, address indexed receiver, uint256 assets, uint256 shares)");
const LIQUIDATE = parseAbiItem("event Liquidate(bytes32 indexed id, address indexed caller, address indexed borrower, uint256 repaidAssets, uint256 repaidShares, uint256 seizedAssets, uint256 badDebtAssets, uint256 badDebtShares)");
const BLUE = parseAbi([
  "function position(bytes32 id, address user) view returns (uint256 supplyShares, uint128 borrowShares, uint128 collateral)",
  "function market(bytes32 id) view returns (uint128 totalSupplyAssets, uint128 totalSupplyShares, uint128 totalBorrowAssets, uint128 totalBorrowShares, uint128 lastUpdate, uint128 fee)",
]);
const ORACLE = parseAbi(["function price() view returns (uint256)"]);
const SCAN_BUDGET_MS = 150_000;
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
  let added = 0;
  while (from <= head && Date.now() - t0 < SCAN_BUDGET_MS) {
    const to = Math.min(head, from + step - 1);
    try {
      const logs = await c.getLogs({ address: blue, events: [BORROW, LIQUIDATE], fromBlock: BigInt(from), toBlock: BigInt(to) });
      for (const l of logs) {
        const id = l.args.id.toLowerCase();
        if (l.eventName === "Liquidate") {
          const q = (cache.liq[id] ??= { n: 0, repaid: "0", badDebt: "0" });
          q.n++; q.repaid = (BigInt(q.repaid) + l.args.repaidAssets).toString(); q.badDebt = (BigInt(q.badDebt) + l.args.badDebtAssets).toString();
          continue;
        }
        const who = l.args.onBehalf.toLowerCase();
        const set = (cache.pairs[id] ??= []);
        if (!set.includes(who)) { set.push(who); added++; }
      }
      cache.lastBlock = to; from = to + 1;
      if (step < 200_000 && logs.length < 2_000) step = Math.min(200_000, step * 2);
    } catch {
      if (step <= 1_000) throw new Error(`getLogs refused even 1000 blocks at ${from}`);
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
