# Depth inventory: original Tokos app, static site, and what is next

## Original Tokos Data app (`apps/web`, Next.js on Railway)
Rating actions, alerts with thresholds, basis (fixed vs floating), risk and yield index, compare, correlations, datasets catalog, dependency map (PT, YT, SY and recursive backing), execution and liquidity capacity, yield against risk frontier, metrics catalog, portfolio rating, rates with APR and APY conventions, rating history, risk entities, evidence ratings, rating scale, scenarios, yield curve, plus fan charts, path fields and what if tools.

## Static site today (`site/`)
Earn screener by asset and risk appetite, benchmark rates, ticker, treemap, risk map, rate against risk, who backs whom heatmap, what changed feed, watchlist, ratings with calibration, scale and actions, market verdict, drivers, inputs, alternatives, your position, dependencies, vaults with look through, exposure by collateral family, collateral correlations, shared price feeds, collateral risk, stress test with named scenarios and per family drops, portfolio with share links, compare, explore directory for protocols, chains and assets, method with raw data and an Atom feed of rating actions.

## Ported from the original in this pass
Compare, portfolio rating, correlations, dependency map (collateral family and shared oracle), scenarios, execution capacity (exit now, your share, exit depth), risk and yield index (benchmark rates), rating history groundwork (grades now written to daily history), alerts groundwork (Atom feed).

## Still to port
Yield curve and basis (needs Pendle ingestion), threshold alerts beyond the feed, grade migration chart once history has a few weeks, datasets and metrics catalog pages, fan chart of PSL paths.

## New beyond the original
Named family scenarios, shared price feed concentration, benchmark investment grade rates, position sizing on every market, copy guide with a linter in CI.
