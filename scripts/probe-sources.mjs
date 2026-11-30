/**
 * Source probe. Verifies that every free data source this project intends to rely on
 * is reachable, unauthenticated, and returns the fields the ingestion needs.
 *
 * Runs in GitHub Actions because the dev sandbox has no open internet access.
 * Prints a PASS/FAIL line per probe and exits non-zero if a required probe fails.
 *
 * node scripts/probe-sources.mjs
 */

import { createPublicClient, http, parseAbi } from "viem";
import { AaveV3Ethereum, AaveV3Base } from "@bgd-labs/aave-address-book";

const results = [];
const t0 = Date.now();

function pass(name, detail) {
  results.push({ name, ok: true, detail });
  console.log(`PASS  ${name}\n      ${detail}`);
}
function fail(name, detail, required = true) {
  results.push({ name, ok: false, required, detail });
  console.log(`${required ? "FAIL" : "WARN"}  ${name}\n      ${detail}`);
}

async function getJson(url, init) {
  const started = Date.now();
  const res = await fetch(url, {
    ...init,
    headers: { accept: "application/json", "user-agent": "tokos-data-probe", ...(init?.headers ?? {}) },
    signal: AbortSignal.timeout(30_000),
  });
  const ms = Date.now() - started;
  if (!res.ok) throw new Error(`HTTP ${res.status} ${res.statusText} after ${ms}ms`);
  const body = await res.json();
  return { body, ms, status: res.status };
}

/* ------------------------------------------------------------------ Morpho */

async function probeMorphoMarkets() {
  const name = "morpho.rest.markets";
  try {
    const { body, ms } = await getJson("https://api.morpho.org/v0/blue/markets?limit=100");
    const items = body?.items ?? body?.data ?? (Array.isArray(body) ? body : null);
    if (!Array.isArray(items) || items.length === 0) {
      return fail(name, `unexpected shape, top-level keys: ${Object.keys(body ?? {}).join(",")}`);
    }
    const s = items[0];
    pass(name, `${items.length} markets in page, ${ms}ms, no auth. sample keys: ${Object.keys(s).slice(0, 14).join(",")}`);
    console.log(`      sample market: ${JSON.stringify(s).slice(0, 600)}`);
  } catch (e) {
    fail(name, String(e));
  }
}

async function probeMorphoMarketCount() {
  const name = "morpho.rest.markets.pagination";
  try {
    const { body, ms } = await getJson("https://api.morpho.org/v0/blue/markets?limit=1");
    const keys = Object.keys(body ?? {});
    const total = body?.total ?? body?.count ?? body?.pagination?.total ?? null;
    pass(
      name,
      `${ms}ms. envelope keys: ${keys.join(",")}. total reported: ${total ?? "not exposed"}. ` +
        `pagination hints: ${JSON.stringify(body?.next ?? body?.cursor ?? body?.pagination ?? null)}`,
    );
  } catch (e) {
    fail(name, String(e));
  }
}

async function probeMorphoMarketState() {
  const name = "morpho.rest.market.state";
  try {
    const { body: list } = await getJson("https://api.morpho.org/v0/blue/markets?limit=20");
    const items = list?.items ?? list?.data ?? (Array.isArray(list) ? list : []);
    // Pick a market that is likely to have real state rather than the first registry entry.
    const candidates = items.filter((m) => m.chain_id === 1 && m.irm_address !== "0x0000000000000000000000000000000000000000");
    const m = candidates[0] ?? items[0];
    const selector = `${m.chain_id}:${m.market_id}`;
    const { body, ms } = await getJson(`https://api.morpho.org/v0/blue/markets/${selector}/state`);
    pass(name, `selector ${selector}, ${ms}ms. state keys: ${Object.keys(body ?? {}).join(",")}`);
    console.log(`      state: ${JSON.stringify(body).slice(0, 800)}`);
  } catch (e) {
    fail(name, String(e));
  }
}

async function probeMorphoVaultsRest() {
  for (const path of ["/v0/vaults-v1", "/v0/vaults-v2"]) {
    const name = `morpho.rest${path}`;
    try {
      const { body, ms } = await getJson(`https://api.morpho.org${path}?limit=5`);
      const items = body?.items ?? body?.data ?? (Array.isArray(body) ? body : []);
      if (!items.length) {
        fail(name, `no items. envelope keys: ${Object.keys(body ?? {}).join(",")}`, false);
        continue;
      }
      pass(name, `${items.length} vaults, ${ms}ms. keys: ${Object.keys(items[0]).slice(0, 18).join(",")}`);
      console.log(`      sample: ${JSON.stringify(items[0]).slice(0, 900)}`);
    } catch (e) {
      fail(name, String(e), false);
    }
  }
}

