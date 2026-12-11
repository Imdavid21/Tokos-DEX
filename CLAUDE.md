# CLAUDE.md

Context for Claude Code. Read this first, then `README.md`, `data/README.md` and `AGENTS.md`.

## What this is

PQAI grades quantum readiness for finance and crypto: banks, payment networks, market infrastructure, central banks, crypto firms, assets and blockchains. It pivoted from onchain lending ratings in December 2026. The lending code is gone and lives only in git history at commit 246d50b16. Do not bring lending scoring back.

Live site: https://pqai.uddalak.xyz (Vercel project `pqai` (renamed from tokos-lending, which still serves), id prj_UWo0V3EDu7oCi8lHGZXHOjiMujOL, team team_Q4SrNl6fDwgNhEGc1rOCyNuo). Repo: Imdavid21/Tokos-DEX. Main auto deploys to production.

## How a grade works

Quantum expected loss, QEL = integral of E(t) f(t) dt.
- f is a lognormal arrival density fitted to the Global Risk Institute 2025 survey (median 12.36 years, sigma 0.7257). Early scenario median is 2030, late is 2042.
- E(t) stays at e0 until a post-quantum path is live, then decays toward a dormant floor with half-life h. Path live time is availYears = max(0, 3 minus stage) times yearsPerStage.
- Bands: A under 1%, B 1 to 5%, C 5 to 15%, D 15 to 35%, E 35% or more. Grades are plain letters with no Q prefix (A to E, notches A1 to E3). Each band splits in thirds as notches (`gradeFine`, e.g. B1 lowest loss, C3 highest; digits, not plus or minus, to keep dashes out). `grade` stays the band for filters.
- Parameters (qel-v0.4), each tagged structural, measured, proxy or assumption: e0 = 1, e0Institution = 1 (assumption), yearsPerStage = 0.893 (measured from three Ethereum upgrades), halfLifeYears = 2.06 (SegWit proxy), dormant = 0 (assumption), rotationFactor = 0.75 (assumption, range 0.5 to 1: half-life multiplier when keys rotate without moving funds per DefiLlama, Partly uses (1+f)/2), defaultStageFactor = 0.5 (assumption: half-life multiplier at stage 4, squared at stage 5). Bitcoin has a measured e0 of 0.341 (DefiLlama share of supply with an exposed public key, 8 December 2026). Ranges live in `data/quantum/evidence.json`.
- Chains with no evidence are held at stage 0 with status default. Institutions with no public document take the same default as chains, stage 0 with status default (C3), set by the user on 9 December 2026 so that every entity has a grade. The page says it is a default and not a finding that no programme exists, and shows the hand review if there is one. Institution grades are indicative. Evidence backed counts exclude defaults.
- An asset takes the worst QEL among its tracked chains. Issuer keys are shown, not scored.
- Most graded entities are C (stage 0 chains are C3). A few sit in B: Near and Algorand (native opt-in live), Bittensor, Bitcoin (measured e0). Rule for DefiLlama secondary stages: Mainnet opt-in counts as stage 3 only when DefiLlama says native post-quantum use is Yes; contract-level verification with no audited account (Stellar, Starknet) is stage 2. BNB Chain is stage 1 (benchmark and draft BEP-736), Avalanche stage 0 secondary (ACP #278 closed unmerged per DefiLlama; GitHub is blocked from the sandbox, verify when possible). The home finding line is computed. Do not hide the clustering.
- Duplicates: a native coin or chain token tracked on one chain is merged into that chain at build time. The chain takes the coin's market cap as `market`, keeps `tvl`, gets `token`, and the old id goes into `aliases` (about 286). Old ids still resolve in the renderer, lib and MCP, and build-pages writes a noindex redirect page and an API copy for each.

## Layout

- `data/quantum/registry.json`: 424 chains synced from DefiLlama, 5 curated assets, 655 institutions with stage evidence and sources.
- `data/quantum/evidence.json`: scenarios, parameters, stage scales, status key, notches.
- `data/quantum/ethpq.json`: hand copied facts from pq.ethereum.org (milestones, layers, devnets, decisions, calls), shown as the Ethereum Foundation plan panel on /e/ethereum. Context only, never a grade input.
- `data/quantum/defillama.json`: the DefiLlama quantum readiness table (30 chains, signs with, key exposure, rotation in place, status, schemes) transcribed by hand from what the user pasted on 8 and 9 December 2026, with each chain page's plan, usable today, key exposure detail, transaction and validator signatures, rotation detail and a one line summary, plus the Bitcoin exposed supply breakdown. defillama.com sits behind a bot challenge, so it is not scraped. Chains with no primary evidence take their DefiLlama status as a secondary stage. Shown as Signature facts on entity pages.
- Thumbnails: `logo` on chains (DefiLlama chain icons) and assets (CoinGecko image from `sync-universe.mjs`, or DefiLlama pegged icons). Institutions: `scripts/sync-logos.mjs` matches each name on Wikidata (financial description, or a generic company whose label equals the name, with a deny list for checked false matches), stores the qid and official website (P856) in `data/quantum/logos.json`, and the page shows that site's icon from Google's favicon service. Where Wikidata finds nothing, `data/quantum/logo-domains.json` holds official sites checked by hand (it wins over Wikidata; `icon` null when Google serves no favicon). Entity pages link the official site. About 20 still show a monogram. The img removes itself on error and the monogram shows. The six hourly sync looks up only new institutions; pass `--all` to redo every match.
- `packages/qel`: the engine (`src/index.ts`), 6 vitest tests.
- `scripts/build-quantum.mjs`: writes `data/latest/quantum.json` (about 1,480 entities). `scripts/sync-universe.mjs` refreshes `data/quantum/universe.json` from DefiLlama and CoinGecko. `scripts/sync-tracker.mjs` copies the postAIstatus.com roadmap (CC BY 4.0, credit it) into `data/quantum/tracker.json`. The tracker feeds `/roadmap` and an entity panel, never a grade.
- `scripts/sync-pqi.mjs` copies a summary of the Post-Quantum Index (pqi.fyi, ten chains, no license found, so we keep scores, stage, short status lines, milestones, proposals, repositories, initiatives, an industry timeline and tracker list with links, and no long prose) into `data/quantum/pqi.json`. It reads the dataset out of the site's JS bundle, so it can break when they rebuild. The build matches it to entities (`pqi` in quantum.json) for a context panel and review leads, never a grade.
- Institution evidence review: `data/quantum/reviews.json` holds hand reviews of unrated institutions (date checked, note, leads with links); the unrated page shows them under What we checked, with the stage ladder (`institutionLadder` in quantum.json) and graded peers. A regulator's guidance to others is a review note, not a grade. `registry.json` `institutionAliases` maps removed duplicates (upbit to upbit-dunamu). 37 institutions rest on public documents as of 9 December 2026 (bank 15, payments 6, market infra 1, central banks 5, crypto firms 10) and the other 617 sit at the default stage 0.
- Market caps of listed institutions: `scripts/sync-inst-values.mjs` reads the companiesmarketcap.com CSV (RFC 4180, names can hold newlines), maps tickers from `data/quantum/listings.json` (213 tickers checked by hand, subsidiaries never take a parent's ticker) and writes `data/quantum/values.json`. The build sets `market.kind` to `equity`, kept out of the home Value tracked total. Runs in the six hourly sync. TLS posture scanning is not possible from the sandbox because the proxy re-terminates TLS.
- `data/hacks/`: `scripts/sync-hacks.mjs` writes every DefiLlama hack since 30 November 2022 (ChatGPT's public release) into `hacks.json`, about 970 incidents. Incidents that mention AI are reviewed by hand in `ai-review.json` and given one kind (attacker, code, pretext, branded). The build links incidents to chains by name and to crypto firms only for CEX, wallet and payments targets. Context only, never a grade input.
- `site/`: no framework. `index.html` is the page template, `render.js` renders every view as strings in Node and the browser (`window.IR`), `app.js` binds events, live feeds and routing. Path routes: `/`, `/s/<sector>` (all rows of a sector), `/e/<id>`, `/roadmap`, `/changes`, `/method`, `/hacks`, `/agents`, `/research`. The hacks page is titled Hacks database since AI (it starts on ChatGPT's public release, 30 November 2022). The first six re-render client side with pushState; hacks, agents, research and 404 stay as served. Old `/#/...` links are moved to the path on load and on hash change.
- `scripts/build-pages.mjs`: writes `dist/` (or `--out DIR`): one prerendered HTML page per route (about 1,500) with title, description, canonical, Open Graph and JSON-LD, plus `404.html`, `robots.txt`, `sitemap.xml`, `llms.txt`, `llms-full.txt` and the static JSON API in `api/v1/` with `openapi.json`. The canonical origin is `SITE_URL`, else `https://pqai.uddalak.xyz` (set in `lib/indenture.js`). The site was renamed from Indenture to PQAI and moved to that domain; the old tokos-lending.vercel.app address still serves the same build.
- `lib/indenture.js`: text and JSON views of entities, method, roadmap and hacks, plus search, shared by the build and the functions.
- `api/mcp.js`: remote MCP server, streamable HTTP, stateless, JSON responses, ten read only tools (search and fetch in the shape ChatGPT expects, get_grade, list_entities, compare_entities, get_method, get_roadmap, search_hacks, hack_stats, recent_changes). `api/v1/search.js`: REST search. Both CommonJS, no dependencies.
- `vercel.json`: build `node scripts/build-pages.mjs`, output `dist`, install skipped, `cleanUrls`, function `includeFiles` for the data, CORS on `/data/*` and `/api/v1/*`, plain text type on the llms files. Do not add `trailingSlash`, it would redirect POSTs to `/api/mcp`.
- `scripts/site_qa.py`: about 167 checks. It builds the site, serves it with clean URLs and a 404, checks what a crawler sees over plain HTTP and with JavaScript off, then drives Chromium: an independent QEL integration, filters, client side navigation, old hash links, hacks filters, the slop audit and a header fit check at 390px. `scripts/mcp-smoke.mjs` drives the MCP server and search in process. `scripts/copy-lint.mjs` enforces `docs/copy-guide.md` on the site, the renderer, the MCP text and the llms files.
- `.github/workflows`: `quantum.yml` syncs the feeds and hacks every six hours, rebuilds data and commits it, `ci.yml` runs engine tests, the MCP smoke test, the pages build and the rebuild check, `site-qa.yml`, `copy-lint.yml`.
- Research notes: `data/research/note-1.json` is the first note, "What AI and quantum computers have broken, and what they have not", dated 11 December 2026 with its numbers frozen at that date. Version 1.1 holds the abstract, five key findings, a numbers table, sections of blocks (p, h3, list, olist, table, fig), nine figures (types: bars, timeline, routes, diverge, curve) and the references. It has a section for the graded institutions and a How to cite block with BibTeX; the build adds citation meta tags. Source caveats (pages that blocked fetches, single source reports, our own arithmetic) are internal notes and stay out of the public page, as the user asked on 11 December 2026: keep qualifiers inline and short, and do not add a limits section or an investment advice line. In the text `[key]` cites a reference (numbered by first use), `[text](/path)` is a site link, `**x**` is bold, and straight double quotes mark verbatim quotes, which the page shows with curly marks and the copy lint skips. `researchHTML()` in `render.js` draws it at build time at `/research` (not re-rendered in the browser), set in IBM Plex Serif, with Research in the header nav and footer. The build adds an Article JSON-LD block, a sitemap entry, an llms.txt line and the full text in llms-full.txt. Every quote was checked against the fetched source. To revise it, edit the JSON, then run the lint and QA. The note says where the record is thin: the withheld AI finding is not public, and no public source ties it to secp256k1 or rules that out.
- No download buttons for JSON or CSV in the UI, as the user asked. Machine access lives on `/agents`, the API and the MCP server.

## Commands

```
npx tsc -p packages/qel/tsconfig.build.json     # build engine into packages/qel/dist
node scripts/sync-hacks.mjs                     # refresh the hacks database from DefiLlama
node scripts/build-quantum.mjs                  # rebuild data
node scripts/build-pages.mjs                    # write the site into dist/
cd packages/qel && npx vitest run               # engine tests
node scripts/mcp-smoke.mjs                      # MCP server and search API, no network
node scripts/check-reviews.mjs                  # grades and review notes follow the evidence rules, 0 errors
node scripts/review-queue.mjs 12                # next unrated institutions to review, see docs/evidence-review.md
node scripts/copy-lint.mjs                      # copy rules, must be 0 errors
CHROME=/opt/pw-browsers/chromium python3 scripts/site_qa.py   # needs playwright; CHROME only in the sandbox
```

Run lint, the smoke test and QA before every push. If you change the DOM, update the selectors in `site_qa.py` (`#rows tr`, `#more`, `#tiles`, `.cards .card`, `#sec`, `#fgrade`, `#fev`, `#fstage`, `#fkind`, `#fcountry`, `#ro`, `#q`, `#count`, `#clear`, `#egauge`, `#side .scard`, `#nav`, `#rmtabs`, `.rrow`, `.chg li`, `th[data-k=name]`, `.answer`, `#hlist .hrow`, `#hq`, `#hclass`, `#hyear`, `#hai`, `#hclear`, `#hcount`). A new AI incident from the sync shows as unreviewed until it is added to `data/hacks/ai-review.json`.

## Design system

A dashboard in the manner of credit score apps, restored on request from commit 98b1ab2 and extended with the Roadmap and Changes pages. The ethbeat.org and rwa.xyz terminal look is in d290cc2 and a8cc748 if it is wanted back.
- Pure black and white (December 2026, replaced Blue Hour): light bg `#fff`, text `#000`, dark bg `#000`, text `#fff`, greys are alpha tints of the text color, accent is the text color. Grades keep their own green, amber and ember. Dark default, toggle stored in localStorage `theme`, browser bar color follows the toggle.
- IBM Plex Sans and IBM Plex Mono for numbers, Instrument Serif italic for the one hero accent word. No Inter, no purple.
- Floating glass header with four pages (Grades, Roadmap, Research, Method), an animated hero canvas (a full width Cyberpunk 2077 style poster (acid yellow, black type with a cyan edge, a black to red wall) with ordered dotted laser lanes and firing bolts, dimmed behind the headline, still under reduced motion), gauge card with a needle, four tiles, evidence donut, ranked table with filters, entity pages with a gauge, side cards, the exposure chart and a stage tracker, an interactive quantum chart on home, redesigned in December 2026 in an Apple Stocks manner: one big readout (chance of arrival by the chosen year), three colored scenario lines labelled at their ends (tap a line or label to read it in the readout), the exposure area for the chosen stage, dashed NIST IR 8547 deprecate and disallow lines, a stage control with the notch it earns, and the x axis from 1 January 2024 with the three milestones (FIPS 203 to 205, IR 8547, Gidney) as dots in the band before today: hover shows a card, a click pins it until a click elsewhere. No legend and no repeated numbers, a Roadmap page (postAIstatus.com data, CC BY 4.0) and a Changes page computed by the build.
- This look trips some tells in `scripts/slop_audit.py` on purpose: glass header, soft shadows, stat tiles, serif italic accent, gradients, a colored notice border and the numbered stage tracker. `site_qa.py` lists them as accepted per page, so any new tell and any text contrast failure still fails QA. Home scores 7 of 16 tells, entity pages 3 or 4, other pages 2.
- Never use eyebrow headers (small tracked uppercase labels). No dashes in copy, no exclamation marks, sentence case.

## User preferences

- Replies start with a short TLDR and stay easy to scan. No dashes.
- Always deploy to production on Vercel after pushing. Work on main only.
- Never fabricate data or sources. Every stage needs a public document with a link.
- The user deletes branches in the GitHub UI.
- The user asked to remove the lending disclosure, the public Source link in the footer and the postAIstatus caveat sentence. On 11 December 2026 the user said the postAIstatus.com credit is not required because the owner gave separate permission, and had the footer credits line and the home disclaimer paragraph removed. The credits on the Roadmap page, the entity roadmap panel, the Agents page and in API responses were not asked to go and are still there.

## Gotchas

- `npm install` is broken in the authoring sandbox. The engine builds with `npx tsc` and has no `@types/node`. CI installs `typescript@5.9` and `vitest@4` with `--no-save`.
- The proxy blocks tag pushes. Use commit 246d50b16 as the pre-pivot snapshot.
- The `quantum.yml` bot commits `data/latest` after pushes. Pull with rebase before pushing, and discard a rebuild that only changes `generatedAt`.
- Confirm deploys with the Vercel tools by full commit sha. The sandbox shell can curl the live site through the proxy, which is the quickest way to test the pages, the API and the MCP server after a deploy.
- The site fetches `/data/latest/quantum.json` from its root, so the build copies `data/` into `dist/data`.
- The Python Playwright in the sandbox expects a newer Chromium than is installed. Pass `CHROME=/opt/pw-browsers/chromium`.
- The production domain contains the word lending, so the QA lending term check strips the hostname first. A custom domain would end that and help authority.
- Fonts load from Google Fonts. Screenshots taken offline show fallback fonts.

## Open work

1. Primary sources for entities that rest on press reports: Citi, Santander, Coinbase, Circle, Bitcoin, Arbitrum.
2. Review the institutions at the default stage (about 490 with no review, 129 have a dated review note, process in `docs/evidence-review.md` in `reviews.json`, from Goldman Sachs, Bank of America, Wells Fargo, Morgan Stanley, Barclays, Deutsche Bank, BNP Paribas, UBS, Standard Chartered, BBVA, Visa, CME, Nasdaq, LSEG, Tether and Binance down). A December 2026 search found no primary programme page for those named. The Nasdaq paper returned a 503, Visa's February 2026 page is research only, BBVA is a Quantum Safe Financial Forum founding member only. Roadmap tracker rows give leads. Grade only with evidence. BIS is graded from Project Leap.
3. Institution names and countries were added in bulk from general knowledge. Check them against a list source. Add the architecture based tier (documented technical facts only, its own label, half weight) and a news signals feed if wanted.
4. Measure the dormant floor instead of assuming it. Add TLS posture scanning for institutions if network access allows.
5. Notches and the rotation and default stage factors shipped in qel-v0.4. Next: measure rotationFactor and e0 for more chains (DefiLlama only gives Bitcoin), and link primary documents for the 22 DefiLlama secondary chains.
6. Mobile polish: entity chart axis text is small on phones.
7. The Docs plan artifact (05eda440-9463-4a39-8083-2f15d3936e57) still describes the pre-build plan. Update it to match what was built.
8. Distribution for AI answers, user actions: custom domain, Bing Webmaster Tools with IndexNow and Google Search Console with the sitemap, a data license (CC BY 4.0 suggested), listing the MCP server in the MCP Registry and the Claude and ChatGPT directories, a dataset with a DOI on Zenodo or Hugging Face, a short methodology paper, and outreach to the sources that AI answers already cite on quantum and finance.
9. Extend the hacks database to AI enabled incidents outside crypto, such as deepfake fraud at banks, only from primary or court sources.
