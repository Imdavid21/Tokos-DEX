// Writes the deployable site into dist/ (or --out DIR): the static app, the data, one prerendered HTML page per
// route, and what machines read: robots.txt, sitemap.xml, llms.txt, llms-full.txt and the JSON API under /api/v1.
// Pages are drawn by site/render.js, the code the browser runs, so a crawler that runs no JavaScript reads what a
// person sees. Vercel runs this as the build command. Run scripts/build-quantum.mjs first when the data changes.
// SITE_URL overrides the canonical origin, which defaults to https://pqai.uddalak.xyz.
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const oi = process.argv.indexOf("--out");
const OUT = path.resolve(oi > 0 ? process.argv[oi + 1] : path.join(root, "dist"));
const lib = require("../lib/indenture.js");
const { R } = lib;
const SITE = lib.SITE();
const { Q, H, P } = lib.data();
const t0 = Date.now();

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });
for (const f of fs.readdirSync(path.join(root, "site"))) if (f !== "index.html") fs.cpSync(path.join(root, "site", f), path.join(OUT, f), { recursive: true });
fs.cpSync(path.join(root, "data"), path.join(OUT, "data"), { recursive: true });
let files = 0;
const write = (rel, body) => { const p = path.join(OUT, rel); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, body); files++; };
const json = (rel, obj) => write(rel, JSON.stringify(obj) + "\n");

// Structured data
const ORG = { "@type": "Organization", "@id": `${SITE}/#org`, name: "PQAI", url: `${SITE}/` };
const DATASET = {
  "@type": "Dataset", "@id": `${SITE}/#dataset`, name: "PQAI quantum readiness grades", url: `${SITE}/`,
  description: `Quantum readiness grades and quantum expected loss for ${Q.entities.length} banks, payment networks, market infrastructure, central banks, crypto firms, assets and blockchains, with the migration stage, evidence and sources behind each.`,
  creator: { "@id": ORG["@id"] }, publisher: { "@id": ORG["@id"] }, isAccessibleForFree: true, dateModified: Q.referenceDate, version: Q.version,
  keywords: ["quantum readiness", "post-quantum cryptography", "PQC migration", "quantum expected loss", "Q-Day", "blockchain quantum risk", "bank quantum readiness"],
  variableMeasured: ["Quantum expected loss", "Quantum readiness grade", "Migration stage", "Evidence status"],
  measurementTechnique: "Quantum expected loss: exposed share integrated against a lognormal arrival density fitted to the Global Risk Institute 2025 expert survey",
  distribution: [{ "@type": "DataDownload", encodingFormat: "application/json", contentUrl: `${SITE}/api/v1/entities.json` }],
};
const crumbs = (items) => ({ "@type": "BreadcrumbList", itemListElement: items.map(([name, p], i) => ({ "@type": "ListItem", position: i + 1, name, item: `${SITE}${p}` })) });
const graph = (...nodes) => ({ "@context": "https://schema.org", "@graph": nodes });
const INST = new Set(["bank", "payments", "market_infra", "central_bank", "crypto_firm"]);
const jsonldFor = (rt) => {
  const m = R.meta(rt), u = `${SITE}${R.pathOf(rt)}`;
  const web = (type, extra) => ({ "@type": type, "@id": u, url: u, name: m.title, description: m.description, inLanguage: "en", dateModified: Q.referenceDate, isPartOf: { "@id": `${SITE}/#site` }, publisher: { "@id": ORG["@id"] }, ...extra });
  switch (rt.name) {
    case "home": return graph(ORG, { "@type": "WebSite", "@id": `${SITE}/#site`, url: `${SITE}/`, name: "PQAI", description: m.description, publisher: { "@id": ORG["@id"] }, inLanguage: "en" }, DATASET);
    case "sector": { const s = Q.sectors.find((x) => x.id === rt.id); return graph(web("CollectionPage", { about: { "@id": DATASET["@id"] } }), crumbs([["Grades", "/"], [s.label, R.pathOf(rt)]])); }
    case "entity": {
      const e = Q.byId.get(rt.id);
      return graph(web("WebPage", {
        about: { "@type": INST.has(e.sector) ? "Organization" : "Thing", name: e.name, ...(e.country ? { location: e.country } : {}) },
        mainEntity: { "@type": "PropertyValue", name: "Quantum readiness grade", value: e.rated ? e.gradeFine ?? e.grade : "Not rated", description: R.answer(e) },
        citation: (e.sources ?? []).map((s) => ({ "@type": "CreativeWork", name: s.title, url: s.url })), isBasedOn: { "@id": DATASET["@id"] },
      }), crumbs([["Grades", "/"], [R.SECTOR[e.sector] ?? e.sector, R.U.sector(e.sector)], [e.name, R.pathOf(rt)]]));
    }
    case "method": return graph(web("TechArticle", { headline: "How quantum readiness is graded", about: "Quantum expected loss", author: { "@id": ORG["@id"] } }));
    case "research": return graph(web("Article", { headline: P?.title, datePublished: P?.published, dateModified: P?.dataDate, author: { "@type": "Organization", name: P?.author.name, url: P?.author.url }, about: ["Post-quantum cryptography", "Quantum computing", "AI cryptanalysis", "Bitcoin"], citation: Object.values(P?.refs ?? {}).map((r) => ({ "@type": "CreativeWork", name: r.text, url: r.url })) }));
    case "roadmap": return graph(web("CollectionPage", { isBasedOn: { "@type": "Dataset", name: "postAIstatus.com post-quantum tracker", url: Q.tracker?.url, license: "https://creativecommons.org/licenses/by/4.0/", creator: { "@type": "Person", name: Q.tracker?.author } } }));
    case "hacks": return graph(web("WebPage", {}), { "@type": "Dataset", "@id": `${SITE}/hacks#dataset`, name: "Crypto hacks database since AI", description: m.description, url: u, creator: { "@id": ORG["@id"] }, isAccessibleForFree: true, temporalCoverage: `${H?.since}/${H?.incidents[0]?.date}`, isBasedOn: { "@type": "Dataset", name: "DefiLlama hacks", url: "https://defillama.com/hacks" }, distribution: [{ "@type": "DataDownload", encodingFormat: "application/json", contentUrl: `${SITE}/api/v1/hacks.json` }] });
    case "agents": return graph(web("TechArticle", { headline: "API and MCP server" }));
    default: return graph(web("WebPage", {}));
  }
};

