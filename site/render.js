/* PQAI page renderer, Node only. It draws every page as complete HTML for scripts/build-pages.mjs, so a reader that runs no
   JavaScript gets the page a person sees. It also gives lib/ and api/ the text they share: the answer to each name, its
   citation, the common questions and the tool lists. Drawing code the browser needs as well lives in view.js. */
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const V = require("./view.js");
const note = require("./note.js");
const { esc, int, usd, pct, date, when, list, lower, nb, sum, plural, solid, byValue, model } = V;

const ctx = { Q: null, H: null, P: null, L: null, site: "" };
const U = { home: "/", sector: (s) => `/s/${encodeURIComponent(s)}`, entity: (id) => `/e/${encodeURIComponent(id)}`, deadlines: "/deadlines", roadmap: "/roadmap", changes: "/changes", method: "/method", hacks: "/hacks", agents: "/agents", research: "/research" };
const SECTOR = {};
let LOGOS = new Set();
try { LOGOS = new Set(fs.readdirSync(path.join(__dirname, "logos")).filter((f) => f.endsWith(".webp")).map((f) => f.slice(0, -5))); } catch { /* letters are drawn instead */ }
let Q = null, REF = 2026.93, A = null, ROWS = [], RBY = new Map(), NOW = "";

const setData = (q) => {
  Q = ctx.Q = q;
  Object.keys(SECTOR).forEach((k) => delete SECTOR[k]);
  Q.sectors.forEach((s) => (SECTOR[s.id] = V.LABEL[s.id] ?? s.label));
  const d = new Date(Q.referenceDate + "T00:00:00Z");
  REF = d.getUTCFullYear() + (d - Date.UTC(d.getUTCFullYear(), 0, 1)) / 31557600000;
  NOW = String(Q.generatedAt ?? Q.referenceDate).slice(0, 10);
  const S = Q.scenarios;
  A = { ref: REF, sigma: S.baseline.sigma, baseline: S.baseline.medianYears, early: S.early.medianYears, late: S.late.medianYears };
  Q.byId = new Map();
  Q.entities.forEach((e) => {
    if (e.p) { Object.assign(e, Q.profiles[e.p]); e.breakdown = [{ label: "Migration stage", kind: e.stageStatus === "default" ? "default" : e.stageStatus === "secondary" ? "secondary" : "sourced", value: e.stage, basis: e.stageBasis, sources: e.sources }, ...e.inputs]; }
    Q.byId.set(e.id, e);
  });
  // Merged duplicates: an old id still finds the entry it was folded into.
  Object.entries(Q.aliases ?? {}).forEach(([a, id]) => { if (!Q.byId.has(a) && Q.byId.has(id)) Q.byId.set(a, Q.byId.get(id)); });
  ROWS = Q.entities.map(rowOf); RBY = new Map(ROWS.map((r) => [r.id, r]));
  return Q;
};
const setHacks = (h) => (ctx.H = h);
const setPaper = (p) => (ctx.P = p);
const setLog = (l) => (ctx.L = l);

