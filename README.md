# Indenture

Open quantum readiness grades for banks, payment networks, market infrastructure, central banks, crypto firms, assets and blockchains. Each grade links to the evidence behind it, and an entity with no reviewed evidence gets no grade.

Live site: https://tokos-lending.vercel.app

## What a grade means

Quantum expected loss (QEL) is the share of an entity's value still exposed on the day a quantum computer can break its signatures, averaged over a published range of arrival dates. Grades run Q-A (under 1%) to Q-E (35% or more). Every input is labeled structural, measured, proxy or assumption, and grades stay provisional while any input is a proxy or assumption. The method page on the site lists every parameter, its range and its sources.

## Layout

- `data/quantum/registry.json`: the entities (chains, assets, institutions) and their evidence.
- `data/quantum/evidence.json`: arrival scenarios, parameters, stage scales, status key.
- `packages/qel`: the QEL engine, deterministic and tested.
- `scripts/build-quantum.mjs`: builds `data/latest/quantum.json`. `scripts/sync-universe.mjs` pulls the live chain, token and stablecoin universe.
- `site/`: the static site. `vercel.json` copies `data/` into it at deploy.
- `scripts/site_qa.py`: browser QA with an independent QEL recompute. `scripts/copy-lint.mjs`: copy rules in `docs/copy-guide.md`.

## Add or correct an entity

Edit `data/quantum/registry.json`. A stage needs a public document and its link. Use `primary` for the entity's own or an official document, `secondary` for reporting with the primary link pending. Push to main and the build workflow rewrites the data files.

The pre-pivot lending ratings live in git history at commit 246d50b16.