// Pages
const TPL = fs.readFileSync(path.join(root, "site/index.html"), "utf8");
const a = (s) => R.esc(s);
const ld = (obj) => `<script type="application/ld+json">${JSON.stringify(obj).replace(/</g, "\\u003c")}</script>`;
const fileOf = (rt) => ({ home: "index.html", sector: `s/${rt.id}.html`, entity: `e/${rt.id}.html`, missing: "404.html" }[rt.name] ?? `${rt.name}.html`);
const page = (rt) => {
  R.prepare(rt);
  const missing = rt.name === "missing", p = R.pathOf(rt), m = R.meta(rt), body = R.render(rt), canonical = missing ? null : `${SITE}${p}`;
  const alt = rt.name === "entity" ? `/api/v1/entities/${rt.id}.json` : rt.name === "home" ? "/api/v1/index.json" : rt.name === "hacks" ? "/api/v1/hacks.json" : null;
  const head = [
    `<meta property="og:type" content="${rt.name === "research" ? "article" : "website"}">`,
    ...(rt.name === "research" && P ? [`<meta name="citation_title" content="${a(P.title)}">`, `<meta name="citation_author" content="${a(P.author.name)}">`, `<meta name="citation_publication_date" content="${P.published.replace(/-/g, "/")}">`, `<meta name="citation_technical_report_institution" content="PQAI">`, `<meta name="citation_technical_report_number" content="${P.number}">`, `<meta name="citation_public_url" content="${a(canonical)}">`] : []), '<meta property="og:site_name" content="PQAI">',
    `<meta property="og:title" content="${a(m.title)}">`, `<meta property="og:description" content="${a(m.description)}">`,
    canonical ? `<meta property="og:url" content="${a(canonical)}">` : "", '<meta name="twitter:card" content="summary">',
    missing ? '<meta name="robots" content="noindex">' : "", alt ? `<link rel="alternate" type="application/json" href="${alt}">` : "",
    missing ? "" : ld(jsonldFor(rt)),
  ].filter(Boolean).join("\n");
  const on = R.navOn(rt);
  let h = TPL
    .replace(/<title>[^<]*<\/title>/, () => `<title>${a(m.title)}</title>`)
    .replace(/<meta name="description" content="[^"]*">/, () => `<meta name="description" content="${a(m.description)}">`)
    .replace(/<link rel="canonical" href="[^"]*">\n?/, () => (canonical ? `<link rel="canonical" href="${a(canonical)}">\n` : ""))
    .replace("<!--head-->", () => head)
    .replace(/<main class="wrap" id="view" aria-live="polite">[\s\S]*?<\/main>/, () => `<main class="wrap" id="view" aria-live="polite"${missing ? "" : ` data-path="${a(p)}"`}>${body}</main>`);
  if (on) h = h.replace(`data-r="${on}">`, () => `data-r="${on}" class="on">`);
  write(fileOf(rt), h);
};
const routes = [
  { name: "home" }, { name: "method" }, { name: "roadmap" }, { name: "changes" }, { name: "hacks" }, { name: "agents" }, ...(P ? [{ name: "research" }] : []),
  ...Q.sectors.map((s) => ({ name: "sector", id: s.id })), ...Q.entities.map((e) => ({ name: "entity", id: e.id })),
];
routes.forEach(page);
page({ name: "missing" });
// Old ids of merged duplicates: a small page that points to the entry they were folded into.
for (const [old, id] of Object.entries(Q.aliases ?? {})) {
  const e = Q.byId.get(id); if (!e || Q.entities.some((x) => x.id === old)) continue;
  const to = `${SITE}${R.U.entity(id)}`;
  write(`e/${old}.html`, `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${a(e.name)} · PQAI</title><link rel="canonical" href="${a(to)}"><meta name="robots" content="noindex"><meta http-equiv="refresh" content="0; url=${a(R.U.entity(id))}"></head><body><p>${a(e.name)} is now one entry with its chain: <a href="${a(R.U.entity(id))}">${a(e.name)}</a>.</p></body></html>\n`);
}
Object.assign(R.ctx.state, { sector: "", full: false, shown: R.PAGE });

