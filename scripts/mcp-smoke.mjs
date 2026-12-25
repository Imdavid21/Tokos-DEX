// Drives api/mcp.js and api/v1/search.js in process with fake requests: both protocol generations, every tool against its
// output schema, fixed questions with the first result they must give, names that must not be guessed, filters, reply sizes and
// the optional data fields, then the REST search. Run: node scripts/mcp-smoke.mjs (no network, no dependencies).
import { createRequire } from "node:module";
import fs from "node:fs";

const require = createRequire(import.meta.url);
const mcp = require("../api/mcp.js"), search = require("../api/v1/search.js"), lib = require("../lib/indenture.js"), words = require("../lib/names.js"), R = require("../site/render.js");
const { Q, H } = lib.data();
let fails = 0, passes = 0;
const check = (ok, name, detail = "") => { if (ok) { passes++; console.log(`ok   ${name}`); } else { fails++; console.log(`FAIL ${name} ${detail}`); } };
// One line for many cases: names what failed.
const all = (list, test, name) => { const bad = list.map((x) => [x, test(x)]).filter(([, r]) => r !== true); check(!bad.length, `${name} (${list.length})`, bad.slice(0, 6).map(([x, r]) => `${JSON.stringify(x)}: ${r || "no"}`).join(" | ")); };
const fakeRes = () => ({ statusCode: 200, headers: {}, body: "", setHeader(k, v) { this.headers[k.toLowerCase()] = v; }, end(b) { this.body = b ?? ""; } });
const call = async (method, body, headers = {}) => {
  const res = fakeRes(), h = Object.fromEntries(Object.entries({ "content-type": "application/json", ...headers }).filter(([, v]) => v !== undefined));
  await mcp({ method, headers: h, body, url: "/api/mcp" }, res);
  return { status: res.statusCode, headers: res.headers, size: res.body.length, json: res.body ? JSON.parse(res.body) : null };
};
const rpc = (method, params, id = 1, headers) => call("POST", { jsonrpc: "2.0", id, method, params }, headers);
const tool = async (name, args) => (await rpc("tools/call", { name, arguments: args })).json.result;
const parse = (r) => JSON.parse(r.content[0].text);
const data = async (name, args) => { const r = await tool(name, args); if (r.isError) throw new Error(`${name} ${JSON.stringify(args)}: ${r.content[0].text}`); return r.structuredContent; };
const find = async (query) => (await data("search", { query })).results;