async function probeMorphoGraphqlIntrospect() {
  const name = "morpho.graphql.introspect";
  const query = `{ __schema { queryType { fields { name } } } }`;
  try {
    const { body, ms } = await getJson("https://api.morpho.org/graphql", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ query }),
    });
    if (body.errors) return fail(name, `errors: ${JSON.stringify(body.errors).slice(0, 300)}`, false);
    const fields = (body?.data?.__schema?.queryType?.fields ?? []).map((f) => f.name);
    pass(name, `${fields.length} root fields, ${ms}ms: ${fields.slice(0, 40).join(",")}`);
  } catch (e) {
    fail(name, String(e), false);
  }
}

/* ------------------------------------------------------------------- Pendle */

async function probePendle() {
  const name = "pendle.markets";
  try {
    const { body, ms } = await getJson("https://api-v2.pendle.finance/core/v1/1/markets?limit=5");
    const items = body?.results ?? body?.markets ?? [];
    if (!Array.isArray(items) || !items.length) {
      return fail(name, `unexpected shape, keys: ${Object.keys(body ?? {}).join(",")}`, false);
    }
    pass(name, `${items.length} markets, ${ms}ms, no auth. keys: ${Object.keys(items[0]).slice(0, 12).join(",")}`);
  } catch (e) {
    fail(name, String(e), false);
  }
}

/* --------------------------------------------------------------- DefiLlama */

async function probeLlamaProtocols() {
  const name = "defillama.protocols";
  try {
    const { body, ms } = await getJson("https://api.llama.fi/protocols");
    if (!Array.isArray(body)) return fail(name, "not an array");
    const lending = body.filter((p) => p.category === "Lending");
    const top = lending.sort((a, b) => (b.tvl ?? 0) - (a.tvl ?? 0)).slice(0, 12);
    pass(name, `${body.length} protocols, ${lending.length} categorised Lending, ${ms}ms, no auth`);
    console.log(`      top lending by TVL: ${top.map((p) => `${p.name}($${((p.tvl ?? 0) / 1e9).toFixed(2)}B)`).join(", ")}`);
  } catch (e) {
    fail(name, String(e));
  }
}

async function probeLlamaYieldsDeprecated() {
  const name = "defillama.yields.pools (DEPRECATED upstream)";
  try {
    const { body, ms } = await getJson("https://yields.llama.fi/pools");
    const data = body?.data ?? [];
    const lending = data.filter((p) => p.category === "Lending" || p.exposure === "single");
    fail(
      name,
      `STILL ALIVE: ${data.length} pools (${lending.length} lending-ish), ${ms}ms. Usable today, but the free host is documented as shutting down. Treat as enrichment only, never as primary.`,
      false,
    );
  } catch (e) {
    fail(name, `already gone or failing: ${String(e)}. Confirms it must not be a primary source.`, false);
  }
}

async function probeLlamaPrices() {
  const name = "defillama.coins.prices";
  try {
    const { body, ms } = await getJson(
      "https://coins.llama.fi/prices/current/ethereum:0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48,coingecko:ethereum",
    );
    const n = Object.keys(body?.coins ?? {}).length;
    if (!n) return fail(name, "no coins returned");
    pass(name, `${n} prices, ${ms}ms, no auth. Price backbone is free and not deprecated.`);
  } catch (e) {
    fail(name, String(e));
  }
}

/* -------------------------------------------------------------- Free RPC */

const RPCS = {
  1: [
    "https://ethereum-rpc.publicnode.com",
    "https://eth.llamarpc.com",
    "https://rpc.ankr.com/eth",
    "https://eth.drpc.org",
    "https://cloudflare-eth.com",
  ],
  8453: [
    "https://base-rpc.publicnode.com",
    "https://mainnet.base.org",
    "https://base.llamarpc.com",
    "https://base.drpc.org",
  ],
};

async function probeRpcs() {
  for (const [chainId, urls] of Object.entries(RPCS)) {
    for (const url of urls) {
      const name = `rpc.chain-${chainId}.${new URL(url).hostname}`;
      try {
        const started = Date.now();
        const res = await fetch(url, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_blockNumber", params: [] }),
          signal: AbortSignal.timeout(15_000),
        });
        const ms = Date.now() - started;
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const j = await res.json();
        if (j.error) throw new Error(JSON.stringify(j.error));
        pass(name, `block ${parseInt(j.result, 16)}, ${ms}ms, no key`);
      } catch (e) {
        fail(name, String(e), false);
      }
    }
  }
}

/* --------------------------------------------------- Aave via contract reads */

