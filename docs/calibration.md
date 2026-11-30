# Calibration log

Every data run publishes calibration numbers in `data/latest/ratings.json` (`calibration`) and appends them to `data/latest/calibration.json`.

## indenture-psl-v1 (retired 2026-12-01)
- Rank correlation of PSL with each market's worst 7 day collateral move over the last year: **-0.21** (110 markets). Grades ranked markets roughly backwards.
- Mean PSL about 29%, with 86 of 143 graded markets at CCC or below.
- Realized bad debt from Morpho's market records: none of the 143 graded markets has lost more than $1,000 of lender money.
- Causes found: unlisted tokens such as tokenized funds and bridged wrappers were treated as long-tail coins with an 78% volatility floor that overruled a year of calm prices; borrowers were assumed to sit near liquidation; and liquidation slippage was charged to lenders on the whole position at once.

## indenture-psl-v2 (2026-12-01)
Changes:
1. Borrower positions read on chain for each market (Morpho API for discovery, `position()` and the market oracle for values), used only when they cover 90% of the market's debt.
2. Wrapped, bridged and vault receipt tokens classified by their core asset; unlisted tokens classified by a year of observed prices.
3. Volatility is the larger of 90 day and 1 year.
4. Liquidation: lenders lose only when seized collateral is worth less than the debt. Slippage limits how much liquidators take per day instead of being charged to lenders.
5. Jump and stress frequencies set per asset class from how often each class has gapped, then scaled once (`CALIBRATION` in `packages/ratings/src/archetypes.ts`) so mean PSL sits between the two anchors below.

Anchors:
- Realized: 0 of 143 graded markets with bad debt above $1,000.
- Replay: last year's worst move applied to today's positions puts 6 (one day move) to 9 (seven day move) of 110 markets above a 1% principal loss.

Offline result on the 2026-11-30 snapshot (600 paths per market): mean PSL 2.6%, rank correlation with the replayed seven day loss **+0.26**. The live numbers after each run are the ones that count.

Known limits: the replay uses daily prices from a public aggregator, which has recorded one day drops of about 16% in some staked ETH pairs that onchain pools did not show. Realized bad debt covers surviving markets only.