/* Small helpers */
const yr = (t) => Math.floor(REF + t);
const by = (y, k = "baseline") => model.cdf(y + 1 - REF, A[k], A.sigma);
const odds = (y) => `${Math.round(by(y) * 100)}%`;
const scaleOf = (e) => (e.stageScale === "institution" ? Q.institutionStageScale : Q.stageScale);
const gradeOf = (q) => { for (const b of Q.gradeBands) if (b.below == null || q < b.below) return b.grade; return "E"; };
const inst = (e) => !!V.INST[e.sector];
const isDefault = (e) => e.stageStatus === "default";
const WORDS = ["None", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen", "Twenty"];
const word = (n) => WORDS[n] ?? int(n);
const some = (rows, n = 6) => { const a = rows.slice(0, n).map((r) => r.name); return rows.length > n ? `${a.join(", ")} and ${int(rows.length - n)} more` : list(a); };
const link = (t, u, cls = "") => (u ? `<a${cls ? ` class="${cls}"` : ""} href="${esc(u)}"${/^https?:/.test(u) ? ' rel="noopener"' : ""}>${t}</a>` : t);
const NAME = { US: "United States", UK: "United Kingdom", UAE: "United Arab Emirates" };
const country = (c) => NAME[c] ?? c;
const TYPE = { production: "In production", pilot: "Pilot", programme: "Programme", statement: "Statement", careers: "Job listing" };
const money = (n) => (n == null ? "n/a" : n >= 1e12 ? `$${(n / 1e12).toFixed(2)}T` : n >= 1e9 ? `$${(n / 1e9).toFixed(1)}B` : n >= 1e6 ? `$${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `$${(n / 1e3).toFixed(0)}K` : `$${Math.round(n)}`);
const dated = (t) => t.replace(/\b(20\d\d-\d\d-\d\d)\b/g, (_, d) => date(d));

/* A date in the data is a day, a month, a quarter, a half or a year. span() gives its first and last day, so a target for 2027 is ahead until the year is over. */
const span = (d) => {
  const s = String(d), y = s.slice(0, 4), m = s.match(/^\d{4}-(Q|H)?(\d\d?)$/);
  if (/^\d{4}-\d\d-\d\d$/.test(s)) return [s, s];
  const n = !m ? 12 : m[1] === "Q" ? 3 : m[1] === "H" ? 6 : 1, last = m ? m[2] * n : 12, p = (x) => String(x).padStart(2, "0");
  return [`${y}-${p(last - n + 1)}-01`, `${y}-${p(last)}-${new Date(Date.UTC(+y, last, 0)).getUTCDate()}`];
};
const spanLabel = (d) => (/Q|H/.test(d) ? String(d).replace(/^(\d+)-(.+)$/, "$2 $1") : when(d));
const isAhead = (x) => (x.kind === "target" ? span(x.date)[1] >= NOW : span(x.date)[0] > NOW);
const isMissed = (x) => x.kind === "target" && !isAhead(x);
const eventsAll = () => Q.entities.flatMap((e) => (e.events ?? []).map((x) => ({ ...x, e })));
/* Dates that names have set for themselves: the nearest first, an exact day before a loose period. */
const aheadRows = () => eventsAll().filter(isAhead).sort((a, b) => span(a.date)[1].localeCompare(span(b.date)[1]) || span(b.date)[0].localeCompare(span(a.date)[0]) || a.e.name.localeCompare(b.e.name));
const missedRows = () => eventsAll().filter(isMissed).sort((a, b) => span(b.date)[1].localeCompare(span(a.date)[1]) || a.e.name.localeCompare(b.e.name));
const liveRows = () => eventsAll().filter((x) => x.kind === "live" && !isAhead(x)).sort((a, b) => span(b.date)[0].localeCompare(span(a.date)[0]) || a.e.name.localeCompare(b.e.name));

/* A row is what a ladder or a list needs to draw one name. */
const rowOf = (e) => {
  const s = (e.sources ?? [])[0], follow = V.FOLLOWS[e.sector] && !isDefault(e);
  const doc = s && !isDefault(e) && !follow ? [s.url, [TYPE[e.evidenceType], s.publisher ?? s.title, s.published ? date(s.published) : null].filter(Boolean).join(", ")] : null;
  const aka = [...(e.aka ?? []), e.token?.name, e.token?.symbol, e.market?.ticker].filter((x) => x && x !== e.name && x !== e.symbol);
  return {
    id: e.id, name: e.name, symbol: e.symbol ?? null, sector: e.sector, country: e.country ?? null, grade: e.gradeFine ?? e.grade, loss: e.qel.baseline, stage: e.stage,
    ev: follow ? "follow" : { primary: "own", secondary: "report", inherited: "stack" }[e.stageStatus] ?? "default",
    value: e.market?.value ?? null, kind: e.market?.kind ?? null, live: !isDefault(e) && e.stage > 0 && e.stage < 3 ? Math.floor(e.pathLiveYear) : null,
    logo: LOGOS.has(e.id), checked: isDefault(e) ? e.review?.checked ?? null : null, headline: follow ? null : e.headline ?? null, aka: aka.length ? [...new Set(aka)] : null, doc,
  };
};
const statsOf = (s) => {
  const r = s ? ROWS.filter((x) => x.sector === s) : ROWS, ev = r.filter(solid);
  return { rows: r, n: r.length, ev, at: (k) => ev.filter((x) => x.stage === k).sort(byValue), live: ev.filter((x) => x.stage >= 3).sort(byValue), opt: ev.filter((x) => x.stage === 3 || x.stage === 4).sort(byValue), full: ev.filter((x) => x.stage === 5).sort(byValue), none: r.length - ev.length, checked: r.filter((x) => !solid(x) && x.checked).length };
};

/* ------------------------------------------------------------ the answer to one name, in sentences someone can quote */
const worstChain = (e) => (e.chains ?? []).map((c) => Q.byId.get(c.id)).filter(Boolean).sort((a, b) => b.qel.baseline - a.qel.baseline)[0];
const verdict = (e) => {
  const n = e.name, s = e.stage;
  if (isDefault(e)) return e.review ? `No public post-quantum plan found for ${n}.` : `No public post-quantum plan on file for ${n}.`;
  if (V.FOLLOWS[e.sector]) return s >= 3 ? `${n} lives on a chain where accounts can opt in to post-quantum keys.` : `${n} is not quantum safe yet.`;
  if (!inst(e)) return [`${n} has no post-quantum plan yet.`, `${n} is not quantum safe yet.`, `${n} is not quantum safe yet.`, `${n} lets accounts opt in to post-quantum keys.`, `${n} uses post-quantum keys by default.`, `${n} accepts only post-quantum signatures.`][s];
  return [`${n} has no post-quantum plan of its own yet.`, `${n} has a public post-quantum plan.`, `${n} is testing post-quantum cryptography.`, `${n} runs post-quantum cryptography in some systems.`, `${n} uses post-quantum cryptography by default in new systems.`, `${n} has retired its old algorithms.`][s];
};
const WHERE = {
  chain: ["no plan of its own is public", "a plan or a draft is public", "a testnet runs or a specification is accepted", "an opt-in is live on mainnet", "it is the default for every account", "only post-quantum signatures are accepted"],
  inst: ["no programme of its own is public", "a plan or a programme is public", "a pilot or a limited deployment is public", "some systems run it in production", "new systems use it by default", "the old algorithms are retired"],
};
const NO_FINDING = "That is a default, and not a finding that no programme exists.";
const placed = (e) => {
  const g = e.gradeFine ?? e.grade, at = `As of ${date(NOW)}`;
  if (isDefault(e)) {
    const w = V.FOLLOWS[e.sector] && e.chains?.length ? worstChain(e) : null;
    const why = w ? `It takes the grade of its weakest chain, ${w.name}, where nothing public was found.` : e.sector === "perp_dex" ? "It runs on a chain or an order book that PQAI does not track." : e.review ? `Our review on ${date(e.review.checked)} found no public document on its own migration.` : "Nobody has checked it by hand yet.";
    return `${at}, it takes grade ${g} by default, at stage 0 of 5. ${why}`;
  }
  if (V.FOLLOWS[e.sector]) { const w = worstChain(e); return `${at}, PQAI grades it ${g}. It takes the grade of its weakest tracked chain, ${w.name}, which stands at stage ${w.stage} of 5.`; }
  return `${at}, PQAI grades it ${g}, at stage ${e.stage} of 5, where ${WHERE[inst(e) ? "inst" : "chain"][e.stage]}.`;
};
const lossLine = (e) => `Averaged over the baseline arrival dates, with a median in ${yr(A.baseline)}, ${pct(e.qel.baseline)} of ${inst(e) ? "what its keys protect" : "its value"} would still be exposed when a quantum computer can break today's signatures.`;
const restsOn = (e) => {
  if (isDefault(e)) return NO_FINDING;
  if (V.FOLLOWS[e.sector]) return "";
  const last = (e.sources ?? []).map((s) => s.published).filter(Boolean).sort().pop();
  return `The stage rests on ${{ primary: "its own published documents", secondary: "secondary reports, with a primary link pending", inherited: "the published plan of the stack it is built on" }[e.stageStatus]}${last ? `, the latest dated ${date(last)}` : ""}.`;
};
const range = (e) => (isDefault(e) ? "" : `An early arrival, with a median in ${yr(A.early)}, makes it ${e.gradeFineEarly ?? e.gradeEarly}. A late one, in ${yr(A.late)}, makes it ${e.gradeFineLate ?? e.gradeLate}.`);
const say = (e) => [verdict(e), placed(e), lossLine(e), restsOn(e), range(e)].filter(Boolean);
const answer = (e) => say(e).join(" ");
const entityUrl = (e) => `${ctx.site}${U.entity(e.id)}`;
const cite = (e) => `PQAI, ${e.name} quantum readiness, ${e.gradeFine ?? e.grade}${isDefault(e) ? " by default" : ""} at ${pct(e.qel.baseline)} baseline expected loss, model ${Q.version}, data of ${date(NOW)}. ${entityUrl(e)}`;

/* ------------------------------------------------------------ pieces */
const head = (h1, lede, extra = "") => `<div class="hd"><h1>${h1}</h1>${lede ? `<p class="lede">${lede}</p>` : ""}${extra}</div>`;
const sec = (id, h2, body, cls = "") => (body ? `<section class="sec${cls ? ` ${cls}` : ""}"${id ? ` id="${id}"` : ""}><h2>${h2}</h2>${body}</section>` : "");
const fold = (q, a, open) => `<details class="fold"${open ? " open" : ""}><summary>${q}</summary><div>${a}</div></details>`;
const questions = (qs) => `<ul class="qs">${qs.filter(Boolean).map(([q, a, u]) => `<li><h3>${u ? `<a href="${esc(u)}">${esc(q)}</a>` : esc(q)}</h3><p>${nb(esc(a))}</p></li>`).join("")}</ul>`;
const facts = (cols, rows, cls = "") => (rows.length ? `<div class="tx"><table class="facts${cls ? ` ${cls}` : ""}"><thead><tr>${cols.map((c) => `<th scope="col">${c}</th>`).join("")}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c, i) => (i ? `<td data-h="${cols[i]}">${c}</td>` : `<th scope="row">${c}</th>`)).join("")}</tr>`).join("")}</tbody></table></div>` : "");
const sourceList = (ss) => (ss?.length ? `<ul class="srcs">${ss.map((s) => `<li>${link(esc(s.title), s.url)}<small>${[s.publisher, s.published ? date(s.published) : null].filter(Boolean).map(esc).join(", ")}</small></li>`).join("")}</ul>` : "");
const nameList = (rows) => list(rows.map((r) => link(esc(r.name), V.href(r))));
const changeRow = (c, full) => {
  const r = c.id && RBY.get(c.id);
  return `<li>${when(c.date, false)}<div class="cb">${r ? `<a href="${V.href(r)}">${V.mark(r)}<span>${nb(esc(c.text))}</span></a>` : `<p>${nb(esc(c.text))}</p>`}${full && c.why ? `<p class="why">${nb(esc(c.why))}${c.url ? ` ${link("Read the document", c.url)}` : ""}</p>` : ""}</div>${r ? `<span class="cs">${V.mini(r.stage, solid(r))}<small>Stage ${r.stage}, ${esc(r.grade)}</small></span>` : ""}</li>`;
};
const deadlineRows = () => Q.deadlines?.rows ?? [];
/* The dates under the odds chart: from the deadlines file once it holds verified rows, else the dates checked for the research note. */
const oddsDates = () => {
  const D = deadlineRows().filter((d) => d.short);
  if (D.length) return D.map((d) => ({ year: +String(d.date).slice(0, 4), label: d.short })).sort((a, b) => a.year - b.year);
  return (ctx.P?.figures?.deadlines?.rows ?? []).filter((r) => r.text).map((r) => ({ year: +r.when, label: r.text }));
};

/* ------------------------------------------------------------ home */
const HOME = { sector: "", ev: "own", sort: "stage", country: "", open: {} };
const secs = (id) => `<nav class="secs" aria-label="Sectors"><a href="/"${id ? "" : ' aria-current="page"'}>Everyone</a>${V.ORDER.map((s) => `<a href="${U.sector(s)}"${s === id ? ' aria-current="page"' : ""}>${V.LABEL[s]} <small>${int(ROWS.filter((r) => r.sector === s).length)}</small></a>`).join("")}</nav>`;
const lastMoves = (n) => (Q.changes ?? []).filter((c) => c.id && RBY.has(c.id) && ["stage", "grade", "evidence", "added"].includes(c.kind)).slice(0, n);
const homeCopy = () => {
  const n = ROWS.length, done = ROWS.filter((r) => r.stage === 5).length, live = ROWS.filter((r) => r.stage === 3 && V.own(r)), top = ROWS.filter((r) => r.stage > 3).sort(byValue), last = (Q.changes ?? []).find((c) => c.kind === "stage" && RBY.has(c.id));
  return `<div class="copy"><h1>${done ? `Only ${int(done)} of ${int(n)} banks, coins and blockchains ${done > 1 ? "run" : "runs"} on <span class="nb">post-quantum</span> keys alone.` : `None of ${int(n)} banks, coins and blockchains has finished moving to <span class="nb">post-quantum</span> keys.`}</h1>
<p>PQAI grades how ready each one is for quantum computers, from what it has published. ${word(live.length)} are live for some use on their own evidence. ${top.length ? `${some(top)} ${top.length === 1 ? "stands" : "stand"} ${top.every((r) => r.stage === 5) ? "at the top and never used another kind of key." : "on the top two stages."}` : "Nobody stands on the top two stages."}</p>${V.find("q")}
<p class="fresh"><a href="#changes">Data of ${when(NOW)}.${last ? `<br>Latest move ${when(last.date, false)}, ${esc(last.name)}.` : ""}</a></p></div>`;
};
const homeQuestions = () => {
  const c = statsOf("chain"), b = statsOf("bank"), a = statsOf("asset"), f = statsOf("crypto_firm"), btc = Q.byId.get("bitcoin"), D = deadlineRows();
  return [
    btc && ["Is bitcoin quantum safe?", `No, not yet. Developers have drafted proposals and nothing is live, so it stands at stage ${btc.stage} of 5. No machine can break its keys today.`, U.entity("bitcoin")],
    ["Which blockchains are quantum resistant?", `${c.full.length ? `${some(c.full)} ${c.full.length === 1 ? "signs" : "sign"} with nothing else, and all are small.` : "None in full."} ${some(c.opt)} let accounts opt in to post-quantum keys today.`, U.sector("chain")],
    ["Which banks have a post-quantum plan?", `${int(b.ev.length)} of the ${int(b.n)} we track have published one. ${some(b.at(2))} are at the pilot stage.`, U.sector("bank")],
    ["When could a quantum computer break today’s signatures?", `The model puts the chance at ${odds(2030)} by the end of 2030, ${odds(2035)} by 2035 and ${odds(2040)} by 2040.`, "#odds"],
    ["Are stablecoins safe from quantum computers?", `None is. Each takes the grade of its weakest chain, and ${a.live.length ? `${int(a.live.length)} of ${int(a.n)} live` : "none lives"} only on chains with an opt-in.`, U.sector("asset")],
    ["Which wallets and custodians support post-quantum keys?", `${some(f.at(3))} do for some use. ${some(f.at(2))} are at the pilot stage.`, U.sector("crypto_firm")],
    D.length ? ["When do banks have to move?", `Regulators have set ${plural(D.filter((d) => d.status === "binding").length, "binding date")} and ${plural(D.filter((d) => d.status !== "binding").length, "date")} as guidance or proposals.`, U.deadlines] : null,
    ctx.P && ["Has AI broken any cryptography?", "No public key system at a recommended key size has been publicly broken, by AI or by a quantum computer.", U.research],
  ];
};
const homeHTML = () => {
  const P = ctx.P, H = ctx.H, moves = lastMoves(7), F = faq();
  return `<div id="ladder">${V.ladder(ROWS, { copy: homeCopy() })}</div>
${secs("")}
<section class="sec" id="list">${V.listHTML(ROWS, HOME)}</section>
${sec("changes", "What moved lately", moves.length ? `<ol class="chg">${moves.map((c) => changeRow(c)).join("")}</ol><p class="onward">${link("Every change since the first grade", U.changes)}</p>` : "")}
${sec("odds", `The odds climb too, from ${odds(2030)} by the end of 2030 to ${odds(2040)} by 2040`, V.odds(A, { dates: oddsDates() }))}
${sec("questions", "Common questions", questions(homeQuestions()))}
${P ? sec("research", esc(P.title), `<div class="two"><p class="lede">${note.plain(P.abstract[1] ?? P.abstract[0])}</p><div><p>${note.plain(P.abstract[2] ?? "")}</p><p class="onward">${link("Read the research note", U.research)}</p>${H ? `<p class="dim">The hacks database holds ${int(H.incidents.length)} ordinary crypto hacks since ${when(H.since)}. ${link("See every incident", U.hacks, "ul")}.</p>` : ""}</div></div>`) : ""}
${sec("how", "How it works", `<div class="folds">${F.filter(([q]) => !/bitcoin today|blockchains have/i.test(q)).map(([q, a], i) => fold(esc(q), `<p>${nb(linkify(a))}</p>`, i === 1)).join("")}</div>`)}`;
};
const linkify = (s) => esc(s).replace(/(https?:\/\/[^\s<]+[^\s<.,])/g, '<a href="$1">$1</a>').replace(/(^|\s)(\/(?:api\/v1|api\/mcp))\b/g, '$1<a href="/agents">$2</a>');

/* ------------------------------------------------------------ sectors: each page answers one question */
const one = (id) => { const e = Q.byId.get(id); return e ? `${verdict(e)} ${isDefault(e) ? "" : `It stands at stage ${e.stage} of 5, where ${WHERE[inst(e) ? "inst" : "chain"][e.stage]}, and grades ${e.gradeFine}.`}`.trim() : ""; };
const bigNone = (s, k = 5) => s.rows.filter((r) => !solid(r) && r.checked && r.value).sort(byValue).slice(0, k);
const firmLead = (s, who) => {
  const a = [s.at(3).length ? `${some(s.at(3))} ${s.at(3).length === 1 ? "runs" : "run"} it in production for some systems.` : "", s.at(2).length ? `${some(s.at(2))} ${s.at(2).length === 1 ? "is" : "are"} at the pilot stage.` : "", s.at(1).length ? `${some(s.at(1))} ${s.at(1).length === 1 ? "has" : "have"} published a plan.` : ""];
  return `${a.filter(Boolean).join(" ")} Nothing public was found for the other ${int(s.none)} ${who}, ${int(s.checked)} of them checked by hand.`;
};
const SEC = {
  chain: {
    title: (s) => `Which blockchains are quantum resistant? ${int(s.n)} graded`,
    h1: (s) => s.full.length ? `${word(s.full.length)} small ${s.full.length === 1 ? "blockchain uses" : "blockchains use"} only post-quantum keys. ${word(s.opt.length)} more let accounts opt in.` : `No blockchain is fully quantum safe yet. ${word(s.opt.length)} let accounts opt in.`,
    lead: (s) => `${s.full.length ? `${some(s.full)} never accepted any other kind of signature. ` : ""}${some(s.opt)} have a post-quantum signature live on mainnet that people can choose. ${plural(s.at(2).length, "chain")} more ${s.at(2).length === 1 ? "is" : "are"} at the testnet stage and ${int(s.at(1).length)} have a plan or a draft. Nothing public was found for ${int(s.none)}.`,
    qs: (s) => [["Which blockchains are quantum resistant?", `${s.full.length ? `${some(s.full)} accept no other kind of signature, and all are small.` : "None in full."} ${some(s.opt)} let accounts opt in to post-quantum signatures on mainnet. Coins in older accounts stay exposed until their owners move them.`], ["Is Bitcoin quantum safe?", one("bitcoin"), U.entity("bitcoin")], ["Is Ethereum quantum safe?", one("ethereum"), U.entity("ethereum")], ["Is Solana quantum safe?", one("solana"), U.entity("solana")]],
  },
  asset: {
    title: (s) => `Are stablecoins quantum safe? ${int(s.n)} graded`,
    h1: () => "No stablecoin is quantum safe today.",
    lead: (s) => `A stablecoin takes the grade of the weakest chain that holds at least 5% of its supply. ${s.live.length ? `${some(s.live)} ${s.live.length === 1 ? "lives" : "live"} only on chains where accounts can opt in to post-quantum keys.` : "None lives only on chains with an opt-in."} Issuers can freeze and reissue tokens, and the grade does not count that.`,
    qs: () => [["Is USDT quantum safe?", one("usdt"), U.entity("usdt")], ["Is USDC quantum safe?", one("usdc"), U.entity("usdc")], ["What would make a stablecoin safe?", "Every chain that holds much of its supply has to move to post-quantum signatures, and the issuer has to move its own mint and freeze keys."], ["Does the issuer matter?", "Yes, and it is shown on each page. The issuer’s own keys are not part of the grade yet."]],
  },
  perp_dex: {
    title: (s) => `Are perp DEXs quantum safe? ${int(s.n)} venues graded`,
    h1: () => "No perp DEX is quantum safe today.",
    lead: (s) => `A venue takes the grade of the weakest chain it runs on. ${int(s.ev.length)} of ${int(s.n)} run on a chain with a public plan. The others match orders off chain, run on a chain of their own or sit on one where nothing public was found.`,
    qs: () => [["Is Hyperliquid quantum safe?", one("hyperliquid"), U.entity("hyperliquid")], ["What else holds keys at a venue?", "API and session keys, withdrawal signers and bridge or custody keys. They are described on each page and not scored."]],
  },
  bank: {
    title: (s) => `Which banks have a post-quantum plan? ${int(s.ev.length)} of ${int(s.n)} tracked`,
    h1: (s) => `${int(s.ev.length)} of ${int(s.n)} banks have a public post-quantum plan.`,
    lead: (s) => firmLead(s, "banks"),
    qs: (s) => [["Which banks have a post-quantum plan?", `${list(s.ev.slice().sort((a, b) => b.stage - a.stage || byValue(a, b)).map((r) => r.name))}.`], ["Which banks are testing it?", s.at(2).length ? `${some(s.at(2), 12)}.` : "None that we could find."], bigNone(s).length ? ["Which large banks have published nothing we could find?", `Reviews found no public plan of their own from ${list(bigNone(s).map((r) => r.name), "or")}. That is not a finding that they have none.`] : null, ["Why would a bank care?", "Payments, identity and software updates all rest on signatures a large quantum computer could forge, and data recorded today can be read later."]],
  },
  payments: {
    title: (s) => `Which payment networks have a post-quantum plan? ${int(s.ev.length)} of ${int(s.n)} tracked`,
    h1: (s) => `${int(s.ev.length)} of ${int(s.n)} payment firms have a public post-quantum plan.`,
    lead: (s) => firmLead(s, "payment firms"),
    qs: () => [["Is Visa ready for quantum computers?", one("visa"), U.entity("visa")], ["Is Mastercard ready for quantum computers?", one("mastercard"), U.entity("mastercard")], ["Is Swift ready for quantum computers?", one("swift"), U.entity("swift")], ["Is Stripe ready for quantum computers?", one("stripe"), U.entity("stripe")]],
  },
  market_infra: {
    title: (s) => `Are stock exchanges and clearing houses quantum ready? ${int(s.n)} tracked`,
    h1: (s) => `${int(s.ev.length)} of ${int(s.n)} market operators ${s.ev.length === 1 ? "has" : "have"} a public post-quantum plan.`,
    lead: (s) => firmLead(s, "market operators"),
    qs: (s) => [["Which exchanges and clearing houses have a plan?", s.ev.length ? `${some(s.ev, 12)}.` : "None that we could find."], bigNone(s).length ? ["Which large operators have published nothing we could find?", `Reviews found no public plan of their own from ${list(bigNone(s).map((r) => r.name), "or")}. That is not a finding that they have none.`] : null],
  },
  central_bank: {
    title: (s) => `What central banks have done about quantum computers, ${int(s.n)} tracked`,
    h1: (s) => `${int(s.ev.length)} of ${int(s.n)} central banks have a public post-quantum plan or test of their own.`,
    lead: (s) => `${firmLead(s, "central banks")} Guidance to other banks is noted on each page and does not count as a plan of its own.`,
    qs: (s) => [["Which central banks have tested post-quantum cryptography?", s.at(2).length ? `${some(s.at(2), 12)}.` : "None that we could find."], ["Does guidance to banks count?", "No. A central bank is graded on its own systems. Rules and advice for others are noted on its page."]],
  },
  crypto_firm: {
    title: (s) => `Which exchanges, wallets and custodians are post-quantum ready? ${int(s.n)} tracked`,
    h1: (s) => `${int(s.ev.length)} of ${int(s.n)} crypto firms have a public post-quantum plan.`,
    lead: (s) => firmLead(s, "firms"),
    qs: (s) => [["Which wallets and custodians support post-quantum keys?", s.at(3).length ? `${some(s.at(3), 12)}, each for some of its systems. Coins stay exposed until the chain itself supports post-quantum signatures.` : "None that we could find."], ["Is Coinbase ready for quantum computers?", one("coinbase"), U.entity("coinbase")], ["Is Binance ready for quantum computers?", one("binance"), U.entity("binance")]],
  },
};
const byCountry = (s, id) => {
  const m = new Map();
  s.rows.forEach((r) => { if (!r.country) return; const g = m.get(r.country) ?? { n: 0, ev: [], ck: 0 }; g.n++; if (solid(r)) g.ev.push(r); else if (r.checked) g.ck++; m.set(r.country, g); });
  const all = [...m].sort((a, b) => b[1].ev.length - a[1].ev.length || b[1].n - a[1].n || a[0].localeCompare(b[0])), withDoc = all.filter(([, g]) => g.ev.length), rest = all.filter(([, g]) => !g.ev.length);
  if (all.length < 2 || !withDoc.length) return "";
  return sec("countries", `${word(withDoc.length)} of ${int(all.length)} countries have a ${V.ONE[id]} with a public plan`,
    `${facts(["Country", "With a public document", "Tracked", "Checked, none found"], withDoc.map(([c, g]) => [esc(country(c)), nameList(g.ev.sort((a, b) => b.stage - a.stage || byValue(a, b))), int(g.n), int(g.ck)]), "num34")}
${rest.length ? `<p class="more-c">No public document was found in the other ${int(rest.length)}: ${esc(list(rest.map(([c, g]) => `${country(c)} (${g.n})`)))}.</p>` : ""}`);
};
const sectorHTML = (id) => {
  const s = statsOf(id), S = SEC[id], st = { ...HOME, sector: id, ev: "all" };
  const copy = `<div class="copy"><h1>${nb(esc(S.h1(s)))}</h1><p>${nb(esc(S.lead(s)))}</p>${V.find("q")}<p class="fresh"><a href="#list">Data of ${when(NOW)}.</a></p></div>`;
  const moves = (Q.changes ?? []).filter((c) => c.id && RBY.get(c.id)?.sector === id && ["stage", "grade", "evidence"].includes(c.kind)).slice(0, 5);
  return `<div id="ladder">${V.ladder(s.rows, { all: ROWS, sector: id, copy })}</div>
${secs(id)}
<section class="sec" id="list">${V.listHTML(ROWS, st)}</section>
${V.INST[id] ? byCountry(s, id) : ""}
${sec("changes", "What moved lately", moves.length ? `<ol class="chg">${moves.map((c) => changeRow(c)).join("")}</ol>` : "")}
${sec("questions", "Common questions", questions(S.qs(s)))}`;
};

/* ------------------------------------------------------------ one name */
/* What this name would be graded at each stage, with its own inputs. Stages 4 and 5 stay blank, because the model gives no path there from here. */
const atStage = (e, s) => {
  if (s === e.stage) return { g: e.gradeFine, l: e.qel.baseline };
  if (s > 3) return null;
  const q = model.loss({ ...e.params, availYears: Math.max(0, 3 - s) * Q.parameters.yearsPerStage.value }, A.baseline, A.sigma);
  return { g: model.grade(q), l: q };
};
const peersOf = (e) => {
  const all = ROWS.filter((r) => r.sector === e.sector && r.id !== e.id), out = [];
  for (let s = 0; s <= 5; s++) { const here = all.filter((r) => r.stage === s), ev = here.filter(solid).sort(byValue); out.push(...ev.slice(0, 3)); if (s === 0 && ev.length < 2 && isDefault(e)) out.push(...here.filter((r) => !solid(r)).sort(byValue).slice(0, 2)); }
  return out;
};
const climb = (e) => {
  const x = RBY.get(e.id), me = solid(x), need = V.NEED[V.kindOf(e.sector)], who = esc(e.name), peers = peersOf(e);
  const step = (s) => {
    const here = peers.filter((p) => p.stage === s), v = atStage(e, s), now = s === e.stage, next = s === e.stage + 1;
    const names = here.map((p) => `<a class="nm${solid(p) ? "" : " dn"}" href="${V.href(p)}" data-id="${esc(p.id)}"${V.vt(p)}>${V.mark(p)}<span>${esc(p.name)}</span></a>`).join(" ");
    const effect = next ? (v ? ` That would take its expected loss to ${pct(v.l)}, grade ${v.g}.` : ROWS.some((r) => r.stage >= s && V.kindOf(r.sector) === V.kindOf(e.sector)) ? "" : " Nobody has reached it.") : "";
    return `<li class="st s${s}${now ? " now" : ""}${next ? " nx" : ""}${here.length || now || next ? "" : " none"}" style="--i:${s}"><h3 class="lab"><b>${s}</b> <span>${V.STAGE[s]}</span></h3>
<div class="on">${now ? `<p class="me"${V.vt(x)}>${me ? V.logo(x) : '<i class="ring big" aria-hidden="true"></i>'}<strong${me ? "" : ' class="hol"'}>${who}</strong></p>` : ""}${next ? `<p class="need"><i class="ghost" aria-hidden="true"></i><span><b>Stage ${s} needs ${esc(need[s])}.</b>${effect}</span></p>` : ""}${names ? `<div class="pr">${names}</div>` : ""}</div>${v ? ` <span class="ct${now && me ? ` ${V.tone(v.g)}` : ""}">${v.g}<small>${pct(v.l)}</small></span>` : ""}</li>`;
  };
  return `<ol class="steps climb" reversed start="5" aria-label="Where ${who} stands">${[5, 4, 3, 2, 1, 0].map(step).join("\n")}</ol>`;
};
const smallLadder = (rows) => `<ol class="steps sm" reversed start="5">${[5, 4, 3, 2, 1, 0].map((s) => { const h = rows.filter((r) => r.stage === s).sort((a, b) => (b.share ?? 0) - (a.share ?? 0) || byValue(a, b)); return `<li class="st s${s}${h.length ? "" : " none"}" style="--i:${s}"><h3 class="lab"><b>${s}</b> <span>${V.STAGE[s]}</span></h3>${h.length ? `<div class="on">${h.map((r) => `<a class="nm" href="${V.href(r)}" data-id="${esc(r.id)}">${V.mark(r)}<span>${esc(r.name)}${r.share ? ` <small>${Math.round(r.share * 100)}%</small>` : ""}</span></a>`).join(" ")}</div>` : '<span class="vh">Nobody.</span>'}</li>`; }).join("")}</ol>`;
const bigGrade = (e) => {
  const me = !isDefault(e), m = e.market, held = m?.value && m.kind !== "equity" ? ` That is <span class="nb">${usd(m.value * e.qel.baseline)}</span> of ${/^o/.test(V.VKIND[m.kind]) ? "" : "its "}<span class="nb">${usd(m.value)}</span> ${V.VKIND[m.kind]}.` : "";
  return `<div class="big"><p class="gg ${me ? V.tone(e.gradeFine) : "hol"}">${esc(e.gradeFine)}</p><p class="gl"><b>${pct(e.qel.baseline)}</b> ${me ? `expected loss, the share still exposed when the machine arrives.${held}` : "expected loss, the same for every name at the default."}</p></div>`;
};
const idLine = (e) => {
  const m = e.market, site = e.website ? link(esc(e.website.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "")), e.website) : "", aka = [...new Set([...(e.aka ?? []), e.token?.name, e.token?.symbol].filter((x) => x && x !== e.name && x !== e.symbol))];
  const bits = [e.country ? esc(country(e.country)) : "", e.symbol ? esc(e.symbol) : "", aka.length ? `Also known as ${esc(list(aka.slice(0, 3)))}` : "", m?.value ? `${usd(m.value)} ${V.VKIND[m.kind]}${m.ticker ? `, listed as ${esc(m.ticker)}` : ""}` : "", site, e.changed ? `Stage last moved ${when(e.changed)}` : ""].filter(Boolean);
  return bits.length ? `<ul class="idl">${bits.map((b) => `<li>${b}</li>`).join("")}</ul>` : "";
};
const timelineOf = (e) => {
  const P0 = e.id === "ethereum" ? Q.ethpq : null, ev = e.events ?? [], at = (d) => span(d)[0];
  const next = [...ev.filter(isAhead).sort((a, b) => span(a.date)[1].localeCompare(span(b.date)[1])).map((x) => ({ d: x.date, t: x.text, u: x.url })), ...(P0 ? P0.milestones.filter((m) => m.state === "next" && !ev.some((x) => spanLabel(x.date) === m.when)).map((m) => ({ l: m.when, t: m.text, u: P0.url })) : [])].slice(0, 5);
  const past = [...ev.filter((x) => !isAhead(x) && !isMissed(x)), ...(P0 ? P0.updates.filter((u) => !ev.some((x) => x.date === u.date)).map((u) => ({ date: u.date, text: u.title, url: P0.url })) : []), ...(ev.length ? [] : (e.history ?? []).filter((h) => h.kind === "stage").map((h) => ({ date: h.date, text: `Moved from stage ${h.from} to stage ${h.to}. ${h.why ?? ""}`.trim(), url: h.url })))].sort((a, b) => at(b.date).localeCompare(at(a.date))).slice(0, 5);
  const dl = (h, xs) => (xs.length ? `<h3>${h}</h3><dl class="when">${xs.map((x) => `<div><dt>${x.l ? esc(x.l) : spanLabel(x.d ?? x.date)}</dt><dd>${x.u || x.url ? link(nb(esc(x.t ?? x.text)), x.u ?? x.url) : nb(esc(x.t ?? x.text))}</dd></div>`).join("")}</dl>` : "");
  return dl("Dates it has set", next) + dl("Dates that have passed", ev.filter(isMissed)) + dl("Latest", past);
};
const trackerFacts = (e) => {
  const f = Q.defillama?.chains?.find((x) => x.entity === e.id), a = Q.alchemy?.chains?.find((x) => x.entity === e.id), p = Q.pqi?.protocols.find((x) => x.entities.includes(e.id)), m = Q.tracker?.rows.find((x) => x.entity === e.id), h = Q.hacks?.byEntity?.[e.id];
  const o = [], J = (v) => (Array.isArray(v) ? v.join(", ") : v), stop = (v) => String(v ?? "").replace(/\.$/, ""), add = (q, v, src, u) => { if (v && !/^n\/a$/i.test(v)) o.push([esc(q), nb(esc(stop(v))), link(esc(src), u)]); };
  if (f) { const S = ["DefiLlama", Q.defillama.url]; add("Signs transactions with", f.txSignatures ?? J(f.signsWith), ...S); add("Validators sign with", f.validatorSignatures, ...S); add("Public keys exposed", f.exposedDetail ?? f.keyExposure, ...S); add("New keys without moving funds", f.rotateDetail ?? f.rotateInPlace, ...S); add("Usable today", f.usableToday ?? f.pqUsable, ...S); add("Schemes in play", J(f.schemes), ...S); }
  if (a) { const S = ["Alchemy", Q.alchemy.url]; if (!f) { add("Signs with today", J(a.signsWith), ...S); add("Public keys exposed", a.keyExposure, ...S); add("New keys without moving funds", a.rotation, ...S); } add("Where it stands", a.progress, ...S); add("Latest change", a.changed, ...S); if (a.nextMilestone) add("Next milestone", `${a.nextMilestone.name}, ${a.nextMilestone.timing}`, ...S); if (a.target) add("Target", [a.target.timing, a.target.scope].filter(Boolean).join(", "), ...S); }
  if (m) { add("Own statement", m.headline, "postAIstatus", "https://postaistatus.com/"); if (m.next) add("Still to come", m.next, "postAIstatus", "https://postaistatus.com/"); }
  if (p) add("Readiness score", `${p.composite} of 100, ${lower(p.stageLabel)}`, "Post-Quantum Index", p.url ?? Q.pqi.url);
  if (h) o.push(["Ordinary hacks", `${link(plural(h.n, "incident"), `${U.hacks}?e=${encodeURIComponent(e.id)}`)} since ${date(Q.hacks.since)}, ${money(h.usd)} reported lost. None was a quantum attack.`, link("DefiLlama hacks", Q.hacks.url ?? "https://defillama.com/hacks")]);
  if (!o.length) return "";
  const more = p ? fold("The Post-Quantum Index file on it", pqiMore(p)) : "";
  return sec("trackers", "What other trackers record", `<p class="lede">Context from outside, with a source for each fact. None of it sets the grade.</p>${facts(["Fact", "What it says", "Source"], o)}${more}`);
};
const pqiMore = (p) => {
  const li = (a) => `<ul>${a.join("")}</ul>`, ul = (t, xs, fn) => (xs?.length ? `<h3>${t}</h3>${li(xs.map((x) => `<li>${fn(x)}</li>`))}` : ""), us = (v) => esc(String(v ?? "").replace(/_/g, " "));
  const bars = [["roadmap_governance", "Roadmap and governance"], ["protocol_research", "Protocol research"], ["account_migration", "Account migration"], ["code_velocity", "Code velocity"], ["execution_delivery", "Execution delivery"]];
  return `<p>${esc(p.badge ?? "")}</p>${p.exposedSupply ? `<p>${esc(p.exposedSupply)}</p>` : ""}<p>${bars.map(([k, l]) => `${l} ${p.scores[k]}`).join(", ")}, each out of 100.</p>
${ul("Strengths", p.strengths, (x) => esc(x))}${ul("Critical gaps", p.gaps, (x) => esc(x))}${ul("Milestones", p.milestones, (m) => `${link(esc(m.title), m.url)} <small>${esc(m.when ?? "")}, ${us(m.status)}</small>`)}${ul("Proposals", p.proposals, (x) => `${link(esc(`${x.id}, ${x.title}`), x.url)} <small>${us(x.status)}</small>`)}${ul("Repositories", p.repos, (x) => `${link(esc(x.name), x.url)} <small>${us(x.status)}</small>`)}${ul("Teams", p.initiatives, (x) => `${link(esc(x.name), x.url)} <small>${esc(x.org ?? "")}</small>`)}${ul("Documents it cites", p.sources, (x) => `${link(esc(x.title), x.url)} <small>${esc(x.date ?? "")}</small>`)}
<p>From ${link(esc(Q.pqi.source), Q.pqi.url)}, data of ${esc(Q.pqi.generatedAt)}. Its scale differs from the stages here.</p>`;
};
const standsOn = (e) => {
  const C = (e.chains ?? []).map((c) => ({ ...RBY.get(c.id), share: c.share })).filter((c) => c.id);
  if (!C.length) return "";
  const top = Math.max(...C.map((c) => c.loss)), tie = C.filter((c) => c.loss >= top - 1e-9), up = C.filter((c) => c.loss < top - 1e-9), i = e.issuer && RBY.get(e.issuer.id), n = esc(e.name);
  const products = e.perp?.products?.length > 1 ? facts(["Product", "Chains", "Open interest"], e.perp.products.map((x) => [esc(x.name), esc(x.chains.join(", ")), money(x.openInterestUsd)])) : "";
  return sec("chains", e.sector === "asset" ? `Where ${n} lives` : `What ${n} runs on`, `<div class="split"><div><p class="lede">${n} ${e.sector === "asset" ? `has at least 5% of its supply on ${C.length === 1 ? "one tracked chain" : `each of ${word(C.length).toLowerCase()} tracked chains`}` : `runs on ${C.length === 1 ? "one tracked chain" : `${word(C.length).toLowerCase()} tracked chains`}`} and takes the grade of the weakest. ${list(tie.map((c) => esc(c.name)))} ${tie.length === 1 ? "holds" : "hold"} it at stage ${tie[0].stage}.${up.length ? ` ${list(up.map((c) => esc(c.name)))} ${up.length === 1 ? "stands" : "stand"} higher.` : ""}</p>${i ? `<p>Its issuer, ${link(esc(i.name), V.href(i), "ul")}, stands at stage ${i.stage} with a ${esc(i.grade)}. Issuer keys are shown here and never scored.</p>` : ""}${e.sector === "perp_dex" ? "<p>A venue also holds keys outside its chain, such as API and session keys, withdrawal signers and bridge keys. They are not scored.</p>" : ""}</div>${smallLadder(C)}</div>${products}`);
};
const leaning = (e) => {
  if (e.sector !== "chain") {
    const is = Q.entities.filter((a) => a.issuer?.id === e.id).map((a) => RBY.get(a.id)).sort(byValue);
    return is.length ? sec("issues", `What ${esc(e.name)} issues`, `<p class="lede">Each coin takes the grade of the weakest chain it lives on, whatever its issuer does.</p>${leanList(is.map((r) => [r, r.value]))}`) : "";
  }
  const on = Q.entities.filter((a) => V.FOLLOWS[a.sector] && (a.chains ?? []).some((c) => c.id === e.id)).map((a) => { const sh = a.chains.find((c) => c.id === e.id).share; return [RBY.get(a.id), (a.market?.value ?? 0) * (sh ?? 1), a]; }).sort((a, b) => b[1] - a[1]);
  if (!on.length) return "";
  const D = on.slice(0, 16), same = on.filter(([, , a]) => a.worstChainId === e.id || a.qel.baseline <= e.qel.baseline + 1e-9), low = D.filter(([, , a]) => a.qel.baseline > e.qel.baseline + 1e-9), as = on.filter(([r]) => r.sector === "asset"), ps = on.length - as.length, st = sum(as.map((x) => x[1]));
  const what = list([as.length ? plural(as.length, "stablecoin") : "", ps ? plural(ps, "perp DEX", "perp DEXs") : ""].filter(Boolean));
  return sec("stands", `What stands on ${esc(e.name)}`, `<p class="lede">${what} ${on.length === 1 ? "lives" : "live"} on it${st ? `, with <span class="nb">${usd(st)}</span> of stablecoin supply` : ""}. ${same.length === on.length ? `${on.length === 1 ? "It carries" : "All carry"} its grade, so ${on.length === 1 ? "it climbs" : "they climb"} when it climbs.` : `${int(same.length)} ${same.length === 1 ? "carries" : "carry"} its grade.${low.length ? ` ${some(low.map((x) => x[0]), 4)} ${low.length === 1 ? "is" : "are"} held lower by a weaker chain.` : ""}`}</p>${leanList(D)}${on.length > D.length ? `<p class="dim after">The ${int(D.length)} largest here are shown, of ${int(on.length)}.</p>` : ""}`);
};
const leanList = (xs) => `<ul class="lean">${xs.map(([r, v]) => `<li><a href="${V.href(r)}">${V.mark(r)}<span>${esc(r.name)}</span></a>${V.grade(r)}<small>${usd(v)}</small></li>`).join("")}</ul>`;
const ethPlan = (e) => {
  const P = Q.ethpq;
  if (!P || e.id !== "ethereum") return "";
  return sec("plan", `The Foundation’s plan, layer by layer`, `<p class="lede">The Foundation’s plan page shows ${esc(P.target)} as the target for a post-quantum Ethereum, a date given by Ethlabs. The upgrades themselves have no confirmed mainnet date. The plan supports the stage here and does not raise it until a path is live on mainnet.</p>
${facts(["Layer", "Today", "Plan"], P.layers.map((l) => [esc(l.layer), esc(l.today), nb(esc(l.plan))]))}
${fold("The test networks", `<ul>${P.devnets.map((d) => `<li><b>${esc(d.name)}</b> ${nb(esc(d.text))}</li>`).join("")}</ul>`)}${fold("What it means for users", `<p>${nb(esc(P.users))}</p><p>Copied by hand from ${link(esc(P.source), P.url)} on ${when(P.checked)}.</p>`)}`);
};
const btcExposed = (e) => {
  const b = Q.defillama?.bitcoinExposed;
  if (e.id !== "bitcoin" || !b) return "";
  const T = { reused: ["Reused addresses", "The key went on chain with an earlier spend from the same address."], p2pk: ["Pay to public key", "The oldest outputs, which carry the key itself."], taproot: ["Taproot", "The output carries a key by design."], other: ["Other", "Bare multisig and similar outputs."] };
  return sec("exposed", `${pct(b.share)} of all bitcoin already shows its public key`, `<p class="lede">Only coins whose public key is on chain can be taken by a quantum computer at leisure. That is about ${usd(b.usd)} today, and this share is the exposed share used in the grade.</p>${facts(["Where the key shows", "Why", "Share of supply"], Object.entries(b.byType).map(([k, v]) => [T[k]?.[0] ?? esc(k), T[k]?.[1] ?? "", v <= 0.001 ? "Under 0.1%" : pct(v)]), "num3")}<p class="dim after">Measured by ${link("DefiLlama", Q.defillama.url, "ul")}, ${when(b.asOf ?? "2026-12-08")}.</p>`);
};
const howGraded = (e) => {
  const S = e.sensitivity ?? {}, z = { e0: "e0", e0Institution: "e0", yearsPerStage: "yearsPerStage", halfLifeYears: "halfLifeYears", dormant: "dormant" };
  const val = (i) => (/^e0|dormant/.test(i.param) ? pct(i.value) : /Factor/.test(i.param) ? `${i.value} times` : `${i.value} years`);
  const rows = [["early", "gradeFineEarly"], ["baseline", "gradeFine"], ["late", "gradeFineLate"]].map(([k, g]) => [`${{ early: "Early", baseline: "Baseline", late: "Late" }[k]}`, String(yr(A[k])), pct(e.qel[k]), esc(e[g])]);
  return `<p>The loss is the exposed share, averaged over the arrival dates. Exposure stays at its starting share until a post-quantum path is live, then halves every ${e.params.halfLifeYears.toFixed(2)} years. ${link("The full method", U.method)}.</p>
${facts(["Arrival", "Median year", "Expected loss", "Grade"], rows, "num34")}
${facts(["Input", "Value and basis", "Loss across its range"], (e.inputs ?? []).map((i) => { const r = S[z[i.param]]; return [`${esc(i.label)}<small>${esc(i.kind)}</small>`, `<b>${val(i)}</b> ${nb(esc(i.basis))}`, r ? `${pct(r[0])} to ${pct(r[1])}` : "Not varied"]; }))}`;
};
const LIVE = { "upbit-dunamu": "Upbit", hashkey: "HashKey Exchange", osl: "OSL Exchange" };
const liveSlot = (e) => {
  const d = e.sector === "chain" && e.llama ? { kind: "chain", key: e.llama } : e.feed?.startsWith("stable:") ? { kind: "stable", key: e.feed.slice(7) } : e.sector === "crypto_firm" ? { kind: "cex", key: LIVE[e.id] ?? e.name } : null;
  return d ? `<section class="sec" id="live" data-kind="${d.kind}" data-key="${esc(d.key)}" hidden></section>` : "";
};
const entityHTML = (id) => {
  const e = Q.byId.get(id); if (!e) return missingHTML();
  const me = !isDefault(e), n = esc(e.name), r = e.review, side = timelineOf(e), s0 = placed(e), loss = lossLine(e);
  const crumb = `<nav class="crumb" aria-label="Breadcrumb"><a href="${U.home}">Grades</a><a href="${U.sector(e.sector)}">${esc(SECTOR[e.sector])}</a><span aria-current="page">${n}</span></nav>`;
  const why = me ? `<p class="lede">${nb(esc(dated(e.stageBasis ?? "")))}</p>${sourceList(e.sources)}` : r ? `<p class="lede">${nb(esc(dated(r.note)))}</p><p>Checked on ${when(r.checked)}. A published plan, a pilot or a rollout would raise the stage.</p>${r.leads?.length ? `<h3>What we read</h3>${sourceList(r.leads)}` : ""}` : `<p class="lede">${nb(esc(dated(e.stageBasis ?? "")))}</p>`;
  const needs = `<h3>What the next stage needs</h3><p>${esc(cap(V.NEED[V.kindOf(e.sector)][Math.min(5, e.stage + 1)] ?? ""))}. ${me ? "" : "A link to a document like that is enough to move it."}</p>`;
  const X = { params: { e0: e.params.e0, availYears: e.params.availYears, halfLifeYears: e.params.halfLifeYears, dormant: e.params.dormant }, loss: e.qel, grades: { early: e.gradeFineEarly, baseline: e.gradeFine, late: e.gradeFineLate }, live: e.stage < 3 ? Math.floor(e.pathLiveYear) : null, solid: me };
  return `<article class="ent">${crumb}<div class="hd"><h1>${nb(esc(verdict(e)))}</h1><p class="lede">${nb(esc(me ? `${s0} ${loss}` : `${s0} ${NO_FINDING}`))}</p>${idLine(e)}</div>
<div class="lad">${bigGrade(e)}${climb(e)}</div>
${sec("why", me ? `Why stage ${e.stage}` : r ? "What we checked" : "What is on file", `<div class="split"><div>${why}</div><div>${side || needs}</div></div>`)}
${btcExposed(e)}${ethPlan(e)}
${sec("exposure", "Its exposure against the odds of arrival", `<div data-exposure>${V.exposure(X, A)}</div><script type="application/json" id="x">${JSON.stringify({ x: X, A })}</script>`)}
${standsOn(e)}${leaning(e)}${liveSlot(e)}${trackerFacts(e)}
${sec("cite", "The grade and how to cite it", `<div class="cite"><p data-cite>${esc(cite(e))}</p><button type="button" data-copy>Copy the citation</button></div>${fold("How this grade is calculated", howGraded(e))}`)}</article>`;
};
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

/* ------------------------------------------------------------ changes, deadlines, roadmap */
const changesHTML = () => {
  const L = (ctx.L?.rows ?? Q.changes ?? []), m = new Map();
  L.forEach((c) => { const k = c.date.slice(0, 7); m.set(k, [...(m.get(k) ?? []), c]); });
  const ups = L.filter((c) => c.kind === "stage" && c.to > c.from).length, downs = L.filter((c) => c.kind === "stage" && c.to < c.from).length;
  return `${head("Every move, with the document behind it", `${int(L.length)} entries since the first grades. ${int(ups)} moves up the ladder and ${int(downs)} down. Market values move all day and are not logged. ${link("Follow the feed", "/feed.xml", "ul")}.`)}
${[...m].map(([k, xs]) => sec(`m-${k}`, date(k), `<ol class="chg full">${xs.map((c) => changeRow(c, true)).join("")}</ol>`)).join("\n")}`;
};
const STATUS = { binding: "Binding", guidance: "Guidance", proposal: "Proposal" };
const deadlinesHTML = () => {
  const D = deadlineRows(), bind = D.filter((d) => d.status === "binding"), y = (d) => String(d.date).slice(0, 4);
  const lab = (d) => (/^\d{4}-\d\d(-\d\d)?$/.test(d) ? when(d) : esc(String(d).replace(/^(\d{4})-(.+)$/, "$2 $1")));
  return `${head("When finance has to move to post-quantum cryptography", nb(esc(Q.deadlines.lead ?? `${plural(D.length, "date")} set by governments, regulators and industry bodies, ${bind.length} of them binding. Each one links to the document that sets it.`)))}
${sec("dates", `The dates, from ${y(D[0])} to ${y(D[D.length - 1])}`, facts(["Date", "Who", "What has to happen", "Force"], D.map((d) => [lab(d.date), esc(d.who), `${nb(esc(d.text))} ${link("Document", d.url)}`, STATUS[d.status]]), "dates"))}
${sec("odds", `The odds by then, from ${odds(2030)} by the end of 2030 to ${odds(2035)} by 2035`, V.odds(A, { dates: oddsDates() }))}
${Q.deadlines.qa?.length ? sec("questions", "Common questions", questions(Q.deadlines.qa)) : ""}`;
};
const RST = { live: "Live", in_progress: "In progress", planned: "Planned", research: "Research", no_public_plan: "No public plan", not_established: "Unconfirmed" };
const roadRow = (r) => {
  const e = r.entity && RBY.get(r.entity);
  return `<details class="rrow" data-status="${esc(r.status)}"><summary><span class="rn">${e ? V.mark(e) : '<i class="ring" aria-hidden="true"></i>'}<b>${esc(r.name)}</b></span><span class="rh">${nb(esc(r.headline))}</span><span class="rd">${esc(r.dateLabel ?? "No date")}</span><span class="rs">${RST[r.status] ?? esc(r.status)}</span></summary><div><p>${nb(esc(r.now))}</p>${r.next ? `<p><b>${r.kind === "chain" ? "Still missing" : "Next"}</b> ${nb(esc(r.next))}</p>` : ""}${r.protects ? `<p><b>Covers</b> ${esc(lower(r.protects))}${r.control ? `. <b>Who can stop it</b> ${esc(lower(r.control))}` : ""}</p>` : ""}<p class="ls">${(r.links ?? []).map((l) => link(esc(l.title), l.url)).join(" ")}${e ? ` ${link(`${esc(e.name)} on PQAI`, V.href(e))}` : ""}</p></div></details>`;
};
const rmbodyHTML = (tab) => {
  const rows = Q.tracker.rows.filter((r) => r.kind === tab), rank = (r) => (r.status === "live" ? 0 : r.date ? 1 : 2);
  rows.sort((a, b) => rank(a) - rank(b) || (a.date ?? "9").localeCompare(b.date ?? "9") || a.name.localeCompare(b.name));
  return `<div class="rows" data-tab="${tab}"${tab === "chain" ? "" : " hidden"}>${rows.map(roadRow).join("")}</div>`;
};
const readyStats = () => {
  const ch = Q.entities.filter((e) => e.sector === "chain"), n = ch.length, doc = ch.filter((e) => !isDefault(e) && e.stage >= 1), live = ch.filter((e) => !isDefault(e) && e.stage >= 3);
  const capOf = (e) => (e.market?.kind === "cap" ? e.market.value : 0), tot = sum(ch.map(capOf)), liv = sum(live.map(capOf));
  return `<dl class="nums"><div><dt>Chains with a documented plan</dt><dd>${int(doc.length)} <small>of ${int(n)}</small></dd></div><div><dt>Chains with <span class="nb">post-quantum</span> signing live</dt><dd>${int(live.length)} <small>${esc(some(live.map((e) => RBY.get(e.id)), 9))}</small></dd></div><div><dt>Their share of chain market value</dt><dd>${pct(tot ? liv / tot : 0)} <small>${money(liv)} of ${money(tot)}</small></dd></div></dl>
${fold("How these counts are made", "<p>A documented plan is any chain at stage 1 or later on a public document. A chain at the default does not count. Signing live means stage 3 or later, where people can authorize real transactions with a post-quantum signature. A testnet or a signature check inside a contract does not count. The value share adds the market value of those chains and divides it by the market value of every chain with a token. It measures what is on offer, not how much has moved.</p>")}`;
};
/* Our own dated events, each read on the page it links to. */
const dateKind = (e) => (e.sector === "chain" ? "chain" : "firm");
const dateRow = (x) => `<li data-k="${dateKind(x.e)}"><a class="rn" href="${V.href(RBY.get(x.e.id))}">${V.mark(RBY.get(x.e.id))}<b>${esc(x.e.name)}</b></a><span class="rh">${link(nb(esc(x.text.replace(/\.$/, ""))), x.url)}</span><span class="rd">${spanLabel(x.date)}</span></li>`;
const dateList = (xs) => `<ol class="dates">${xs.map(dateRow).join("")}</ol>`;
/* Near months stand alone. Later dates and loose ones share the half year or year they fall in. */
const periodOf = (d) => {
  const [a, b] = span(d), y = b.slice(0, 4), ny = +NOW.slice(0, 4), far = (+y - ny) * 12 + +b.slice(5, 7) - +NOW.slice(5, 7);
  if (+y > ny + 1) return `${ny + 2} and later`;
  if (/^\d{4}$/.test(d)) return `During ${y}, no month given`;
  if (/Q|H/.test(d) && far <= 3) return `By the end of ${date(b.slice(0, 7))}, no month given`;
  if (a.slice(0, 7) === b.slice(0, 7) && far <= 3) return date(b.slice(0, 7));
  return `By the end of ${+b.slice(5, 7) <= 6 ? "June" : "December"} ${y}`;
};
const aheadHTML = (rows) => {
  const m = new Map(); rows.forEach((x) => { const k = periodOf(x.date); m.set(k, [...(m.get(k) ?? []), x]); });
  // The whole year without a month reads after the last dated half, and far years come last.
  const order = [...m].sort((a, b) => (/^\d{4} and/.test(a[0]) - /^\d{4} and/.test(b[0])) || Math.max(...a[1].map((x) => +span(x.date)[1].replace(/-/g, ""))) - Math.max(...b[1].map((x) => +span(x.date)[1].replace(/-/g, ""))) || a[0].startsWith("During") - b[0].startsWith("During"));
  return order.map(([k, xs], n) => `<details class="fold per"${n < 3 ? " open" : ""}><summary><span>${k} <small>${xs.length}</small></span></summary>${dateList(xs)}</details>`).join("");
};
const roadmapHTML = () => {
  const T = Q.tracker, P = Q.pqi, nl = (k) => T.rows.filter((r) => r.kind === k).length;
  const D = aheadRows(), L = liveRows(), M = missedRows(), nk = (k) => D.filter((x) => dateKind(x.e) === k).length, who = new Set(D.map((x) => x.e.id)).size;
  const back = new Date(Date.parse(`${NOW}T00:00:00Z`) - 30 * 864e5).toISOString().slice(0, 10), fresh = L.filter((x) => span(x.date)[0] >= back).length;
  const lim = new Date(Date.UTC(+NOW.slice(0, 4), +NOW.slice(5, 7) + 3, 0)).toISOString().slice(0, 10), near = D.filter((x) => span(x.date)[1] <= lim).length;
  return `${head("What the teams say is coming, and when", `${int(D.length)} dates that ${int(who)} chains, firms and banks have set for themselves, each read on the page it links to. A date is a promise, so it never changes a grade.`)}
${D.length ? sec("next", near > 1 ? `${word(near)} dates fall before the end of ${date(lim.slice(0, 7))}` : "The dates ahead, nearest first", `<div class="ctl"><div class="seg" id="dtabs" role="group" aria-label="Whose dates"><span>Show</span><button type="button" data-k="" aria-pressed="true">Everyone <small>${D.length}</small></button><button type="button" data-k="chain" aria-pressed="false">Chains <small>${nk("chain")}</small></button><button type="button" data-k="firm" aria-pressed="false">Firms and banks <small>${nk("firm")}</small></button></div></div><div id="dbody">${aheadHTML(D)}</div>`) : ""}
${M.length ? sec("passed", "These dates have passed, and the result is not on file yet", dateList(M)) : ""}
${L.length ? sec("live", fresh > 1 ? `What has gone live, ${int(fresh)} entries from the last 30 days` : "What has gone live, latest first", `${dateList(L.slice(0, Math.max(10, Math.min(fresh, 20))))}${L.length > Math.max(10, Math.min(fresh, 20)) ? `<details class="fold"><summary>Earlier launches</summary>${dateList(L.slice(Math.max(10, Math.min(fresh, 20))))}</details>` : ""}`) : ""}
${sec("ready", "Where the chains stand today", readyStats())}
${T ? sec("plans", "What postAIstatus.com records", `<p class="lede">A second view, collected by another tracker. It also covers browsers, clouds and wallets that we do not grade.</p><div class="ctl"><div class="seg" id="rmtabs" role="group" aria-label="Which roadmaps"><span>Show</span><button type="button" data-t="chain" aria-pressed="true">Chains <small>${nl("chain")}</small></button><button type="button" data-t="infra" aria-pressed="false">Wallets, custody and infrastructure <small>${nl("infra")}</small></button></div></div><div id="rmbody">${rmbodyHTML("chain")}${rmbodyHTML("infra")}</div><p class="dim after">Data from ${link(esc(T.source), T.url, "ul")} under ${esc(T.license)}, checked ${when(T.checked)}.</p>`) : ""}
${P?.timeline?.length ? sec("industry", "How the field got here", `<dl class="when wide">${P.timeline.map((x) => `<div><dt>${/^\d{4}/.test(x.date ?? "") ? when(x.date) : esc(x.date ?? "No date")}</dt><dd>${link(esc(x.title), x.url)}${x.impact ? `<small>${esc(x.impact)}</small>` : ""}</dd></div>`).join("")}</dl>`) + sec("reports", "Reports and other trackers", `<dl class="when wide">${P.trackers.map((x) => `<div><dt>${/^\d{4}/.test(x.date ?? "") ? when(x.date) : esc(x.date ?? "No date")}</dt><dd>${link(esc(x.title), x.url)}<small>${[x.org, x.findings].filter(Boolean).map(esc).join(". ")}</small></dd></div>`).join("")}</dl><p class="dim after">Both lists come from the ${link(esc(P.source), P.url, "ul")}, data of ${esc(P.generatedAt)}.</p>`) : ""}`;
};

/* ------------------------------------------------------------ method */
const faq = () => {
  const s = Q.summary, n = Q.entities.length, { live, opt, full } = statsOf("chain");
  return [
    ["What is PQAI?", `PQAI grades quantum readiness for finance and crypto. It tracks ${int(n)} banks, payment networks, market operators, central banks, crypto firms, stablecoins, trading venues and blockchains. ${int(s.own + s.stack)} rest on public documents about themselves, ${int(s.follow)} take the grade of the chain they live on, and ${int(s.default)} are held at a marked default because nothing public was found. It is made by uddalak.xyz.`],
    ["How is a quantum readiness grade calculated?", `A grade bands quantum expected loss, the share of value still exposed when a quantum computer can break today's signatures. The share is averaged over arrival dates from a curve fitted to the Global Risk Institute 2025 expert survey, with a median of ${A.baseline.toFixed(1)} years. Exposure stays at its starting level until a post-quantum path is live, then decays. Bands run A under 1%, B 1 to 5%, C 5 to 15%, D 15 to 35% and E 35% or more.`],
    ["What does a C grade mean?", "A C means 5 to 15% of value would still be exposed when a quantum computer can break today's signatures, averaged over the arrival dates in the model. It does not forecast a loss. Most names are C because few have a post-quantum path live. Each band splits in thirds, so C1 is the lowest loss in C and C3 the highest."],
    ["What does a default grade mean?", "Where no public document on a name's own migration was found, PQAI holds it at stage 0 and marks it default, which grades C3. A default is not a finding that no programme exists. It means nothing public was found."],
    ["Which blockchains have a post-quantum path live today?", live.length ? `${full.length ? `${list(full.map((r) => r.name))} ${full.length === 1 ? "accepts" : "accept"} only post-quantum signatures. ` : ""}${list(opt.map((r) => r.name))} let accounts opt in to them on mainnet as of ${date(NOW)}. Most other chains are at stage 0 or 1, with drafts, testnets or roadmaps.` : "No chain has a post-quantum path on mainnet yet."],
    ["Can a quantum computer break bitcoin today?", "No. The best public estimate, from Google's quantum team in March 2026, needs up to 1,200 error-corrected logical qubits, and no machine of that size has been reported. The risk is real for the coming decade, and the sound response is to migrate on a schedule."],
    ["How often is PQAI updated?", "Market values and chain data refresh from public feeds, and the grades rebuild every six hours. A stage changes only when a public document has been read and linked. The Changes page logs every move with its reason."],
    ["How do I get the data or cite it?", `Read the free JSON API under /api/v1 or connect an MCP client to /api/mcp. No key is needed. Cite the entity page with the grade, the model version and the data date, for example ${cite(Q.byId.get("ethereum") ?? Q.entities[0])}`],
  ];
};
const methodHTML = () => {
  const P = Q.parameters, sc = Q.scenarios, n = (id) => Q.sectors.find((s) => s.id === id)?.count ?? 0, firms = ["bank", "payments", "market_infra", "central_bank", "crypto_firm"].reduce((t, s) => t + n(s), 0), S = Q.summary;
  const range = (b, i) => (i === 0 ? "Under 1%" : b.below == null ? "35% or more" : `${Q.gradeBands[i - 1].below * 100} to ${b.below * 100}%`);
  const inBand = (g) => Q.entities.filter((e) => e.grade === g).length;
  return `${head("How the grades work", "A grade says how much of a name’s value would still be exposed on the day a quantum computer can break today’s signatures. Two things set it: how far the name has moved, and how likely the machine is by then.")}
${sec("stages", "Six stages, read from public documents", `<p class="lede">The stage is the one judgement in the grade. It moves only when a public document has been read and linked, and borderline cases take the lower stage.</p>${facts(["Stage", "A blockchain", "A bank or a firm"], Q.stageScale.map((t, i) => [`<b class="sn">${i}</b> ${V.STAGE[i]}`, esc(t), esc(Q.institutionStageScale[i])]), "stagetab")}`)}
${sec("model", "From a stage to a loss", `<div class="two"><p class="lede">Exposure stays at its starting share until a post-quantum path is live, then halves every ${P.halfLifeYears.value} years. A name at stage 1 is assumed to need ${(2 * P.yearsPerStage.value).toFixed(1)} years to go live. Expected loss is the exposed share averaged over the arrival dates.</p><div><p>Arrival is a lognormal curve. The baseline median is ${sc.baseline.medianYears.toFixed(1)} years, fitted to the Global Risk Institute 2025 expert survey. Early uses a 2030 median and late a 2042 median, with the same spread.</p><p>Where keys can rotate without moving funds, exposure falls faster. Bitcoin has a measured starting share, because only coins with a public key on chain are exposed. Every other name starts at 100%.</p></div></div>
${facts(["Grade", "Expected loss", "Names today"], Q.gradeBands.map((b, i) => [`<b class="g ${V.tone(b.grade)}">${b.grade}</b>`, range(b, i), int(inBand(b.grade))]), "num3")}<p class="dim after">Each band splits in thirds, so B1 is the lowest loss in B and C3 the highest in C.</p>`)}
${sec("evidence", "What counts as evidence", `${facts(["Mark", "What it means", "Names"], [["Own document", "The stage rests on the name’s own or an official published document.", int(S.own - Q.entities.filter((e) => e.stageStatus === "secondary" && !V.FOLLOWS[e.sector]).length)], ["Secondary report", "The stage rests on secondary reporting, and a primary link is pending.", int(Q.entities.filter((e) => e.stageStatus === "secondary" && !V.FOLLOWS[e.sector]).length)], ["Plan of its stack", "The stage comes from the published plan of the software the chain is built on.", int(S.stack)], ["Follows its chain", "A stablecoin or a trading venue takes the grade of its weakest tracked chain.", int(S.follow)], ["Default", "Nothing public was found, so the name is held at stage 0. That is a rule of the model and not a finding about the name.", int(S.default)]], "num3")}<p class="dim after">Joint letters, alliances, risk factors in annual reports, research papers and advice to others are noted on a page and do not raise a stage. Quantum key distribution is not counted, because it does not replace signatures.</p>`)}
${sec("inputs", "Every input, its source and its limits", `<p class="lede">Structural follows from how the system works. Measured comes from dated data. Proxy is measured on something similar. Assumption is stated and not measured.</p>
${facts(["Input", "Value", "Basis and limits"], Object.values(P).map((p) => [`${esc(p.label)}<small>${esc(p.kind)}</small>`, `<b>${p.value}</b>${p.range ? `<small>${p.range[0]} to ${p.range[1]}</small>` : ""}`, `<p>${nb(esc(p.basis))}</p><p class="dim">${nb(esc(p.limits))}</p><p class="ls">${(p.sources ?? []).map((s) => link(esc(s.title), s.url)).join(" ")}</p>`]), "inputs")}
${fold("The upgrades behind the years per stage", facts(["Change", "Drafted", "Live", "Years"], P.yearsPerStage.dataset.map((d) => [esc(d.item), esc(d.created), esc(d.activated), d.years.toFixed(2)]), "num34"))}`)}
${sec("coverage", "Who is on the list, and where the numbers come from", `<div class="two"><div><p>The ${int(n("chain"))} blockchains are the ones DefiLlama tracks, with a few added by hand. The ${int(n("asset"))} stablecoins are the largest in US dollars, each tracked on every chain that holds 5% or more of its supply. The ${int(n("perp_dex"))} perp DEXs are the venues with at least $1M of open interest.</p><p>The ${int(firms)} institutions are listed by name from public registers of large banks, payment networks, exchanges, central banks and crypto firms. A listing is not a finding.</p></div><div><p>Market values come from DefiLlama, CoinGecko and companiesmarketcap.com and refresh with each build, every six hours. Entity pages also read live figures from DefiLlama in the browser. No feed ever moves a stage.</p><p>The hacks database, the roadmaps, the Alchemy and DefiLlama readiness tables and the Post-Quantum Index are shown for context. A chain with no primary document takes its DefiLlama status as a secondary stage.</p></div></div>`)}
${sec("limits", "What the grade does not see", `<div class="two"><p class="lede">The pace per stage rests on three Ethereum upgrades and is applied to everyone. The half-life is measured on Bitcoin’s move to SegWit. The share that never moves is assumed to be zero.</p><div><p>Oracle signers, issuer keys, bridge keys and administrator keys are not scored. For institutions the starting share is an assumption, so their grades are indicative and say nothing about internal systems.</p><p>No name pays for a grade or for a change to one. Pages can be read by software through the ${link("API and MCP server", U.agents, "ul")}.</p></div></div>`)}
${sec("questions", "Questions", `<div class="folds">${faq().map(([q, a]) => fold(esc(q), `<p>${nb(linkify(a))}</p>`)).join("")}</div>`)}`;
};