const PROTOCOL_DATA_PROVIDER_ABI = parseAbi([
  "function getAllReservesTokens() view returns ((string symbol, address tokenAddress)[])",
  "function getReserveConfigurationData(address asset) view returns (uint256 decimals, uint256 ltv, uint256 liquidationThreshold, uint256 liquidationBonus, uint256 reserveFactor, bool usageAsCollateralEnabled, bool borrowingEnabled, bool stableBorrowRateEnabled, bool isActive, bool isFrozen)",
  "function getReserveData(address asset) view returns (uint256 unbacked, uint256 accruedToTreasuryScaled, uint256 totalAToken, uint256 totalStableDebt, uint256 totalVariableDebt, uint256 liquidityRate, uint256 variableBorrowRate, uint256 stableBorrowRate, uint256 averageStableBorrowRate, uint256 liquidityIndex, uint256 variableBorrowIndex, uint40 lastUpdateTimestamp)",
]);

const RAY = 10n ** 27n;
const rayToPct = (v) => Number((v * 1000000n) / RAY) / 10000;

async function probeAaveMarket(label, market, rpcUrl) {
  const name = `aave.onchain.${label}`;
  try {
    const client = createPublicClient({ transport: http(rpcUrl, { timeout: 30_000, batch: true }) });
    const dp = market.AAVE_PROTOCOL_DATA_PROVIDER;
    const started = Date.now();

    const tokens = await client.readContract({
      address: dp,
      abi: PROTOCOL_DATA_PROVIDER_ABI,
      functionName: "getAllReservesTokens",
    });
    if (!tokens.length) return fail(name, "no reserves returned");

    // Batch every reserve's config + data. viem batches these into multicall automatically
    // when the client has multicall enabled; here we just fire them concurrently.
    const sample = tokens.slice(0, 5);
    const rows = await Promise.all(
      sample.map(async (t) => {
        const [cfg, data] = await Promise.all([
          client.readContract({
            address: dp,
            abi: PROTOCOL_DATA_PROVIDER_ABI,
            functionName: "getReserveConfigurationData",
            args: [t.tokenAddress],
          }),
          client.readContract({
            address: dp,
            abi: PROTOCOL_DATA_PROVIDER_ABI,
            functionName: "getReserveData",
            args: [t.tokenAddress],
          }),
        ]);
        return {
          symbol: t.symbol,
          lltv: Number(cfg[2]) / 10000,
          liqBonus: Number(cfg[3]) / 10000 - 1,
          reserveFactor: Number(cfg[4]) / 10000,
          supplyApr: rayToPct(data[5]),
          borrowApr: rayToPct(data[6]),
          totalSupplyRaw: data[2].toString(),
          totalVarDebtRaw: data[4].toString(),
        };
      }),
    );
    const ms = Date.now() - started;
    pass(name, `${tokens.length} reserves, sampled ${rows.length}, ${ms}ms, free RPC, no key`);
    for (const r of rows) {
      console.log(
        `      ${r.symbol.padEnd(10)} lltv=${r.lltv.toFixed(4)} bonus=${r.liqBonus.toFixed(4)} supplyAPR=${r.supplyApr.toFixed(2)}% borrowAPR=${r.borrowApr.toFixed(2)}%`,
      );
    }
  } catch (e) {
    fail(name, String(e).slice(0, 400));
  }
}

/* ------------------------------------------------------------------- main */

async function main() {
  console.log("=== Source probe: can this project run on free infrastructure? ===\n");

  console.log("--- Morpho (primary venue) ---");
  await probeMorphoMarkets();
  await probeMorphoMarketCount();
  await probeMorphoMarketState();
  await probeMorphoVaultsRest();
  await probeMorphoGraphqlIntrospect();

  console.log("\n--- Pendle ---");
  await probePendle();

  console.log("\n--- DefiLlama ---");
  await probeLlamaProtocols();
  await probeLlamaPrices();
  await probeLlamaYieldsDeprecated();

  console.log("\n--- Free RPC reachability ---");
  await probeRpcs();

  console.log("\n--- Aave via contract reads (no subgraph, no API key) ---");
  const ethRpc = RPCS[1].find(Boolean);
  const baseRpc = RPCS[8453].find(Boolean);
  await probeAaveMarket("v3-ethereum", AaveV3Ethereum, ethRpc);
  await probeAaveMarket("v3-base", AaveV3Base, baseRpc);

  const required = results.filter((r) => r.required !== false);
  const failed = required.filter((r) => !r.ok);
  console.log(
    `\n=== ${results.filter((r) => r.ok).length}/${results.length} probes passed, ${failed.length} required failures, ${((Date.now() - t0) / 1000).toFixed(1)}s ===`,
  );
  if (failed.length) {
    console.log(`Required failures: ${failed.map((f) => f.name).join(", ")}`);
    process.exitCode = 1;
  }
}

main().catch((e) => {
  console.error("probe crashed:", e);
  process.exitCode = 1;
});
