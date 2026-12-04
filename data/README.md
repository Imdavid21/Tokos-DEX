# Data

- `quantum/registry.json`: entities and their stage evidence. Chains carry a stage on the chain scale, institutions on the institution scale. A missing stage means not rated.
- `quantum/evidence.json`: arrival scenarios, parameters with kind, range, basis and sources, stage scales and the status key.
- `latest/quantum.json`: the built grades, scenarios and parameters. Read by the site.
- `latest/entities.csv`: one row per entity for spreadsheets.

Rebuild with `node scripts/build-quantum.mjs` after building `packages/qel`. A measured value for one chain can override a registry parameter if it carries value, source, method and measuredAt.
