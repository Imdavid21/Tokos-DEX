# AGENTS.md

Indenture grades quantum readiness for finance and crypto. Read `README.md` and `data/README.md` first.

Rules:
- Never fabricate evidence. A stage needs a public document with a link. No evidence means no grade for institutions and stage 0 with status default for chains.
- Keep every parameter labeled structural, measured, proxy or assumption, with sources. Say so in the copy.
- Copy follows `docs/copy-guide.md`; run `node scripts/copy-lint.mjs`. No dashes, no exclamation marks, no eyebrow headers.
- Work on main and deploy to production on Vercel after every push (project `tokos-lending`).
- Run `python3 scripts/site_qa.py` and `node scripts/mcp-smoke.mjs` before pushing site, data, API or MCP changes.
- Pages are rendered by `site/render.js` in both the build and the browser. Change a view there once, never in two places.
- Third party data keeps its credit everywhere it is served: postAIstatus.com under CC BY 4.0, DefiLlama for hacks and market data, CoinGecko for market caps.
- The pre-pivot lending ratings are in git history at commit 246d50b16. Do not bring lending scoring back into this repository.

Reading this site as an agent: start at `/llms.txt`, use `/api/v1/openapi.json` for the JSON API, or connect to the MCP server at `/api/mcp`. Cite the entity page URL, its grade, the model version and the data date.
