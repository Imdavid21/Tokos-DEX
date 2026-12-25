# Evidence review process

How an institution at the default stage gets a stage from evidence or a review note. One batch takes about an hour. Run it again until the queue is empty.

## The rule

Silence is not a finding, so a default grade never says "no programme". An institution with a public document gets a stage and status primary. With none it takes the default stage 0 (status default, the rule chains follow) and a dated review note that says what was checked. The default moves up only when a document is linked. Never write a stage from general knowledge, press speculation or a competitor's page.

## Rulings, so that like cases get the same stage

A borderline case takes the lower stage. Lowering a stage is as useful as raising one.

Chains
- Stage 1 needs a plan of the project or its core developers that says what changes or by when. "Exploring" is not a plan, and a community proposal the project has not taken up is not its plan.
- Stage 2 needs one of three things. A public test network runs it, the chain's own process accepted the specification, or contracts on mainnet can verify post-quantum signatures or proofs.
- Stage 3 needs ordinary accounts that can opt in on mainnet. Stage 5 also covers a chain that never accepted classical signatures.
- Code in a repository is not a test network. Test networks run by individual developers, and one-time locks sold by outside firms, do not count (Bitcoin stays at 1).
- A specification that was voted in but revised afterwards and still marked draft stays at 1 (IoTeX).
- A script or contract on mainnet that checks post-quantum signatures is stage 2 even when every account is a script, until the main wallets offer it (Nervos CKB, Starknet, Stellar).
- An upgrade passed by an on chain vote counts as accepted, so it is stage 2 before it is live (Cronos POS). An internal test network is not a public one (Aztec).
- A chain is added when it has a live mainnet, its own evidence and a token worth about $5M or more. Forum posts by an author we could not tie to the project are not its plan (SKALE).
- Encryption between nodes does not lift a chain. Moving to a larger classical curve is not post-quantum.

Institutions
- Quantum key distribution and quantum random numbers are not post-quantum cryptography (JPMorgan's 2024 network, Erste Group's pilot).
- Stage 2 needs a test with post-quantum algorithms that the institution ran or joined, described by itself or by the partner that ran it. An undated partner page is not enough (Capital One). One client on one network is a limited deployment (Taurus).
- Stage 3 needs the institution's own statement that post-quantum cryptography is in production on some of its systems. Live key exchange counts, and the text must say that it covers connections and not signatures. A third party scan that sees X25519MLKEM768 is not evidence.
- An executive's words count when the institution publishes the transcript or slides. A third party transcript is a lead in a review note (PNC).
- Supplier standards, joint letters, alliances, risk factors, research and advice to others are review notes. So is a closed job advertisement for one subsidiary (Barclays).
- Secondary reporting never raises an institution's stage.
- A regulator's rule for the firms it supervises is not a stage for the regulator. A roadmap for its own systems is (SEBI).
- A dated commitment by the chief executive at a general meeting, in a transcript the bank publishes, is stage 1 (Westpac). A statement of live use in a filed transcript is stage 3 even when no algorithm is named, and the text says so (Punjab National Bank).
- A paper co-written by the bank's own staff about a test on its own network counts as a description by the bank (Santander).
- An article signed by the bank's own staff in a trade magazine counts as the bank's description, also when we read it on a site that reprints it (Industrial Bank, Bank of Communications). A release to selected customers is a limited deployment, so stage 2 (Bank of Jiangsu). When a claim of use and later reports do not fit together, take the lower stage (China Construction Bank).
- A central bank's sentence about its own encryption counts when it stands apart from its advice to banks (Federal Reserve). It does not lift the payment services it runs unless the document names them (Fedwire, FedNow).
- A payment system takes the stage of a test that ran on it when its operators took part and the report describes it (T2). Its sister systems do not (T2S).
- One post-quantum transaction on a live network through a supplier's wallet is a pilot when the institution announces it too (MoneyGram).
- "Quantum-resistant" protection of stored data is normally symmetric encryption and not a migration, so it does not reach stage 3 (Fiserv).
- An approved project in published board minutes is a plan (Central Bank of Costa Rica).
- A finished inventory of its own systems, told by the institution itself, is stage 1 also when the next steps have no dates (Taiwan Depository and Clearing). Seminars for its members are guidance (Taiwan Stock Exchange).
- A tender, a case study or a page that we saw only in a search preview is a lead in a review note until someone opens it (PayNet for DuitNow, Pay.UK for Faster Payments).
- A bank's own tender for a tool that lists the cryptography in its own applications is stage 1 once we have read the tender (Indian Bank). A clause that asks a supplier for post-quantum support is a review note (South Indian Bank).
- Work of the central IT provider that a banking group owns and runs on counts for the group (Finanz Informatik for the Sparkassen). It does not count for a bank that the document does not name (DZ Bank, Landesbank Baden-Württemberg).
- A press interview with an executive is a review note, also when the newspaper prints the answers in full (ING, Itaú, Naver Pay).
- A parent's grade does not pass down to a subsidiary or a service that its document does not name (FICC and NSCC under DTCC, the Spanish exchange under SIX, Paystack under Stripe).
- An article by a firm's custody arm about its own systems is stage 1 for the firm, and the text names the arm (Paribu).
- A firm's explainer for customers, a joint letter that promises a roadmap and support for the accounts of another network are review notes (Crypto.com, Galaxy Digital, Uniswap Labs).
- A central bank that says its digital currency must keep up with post-quantum cryptography names a trend and not a plan (People's Bank of China, Central Bank of Turkey).
- Moving coins to fresh addresses lowers exposure and is not a migration (Upbit, Bithumb, Gate).
- A page we can no longer open is not evidence. Keep a review note until a lasting document is found (DBS).

Each graded record also carries `headline` (at most 115 characters, with a date), `why` (one line for the change log), `checked` and, for institutions, `evidenceType` (production, pilot, programme, statement, careers, inherited). Dated facts go to `data/quantum/events.json`, and the title, publisher and date of every source to `data/quantum/sources.json`.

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
