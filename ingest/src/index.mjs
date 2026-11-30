// Snapshot is fully regenerated each run; on a push race the workflow keeps the fresh data.
/**
 * Ingestion entry point.
 *
 * Runs on a GitHub Actions schedule, writes JSON into ../data, and exits. There is
 * no server, no database and no paid service anywhere in this path.
 *
 * Failure policy: a source that fails degrades the run, it does not fail it. A
 * partial snapshot with an honest source-health block beats no snapshot. The run
 * only exits non-zero if it produced nothing at all, so a broken upstream shows up
 * as a stale-but-labelled site rather than an empty one.
 */

import { ingestAave } from "./aave.mjs";
import { ingestMorpho } from "./morpho.mjs";
import { fetchPrices, toUsd } from "./prices.mjs";
import { rateMarkets } from "./ratings.mjs";
import { buildVaults, probeMorphoSchema } from "./vaults.mjs";
import { ingestCompound, ingestEuler, ingestFluid } from "./others.mjs";
import { appendDailyHistory, storeSize, writeLatest } from "./write.mjs";

const started = Date.now();

async function main() {
  console.log(`=== ingest start ${new Date().toISOString()} ===\n`);

  const sources = {};
  let markets = [];

  // --- Aave v3 and forks ------------------------------------------------------
  try {
    const { rows, failures } = await ingestAave();
    markets.push(...rows);
    sources["aave-v3"] = { ok: rows.length > 0, markets: rows.length, failures: failures.length, detail: failures };
  } catch (e) {
    console.error(`aave: hard failure: ${e}`);
    sources["aave-v3"] = { ok: false, markets: 0, error: String(e).slice(0, 300) };
  }

  // --- Morpho Blue ------------------------------------------------------------
  try {
    const { rows, failures } = await ingestMorpho();
    markets.push(...rows);
    sources["morpho-blue"] = { ok: rows.length > 0, markets: rows.length, failures: failures.length, detail: failures };
  } catch (e) {
    console.error(`morpho: hard failure: ${e}`);
    sources["morpho-blue"] = { ok: false, markets: 0, error: String(e).slice(0, 300) };
  }

  // --- Compound v3, Euler v2, Fluid -----------------------------------------
  for (const [key, fn] of [["compound-v3", ingestCompound], ["euler-v2", ingestEuler], ["fluid", ingestFluid]]) {
    try {
      const { rows, failures } = await fn();
      markets.push(...rows);
      sources[key] = { ok: rows.length > 0, markets: rows.length, failures: failures.length, detail: failures };
    } catch (e) {
      console.error(`${key}: hard failure: ${e}`);
      sources[key] = { ok: false, markets: 0, error: String(e).slice(0, 300) };
    }
  }
  try { sources.morphoSchema = await probeMorphoSchema(); } catch (e) { sources.morphoSchema = { ok: false, error: String(e.message).slice(0, 200) }; }

  if (!markets.length) {
    console.error("\nNo markets ingested from any source. Refusing to overwrite the store with nothing.");
    process.exitCode = 1;
    return;
  }

  // --- Pricing ----------------------------------------------------------------
  console.log("\nprices:");
  const tokens = [];
  for (const m of markets) {
    if (m.loan?.address) tokens.push({ chainId: m.chainId, address: m.loan.address });
    if (m.collateral?.address) tokens.push({ chainId: m.chainId, address: m.collateral.address });
  }
  let priceMap = new Map();
  try {
    priceMap = await fetchPrices(tokens);
    sources.prices = { ok: priceMap.size > 0, resolved: priceMap.size, requested: new Set(tokens.map((t) => `${t.chainId}:${t.address.toLowerCase()}`)).size };
  } catch (e) {
    console.error(`prices: hard failure: ${e}`);
    sources.prices = { ok: false, error: String(e).slice(0, 300) };
  }

  // Decimals are read on chain, but the price API reports them independently.
  // Two sources disagreeing means one is wrong, and a wrong exponent turns a
  // $57k market into a $57 quadrillion one. Cross-check, log, and trust the
  // source that is not the odd one out.
  const decimalMismatches = [];
  for (const m of markets) {
    const lp = m.loan?.address ? priceMap.get(`${m.chainId}:${m.loan.address.toLowerCase()}`) : null;
    if (lp?.decimals != null && m.loan.decimals != null && lp.decimals !== m.loan.decimals) {
      decimalMismatches.push({
        token: m.loan.symbol,
        address: m.loan.address,
        chainId: m.chainId,
        onchain: m.loan.decimals,
        priceApi: lp.decimals,
      });
      m.loan.decimalsOnchain = m.loan.decimals;
      m.loan.decimals = lp.decimals;
      m.loan.decimalsSource = "price-api";
    }
    m.loan.priceUsd = lp?.priceUsd ?? null;
    m.supplyUsd = toUsd(m.supplyRaw, m.loan.decimals, lp?.priceUsd ?? null);
    m.borrowUsd = toUsd(m.borrowRaw, m.loan.decimals, lp?.priceUsd ?? null);
    m.availableUsd = m.supplyUsd != null && m.borrowUsd != null ? m.supplyUsd - m.borrowUsd : null;
    if (m.collateral?.address) {
      const cp = priceMap.get(`${m.chainId}:${m.collateral.address.toLowerCase()}`);
      m.collateral.priceUsd = cp?.priceUsd ?? null;
    }
  }

  if (decimalMismatches.length) {
    const distinct = new Map(decimalMismatches.map((d) => [`${d.chainId}:${d.address.toLowerCase()}`, d]));
    console.warn(`  decimals: ${decimalMismatches.length} markets across ${distinct.size} tokens disagreed, using the price API value:`);
    for (const d of [...distinct.values()].slice(0, 15)) {
      console.warn(`    ${d.token.padEnd(12)} chain ${String(d.chainId).padEnd(7)} onchain=${d.onchain} priceApi=${d.priceApi}  ${d.address}`);
    }
    sources.decimals = { mismatchedMarkets: decimalMismatches.length, mismatchedTokens: distinct.size };
  }

  markets.sort((a, b) => (b.supplyUsd ?? -1) - (a.supplyUsd ?? -1));

  // Sanity guard. No honest lending market holds more than this, so a figure above
  // it means a bad price or a fake token rather than a real position. Such markets
  // keep their on-chain fields and lose only the USD figure, and the count is
  // reported so the filter is visible rather than silent.
  const IMPLAUSIBLE_USD = 100e9;
  const outliers = markets.filter((m) => (m.supplyUsd ?? 0) > IMPLAUSIBLE_USD);
  for (const m of outliers) {
    console.warn(
      `  implausible: ${m.protocol} ${m.loan.symbol} on ${m.chain} reported $${(m.supplyUsd / 1e9).toFixed(0)}B ` +
        `(raw ${m.supplyRaw}, decimals ${m.loan.decimals}, price ${m.loan.priceUsd}). Dropping the USD figure.`,
    );
    m.supplyUsd = null;
    m.borrowUsd = null;
    m.availableUsd = null;
    m.implausibleValuation = true;
  }
  if (outliers.length) sources.sanity = { droppedValuations: outliers.length, thresholdUsd: IMPLAUSIBLE_USD };

  // Zombie markets. A Morpho market pinned at full utilization keeps accruing
  // interest that nobody can pay, and the AdaptiveCurve IRM ratchets upward without
  // bound while it stays there. totalSupplyAssets then compounds into a number that
  // is correct on chain and fictional economically: a handful of abandoned markets
  // reported $24B of cbBTC at 291,686% APY, more than the venue's entire real size.
  //
  // These are flagged, not deleted. The row keeps its real on-chain fields so the
  // state is inspectable, but it is excluded from every aggregate and from history.
  const DEGENERATE_BORROW_APY = 5.0; // 500%
  let degenerate = 0;
  for (const m of markets) {
    const runaway = (m.borrowApy ?? 0) > DEGENERATE_BORROW_APY;
    if (!runaway) continue;
    m.degenerate = true;
    m.degenerateReason = `borrow APY ${(m.borrowApy * 100).toFixed(0)}% at ${(m.utilization * 100).toFixed(1)}% utilization: interest has compounded past anything repayable`;
    degenerate += 1;
  }
  if (degenerate) {
    console.warn(`  zombie markets: ${degenerate} flagged and excluded from aggregates (borrow APY above ${DEGENERATE_BORROW_APY * 100}%)`);
    sources.zombies = { flagged: degenerate, borrowApyThreshold: DEGENERATE_BORROW_APY };
  }

  // Coverage filter. Morpho Blue is permissionless, so its registry carries a long
  // tail of spam markets created with worthless tokens. Morpho's own `listed` flag
  // is too narrow to use alone: it cut the universe from 7,724 markets to 615 and
  // dropped real markets with it.
  //
  // So the floor is economic rather than editorial. A market is carried if it holds
  // a real amount of real money, or if the venue listed it. Everything excluded is
  // counted, so the coverage claim stays checkable.
  const MIN_MARKET_USD = 25_000;
  const before = markets.length;
  const dropped = { dust: 0, unpriced: 0 };
  markets = markets.filter((m) => {
    if (m.listed === true) return true;
    if (m.supplyUsd == null) {
      // A pooled reserve from a permissioned venue is still a real market even if
      // the price lookup missed. An unpriced permissionless market is not.
      if (m.kind === "pooled") return true;
      dropped.unpriced += 1;
      return false;
    }
    if (m.supplyUsd < MIN_MARKET_USD) {
      dropped.dust += 1;
      return false;
    }
    return true;
  });
  console.log(
    `  coverage: kept ${markets.length} of ${before} markets ` +
      `(dropped ${dropped.dust} below $${(MIN_MARKET_USD / 1000).toFixed(0)}k, ${dropped.unpriced} unpriced permissionless)`,
  );
  sources.coverage = { kept: markets.length, considered: before, minMarketUsd: MIN_MARKET_USD, dropped };

  // --- Write ------------------------------------------------------------------
  try {
    sources.ratings = { ok: true, ...(await rateMarkets(markets)) };
  } catch (e) {
    console.log(`  ratings failed, previous ratings kept: ${e.message}`);
    sources.ratings = { ok: false, error: String(e.message) };
  }
  try {
    sources.vaults = { ok: true, ...(await buildVaults()) };
  } catch (e) {
    console.log(`  vaults failed, previous vaults kept: ${e.message}`);
    sources.vaults = { ok: false, error: String(e.message) };
  }
  console.log("\nwrite:");
  const runtimeMs = Date.now() - started;
  const { protocols, chains } = await writeLatest(markets, {
    runtimeMs,
    sources,
    marketCount: markets.length,
    pricedCount: markets.filter((m) => m.supplyUsd != null).length,
  });
  const history = await appendDailyHistory(markets);
  const size = await storeSize();

  const totalSupply = markets.filter((m) => !m.degenerate).reduce((a, m) => a + (m.supplyUsd ?? 0), 0);
  console.log(`\n=== ingest done in ${(runtimeMs / 1000).toFixed(1)}s ===`);
  console.log(`markets:   ${markets.length} (${markets.filter((m) => m.supplyUsd != null).length} priced)`);
  console.log(`protocols: ${protocols.length}  chains: ${chains.length}`);
  console.log(`supply:    $${(totalSupply / 1e9).toFixed(2)}B`);
  console.log(`history:   +${history.appended} rows in ${history.file}`);
  console.log(`store:     latest ${(size.latest.bytes / 1024).toFixed(0)}KB in ${size.latest.files} files, history ${(size.history.bytes / 1024).toFixed(0)}KB in ${size.history.files} files`);
  console.log(`\ntop 10 by supply (zombie markets excluded):`);
  for (const m of markets.filter((m) => !m.degenerate).slice(0, 10)) {
    const usd = m.supplyUsd != null ? `$${(m.supplyUsd / 1e6).toFixed(1)}M` : "unpriced";
    console.log(`  ${m.loan.symbol.padEnd(10)} ${m.marketName.padEnd(26)} ${usd.padStart(10)}  util ${(m.utilization * 100).toFixed(1).padStart(5)}%  supplyAPY ${(m.supplyApy * 100).toFixed(2)}%`);
  }
}

main().catch((e) => {
  console.error("ingest crashed:", e);
  process.exitCode = 1;
});
