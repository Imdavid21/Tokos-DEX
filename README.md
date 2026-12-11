# PQAI

Open quantum readiness grades for banks, payment networks, market infrastructure, central banks, crypto firms, assets and blockchains. Each grade links to the evidence behind it, and an entity with no public document takes the default stage 0, marked default.

Live site: https://pqai.uddalak.xyz

## What a grade means

Quantum expected loss (QEL) is the share of an entity's value still exposed on the day a quantum computer can break its signatures, averaged over a published range of arrival dates. Grades run A (under 1%) to E (35% or more). Every input is labeled structural, measured, proxy or assumption, and grades stay provisional while any input is a proxy or assumption. The method page on the site lists every parameter, its range and its sources.

## For people, crawlers and AI assistants

Every page is prerendered HTML at a plain path, such as `/e/ethereum`, `/s/bank`, `/method`, `/roadmap`, `/changes`, `/hacks`, `/agents` and `/research`, so it reads without JavaScript. `/research` is a research note drawn from `data/research/note-1.json`, with numbered references to primary sources. The same data is served to software:

- `/llms.txt` and `/llms-full.txt`: a guide for language models and every grade as plain text.
- `/sitemap.xml` and `/robots.txt`: every page, and AI crawlers welcomed by name.
- `/api/v1/`: a JSON API with an OpenAPI description at `/api/v1/openapi.json` and a search endpoint at `/api/v1/search?q=`.
- `/api/mcp`: a remote MCP server (streamable HTTP, no key) with search, fetch, grades, comparisons, method, roadmaps, hacks and changes.

## Layout

- `data/quantum/registry.json`: the entities (chains, assets, institutions) and their evidence.
- `data/quantum/evidence.json`: arrival scenarios, parameters, stage scales, status key.
- `data/hacks/`: crypto hacks since the public release of ChatGPT from DefiLlama, with AI mentions reviewed by hand in `ai-review.json`.
- `packages/qel`: the QEL engine, deterministic and tested.
- `scripts/build-quantum.mjs`: builds `data/latest/quantum.json`. `scripts/sync-universe.mjs`, `sync-tracker.mjs` and `sync-hacks.mjs` refresh the feeds.
- `site/`: the page template, styles, the shared renderer `render.js` (Node and browser) and the browser glue `app.js`.
- `scripts/build-pages.mjs`: writes the deployable site into `dist/`. `lib/indenture.js` holds the text and JSON views shared by the build and the functions in `api/`.
- `scripts/site_qa.py`: browser QA with an independent QEL recompute. `scripts/mcp-smoke.mjs`: MCP and search checks. `scripts/copy-lint.mjs`: copy rules in `docs/copy-guide.md`.

## Add or correct an entity

Edit `data/quantum/registry.json`. A stage needs a public document and its link. Use `primary` for the entity's own or an official document, `secondary` for reporting with the primary link pending. Push to main and the build workflow rewrites the data files.

The pre-pivot lending ratings live in git history at commit 246d50b16.
