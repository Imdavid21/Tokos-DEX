# Copy guide

Every string on the site follows these rules. Rules marked [lint] are enforced by `scripts/copy-lint.mjs` and run in CI. The rest are for the writer and the reviewer.

Reader: someone at a bank, a fund, a payment firm or a crypto project who wants to know how ready a name is for quantum computers, or an assistant answering that question for them. They know their field, may not know cryptography, and distrust marketing.

## A. Voice and stance
- A1. Write like a careful analyst talking to a peer. Calm, exact, a little dry.
- A2. State the finding first, then the evidence, then the caveat.
- A3. Prefer a number to an adjective. "0.16% expected loss" beats "low risk".
- A4. Say "we" only for what we did (we rate, we read). Never for the market.
- A5. Say "you" for what the reader can do or earn. Never for what they should feel.
- A6. No hype. Nothing is "powerful", "best in class" or "revolutionary".
- A7. No fear. Risk is described, sized and sourced, never dramatized.
- A8. Admit limits in the same breath as the claim, not in a footer.
- A9. Never imply a grade is a guarantee, a forecast or advice.
- A10. Do not flatter the reader or praise a feature.
- A11. Do not apologize for the product. Explain the limit.
- A12. Do not address the reader as "users", "folks" or "friends".
- A13. Keep the same stance on every page. Marketing and docs sound alike.
- A14. If a sentence would fit any other product, rewrite it with a detail only this product has.

## B. Sentence mechanics
- B1. One idea per sentence.
- B2. Aim for 8 to 20 words. Warn above 28. [lint]
- B3. Keep paragraphs to three sentences or fewer on screen. [lint: 70 words]
- B4. Use active voice. Name the actor.
- B5. Put the subject and verb early.
- B6. Put the key term at the front of the sentence.
- B7. Use the present tense for what the product does now.
- B8. Use the future tense only for dated commitments. Avoid it otherwise.
- B9. Cut "that" when the sentence still reads.
- B10. Cut intensifiers: very, really, extremely, highly, truly. [lint]
- B11. Cut hedges that carry no information: perhaps, somewhat, fairly, quite. [lint]
- B12. Cut "in order to". Say "to". [lint]
- B13. Cut "there is" and "there are" openers when a real subject exists.
- B14. Avoid nominalizations. Say "we rate", not "we perform a rating".
- B15. Avoid stacked noun chains over three nouns.
- B16. Do not start consecutive sentences with the same word.
- B17. Vary sentence length so no run of three sentences has equal length.
- B18. Never end on a trailing clause that restates the sentence.

## C. Banned words and phrases
- C1. No "delve". [lint]
- C2. No "leverage" as a verb. Say "use". [lint]
- C3. No "utilize". Say "use". [lint]
- C4. No "seamless" or "seamlessly". [lint]
- C5. No "robust". Say what it withstands. [lint]
- C6. No "unlock", "unleash" or "empower". [lint]
- C7. No "elevate" or "supercharge". [lint]
- C8. No "harness". [lint]
- C9. No "cutting edge", "state of the art" or "next generation". [lint]
- C10. No "game changer" or "revolutionize". [lint]
- C11. No "streamline". Say what got shorter. [lint]
- C12. No "holistic" or "end to end" as praise. [lint]
- C13. No "synergy" or "ecosystem" as filler. Name the protocols.
- C14. No "landscape", "realm", "tapestry" or "journey". [lint]
- C15. No "navigate" for anything that is not a route. [lint]
- C16. No "dive into" or "deep dive". [lint]
- C17. No "it's important to note" or "it is worth noting". [lint]
- C18. No "at the end of the day". [lint]
- C19. No "in today's" anything. [lint]
- C20. No "whether you're a" openers. [lint]
- C21. No "look no further". [lint]
- C22. No "simply", "just", "easily" or "effortless". [lint]
- C23. No "please" in UI instructions.
- C24. No "click here". Name the destination. [lint]
- C25. No "cutting through the noise" or similar idioms.
- C26. No "unprecedented", "groundbreaking" or "transformative". [lint]
- C27. No "best in class", "world class" or "industry leading". [lint]
- C28. No "mission critical" or "enterprise grade". [lint]
- C29. No "plethora", "myriad" or "multitude". [lint]
- C30. No "foster", "bolster" or "underscore" as verbs. [lint]
- C31. No "ensure" when "check" or "make sure" is meant. Prefer the concrete verb.
- C32. No "comprehensive" or "extensive" without a count next to it.
- C33. No "innovative", "novel" or "smart" as self description. [lint]
- C34. No "trustless", "secure" or "safe" as a claim about the product.
- C35. No "alpha" as a promise.

