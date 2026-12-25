// Shared by the page build (scripts/build-pages.mjs) and the serverless functions (api/): loads the built data once
// and answers questions about it in the forms machines use, as plain text cards, JSON objects and search results.
// Facts, wording and citations come from site/render.js, so the API, the MCP server and the pages always agree.
const R = require("../site/render.js");
const N = require("./names.js"); // short names, countries, sector words and topic words

const SITE = () => (process.env.SITE_URL || "https://pqai.uddalak.xyz").replace(/\/+$/, "");
let D = null;
const data = () => {
  if (D) return D;
  R.ctx.site = SITE();
  const Q = R.setData(require("../data/latest/quantum.json"));
  let H = null;
  try { H = R.setHacks(require("../data/hacks/hacks.json")); } catch { /* no hacks file */ }
  let P = null;
  try { P = R.setPaper(require("../data/research/note-1.json")); } catch { /* no research note */ }
  D = { Q, H, P };
  return D;
};

const PCT = (x) => (x == null ? null : Math.round(x * 10000) / 100);
const norm = (s) => String(s ?? "").toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
const url = (p) => `${SITE()}${p}`;
const absolute = (u) => (String(u).startsWith("/") ? url(u) : u);
const CREDITS = {
  roadmap: "Roadmap rows: postAIstatus.com by Adithya, licensed CC BY 4.0, https://postaistatus.com",
  hacks: "Hacks: DefiLlama, https://defillama.com/hacks",
  market: "Market values: DefiLlama and CoinGecko",
};

const sectorLabel = (id) => data().Q.sectors.find((s) => s.id === id)?.label ?? id;
// Loose matching, by prefix when nothing else fits. The MCP tools use one() below, which never guesses.
const findEntity = (q) => {
  const { Q } = data();
  if (!q) return null;
  const s = String(q).trim();
  if (Q.byId.has(s)) return Q.byId.get(s);
  const n = norm(s);
  if (!n) return null;
  const bySym = Q.entities.filter((e) => e.symbol && norm(e.symbol) === n);
  return Q.entities.find((e) => norm(e.id) === n) ?? Q.entities.find((e) => norm(e.name) === n)
    ?? bySym.find((e) => e.sector !== "asset") ?? bySym[0]
    ?? Q.entities.find((e) => norm(e.name).startsWith(n)) ?? null;
};

// ---- Exact names for the MCP tools. An id, an old id, the name, a curated short name, a symbol, a token name or a stock
// ticker is a match. Anything else gives candidates, so a tool never answers about the wrong bank.
class Ask extends Error {} // the request needs another value, and the message says which. It goes to the caller as it is.
const FOLLOW = new Set(["asset", "perp_dex"]); // their grade is that of the weakest chain they are tracked on
const held = (e) => e.stageStatus === "default";
const weakest = (e) => (FOLLOW.has(e.sector) ? data().Q.byId.get(e.worstChainId) ?? (e.chains ?? []).map((c) => data().Q.byId.get(c.id)).find((c) => c && c.name === e.worstChain) ?? null : null);
const lossOf = (e) => e.qel?.baseline ?? 9, valueOf = (e) => e.market?.value ?? -1;
// Evidence before defaults, then the highest stage, the lowest expected loss and the largest value.
const byStrength = (a, b) => held(a) - held(b) || (b.stage ?? -1) - (a.stage ?? -1) || lossOf(a) - lossOf(b) || valueOf(b) - valueOf(a) || a.name.localeCompare(b.name);

// What an evidence status means, in the words a person would use.
const MEANING = {
  primary: "The stage comes from the entity's own published document or an official one.",
  secondary: "The stage comes from outside reporting, and a link to the entity's own document is still missing.",
  inherited: "The stage comes from the published plan of the stack this chain is built on.",
  default: "No public document was found, so this is a model default and not a finding.",
};
const meaning = (e) => {
  const w = weakest(e);
  if (!w) return MEANING[e.stageStatus] ?? data().Q.statusKey[e.stageStatus];
  const of = { primary: "That chain has a published document of its own or an official one behind its stage.", secondary: "The stage of that chain comes from outside reporting.", inherited: "The stage of that chain comes from the published plan of its stack.", default: MEANING.default }[e.stageStatus];
  return `The grade follows ${w.name}, the weakest chain it is tracked on. ${of ?? ""}`.trim();
};
// The same for a row of a list, where the sentence repeats many times.
const BRIEF = { primary: "Its own or an official document", secondary: "Outside reporting, its own document is not linked yet", inherited: "Published plan of the stack it is built on", default: "Model default, no public document was found" };
const brief = (e) => { const w = weakest(e); return w ? `Follows ${w.name}, its weakest chain${held(e) ? ". Model default, no public document was found" : ""}` : BRIEF[e.stageStatus] ?? e.stageStatus; };

