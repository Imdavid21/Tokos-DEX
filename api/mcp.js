// PQAI MCP server: stateless streamable HTTP with plain JSON responses, read only, no key.
// One endpoint serves two kinds of client. Revision 2026-07-28 has no handshake: each request names its protocol version in
// params._meta and repeats the version, the method and the tool name in headers. Earlier revisions open with initialize and
// keep the answers and status codes they always had. search and fetch return the shape ChatGPT connectors expect.
const lib = require("../lib/indenture.js");
const { Ask } = lib;

const LATEST = "2026-07-28", LEGACY = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"], VERSIONS = [LATEST, ...LEGACY];
// The name, title, version and description match server.json, and the smoke test checks that.
const SERVER = { name: "xyz.uddalak.pqai/quantum-readiness", title: "PQAI quantum readiness", version: "1.1.0", description: "Quantum readiness grades for banks, blockchains, stablecoins, exchanges and payment networks", websiteUrl: lib.url("/agents") };
const SECTORS = ["chain", "asset", "perp_dex", "bank", "payments", "market_infra", "central_bank", "crypto_firm"];
const RO = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
const TTL = 3600000; // the data rebuilds every six hours, the tools change only with a deploy
const n0 = (x) => x.toLocaleString("en-US");
// Facts about the data, for clients that show them to the model.
const instructions = () => {
  const c = lib.coverage();
  return [
    "PQAI grades how ready banks, blockchains, stablecoins, exchanges, payment networks, central banks and market infrastructure are for quantum computers.",
    "Grades run from A, the lowest expected loss, to E. Each band splits in thirds, so B1 is better than B3.",
    "Expected loss is the share of value still exposed when a quantum computer can break today's signatures, averaged over arrival scenarios.",
    `${n0(c.withEvidence)} of ${n0(c.entities)} entities have public evidence behind the grade. The other ${n0(c.atDefault)} sit at a marked default because no public document was found, which is not a finding about them.`,
    "Institution grades are indicative and rest on public statements only. An asset or trading venue takes the grade of the weakest chain it is tracked on.",
    "Each grade comes with a line ready to cite that holds the page link, the model version and the data date.",
    "Roadmap rows are postAIstatus.com data under CC BY 4.0, and hacks are DefiLlama data. Neither sets a grade.",
  ].join(" ");
};

// Schemas. Outputs list the fields a caller can count on as required, and leave room for more.
const str = (description, extra) => ({ type: "string", description, ...extra });
const num = (description) => ({ type: "number", description });
const int = (description, minimum, maximum, preset) => ({ type: "integer", description, ...(minimum == null ? {} : { minimum }), ...(maximum == null ? {} : { maximum }), ...(preset == null ? {} : { default: preset }) });
const list = (items, description) => ({ type: "array", items, ...(description ? { description } : {}) });
const obj = (properties, required, description) => ({ type: "object", ...(description ? { description } : {}), properties, ...(required?.length ? { required } : {}) });
const input = (properties, required) => ({ ...obj(properties, required), additionalProperties: false });
const day = (description) => str(`${description}, YYYY-MM-DD`, { pattern: "^\\d{4}-\\d{2}-\\d{2}$" });
const LOSS = obj({ early: num("If quantum computers arrive early"), baseline: num("On the baseline scenario, the one a grade uses"), late: num("If they arrive late") }, ["baseline"], "Expected loss in percent of value");
const EVIDENCE = str("What the stage rests on: primary, secondary, inherited or default");
const MEANS = str("The evidence status in plain words");
const CITE = str("A line ready to cite, with the page link, model version and data date");
const DATED = { dataDate: str("Date of the data"), version: str("Model version") };
const ROW = obj({
  id: str("Entity id"), name: str("Name"), sector: str("Sector id"), country: str("Country"), symbol: str("Symbol"), grade: str("Grade with its notch, A1 to E3"), band: str("Grade band, A to E"), expectedLossPct: LOSS,
  stage: int("Migration stage, 0 to 5"), stageLabel: str("The stage in words"), evidence: EVIDENCE, evidenceMeaning: MEANS, evidenceType: str("Kind of document, for institutions"), headline: str("The evidence in one line"),
  valueUsd: num("Market value in USD"), valueKind: str("What the value measures"), updated: str("When the evidence shown last changed"), url: str("Entity page"), cite: CITE,
}, ["id", "name", "sector", "grade", "evidence", "evidenceMeaning", "url", "cite"]);
const SOURCE = obj({ title: str("Title"), publisher: str("Publisher"), published: str("Date published"), url: str("Link") });
const DATE_ROW = obj({ date: str("A day, month, quarter, half or year"), name: str("Who"), id: str("Entity id"), kind: str("chain or firm"), text: str("What is planned or went live"), url: str("Document") }, ["date", "name", "text", "url"]);
const EVENT = obj({ date: str("Date"), kind: str("Kind"), text: str("What happened"), url: str("Document") });
const CHANGE = obj({ date: str("Date"), kind: str("Kind of change"), id: str("Entity id"), name: str("Entity name"), text: str("The change in words"), from: int("Stage before"), to: int("Stage after"), gradeFrom: str("Grade before"), gradeTo: str("Grade after"), why: str("Reason"), url: str("The document behind the change, or the entity page when the log holds none"), entityUrl: str("Entity page") }, ["date", "kind", "text"]);
const GROUPS = ["year", "month", "classification", "technique", "chain", "target"];
const HACK = obj({ id: str("Incident id"), date: str("Date"), name: str("Name"), classification: str("Attack type"), technique: str("Technique"), amountUsd: num("Reported loss in USD"), returnedUsd: num("Returned in USD"), chains: list({ type: "string" }), target: str("Target"), description: str("What happened"), url: str("Page"), entities: list({ type: "object" }, "Entities the incident is linked to") }, ["id", "date", "name"]);