## D. AI patterns to avoid
- D1. No "not X, but Y" or "not just X, but Y" constructions. [lint]
- D2. No staccato pairs such as "Not luck. Math." [lint]
- D3. No rhetorical questions in body copy.
- D4. No question headings unless the section answers it in its first line.
- D5. No rule of three used for rhythm. Use as many items as exist.
- D6. No lists of three adjectives.
- D7. No "X, Y and Z" slogan lines.
- D8. No colon reveals such as "Here is the thing:". [lint]
- D9. No "Let's" as a lead in. [lint]
- D10. No "Imagine" openers. [lint]
- D11. No "Whether X or Y" constructions. [lint]
- D12. No "From X to Y" scope sweeps.
- D13. No "isn't just" or "more than just". [lint]
- D14. No self referential openers such as "In this section we will".
- D15. No summary sentence that repeats the paragraph.
- D16. No bolded phrase on every bullet.
- D17. No emoji. [lint]
- D18. No exclamation marks. [lint]
- D19. No hollow bullets. Each bullet carries a fact.
- D20. No title case in headings. Sentence case only. [lint]
- D21. No em dashes or en dashes. [lint]
- D22. No spaced hyphen used as a dash. [lint]
- D23. No semicolon chains. One semicolon at most per paragraph. [lint]
- D24. No parenthetical asides longer than six words.
- D25. No ellipsis character. [lint]
- D26. No "pro tip", "fun fact" or "quick note". [lint]
- D27. No "the good news is". [lint]
- D28. No "the reality is" or "the truth is". [lint]
- D29. No "make no mistake". [lint]
- D30. No "when it comes to". [lint]

## E. Punctuation and typography
- E1. Use straight quotes in code and data, curly quotes nowhere. Keep one style.
- E2. Use a comma, a colon or a new sentence where a dash would go.
- E3. Use a colon only to introduce a list or a definition.
- E4. Use the Oxford comma in lists of three or more.
- E5. Use one space after a period. [lint]
- E6. No double spaces. [lint]
- E7. No trailing space.
- E8. No space before a percent sign. [lint]
- E9. No space before a comma or period. [lint]
- E10. Use "to" for ranges in prose ("5 to 10%") and a hyphen only in data.
- E11. Use "x" for multipliers with no space: 3x. [lint]
- E12. Use the slash only for real pairs: collateral / loan.
- E13. Use the pipe character only in data separators, never in prose. [lint]
- E14. Parentheses only for a unit, an abbreviation or a source.
- E15. Capitalize only the first word and proper nouns.
- E16. Capitalize protocol names as the protocol does: Morpho Blue, Aave V3, Spark Lend.
- E17. Keep ticker symbols as written onchain: USDC, wstETH, cbBTC.
- E18. Lowercase "onchain" as one word.
- E19. Write "DeFi" with that capitalization.
- E20. Write "APY", "LLTV", "PSL" in caps and "TVL" in caps.
- E21. No all caps for emphasis. [lint]
- E22. No text-transform uppercase on labels or headings.
- E23. No tracked uppercase eyebrow labels above headings anywhere.
- E24. No underlines except links and glossary terms.
- E25. No bold for decoration. Bold only for the value that answers the question.

