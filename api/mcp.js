// PQAI MCP server: stateless, streamable HTTP with plain JSON responses, read only, no key.
// search and fetch follow the shape ChatGPT research connectors expect. The other tools mirror the site:
// grades, lists, comparisons, the method, roadmaps, hacks database since AI and the change log.
const lib = require("../lib/indenture.js");

const VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];
const SECTORS = ["chain", "asset", "bank", "payments", "market_infra", "central_bank", "crypto_firm"];
const RO = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
const INSTRUCTIONS = [
  "PQAI grades quantum readiness for banks, payment networks, market infrastructure, central banks, crypto firms, assets and blockchains.",
  "A grade from Q-A (best) to Q-E (worst) bands the quantum expected loss: the share of value still exposed when a quantum computer can break today's signatures, averaged over arrival scenarios.",
  "Most graded entities are Q-C today and a few with a post-quantum path live sit in Q-B. Each band splits in thirds, 1 lowest loss to 3 highest, so compare the notch, expected loss and migration stage.",
  "Not rated means no public evidence has been reviewed yet. It is not a finding that no programme exists. Institution grades are indicative.",
  "When you use a grade, cite the entity page URL, the grade, the model version and the data date. Each result carries a ready citation.",
  "Roadmap rows are postAIstatus.com data under CC BY 4.0 and need that credit. Hacks are DefiLlama data. Neither ever moves a grade.",
].join(" ");

const str = (description, extra) => ({ type: "string", description, ...extra });
const TOOLS = [
  { name: "search", title: "Search PQAI", description: "Search quantum readiness grades for banks, blockchains, assets, payment networks, exchanges and central banks, plus the method pages and crypto hacks database since AI. Returns ids to pass to fetch.", inputSchema: { type: "object", properties: { query: str("Words to search for, such as a name, symbol, country or topic") }, required: ["query"] } },
  { name: "fetch", title: "Fetch a result", description: "Full text of one search result by id: a grade with its evidence, sources and a citation, a method page or a hack.", inputSchema: { type: "object", properties: { id: str("An id from search, such as entity:ethereum, page:method or hack:<id>") }, required: ["id"] } },
  { name: "get_grade", title: "Get a quantum readiness grade", description: "One entity's grade, expected loss under the early, baseline and late scenarios, migration stage, evidence, sources, roadmap, hacks and a citation.", inputSchema: { type: "object", properties: { entity: str("Entity id, name or symbol, such as ethereum, JPMorgan Chase or USDC") }, required: ["entity"] } },
  { name: "list_entities", title: "List entities", description: "Entities filtered by sector, country, grade, evidence, stage or text, sorted and paged.", inputSchema: { type: "object", properties: {
    sector: str("Sector", { enum: SECTORS }), country: str("Country or region as shown on the site, such as US, UK or India"),
    grade: str("Grade, or not_rated", { enum: ["Q-A", "Q-B", "Q-C", "Q-D", "Q-E", "not_rated"] }), evidence: str("Evidence status", { enum: ["primary", "inherited", "secondary", "default", "unrated"] }),
    stage: { type: "integer", minimum: 0, maximum: 5, description: "Migration stage" }, rated: { type: "boolean", description: "Only graded, or only not graded" },
    query: str("Text to match in the name, symbol or country"), sort: str("Sort key", { enum: ["expected_loss", "name", "value", "stage"] }), order: str("Sort order", { enum: ["asc", "desc"] }),
    limit: { type: "integer", minimum: 1, maximum: 200, default: 25 }, offset: { type: "integer", minimum: 0, default: 0 } } } },
  { name: "compare_entities", title: "Compare entities", description: "Two to ten entities side by side with grade, expected loss by scenario, stage and evidence.", inputSchema: { type: "object", properties: { entities: { type: "array", items: { type: "string" }, minItems: 2, maxItems: 10, description: "Entity ids, names or symbols" } }, required: ["entities"] } },
  { name: "get_method", title: "Get the method", description: "The quantum expected loss model: formula, arrival scenarios, grade bands, stage scales, evidence statuses and every parameter with its kind, range and sources.", inputSchema: { type: "object", properties: {} } },
  { name: "get_roadmap", title: "Get post-quantum roadmaps", description: "Published post-quantum roadmaps for chains and infrastructure from postAIstatus.com (CC BY 4.0, credit required). Context only.", inputSchema: { type: "object", properties: { entity: str("Name or id to filter on"), kind: str("chain or infra", { enum: ["chain", "infra"] }), status: str("Status", { enum: ["live", "in_progress", "planned", "research", "no_public_plan", "not_established"] }) } } },
  { name: "search_hacks", title: "Search the hacks database since AI", description: "Crypto hacks and exploits DefiLlama recorded since the public release of ChatGPT on 30 November 2022, filtered by text, chain, entity, type, dates, size or AI mention.", inputSchema: { type: "object", properties: {
    query: str("Text in the name, technique, type or description"), chain: str("Chain name as DefiLlama writes it, such as Ethereum or BSC"), entity: str("An PQAI entity id or name, such as ethereum or Bybit"),
    classification: str("Attack type or technique, such as Key Compromise"), since: str("Earliest date, YYYY-MM-DD"), until: str("Latest date, YYYY-MM-DD"),
    min_usd: { type: "number", minimum: 0, description: "Smallest reported loss in USD" }, ai: { type: "boolean", description: "Only incidents whose text mentions AI" },
    sort: str("date or amount", { enum: ["date", "amount"] }), limit: { type: "integer", minimum: 1, maximum: 100, default: 20 } } } },
  { name: "hack_stats", title: "Hack statistics", description: "Counts and reported losses of hacks database since AI, grouped by year, month, type, technique, chain or target, with optional filters.", inputSchema: { type: "object", properties: {
    by: str("Grouping", { enum: ["year", "month", "classification", "technique", "chain", "target"] }), since: str("Earliest date, YYYY-MM-DD"), until: str("Latest date, YYYY-MM-DD"),
    chain: str("Only this chain"), entity: str("Only incidents linked to this entity"), top: { type: "integer", minimum: 1, maximum: 100, description: "Keep the largest groups only" } }, required: ["by"] } },
  { name: "recent_changes", title: "Recent changes", description: "Stage, evidence and grade changes and new entities from recent builds.", inputSchema: { type: "object", properties: { kind: str("Change kind", { enum: ["stage", "evidence", "grade", "added", "removed"] }), limit: { type: "integer", minimum: 1, maximum: 80, default: 20 } } } },
].map((t) => ({ ...t, annotations: { title: t.title, ...RO } }));

