/**
 * Morpho Blue, isolated loan-pair markets.
 *
 * Split by design: the REST API is used only to discover which market ids exist,
 * and every number comes from the Morpho singleton on chain. The probe showed the
 * REST state route is per market, so reading state over HTTP would mean thousands
 * of requests against a free shared endpoint; one multicall per chain reads them
 * all. Discovery is cheap and paginated, state is batched.
 *
 * Addresses come from @morpho-org/blue-sdk, which Morpho maintains.
 */

import { addressesRegistry } from "@morpho-org/blue-sdk";
import { parseAbi } from "viem";
import { CHAINS, chainName, rpcClient } from "./chains.mjs";

const MORPHO_ABI = parseAbi([
  "function market(bytes32 id) view returns (uint128 totalSupplyAssets, uint128 totalSupplyShares, uint128 totalBorrowAssets, uint128 totalBorrowShares, uint128 lastUpdate, uint128 fee)",
  "function idToMarketParams(bytes32 id) view returns (address loanToken, address collateralToken, address oracle, address irm, uint256 lltv)",
]);

const IRM_ABI = parseAbi([
  "struct MarketParams { address loanToken; address collateralToken; address oracle; address irm; uint256 lltv; }",
  "struct Market { uint128 totalSupplyAssets; uint128 totalSupplyShares; uint128 totalBorrowAssets; uint128 totalBorrowShares; uint128 lastUpdate; uint128 fee; }",
  "function borrowRateView(MarketParams marketParams, Market market) view returns (uint256)",
]);

const ERC20_ABI = parseAbi([
  "function symbol() view returns (string)",
  "function decimals() view returns (uint8)",
]);

const WAD = 10n ** 18n;
const SECONDS_PER_YEAR = 31_536_000;
const ZERO = "0x0000000000000000000000000000000000000000";

/**
 * Chains where Morpho is deployed and we have a free RPC configured.
 *
 * Throws rather than returning an empty list. A dependency whose shape changed
 * under us is the failure mode that quietly turns a working ingest into one that
 * reports zero markets forever, which is worse than a loud break.
 */
export function morphoChains() {
  const entries = Object.entries(addressesRegistry ?? {});
  if (!entries.length) {
    throw new Error("@morpho-org/blue-sdk exported an empty address registry: the package shape changed");
  }
  const withBlue = entries.filter(([, a]) => a?.blue);
  if (!withBlue.length) {
    throw new Error(
      `address registry has ${entries.length} chains but none expose a 'blue' address: the package shape changed. ` +
        `Sample keys: ${Object.keys(entries[0][1] ?? {}).slice(0, 8).join(",")}`,
    );
  }
  const out = withBlue
    .map(([id, a]) => ({ chainId: Number(id), blue: a.blue, irm: a.adaptiveCurveIrm ?? null }))
    .filter((c) => CHAINS[c.chainId]);
  if (!out.length) {
    throw new Error(`Morpho is deployed on ${withBlue.length} chains but none are in the RPC config. Add chains to chains.mjs.`);
  }
  return out;
}

/**
 * Market ids per chain, from the REST registry. Cursor paginated; the loop is
 * bounded and stops when the cursor stops changing, so a renamed pagination
 * parameter upstream degrades to a short page rather than spinning forever.
 */