const LEGAL = /(?: (?:inc|incorporated|plc|ltd|limited|corp|corporation|co|company|llc|ag|sa|nv|se|spa|gmbh|s a|n v|n a|s p a|a g|s e))+$/;
const EXACT = ["id", "name", "short", "symbol", "token", "ticker"];
let IX = null;
const index = () => {
  if (IX) return IX;
  const { Q } = data(), M = Object.fromEntries([...EXACT, "loose"].map((k) => [k, new Map()]));
  M.names = new Map(Q.entities.map((e) => [e, new Set()]));
  M.placed = new Set(Q.entities.filter((e) => e.country).map((e) => e.sector)); // sectors that have countries
  const add = (k, name, e) => {
    if (!name || !e) return;
    const xs = M[k].get(name);
    if (!xs) M[k].set(name, [e]); else if (!xs.includes(e)) xs.push(e);
    if (k !== "loose" && k !== "ticker") M.names.get(e)?.add(name.replace(/^(?:stable|perp|coin) (?=.)/, "")); // id prefixes are not part of a name
  };
  for (const e of Q.entities) {
    const n = norm(e.name), ticker = String(e.market?.ticker ?? "").split(".")[0];
    add("id", norm(e.id), e); add("name", n, e); add("symbol", norm(e.symbol), e); add("symbol", norm(e.token?.symbol), e); add("token", norm(e.token?.name), e);
    if (/^[A-Z]{2,}$/i.test(ticker)) add("ticker", norm(ticker), e);
    for (const x of [n.replace(LEGAL, ""), n.replace(/ /g, ""), norm(e.id).replace(/ /g, "")]) if (x.length > 3) add("loose", x, e);
  }
  for (const [old, id] of Object.entries(Q.aliases ?? {})) add("id", norm(old), Q.byId.get(id));
  for (const [n, id] of N.SHORT) add("short", n, Q.byId.get(id));
  return (IX = M);
};
const holders = (n) => [...new Set(EXACT.flatMap((k) => index()[k].get(n) ?? []))];
// The one entity a name stands for: null when several answer to it, undefined when none does.
const pick = (n) => {
  for (const k of [...EXACT, "loose"]) {
    const xs = index()[k].get(n);
    if (!xs) continue;
    if (xs.length === 1) return xs[0];
    // A symbol shared by a chain and a stablecoin belongs to the chain that issues the token, else to the only stablecoin.
    const own = k === "symbol" ? [xs.filter((e) => norm(e.token?.symbol) === n), xs.filter((e) => e.sector === "asset")].find((ys) => ys.length === 1) : null;
    return own ? own[0] : null;
  }
  return undefined;
};
const match = (q) => {
  const s = String(q ?? "").trim().slice(0, 200).replace(/^entity:/i, "").replace(/^https?:\/\/[^/]+\/e\/([^/?#]+).*$/i, "$1").replace(/\.(?:md|json)$/i, "");
  const { Q } = data(), n = norm(s), the = n.replace(/^the /, ""), cut = the.replace(LEGAL, ""), group = cut.replace(/ (?:group|holdings?)$/, "");
  if (Q.byId.has(s)) { const e = Q.byId.get(s); return { e, also: holders(n).filter((x) => x !== e) }; }
  for (const t of new Set([n, the, cut, group.includes(" ") ? group : "", the.length > 4 ? the.replace(/ /g, "") : ""])) {
    const e = t ? pick(t) : undefined;
    if (e) return { e, also: holders(t).filter((x) => x !== e) };
    if (e === null) return { e: null, also: holders(t) };
  }
  return { e: null, also: [] };
};
const distance = (a, b) => { // edits between two words, a swap of neighbours counts once
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
  }
  return d[a.length][b.length];
};
// Up to five likely entities for a name that matched nothing, best first.
const closest = (q, least = 25) => {
  const n = norm(q).slice(0, 80), toks = n.split(" ").filter((t) => t.length > 1 && !N.GENERIC.has(t));
  if (!n) return [];
  const rate = (e) => {
    let s = 0;
    for (const k of index().names.get(e)) {
      const w = k.split(" "), first = w.map((x) => x[0]).join(""), short = w.filter((x) => !/^(of|the|and|de)$/.test(x)).map((x) => x[0]).join("");
      if (n.length > 1 && k.startsWith(n)) s = Math.max(s, 80 - Math.min(20, k.length - n.length));
      if (n.startsWith(`${k} `) && !N.GENERIC.has(k) && !N.PLAIN.has(k)) s = Math.max(s, 60);
      if (` ${k} `.includes(` ${n} `)) s = Math.max(s, 55);
      if (n.length > 1 && w.length > 1 && (first === n || short === n)) s = Math.max(s, 65);
      if (n.length > 3 && n.length < 30 && k[0] === n[0] && Math.abs(k.length - n.length) < 3 && distance(n, k) <= (n.length > 7 ? 2 : 1)) s = Math.max(s, k.length > 4 ? 78 : 40); // a slip in a short symbol says little
      const shared = toks.filter((t) => w.some((x) => x === t || (t.length > 3 && x.startsWith(t)))).length;
      if (shared) s = Math.max(s, (50 * shared) / toks.length);
    }
    return s;
  };
  return data().Q.entities.map((e) => [rate(e), e]).filter(([s]) => s >= least).sort((a, b) => b[0] - a[0] || byStrength(a[1], b[1])).slice(0, 5).map(([, e]) => e);
};
const named = (e) => `${e.name} (${e.id})`;
const unmatched = (q) => {
  const { also } = match(q), said = `"${String(q).slice(0, 80)}"`, near = also.length ? also.slice(0, 5) : closest(q), these = "Call again with the right id.";
  if (also.length) return `${said} can mean more than one entity: ${near.map(named).join(", ")}. ${these}`;
  const sector = N.SECTOR.get(norm(q)), whole = sector ? ` For the whole sector, list_entities takes sector ${sector}.` : "";
  if (near.length) return `No entity is named exactly ${said}. The closest ${near.length > 1 ? "are" : "is"} ${near.map(named).join(", ")}. ${these}${whole}`;
  return `No entity is named ${said}.${whole || " The search tool finds ids by name, country or sector."}`;
};
const one = (q) => { const r = match(q); if (r.e) return r; throw new Ask(unmatched(q)); };

// Countries, regions and sectors as people write them.
const countryList = () => [...new Set(data().Q.entities.map((e) => e.country).filter(Boolean))].sort();
const countryOf = (v) => { const n = norm(v).replace(/^the /, ""); return countryList().find((c) => norm(c) === n) ?? N.COUNTRY.get(n) ?? null; };
const within = (e, place) => !place || (N.REGIONS[place] ? N.REGIONS[place].includes(e.country) : e.country === place);
const PLACE = { EU: "the EU", "Middle East": "the Middle East", US: "the US", UK: "the UK", UAE: "the UAE", "Euro area": "the euro area", Netherlands: "the Netherlands", Philippines: "the Philippines", Bahamas: "the Bahamas", "Cayman Islands": "the Cayman Islands" };
const placeOf = (c) => PLACE[c] ?? c;
const sectorOf = (v) => { const n = norm(v), { Q } = data(); return Q.sectors.find((s) => norm(s.id) === n || norm(s.label) === n)?.id ?? N.SECTOR.get(n) ?? null; };
const NOUN = { chain: "Blockchains", asset: "Stablecoins", perp_dex: "Perp DEXs", bank: "Banks", payments: "Payment networks and processors", market_infra: "Stock exchanges and clearing houses", central_bank: "Central banks", crypto_firm: "Crypto exchanges, custodians, wallets and issuers" };
const nounOf = (id) => (id === "asset" && data().Q.entities.some((e) => e.sector === "asset" && e.assetKind !== "stablecoin") ? "Stablecoins and other assets" : NOUN[id] ?? sectorLabel(id));

// One sector, or its part in one country, ranked with the entities that have evidence first.
const sectorView = (id, country = null) => {
  const all = data().Q.entities.filter((e) => e.sector === id && within(e, country)).sort(byStrength), backed = all.filter((e) => !held(e));
  const noun = `${nounOf(id)}${country ? ` in ${placeOf(country)}` : ""}`, count = `${backed.length || "none"} of ${all.length} ${FOLLOW.has(id) ? "graded from a chain with public evidence" : "with public evidence"}`;
  return { id: `sector:${id}${country ? `:${norm(country).replace(/ /g, "-")}` : ""}`, title: `${noun} ranked by quantum readiness, ${count}`, url: url(R.U.sector(id)), sector: id, country, noun, count, all, backed };
};
const lossText = (e) => (e.qel ? `${PCT(e.qel.baseline)}% expected loss` : "no expected loss");
const gradeOf = (e) => e.gradeFine ?? e.grade ?? "no grade";
const joinList = (xs) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);
const sectorDoc = (v, cap = 50) => {
  const { Q } = data(), low = v.all.slice(v.backed.length), top = v.backed.filter((e) => e.stage === v.backed[0].stage), lower = v.noun[0].toLowerCase() + v.noun.slice(1);
  const things = v.sector === "perp_dex" ? v.noun : lower, why = FOLLOW.has(v.sector) ? "public evidence on the chain that sets the grade" : "public evidence behind the grade";
  const cite = `PQAI, ${things} ranked by quantum readiness, ${v.count}, model ${Q.version}, data of ${R.dateLabel(Q.referenceDate)}. ${v.url}`;
  const L = [`# ${v.noun} ranked by quantum readiness`, "", [
    `${v.backed.length || "None"} of ${v.all.length} ${things} ${v.backed.length > 1 ? "have" : "has"} ${why}.`,
    v.backed.length ? `Furthest along: ${top.length > 6 ? `${top.slice(0, 6).map((e) => e.name).join(", ")} and ${top.length - 6} more` : joinList(top.map((e) => e.name))} at stage ${top[0].stage} of 5, ${String(R.scaleOf(top[0])[top[0].stage] ?? "").toLowerCase()}.` : "",
    low.length ? `${v.backed.length ? "The other" : "All"} ${low.length} sit at the model default, stage 0 with grade ${gradeOf(low[0])} at ${lossText(low[0])}, because no public document was found. That is a default and not a finding.` : "",
  ].filter(Boolean).join(" "), ""];
  if (v.backed.length) L.push("## Ranking, highest migration stage first, then lowest expected loss", "", ...v.backed.slice(0, cap).map((e, i) => `${i + 1}. ${e.name}: grade ${gradeOf(e)}, ${lossText(e)}, stage ${e.stage} of 5, evidence ${e.stageStatus}${weakest(e) ? ` on ${weakest(e).name}` : ""}. ${url(R.U.entity(e.id))}`), ...(v.backed.length > cap ? [`${v.backed.length - cap} more have evidence. The page lists them all.`] : []), "");
  if (low.length) L.push(`## At the default, ${low.length}`, "", `${low.slice(0, 15).map((e) => e.name).join(", ")}${low.length > 15 ? ` and ${low.length - 15} more` : ""}.`, "");
  L.push("Grades run from A, the lowest loss, to E. Expected loss is the share of value still exposed when a quantum computer can break its signatures, averaged over arrival scenarios.", `Page: ${v.url}`, `Cite as: ${cite}`);
  return { id: v.id, title: v.title, text: L.join("\n"), url: v.url, metadata: { sector: v.sector, country: v.country ?? undefined, total: v.all.length, withEvidence: v.backed.length, atDefault: low.length, version: Q.version, referenceDate: Q.referenceDate, cite } };
};

// One entity as the API and the MCP server give it. compact drops the long fields. Fields the data does not hold are left out.
const entityJSON = (e, compact) => {
  const { Q } = data();
  const scale = R.scaleOf(e);
  const base = {
    id: e.id, name: e.name, sector: e.sector, sectorLabel: sectorLabel(e.sector), country: e.country ?? null, symbol: e.symbol ?? null,
    assetKind: e.assetKind ?? null, rated: e.rated, grade: e.gradeFine ?? e.grade ?? null, band: e.grade ?? null, logo: e.logo ?? null, website: e.website ?? null,
    expectedLossPct: e.rated ? { early: PCT(e.qel.early), baseline: PCT(e.qel.baseline), late: PCT(e.qel.late) } : null,
    stage: e.stage ?? null, stageLabel: e.stage == null ? null : scale[e.stage], evidence: e.stageStatus,
    url: url(R.U.entity(e.id)), api: url(`/api/v1/entities/${e.id}.json`),
    headline: e.headline ?? undefined, evidenceType: e.evidenceType ?? undefined, checked: e.checked ?? undefined, changed: e.changed ?? undefined, updated: e.updated ?? undefined,
  };
  if (compact) return base;
  const tr = Q.tracker?.rows.find((r) => r.entity === e.id);
  const hk = Q.hacks?.byEntity?.[e.id];
  return {
    ...base,
    answer: R.answer(e), cite: R.cite(e),
    grades: e.rated ? { early: e.gradeFineEarly ?? e.gradeEarly, baseline: e.gradeFine ?? e.grade, late: e.gradeFineLate ?? e.gradeLate } : null,
    token: e.token ?? undefined, tvlUsd: e.tvl ?? undefined, aliases: Object.entries(Q.aliases ?? {}).filter(([, id]) => id === e.id).map(([a]) => a),
    defillama: (() => { const r = Q.defillama?.chains?.find((x) => x.entity === e.id); return r ? { ...r, source: Q.defillama.url, asOf: Q.defillama.asOf, note: "Signature facts from DefiLlama's quantum readiness table. Rotation in place feeds the half-life." } : undefined; })(),
    indicative: !!e.indicative, stageScale: scale, evidenceMeaning: Q.statusKey[e.stageStatus], basis: e.stageBasis, sources: e.sources ?? [],
    events: e.events?.length ? e.events : undefined, history: e.history?.length ? e.history : undefined, worstChainId: weakest(e)?.id,
    pathLiveYear: e.rated ? Math.floor(Number(e.pathLiveYear ?? 0)) || null : null,
    inputs: e.rated ? e.inputs.map((i) => ({ param: i.param, label: i.label, value: i.value, kind: i.kind, basis: i.basis, sources: i.sources })) : [],
    sensitivity: e.rated ? e.sensitivity : null,
    market: e.market ? (e.market.kind === "equity" ? { kind: "marketCap", usd: e.market.value, ticker: e.market.ticker, asOf: e.market.asOf, source: "companiesmarketcap.com" } : { kind: e.market.kind, usd: e.market.value, asOf: Q.generatedAt.slice(0, 10), note: "Build snapshot. The site refreshes values live in the browser." }) : null,
    review: e.review ? { checked: e.review.checked, note: e.review.note, leads: e.review.leads, meaning: "A review is not a grade. It records what was searched and what turned up." } : undefined,
    chains: e.sector === "asset" || e.sector === "perp_dex" ? e.chains.map((c) => { const x = Q.byId.get(c.id); return { id: c.id, name: x?.name, share: c.share, grade: x?.gradeFine ?? x?.grade, expectedLossPct: PCT(x?.qel?.baseline), stage: x?.stage, url: url(R.U.entity(c.id)) }; }) : undefined,
    issuer: e.sector === "asset" ? (e.issuer ? { id: e.issuer.id, name: e.issuer.name, rated: e.issuer.rated, url: url(R.U.entity(e.issuer.id)) } : null) : undefined,
    roadmap: tr ? { status: tr.status, headline: tr.headline, date: tr.date ?? null, now: tr.now, next: tr.next ?? null, links: tr.links, credit: CREDITS.roadmap, note: "Context only. It never sets a grade." } : null,
    hacks: hk ? { since: Q.hacks.since, incidents: hk.n, reportedLossUsd: hk.usd, last: hk.last, largest: hk.top, credit: CREDITS.hacks, list: url(`${R.U.hacks}?e=${e.id}`), note: "Ordinary hacks, not quantum attacks. Never a grade input." } : null,
    model: { version: Q.version, status: Q.status, referenceDate: Q.referenceDate, method: url(R.U.method) },
  };
};

const changeText = (x) => (x.from !== x.to && x.to != null ? `stage ${x.from ?? "none"} to ${x.to}` : x.kind === "evidence" ? "new evidence" : x.kind) + (x.gradeFrom && x.gradeTo && x.gradeFrom !== x.gradeTo ? `, grade ${x.gradeFrom} to ${x.gradeTo}` : "");
// One entity as plain text, for llms-full.txt and the fetch tool.
const entityText = (e) => {
  const j = entityJSON(e);
  const L = [`## ${e.name}`, "", j.answer, "", `Page: ${j.url}`, `Sector: ${j.sectorLabel}${j.country ? `. Country: ${j.country}` : ""}${j.symbol ? `. Symbol: ${j.symbol}` : ""}.`];
  if (e.rated) {
    L.push(`Grade: ${j.grades.baseline} on the baseline scenario, ${j.grades.early} if arrival is early, ${j.grades.late} if late.`);
    L.push(`Quantum expected loss: early ${j.expectedLossPct.early}%, baseline ${j.expectedLossPct.baseline}%, late ${j.expectedLossPct.late}%.`);
    L.push(`Migration stage: ${j.stage} of 5, ${String(j.stageLabel).toLowerCase()}. Evidence: ${j.evidence}. ${meaning(e)}`);
    if (j.indicative) L.push("Indicative grade: scored from public statements only, says nothing about internal systems.");
  } else L.push("Grade: none.");
  if (j.headline) L.push(`In short: ${j.headline}`);
  if (e.stageBasis && e.rated) L.push(`Why this stage: ${e.stageBasis}`);
  if (j.evidenceType) L.push(`Kind of evidence: ${j.evidenceType}.`);
  { const ds = [["Evidence last checked", j.checked], ["Stage last changed", j.changed], ["Page last updated", j.updated]].filter(([, d]) => d); if (ds.length) L.push(`${ds.map(([k, d]) => `${k} ${d}`).join(". ")}.`); }
  if (j.review) L.push(`Review of ${j.review.checked}: ${j.review.note}${j.review.leads.length ? ` Leads: ${j.review.leads.map((l) => `${l.title} (${l.url})`).join("; ")}` : ""}`);
  if (j.market?.kind === "marketCap") L.push(`Market cap: ${R.money(j.market.usd)} (${j.market.ticker}, ${j.market.asOf}, companiesmarketcap.com).`);
  if (j.sources.length) L.push(`Sources: ${j.sources.map((s) => `${[s.title, s.publisher, s.published].filter(Boolean).join(", ")} (${s.url})`).join("; ")}`);
  if (j.events) L.push(`Dated events: ${j.events.map((x) => `${x.date}, ${x.text}${x.url ? ` (${x.url})` : ""}`).join("; ")}`);
  if (j.history) L.push(`Stage history: ${j.history.map((x) => `${x.date}, ${changeText(x)}${x.why ? `, ${x.why}` : ""}${x.url ? ` (${x.url})` : ""}`).join("; ")}`);
  if (j.chains?.length) L.push(`Chains tracked: ${j.chains.map((c) => `${c.name} ${c.grade} ${c.expectedLossPct}%${c.share != null ? `, ${Math.round(c.share * 100)}% of supply` : ""}`).join("; ")}`);
  if (j.roadmap) L.push(`Public roadmap, ${j.roadmap.status}: ${j.roadmap.now} (${CREDITS.roadmap}. Context only.)`);
  { const a = data().Q.alchemy?.chains?.find((x) => x.entity === e.id); if (a) L.push(`Alchemy tracker (context, never a grade input): stage ${a.stage}${a.nextMilestone ? `. Next milestone: ${a.nextMilestone.name}, ${a.nextMilestone.timing}` : ""}${a.target ? `. Target: ${a.target.timing}${a.target.scope ? `, ${a.target.scope}` : ""}` : ""}${a.schemes?.length ? `. Schemes: ${a.schemes.join(", ")}` : ""}. https://www.alchemy.com/quantum-readiness`); }
  if (j.hacks) L.push(`Crypto hacks linked to it since ${j.hacks.since}: ${j.hacks.incidents} ${j.hacks.incidents === 1 ? "incident" : "incidents"}, ${R.money(j.hacks.reportedLossUsd)} reported lost (DefiLlama). These are ordinary hacks and never set a grade.`);
  L.push(`Cite as: ${j.cite}`);
  return L.join("\n");
};

// How many entities have evidence behind the grade and how many sit at the default. The other counts come from the build when it gives them.
const coverage = () => {
  const { Q } = data(), n = Q.entities.length, low = Q.entities.filter(held).length, s = Q.summary ?? {};
  return { entities: n, withEvidence: n - low, atDefault: low, ownEvidence: s.own, stackPlan: s.stack, followChain: s.follow, reviewedAtDefault: s.reviewed };
};
const deadlinesText = () => {
  const D = data().Q.deadlines; if (!D) return "";
  return `${D.lead}\n\n${D.rows.map((d) => `- ${d.date}, ${d.who}, ${d.status}: ${d.text} (${d.url})`).join("\n")}\n\n## Questions\n\n${(D.qa ?? []).map(([q, a]) => `### ${q}\n\n${a}`).join("\n\n")}`;
};
const methodJSON = () => {
  const { Q } = data();
  return {
    name: "Quantum expected loss", version: Q.version, status: Q.status, referenceDate: Q.referenceDate, url: url(R.U.method),
    summary: "QEL is the share of an entity's value still exposed when a quantum computer can break its signatures, averaged over a lognormal distribution of arrival dates. Exposure stays at E0 until a post-quantum path is live, then halves every h years toward a dormant floor. The migration stage sets when the path is live.",
    formula: "QEL = integral of E(t) f(t) dt",
    gradeBands: Q.gradeBands.map((b) => ({ grade: b.grade, expectedLossBelowPct: b.below == null ? null : b.below * 100 })),
    scenarios: Object.values(Q.scenarios).map((s) => ({ id: s.id, label: s.label, medianYearsFromBuild: Math.round(s.medianYears * 100) / 100, sigma: Math.round(s.sigma * 10000) / 10000 })),
    stageScale: { chain: Q.stageScale, institution: Q.institutionStageScale },
    evidence: Q.statusKey, coverage: coverage(), deadlines: Q.deadlines ? { summary: Q.deadlines.lead, count: Q.deadlines.rows.length, url: url(R.U.deadlines), json: url("/api/v1/deadlines.json"), binding: Q.deadlines.rows.filter((d) => d.status === "binding").map(({ date, who, text, url }) => ({ date, who, text, url })) } : undefined,
    parameters: Object.fromEntries(Object.entries(Q.parameters).map(([k, p]) => [k, { label: p.label, value: p.value, kind: p.kind, range: p.range ?? null, basis: p.basis, limits: p.limits ?? null, sources: p.sources ?? [] }])),
    rules: [
      "Most graded entities are C today and a few with a post-quantum path live sit in B. Each band splits in thirds, 1 lowest loss to 3 highest, so compare the notch, expected loss and migration stage.",
      "A chain with no evidence is held at stage 0 with evidence default.",
      "An institution with no public document on its migration takes the default stage 0, as chains do. It is marked default and is not a finding that no programme exists.",
      "Institution grades are indicative and say nothing about internal systems.",
      "An asset takes the worst expected loss among its tracked chains. Issuer keys are shown, not scored.",
      "Roadmap rows and hacks are context and never move a grade.",
    ],
    independence: "No entity pays for a grade or a change to one.",
  };
};
const methodText = () => {
  const m = methodJSON();
  return [`# Method: ${m.name} (${m.version}, ${m.status})`, "", m.summary, "", `Formula: ${m.formula}.`,
    `Grade bands: ${m.gradeBands.map((b) => `${b.grade} ${b.expectedLossBelowPct == null ? "35% or more" : `under ${b.expectedLossBelowPct}%`}`).join(", ")}. Each band is split in thirds, 1 lowest loss to 3 highest, so B1 beats B3.`,
    `Scenarios: ${m.scenarios.map((s) => `${s.label}, median ${s.medianYearsFromBuild} years from ${data().Q.referenceDate}`).join("; ")}.`,
    `Chain stages: ${m.stageScale.chain.map((s, i) => `${i} ${s.toLowerCase()}`).join(", ")}.`,
    `Institution stages: ${m.stageScale.institution.map((s, i) => `${i} ${s.toLowerCase()}`).join(", ")}.`,
    `Evidence: ${Object.entries(m.evidence).map(([k, v]) => `${k}, ${v.toLowerCase()}`).join("; ")}.`,
    "", "Parameters:", ...Object.values(m.parameters).map((p) => `- ${p.label}: ${p.value} (${p.kind}${p.range ? `, range ${p.range[0]} to ${p.range[1]}` : ""}). ${p.basis}${p.sources.length ? ` Sources: ${p.sources.map((s) => s.url).join(", ")}` : ""}`),
    "", "Rules:", ...m.rules.map((r) => `- ${r}`), "", m.independence, "", `Full method: ${m.url}`].join("\n");
};

// Search. It answers a name, a symbol or a question people type. Exact names come first, then the pages a topic word leads to,
// then a sector ranking with the entities that have evidence ahead of the ones at the default.
const PAGES = [
  { id: "page:deadlines", title: "When finance has to move to post-quantum cryptography", path: R.U.deadlines },
  { id: "page:method", title: "How PQAI calculates a quantum readiness grade", path: R.U.method },
  { id: "page:research", title: "What AI and quantum computers have broken, and what they have not", path: R.U.research },
  { id: "page:roadmap", title: "Post-quantum roadmaps for blockchains and infrastructure", path: R.U.roadmap },
  { id: "page:hacks", title: "Crypto hacks since 30 November 2022", path: R.U.hacks },
  { id: "page:changes", title: "Changes to grades, stages and evidence", path: R.U.changes },
  { id: "page:agents", title: "JSON API and MCP server", path: R.U.agents },
];
const TOPIC = new Map();
for (const x of N.TOPIC) TOPIC.set(x.words, [...(TOPIC.get(x.words) ?? []), x]);
const PAIR = new Set(["vs", "versus", "compare", "compared", "comparison"]), AFTER = new Set(["chain", "network", "blockchain", "protocol", "mainnet", "coin", "token", "l1", "l2", "ecosystem", "foundation", "bank", "exchange", "wallet"]);

// Reads a question: the entities it names, the sectors and country it asks about, topic pages, and the words left over.
const read = (query) => {
  const raw = String(query ?? "").slice(0, 300).normalize("NFKD").replace(/[̀-ͯ]/g, "").split(/[^A-Za-z0-9]+/).filter(Boolean);
  const t = raw.map((w) => w.toLowerCase()), n = t.length, used = new Array(n).fill(false), names = [], M = index();
  const add = (xs) => { for (const e of xs) if (!names.includes(e)) names.push(e); return xs.length > 0; };
  const answers = (m) => (m.e ? [m.e, ...m.also] : m.also);
  const sectorsOf = (w) => N.GROUP.get(w) ?? (N.SECTOR.has(w) ? [N.SECTOR.get(w)] : []), sectors = [], want = (xs) => { for (const s of xs) if (!sectors.includes(s)) sectors.push(s); return xs.length > 0; };
  let country = null;
  const known = (w) => N.SECTOR.has(w) || N.GROUP.has(w) || N.COUNTRY.has(w) || N.HACK.has(w) || TOPIC.has(w);
  // "US bank" and "Indian bank" ask about a sector unless they are the whole query or written as a name.
  const local = (p) => { const w = p.split(" "); return w.some((_, i) => i > 0 && N.COUNTRY.has(w.slice(0, i).join(" ")) && (N.SECTOR.has(w.slice(i).join(" ")) || N.GROUP.has(w.slice(i).join(" ")))); };
  const scan = (max, fn) => { for (let len = Math.min(max, n); len > 0; len--) for (let i = 0; i + len <= n; i++) if (!used.slice(i, i + len).some(Boolean) && fn(t.slice(i, i + len).join(" "), i, len)) used.fill(true, i, i + len); };
  const whole = t.join(" "), kept = t.map((w, i) => i).filter((i) => !N.STOP.has(t[i])), rest = kept.map((i) => t[i]).join(" ");
  const proper = kept.length > 0 && kept.every((i) => /^[A-Z]/.test(raw[i]));
  if (whole && !known(whole)) { if (add(answers(match(query))) && !local(whole)) used.fill(true); }
  if (!names.length && rest && !known(rest) && (!local(rest) || proper)) { if (add(answers(match(rest)))) kept.forEach((i) => { used[i] = true; }); }
  if (!names.length) {
    const upper = raw.every((w) => /^[A-Z0-9]/.test(w)), pair = t.some((w) => PAIR.has(w));
    scan(8, (p, i, len) => {
      if (known(p) || local(p) || t.slice(i, i + len).every((w) => N.STOP.has(w))) return false;
      if (len > 1) {
        if (add(holders(p))) return true;
        const m = /^(.+?) (?:of|in|from) (?:the )?(.{2,})$/.exec(p), xs = m && N.COUNTRY.has(m[2]) && (m[2].length > 2 || /^(us|uk|eu)$/.test(m[2])) ? sectorsOf(m[1]) : []; // central bank of China
        if (xs.length) country = N.COUNTRY.get(m[2]);
        return want(xs);
      }
      if (p.length < 3) return false;
      const caps = /^[A-Z][A-Z0-9]+$/.test(raw[i]) && !raw.every((w) => w === w.toUpperCase());
      if (!["id", "name", "short"].some((k) => M[k].has(p)) && !caps) return false; // a symbol alone counts in capitals
      const nameLike = /^[A-Z]/.test(raw[i]) && !upper && (i > 0 || /^(or|and|quantum|post)$/.test(t[1] ?? ""));
      if (N.PLAIN.has(p) && !nameLike && !pair && !AFTER.has(t[i + 1])) return false;
      if (!add(holders(p))) return false;
      if (AFTER.has(t[i + 1])) used[i + 1] = true;
      return true;
    });
  }
  scan(4, (p) => want(sectorsOf(p)));
  if (!sectors.length && !names.length && t.includes("crypto") && !t.some((w) => N.HACK.has(w))) sectors.push("chain");
  scan(4, (p, i) => {
    if (country || !N.COUNTRY.has(p)) return false;
    if (p === "us" ? !(raw[i] === "US" || n === 1 || t[i - 1] === "the" || used[i + 1]) : p.length === 2 && !/^(uk|hk|eu)$/.test(p)) return false;
    country = N.COUNTRY.get(p);
    return true;
  });
  const topics = [];
  scan(4, (p) => { const xs = TOPIC.get(p) ?? []; topics.push(...xs); return xs.length > 0; });
  const pagesFor = (strong) => [...new Set(topics.filter((x) => x.strong === strong).map((x) => x.page))];
  const quantum = /\b(quantum|post ?quantum|pqc?|cryptograph\w*)\b/.test(whole);
  return {
    t, names, sectors, country, quantum, strong: pagesFor(true), weak: pagesFor(false), hack: !quantum && t.some((w) => N.HACK.has(w)),
    left: t.filter((w, i) => !used[i] && w.length > 1 && !N.STOP.has(w) && !N.GENERIC.has(w) && !N.HACK.has(w)),
    words: t.filter((w) => w.length > 1 && !N.STOP.has(w) && !N.GENERIC.has(w) && !N.HACK.has(w)),
  };
};
const starts = (tokens, w) => tokens.some((x) => x === w || (w.length > 2 && x.startsWith(w)));
// Entities whose names hold the words: all of them, or more than half with one word of four letters or more.
const byWords = (words, inSector) => {
  const full = [], part = [];
  if (words.length) for (const [e, ns] of index().names) {
    const tokens = [...ns].join(" ").split(" "), hit = words.filter((w) => starts(tokens, w));
    if (hit.length === words.length) full.push([hit.filter((w) => tokens.includes(w)).length, e]); else if (hit.length * 2 > words.length && hit.some((w) => w.length > 3)) part.push([hit.length, e]);
  }
  const sort = (xs) => xs.sort((a, b) => inSector(b[1]) - inSector(a[1]) || b[0] - a[0] || byStrength(a[1], b[1])).map(([, e]) => e);
  return { full: sort(full), part: sort(part) };
};
const byLoss = (a, b) => (b.amountUsd ?? 0) - (a.amountUsd ?? 0);
const search = (query, { limit = 10, kinds = ["entity", "sector", "page", "hack"] } = {}) => {
  const { Q, H } = data();
  if (!norm(query)) return [];
  const r = read(query), out = new Map();
  const put = (kind, xs) => { if (kinds.includes(kind)) for (const x of xs) if (!out.has(x.id)) out.set(x.id, x); };
  const ents = (xs) => put("entity", xs.map((e) => ({ id: `entity:${e.id}`, title: held(e) ? `${e.name}: ${gradeOf(e)} by default, no public document found` : `${e.name}: ${gradeOf(e)} quantum readiness`, url: url(R.U.entity(e.id)) })));
  const pages = (ids) => put("page", ids.map((id) => PAGES.find((p) => p.id === id)).map((p) => ({ id: p.id, title: p.title, url: url(p.path) })));
  const sectors = (ids) => put("sector", ids.map((id) => sectorView(id, placed(id) ? r.country : null)).filter((v) => v.all.length).map((v) => ({ id: v.id, title: v.title, url: v.url })));
  const hacks = (xs) => put("hack", xs.map((x) => ({ id: `hack:${x.id}`, title: `${x.name} hack, ${x.date}, ${R.money(x.amountUsd)}`, url: url(`${R.U.hacks}?q=${encodeURIComponent(x.name)}`) })));
  // Blockchains, stablecoins and perp DEXs have no country, so a country in the question does not narrow them.
  const placed = (id) => index().placed.has(id), inside = (e) => r.sectors.includes(e.sector) && (!placed(e.sector) || within(e, r.country));
  const like = byWords(r.left, inside), all = H?.incidents ?? [], titled = (ws) => all.filter((x) => ws.length && ws.every((w) => starts(norm(x.name).split(" "), w))).sort(byLoss);

  if (r.hack) {
    const year = r.t.find((w) => /^202\d$/.test(w)), ws = r.words.filter((w) => w !== "ai" && w !== year), when = (x) => (!year || x.date.startsWith(year)) && (!r.t.includes("ai") || x.ai);
    if (!ws.length || r.t.includes("ai")) pages(["page:hacks"]);
    hacks(titled(ws).filter(when).slice(0, 4));
    if (r.names.length) hacks(all.filter((x) => when(x) && r.names.some((e) => (Q.hacks?.links?.[x.id] ?? []).includes(e.id))).sort(byLoss).slice(0, 4));
    if (!out.size || !ws.length || r.t.includes("ai")) hacks(all.filter((x) => when(x) && ws.every((w) => norm(`${x.name} ${x.technique ?? ""} ${x.classification ?? ""} ${x.chains.join(" ")} ${x.description ?? ""}`).includes(w))).sort(byLoss).slice(0, 5));
    ents(r.names); pages(["page:hacks"]);
  }
  ents(r.names);
  if (r.names.length && r.quantum) pages(["page:research"]);
  pages([...r.strong].sort((a, b) => (b === "page:deadlines") - (a === "page:deadlines")));
  // Words left next to a sector are a name when a few entities have them, and plain words when many do.
  if (!r.sectors.length || like.full.length < 4) ents(like.full.slice(0, limit));
  sectors(r.sectors);
  if (r.sectors.length) ents(Q.entities.filter(inside).sort(byStrength)); else if (r.country && !r.names.length) ents(Q.entities.filter((e) => within(e, r.country)).sort(byStrength));
  if (!r.names.length && !like.full.length && !r.sectors.length && !r.quantum) hacks(titled(r.left).slice(0, 5));
  pages([...r.weak, ...(r.strong.includes("page:research") ? ["page:method"] : [])]);
  if (r.names.length) ents(byWords(r.words, () => false).full.slice(0, 3)); else ents(like.part.slice(0, 5));
  if (!out.size) ents(closest(r.left.join(" ") || query, 55));
  if (!out.size && (r.quantum || !r.left.length)) { pages(["page:research", "page:method"]); sectors(Q.sectors.map((s) => s.id)); }
  return [...out.values()].slice(0, limit);
};

// The research note as plain text, with references numbered by first use as on the page.
const plain = (s) => String(s).replace(/\*\*(.+?)\*\*/g, "$1").replace(/\[([^\]]+)\]\((\/[^)]*)\)/g, "$1").replace(/\s*\[[a-z0-9]+\]/g, "");
const paperText = () => {
  const p = data().P; if (!p) return "";
  const num = new Map();
  const t = (s) => String(s).replace(/\*\*(.+?)\*\*/g, "$1").replace(/\[([^\]]+)\]\((\/[^)]*)\)/g, "$1").replace(/\[([a-z0-9]+)\]/g, (m, k) => { if (!p.refs[k]) return m; if (!num.has(k)) num.set(k, num.size + 1); return `[${num.get(k)}]`; });
  const tab = (x) => [x.cap, ...x.rows.map((r) => `- ${r.map(t).join(" / ")}`)];
  const out = [p.title, `${p.author.name}, ${R.dateLabel(p.published)}. Page: ${url(R.U.research)}`, "", "## Abstract", "", ...p.abstract.map(t), "", "## Key findings", "", ...(p.findings ?? []).map((x, i) => `${i + 1}. ${t(x)}`), "", ...tab(p.numbers), ""];
  p.sections.forEach((sec, i) => {
    out.push(`## ${i + 1}. ${sec.title}`, "");
    for (const b of sec.blocks) {
      if (b.t === "p") out.push(t(b.x), "");
      else if (b.t === "quote") out.push(`> ${b.x}`, "");
      else if (b.t === "qa") out.push(`### ${b.q}`, "", t(b.a), "");
      else if (b.t === "h3") out.push(`### ${b.x}`, "");
      else if (b.t === "list" || b.t === "olist") out.push(...b.items.map((x, j) => `${b.t === "olist" ? `${j + 1}.` : "-"} ${t(x)}`), "");
      else if (b.t === "table") out.push(...tab(b), "");
      else if (b.t === "fig") { const g = p.figures[b.id]; out.push(t(g.cap + (g.ref ? " " + g.ref : "")), ...(g.groups ?? []).flatMap((gr) => gr.rows.map((r) => `- ${gr.label}, ${r.when}: ${r.text}${r.ref ? " " + t(r.ref) : ""}`)), ...(g.rows ?? []).map((r) => `- ${r.when}: ${t(r.text)}${r.ref ? " " + t(r.ref) : ""}`), ...(g.legend ?? []).map((x) => `- ${x[1]}`), ...(g.cols ?? []).map((c) => `- ${c.title}. ${c.claim} ${c.cells.map((x, i) => `${g.head[i]}: ${x}`).join(". ")}.`), ""); }
    }
  });
  out.push("## How to cite", "", `${p.author.name} (${p.published.slice(0, 4)}). ${p.title}. PQAI research note ${p.number}, version ${p.version}, ${R.dateLabel(p.published)}. ${url(R.U.research)}`, "", "Figures can be cited by number, each has its own address such as " + url(R.U.research) + "#fig-4", "");
  out.push("## References", "", ...[...num.keys()].map((k) => `[${num.get(k)}] ${p.refs[k].text}. ${p.refs[k].url}`));
  return out.join("\n");
};