const TOOLS = [
  { name: "search", title: "Search quantum readiness grades",
    description: "Find quantum readiness grades by name, ticker, country or sector. Covers banks, blockchains, stablecoins, exchanges, payment networks and central banks. Takes plain questions too, such as is Bitcoin quantum safe or which banks are preparing for quantum computers. Returns ids for fetch.",
    inputSchema: input({ query: str("A name, ticker, country, sector or question") }, ["query"]),
    outputSchema: obj({ results: list(obj({ id: str("Id for fetch"), title: str("Title"), url: str("Page") }, ["id", "title", "url"])) }, ["results"]) },
  { name: "fetch", title: "Read a search result",
    description: "Full text of one search result. That is an entity with its grade, what the grade rests on and a citation, a sector ranking, the method, the research note, or one crypto hack.",
    inputSchema: input({ id: str("An id from search, such as entity:ethereum, sector:bank, page:method or hack:<id>") }, ["id"]),
    outputSchema: obj({ id: str("Id"), title: str("Title"), text: str("Full text"), url: str("Page"), metadata: obj({}, null, "Grade, evidence, dates and citation where they apply") }, ["id", "title", "text", "url"]) },
  { name: "get_grade", title: "Get a quantum readiness grade",
    description: "How ready one bank, blockchain, coin, stablecoin, exchange or payment network is for quantum computers. Gives the grade from A to E, expected loss, migration stage, the public documents behind it where any were found, and a line ready to cite. Most entities have no public document and sit at a marked default. Takes an id, an exact name, a ticker or a common short name.",
    inputSchema: input({ entity: str("Entity id, name, ticker or short name, such as ethereum, JPMorgan Chase, USDC or Fed"), detail: { type: "boolean", default: false, description: "Add the model inputs with their sources, sensitivity and the full stage scale" } }, ["entity"]),
    outputSchema: obj({ answer: str("The grade and the reason in plain words"), headline: str("The evidence in one line"), cite: CITE, evidence: EVIDENCE, evidenceMeaning: MEANS, evidenceType: str("Kind of document, for institutions"), ...DATED, url: str("Entity page"),
      checked: str("When the evidence was last checked"), changed: str("When the stage last changed"), updated: str("When the evidence shown last changed"), alsoNamed: list(obj({ id: str("Entity id"), name: str("Name"), sector: str("Sector id") }), "Other entities the same name stands for"),
      id: str("Entity id"), name: str("Name"), sector: str("Sector id"), country: str("Country"), symbol: str("Symbol"), grade: str("Grade with its notch, A1 to E3"), band: str("Grade band, A to E"), grades: obj({ early: str("Early arrival"), baseline: str("Baseline"), late: str("Late arrival") }), expectedLossPct: LOSS,
      stage: int("Migration stage, 0 to 5"), stageLabel: str("The stage in words"), indicative: { type: "boolean", description: "True for institutions, which are graded from public statements only" }, basis: str("Why this stage"), sources: list(SOURCE, "Public documents, empty at the default"),
      events: list(EVENT, "Dated events"), history: list({ type: "object" }, "Logged stage and evidence changes, newest first"), chains: list({ type: "object" }, "Chains an asset or venue is tracked on") },
    ["answer", "cite", "evidence", "evidenceMeaning", "dataDate", "version", "url", "id", "name", "sector", "grade", "sources"]) },
  { name: "list_entities", title: "Rank and filter entities",
    description: "Entities ranked by quantum readiness and filtered by sector, country, grade, stage or evidence. Answers questions such as the most quantum resistant blockchains, or US banks with a public post-quantum plan. The evidence value documented leaves out entities graded by default.",
    inputSchema: input({
      sector: str("Sector id. perp_dex is perpetual exchanges, market_infra is stock exchanges and clearing houses, crypto_firm is crypto exchanges, custodians, wallets and stablecoin issuers", { enum: SECTORS }), country: str("Country name or code, or a region, such as US, United Kingdom, India or Europe"),
      grade: str("Band A to E, or a notch such as B2"), evidence: str("What the grade rests on. documented means any public evidence", { enum: ["documented", "primary", "secondary", "inherited", "default"] }), stage: int("Migration stage, 0 no plan to 5 complete", 0, 5),
      query: str("Text in the name, symbol or country"), sort: str("Order by this. Each starts with the best or largest", { enum: ["expected_loss", "stage", "value", "name"], default: "expected_loss" }), order: str("Force the direction, asc is smallest first", { enum: ["asc", "desc"] }),
      limit: int("Rows to return, at most 100", 1, 100, 25), offset: int("Rows to skip", 0, null, 0) }),
    outputSchema: obj({ summary: str("How many match and how many of them sit at the default"), total: int("Matches"), atDefault: int("Matches at the default"), offset: int("Rows skipped"), limit: int("Rows asked for"), nextOffset: int("Offset of the next page"), ...DATED, entities: list(ROW) }, ["summary", "total", "atDefault", "dataDate", "version", "entities"]) },
  { name: "compare_entities", title: "Compare entities",
    description: "Two to ten entities side by side. Each has its grade, expected loss by scenario, migration stage, what the grade rests on and a line ready to cite.",
    inputSchema: input({ entities: { type: "array", items: { type: "string" }, minItems: 2, maxItems: 10, description: "Entity ids, names, tickers or short names" } }, ["entities"]),
    outputSchema: obj({ order: str("The entities from lowest to highest expected loss"), atDefault: int("How many sit at the default"), ...DATED, note: str("How to read the grades"), entities: list(ROW) }, ["order", "dataDate", "version", "entities"]) },
  { name: "get_method", title: "How grades are calculated",
    description: "How PQAI turns a migration stage into a grade. Gives the arrival scenarios, every parameter with its source, the grade bands, the stages and what each evidence status means. Also counts how many entities have evidence and how many sit at the default.",
    inputSchema: input({}),
    outputSchema: obj({ name: str("Name of the model"), version: str("Model version"), status: str("Model status"), referenceDate: str("Date of the data"), url: str("Method page"), summary: str("The model in words"), formula: str("The formula"), gradeBands: list({ type: "object" }), scenarios: list({ type: "object" }), stageScale: obj({}), evidence: obj({}), coverage: obj({}), parameters: obj({}), rules: list({ type: "string" }) }, ["name", "version", "summary", "formula", "gradeBands", "scenarios", "parameters"]) },
  { name: "get_roadmap", title: "Post-quantum roadmaps",
    description: "What is coming and when: dates that blockchains, exchanges, custodians, payment firms and banks have set for post-quantum steps, nearest first, and what has gone live, each read by PQAI on the linked page. Also roadmap rows from postAIstatus.com under CC BY 4.0, which asks for credit. A date or a roadmap never sets a grade.",
    inputSchema: input({ entity: str("Name, ticker or id of one blockchain, firm, bank or project"), kind: str("Blockchains or infrastructure", { enum: ["chain", "infra"] }), status: str("Roadmap status", { enum: ["live", "in_progress", "planned", "research", "no_public_plan", "not_established"] }), limit: int("Rows to return, at most 100", 1, 100, 20), offset: int("Rows to skip", 0, null, 0) }),
    outputSchema: obj({ source: str("Source"), url: str("Source link"), license: str("License"), credit: str("Credit line"), checked: str("When the source was last checked"), note: str("What the rows are"), count: int("Rows in this reply"), total: int("Matches"), offset: int("Rows skipped"), nextOffset: int("Offset of the next page"), rows: list(obj({ name: str("Name"), kind: str("chain or infra"), status: str("Status"), headline: str("Headline") }, ["name", "kind", "status"])), dates: obj({ ahead: list(DATE_ROW, "Dates still ahead, nearest first"), aheadTotal: int("Dates ahead that match"), passed: list(DATE_ROW, "Dates that passed with no result on file"), passedTotal: int("Passed dates that match"), launches: list(DATE_ROW, "What has gone live, latest first"), launchesTotal: int("Launches that match") }, ["ahead", "launches"], "Dates read by PQAI on the linked pages") }, ["license", "credit", "count", "total", "rows"]) },
  { name: "search_hacks", title: "Search crypto hacks",
    description: "Ordinary crypto hacks and exploits since 30 November 2022, from DefiLlama. They are not quantum attacks and never set a grade. Filter by text, chain, entity, attack type, date, size or AI mention.",
    inputSchema: input({ query: str("Text in the name, technique, type or description"), chain: str("Blockchain, such as Ethereum or BSC"), entity: str("Entity id, name or ticker, such as ethereum or Bybit"), classification: str("Attack type or technique, such as Key Compromise"), since: day("Earliest date"), until: day("Latest date"),
      min_usd: { type: "number", minimum: 0, description: "Smallest reported loss in USD" }, ai: { type: "boolean", description: "Only incidents that mention AI" }, sort: str("Newest or largest first", { enum: ["date", "amount"], default: "date" }), limit: int("Incidents to return, at most 50", 1, 50, 10), offset: int("Incidents to skip", 0, null, 0) }),
    outputSchema: obj({ total: int("Matches"), reportedLossUsd: num("Reported loss of all matches in USD"), offset: int("Incidents skipped"), nextOffset: int("Offset of the next page"), incidents: list(HACK), credit: str("Credit line"), note: str("What the incidents are") }, ["total", "reportedLossUsd", "incidents", "credit", "note"]) },
  { name: "hack_stats", title: "Count crypto hacks",
    description: "Counts and reported losses of ordinary crypto hacks since 30 November 2022, grouped by year, month, attack type, technique, chain or target. They are not quantum attacks and never set a grade.",
    inputSchema: input({ by: str("Grouping. classification is the attack type", { enum: GROUPS, default: "year" }), since: day("Earliest date"), until: day("Latest date"), chain: str("Only this blockchain"), entity: str("Only incidents linked to this entity"), top: int("Keep the largest groups only. Technique and chain keep 25 when this is left out", 1, 200) }),
    outputSchema: obj({ by: str("Grouping"), incidents: int("Incidents counted"), reportedLossUsd: num("Reported loss in USD"), groupCount: int("Groups before top is applied"), groups: list(obj({ key: str("Group"), incidents: int("Incidents"), reportedLossUsd: num("Reported loss in USD"), largest: obj({}) }, ["key", "incidents", "reportedLossUsd"])), credit: str("Credit line"), note: str("What the incidents are") }, ["by", "incidents", "reportedLossUsd", "groups", "credit"]) },
  { name: "recent_changes", title: "What changed in the grades",
    description: "Stage, evidence and grade changes, model updates, and entities added, renamed or removed, newest first. Gives the reason and the document where the log holds them. Filter by entity, kind or date.",
    inputSchema: input({ entity: str("Entity id, name or ticker"), kind: str("Kind of change", { enum: ["stage", "evidence", "grade", "added", "renamed", "removed", "model"] }), since: day("Earliest date"), limit: int("Rows to return, at most 200", 1, 200, 20) }),
    outputSchema: obj({ dataDate: str("Date of the data"), total: int("Matches"), note: str("What the rows cover"), changes: list(CHANGE) }, ["dataDate", "total", "changes"]) },
].map((t) => ({ ...t, annotations: { title: t.title, ...RO } }));