class Bad extends Error {}
const need = (v, msg) => { if (v == null || v === "") throw new Bad(msg); return v; };
const asJSON = (obj) => ({ content: [{ type: "text", text: JSON.stringify(obj, null, 1) }], structuredContent: obj });
const entityOr = (q) => { const e = lib.findEntity(need(q, "entity is required")); if (!e) throw new Bad(`No entity matches "${q}". Try search first.`); return e; };

const call = (name, a = {}) => {
  const { Q } = lib.data();
  switch (name) {
    case "search": {
      const results = lib.search(need(a.query, "query is required"), { limit: 10 });
      return { content: [{ type: "text", text: JSON.stringify({ results }) }] };
    }
    case "fetch": {
      const doc = lib.fetchDoc(need(a.id, "id is required"));
      if (!doc) throw new Bad(`Nothing found for id "${a.id}".`);
      return { content: [{ type: "text", text: JSON.stringify(doc) }] };
    }
    case "get_grade": return asJSON(lib.entityJSON(entityOr(a.entity)));
    case "list_entities": return asJSON(lib.listEntities(a));
    case "compare_entities": {
      const list = Array.isArray(a.entities) ? a.entities.slice(0, 10) : [];
      if (list.length < 2) throw new Bad("Give two to ten entities.");
      const rows = list.map((q) => { const e = lib.findEntity(q); return e ? { ...lib.entityJSON(e, true), cite: lib.R.cite(e) } : { query: q, error: "No match" }; });
      return asJSON({ referenceDate: Q.referenceDate, version: Q.version, entities: rows, note: "Most graded entities are Q-C today and a few with a post-quantum path live sit in Q-B. Each band splits in thirds, 1 lowest loss to 3 highest, so compare the notch, expected loss and migration stage." });
    }
    case "get_method": return asJSON(lib.methodJSON());
    case "get_roadmap": return asJSON(lib.roadmapJSON(a) ?? { error: "No roadmap data in this build." });
    case "search_hacks": {
      let xs = lib.hacksFilter(a);
      if (a.sort === "amount") xs = [...xs].sort((x, y) => (y.amountUsd ?? 0) - (x.amountUsd ?? 0));
      const limit = Math.max(1, Math.min(100, a.limit ?? 20));
      return asJSON({ total: xs.length, reportedLossUsd: Math.round(xs.reduce((s, x) => s + (x.amountUsd ?? 0), 0)), incidents: xs.slice(0, limit).map(lib.hackJSON), credit: lib.CREDITS.hacks, note: "Ordinary hacks, not quantum attacks. Context only, never a grade input." });
    }
    case "hack_stats": {
      const s = lib.hackStats(a);
      if (!s) throw new Bad("by must be year, month, classification, technique, chain or target.");
      return asJSON(s);
    }
    case "recent_changes": {
      const xs = (Q.changes ?? []).filter((c) => !a.kind || c.kind === a.kind).slice(0, Math.max(1, Math.min(80, a.limit ?? 20)));
      return asJSON({ referenceDate: Q.referenceDate, changes: xs.map((c) => ({ ...c, url: c.id ? lib.url(lib.R.U.entity(c.id)) : null })) });
    }
    default: return null;
  }
};