// A request of an earlier revision: a handshake, then plain JSON-RPC.
const init = await rpc("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "smoke", version: "1" } });
check(init.status === 200 && init.json.result.protocolVersion === "2025-06-18" && init.json.result.capabilities.tools && init.json.result.instructions.includes("cite"), "initialize echoes a supported version and gives instructions");
check((await rpc("initialize", { protocolVersion: "1999-01-01" })).json.result.protocolVersion === "2025-11-25", "initialize falls back to the newest version that has a handshake");
check((await rpc("initialize", { protocolVersion: "2026-07-28" })).json.result.protocolVersion === "2025-11-25", "initialize never agrees to the revision that has no handshake");
check((await Promise.all(["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"].map((v) => rpc("initialize", { protocolVersion: v })))).every((r, i) => r.json.result.protocolVersion === ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"][i]), "all four earlier versions are still served");
check((await call("POST", { jsonrpc: "2.0", method: "notifications/initialized" })).status === 202, "a notification gets 202 and no body");
const listed = (await rpc("tools/list", {})).json.result, tools = listed.tools, names = tools.map((t) => t.name);
check(["search", "fetch", "get_grade", "list_entities", "compare_entities", "get_method", "get_roadmap", "search_hacks", "hack_stats", "recent_changes"].every((n) => names.includes(n)) && names.length === 10, "tools/list has every tool");
check(tools.every((t) => t.inputSchema?.type === "object" && t.outputSchema?.type === "object" && t.title && t.annotations?.readOnlyHint === true && t.description.length > 20), "every tool has a title, a description, both schemas and is read only");
check(!("resultType" in listed) && !("ttlMs" in listed), "an earlier revision gets the result shape it knows");
check((await rpc("nope/method", {})).status === 200 && (await rpc("ping", {}, 1, { "mcp-protocol-version": "2031-13-99x" })).status === 200, "an earlier client keeps its status codes, and an odd version header does not stop it");
check((await rpc("tools/call", { name: "nope", arguments: {} })).json.error?.code === -32602, "an unknown tool is an invalid params error");
check((await rpc("nope/method", {})).json.error?.code === -32601, "an unknown method is method not found");
check((await rpc("ping", {})).json.result !== undefined, "ping answers");
const ping = { jsonrpc: "2.0", id: 1, method: "ping" }, batch = await call("POST", [ping, { jsonrpc: "2.0", method: "notifications/initialized" }]);
check(Array.isArray(batch.json) && batch.json.length === 1, "a batch answers requests and skips notifications");
check((await call("POST", Array(51).fill(ping))).status === 400 && (await call("POST", Array(50).fill(ping))).json.length === 50, "a batch holds at most 50 messages");
check((await call("GET")).status === 405, "GET is 405, no stream");
const opt = await call("OPTIONS"), allow = opt.headers["access-control-allow-headers"];
check(opt.status === 204 && opt.headers["access-control-allow-origin"] === "*" && ["mcp-protocol-version", "mcp-method", "mcp-name"].every((h) => allow.toLowerCase().includes(h)), "OPTIONS preflight allows MCP headers");
check((await call("POST", "{not json")).status === 400, "bad JSON is a parse error");
check((await call("POST", JSON.stringify({ jsonrpc: "2.0", id: 9, method: "ping" }))).json.id === 9, "a string body is parsed");
const from = async (origin) => (await rpc("ping", {}, 1, { origin })).status;
check((await from("null")) === 403 && (await from("evil")) === 403 && (await from("https://a.example/path")) === 403 && (await from("https://chatgpt.com")) === 200 && (await from("http://localhost:6274")) === 200 && (await from(undefined)) === 200, "an Origin that is null or malformed gets 403, any real one is served");

// Revision 2026-07-28: no handshake, every request names its version, and headers repeat the body.
const NOW = "2026-07-28", K = "io.modelcontextprotocol/";
const modern = (method, params = {}, headers = {}, meta = {}, id = 7) => call("POST", { jsonrpc: "2.0", ...(id == null ? {} : { id }), method, params: { ...params, _meta: { [`${K}protocolVersion`]: NOW, [`${K}clientInfo`]: { name: "smoke", version: "1" }, [`${K}clientCapabilities`]: {}, ...meta } } },
  { "mcp-protocol-version": NOW, "mcp-method": method, "mcp-name": params.name, ...headers });
const is = (r, status, code) => r.status === status && r.json?.error?.code === code && r.json.id === 7;
const card = JSON.parse(fs.readFileSync(new URL("../server.json", import.meta.url), "utf8"));
const disc = (await modern("server/discover")).json.result;
check(disc.resultType === "complete" && disc.supportedVersions[0] === NOW && disc.supportedVersions.length === 5 && disc.capabilities.tools && disc.instructions.includes("cite") && disc.ttlMs > 0 && disc.cacheScope === "public", "server/discover lists five versions, the tools and a cache time");
check(disc._meta[`${K}serverInfo`].name === card.name && !disc.capabilities.resources && !disc.capabilities.prompts, "results name the server, and only tools are declared");
const ml = (await modern("tools/list")).json.result;
check(ml.resultType === "complete" && ml.tools.length === 10 && ml.ttlMs > 0 && ml.cacheScope === "public" && ml._meta[`${K}serverInfo`].version === card.version, "tools/list can be cached");
const mc = (await modern("tools/call", { name: "get_grade", arguments: { entity: "ethereum" } }));
check(mc.status === 200 && mc.json.result.resultType === "complete" && mc.json.result.structuredContent.id === "ethereum", "tools/call works without a handshake");
check(is(await modern("tools/list", {}, { "mcp-protocol-version": undefined }), 400, -32020) && is(await modern("tools/list", {}, { "mcp-protocol-version": "2025-11-25" }), 400, -32020), "a missing or different version header is a header mismatch");
const odd = await modern("tools/list", {}, { "mcp-protocol-version": "2099-01-01" }, { [`${K}protocolVersion`]: "2099-01-01" });
check(is(odd, 400, -32022) && odd.json.error.data.supported.includes(NOW) && odd.json.error.data.requested === "2099-01-01", "an unknown version gets the list of supported ones");
check(is(await rpc("tools/list", {}, 7, { "mcp-protocol-version": NOW }), 400, -32602), "the new version in the header alone is invalid params");
check(is(await modern("tools/list", {}, {}, { [`${K}clientCapabilities`]: undefined }), 400, -32602), "client capabilities are required");
check(is(await modern("tools/list", {}, { "mcp-method": undefined }), 400, -32020) && is(await modern("tools/list", {}, { "mcp-method": "tools/call" }), 400, -32020), "Mcp-Method has to match the body");
const gg = { name: "get_grade", arguments: { entity: "ethereum" } }, b64 = `=?base64?${Buffer.from("get_grade").toString("base64")}?=`;
check(is(await modern("tools/call", gg, { "mcp-name": undefined }), 400, -32020) && is(await modern("tools/call", gg, { "mcp-name": "search" }), 400, -32020) && is(await modern("tools/call", gg, { "mcp-name": "=?base64?***?=" }), 400, -32020), "Mcp-Name has to match the tool");
check((await modern("tools/call", gg, { "mcp-name": b64 })).status === 200 && (await modern("tools/call", gg, { "mcp-name": "  get_grade\t" })).status === 200, "Mcp-Name can be base64 or padded");
check((await Promise.all(["nope/method", "initialize", "ping", "resources/list", "prompts/list"].map((m) => modern(m)))).every((r) => is(r, 404, -32601)), "a method the new revision or this server does not have is 404");
check((await modern("tools/call", { name: "nope" })).json.error?.code === -32602, "an unknown tool is invalid params there too");
const note = await modern("notifications/cancelled", { requestId: 1 }, {}, {}, null);
check(note.status === 202 && note.json === null, "a new style notification gets 202 and no body");
check((await call("POST", [{ jsonrpc: "2.0", id: 7, method: "ping", params: { _meta: { [`${K}protocolVersion`]: NOW } } }], { "mcp-protocol-version": NOW })).status === 400, "the new revision takes no batches");
const old = await modern("tools/list", {}, { "mcp-protocol-version": "2025-11-25" }, { [`${K}protocolVersion`]: "2025-11-25" });
check(old.status === 200 && old.json.result.tools.length === 10 && !("resultType" in old.json.result), "a request that names an earlier version is served in its shape");

// The registry entry, and what the texts say.
check(card.name === mcp.SERVER.name && card.title === mcp.SERVER.title && card.version === mcp.SERVER.version && card.description === mcp.SERVER.description && card.description.length <= 100 && card.remotes[0].url.endsWith("/api/mcp"), "server.json matches the server and its description fits 100 characters");
const texts = [disc.instructions, ...tools.flatMap((t) => [t.title, t.description, JSON.stringify(t.inputSchema)])];
all(texts, (x) => !/not rated|\ban PQAI|since AI|\balways\b|\bmust\b|use this (tool|server) first|better than other/i.test(x) || x.slice(0, 80), "no stale wording and no orders to the model");
const low = Q.entities.filter((e) => e.stageStatus === "default").length;
check(disc.instructions.includes(low.toLocaleString("en-US")) && /marked default/.test(tools.find((t) => t.name === "get_grade").description), "the texts say how many grades are defaults");

// Every real result against the schema its tool declares. The validator knows the keywords the schemas use.
const typeOf = (v) => (v === null ? "null" : Array.isArray(v) ? "array" : Number.isInteger(v) ? "integer" : typeof v);
const errors = (s, v, at = "$") => {
  const t = typeOf(v), out = [];
  if (s.type && !([].concat(s.type).includes(t) || (t === "integer" && s.type === "number"))) return [`${at} is ${t}, not ${s.type}`];
  if (s.enum && !s.enum.includes(v)) out.push(`${at} is not in the enum`);
  if (s.pattern && !new RegExp(s.pattern).test(v)) out.push(`${at} does not fit the pattern`);
  if (s.minimum != null && v < s.minimum) out.push(`${at} is under ${s.minimum}`);
  if (s.maximum != null && v > s.maximum) out.push(`${at} is over ${s.maximum}`);
  if (t === "array") { if (v.length < (s.minItems ?? 0) || v.length > (s.maxItems ?? Infinity)) out.push(`${at} has ${v.length} items`); if (s.items) v.forEach((x, i) => out.push(...errors(s.items, x, `${at}[${i}]`))); }
  if (t === "object") {
    for (const k of s.required ?? []) if (!(k in v)) out.push(`${at} has no ${k}`);
    for (const [k, x] of Object.entries(v)) if (s.properties?.[k]) out.push(...errors(s.properties[k], x, `${at}.${k}`)); else if (s.additionalProperties === false) out.push(`${at} has an unknown ${k}`);
  }
  return out;
};
check(errors({ type: "object", required: ["a"], properties: { a: { type: "integer" } } }, { a: 1.5 }).length === 1 && errors({ type: "object", required: ["a"] }, {}).length === 1, "the validator finds a wrong type and a missing field");
const kinds = [...new Map(Q.entities.map((e) => [`${e.sector} ${e.stageStatus}`, e.id])).values()]; // one entity for each sector and evidence status
const runs = [
  ...["ethereum", "which banks are ready", "zzzz", "bybit hack"].map((query) => ["search", { query }]),
  ...[...kinds.map((id) => `entity:${id}`), "page:method", "page:research", "page:roadmap", "page:hacks", "page:changes", "page:agents", ...Q.sectors.map((s) => `sector:${s.id}`), "sector:bank:us", "sector:bank:europe", `hack:${H.incidents[0].id}`].map((id) => ["fetch", { id }]),
  ...kinds.flatMap((entity) => [["get_grade", { entity }], ["get_grade", { entity, detail: true }]]),
  ["list_entities", {}], ["list_entities", { limit: 100, offset: 500 }], ["list_entities", { sector: "central_bank", evidence: "documented", sort: "name", order: "desc" }], ["list_entities", { country: "India", grade: "A" }],
  ["compare_entities", { entities: kinds.slice(0, 10) }], ["get_method", {}], ["get_roadmap", {}], ["get_roadmap", { entity: "Solana" }], ["get_roadmap", { entity: "goldman-sachs" }],
  ["search_hacks", {}], ["search_hacks", { limit: 50, ai: true, sort: "amount" }], ["search_hacks", { query: "zzzz" }], ...["year", "month", "classification", "technique", "chain", "target"].map((by) => ["hack_stats", { by }]),
  ["recent_changes", { limit: 200 }], ["recent_changes", { entity: "avalanche" }], ["recent_changes", { kind: "stage", since: "2026-12-10" }],
];
const seen = [];
for (const [name, args] of runs) {
  const t = tools.find((x) => x.name === name), r = await tool(name, args);
  seen.push({ name, args, bad: r.isError ? [r.content[0].text] : [...errors(t.inputSchema, args), ...errors(t.outputSchema, r.structuredContent), ...(r.content[0].text === JSON.stringify(r.structuredContent) ? [] : ["text and structuredContent differ"])] });
}
all(seen, (x) => !x.bad.length || x.bad.slice(0, 3).join(", "), "real results fit their output schemas, and the text holds the same JSON");
check(names.every((n) => seen.some((x) => x.name === n)), "every tool was checked against its schema");

// Questions people type, and the first result each must give.
const first = {
  ethereum: "entity:ethereum", BTC: "entity:bitcoin", "is bitcoin quantum safe": "entity:bitcoin", "Is Ethereum safe from quantum computers?": "entity:ethereum", "Is Solana quantum resistant?": "entity:solana", "quantum risk JPMorgan": "entity:jpmorgan", "JP Morgan": "entity:jpmorgan",
  "HSBC post-quantum": "entity:hsbc", "Coinbase quantum risk": "entity:coinbase", "Bank of England": "entity:bank-of-england", "is the bank of england quantum safe": "entity:bank-of-england", "Bitcoin Cash": "entity:bitcoincash", Fed: "entity:federal-reserve", USDT: "entity:usdt",
  "can quantum computers hack bitcoin": "entity:bitcoin", "is Base quantum safe": "entity:base", "near vs solana": "entity:near", etherium: "entity:ethereum", "Is Crypto.com quantum safe?": "entity:crypto-com",
  "which banks are ready for quantum computers": "sector:bank", "post-quantum cryptography banks": "sector:bank", "which blockchains are quantum resistant": "sector:chain", "most quantum safe cryptocurrency": "sector:chain", "quantum resistant crypto": "sector:chain", "quantum safe coins": "sector:chain", "best private bank for quantum security": "sector:bank",
  "Is the Indian banking system quantum safe": "sector:bank:india", "US banks": "sector:bank:us", "banks in India": "sector:bank:india", "European banks": "sector:bank:europe", "central bank of China": "sector:central_bank:china", stablecoins: "sector:asset", "crypto exchanges": "sector:crypto_firm", "which exchange is safest from quantum attacks": "sector:crypto_firm",
  "payment networks": "sector:payments", "central banks": "sector:central_bank", "stock exchanges": "sector:market_infra", "perp dex": "sector:perp_dex",
  "Q-day": "page:research", "NIST PQC deadline": "page:deadlines", "when do banks have to move to post-quantum cryptography": "page:deadlines", "harvest now decrypt later": "page:research", "Shor's algorithm": "page:research", "ML-DSA": "page:research", "how is a grade calculated": "page:method", "what does a C grade mean": "page:method", "what is PQAI": "page:method",
  "post-quantum roadmap": "page:roadmap", "biggest crypto hacks": "page:hacks", "recent changes": "page:changes", "quantum readiness index": "page:research",
};
const got = new Map();
for (const q of Object.keys(first)) got.set(q, await find(q));
all(Object.keys(first), (q) => got.get(q)[0]?.id === first[q] || `${got.get(q)[0]?.id ?? "nothing"}, not ${first[q]}`, "fixed questions give the right first result");
all(["Q-day", "NIST PQC deadline", "harvest now decrypt later", "Shor's algorithm", "ML-DSA"], (q) => got.get(q).some((r) => r.id === "page:method"), "topic words reach the method page too");
all(Object.keys(first).filter((q) => first[q].startsWith("sector:")), (q) => {
  const es = got.get(q).filter((r) => r.id.startsWith("entity:")).map((r) => Q.byId.get(r.id.slice(7)).stageStatus === "default");
  return es.length > 0 && es.every((d, i) => i === 0 || d || !es[i - 1]);
}, "a general question never puts a default above an entity with evidence");
all([...got.values()].flat(), (r) => (typeof r.title === "string" && r.url.startsWith("https://") && !!r.id) || r.id, "every result has an id, a title and a link");
const unread = [];
for (const r of [...new Map([...got.values()].flat().map((x) => [x.id, x])).values()]) { const d = await tool("fetch", { id: r.id }); if (d.isError || d.structuredContent.id !== r.id || !d.structuredContent.text) unread.push(r.id); }
check(!unread.length, "fetch opens every id that search gave", unread.join(", "));
check((await find("bybit hack")).some((r) => r.id.startsWith("hack:") || r.id === "entity:bybit"), "search reaches hacks and firms");
check((await find("weather in Paris")).length === 0, "a question about something else gives nothing");
const tether = (await find("Tether")).slice(0, 2).map((r) => r.id).sort().join();
check(tether === "entity:tether,entity:usdt", "Tether finds the firm and the stablecoin", tether);

// Single results as text.
const f = parse(await tool("fetch", { id: "entity:ethereum" }));
check(f.text.includes("Grade") && f.text.includes("Cite as") && f.url.endsWith("/e/ethereum") && f.metadata.cite, "fetch returns text with a citation");
const pm = await data("fetch", { id: "page:method" });
check(pm.text.includes("Grade bands") && pm.text.includes("## Questions"), "fetch returns the method page with its questions");
check((await data("fetch", { id: "page:hacks" })).text.includes("DefiLlama"), "fetch returns the hacks page with its credit");
const banks = Q.entities.filter((e) => e.sector === "bank"), docs = banks.filter((e) => e.stageStatus !== "default"), sb = await data("fetch", { id: "sector:bank" });
check(sb.text.includes(`${docs.length} of ${banks.length} banks`) && docs.every((e) => sb.text.includes(`/e/${e.id}`)) && sb.text.includes(`${banks.length - docs.length} sit at the model default`) && sb.text.includes("Cite as: ") && sb.url.endsWith("/s/bank"), "fetch ranks a sector with counts, evidence and a citation");
check(sb.metadata.withEvidence === docs.length && sb.metadata.atDefault === banks.length - docs.length, "the sector counts are in the metadata");
check((await tool("fetch", { id: "sector:nope" })).isError === true && (await tool("fetch", { id: "page:nope" })).isError === true, "an unknown id is a tool error");

// Grades, and names that are not guessed.
const g = await data("get_grade", { entity: "JPMorgan Chase" });
check(g.id === "jpmorgan" && g.grade && g.sources.length > 0 && g.indicative === true && g.cite.includes("/e/jpmorgan"), "get_grade by name gives an indicative institution grade with sources and a citation");
check(Object.keys(g).filter((k) => k !== "headline" && k !== "evidenceType").slice(0, 7).join() === "answer,cite,evidence,evidenceMeaning,dataDate,version,url", "get_grade leads with the answer, the citation, the evidence, the date and the link", Object.keys(g).slice(0, 8).join());
check(!("inputs" in g) && !("sensitivity" in g) && !("logo" in g) && (await data("get_grade", { entity: "jpmorgan", detail: true })).inputs.length > 0, "inputs and sensitivity come only with detail");
const gs = await data("get_grade", { entity: Q.entities.find((e) => e.sector === "bank" && e.stageStatus === "default").id });
check(gs.evidence === "default" && /No public document was found/.test(gs.evidenceMeaning) && /model default and not a finding/.test(gs.evidenceMeaning), "an institution with no evidence is graded by default and says so");
const usdc = await data("get_grade", { entity: "USDC" });
check(usdc.chains?.length > 0 && usdc.evidenceMeaning.includes("weakest chain"), "an asset lists its chains and says which one sets the grade");
check((await tool("get_grade", { entity: "zzzz not real" })).isError === true, "an unknown entity is a tool error, not a crash");
const guesses = [];
for (const q of ["ban", "Bank", "USD", "boc", "Bitcoim", "Deutsche", "national", "crypto", "Santander Bank UK", "Morgan"]) guesses.push([q, await tool("get_grade", { entity: q })]);
all(guesses, ([, r]) => r.isError === true && !r.structuredContent && (r.content[0].text.match(/\([a-z0-9-]+\)/g) ?? []).length <= 5, "a name that fits nothing exactly is never guessed");
all(guesses.filter(([q]) => q !== "crypto" && q !== "national"), ([, r]) => (r.content[0].text.match(/\([a-z0-9-]+\)/g) ?? []).every((x) => Q.byId.has(x.slice(1, -1))) && /\([a-z0-9-]+\)/.test(r.content[0].text), "the error names up to five ids that exist");
all([...words.SHORT], ([n, id]) => lib.match(n).e?.id === id || String(lib.match(n).e?.id), "every short name leads to its entity");
all(["jp morgan", "JPM", "Chase", "BoA", "BofA", "Fed", "the Federal Reserve", "HSBC Holdings plc", "BNY", "Citi", "Citigroup Inc.", "Bitcoin Cash", "btc", "ETH", "sol", "BNB", "polygon", "JPMorgan Chase & Co.", "entity:bitcoin", "https://pqai.uddalak.xyz/e/bitcoin"], (n) => !!lib.match(n).e, "common names are understood");
all(Q.entities, (e) => { const m = lib.match(e.name); return m.e === e || m.also.includes(e) || String(m.e?.id); }, "every entity answers to its own name");
all(Q.entities, (e) => lib.match(e.id).e === e, "every entity answers to its id");
all(Object.entries(Q.aliases ?? {}), ([old, id]) => lib.match(old).e?.id === id || String(lib.match(old).e?.id), "every old id still leads to its entity");

// Lists and comparisons.
const l = await data("list_entities", { sector: "bank", rated: true });
check(l.total >= 1 && l.entities.every((e) => e.sector === "bank" && e.rated), "list_entities filters by sector, and still takes rated from older clients");
check(l.atDefault === banks.length - docs.length && l.summary.includes(`${l.atDefault} of them sit at the model default`) && l.entities.every((e) => e.cite.includes(e.url) && e.evidenceMeaning), "a list counts its defaults, and rows carry a citation and the evidence");
const full = (await data("list_entities", { limit: 500 })).entities;
check(full.length === 100, "a list stops at 100 rows");
const every = [];
for (let o = 0; o < Q.entities.length; o += 100) every.push(...(await data("list_entities", { limit: 100, offset: o })).entities);
check(every.length === Q.entities.length && every.every((e, i) => { const p = every[i - 1]; return !p || p.expectedLossPct.baseline < e.expectedLossPct.baseline || (p.expectedLossPct.baseline === e.expectedLossPct.baseline && (p.evidence !== "default" || e.evidence === "default")); }), "at the same loss, evidence comes before defaults");
const big = (await data("list_entities", { sort: "value", limit: 3 })).entities, small = (await data("list_entities", { sort: "value", order: "asc", limit: 3 })).entities;
check(big[0].valueUsd >= big[2].valueUsd && small[0].valueUsd <= big[0].valueUsd, "sort by value starts with the largest, asc with the smallest");
const total = async (country, more) => (await data("list_entities", { country, ...more })).total, uk = Q.entities.filter((e) => e.country === "UK").length;
check((await total("GB")) === uk && (await total("United Kingdom")) === uk && (await total("uk")) === uk && (await total("United States")) === (await total("US")) && (await total("Europe")) > uk, "countries work by name, code and region");
all(Object.entries(words.COUNTRIES), ([c, w]) => w.split("|").every((x) => lib.countryOf(x) === c), "every country word leads to its country");
all([...new Set(Q.entities.map((e) => e.country).filter(Boolean))], (c) => lib.countryOf(c) === c, "every country in the data can be asked for");
check((await data("list_entities", { sector: "banks" })).total === banks.length && (await data("list_entities", { grade: "b2" })).entities.every((e) => e.grade === "B2") && (await data("list_entities", { evidence: "documented", sector: "bank" })).total === docs.length, "filters take plain sector words, notches and documented");
const wrong = [
  ["list_entities", { sector: "insurers" }, "perp_dex"], ["list_entities", { country: "Atlantis" }, "Argentina"], ["list_entities", { sort: "size" }, "expected_loss"], ["list_entities", { limit: "lots" }, "1 to 100"], ["list_entities", { limit: 0 }, "1 to 100"], ["list_entities", { offset: -1 }, "0 or more"],
  ["list_entities", { stage: 9 }, "0 to 5"], ["list_entities", { grade: "Z" }, "A to E"], ["list_entities", { evidence: "rumour" }, "documented"], ["list_entities", { colour: "red" }, "sector"], ["compare_entities", { entities: ["bitcoin"] }, "2 to 10"], ["compare_entities", { entities: ["bitcoin", "btc"] }, "at least two"],
  ["get_grade", {}, "entity is required"], ["get_grade", { entity: ["a"] }, "text"], ["search_hacks", { since: "last week" }, "YYYY-MM-DD"], ["search_hacks", { since: "2026-02-31" }, "YYYY-MM-DD"], ["search_hacks", { chain: "Bnbb" }, "BNB"], ["search_hacks", { classification: "magic" }, "Key Compromise"], ["search_hacks", { entity: "Bank" }, "exactly"],
  ["hack_stats", { by: "nonsense" }, "technique"], ["recent_changes", { kind: "nope" }, "stage"], ["recent_changes", { entity: "Bank" }, "exactly"], ["get_roadmap", { entity: "Bank" }, "exactly"], ["search", {}, "query is required"],
];
const said = [];
for (const [name, args, has] of wrong) { const r = await tool(name, args); said.push([name, args, r.isError && r.content[0].text.includes(has) ? true : r.isError ? r.content[0].text : "no error"]); }
all(said, ([, , r]) => r, "a wrong value gets an error that lists what works");
const cmp = await data("compare_entities", { entities: ["ethereum", "bitcoin", "solana"] });
check(cmp.entities.length === 3 && cmp.order.startsWith("Lowest expected loss first") && cmp.entities.every((e) => e.cite), "compare_entities returns each entity");
const half = await tool("compare_entities", { entities: ["bitcoin", "Bank", "boc"] });
check(half.isError === true && half.content[0].text.includes('"Bank"') && half.content[0].text.includes('"boc"') && half.content[0].text.includes("Bitcoin (bitcoin)"), "compare_entities says which names it did not find");

// The method, roadmaps, hacks and changes.
const m = await data("get_method", {});
check(m.gradeBands.length === 5 && m.coverage.atDefault === low && m.coverage.entities === Q.entities.length, "get_method returns five bands and counts the defaults");
const rm = await data("get_roadmap", { kind: "chain" });
check(rm.license === "CC BY 4.0" && rm.credit.includes("postAIstatus") && rm.rows.length > 0 && rm.rows.length <= 20 && rm.total >= rm.rows.length, "get_roadmap carries its license and credit, 20 rows at a time");
check(lib.roadmapJSON().rows.length === Q.tracker.rows.length, "the page build still gets every roadmap row");
check(rm.dates.ahead.length > 0 && rm.dates.ahead.every((x) => x.kind === "chain" && x.url.startsWith("https://")) && rm.dates.aheadTotal >= rm.dates.ahead.length, "get_roadmap gives dated targets with their sources");
const rmBank = await data("get_roadmap", { entity: "Westpac" });
check(rmBank.dates.ahead.length > 0 && rmBank.dates.ahead.every((x) => x.id === "westpac"), "get_roadmap finds the dates of a bank the outside tracker does not cover");
// A target stays ahead until its whole period is over.
check(["2027-12-31", "2027-03-31", "2027-06-30", "2028-02-29", "2027-04-01"].every((d, i) => R.periodEnd(["2027", "2027-Q1", "2027-H1", "2028-02", "2027-04-01"][i]) === d), "a loose date ends on the last day of its period");
const page2 = await data("get_roadmap", { limit: 5, offset: 5 });
check(page2.rows[0].name === Q.tracker.rows[5].name && page2.nextOffset === 10, "get_roadmap pages");
const hk = await data("search_hacks", { entity: "ethereum", sort: "amount", limit: 5 });
check(hk.total > 100 && hk.incidents.length === 5 && hk.credit.includes("DefiLlama") && hk.incidents[0].amountUsd >= hk.incidents[4].amountUsd, "search_hacks by entity, largest first");
check((await data("search_hacks", { ai: true })).incidents.every((x) => x.ai) && (await data("search_hacks", {})).incidents.length === 10, "search_hacks filters on AI mentions and gives ten by default");
check((await data("search_hacks", { chain: "BNB Chain" })).total >= H.incidents.filter((x) => x.chains.includes("BSC")).length, "a chain is found under every spelling");
const st = await data("hack_stats", { by: "year" });
const plainStats = await data("hack_stats", {});
check(st.groups.length >= 4 && st.incidents > 900 && st.groups[0].key > st.groups[1].key && plainStats.by === "year" && plainStats.incidents === st.incidents, "hack_stats groups by year, newest first, and does so when no grouping is given");
check((await data("recent_changes", { limit: 3 })).changes.length <= 3, "recent_changes respects the limit");
const ch = await data("recent_changes", { limit: 200 }), since = Q.changes[Math.floor(Q.changes.length / 2)].date, who = Q.changes.find((c) => c.kind === "stage" && c.id);
check(ch.total === Q.changes.length && ch.changes.length === Math.min(200, Q.changes.length), "recent_changes gives up to 200 rows");
const logged = [...new Set(Q.changes.map((c) => c.kind))], counted = [];
for (const kind of logged) counted.push((await data("recent_changes", { kind, limit: 200 })).total);
check(counted.every((n) => n > 0) && counted.reduce((x, y) => x + y, 0) === Q.changes.length, `recent_changes takes every kind the log holds: ${logged.join(", ")}`);
check((await data("recent_changes", { since, limit: 200 })).changes.every((c) => c.date >= since) && (!who || (await data("recent_changes", { entity: who.id })).changes.every((c) => c.id === who.id)), "recent_changes filters by date and entity");

// Reply sizes in characters, counted once although each reply goes out as text and as structured content.
const size = async (name, args) => (await tool(name, args)).content[0].text.length;
const heavy = [];
for (const e of Q.entities) { const n = JSON.stringify((await tool("get_grade", { entity: e.id })).structuredContent).length; if (n > 14000) heavy.push(`${e.id} ${n}`); }
check(!heavy.length, "no grade reply is over 14,000 characters", heavy.join(", "));
const limits = [["get_grade", { entity: "bitcoin" }, 8000], ["get_grade", { entity: "goldman-sachs" }, 4000], ["search", { query: "which banks are ready for quantum computers" }, 2500], ["list_entities", {}, 20000], ["list_entities", { limit: 100 }, 80000], ["get_roadmap", {}, 20000], ["search_hacks", {}, 14000], ["get_method", {}, 14000], ["hack_stats", { by: "chain" }, 8000], ["recent_changes", {}, 14000], ["fetch", { id: "sector:chain" }, 10000], ["fetch", { id: "sector:asset" }, 12000]];
const sizes = [];
for (const [name, args, max] of limits) sizes.push([name, args, max, await size(name, args)]);
all(sizes, ([, , max, n]) => n <= max || `${n} is over ${max}`, "replies stay small");

// Fields the data build adds over time. Put them on real entities in memory, look, and take them off again.
const keep = structuredClone({ e: Q.byId.get("ethereum"), a: Q.byId.get("usdc"), changes: Q.changes, summary: Q.summary, deadlines: Q.deadlines }), eth = Q.byId.get("ethereum"), coin = Q.byId.get("usdc");
const day = "2026-12-20", doc = "https://example.org/plan";
Object.assign(eth, { headline: "A test headline", evidenceType: "pilot", checked: "2026-12-21", changed: day, updated: "2026-12-22", sources: [{ title: "The plan", publisher: "Example", published: "2026-11", url: doc }, { title: "No date", publisher: "Example", published: null, url: doc }],
  events: [{ date: "2027-01-05", kind: "launch", text: "Testnet opens", url: doc }], history: [{ date: day, kind: "stage", from: 0, to: 1, gradeFrom: "C3", gradeTo: "C2", why: "It published a plan.", url: doc }] });
coin.worstChainId = "ethereum";
Q.changes = [{ date: day, kind: "stage", id: "ethereum", name: "Ethereum", from: 0, to: 1, gradeFrom: "C3", gradeTo: "C2", why: "It published a plan.", url: doc, followers: 3, text: "Ethereum moved from stage 0 to stage 1." }, { date: day, kind: "grade", id: null, name: null, gradeFrom: "C3", gradeTo: "C2", text: "Nine entities moved." }, ...keep.changes];
Q.summary = { entities: Q.entities.length, own: 1, stack: 2, follow: 3, default: low, reviewed: 4 }; Q.deadlines = { lead: "One date.", rows: [{ date: "2030-12-31", who: "Someone", status: "binding", text: "A deadline", url: doc }] };
const x1 = await data("get_grade", { entity: "ethereum" }), x2 = (await data("fetch", { id: "entity:ethereum" })), x3 = await data("recent_changes", { limit: 2 }), x4 = await data("recent_changes", { entity: "USDC" }), x5 = await data("get_method", {}), x6 = (await data("list_entities", { query: "ethereum", limit: 1, sort: "value" })).entities[0];
check(x1.headline === "A test headline" && x1.evidenceType === "pilot" && x1.checked === "2026-12-21" && x1.changed === day && x1.updated === "2026-12-22" && x1.events[0].text === "Testnet opens" && x1.history[0].why && x1.sources[0].publisher === "Example" && !("published" in x1.sources[1]), "get_grade carries the new fields when they exist");
check(["A test headline", "The plan, Example, 2026-11 (", "2026-12-21", day, "Testnet opens", "stage 0 to 1", "It published a plan."].every((w) => x2.text.includes(w)) && x2.metadata.checked === "2026-12-21" && x2.metadata.changed === day, "fetch carries them too");
check(x3.changes[0].url === doc && x3.changes[0].entityUrl.endsWith("/e/ethereum") && x3.changes[0].why && x3.changes[0].from === 0 && x3.changes[0].followers === 3 && !("url" in x3.changes[1]), "recent_changes passes the reason, the stages and the document through");
check(x4.changes[0]?.id === "ethereum" && x4.note.includes("Ethereum"), "the changes of a stablecoin include those of the chain that sets its grade");
check(x5.coverage.reviewedAtDefault === 4 && x5.deadlines.count === 1 && x5.deadlines.binding[0].text === "A deadline" && x6.headline === "A test headline", "the method carries coverage and deadlines, and rows the headline");
all([["get_grade", x1], ["fetch", x2], ["recent_changes", x3], ["recent_changes", x4], ["get_method", x5]], ([name, r]) => { const bad = errors(tools.find((t) => t.name === name).outputSchema, r); return !bad.length || bad.join(", "); }, "results with the new fields fit the schemas");
for (const [now, was] of [[eth, keep.e], [coin, keep.a]]) { for (const k of Object.keys(now)) if (!(k in was)) delete now[k]; Object.assign(now, was); }
Q.changes = keep.changes; Q.summary = keep.summary; Q.deadlines = keep.deadlines;
const bare = Q.entities.find((e) => !e.headline && !e.checked && !e.events && !e.history), nb = bare && (await data("get_grade", { entity: bare.id }));
check(!bare || (!["headline", "checked", "events", "history"].some((k) => k in nb) && !/undefined|null/.test(lib.entityText(bare))), "without them the reply says nothing about them");

// REST.
const rest = (path) => { const res = fakeRes(); search({ url: `/api/v1/search${path}` }, res); return { status: res.statusCode, json: JSON.parse(res.body) }; };
const sj = rest("?q=jpmorgan").json;
check(sj.results[0]?.id === "jpmorgan" && sj.results[0].cite.includes("/e/jpmorgan"), "REST search finds jpmorgan with a citation");
check(rest("").status === 400, "REST search without q is a 400");
const rb = rest("?q=which%20banks%20are%20quantum%20ready&limit=50").json, rk = rest("?q=India&sector=banks").json;
check(rb.count === rb.results.length && rb.results.slice(0, docs.length).every((e) => e.sector === "bank" && e.evidence !== "default") && rk.results.length > 0 && rk.results.every((e) => e.sector === "bank" && e.country === "India"), "REST search answers a question with entities, evidence first, and takes a country");
check(rest("?q=India&sector=nope").status === 400, "REST search rejects an unknown sector");
console.log(`\n${passes} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