// Arguments. A value the schema does not allow gets a message that lists what does work. Numbers sent as text are read, a limit
// above the maximum becomes the maximum, and rated is still taken from clients that hold an older tool list.
const OLD = { list_entities: { rated: { type: "boolean" } } }, LOOSE = new Set(["search", "fetch"]);
const GRADE = /^[A-E][1-3]?$/i;
const isDay = (v) => { const d = new Date(`${v}T00:00:00Z`); return !Number.isNaN(+d) && d.toISOString().slice(0, 10) === v; };
const args = (tool, given) => {
  const S = tool.inputSchema, P = { ...S.properties, ...OLD[tool.name] }, a = given ?? {}, out = {};
  if (typeof a !== "object" || Array.isArray(a)) throw new Ask("arguments must be an object.");
  const odd = Object.keys(a).filter((k) => !Object.hasOwn(P, k));
  if (odd.length && !LOOSE.has(tool.name)) throw new Ask(`${tool.name} has no argument named ${odd.slice(0, 5).join(", ")}. It takes ${Object.keys(S.properties).join(", ") || "none"}.`);
  for (const [k, p] of Object.entries(P)) {
    let v = a[k];
    if (v == null || (typeof v === "string" && !v.trim())) {
      if (S.required?.includes(k)) throw new Ask(`${k} is required. ${p.description}.`);
      if (p.default !== undefined) out[k] = p.default;
      continue;
    }
    if (p.type === "string") {
      if (!["string", "number"].includes(typeof v)) throw new Ask(`${k} must be text. ${p.description}.`);
      v = String(v).trim();
      if (k === "sector") v = lib.sectorOf(v) ?? v; // banks, blockchains and exchanges work too
      if (p.enum) { const w = v.toLowerCase().replace(/[\s-]+/g, "_"), hit = p.enum.find((x) => x === w); if (!hit) throw new Ask(`${k} must be one of ${p.enum.join(", ")}.`); v = hit; }
      if (p.pattern && !isDay(v)) throw new Ask(`${k} must be a date written as YYYY-MM-DD, such as 2026-01-31.`);
      if (k === "grade" && GRADE.test(v) === false) throw new Ask("grade must be a band from A to E or a notch such as B2.");
    } else if (p.type === "integer" || p.type === "number") {
      const x = typeof v === "string" ? Number(v) : v, whole = p.type === "integer";
      if (typeof x !== "number" || !Number.isFinite(x) || (whole && !Number.isInteger(x)) || (p.minimum != null && x < p.minimum) || (p.maximum != null && x > p.maximum && k !== "limit" && k !== "top")) {
        throw new Ask(`${k} must be a ${whole ? "whole " : ""}number ${p.maximum == null ? `of ${p.minimum} or more` : `from ${p.minimum} to ${p.maximum}`}.`);
      }
      v = p.maximum != null ? Math.min(x, p.maximum) : x;
    } else if (p.type === "boolean") {
      if (typeof v === "string" && /^(true|false)$/i.test(v)) v = v.toLowerCase() === "true";
      if (typeof v !== "boolean") throw new Ask(`${k} must be true or false.`);
    } else if (p.type === "array") {
      if (!Array.isArray(v) || v.some((x) => typeof x !== "string" || !x.trim()) || v.length < p.minItems || v.length > p.maxItems) throw new Ask(`${k} must be a list of ${p.minItems} to ${p.maxItems} names.`);
    }
    out[k] = v;
  }
  return out;
};

