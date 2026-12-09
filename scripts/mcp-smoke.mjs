// Drives api/mcp.js and api/v1/search.js in process with fake requests: the MCP handshake, every tool, errors,
// batching and CORS, then the REST search. Run: node scripts/mcp-smoke.mjs (no network, no dependencies).
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const mcp = require("../api/mcp.js");
const search = require("../api/v1/search.js");
let fails = 0, passes = 0;
const check = (ok, name, detail = "") => { if (ok) { passes++; console.log(`ok   ${name}`); } else { fails++; console.log(`FAIL ${name} ${detail}`); } };
const fakeRes = () => ({ statusCode: 200, headers: {}, body: "", setHeader(k, v) { this.headers[k.toLowerCase()] = v; }, end(b) { this.body = b ?? ""; } });
const call = async (method, body) => {
  const res = fakeRes();
  await mcp({ method, headers: { "content-type": "application/json" }, body, url: "/api/mcp" }, res);
  return { status: res.statusCode, headers: res.headers, json: res.body ? JSON.parse(res.body) : null };
};
const rpc = (method, params, id = 1) => call("POST", { jsonrpc: "2.0", id, method, params });
const tool = async (name, args) => (await rpc("tools/call", { name, arguments: args })).json.result;
const parse = (r) => JSON.parse(r.content[0].text);

const init = await rpc("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "smoke", version: "1" } });
check(init.status === 200 && init.json.result.protocolVersion === "2025-06-18" && init.json.result.capabilities.tools && init.json.result.instructions.includes("cite"), "initialize echoes a supported version and gives instructions");
check((await rpc("initialize", { protocolVersion: "1999-01-01" })).json.result.protocolVersion === "2025-11-25", "initialize falls back to the newest version");
check((await call("POST", { jsonrpc: "2.0", method: "notifications/initialized" })).status === 202, "a notification gets 202 and no body");
const tools = (await rpc("tools/list", {})).json.result.tools;
const names = tools.map((t) => t.name);
check(["search", "fetch", "get_grade", "list_entities", "compare_entities", "get_method", "get_roadmap", "search_hacks", "hack_stats", "recent_changes"].every((n) => names.includes(n)), "tools/list has every tool");
check(tools.every((t) => t.inputSchema?.type === "object" && t.annotations?.readOnlyHint === true && t.description.length > 20), "every tool has a schema, a description and is read only");

const s = parse(await tool("search", { query: "ethereum" }));
check(s.results[0]?.id === "entity:ethereum" && s.results[0].url.endsWith("/e/ethereum") && s.results[0].title, "search finds ethereum first, in the shape ChatGPT expects");
check(parse(await tool("search", { query: "bybit hack" })).results.some((r) => r.id.startsWith("hack:") || r.id === "entity:bybit"), "search reaches hacks and firms");
const f = parse(await tool("fetch", { id: s.results[0].id }));
check(f.text.includes("Grade") && f.text.includes("Cite as") && f.url.endsWith("/e/ethereum") && f.metadata.cite, "fetch returns text with a citation");
check(parse(await tool("fetch", { id: "page:method" })).text.includes("Grade bands"), "fetch returns the method page");
check(parse(await tool("fetch", { id: "page:hacks" })).text.includes("DefiLlama"), "fetch returns the hacks page with its credit");
const g = (await tool("get_grade", { entity: "JPMorgan Chase" })).structuredContent;
check(g.id === "jpmorgan" && g.grade && g.sources.length > 0 && g.indicative === true && g.cite.includes("/e/jpmorgan"), "get_grade by name gives an indicative institution grade with sources and a citation");
check((await tool("get_grade", { entity: "goldman-sachs" })).structuredContent.evidence === "default", "an institution with no evidence is graded by default and says so");
check((await tool("get_grade", { entity: "USDC" })).structuredContent.chains?.length > 0, "an asset lists its chains");
const l = (await tool("list_entities", { sector: "bank", rated: true })).structuredContent;
check(l.total >= 1 && l.entities.every((e) => e.sector === "bank" && e.rated), "list_entities filters by sector and grade");
check((await tool("compare_entities", { entities: ["ethereum", "bitcoin", "solana"] })).structuredContent.entities.length === 3, "compare_entities returns each entity");
check((await tool("get_method", {})).structuredContent.gradeBands.length === 5, "get_method returns five bands");
const rm = (await tool("get_roadmap", { kind: "chain" })).structuredContent;
check(rm.license === "CC BY 4.0" && rm.credit.includes("postAIstatus") && rm.rows.length > 0, "get_roadmap carries its license and credit");
const hk = (await tool("search_hacks", { entity: "ethereum", sort: "amount", limit: 5 })).structuredContent;
check(hk.total > 100 && hk.incidents.length === 5 && hk.credit.includes("DefiLlama") && hk.incidents[0].amountUsd >= hk.incidents[4].amountUsd, "search_hacks by entity, largest first");
check((await tool("search_hacks", { ai: true })).structuredContent.incidents.every((x) => x.ai), "search_hacks filters on AI mentions");
const st = (await tool("hack_stats", { by: "year" })).structuredContent;
check(st.groups.length >= 4 && st.incidents > 900 && st.groups[0].key > st.groups[1].key, "hack_stats groups by year, newest first");
check((await tool("hack_stats", { by: "nonsense" })).isError === true, "hack_stats rejects an unknown grouping");
check((await tool("recent_changes", { limit: 3 })).structuredContent.changes.length <= 3, "recent_changes respects the limit");
check((await tool("get_grade", { entity: "zzzz not real" })).isError === true, "an unknown entity is a tool error, not a crash");
check((await rpc("tools/call", { name: "nope", arguments: {} })).json.error?.code === -32602, "an unknown tool is an invalid params error");
check((await rpc("nope/method", {})).json.error?.code === -32601, "an unknown method is method not found");
check((await rpc("ping", {})).json.result !== undefined, "ping answers");
const batch = await call("POST", [{ jsonrpc: "2.0", id: 1, method: "ping" }, { jsonrpc: "2.0", method: "notifications/initialized" }]);
check(Array.isArray(batch.json) && batch.json.length === 1, "a batch answers requests and skips notifications");
check((await call("GET")).status === 405, "GET is 405, no stream");
const opt = await call("OPTIONS");
check(opt.status === 204 && opt.headers["access-control-allow-origin"] === "*" && /mcp-protocol-version/i.test(opt.headers["access-control-allow-headers"]), "OPTIONS preflight allows MCP headers");
check((await call("POST", "{not json")).status === 400, "bad JSON is a parse error");
check((await call("POST", JSON.stringify({ jsonrpc: "2.0", id: 9, method: "ping" }))).json.id === 9, "a string body is parsed");

const sres = fakeRes();
search({ url: "/api/v1/search?q=jpmorgan" }, sres);
const sj = JSON.parse(sres.body);
check(sj.results[0]?.id === "jpmorgan" && sj.results[0].cite.includes("/e/jpmorgan"), "REST search finds jpmorgan with a citation");
const s2 = fakeRes(); search({ url: "/api/v1/search" }, s2);
check(s2.statusCode === 400, "REST search without q is a 400");
console.log(`\n${passes} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
