# Data

- `quantum/registry.json`: entities and their stage evidence. Chains carry a stage on the chain scale, institutions on the institution scale. A missing stage means the default stage 0, marked default.
- `quantum/evidence.json`: arrival scenarios, parameters with kind, range, basis and sources, stage scales and the status key.
- `quantum/universe.json`: chains, chain tokens and stablecoins pulled from DefiLlama and CoinGecko by `scripts/sync-universe.mjs`. Discovered chains are held at stage 0 with status default.
- `quantum/tracker.json`: the postAIstatus.com roadmap (CC BY 4.0), copied by `scripts/sync-tracker.mjs`. Context only, never a grade input.
- `hacks/hacks.json`: every hack DefiLlama records since 30 November 2022, written by `scripts/sync-hacks.mjs`. `hacks/ai-review.json` holds the hand review of each incident that mentions AI. Context only, never a grade input.
- `latest/quantum.json`: the built grades, scenarios, parameters, tracker and hack links. Read by the site and the build, not offered as a download button. The same data is served as text and JSON for software under `/llms-full.txt` and `/api/v1/`.

Rebuild with `node scripts/build-quantum.mjs` after building `packages/qel`, then `node scripts/build-pages.mjs` for the site. A measured value for one chain can override a registry parameter if it carries value, source, method and measuredAt.