// Replies. The text holds the same JSON as structuredContent, without line breaks. Fields with no value are left out.
const tidy = (x) => (Array.isArray(x) ? x.map(tidy) : x && typeof x === "object" ? Object.fromEntries(Object.entries(x).filter(([, v]) => v != null).map(([k, v]) => [k, tidy(v)])) : x);
const reply = (o) => { const structuredContent = tidy(o); return { content: [{ type: "text", text: JSON.stringify(structuredContent) }], structuredContent }; };
const NOTE = "Grades run from A, the lowest loss, to E. Each band splits in thirds, so B1 is better than B3.";
const HACKS = "Ordinary hacks, not quantum attacks. They are context and never set a grade.";

const RUN = {
  search: (a) => ({ results: lib.search(a.query, { limit: 10 }) }),
  fetch: (a) => { const doc = lib.fetchDoc(a.id); if (!doc) throw new Ask(`Nothing has the id "${a.id.slice(0, 80)}". The search tool gives ids such as entity:ethereum, sector:bank and page:method.`); return doc; },
  get_grade: (a) => {
    const { e, also } = lib.one(a.entity), { Q } = lib.data();
    const { answer, headline, cite, evidence, evidenceMeaning, evidenceType, url, checked, changed, updated, logo, inputs, sensitivity, stageScale, aliases, model, events, history, ...rest } = lib.entityJSON(e);
    return {
      answer, headline, cite, evidence, evidenceMeaning: lib.meaning(e), evidenceType, dataDate: Q.referenceDate, version: Q.version, url, checked, changed, updated,
      alsoNamed: also.length ? also.map((x) => ({ id: x.id, name: x.name, sector: x.sector })) : undefined,
      ...rest, events: a.detail ? events : events?.slice(-10), history: a.detail ? history : history?.slice(0, 10), model, ...(a.detail ? { stageScale, inputs, sensitivity, aliases, logo } : {}),
    };
  },
  list_entities: (a) => lib.listEntities(a),
  compare_entities: (a) => {
    const { Q } = lib.data(), seen = a.entities.map((q) => ({ q, ...lib.match(q) })), lost = seen.filter((x) => !x.e), found = [...new Set(seen.map((x) => x.e).filter(Boolean))];
    if (lost.length) throw new Ask(`${lost.map((x) => lib.unmatched(x.q)).join(" ")}${found.length ? ` These matched: ${found.map(lib.named).join(", ")}.` : ""}`);
    if (found.length < 2) throw new Ask(`Those names all mean ${lib.named(found[0])}. Give at least two entities.`);
    const rows = found.map(lib.entityRow), sorted = [...rows].sort((x, y) => (x.expectedLossPct?.baseline ?? 999) - (y.expectedLossPct?.baseline ?? 999)), low = found.filter(lib.held).length;
    return { order: `Lowest expected loss first: ${sorted.map((x) => `${x.name} ${x.grade}${x.expectedLossPct ? ` at ${x.expectedLossPct.baseline}%` : ""}`).join(", ")}.`, atDefault: low, dataDate: Q.referenceDate, version: Q.version,
      note: `${NOTE}${low ? ` ${low === 1 ? "One of these sits" : `${low} of these sit`} at the model default because no public document was found.` : ""}`, entities: rows };
  },
  get_method: () => lib.methodJSON(),
  get_roadmap: (a) => {
    const r = lib.roadmapJSON(a);
    if (!r) throw new Ask("This build holds no roadmap data.");
    const d = lib.datesJSON(a), n = Math.min(a.limit, 25), cut = (xs, k) => xs.slice(0, Math.min(n, k)).map(({ entityUrl, ...x }) => x), dates = a.status || a.offset ? null : { ahead: cut(d.ahead, n), aheadTotal: d.ahead.length, passed: cut(d.passed, 10), passedTotal: d.passed.length, launches: cut(d.launches, 10), launchesTotal: d.launches.length };
    const out = { ...r, ...(dates ? { dates } : {}) };
    return a.entity && !r.total ? { ...out, note: `The postAIstatus.com data has no row for "${a.entity.slice(0, 80)}" with these filters. ${r.note}` } : out;
  },
  search_hacks: (a) => {
    const xs = lib.hacksFilter(a), rows = (a.sort === "amount" ? [...xs].sort((x, y) => (y.amountUsd ?? 0) - (x.amountUsd ?? 0)) : xs).slice(a.offset, a.offset + a.limit);
    return { total: xs.length, reportedLossUsd: Math.round(xs.reduce((s, x) => s + (x.amountUsd ?? 0), 0)), offset: a.offset, nextOffset: a.offset + rows.length < xs.length ? a.offset + rows.length : undefined,
      incidents: rows.map((x) => { const { credit, defillamaId, language, ...h } = lib.hackJSON(x); return { ...h, url: lib.url(`${lib.R.U.hacks}?q=${encodeURIComponent(x.name)}`) }; }), credit: lib.CREDITS.hacks, note: HACKS };
  },
  hack_stats: (a) => { const s = lib.hackStats({ ...a, top: a.top ?? (a.by === "technique" || a.by === "chain" ? 25 : undefined) }); return { ...s, note: [HACKS, s.note].filter(Boolean).join(" ") }; },
  recent_changes: (a) => lib.changesJSON(a),
};
const callTool = (tool, given) => {
  try { return reply(RUN[tool.name](args(tool, given))); } catch (e) {
    if (!(e instanceof Ask)) console.error(e);
    return { content: [{ type: "text", text: e instanceof Ask ? e.message : `The tool failed. The same data is at ${lib.url("/api/v1/openapi.json")}.` }], isError: true };
  }
};