// Crawlers
write("robots.txt", `# PQAI welcomes search engines and AI crawlers. Every page is plain HTML that reads without JavaScript.
# Guide for language models: ${SITE}/llms.txt  API and MCP: ${SITE}/agents

User-agent: *
Allow: /

User-agent: GPTBot
User-agent: OAI-SearchBot
User-agent: ChatGPT-User
User-agent: ClaudeBot
User-agent: Claude-SearchBot
User-agent: Claude-User
User-agent: anthropic-ai
User-agent: PerplexityBot
User-agent: Perplexity-User
User-agent: Google-Extended
User-agent: Applebot-Extended
User-agent: CCBot
User-agent: Amazonbot
User-agent: meta-externalagent
User-agent: DuckAssistBot
User-agent: MistralAI-User
Allow: /

Sitemap: ${SITE}/sitemap.xml
`);
write("sitemap.xml", `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${routes.map((rt) => `<url><loc>${a(SITE + R.pathOf(rt))}</loc><lastmod>${Q.referenceDate}</lastmod></url>`).join("\n")}\n</urlset>\n`);

// llms.txt: a short map of the site for language models (llmstxt.org). llms-full.txt: every grade as text.
const pct1 = (x) => `${(x * 100).toFixed(1)}%`;
const line = (e) => `- [${e.name}](${lib.url(R.U.entity(e.id))}): ${e.rated ? `${e.gradeFine ?? e.grade}, ${pct1(e.qel.baseline)} baseline expected loss, stage ${e.stage} of 5, ${e.stageStatus} evidence` : "not rated, no reviewed evidence yet"}`;
const inst = Q.entities.filter((e) => INST.has(e.sector));
const gradedInst = inst.filter((e) => e.rated), sourcedChains = Q.entities.filter((e) => e.sector === "chain" && e.stageStatus !== "default");
const bigAssets = Q.entities.filter((e) => e.sector === "asset" && e.rated).sort((x, y) => (y.market?.value ?? 0) - (x.market?.value ?? 0)).slice(0, 25);
const ratedN = Q.entities.filter((e) => e.rated).length;
const intro = `> PQAI grades quantum readiness for finance and crypto: ${Q.entities.length} banks, payment networks, market infrastructure, central banks, crypto firms, assets and blockchains. A grade bands the quantum expected loss, the share of value still exposed when a quantum computer can break today's signatures, averaged over published arrival scenarios. Every grade links to its evidence. Where no public document was found, the entity takes the default stage 0 and is marked default.`;
const facts = [
  `Data as of ${Q.referenceDate}. Model ${Q.version}, ${Q.status}. ${Q.entities.filter((e) => e.stageStatus !== "default").length} grades rest on public documents and ${Q.entities.filter((e) => e.stageStatus === "default").length} take the default stage 0.`,
  "Grades run from A (under 1% expected loss) to E (35% or more). Most graded entities are C today and a few with a post-quantum path live sit in B. Each band splits in thirds, 1 lowest loss to 3 highest, so compare the notch, expected loss and migration stage.",
  "Not rated means no public document on the entity's post-quantum migration has been reviewed. It is not a finding that no programme exists.",
  `Cite as: PQAI, <entity> quantum readiness, <grade>, model ${Q.version}, data of ${R.dateLabel(Q.referenceDate)}, followed by the entity page URL. Example: ${R.cite(Q.byId.get("ethereum") ?? Q.entities[0])}`,
];
write("llms.txt", [`# PQAI`, "", intro, "", ...facts, "",
  "## Start here", "",
  `- [Method and sources](${lib.url(R.U.method)}): the model, every parameter with its kind and sources, limits and independence`,
  `- [API and MCP](${lib.url(R.U.agents)}): JSON API under /api/v1 and an MCP server at ${SITE}/api/mcp, free and keyless`,
  `- [Full text](${SITE}/llms-full.txt): every grade, its evidence and sources as plain text in one file`, "",
  "## Sectors", "", ...Q.sectors.map((s) => `- [${s.label}](${lib.url(R.U.sector(s.id))}): ${s.count} tracked, ${s.rated} graded`), "",
  "## Graded institutions", "", ...gradedInst.map(line), "",
  "## Blockchains with a sourced stage", "", ...sourcedChains.map(line), "",
  "## Largest assets", "", ...bigAssets.map(line), "",
  "## Other pages", "",
  `- [Roadmap](${lib.url(R.U.roadmap)}): post-quantum roadmaps for chains and infrastructure, from postAIstatus.com under CC BY 4.0`,
  `- [Hacks database since AI](${lib.url(R.U.hacks)}): ${H ? `${H.count} crypto hacks and exploits since ${H.since}, from DefiLlama, with AI mentions reviewed by hand` : "crypto hacks since the public release of ChatGPT"}`,
  `- [Changes](${lib.url(R.U.changes)}): every stage, evidence and grade change`,
  ...(P ? [`- [Research note ${P.number}](${lib.url(R.U.research)}): ${P.title}. ${P.description}`] : []), "",
  "## Optional", "",
  `- [All entities as JSON](${SITE}/api/v1/entities.json)`, `- [One entity as JSON](${SITE}/api/v1/entities/ethereum.json): swap in any id`,
  `- [OpenAPI](${SITE}/api/v1/openapi.json)`, `- [Sitemap](${SITE}/sitemap.xml)`, ""].join("\n"));