const hackJSON = (x) => {
  const { Q } = data();
  return { ...x, entities: (Q.hacks?.links?.[x.id] ?? []).map((id) => ({ id, name: Q.byId.get(id)?.name, url: url(R.U.entity(id)) })), credit: CREDITS.hacks };
};
const hackText = (x) => [`## ${x.name} (${x.date})`, "", x.description ?? "No description.", "",
  `Reported lost: ${R.money(x.amountUsd)}${x.returnedUsd ? `, returned ${R.money(x.returnedUsd)}` : ""}. Type: ${x.classification ?? "unclassified"}${x.technique ? `, ${x.technique}` : ""}. Target: ${x.target ?? "not stated"}. Chains: ${x.chains.join(", ") || "not stated"}.`,
  x.ai ? `AI: ${data().H.aiKinds[x.ai.kind]}. ${x.ai.note}` : "", `Source: ${CREDITS.hacks}. Context only, never a grade input.`].filter(Boolean).join("\n");

const fetchDoc = (id) => {
  const { Q, H } = data();
  const s = String(id ?? "");
  if (s.startsWith("page:")) {
    const p = PAGES.find((x) => x.id === s); if (!p) return null;
    let text = "";
    if (s === "page:method") text = `${methodText()}\n\n## Questions\n\n${R.faq().map(([q, a]) => `### ${q}\n\n${a}`).join("\n\n")}`;
    else if (s === "page:research") text = paperText();
    else if (s === "page:deadlines") text = deadlinesText();
    else if (s === "page:roadmap") text = roadmapText();
    else if (s === "page:hacks") text = hacksText();
    else if (s === "page:changes") text = (Q.changes ?? []).map((c) => `- ${c.date} ${c.kind}: ${c.text}${c.why ? ` ${c.why}` : ""}${c.url ? ` (${absolute(c.url)})` : ""}`).join("\n");
    else text = `PQAI serves the same data as JSON under ${url("/api/v1")} and over MCP at ${url("/api/mcp")}. Both are free, read only and need no key. The OpenAPI file is ${url("/api/v1/openapi.json")}. The page lists the routes and tools.`;
    return { id: s, title: p.title, text, url: url(p.path), metadata: { version: Q.version, referenceDate: Q.referenceDate } };
  }
  if (s.startsWith("hack:") && H) {
    const x = H.incidents.find((h) => h.id === s.slice(5)); if (!x) return null;
    return { id: s, title: `${x.name} hack, ${x.date}`, text: hackText(x), url: url(`${R.U.hacks}?q=${encodeURIComponent(x.name)}`), metadata: { source: "DefiLlama", date: x.date, amountUsd: x.amountUsd } };
  }
  const part = s.match(/^sector:([^:]+)(?::(.+))?$/i);
  if (part) {
    const id = sectorOf(part[1]), country = part[2] ? countryOf(part[2]) : null, v = id && (!part[2] || country) ? sectorView(id, country) : null;
    return v?.all.length ? sectorDoc(v) : null;
  }
  const { e } = one(s);
  return { id: `entity:${e.id}`, title: `${e.name} quantum readiness`, text: entityText(e), url: url(R.U.entity(e.id)), metadata: { grade: gradeOf(e), expectedLossPct: PCT(e.qel?.baseline), stage: e.stage, evidence: e.stageStatus, evidenceMeaning: meaning(e), checked: e.checked, changed: e.changed, updated: e.updated, version: Q.version, referenceDate: Q.referenceDate, cite: R.cite(e) } };
};