// Messages.
const ok = (id, result) => ({ jsonrpc: "2.0", id, result });
const fail = (id, code, message, data) => ({ jsonrpc: "2.0", ...(id === undefined ? {} : { id }), error: { code, message, ...(data ? { data } : {}) } });
const isMessage = (m) => !!m && typeof m === "object" && !Array.isArray(m) && m.jsonrpc === "2.0" && typeof m.method === "string";
const findTool = (m) => TOOLS.find((t) => t.name === m.params?.name);
const discover = () => ({ supportedVersions: VERSIONS, capabilities: { tools: {} }, instructions: instructions(), ttlMs: TTL, cacheScope: "public" });

// Revisions 2024-11-05 to 2025-11-25.
const legacy = (m) => {
  if (!isMessage(m)) return fail(m?.id ?? null, -32600, "Invalid request");
  if (m.id === undefined) return null; // a notification, such as notifications/initialized
  const id = m.id;
  switch (m.method) {
    case "initialize": { const v = m.params?.protocolVersion; return ok(id, { protocolVersion: LEGACY.includes(v) ? v : LEGACY[0], capabilities: { tools: { listChanged: false } }, serverInfo: SERVER, instructions: instructions() }); }
    case "ping": return ok(id, {});
    case "server/discover": return ok(id, discover());
    case "tools/list": return ok(id, { tools: TOOLS });
    case "resources/list": return ok(id, { resources: [] });
    case "resources/templates/list": return ok(id, { resourceTemplates: [] });
    case "prompts/list": return ok(id, { prompts: [] });
    case "tools/call": { const t = findTool(m); return t ? ok(id, callTool(t, m.params.arguments)) : fail(id, -32602, `Unknown tool: ${m.params?.name}`); }
    default: return fail(id, -32601, `Method not found: ${m.method}`);
  }
};

