/**
 * Aave v3 and its forks, read directly from chain.
 *
 * No subgraph and no API key. Addresses come from @bgd-labs/aave-address-book,
 * which Aave maintains, so a new deployment arrives with a dependency bump rather
 * than a code change. Every reserve read is batched through Multicall3, so a market
 * with 68 reserves costs a couple of RPC requests rather than 136.
 */

import * as addressBook from "@bgd-labs/aave-address-book";
import { parseAbi } from "viem";
import { CHAINS, chainName, rpcClient } from "./chains.mjs";

const DATA_PROVIDER_ABI = parseAbi([
  "function getAllReservesTokens() view returns ((string symbol, address tokenAddress)[])",
  "function getReserveConfigurationData(address asset) view returns (uint256 decimals, uint256 ltv, uint256 liquidationThreshold, uint256 liquidationBonus, uint256 reserveFactor, bool usageAsCollateralEnabled, bool borrowingEnabled, bool stableBorrowRateEnabled, bool isActive, bool isFrozen)",
  "function getReserveData(address asset) view returns (uint256 unbacked, uint256 accruedToTreasuryScaled, uint256 totalAToken, uint256 totalStableDebt, uint256 totalVariableDebt, uint256 liquidityRate, uint256 variableBorrowRate, uint256 stableBorrowRate, uint256 averageStableBorrowRate, uint256 liquidityIndex, uint256 variableBorrowIndex, uint40 lastUpdateTimestamp)",
  "function getReserveCaps(address asset) view returns (uint256 borrowCap, uint256 supplyCap)",
]);

const RAY = 10n ** 27n;
const SECONDS_PER_YEAR = 31_536_000;

/** RAY-denominated per-second-compounding APR to an effective annual rate. */
function rayAprToApy(ray) {
  const apr = Number((ray * 1_000_000_000n) / RAY) / 1e9;
  if (!Number.isFinite(apr) || apr <= 0) return 0;
  return Math.expm1(apr); // continuous-compounding limit; within a basis point of per-second
}

/**
 * Every non-testnet Aave v3 market the address book knows about, on a chain we
 * have a free RPC for. Testnets and chains without RPC config are skipped rather
 * than guessed at.
 */
export function discoverAaveMarkets() {
  const out = [];
  for (const [key, m] of Object.entries(addressBook)) {
    if (!key.startsWith("AaveV3") || !m || typeof m !== "object") continue;
    if (/Sepolia|Fuji|Testnet|Devnet|Goerli/i.test(key)) continue;
    const chainId = m.CHAIN_ID;
    const dataProvider = m.AAVE_PROTOCOL_DATA_PROVIDER;
    if (!chainId || !dataProvider || !CHAINS[chainId]) continue;
    // Several deployments share one chain (Core, Lido, EtherFi on Ethereum).
    // The deployment name is part of the market identity, not noise.
    const instance = key.replace(/^AaveV3/, "");
    out.push({
      protocol: "aave-v3",
      protocolName: "Aave V3",
      marketKey: key,
      marketName: `Aave V3 ${instance.replace(/([a-z])([A-Z])/g, "$1 $2")}`,
      chainId,
      dataProvider,
      pool: m.POOL ?? null,
    });
  }
  // Spark Lend is an Aave v3 fork that the address book does not carry, so it is listed here by hand.
  // If an address is wrong the read fails for this market only and the run continues.
  out.push({
    protocol: "spark",
    protocolName: "Spark Lend",
    marketKey: "SparkEthereum",
    marketName: "Spark Lend Ethereum",
    chainId: 1,
    dataProvider: "0xFc21d6d146E6086B8359705C8b28512a983db0cb",
    pool: "0xC13e21B648A5Ee794902342038FF3aDAB66BE987",
  });
  return out;
}

