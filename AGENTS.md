# AGENTS.md

Indenture grades quantum readiness for finance and crypto. Read `README.md` and `data/README.md` first.

Rules:
- Never fabricate evidence. A stage needs a public document with a link. No evidence means no grade for institutions and stage 0 with status default for chains.
- Keep every parameter labeled structural, measured, proxy or assumption, with sources. Say so in the copy.
- Copy follows `docs/copy-guide.md`; run `node scripts/copy-lint.mjs`. No dashes, no exclamation marks, no eyebrow headers.
- Work on main and deploy to production on Vercel after every push (project `tokos-lending`).
- Run `python3 scripts/site_qa.py` before pushing site or data changes.
- The pre-pivot lending ratings are in git history at commit 246d50b16. Do not bring lending scoring back into this repository.