// Revision 2026-07-28. A request belongs to it when the body names a protocol version in _meta or the header names this date or a later one.
const META = "io.modelcontextprotocol/", claim = (m) => m?.params?._meta?.[`${META}protocolVersion`];
const header = (req, name) => { const v = req.headers?.[name]; return v == null ? null : String(Array.isArray(v) ? v[0] : v).replace(/^[ \t]+|[ \t]+$/g, ""); };
const isModern = (req, body) => {
  if ([body].flat().some((m) => claim(m) !== undefined)) return true;
  const v = header(req, "mcp-protocol-version");
  return body?.method !== "initialize" && /^\d{4}-\d{2}-\d{2}$/.test(v ?? "") && v >= LATEST;
};
// A name that a header cannot carry as it is comes as =?base64?...?=.
const unwrap = (v) => {
  const b = /^=\?base64\?(.*)\?=$/i.exec(v ?? "");
  if (!b) return v;
  return b[1].length % 4 === 0 && /^[A-Za-z0-9+/]*={0,2}$/.test(b[1]) ? Buffer.from(b[1], "base64").toString("utf8") : null;
};
// Returns the HTTP status and the message.
const modern = (req, m) => {
  if (Array.isArray(m)) return [400, fail(undefined, -32600, `Protocol version ${LATEST} takes one message per request and has no batches.`)];
  if (!isMessage(m)) return [400, fail(m?.id ?? undefined, -32600, "Invalid request")];
  const id = m.id, v = claim(m), head = header(req, "mcp-protocol-version"), caps = m.params?._meta?.[`${META}clientCapabilities`];
  if (typeof v !== "string") return [400, fail(id, -32602, `params._meta must hold ${META}protocolVersion.`)];
  if (head !== v) return [400, fail(id, -32020, `The MCP-Protocol-Version header is ${head == null ? "missing" : `"${head}"`} and the body says "${v}". They must match.`)];
  if (LEGACY.includes(v)) { const r = legacy(m); return r ? [200, r] : [202]; }
  if (v !== LATEST) return [400, fail(id, -32022, "Unsupported protocol version", { supported: VERSIONS, requested: v })];
  if (!caps || typeof caps !== "object" || Array.isArray(caps)) return [400, fail(id, -32602, `params._meta must hold ${META}clientCapabilities, and it can be an empty object.`)];
  if (header(req, "mcp-method") !== m.method) return [400, fail(id, -32020, `The Mcp-Method header must be ${m.method}, as in the body.`)];
  if (m.method === "tools/call" && (header(req, "mcp-name") == null || unwrap(header(req, "mcp-name")) !== m.params.name)) return [400, fail(id, -32020, "The Mcp-Name header must be the tool name, as in params.name.")];
  if (id === undefined) return [202];
  const done = (r) => [200, ok(id, { resultType: "complete", ...r, _meta: { [`${META}serverInfo`]: SERVER } })];
  switch (m.method) {
    case "server/discover": return done(discover());
    case "tools/list": return m.params.cursor == null ? done({ tools: TOOLS, ttlMs: TTL, cacheScope: "public" }) : [200, fail(id, -32602, "Unknown cursor. The tool list has one page.")];
    case "tools/call": { const t = findTool(m); return t ? done(callTool(t, m.params.arguments)) : [200, fail(id, -32602, `Unknown tool: ${m.params.name}`)]; }
    default: return [404, fail(id, -32601, `Method not found: ${m.method}`)];
  }
};