## F. Numbers, units and currency
- F1. Use numerals for every number, including one through nine, when it is a value.
- F2. Use words for a number at the start of a sentence, or rewrite.
- F3. Use US spelling and US number format: 1,234.5.
- F4. Dollar signs go in front with no space: $1.2M.
- F5. Use K, M and B for thousands, millions and billions.
- F6. Use two decimals on rates under 10%, one decimal from 10% to 100%.
- F7. Use whole numbers for shares of 100% and above.
- F8. Show "<0.1%" instead of 0.0%. Never show a false zero.
- F9. Show "n/a" or leave the cell blank for unknown. Never a zero.
- F10. Say "percentage points" for a difference between two percentages.
- F11. Annualized rates say APY. Say APR only when it is not compounded.
- F12. Always show the window next to a delta: "since Nov 30", "7 day".
- F13. Never use "k" lowercase for thousands.
- F14. Right align numbers in tables.
- F15. Use tabular figures in tables.
- F16. Keep units consistent in a column.
- F17. Round supply to three significant digits at most.
- F18. Do not mix "$" and "USD" in one view.
- F19. Say "per year" or "a year", never "p.a.".
- F20. Put the sign on changes: +2.1%, -0.4%. Use a hyphen minus in data.
- F21. Write "1%" not "1 percent". Write "percent" only inside a sentence about wording.
- F22. Write ratios as percentages when a share is meant.
- F23. Write LLTV as a percentage: 86%.
- F24. Write grades without spaces or punctuation: BBB, not B.B.B.
- F25. Write basis points only for spreads under 1%.
- F26. Show both the number and its denominator: "143 of 568 markets".
- F27. Never present a model output with more precision than its inputs support.
- F28. Label every estimate "estimate" or "modeled" where it appears.

## G. Dates, times and freshness
- G1. Use ISO dates in data: 2026-11-30.
- G2. Use "Nov 30" in prose within the current year.
- G3. Use "5m ago", "3h ago", "2d ago" for freshness.
- G4. Always show when data was last read.
- G5. Say "read at block N" for onchain values.
- G6. Use UTC unless the reader's zone is known.
- G7. Say "since" for start dates of series.
- G8. Do not write "currently" or "now" when a timestamp is nearby.
- G9. Do not write "recently". Give the date.
- G10. Refresh cadence is stated once, in one place: every hour.

## H. Risk and ratings language
- H1. A grade is a rating of loss probability, not of quality or returns.
- H2. Always pair a grade with what it measures when it first appears on a page.
- H3. Spell out "probability of significant loss" before using PSL.
- H4. Define "significant" as more than 1% of principal, in the same breath.
- H5. Say "modeled" for every model output.
- H6. Say "observed" only for values read from a contract or quote.
- H7. Say "assumed" for priors. Never call a prior an observation.
- H8. Say "provisional" until calibration is published.
- H9. Never say "safe" or "unsafe". Say "lower" or "higher" modeled loss.
- H10. Never say "will lose". Say "the model puts the chance of loss at".
- H11. Never say "guaranteed", "risk free" or "no risk".
- H12. Never imply the absence of a grade means the absence of risk.
- H13. Say "not rated" and give the reason.
- H14. Say "downgrade" and "upgrade" only for rating actions.
- H15. Say "outlook" only for stable, positive or negative.
- H16. Describe a driver by its share of modeled loss.
- H17. Describe stress results as "if X, then Y", with X stated.
- H18. Name the collateral and the loan asset in every market reference.
- H19. Name the chain next to every venue.
- H20. Say "lenders" for suppliers and "borrowers" for debtors.
- H21. Say "liquidation" for forced repayment, "bad debt" for unrecovered loss.
- H22. Say "exit depth" for how much can be sold before price moves.
- H23. Say "expected loss" for PSL times loss given default.
- H24. Say "risk adjusted APY" for supply APY minus expected loss.
- H25. Never call risk adjusted APY a return forecast.
- H26. Show the range around a PSL where space allows.
- H27. A claim about a curator describes behavior and settings, not character.
- H28. Never name or shame a person. Name roles and addresses.