// The research note as plain text, with references numbered by first use as on the page.
const paperText = (p) => {
  const num = new Map();
  const t = (s) => String(s).replace(/\*\*(.+?)\*\*/g, "$1").replace(/\[([^\]]+)\]\((\/[^)]*)\)/g, "$1").replace(/\[([a-z0-9]+)\]/g, (m, k) => { if (!p.refs[k]) return m; if (!num.has(k)) num.set(k, num.size + 1); return `[${num.get(k)}]`; });
  const tab = (x) => [x.cap, ...x.rows.map((r) => `- ${r.map(t).join(" / ")}`)];
  const out = [p.title, `${p.author.name}, ${R.dateLabel(p.published)}. Page: ${lib.url(R.U.research)}`, "", "## Abstract", "", ...p.abstract.map(t), "", "## Key findings", "", ...(p.findings ?? []).map((x, i) => `${i + 1}. ${t(x)}`), "", ...tab(p.numbers), ""];
  p.sections.forEach((sec, i) => {
    out.push(`## ${i + 1}. ${sec.title}`, "");
    for (const b of sec.blocks) {
      if (b.t === "p") out.push(t(b.x), "");
      else if (b.t === "h3") out.push(`### ${b.x}`, "");
      else if (b.t === "list" || b.t === "olist") out.push(...b.items.map((x, j) => `${b.t === "olist" ? `${j + 1}.` : "-"} ${t(x)}`), "");
      else if (b.t === "table") out.push(...tab(b), "");
      else if (b.t === "fig") { const g = p.figures[b.id]; out.push(t(g.cap + (g.ref ? " " + g.ref : "")), ...(g.groups ?? []).flatMap((gr) => gr.rows.map((r) => `- ${gr.label}, ${r.when}: ${r.text}${r.ref ? " " + t(r.ref) : ""}`)), ...(g.rows ?? []).map((r) => `- ${r.when}: ${t(r.text)}${r.ref ? " " + t(r.ref) : ""}`), ...(g.cols ?? []).map((c) => `- ${c.title}. ${c.claim} ${c.cells.map((x, i) => `${g.head[i]}: ${x}`).join(". ")}.`), ""); }
    }
  });
  out.push("## References", "", ...[...num.keys()].map((k) => `[${num.get(k)}] ${p.refs[k].text}. ${p.refs[k].url}`));
  return out.join("\n");
};
const compact = (e) => `- ${e.name}${e.country ? ` (${e.country})` : ""}: ${e.rated ? `${e.gradeFine ?? e.grade}, ${pct1(e.qel.baseline)} baseline expected loss, stage ${e.stage}, ${e.stageStatus}` : "not rated"}. ${lib.url(R.U.entity(e.id))}`;
const bySector = (id, pred = () => true) => Q.entities.filter((e) => e.sector === id && pred(e));
const full = [`# PQAI: quantum readiness grades in full`, "", intro, "", ...facts, "", lib.methodText(), ""];
for (const s of Q.sectors) {
  const xs = bySector(s.id), deep = xs.filter((e) => e.rated && e.stageStatus !== "default"), rest = xs.filter((e) => !deep.includes(e));
  full.push(`# ${s.label}`, "", `${s.count} tracked, ${s.rated} graded. Page: ${lib.url(R.U.sector(s.id))}`, "");
  deep.forEach((e) => full.push(lib.entityText(e), ""));
  if (rest.length) full.push(`## ${s.label} ${s.id === "chain" || s.id === "asset" ? "held at stage 0, no evidence found" : "default stage 0, no evidence found yet"}`, "", ...rest.map(compact), "");
}
full.push("# Roadmaps", "", lib.roadmapText(), "", "# Hacks database since AI", "", lib.hacksText(), "");
if (H) full.push("## Largest incidents", "", ...[...H.incidents].sort((x, y) => (y.amountUsd ?? 0) - (x.amountUsd ?? 0)).slice(0, 60).map((x) => `- ${x.date} ${x.name}: ${R.money(x.amountUsd)}, ${x.classification ?? "unclassified"}${x.technique ? `, ${x.technique}` : ""}. ${x.chains.join(", ")}`), "");
full.push("# Changes", "", ...(Q.changes ?? []).map((c) => `- ${c.date} ${c.kind}: ${c.text}`), "");
if (P) full.push(`# Research note ${P.number}`, "", paperText(P), "");
write("llms-full.txt", full.join("\n"));