async function ingestOneMarket(market) {
  const client = rpcClient(market.chainId);
  const dp = market.dataProvider;

  const tokens = await client.readContract({
    address: dp,
    abi: DATA_PROVIDER_ABI,
    functionName: "getAllReservesTokens",
  });
  if (!tokens.length) return [];

  const call = (functionName, asset) => ({ address: dp, abi: DATA_PROVIDER_ABI, functionName, args: [asset] });

  const [configs, datas, caps] = await Promise.all([
    client.multicall({ contracts: tokens.map((t) => call("getReserveConfigurationData", t.tokenAddress)), allowFailure: true }),
    client.multicall({ contracts: tokens.map((t) => call("getReserveData", t.tokenAddress)), allowFailure: true }),
    client.multicall({ contracts: tokens.map((t) => call("getReserveCaps", t.tokenAddress)), allowFailure: true }),
  ]);

  const blockNumber = await client.getBlockNumber().catch(() => null);
  const rows = [];

  for (let i = 0; i < tokens.length; i++) {
    const cfg = configs[i];
    const data = datas[i];
    if (cfg?.status !== "success" || data?.status !== "success") continue;

    const [decimals, ltv, liqThreshold, liqBonus, reserveFactor, collateralEnabled, borrowingEnabled, , isActive, isFrozen] = cfg.result;
    const [, , totalAToken, totalStableDebt, totalVariableDebt, liquidityRate, variableBorrowRate] = data.result;
    const cap = caps[i]?.status === "success" ? caps[i].result : null;

    const totalDebt = totalStableDebt + totalVariableDebt;
    const supplyRaw = totalAToken;
    const utilization = supplyRaw > 0n ? Number((totalDebt * 1_000_000n) / supplyRaw) / 1e6 : 0;

    rows.push({
      id: `aave-v3:${market.chainId}:${tokens[i].tokenAddress.toLowerCase()}:${market.marketKey}`,
      protocol: market.protocol,
      protocolName: market.protocolName,
      marketName: market.marketName,
      chainId: market.chainId,
      chain: chainName(market.chainId),
      kind: "pooled",
      loan: {
        symbol: tokens[i].symbol,
        address: tokens[i].tokenAddress,
        decimals: Number(decimals),
      },
      // A pooled reserve has no single paired collateral. Risk comes from every
      // asset enabled as collateral against it, which the isolated-market shape
      // cannot express. Left null rather than invented.
      collateral: null,
      ltv: Number(ltv) / 10_000,
      lltv: Number(liqThreshold) / 10_000,
      liquidationBonus: Number(liqBonus) / 10_000 - 1,
      reserveFactor: Number(reserveFactor) / 10_000,
      supplyRaw: supplyRaw.toString(),
      borrowRaw: totalDebt.toString(),
      utilization,
      supplyApy: rayAprToApy(liquidityRate),
      borrowApy: rayAprToApy(variableBorrowRate),
      caps: cap ? { borrowCap: Number(cap[0]), supplyCap: Number(cap[1]) } : null,
      flags: {
        active: isActive,
        frozen: isFrozen,
        borrowingEnabled,
        collateralEnabled,
      },
      blockNumber: blockNumber ? Number(blockNumber) : null,
    });
  }
  return rows;
}

export async function ingestAave() {
  const markets = discoverAaveMarkets();
  console.log(`aave: ${markets.length} deployments across ${new Set(markets.map((m) => m.chainId)).size} chains`);

  const settled = await Promise.allSettled(
    markets.map(async (m) => {
      const started = Date.now();
      const rows = await ingestOneMarket(m);
      console.log(`  ${m.marketName.padEnd(28)} ${String(rows.length).padStart(3)} reserves  ${Date.now() - started}ms`);
      return rows;
    }),
  );

  const rows = [];
  const failures = [];
  settled.forEach((r, i) => {
    if (r.status === "fulfilled") rows.push(...r.value);
    else failures.push({ market: markets[i].marketName, error: String(r.reason).slice(0, 200) });
  });

  for (const f of failures) console.warn(`  FAILED ${f.market}: ${f.error}`);
  console.log(`aave: ${rows.length} reserves, ${failures.length} deployment failures`);
  return { rows, failures };
}