## I. Terminology
- I1. "Market": one lending venue with one loan asset. Never "pool" for isolated markets.
- I2. "Reserve": one asset inside a pooled protocol like Aave.
- I3. "Isolated" and "pooled" are the only two market kinds.
- I4. "Vault": a basket of markets run by a curator.
- I5. "Curator": the entity that sets a vault's markets and caps.
- I6. "Supplied": loan asset deposited. "Borrowed": loan asset lent out.
- I7. "Utilization": borrowed divided by supplied. US spelling everywhere.
- I8. "Loan asset" and "collateral". Never "base" and "quote".
- I9. "Venue": protocol plus chain.
- I10. "Grade": our rating. "Rating": the whole record behind it.
- I11. "Archetype prior": an assumed value for a class of assets.
- I12. "Coverage": share of model weight on observed inputs.
- I13. "Stress replay": last year's price moves applied to today's positions.
- I14. "Calibration": comparing grades to outcomes.
- I15. "Snapshot": one run of the data read. "History": the daily series.
- I16. "Flagged": excluded for runaway interest. Say why.
- I17. "Zombie" is internal. Never on screen.
- I18. "Degenerate" is internal. Never on screen.
- I19. "Ingest" is internal. Say "the next data update" on screen.
- I20. "Archetype" is internal. Say "asset class" on screen unless in method docs.
- I21. One name per concept across the site.
- I22. Brand name is PQAI. Never "Lending" as a brand.

## J. Headings and titles
- J1. Sentence case. [lint]
- J2. Name the content, not the feeling.
- J3. Four words or fewer for section titles.
- J4. Page titles lead with the entity: "WBTC / USDC".
- J5. Browser titles read "Entity | PQAI".
- J6. No colons in headings unless it separates a name from a type.
- J7. No headings that end in a period.
- J8. No question headings unless D4 holds.
- J9. A heading must be answerable by its section.
- J10. Do not repeat the heading in the first sentence.
- J11. No numbering in headings.
- J12. Breadcrumbs use the entity names exactly.

## K. Labels, buttons and links
- K1. Buttons start with a verb: Download CSV, Add to watchlist.
- K2. Two to three words.
- K3. Never "Submit", "OK" or "Click here".
- K4. Links say where they go: "Methodology".
- K5. Link text is the destination or the object, never "here" or "this".
- K6. Filters read as the thing filtered: "All chains".
- K7. Sort labels say the field, not "Sort".
- K8. Toggle labels state the result of pressing them.
- K9. Tabs are nouns.
- K10. Navigation uses one word where possible.
- K11. Placeholders show an example, not an instruction.
- K12. Search placeholder lists what is searchable.
- K13. Keyboard shortcuts are shown with the key glyph.
- K14. Icon only buttons carry an aria label.
- K15. Never use "Learn more". Name the topic.
- K16. Never use "Read more". Name the document.

## L. Tables and chart copy
- L1. Column headers are nouns, sentence case, no units in the name.
- L2. Put units in the cells or the subtitle, not both.
- L3. Left align text, right align numbers.
- L4. Sort by the column that answers the page question by default.
- L5. Give every table a count: "10 of 143 shown".
- L6. Every chart has a title that says what it shows.
- L7. Every chart has a one line subtitle that says how to read it.
- L8. Axis titles carry units.
- L9. Legends name the encoded variable and its scale.
- L10. Never encode meaning by color alone. Pair grade color with the letter.
- L11. Tooltips give the full name, value and source.
- L12. Empty cells show a dash only in data exports. On screen, show a blank or "n/a".
- L13. Log or square root scales say so on the axis.
- L14. Mark estimated series as such in the legend.
- L15. Alt text states the takeaway, not "chart".
- L16. Chart subtitles never explain what the reader can already see.
- L17. Group labels beat per item labels when more than eight items.
- L18. Show the time window of every series.

## M. Tooltips and glossary
- M1. One or two sentences.
- M2. Define the term, then say why it matters.
- M3. Start with the definition, not the term.
- M4. No jargon inside a definition that is not itself defined.
- M5. Same text everywhere a term is defined.
- M6. Never repeat the label as the definition.
- M7. State the unit.
- M8. State the direction: higher is better, or higher is riskier.
- M9. Cap at 200 characters.
- M10. Tooltips are never the only place a critical caveat lives.

## N. Empty, loading and error states
- N1. Say what is missing and when it will exist.
- N2. Say what the reader can do now.
- N3. Never blame the reader.
- N4. Never use "Oops", "Uh oh" or "Whoops". [lint]
- N5. Loading copy names the thing loading, or shows a skeleton.
- N6. An empty result is a finding when true. Say what it means.
- N7. Errors state what failed in plain words, then what stays valid.
- N8. Offline or stale data shows its age.
- N9. A 404 names the id that was not found.
- N10. No apology unless we caused data loss.
- N11. No emoji or illustrations that joke about failure.
- N12. Empty watchlist says how to add and where it is stored.
- N13. No "No data". Say which data.
- N14. A pending feature says "after the next data update", not "coming soon". [lint]
- N15. Never say "Something went wrong". [lint]
- N16. Validation messages say how to fix it.