// HTTP.
const cors = (res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS, DELETE");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Accept, Authorization, Mcp-Session-Id, Mcp-Protocol-Version, Mcp-Method, Mcp-Name, Last-Event-ID");
  res.setHeader("Access-Control-Expose-Headers", "Mcp-Session-Id, Mcp-Protocol-Version");
};
const send = (res, code, body) => { res.statusCode = code; if (body === undefined) return res.end(); res.setHeader("Content-Type", "application/json; charset=utf-8"); res.end(JSON.stringify(body)); };
const readBody = async (req) => {
  let b;
  try { b = req.body; } catch { return { bad: true }; }
  if (b !== undefined && b !== null && !Buffer.isBuffer(b) && typeof b !== "string") return { value: b };
  let raw = typeof b === "string" ? b : Buffer.isBuffer(b) ? b.toString("utf8") : "";
  if (!raw && req.readable !== false && typeof req.on === "function") raw = await new Promise((yes, no) => { let s = ""; req.on("data", (c) => (s += c)); req.on("end", () => yes(s)); req.on("error", no); });
  try { return { value: JSON.parse(raw) }; } catch { return { bad: true }; }
};
const MAX_BATCH = 50;

module.exports = async (req, res) => {
  cors(res);
  // The data is public and the server keeps no session, so any site may call it. An Origin that is null or not a scheme, host and port is refused.
  const origin = header(req, "origin");
  if (origin != null && !/^[a-z][a-z0-9+.-]*:\/\/[^\s/?#@]+$/i.test(origin)) return send(res, 403, fail(undefined, -32600, "The Origin header is not a valid origin."));
  if (req.method === "OPTIONS") return send(res, 204);
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST, OPTIONS");
    return send(res, 405, fail(null, -32600, `This MCP endpoint takes JSON-RPC over POST and opens no stream. An MCP client connects to it as a streamable HTTP server. Docs: ${lib.url("/agents")}`));
  }
  const body = await readBody(req);
  if (body.bad) return send(res, 400, fail(null, -32700, "Parse error"));
  if (isModern(req, body.value)) return send(res, ...modern(req, body.value));
  const many = Array.isArray(body.value);
  if (many && body.value.length > MAX_BATCH) return send(res, 400, fail(null, -32600, `A batch holds at most ${MAX_BATCH} messages.`));
  const out = (many ? body.value : [body.value]).map(legacy).filter(Boolean);
  if (!out.length) return send(res, 202);
  return send(res, 200, many ? out : out[0]);
};
Object.assign(module.exports, { TOOLS, SERVER, VERSIONS });