/* ------------------------------------------------------------ hacks database (DefiLlama), the browser only filters rows */
const groupBy = (xs, key) => {
  const m = new Map();
  for (const x of xs) { const k = key(x), g = m.get(k) ?? { n: 0, usd: 0, top: null }; g.n++; g.usd += x.amountUsd ?? 0; if (!g.top || (x.amountUsd ?? 0) > (g.top.amountUsd ?? 0)) g.top = x; m.set(k, g); }
  return m;
};
const shortDate = (iso) => date(iso).replace(/^(\d+) (\w{3})\w*/, "$1 $2");
const hackRow = (x) => {
  const H = ctx.H, ents = (Q.hacks?.links?.[x.id] ?? []).map((id) => Q.byId.get(id)).filter(Boolean);
  const chains = x.chains.length ? x.chains.slice(0, 3).join(", ") + (x.chains.length > 3 ? ` and ${x.chains.length - 3} more` : "") : "Not stated";
  return `<details class="hrow" data-c="${esc(x.classification ?? "")}"${ents.length ? ` data-e="${esc(ents.map((e) => e.id).join(" "))}"` : ""}${x.ai ? ' data-ai="1"' : ""}><summary><span class="hn"><b>${esc(x.name)}</b><small>${esc(x.technique ?? x.classification ?? "Unclassified")}</small></span><span class="hc">${esc(chains)}</span><time class="hd8" datetime="${x.date}">${shortDate(x.date)}</time><span class="ha">${x.amountUsd == null ? "Not stated" : money(x.amountUsd)}</span></summary><div>${x.description ? `<p>${esc(x.description)}</p>` : ""}<p><b>Type</b> ${esc(x.classification ?? "Unclassified")}${x.target ? `, ${esc(x.target)}` : ""}${x.bridge ? ", bridge" : ""}${x.returnedUsd ? `. <b>Returned</b> ${money(x.returnedUsd)}` : ""}</p>${x.ai ? `<p><b>AI</b> ${esc(H.aiKinds[x.ai.kind] ?? x.ai.kind)}. ${esc(x.ai.note)}</p>` : ""}${ents.length ? `<p><b>Graded here</b> ${ents.map((e) => link(esc(e.name), U.entity(e.id))).join(", ")}</p>` : ""}</div></details>`;
};
const hacksHTML = () => {
  const H = ctx.H; if (!H) return head("Hacks database since AI", "The hacks database is not in this build.");
  const xs = H.incidents, tot = sum(xs.map((x) => x.amountUsd ?? 0)), last = xs.reduce((a, x) => (x.date > a ? x.date : a), H.since);
  const years = [...groupBy(xs, (x) => x.date.slice(0, 4))].sort((a, b) => b[0].localeCompare(a[0])), classes = [...groupBy(xs, (x) => x.classification ?? "Unclassified")].sort((a, b) => b[1].usd - a[1].usd), kc = classes.find(([k]) => k === "Key Compromise")?.[1];
  const ai = xs.filter((x) => x.ai), kinds = Object.keys(H.aiKinds).map((k) => [k, ai.filter((x) => x.ai.kind === k).length]).filter(([, n]) => n);
  const opts = (vals) => vals.map((v) => `<option value="${esc(v)}">${esc(v)}</option>`).join("");
  const bar = (g) => `<span class="sh"><i style="width:${((g.usd / classes[0][1].usd) * 100).toFixed(1)}%"></i></span>${((g.usd / tot) * 100).toFixed(1)}%`;
  return `${head("Hacks database since AI", `Every crypto hack and exploit DefiLlama has recorded since ${when(H.since)}, the day ChatGPT was released to the public. ${int(xs.length)} incidents and ${money(tot)} reported lost, through ${when(last)}. None was a quantum attack, and none changes a grade. <a class="ul" href="#every">Search every incident</a>.`)}
${sec("types", `${esc(classes[0][0])} took the most, ${money(classes[0][1].usd)}`, `${facts(["Attack, as DefiLlama classifies it", "Share of losses", "Reported lost", "Incidents"], classes.map(([k, g]) => [esc(k), bar(g), money(g.usd), int(g.n)]), "num34")}${kc ? `<p class="lede">${int(kc.n)} of these came from compromised keys, ${money(kc.usd)} in all. A capable quantum computer would add one more way to take a key, by working it out from the public key on chain. That exposure is what the grades here measure.</p>` : ""}`)}
${sec("ai", `${int(ai.length)} incidents mention AI`, `<p class="lede">${esc(cap(list(kinds.map(([k, n]) => `${n} ${String(H.aiKinds[k]).toLowerCase()}`))))}. ${esc(H.aiMethod)}</p>${facts(["Incident", "What AI had to do with it", "Reported lost", "Date"], ai.map((x) => [esc(x.name), `${esc(H.aiKinds[x.ai.kind] ?? x.ai.kind)}. ${esc(x.ai.note)}`, money(x.amountUsd), when(x.date)]), "num34")}<p class="dim after">Data from ${link("DefiLlama", H.url, "ul")}, synced ${when(H.syncedAt)}. Amounts are reported losses in US dollars at the time, before any recovery. AI kinds were reviewed here on ${when(H.aiReviewedAt)}.</p>`)}
${sec("years", "Year by year", `${facts(["Year", "Largest", "Reported lost", "Incidents"], years.map(([y, g]) => [y, `${esc(g.top.name)}, ${money(g.top.amountUsd)}`, money(g.usd), int(g.n)]), "num34")}<p class="dim after">${H.since.slice(0, 4)} counts from ${when(H.since)} only, and ${last.slice(0, 4)} runs to ${when(last)}.</p>`)}
${sec("every", "Every incident", `<div class="ctl hf"><label class="tf"><span class="vh">Search hacks</span><input type="search" id="hq" placeholder="Search by name, chain or attack"></label><label class="sel"><span>Attack</span><select id="hclass"><option value="">Any</option>${opts(classes.map(([k]) => k).sort())}</select></label><label class="sel"><span>Year</span><select id="hyear"><option value="">Any</option>${opts(years.map(([y]) => y))}</select></label><label class="ck"><input type="checkbox" id="hai"> Mentions AI</label><button type="button" id="hclear">Clear</button></div>
<p class="dim" id="hcount" role="status">${int(xs.length)} incidents, newest first. Open a row for DefiLlama’s account of what happened.</p><div class="rows" id="hlist">${xs.map(hackRow).join("")}</div>`)}`;
};