// Our own dated events: targets still ahead, targets that passed with no result on file, and launches. The page and the API share the order.
const dateJSON = (x) => ({ date: x.date, name: x.e.name, id: x.e.id, kind: R.dateKind(x.e), text: x.text, url: x.url, entityUrl: url(R.U.entity(x.e.id)) });
const datesJSON = (f = {}) => {
  data();
  const id = f.entity ? (() => { try { return one(f.entity).e.id; } catch { return null; } })() : null;
  const pick = (xs) => xs.filter((x) => (!f.entity || x.e.id === id) && (!f.kind || R.dateKind(x.e) === (f.kind === "chain" ? "chain" : "firm"))).map(dateJSON);
  return { ahead: pick(R.aheadRows()), passed: pick(R.missedRows()), launches: pick(R.liveRows()) };
};
const roadmapJSON = (f = {}) => {
  const { Q } = data();
  const T = Q.tracker; if (!T) return null;
  let rows = T.rows;
  if (f.kind) rows = rows.filter((r) => r.kind === f.kind);
  if (f.status) rows = rows.filter((r) => r.status === f.status);
  if (f.entity) {
    const n = norm(f.entity), own = T.rows.filter((r) => [r.id, r.name, r.ticker].some((x) => norm(x) === n)), id = own.length ? null : one(f.entity).e.id;
    rows = rows.filter((r) => (id ? r.entity === id : own.includes(r)));
  }
  const total = rows.length, offset = f.offset ?? 0;
  if (f.limit) rows = rows.slice(offset, offset + f.limit);
  return { source: T.source, url: T.url, author: T.author, license: T.license, credit: CREDITS.roadmap, checked: T.checked, note: "Third party summaries with their own links. Context only, never a grade input.", count: rows.length, ...(f.limit ? { total, offset, nextOffset: offset + rows.length < total ? offset + rows.length : undefined } : {}), rows: rows.map((r) => ({ ...r, entityUrl: r.entity ? url(R.U.entity(r.entity)) : null })) };
};
const roadmapText = () => { const r = roadmapJSON(), d = datesJSON(), li = (x) => `- ${x.date}, ${x.name}: ${x.text.replace(/\.$/, "")} (${x.url})`; return [
  "## Dates ahead, nearest first", "", `${d.ahead.length} dates that chains, firms and banks have set for themselves. Each links to the page it was read on. A date never changes a grade.`, "", ...d.ahead.map(li), "",
  ...(d.passed.length ? ["## Dates that have passed with no result on file", "", ...d.passed.map(li), ""] : []),
  "## What has gone live, latest first", "", ...d.launches.map(li), "", "## What postAIstatus.com records", "", ...(r ? [`Source: ${r.credit}. Checked ${r.checked}. ${r.note}`, "", ...r.rows.map((x) => `- ${x.name} (${x.kind}), ${x.status}${x.dateLabel ? `, ${x.dateLabel}` : ""}: ${x.headline}`)] : ["No data in this build."])].join("\n"); };

