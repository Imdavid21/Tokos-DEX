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
- `scripts/build-quantum.mjs`: writes `data/latest/quantum.json` (about 1,480 entities). `scripts/sync-universe.mjs` refreshes `data/quantum/universe.json` from DefiLlama and CoinGecko. `scripts/sync-tracker.mjs` copies the postAIstatus.com roadmap (CC BY 4.0, credit it) into `data/quantum/tracker.json`. The tracker feeds `#/roadmap` and an entity panel, never a grade. No JSON or CSV downloads are offered.
- `site/`: static site, no framework. `index.html`, `styles.css`, `app.js` with hash routes `#/` (also `#/s/<sector>`, which filters the home table), `#/e/<id>`, `#/roadmap`, `#/changes`, `#/method`.
- `vercel.json`: build copies `data/` into `site/data`, output directory `site`, install skipped, CORS on `/data/*`.
- `scripts/site_qa.py`: about 110 browser checks including an independent QEL integration, the slop audit and a header fit check at 390px. `scripts/copy-lint.mjs` enforces `docs/copy-guide.md`.
- `.github/workflows`: `quantum.yml` rebuilds data on registry changes and commits it, `ci.yml` runs engine tests, `site-qa.yml`, `copy-lint.yml`.

## Commands

```
npx tsc -p packages/qel/tsconfig.build.json     # build engine into packages/qel/dist
node scripts/build-quantum.mjs                  # rebuild data
cd packages/qel && npx vitest run               # engine tests
node scripts/copy-lint.mjs                      # copy rules, must be 0 errors
python3 scripts/site_qa.py                      # needs playwright and chromium
```

Run lint and QA before every push. If you change the DOM, update the selectors in `site_qa.py` (`#rows tr`, `#more`, `#tiles`, `#gcard`, `.cards .card`, `#sec`, `#fgrade`, `#fev`, `#fstage`, `#fkind`, `#fcountry`, `#ro`, `#q`, `#count`, `#clear`, `#egauge`, `#side .scard`, `#nav`, `#rmtabs`, `.rrow`, `.chg li`, `th[data-k=name]`).

## Design system

A dashboard in the manner of credit score apps, restored on request from commit 98b1ab2 and extended with the Roadmap and Changes pages. The ethbeat.org and rwa.xyz terminal look is in d290cc2 and a8cc748 if it is wanted back.
- Warm paper `#f2f1ec` and warm ink `#0e0f0c`, light default, toggle stored in localStorage `theme`. One accent, orange: `#ea580c` for fills and `--accent-ink` (`#c2410c` in light) for text, so links pass contrast.
- IBM Plex Sans and IBM Plex Mono for numbers, Instrument Serif italic for the one hero accent word. No Inter, no purple.
- Floating glass header with three pages, halftone hero, gauge card with a needle, four tiles, evidence donut, ranked table with filters, entity pages with a gauge, side cards, the exposure chart and a stage tracker, a Roadmap page (postAIstatus.com data, CC BY 4.0) and a Changes page computed by the build.
- This look trips some tells in `scripts/slop_audit.py` on purpose: glass header, soft shadows, stat tiles, serif italic accent, gradients, a colored notice border and the numbered stage tracker. `site_qa.py` lists them as accepted per page, so any new tell and any text contrast failure still fails QA. Home scores 7 of 16 tells, entity pages 3 or 4, other pages 2.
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
2. Review the unrated institutions (about 640, from Goldman Sachs, Bank of America, Wells Fargo, Morgan Stanley, Barclays, Deutsche Bank, BNP Paribas, UBS, Standard Chartered, BBVA, Visa, CME, Nasdaq, LSEG, Tether and Binance down). A December 2026 search found no primary programme page for those named. The Nasdaq paper returned a 503, Visa's February 2026 page is research only, BBVA is a Quantum Safe Financial Forum founding member only. Roadmap tracker rows give leads. Grade only with evidence. BIS is graded from Project Leap.
3. Institution names and countries were added in bulk from general knowledge. Check them against a list source. Add the architecture based tier (documented technical facts only, its own label, half weight) and a news signals feed if wanted.
4. Measure the dormant floor instead of assuming it. Add TLS posture scanning for institutions if network access allows.
5. Grades cluster in Q-C. Consider finer resolution or scenario based grades, and say so in the method page.
6. Mobile polish: entity chart axis text is small on phones.
7. The Docs plan artifact (05eda440-9463-4a39-8083-2f15d3936e57) still describes the pre-build plan. Update it to match what was built.