async function discoverMarketIds() {
  const byChain = new Map();
  let cursor = null;
  let pages = 0;
  const seenCursors = new Set();

  while (pages < 120) {
    const url = new URL("https://api.morpho.org/v0/blue/markets");
    url.searchParams.set("limit", "1000");
    // Morpho Blue is permissionless, so the raw registry carries a long tail of
    // spam and test markets created with worthless tokens. Base alone registers
    // 4,475 markets against 1,907 on Ethereum. `listed` is Morpho's own curation
    // flag; using it is a documented editorial choice, not a silent filter, and
    // the unlisted count is reported in meta.json.
    url.searchParams.set("listed", "true");
    if (cursor) url.searchParams.set("cursor", cursor);

    const res = await fetch(url, {
      headers: { accept: "application/json", "user-agent": "tokos-data-ingest" },
      signal: AbortSignal.timeout(30_000),
    });
    if (!res.ok) throw new Error(`markets registry HTTP ${res.status} on page ${pages}`);
    const body = await res.json();
    const items = body?.data ?? body?.items ?? [];
    if (!Array.isArray(items) || items.length === 0) break;

    for (const m of items) {
      if (!CHAINS[m.chain_id]) continue;
      if (!byChain.has(m.chain_id)) byChain.set(m.chain_id, []);
      byChain.get(m.chain_id).push({
        marketId: m.market_id,
        chainId: m.chain_id,
        loanToken: m.loan_token,
        collateralToken: m.collateral_token,
        oracle: m.oracle_address,
        irm: m.irm_address,
        lltv: m.lltv_wad ? Number(BigInt(m.lltv_wad) / 10n ** 12n) / 1e6 : null,
      });
    }

    pages += 1;
    const next = body?.cursor ?? null;
    if (!next || seenCursors.has(next)) break;
    seenCursors.add(next);
    cursor = next;
    await new Promise((r) => setTimeout(r, 80));
  }

  const total = [...byChain.values()].reduce((a, v) => a + v.length, 0);
  console.log(`  registry: ${total} markets on ${byChain.size} supported chains across ${pages} pages`);
  return byChain;
}

/** Per-second WAD rate to an effective annual rate. */
function wadRateToApy(ratePerSecond) {
  if (ratePerSecond == null) return null;
  const r = Number((ratePerSecond * 1_000_000_000n) / WAD) / 1e9;
  if (!Number.isFinite(r) || r <= 0) return 0;
  return Math.expm1(r * SECONDS_PER_YEAR);
}