const inRange = (d, since, until) => (!since || d >= since) && (!until || d <= until);
// Incidents on a chain: linked to it by the build, or spelled that way by DefiLlama.
const onChain = (v) => {
  const { Q, H } = data(), n = norm(v), e = match(v).e, id = e?.sector === "chain" ? e.id : null, spelled = [...new Set(H.incidents.flatMap((x) => x.chains))];
  if (!id && !spelled.some((c) => norm(c) === n)) {
    const near = spelled.filter((c) => norm(c).startsWith(n.slice(0, 3)) || distance(norm(c), n.slice(0, 30)) < 3).slice(0, 5);
    throw new Ask(`No hack is recorded on a chain named "${String(v).slice(0, 80)}". ${near.length ? `Close names are ${near.join(", ")}.` : "Names such as Ethereum, BSC, Solana or Arbitrum work."}`);
  }
  return (x) => (id && (Q.hacks?.links?.[x.id] ?? []).includes(id)) || x.chains.some((c) => norm(c) === n);
};
const hacksFilter = (f = {}) => {
  const { Q, H } = data();
  if (!H) return [];
  const q = norm(f.query), ch = f.chain ? onChain(f.chain) : null, e = f.entity ? one(f.entity).e : null, cl = f.classification ? norm(f.classification) : null;
  const typed = (x) => norm(x.classification) === cl || norm(x.technique).includes(cl);
  if (cl && !H.incidents.some(typed)) throw new Ask(`No hack has the type "${String(f.classification).slice(0, 80)}". The types are ${[...new Set(H.incidents.map((x) => x.classification).filter(Boolean))].sort().join(", ")}.`);
  if (f.since && f.until && f.since > f.until) throw new Ask("since is later than until. Swap the two dates.");
  return H.incidents.filter((x) => inRange(x.date, f.since, f.until)
    && (!q || norm(`${x.name} ${x.technique ?? ""} ${x.classification ?? ""} ${x.description ?? ""}`).includes(q))
    && (!ch || ch(x))
    && (!e || (Q.hacks?.links?.[x.id] ?? []).includes(e.id))
    && (!cl || typed(x))
    && (f.min_usd == null || (x.amountUsd ?? 0) >= f.min_usd)
    && (!f.ai || x.ai));
};
const hackStats = (f = {}) => {
  const xs = hacksFilter(f), by = f.by ?? "year";
  const keyOf = { year: (x) => [x.date.slice(0, 4)], month: (x) => [x.date.slice(0, 7)], classification: (x) => [x.classification ?? "Unclassified"], technique: (x) => [x.technique ?? "Unknown"], chain: (x) => (x.chains.length ? x.chains : ["Not stated"]), target: (x) => [x.target ?? "Not stated"] }[by];
  if (!keyOf) return null;
  const m = new Map();
  for (const x of xs) for (const k of keyOf(x)) { const g = m.get(k) ?? { key: k, incidents: 0, reportedLossUsd: 0, largest: null }; g.incidents++; g.reportedLossUsd += x.amountUsd ?? 0; if (!g.largest || (x.amountUsd ?? 0) > g.largest.amountUsd) g.largest = { name: x.name, date: x.date, amountUsd: x.amountUsd ?? 0 }; m.set(k, g); }
  let groups = [...m.values()].map((g) => ({ ...g, reportedLossUsd: Math.round(g.reportedLossUsd) }));
  groups.sort(by === "year" || by === "month" ? (a, b) => b.key.localeCompare(a.key) : (a, b) => b.reportedLossUsd - a.reportedLossUsd);
  const groupCount = groups.length;
  if (f.top) groups = groups.slice(0, f.top);
  return { by, filters: { ...f, by: undefined }, groupCount, incidents: xs.length, reportedLossUsd: Math.round(xs.reduce((a, x) => a + (x.amountUsd ?? 0), 0)), groups, note: by === "chain" ? "An incident on several chains counts once per chain, with its full amount." : undefined, credit: CREDITS.hacks };
};
const hacksText = () => {
  const { H } = data(); if (!H) return "No hacks data.";
  const s = hackStats({ by: "year" }), c = hackStats({ by: "classification", top: 8 });
  return [`${H.count} crypto hacks and exploits since ${H.since} (${H.sinceLabel}), ${R.money(s.reportedLossUsd)} reported lost. ${CREDITS.hacks}. ${H.note}`, "",
    "By year:", ...s.groups.map((g) => `- ${g.key}: ${g.incidents} incidents, ${R.money(g.reportedLossUsd)}, largest ${g.largest.name} ${R.money(g.largest.amountUsd)}`), "",
    "By type:", ...c.groups.map((g) => `- ${g.key}: ${g.incidents} incidents, ${R.money(g.reportedLossUsd)}`), "",
    `AI mentions, reviewed by hand: ${H.incidents.filter((x) => x.ai).map((x) => `${x.name} (${x.date}, ${H.aiKinds[x.ai.kind]})`).join("; ") || "none"}. ${H.aiMethod}`].join("\n");
};