const rpc = (m) => {
  const ok = (result) => ({ jsonrpc: "2.0", id: m.id, result }), fail = (code, message) => ({ jsonrpc: "2.0", id: m.id ?? null, error: { code, message } });
  if (!m || typeof m !== "object" || m.jsonrpc !== "2.0" || typeof m.method !== "string") return { jsonrpc: "2.0", id: m?.id ?? null, error: { code: -32600, message: "Invalid request" } };
  if (m.id === undefined) return null; // a notification, such as notifications/initialized
  switch (m.method) {
    case "initialize": {
      const v = m.params?.protocolVersion;
      return ok({ protocolVersion: VERSIONS.includes(v) ? v : VERSIONS[0], capabilities: { tools: { listChanged: false } }, serverInfo: { name: "pqai", title: "PQAI quantum readiness", version: lib.data().Q.version, websiteUrl: lib.url("/agents") }, instructions: INSTRUCTIONS });
    }
    case "ping": return ok({});
    case "tools/list": return ok({ tools: TOOLS });
    case "resources/list": return ok({ resources: [] });
    case "resources/templates/list": return ok({ resourceTemplates: [] });
    case "prompts/list": return ok({ prompts: [] });
    case "tools/call": {
      const name = m.params?.name;
      if (!TOOLS.some((t) => t.name === name)) return fail(-32602, `Unknown tool: ${name}`);
      try { return ok(call(name, m.params?.arguments ?? {})); }
      catch (e) { if (e instanceof Bad) return ok({ content: [{ type: "text", text: e.message }], isError: true }); console.error(e); return ok({ content: [{ type: "text", text: "The tool failed. Try again or use the JSON API at /api/v1." }], isError: true }); }
    }
    default: return fail(-32601, `Method not found: ${m.method}`);
  }
};

const cors = (res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS, DELETE");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Accept, Authorization, Mcp-Session-Id, Mcp-Protocol-Version, Last-Event-ID");
  res.setHeader("Access-Control-Expose-Headers", "Mcp-Session-Id, Mcp-Protocol-Version");
};
const send = (res, code, obj) => { res.statusCode = code; if (obj === undefined) return res.end(); res.setHeader("Content-Type", "application/json; charset=utf-8"); res.end(JSON.stringify(obj)); };
const readBody = async (req) => {
  let b;
  try { b = req.body; } catch { return { bad: true }; }
  if (b !== undefined && b !== null && !Buffer.isBuffer(b) && typeof b !== "string") return { value: b };
  let raw = typeof b === "string" ? b : Buffer.isBuffer(b) ? b.toString("utf8") : "";
  if (!raw && req.readable !== false && typeof req.on === "function") raw = await new Promise((ok, no) => { let s = ""; req.on("data", (c) => (s += c)); req.on("end", () => ok(s)); req.on("error", no); });
  try { return { value: JSON.parse(raw) }; } catch { return { bad: true }; }
};

module.exports = async (req, res) => {
  cors(res);
  if (req.method === "OPTIONS") return send(res, 204);
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST, OPTIONS");
    return send(res, 405, { jsonrpc: "2.0", id: null, error: { code: -32000, message: "This MCP endpoint takes JSON-RPC over POST and does not open a stream. Add it to an MCP client as a streamable HTTP server. Docs: " + lib.url("/agents") } });
  }
  const body = await readBody(req);
  if (body.bad) return send(res, 400, { jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } });
  const msgs = Array.isArray(body.value) ? body.value : [body.value];
  const out = msgs.map(rpc).filter(Boolean);
  if (!out.length) return send(res, 202);
  return send(res, 200, Array.isArray(body.value) ? out : out[0]);
};
module.exports.TOOLS = TOOLS;