/* ------------------------------------------------------------ API and MCP */
const MCP_TOOLS = [
  ["search", "Finds names, sector rankings, pages and hacks from a name, ticker, country or question. Returns ids to fetch."],
  ["fetch", "The full text of one result, with its sources and a citation. A sector id gives the ranking of that sector."],
  ["get_grade", "One name's grade, expected loss by scenario, stage, what the grade rests on, sources and a line ready to cite."],
  ["list_entities", "Names ranked by readiness and filtered by sector, country, grade, evidence or stage."],
  ["compare_entities", "Two to ten names side by side."],
  ["get_method", "The model, its inputs with kinds and sources, the grade bands, and how many names have evidence."],
  ["get_roadmap", "Dates that chains, firms and banks have set for post-quantum steps, what has gone live, and roadmap rows from postAIstatus.com, CC BY 4.0."],
  ["search_hacks", "Crypto hacks since 30 November 2022 by name, chain, entity, type, date, size or AI mention."],
  ["hack_stats", "Hack counts and losses grouped by year, month, type, technique, chain or target."],
  ["recent_changes", "Stage, evidence, grade and list changes with the reason and document, by name, kind or date."],
];
const API_ROUTES = [
  ["/api/v1/index.json", "What is available, the data date and how to cite it"],
  ["/api/v1/entities.json", "Every entity with its grade, in compact form"],
  ["/api/v1/entities/{id}.json", "One entity in full, with evidence, sources and a citation"],
  ["/api/v1/search?q=ethereum", "Entities that match a name, symbol, country or question"],
  ["/api/v1/method.json", "Scenarios, parameters, bands and stage scales"],
  ["/api/v1/roadmap.json", "Dates ahead and launches with their sources, and postAIstatus.com rows with their license and credit"],
  ["/api/v1/hacks.json", "The hacks database with its source"],
  ["/api/v1/changes.json", "The change log"],
  ["/api/v1/openapi.json", "An OpenAPI description of all of the above"],
];
const agentsHTML = () => {
  const site = ctx.site, eth = Q.byId.get("ethereum"), code = (t) => `<code>${esc(t)}</code>`;
  return `${head("Ask PQAI from your assistant or your code", "The same grades, documents and dates as these pages, for software. It is free and needs no key.")}
${sec("mcp", "Connect an assistant", `<div class="cite"><p data-cite>${esc(site)}/api/mcp</p><button type="button" data-copy data-what="address">Copy the address</button></div><div class="two"><p class="lede">In Claude, open Settings, then Connectors, add a custom connector and paste the address. In ChatGPT, turn on developer mode and add it as a connector.</p><p>Any client that speaks MCP over streamable HTTP can use it. The search and fetch tools follow the shape ChatGPT expects for research.</p></div>${facts(["Tool", "What it returns"], MCP_TOOLS.map(([t, d]) => [code(t), esc(d)]), "two2")}`)}
${sec("api", "Read the JSON API", `<p class="lede">Plain HTTPS with open CORS. The files rebuild with the grades every six hours.</p>${facts(["Path", "What it returns"], API_ROUTES.map(([p, d]) => [/[{]/.test(p) ? code(p) : link(code(p), p), esc(d)]), "two2")}`)}
${sec("files", "Files for crawlers and models", facts(["File", "What it holds"], [[link("llms.txt", "/llms.txt"), "A short guide to the site for language models"], [link("llms-full.txt", "/llms-full.txt"), "Every grade and its evidence as plain text"], [link("feed.xml", "/feed.xml"), "Every move on the ladder, as a feed"], [link("sitemap.xml", "/sitemap.xml"), "Every page with the date it last changed"], ["Markdown", `Add .md to any page address, for example ${link("/e/ethereum.md", "/e/ethereum.md")}`]], "two2"))}
${sec("cite", "How to cite a grade", `<p class="lede">Name the entity, the grade, the model version and the data date, and link the page. Say when a grade is a default, because that means nothing public was found.</p>${eth ? `<p>${esc(cite(eth))}</p>` : ""}<p class="dim after">Roadmap rows come from postAIstatus.com under CC BY 4.0. Hacks come from DefiLlama. Market values come from DefiLlama and CoinGecko.</p>`)}`;
};

const missingHTML = () => `<div class="hd miss"><h1>Nothing stands at this address.</h1><p class="lede">The page may have moved. Search for a name, or go back to ${link("all the grades", U.home, "ul")}.</p>${V.find("q")}</div>`;

/* ------------------------------------------------------------ routes */
const parse = (p) => {
  const s = String(p || "/").replace(/[?#].*$/, "").replace(/\.html$/, "").replace(/^\/+|\/+$/g, ""), [a, b, c] = s.split("/");
  if (!a || (a === "index" && !b)) return { name: "home" };
  if ((a === "s" || a === "e") && b && !c) return { name: a === "s" ? "sector" : "entity", id: decodeURIComponent(b) };
  if (["deadlines", "roadmap", "changes", "method", "hacks", "agents", "research"].includes(a) && !b) return { name: a };
  return { name: "missing" };
};
const pathOf = (rt) => ({ home: U.home, sector: U.sector(rt.id), entity: U.entity(rt.id), deadlines: U.deadlines, roadmap: U.roadmap, changes: U.changes, method: U.method, hacks: U.hacks, agents: U.agents, research: U.research }[rt.name] ?? "/404");
const exists = (rt) => (rt.name === "entity" ? Q.byId.has(rt.id) : rt.name === "sector" ? SECTOR[rt.id] != null : rt.name === "deadlines" ? deadlineRows().length > 0 : rt.name !== "missing");
const render = (rt) => {
  if (!exists(rt)) return missingHTML();
  switch (rt.name) {
    case "home": return homeHTML();
    case "sector": return sectorHTML(rt.id);
    case "entity": return entityHTML(rt.id);
    case "deadlines": return deadlinesHTML();
    case "roadmap": return roadmapHTML();
    case "changes": return changesHTML();
    case "method": return methodHTML();
    case "hacks": return hacksHTML();
    case "agents": return agentsHTML();
    case "research": return ctx.P ? note(ctx.P, { esc, dateLabel: date }) : head("Research", "The research note is not in this build.");
    default: return missingHTML();
  }
};
const navOn = (rt) => (["deadlines", "method", "roadmap", "research"].includes(rt.name) ? rt.name : ["home", "sector", "entity"].includes(rt.name) ? "home" : "");
const clip = (parts, n) => { let o = ""; for (const p of parts) { if (o && o.length + p.length + 1 > n) break; o += (o ? " " : "") + p; } return o; };
const meta = (rt) => {
  const t = (title, description) => ({ title: `${title} · PQAI`, description });
  if (!exists(rt)) return t("Page not found", "There is no page at this address.");
  switch (rt.name) {
    case "home": { const s = Q.summary; return { title: "PQAI: quantum readiness grades for banks, coins and blockchains", description: `${int(s.entities)} banks, payment networks, central banks, crypto firms, stablecoins and blockchains, graded on how far each has moved to post-quantum keys. ${int(s.own + s.stack)} on public documents, the rest marked.` }; }
    case "sector": { const s = statsOf(rt.id), S = SEC[rt.id]; return t(S.title(s), clip([S.h1(s), ...S.lead(s).split(/(?<=\.)\s+/)], 200)); }
    case "entity": {
      const e = Q.byId.get(rt.id), d = isDefault(e), g = e.gradeFine;
      return t(inst(e) ? `${e.name} post-quantum readiness: ${d ? `no public plan ${e.review ? "found" : "on file"}` : `stage ${e.stage} of 5, grade ${g}`}` : `Is ${e.name} quantum safe? ${d ? `No public plan ${e.review ? "found" : "on file"}` : `Stage ${e.stage} of 5, grade ${g}`}`, clip([verdict(e), ...placed(e).split(/(?<=\.)\s+(?=[A-Z])/), restsOn(e)], 220));
    }
    case "deadlines": return t("Post-quantum deadlines for banks and finance", `${plural(deadlineRows().length, "date")} set by governments, regulators and industry bodies for moving to post-quantum cryptography, each with its document and whether it is binding.`);
    case "roadmap": return t("Post-quantum roadmaps and dates in crypto and finance", `${int(aheadRows().length)} dates that blockchains, custodians, exchanges and banks have set for post-quantum security, nearest first, each with its source, and what has already gone live.`);
    case "changes": return t("Changes to quantum readiness grades", "Every stage, evidence and grade change, with the date, the reason and the document behind it.");
    case "method": return t("How quantum readiness is graded", "Six stages read from public documents, a loss averaged over arrival dates, and every input with its source, its range and its limits.");
    case "hacks": { const H = ctx.H; return t("Crypto hacks database since AI", H ? `${int(H.incidents.length)} crypto hacks and exploits since the public release of ChatGPT on 30 November 2022, ${money(sum(H.incidents.map((x) => x.amountUsd ?? 0)))} reported lost, from DefiLlama, with AI mentions reviewed by hand.` : "Crypto hacks since the public release of ChatGPT."); }
    case "agents": return t("API and MCP server for AI assistants", "Connect Claude, ChatGPT or any MCP client to quantum readiness grades, or read the JSON API. Free, no key, with citations.");
    case "research": return t(ctx.P ? ctx.P.title : "Research", ctx.P ? ctx.P.description : "Research notes on AI, quantum computers and cryptography.");
    default: return t("PQAI", "");
  }
};
/* The questions a page answers in plain sight, for structured data and the markdown copy. */
const qa = (rt) => (rt.name === "home" ? homeQuestions() : rt.name === "sector" ? SEC[rt.id].qs(statsOf(rt.id)) : rt.name === "method" ? faq() : rt.name === "deadlines" ? Q.deadlines?.qa ?? [] : rt.name === "research" ? (ctx.P?.sections ?? []).flatMap((x) => x.blocks).filter((b) => b.t === "qa").map((b) => [b.q, b.a]) : []).filter(Boolean);
const leadOf = (id) => { const s = statsOf(id); return { h1: SEC[id].h1(s), lead: SEC[id].lead(s), rows: s.rows, ev: s.ev.slice().sort((a, b) => b.stage - a.stage || a.loss - b.loss || byValue(a, b)), none: s.none }; };
/* The date a page last changed, for the sitemap and structured data. */
const modified = (rt) => {
  if (rt.name === "entity") { const e = Q.byId.get(rt.id); return e.updated ?? e.changed ?? Q.evidenceDate; }
  if (rt.name === "research") return ctx.P?.updated ?? ctx.P?.published ?? NOW;
  return NOW;
};

module.exports = {
  ctx, U, SECTOR, V, setData, setHacks, setPaper, setLog, parse, pathOf, exists, render, navOn, meta, modified, qa, leadOf,
  aheadRows, liveRows, missedRows, dateKind, periodEnd: (d) => span(d)[1], verdict, say, answer, cite, faq, entityUrl, scaleOf, gradeOf, worstChain, rows: () => ROWS, now: () => NOW,
  dateLabel: date, money, esc, f: model.pdf, MCP_TOOLS, API_ROUTES,
};