// One row of a list or a comparison: the grade, what it rests on, and a line ready to cite.
const MARKET = { cap: "market cap", tvl: "value locked", supply: "supply", oi: "open interest", equity: "market cap" };
const entityRow = (e) => ({
  id: e.id, name: e.name, sector: e.sector, country: e.country ?? undefined, symbol: e.symbol ?? undefined, grade: gradeOf(e), band: e.grade ?? undefined, rated: e.rated,
  expectedLossPct: e.qel ? { early: PCT(e.qel.early), baseline: PCT(e.qel.baseline), late: PCT(e.qel.late) } : undefined,
  stage: e.stage ?? undefined, stageLabel: e.stage == null ? undefined : R.scaleOf(e)[e.stage], evidence: e.stageStatus, evidenceMeaning: brief(e), evidenceType: e.evidenceType ?? undefined, headline: e.headline ?? undefined,
  valueUsd: e.market?.value == null ? undefined : Math.round(e.market.value), valueKind: e.market?.value == null ? undefined : MARKET[e.market.kind] ?? e.market.kind, updated: e.updated ?? undefined,
  url: url(R.U.entity(e.id)), cite: R.cite(e),
});
// Filters take the values the tools check first. sector and country also take the words people use for them.
const listEntities = (f = {}) => {
  const { Q } = data(), given = (v) => v != null && v !== "";
  const sector = given(f.sector) ? sectorOf(f.sector) : null, country = given(f.country) ? countryOf(f.country) : null, band = String(f.grade ?? "").toUpperCase();
  if (given(f.sector) && !sector) throw new Ask(`No sector is named "${String(f.sector).slice(0, 80)}". The sectors are ${Q.sectors.map((s) => s.id).join(", ")}.`);
  if (given(f.country) && !country) throw new Ask(`No country is named "${String(f.country).slice(0, 80)}". The countries are ${countryList().join(", ")}. The regions are ${Object.keys(N.REGIONS).join(", ")}.`);
  const q = norm(f.query), text = (e) => norm(`${e.name} ${e.id} ${e.symbol ?? ""} ${e.country ?? ""} ${[...(index().names.get(e) ?? [])].join(" ")}`);
  const xs = Q.entities.filter((e) => (!sector || e.sector === sector) && within(e, country)
    && (!band || (band.length === 1 ? e.grade === band : e.gradeFine === band)) && (!given(f.evidence) || (f.evidence === "documented" ? !held(e) : e.stageStatus === f.evidence))
    && (f.stage == null || e.stage === f.stage) && (f.rated == null || e.rated === f.rated) && (!q || text(e).includes(q)));
  // Each order starts with the best: lowest loss, highest stage, largest value, A to Z. asc and desc sort by the plain value.
  const by = { expected_loss: lossOf, stage: (e) => e.stage ?? -1, value: valueOf, name: (e) => e.name.toLowerCase() }[f.sort ?? "expected_loss"] ?? lossOf;
  const down = f.order ? f.order === "desc" : f.sort === "value" || f.sort === "stage", missing = (e) => f.sort === "value" && e.market?.value == null;
  xs.sort((a, b) => { const x = by(a), y = by(b); return missing(a) - missing(b) || (x === y ? 0 : (x < y ? -1 : 1) * (down ? -1 : 1)) || held(a) - held(b) || byStrength(a, b); });
  const limit = Math.max(1, Math.min(100, f.limit ?? 25)), offset = Math.max(0, f.offset ?? 0), low = xs.filter(held).length, rows = xs.slice(offset, offset + limit);
  const adrift = country && sector && index().placed.has(sector) === false; // a country filter on a sector that has none
  const summary = !xs.length ? `No entity matches these filters.${adrift ? ` ${nounOf(sector)} have no country in the data.` : ""}`
    : `${xs.length} ${xs.length === 1 ? "entity matches" : "entities match"}. ${low ? `${low === xs.length ? (low === 1 ? "It sits" : "All of them sit") : `${low} of them ${low === 1 ? "sits" : "sit"}`} at the model default because no public document was found, which is not a finding about ${low === 1 ? "it" : "them"}.` : `${xs.length === 1 ? "It has" : "All of them have"} public evidence behind the grade.`}`;
  return { summary, total: xs.length, atDefault: low, offset, limit, nextOffset: offset + rows.length < xs.length ? offset + rows.length : undefined, dataDate: Q.referenceDate, version: Q.version, entities: rows.map(entityRow) };
};

