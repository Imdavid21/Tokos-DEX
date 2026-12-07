# CLAUDE.md

Context for Claude Code. Read this first, then `README.md`, `data/README.md` and `AGENTS.md`.

## What this is

Indenture grades quantum readiness for finance and crypto: banks, payment networks, market infrastructure, central banks, crypto firms, assets and blockchains. It pivoted from onchain lending ratings in December 2026. The lending code is gone and lives only in git history at commit 246d50b16. Do not bring lending scoring back.

Live site: https://tokos-lending.vercel.app (Vercel project `tokos-lending`, id prj_UWo0V3EDu7oCi8lHGZXHOjiMujOL, team team_Q4SrNl6fDwgNhEGc1rOCyNuo). Repo: Imdavid21/Tokos-DEX. Main auto deploys to production.

## How a grade works

Quantum expected loss, QEL = integral of E(t) f(t) dt.
- f is a lognormal arrival density fitted to the Global Risk Institute 2025 survey (median 12.36 years, sigma 0.7257). Early scenario median is 2030, late is 2042.
- E(t) stays at e0 until a post-quantum path is live, then decays toward a dormant floor with half-life h. Path live time is availYears = max(0, 3 minus stage) times yearsPerStage.
- Bands: Q-A under 1%, Q-B 1 to 5%, Q-C 5 to 15%, Q-D 15 to 35%, Q-E 35% or more.
- Parameters (qel-v0.3), each tagged structural, measured, proxy or assumption: e0 = 1, e0Institution = 1 (assumption), yearsPerStage = 0.893 (measured from three Ethereum upgrades), halfLifeYears = 2.06 (SegWit proxy), dormant = 0 (assumption). Ranges live in `data/quantum/evidence.json`.
- Chains with no evidence are held at stage 0 with status default. Institutions with no reviewed evidence get no grade ("unrated"), because silence is not a finding. Institution grades are indicative.
- An asset takes the worst QEL among its tracked chains. Issuer keys are shown, not scored.
- Every graded entity is Q-C today. The site says so. Do not hide it.

## Layout

- `data/quantum/registry.json`: 424 chains synced from DefiLlama, 5 curated assets, 655 institutions with stage evidence and sources.
- `data/quantum/evidence.json`: scenarios, parameters, stage scales, status key.
- `packages/qel`: the engine (`src/index.ts`), 6 vitest tests.
- `scripts/build-quantum.mjs`: writes `data/latest/quantum.json` (1484 entities). `scripts/sync-universe.mjs` refreshes `data/quantum/universe.json` from DefiLlama and CoinGecko. `scripts/sync-tracker.mjs` copies the postAIstatus.com roadmap (CC BY 4.0, credit it) into `data/quantum/tracker.json`. The tracker feeds `#/roadmap` and an entity panel, never a grade. No JSON or CSV downloads are offered.
- `site/`: static site, no framework. `index.html`, `styles.css`, `app.js` with hash routes `#/`, `#/s/<sector>`, `#/all`, `#/e/<id>`, `#/changes`, `#/roadmap`, `#/method`.
- `vercel.json`: build copies `data/` into `site/data`, output directory `site`, install skipped, CORS on `/data/*`.
- `scripts/site_qa.py`: about 100 browser checks including an independent QEL integration and the slop audit. `scripts/copy-lint.mjs` enforces `docs/copy-guide.md`.
- `.github/workflows`: `quantum.yml` rebuilds data on registry changes and commits it, `ci.yml` runs engine tests, `site-qa.yml`, `copy-lint.yml`.

## Commands

```
npx tsc -p packages/qel/tsconfig.build.json     # build engine into packages/qel/dist
node scripts/build-quantum.mjs                  # rebuild data
cd packages/qel && npx vitest run               # engine tests
node scripts/copy-lint.mjs                      # copy rules, must be 0 errors
python3 scripts/site_qa.py                      # needs playwright and chromium
```

Run lint and QA before every push. If you change the DOM, update the selectors in `site_qa.py` (`#rows tr`, `#lb tr`, `#kfbody`, `#mpbody`, `[data-f]` facets, `#ro`, `#q`, `#count`, `#etabs`, `#pal`, `th[data-k=name]`).

## Design system

A data terminal in the manner of ethbeat.org and rwa.xyz, checked against the AI design slop list by `scripts/slop_audit.py` (16 tells, run inside `site_qa.py`, must stay at 0 or 1 per page in both themes).
- Warm paper `#f2f1ec` and warm ink `#0e0f0c`, light default, toggle stored in localStorage `theme`. One accent, orange `#c2410c`. Pill grades use soft fills with dark text for contrast.
- IBM Plex Sans and IBM Plex Mono for numbers. No serif accent word, no Inter, no purple.
- Left sidebar grouped by taxonomy with counts, Ctrl K search palette, ruled key figure lists, tabbed entity pages, facet filters with counts, a band rail instead of a gauge, a Changes log computed by the build.
- Flat surfaces and hairline borders only. No gradients, glass blur, glows, colored card borders, stat banner rows, numbered step sequences or icon feature cards.
- Never use eyebrow headers (small tracked uppercase labels). No dashes in copy, no exclamation marks, sentence case.

## User preferences

- Replies start with a short TLDR and stay easy to scan. No dashes.
- Always deploy to production on Vercel after pushing. Work on main only.
- Never fabricate data or sources. Every stage needs a public document with a link.
- The user deletes branches in the GitHub UI.
- The user does business development for onchain lending teams such as 1delta. None are graded here, and the method page says so. Keep that disclosure.

## Gotchas

- `npm install` is broken in the authoring sandbox. The engine builds with `npx tsc` and has no `@types/node`. CI installs `typescript@5.9` and `vitest@4` with `--no-save`.
- The proxy blocks tag pushes. Use commit 246d50b16 as the pre-pivot snapshot.
- The `quantum.yml` bot commits `data/latest` after pushes. Pull with rebase before pushing, and discard a rebuild that only changes `generatedAt`.
- The sandbox shell cannot reach the live site. Check deploys with the Vercel tools, and fetch the data file through the Vercel web fetch tool.
- The site fetches `data/latest/quantum.json` relative to its root, so the Vercel build must copy `data/` into `site/data`.
- Fonts load from Google Fonts. Screenshots taken offline show fallback fonts.

## Open work

1. Primary sources for entities that rest on press reports: Citi, Santander, Coinbase, Circle, Bitcoin, Arbitrum.
2. Review the 16 unrated institutions (Goldman Sachs, Bank of America, Wells Fargo, Morgan Stanley, Barclays, Deutsche Bank, BNP Paribas, UBS, Standard Chartered, BBVA, Visa, CME, Nasdaq, LSEG, Tether, Binance). Grade only with evidence.
3. More chains: XRP Ledger, Algorand, Aptos, Tron.
4. Measure the dormant floor instead of assuming it. Add TLS posture scanning for institutions if network access allows.
5. Grades cluster in Q-C. Consider finer resolution or scenario based grades, and say so in the method page.
6. Mobile polish: entity chart axis text is small on phones.
7. The Docs plan artifact (05eda440-9463-4a39-8083-2f15d3936e57) still describes the pre-build plan. Update it to match what was built.