// JSON API
const CITE = `PQAI, <entity> quantum readiness, <grade>, model ${Q.version}, data of ${R.dateLabel(Q.referenceDate)}. <entity page URL>`;
json("api/v1/index.json", {
  name: "PQAI", description: intro.slice(2), site: `${SITE}/`, version: Q.version, status: Q.status, referenceDate: Q.referenceDate, generatedAt: Q.generatedAt,
  entities: Q.entities.length, rated: ratedN, cite: CITE,
  endpoints: Object.fromEntries(R.API_ROUTES.map(([p, d]) => [p, d])), mcp: `${SITE}/api/mcp`, llms: `${SITE}/llms.txt`, llmsFull: `${SITE}/llms-full.txt`, docs: lib.url(R.U.agents),
  rules: lib.methodJSON().rules, credits: Object.values(lib.CREDITS),
});
json("api/v1/entities.json", { referenceDate: Q.referenceDate, version: Q.version, count: Q.entities.length, cite: CITE, entities: Q.entities.map((e) => lib.entityJSON(e, true)) });
for (const e of Q.entities) json(`api/v1/entities/${e.id}.json`, lib.entityJSON(e));
for (const [old, id] of Object.entries(Q.aliases ?? {})) if (Q.byId.has(id) && !Q.entities.some((x) => x.id === old)) json(`api/v1/entities/${old}.json`, { ...lib.entityJSON(Q.byId.get(id)), mergedFrom: old });
json("api/v1/method.json", lib.methodJSON());
json("api/v1/roadmap.json", lib.roadmapJSON() ?? {});
json("api/v1/changes.json", { referenceDate: Q.referenceDate, changes: (Q.changes ?? []).map((c) => ({ ...c, url: c.id ? lib.url(R.U.entity(c.id)) : null })) });
if (H) json("api/v1/hacks.json", { source: H.source, url: H.url, credit: lib.CREDITS.hacks, since: H.since, sinceLabel: H.sinceLabel, note: H.note, syncedAt: H.syncedAt, aiMethod: H.aiMethod, aiKinds: H.aiKinds, count: H.count, incidents: H.incidents.map(lib.hackJSON) });
const ok = (ref, description) => ({ 200: { description, content: { "application/json": { schema: { $ref: `#/components/schemas/${ref}` } } } } });
const get = (operationId, summary, ref, parameters) => ({ get: { operationId, summary, ...(parameters ? { parameters } : {}), responses: ok(ref, summary) } });
json("api/v1/openapi.json", {
  openapi: "3.1.0",
  info: { title: "PQAI API", version: Q.version, description: "Quantum readiness grades for banks, payment networks, market infrastructure, central banks, crypto firms, assets and blockchains. Read only, free, no key. Cite the entity page URL, the grade, the model version and the data date. Most graded entities are C today and a few with a post-quantum path live sit in B. Each band splits in thirds, 1 lowest loss to 3 highest, so compare the notch, expected loss and migration stage. Not rated means no reviewed evidence, not no programme.", contact: { url: lib.url(R.U.agents) } },
  servers: [{ url: SITE }],
  paths: {
    "/api/v1/index.json": get("getIndex", "What is available, the data date and how to cite it", "Any"),
    "/api/v1/entities.json": get("listEntities", "Every entity with its grade, compact", "EntityList"),
    "/api/v1/entities/{id}.json": get("getEntity", "One entity in full, with evidence, sources, roadmap, hacks and a citation", "Entity", [{ name: "id", in: "path", required: true, schema: { type: "string" }, description: "Entity id, such as ethereum, jpmorgan or usdc. Find ids with searchEntities." }]),
    "/api/v1/search": get("searchEntities", "Entities that match a name, symbol or country, best first", "SearchResult", [
      { name: "q", in: "query", required: true, schema: { type: "string" }, description: "Name, symbol or country" },
      { name: "sector", in: "query", schema: { type: "string", enum: Q.sectors.map((s) => s.id) } },
      { name: "limit", in: "query", schema: { type: "integer", minimum: 1, maximum: 50, default: 10 } }]),
    "/api/v1/method.json": get("getMethod", "Scenarios, parameters with kinds and sources, bands and stage scales", "Any"),
    "/api/v1/roadmap.json": get("getRoadmap", "Post-quantum roadmap rows from postAIstatus.com, CC BY 4.0", "Any"),
    "/api/v1/hacks.json": get("getHacks", "Crypto hacks database since AI, from DefiLlama", "Any"),
    "/api/v1/changes.json": get("getChanges", "Stage, evidence and grade changes", "Any"),
  },
  components: { schemas: {
    Any: { type: "object" },
    EntityCompact: { type: "object", properties: {
      id: { type: "string" }, name: { type: "string" }, sector: { type: "string" }, sectorLabel: { type: "string" }, country: { type: ["string", "null"] }, symbol: { type: ["string", "null"] },
      rated: { type: "boolean" }, grade: { type: ["string", "null"], description: "A best to E worst, null when not rated" },
      expectedLossPct: { type: ["object", "null"], properties: { early: { type: "number" }, baseline: { type: "number" }, late: { type: "number" } } },
      stage: { type: ["integer", "null"] }, stageLabel: { type: ["string", "null"] }, evidence: { type: "string" }, url: { type: "string" }, api: { type: "string" } } },
    Entity: { allOf: [{ $ref: "#/components/schemas/EntityCompact" }, { type: "object", properties: { answer: { type: "string" }, cite: { type: "string" }, basis: { type: "string" }, sources: { type: "array", items: { type: "object", properties: { title: { type: "string" }, url: { type: "string" } } } } } }] },
    EntityList: { type: "object", properties: { referenceDate: { type: "string" }, count: { type: "integer" }, entities: { type: "array", items: { $ref: "#/components/schemas/EntityCompact" } } } },
    SearchResult: { type: "object", properties: { query: { type: "string" }, count: { type: "integer" }, results: { type: "array", items: { $ref: "#/components/schemas/Entity" } } } },
  } },
});

console.log(`pages: ${routes.length + 1} html, ${files} files written to ${path.relative(root, OUT) || OUT} for ${SITE} in ${Date.now() - t0} ms`);