async function ingestChain({ chainId, blue, irm }, markets) {
  const client = rpcClient(chainId);

  // State for every market on this chain, one batched call.
  const states = await client.multicall({
    contracts: markets.map((m) => ({ address: blue, abi: MORPHO_ABI, functionName: "market", args: [m.marketId] })),
    allowFailure: true,
  });

  // Token metadata. Collect the distinct token set first so a token used by fifty
  // markets is read once.
  const tokenSet = new Map();
  for (const m of markets) {
    for (const addr of [m.loanToken, m.collateralToken]) {
      if (addr && addr !== ZERO) tokenSet.set(addr.toLowerCase(), addr);
    }
  }
  const tokenList = [...tokenSet.values()];
  const [symbols, decimalsList] = await Promise.all([
    client.multicall({ contracts: tokenList.map((a) => ({ address: a, abi: ERC20_ABI, functionName: "symbol" })), allowFailure: true }),
    client.multicall({ contracts: tokenList.map((a) => ({ address: a, abi: ERC20_ABI, functionName: "decimals" })), allowFailure: true }),
  ]);
  const meta = new Map();
  tokenList.forEach((addr, i) => {
    meta.set(addr.toLowerCase(), {
      symbol: symbols[i]?.status === "success" ? symbols[i].result : null,
      decimals: decimalsList[i]?.status === "success" ? Number(decimalsList[i].result) : null,
    });
  });

  // Borrow rates. Only markets with a live IRM and real state are worth asking about.
  const ratable = [];
  markets.forEach((m, i) => {
    const s = states[i];
    if (s?.status !== "success") return;
    if (!m.irm || m.irm === ZERO) return;
    ratable.push({ index: i, market: m, state: s.result });
  });

  const rateResults = ratable.length
    ? await client.multicall({
        contracts: ratable.map(({ market: m, state }) => ({
          address: m.irm,
          abi: IRM_ABI,
          functionName: "borrowRateView",
          args: [
            { loanToken: m.loanToken, collateralToken: m.collateralToken, oracle: m.oracle, irm: m.irm, lltv: BigInt(Math.round((m.lltv ?? 0) * 1e18)) },
            { totalSupplyAssets: state[0], totalSupplyShares: state[1], totalBorrowAssets: state[2], totalBorrowShares: state[3], lastUpdate: state[4], fee: state[5] },
          ],
        })),
        allowFailure: true,
      })
    : [];

  const rateByIndex = new Map();
  ratable.forEach((r, i) => {
    if (rateResults[i]?.status === "success") rateByIndex.set(r.index, rateResults[i].result);
  });

  const blockNumber = await client.getBlockNumber().catch(() => null);
  const rows = [];

  markets.forEach((m, i) => {
    const s = states[i];
    if (s?.status !== "success") return;
    const [totalSupplyAssets, , totalBorrowAssets, , , fee] = s.result;
    // An empty market is registry noise, not a market anyone can use.
    if (totalSupplyAssets === 0n) return;

    const loanMeta = meta.get(m.loanToken?.toLowerCase()) ?? { symbol: null, decimals: null };
    const collMeta = m.collateralToken && m.collateralToken !== ZERO ? meta.get(m.collateralToken.toLowerCase()) : null;

    const utilization = totalSupplyAssets > 0n ? Number((totalBorrowAssets * 1_000_000n) / totalSupplyAssets) / 1e6 : 0;
    const borrowApy = wadRateToApy(rateByIndex.get(i));
    const feeRate = Number(fee) / 1e18;
    const supplyApy = borrowApy == null ? null : borrowApy * utilization * (1 - feeRate);

    rows.push({
      id: `morpho-blue:${m.chainId}:${m.marketId}`,
      protocol: "morpho-blue",
      protocolName: "Morpho Blue",
      marketName: `Morpho Blue ${chainName(m.chainId)}`,
      marketId: m.marketId,
      chainId: m.chainId,
      chain: chainName(m.chainId),
      kind: "isolated",
      loan: {
        symbol: loanMeta.symbol ?? `${m.loanToken.slice(0, 6)}…`,
        address: m.loanToken,
        decimals: loanMeta.decimals,
      },
      collateral: collMeta
        ? { symbol: collMeta.symbol ?? `${m.collateralToken.slice(0, 6)}…`, address: m.collateralToken, decimals: collMeta.decimals }
        : null,
      // Morpho has no separate LTV and liquidation threshold: lltv is both.
      ltv: m.lltv,
      lltv: m.lltv,
      // Morpho derives the incentive from lltv rather than storing a bonus.
      liquidationBonus: m.lltv ? Math.min(0.15, 1 / (0.3 * m.lltv + 0.7) - 1) : null,
      reserveFactor: feeRate,
      supplyRaw: totalSupplyAssets.toString(),
      borrowRaw: totalBorrowAssets.toString(),
      utilization,
      supplyApy,
      borrowApy,
      caps: null,
      flags: { active: true, frozen: false, borrowingEnabled: true, collateralEnabled: !!collMeta },
      oracle: m.oracle,
      irm: m.irm,
      blockNumber: blockNumber ? Number(blockNumber) : null,
    });
  });

  return rows;
}

export async function ingestMorpho() {
  const chains = morphoChains();
  console.log(`morpho: ${chains.length} chains with a deployment and a configured RPC`);

  let byChain;
  try {
    byChain = await discoverMarketIds();
  } catch (e) {
    console.error(`morpho: registry discovery failed: ${e}`);
    return { rows: [], failures: [{ market: "registry", error: String(e).slice(0, 200) }] };
  }

  const settled = await Promise.allSettled(
    chains
      .filter((c) => (byChain.get(c.chainId) ?? []).length > 0)
      .map(async (c) => {
        const markets = byChain.get(c.chainId);
        const started = Date.now();
        const rows = await ingestChain(c, markets);
        console.log(`  ${chainName(c.chainId).padEnd(14)} ${String(rows.length).padStart(4)} active of ${String(markets.length).padStart(4)} registered  ${Date.now() - started}ms`);
        return rows;
      }),
  );

  const rows = [];
  const failures = [];
  settled.forEach((r, i) => {
    if (r.status === "fulfilled") rows.push(...r.value);
    else failures.push({ market: `morpho chain ${chains[i]?.chainId}`, error: String(r.reason).slice(0, 200) });
  });

  for (const f of failures) console.warn(`  FAILED ${f.market}: ${f.error}`);
  console.log(`morpho: ${rows.length} active markets, ${failures.length} chain failures`);
  return { rows, failures };
}
