# Data

These files are the product. They are written by a scheduled GitHub Actions job,
committed to this repository, and served as static files. There is no server and
no database: the repository is the store, and the raw JSON is a free public API.

Anyone may use it. No key, no rate limit, no signup. Attribution is appreciated.

## Files

| Path | What it is | Cadence |
|---|---|---|
| `meta.json` | Last run: timestamp, counts, per-source health, every filter applied | Every run |
| `latest/markets.json` | Every tracked market, full detail | Every run |
| `latest/protocols.json` | Per-protocol rollup | Every run |
| `latest/chains.json` | Per-chain rollup | Every run |
| `latest/quantum.json` | Quantum Expected Loss per chain, provisional v0.1; inputs in `quantum/evidence.json` | Every run |
| `history/YYYY-MM.ndjson` | One compact row per market per day | Once a day |

## A market record

```json
{
  "id": "aave-v3:1:0xa0b8...eb48:AaveV3Ethereum",
  "protocol": "aave-v3",
  "marketName": "Aave V3 Ethereum",
  "chainId": 1,
  "kind": "pooled",
  "loan": { "symbol": "USDC", "address": "0xA0b8...", "decimals": 6, "priceUsd": 0.9998 },
  "collateral": null,
  "ltv": 0, "lltv": 0.78, "liquidationBonus": 0.045, "reserveFactor": 0.1,
  "supplyRaw": "4174904458361584", "borrowRaw": "3312996002319263",
  "supplyUsd": 4174355776, "borrowUsd": 3312560595, "availableUsd": 861795180,
  "utilization": 0.79355, "supplyApy": 0.0309, "borrowApy": 0.0435,
  "caps": { "borrowCap": 3700000000, "supplyCap": 5000000000 },
  "flags": { "active": true, "frozen": false, "borrowingEnabled": true, "collateralEnabled": true },
  "blockNumber": 26528322
}
```

`kind` is `pooled` for shared-liquidity venues such as Aave, where a reserve has no
single paired collateral and `collateral` is therefore `null`. It is `isolated` for
loan-pair venues such as Morpho Blue, where `collateral` is populated.

## Where the numbers come from

Every rate, balance and parameter is read from the protocol's own contracts through
free public RPC endpoints. No aggregator sits in the middle. Token prices are the
one exception and come from `coins.llama.fi`, which is free and keyless.

Addresses come from the protocols' own maintained packages, `@bgd-labs/aave-address-book`
and `@morpho-org/blue-sdk`, so a new deployment arrives with a dependency bump.

## What is deliberately excluded, and why

Nothing here is estimated. A figure that cannot be sourced is `null`, never a guess.
Four filters apply, and each one reports its count in `meta.json`:

- **Dust.** Permissionless markets holding under $25,000 are dropped. Morpho Blue
  lets anyone open a market, and its raw registry carries 7,724 entries against
  roughly 1,400 that hold real money.
- **Zombie markets.** A market pinned at full utilization accrues interest nobody
  can repay, and Morpho's AdaptiveCurve IRM ratchets upward without bound while it
  stays there, so `totalSupplyAssets` compounds into a figure that is correct on
  chain and fictional economically. Markets with a borrow APY above 500% are
  flagged with `degenerate: true`, kept in `markets.json` so the state is
  inspectable, and excluded from every total and from history.
- **Implausible valuations.** Any USD figure above $100B is dropped to `null` and
  the market is flagged, because nothing honest is that large.
- **Decimal disagreements.** Token decimals are read on chain and independently
  from the price API. When they disagree the market records both and uses the
  price API value, because a wrong exponent turns a $57,000 market into a
  $57 quadrillion one.

## Reading the totals correctly

`supplyUsd` is loan-side supply. On isolated venues such as Morpho Blue, collateral
is held separately and is **not** counted here, so these totals are lower than a TVL
figure that includes collateral. Comparing this against DefiLlama's TVL for the same
protocol will not reconcile, and should not.

Aave's reported TVL elsewhere is typically supply minus borrow. Gross supply of
$25.92B against borrows of $10.44B gives $15.48B, which is what other trackers show.

## History retention

History is appended once a UTC day, not once a run, as compact NDJSON in a file per
month. Finished months are never rewritten. Only markets above $250,000 get a daily
row, because a forever-series on every dust market is what makes a git repository
unusable. Short keys keep rows near 150 bytes.
