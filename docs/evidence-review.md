# Evidence review process

How an institution at the default stage gets a stage from evidence or a review note. One batch takes about an hour. Run it again until the queue is empty.

## The rule

Silence is not a finding, so a default grade never says "no programme". An institution with a public document gets a stage and status primary. With none it takes the default stage 0 (status default, the rule chains follow) and a dated review note that says what was checked. The default moves up only when a document is linked. Never write a stage from general knowledge, press speculation or a competitor's page.

## Steps

1. **Pick the batch.** `node scripts/review-queue.mjs 12` lists the next unrated institutions by market value, with any roadmap tracker lead. Add a sector as the second argument to work one sector at a time.
2. **Search.** For each institution run two searches: `<name> post-quantum cryptography` and `<name> quantum-safe migration programme`. Check the tracker lead first. Prefer the institution's own site, press release, annual report, regulator filing or engineering blog.
3. **Open the document.** Read the page itself, not the search snippet. Pages behind a bot challenge (coinbase.com, defillama.com) are not fetched around, so they cannot be primary evidence.
4. **Decide the outcome.**
   - **Grade** when the document shows a programme. Stage 1 is a published plan, roadmap or committed programme. Stage 2 is a pilot or limited deployment. Stage 3 is production for some systems. Stage 4 is the default for new systems. Stage 5 is legacy retired.
   - **Review note** when the document is research, an educational paper, regulator guidance to others, a job listing on a third party board, a membership of an industry forum, or when nothing was found.
   - A job listing on the institution's own careers site that names a post-quantum migration role counts as stage 1 (Bank of America, Deutsche Bank). A listing on a job board mirror does not.
5. **Record it.**
   - Grade: set `stage`, `status` ("primary"), `basis` (two or three plain sentences, what the document says and what it does not say) and `sources` (https links) on the institution in `data/quantum/registry.json`.
   - Review note: add `{checked, note, leads}` for the id in `data/quantum/reviews.json`. `leads` are the documents worth reading, with a title and an https url. Use an empty list when nothing was found.
   - Never keep both for one institution. A graded institution drops its review note.
6. **Check.** `node scripts/check-reviews.mjs` must report 0 errors. Then run `node scripts/build-quantum.mjs`, `node scripts/copy-lint.mjs`, `node scripts/mcp-smoke.mjs` and the site QA.
7. **Ship.** Commit with the session trailer, pull with rebase, push to main, confirm the Vercel deploy by full commit sha.

## Writing the note

- Say what was found and what was not, in plain sentences. No dashes, no exclamation marks, sentence case.
- Name the date. Keep "checked" to the day of the search.
- Do not call a finding negative. "We found no statement" is accurate. "It has no programme" is not.
- Third party tests (a TLS scan of one host, a ranking site) go in as leads, never as the basis of a grade.

## Cadence

Run a batch of 12 at least weekly. Re-check graded stage 1 institutions every quarter for pilots and deployments. When the roadmap tracker (`scripts/sync-tracker.mjs`) adds an institution row, review it in the next batch.