## O. Disclaimers and honesty
- O1. State once, near the grade: ratings are models, not advice.
- O2. Do not bury limits in the footer.
- O3. Never say "not financial advice" as a reflex. Say what the grade does and does not cover.
- O4. Say what is not modeled: oracle failure design, governance capture, key compromise.
- O5. Say what is assumed: borrower leverage, protocol loss probability, structural events.
- O6. Say how old the data is.
- O7. Say who built it and that it is open source.
- O8. Disclose when a protocol or curator paid for anything. Today: nobody did.
- O9. Never claim independence we cannot show.
- O10. Never compare to named competitors with unverified claims.
- O11. Correct errors in public and date the correction.
- O12. Link the method from every grade.

## P. Methodology and docs
- P1. Lead with what the reader can verify.
- P2. Give the formula in words, then in symbols if needed.
- P3. Say what each input is, where it comes from and how often it updates.
- P4. Mark each input observed, derived or assumed.
- P5. List what is excluded and why.
- P6. Version the method and show the version.
- P7. Say what changed between versions.
- P8. Use short paragraphs with a bold lead term only where the term is defined.
- P9. Give one worked example.
- P10. Link raw data files.
- P11. Say what would change a grade.
- P12. End with limitations, not a call to action.

## Q. Accessibility and inclusion
- Q1. Reading level: grade 9 or lower for everything except the method page.
- Q2. Spell out abbreviations on first use per page.
- Q3. Avoid idioms and sports or war metaphors.
- Q4. Avoid gendered language and personification of models.
- Q5. Avoid "crazy", "insane", "dumb" and similar.
- Q6. Link text makes sense out of context.
- Q7. Alt text for every informative image or chart.
- Q8. Contrast meets AA for body text, including on glass surfaces.
- Q9. Motion respects reduced motion settings.
- Q10. Do not rely on hover for critical information.
- Q11. Tooltips are reachable by keyboard.
- Q12. Do not use color words alone to describe states ("the red ones").

## R. SEO and metadata
- R1. Title under 60 characters.
- R2. Description under 160 characters, one claim, one number.
- R3. Title leads with the entity, ends with the brand.
- R4. Description states what the page answers.
- R5. No keyword stuffing.
- R6. Use the exact market names people search for.
- R7. One h1 per page.
- R8. Open graph title and description match the page.
- R9. Canonical names for protocols and chains.
- R10. Never promise a rating in metadata for a market that is not rated.

## S. Notifications and toasts
- S1. Past tense, short: "Added to your watchlist".
- S2. No exclamation marks.
- S3. State the object.
- S4. Do not narrate what the reader just saw.
- S5. Undo is offered where reversible.
- S6. Maximum eight words.
- S7. Do not stack toasts.
- S8. Errors persist longer than confirmations.

## T. Hero and marketing surfaces
- T1. The hero names the product's job in one line.
- T2. The hero subline gives one proof: a count, a source, a refresh rate.
- T3. One primary action.
- T4. No stock claims about trust.
- T5. Proof beats promise: show a real grade, a real number.
- T6. Do not stack three value propositions.
- T7. Do not use a slogan.
- T8. Do not describe the interface ("beautiful", "intuitive", "powerful").
- T9. Social proof only if real and dated.
- T10. Competitor comparisons only with sourced, dated facts.

## U. Consistency and process
- U1. Every string lives in a short list reviewed against this guide.
- U2. A new string needs a reason to exist.
- U3. Delete a string before adding a second one that says the same.
- U4. Read every screen out loud once.
- U5. Replace any sentence you could have written without seeing the data.
- U6. Run `node scripts/copy-lint.mjs` before every push.
- U7. The linter blocks pushes in CI on errors and prints warnings.
- U8. Changing a rule changes this file in the same commit.
- U9. Review the glossary quarterly.
- U10. When two rules conflict, the one closer to the reader's decision wins.