// The change log, newest first. An asset or venue follows a chain, so the changes of that chain count for it too.
const changesJSON = (f = {}) => {
  const { Q } = data(), e = f.entity ? one(f.entity).e : null, w = e ? weakest(e) : null, ids = new Set([e?.id, w?.id].filter(Boolean)), own = (c) => Q.byId.get(c.id)?.id ?? c.id;
  const xs = (Q.changes ?? []).filter((c) => (!f.kind || c.kind === f.kind) && (!f.since || c.date >= f.since) && (!e || ids.has(own(c)))), rows = xs.slice(0, f.limit ?? 20);
  const page = (c) => (c.id && Q.byId.has(c.id) ? url(R.U.entity(own(c))) : undefined);
  const note = !e ? undefined : xs.length ? (w ? `${e.name} takes its grade from ${w.name}, so the changes of ${w.name} are listed too.` : undefined) : `No change is logged for ${e.name}${f.since ? ` since ${f.since}` : ""}.`;
  return { dataDate: Q.referenceDate, total: xs.length, note, changes: rows.map((c) => ({ ...c, url: c.url ? absolute(c.url) : page(c), entityUrl: page(c) })) };
};

module.exports = {
  R, SITE, url, data, CREDITS, norm, findEntity, entityJSON, entityText, methodJSON, methodText, paperText, plain, search, fetchDoc,
  roadmapJSON, roadmapText, datesJSON, hacksFilter, hackStats, hackJSON, hackText, hacksText, listEntities, PCT,
  Ask, match, one, unmatched, named, meaning, weakest, held, coverage, countryOf, countryList, sectorOf, changesJSON, entityRow,
};
