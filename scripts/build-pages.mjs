// Writes the deployable site into dist/ (or --out DIR): one complete HTML page per route, the small scripts, fonts and logos
// the browser needs, the data, and what machines read: robots.txt, sitemap.xml, feed.xml, llms.txt, llms-full.txt, a markdown
// copy of every page and the JSON API under /api/v1. site/render.js draws the pages here, so a reader that runs no JavaScript
// gets what a person sees. Vercel runs this as the build command. Run scripts/build-quantum.mjs first when the data changes.
// SITE_URL overrides the canonical origin, which defaults to https://pqai.uddalak.xyz.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const oi = process.argv.indexOf("--out");
const OUT = path.resolve(oi > 0 ? process.argv[oi + 1] : path.join(root, "dist"));
const lib = require("../lib/indenture.js");
const mcp = require("../api/mcp.js");
const { R } = lib, { V } = R;
const SITE = lib.SITE();
const { Q, H, P } = lib.data();
const LOG = R.setLog(require("../data/latest/changelog.json"));
const t0 = Date.now();
const site = (f) => path.join(root, "site", f);

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });
const BUILD_ONLY = new Set(["index.html", "render.js", "note.js"]);
for (const f of fs.readdirSync(site("."))) if (!BUILD_ONLY.has(f)) fs.cpSync(site(f), path.join(OUT, f), { recursive: true });
fs.cpSync(path.join(root, "data"), path.join(OUT, "data"), { recursive: true });
let files = 0;
const write = (rel, body) => { const p = path.join(OUT, rel); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, body); files++; };
const json = (rel, obj) => write(rel, JSON.stringify(obj) + "\n");
const hash = (body) => crypto.createHash("sha256").update(body).digest("hex").slice(0, 10);

// Every name in short form, for search and the list switches. The address carries a hash of the content, so browsers can keep it.
const NAMES = JSON.stringify({ asOf: R.now(), rows: V.pack(R.rows()) });
write("data/names.json", NAMES);
const stamp = { "/styles.css": hash(fs.readFileSync(site("styles.css"))), "/view.js": hash(fs.readFileSync(site("view.js"))), "/app.js": hash(fs.readFileSync(site("app.js"))), "/data/names.json": hash(NAMES) };

const a = (s) => R.esc(s), full = (p) => `${SITE}${p}`;
const n0 = (x) => x.toLocaleString("en-US");
const S = Q.summary, OWN = S.own + S.stack;
const INST = V.INST;
const routes = [
  { name: "home" }, { name: "deadlines" }, { name: "roadmap" }, { name: "research" }, { name: "method" }, { name: "changes" }, { name: "hacks" }, { name: "agents" },
  ...V.ORDER.map((id) => ({ name: "sector", id })), ...Q.entities.map((e) => ({ name: "entity", id: e.id })),
].filter((rt) => R.exists(rt) && (rt.name !== "research" || P));
const has = (name) => routes.some((rt) => rt.name === name);

// ---- Structured data. It says only what the page says.
const ORG = { "@type": "Organization", "@id": `${SITE}/#org`, name: "PQAI", alternateName: "PQAI Quantum Readiness", url: `${SITE}/`, logo: { "@type": "ImageObject", url: `${SITE}/icon-512.png`, width: 512, height: 512 }, description: "Independent quantum readiness grades for banks, payment networks, central banks, crypto firms, stablecoins and blockchains." };
const by = { "@id": ORG["@id"] };
const WEBSITE = { "@type": "WebSite", "@id": `${SITE}/#site`, url: `${SITE}/`, name: "PQAI", alternateName: ["PQAI Quantum Readiness", new URL(SITE).host], publisher: by, inLanguage: "en" };
const DATASET = {
  "@type": "Dataset", "@id": `${SITE}/#dataset`, name: "PQAI quantum readiness grades", url: `${SITE}/`,
  description: `Quantum readiness grades and quantum expected loss for ${n0(S.entities)} banks, payment networks, market operators, central banks, crypto firms, stablecoins, trading venues and blockchains. ${n0(OWN)} rest on public documents about the entity itself, ${n0(S.follow)} follow the chain they live on, and ${n0(S.default)} are held at a marked default because no public document was found. Each graded entry gives its migration stage, its documents and the reason.`,
  creator: by, publisher: by, isAccessibleForFree: true, dateModified: R.now(), version: Q.version,
  keywords: ["quantum readiness", "post-quantum cryptography", "PQC migration", "quantum expected loss", "Q-Day", "blockchain quantum risk", "bank quantum readiness"],
  variableMeasured: ["Quantum readiness grade", "Quantum expected loss", "Migration stage", "Evidence status"],
  measurementTechnique: "The exposed share of value averaged over a lognormal arrival curve fitted to the Global Risk Institute 2025 expert survey",
  distribution: [{ "@type": "DataDownload", encodingFormat: "application/json", contentUrl: `${SITE}/api/v1/entities.json` }],
};
const crumbs = (items) => ({ "@type": "BreadcrumbList", itemListElement: items.map(([name, p], i) => ({ "@type": "ListItem", position: i + 1, name, item: full(p) })) });
const faqLd = (rt, u) => { const xs = R.qa(rt); return xs.length ? [{ "@type": "FAQPage", "@id": `${u}#questions`, mainEntity: xs.map(([q, an]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: lib.plain(an) } })) }] : []; };
const jsonldFor = (rt) => {
  const m = R.meta(rt), u = full(R.pathOf(rt)), graph = (...nodes) => ({ "@context": "https://schema.org", "@graph": nodes });
  const web = (type, extra) => ({ "@type": type, "@id": u, url: u, name: m.title, description: m.description, inLanguage: "en", dateModified: R.modified(rt), isPartOf: { "@id": WEBSITE["@id"] }, publisher: by, ...extra });
  const about = { about: { "@id": DATASET["@id"] } };
  switch (rt.name) {
    case "home": return graph(ORG, { ...WEBSITE, description: m.description }, DATASET, ...faqLd(rt, u));
    case "sector": {
      const L = R.leadOf(rt.id);
      return graph(web("CollectionPage", { ...about, ...(L.ev.length ? { mainEntity: { "@type": "ItemList", name: `${V.LABEL[rt.id]} with public evidence, furthest along first`, numberOfItems: L.ev.length, itemListElement: L.ev.slice(0, 50).map((r, i) => ({ "@type": "ListItem", position: i + 1, name: r.name, url: full(V.href(r)) })) } } : {}) }), crumbs([["Grades", "/"], [V.LABEL[rt.id], R.pathOf(rt)]]), ...faqLd(rt, u));
    }
    case "entity": {
      const e = Q.byId.get(rt.id), alt = [...new Set([e.symbol, ...(e.aka ?? []), e.token?.name].filter((x) => x && x !== e.name))], same = [e.website, e.wikidata ? `https://www.wikidata.org/wiki/${e.wikidata}` : null].filter(Boolean);
      return graph(web("WebPage", {
        about: { "@type": INST[e.sector] ? "Organization" : "Thing", name: e.name, ...(e.country ? { location: e.country } : {}), ...(alt.length ? { alternateName: alt } : {}), ...(same.length ? { sameAs: same } : {}), ...(e.website ? { url: e.website } : {}) },
        mainEntity: { "@type": "PropertyValue", name: "Quantum readiness grade", value: e.gradeFine, description: R.answer(e) },
        ...(e.sources?.length ? { citation: e.sources.map((s) => ({ "@type": "CreativeWork", name: s.title, url: s.url, ...(s.publisher ? { publisher: s.publisher } : {}), ...(s.published ? { datePublished: s.published } : {}) })) } : {}), isBasedOn: { "@id": DATASET["@id"] },
      }), crumbs([["Grades", "/"], [V.LABEL[e.sector], R.U.sector(e.sector)], [e.name, R.pathOf(rt)]]));
    }
    case "method": return graph(web("TechArticle", { headline: "How quantum readiness is graded", about: "Quantum expected loss", author: by }), ...faqLd(rt, u));
    case "deadlines": return graph(web("WebPage", {}), crumbs([["Grades", "/"], ["Deadlines", R.pathOf(rt)]]), ...faqLd(rt, u));
    case "research": return graph(web("Article", { image: `${SITE}/og-research.png`, headline: P.title, datePublished: P.published, dateModified: P.updated ?? P.published, author: { "@type": "Organization", name: P.author.name, url: P.author.url }, about: ["Post-quantum cryptography", "Quantum computing", "AI cryptanalysis", "Bitcoin"], citation: Object.values(P.refs).map((r) => ({ "@type": "CreativeWork", name: r.text, url: r.url })) }), ...faqLd(rt, u));
    case "roadmap": return graph(web("CollectionPage", { isBasedOn: { "@type": "Dataset", name: "postAIstatus.com post-quantum tracker", url: Q.tracker?.url, license: "https://creativecommons.org/licenses/by/4.0/", creator: { "@type": "Person", name: Q.tracker?.author } } }));
    case "hacks": return graph(web("WebPage", { isBasedOn: { "@type": "Dataset", name: "DefiLlama hacks", url: "https://defillama.com/hacks" } }));
    case "agents": return graph(web("TechArticle", { headline: "API and MCP server" }));
    default: return graph(web("WebPage", {}));
  }
};

// ---- Pages
const NAV = [["home", "Grades"], ["deadlines", "Deadlines"], ["roadmap", "Roadmap"], ["research", "Research"], ["method", "Method"]].filter(([k]) => has(k));
const FOOT = [["home", "Grades"], ["deadlines", "Deadlines"], ["roadmap", "Roadmap"], ["research", "Research"], ["method", "Method"], ["changes", "Changes"], ["hacks", "Hacks database"], ["agents", "For AI agents"]].filter(([k]) => has(k));
const put = (h, mark, body) => { if (!h.includes(mark)) throw new Error(`site/index.html has no ${mark}`); return h.replace(mark, () => body); };
let TPL = fs.readFileSync(site("index.html"), "utf8");
for (const [f, v] of Object.entries(stamp)) if (f !== "/data/names.json") TPL = put(TPL, `${f}"`, `${f}?v=${v}"`);
TPL = put(TPL, '<html lang="en" data-theme="dark">', `<html lang="en" data-theme="dark" data-names="/data/names.json?v=${stamp["/data/names.json"]}">`);
TPL = put(TPL, "<!--asof-->", `Data of ${V.when(R.now())}, model ${a(Q.version)}.`);
TPL = put(TPL, "<!--sectors-->", V.ORDER.map((s) => `<li><a href="${R.U.sector(s)}">${V.LABEL[s]}</a></li>`).join(""));
TPL = put(TPL, "<!--pages-->", FOOT.map(([k, t]) => `<li><a href="${R.U[k]}">${t}</a></li>`).join(""));
const ld = (obj) => `<script type="application/ld+json">${JSON.stringify(obj).replace(/</g, "\\u003c")}</script>`;
const fileOf = (rt) => ({ home: "index.html", sector: `s/${rt.id}.html`, entity: `e/${rt.id}.html`, missing: "404.html" }[rt.name] ?? `${rt.name}.html`);
const mdPath = (rt) => (rt.name === "home" ? "/index.md" : `${R.pathOf(rt)}.md`);
const jsonOf = (rt) => ({ entity: `/api/v1/entities/${rt.id}.json`, home: "/api/v1/index.json", hacks: "/api/v1/hacks.json", roadmap: "/api/v1/roadmap.json", changes: "/api/v1/changes.json", method: "/api/v1/method.json", deadlines: "/api/v1/deadlines.json" }[rt.name]);
const page = (rt) => {
  const missing = rt.name === "missing", paper = rt.name === "research", p = R.pathOf(rt), m = R.meta(rt), u = full(p), on = R.navOn(rt), here = { home: "/", ...R.U }[rt.name] === p;
  const img = paper ? ["/og-research.png", P.title] : ["/og.png", "The PQAI ladder of quantum readiness, with names standing on six stages"];
  const head = [
    missing ? '<meta name="robots" content="noindex">' : '<meta name="robots" content="index,follow,max-snippet:-1,max-image-preview:large,max-video-preview:-1">',
    ...(missing ? [] : [`<link rel="alternate" type="text/markdown" href="${mdPath(rt)}">`, jsonOf(rt) ? `<link rel="alternate" type="application/json" href="${jsonOf(rt)}">` : "", '<link rel="api-catalog" href="/.well-known/api-catalog">']),
    `<meta property="og:type" content="${paper ? "article" : "website"}">`, '<meta property="og:site_name" content="PQAI">', `<meta property="og:title" content="${a(m.title)}">`, `<meta property="og:description" content="${a(m.description)}">`,
    missing ? "" : `<meta property="og:url" content="${a(u)}">`, `<meta property="og:image" content="${SITE}${img[0]}">`, '<meta property="og:image:width" content="1200">', '<meta property="og:image:height" content="630">', `<meta property="og:image:alt" content="${a(img[1])}">`, '<meta name="twitter:card" content="summary_large_image">',
    ...(paper ? [`<meta property="article:published_time" content="${P.published}">`, `<meta property="article:modified_time" content="${P.updated ?? P.published}">`, `<meta name="citation_title" content="${a(P.title)}">`, `<meta name="citation_author" content="${a(P.author.name)}">`, `<meta name="citation_publication_date" content="${P.published.replace(/-/g, "/")}">`, '<meta name="citation_technical_report_institution" content="PQAI">', `<meta name="citation_technical_report_number" content="${P.number}">`, `<meta name="citation_public_url" content="${a(u)}">`] : []),
    missing ? "" : ld(jsonldFor(rt)),
  ].filter(Boolean).join("\n");
  let h = TPL
    .replace(/<title>[^<]*<\/title>/, () => `<title>${a(m.title)}</title>`)
    .replace(/<meta name="description" content="[^"]*">/, () => `<meta name="description" content="${a(m.description)}">`)
    .replace(/<link rel="canonical" href="[^"]*">\n?/, () => (missing ? "" : `<link rel="canonical" href="${a(u)}">\n`));
  h = put(h, "<!--head-->", head);
  h = put(h, "<!--nav-->", NAV.map(([k, t]) => `<a href="${R.U[k]}"${k === on ? ` aria-current="${here ? "page" : "true"}"` : ""}>${t}</a>`).join(""));
  h = put(h, "<!--main-->", R.render(rt));
  write(fileOf(rt), h);
};
routes.forEach(page);
page({ name: "missing" });
// Old ids of merged or renamed entries: a small page that sends people and crawlers on to the entry that replaced them.
const olds = Object.entries(Q.aliases ?? {}).filter(([old, id]) => Q.byId.has(id) && !Q.entities.some((x) => x.id === old));
for (const [old, id] of olds) {
  const e = Q.byId.get(id), to = R.U.entity(e.id);
  write(`e/${old}.html`, `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${a(e.name)} · PQAI</title><link rel="canonical" href="${a(full(to))}"><meta http-equiv="refresh" content="0; url=${a(to)}"></head><body><p>This entry moved to <a href="${a(to)}">${a(e.name)}</a>.</p></body></html>\n`);
}

// ---- Crawlers
const SIGNAL = "Content-Signal: search=yes, ai-input=yes, ai-train=yes";
const BOTS = ["GPTBot", "OAI-SearchBot", "ChatGPT-User", "ClaudeBot", "Claude-SearchBot", "Claude-User", "PerplexityBot", "Perplexity-User", "Google-Extended", "Applebot-Extended", "CCBot", "Amazonbot", "meta-externalagent", "meta-externalfetcher", "DuckAssistBot", "MistralAI-User", "Googlebot", "GoogleOther", "Google-CloudVertexBot", "Bingbot", "Applebot", "cohere-ai", "YouBot", "Diffbot", "Bytespider", "PetalBot"];
write("robots.txt", `# PQAI welcomes search engines and AI crawlers. Every page is complete HTML that reads without JavaScript.
# Guide for language models: ${SITE}/llms.txt  API and MCP: ${SITE}/agents

User-agent: *
${SIGNAL}
Allow: /

${BOTS.map((b) => `User-agent: ${b}`).join("\n")}
${SIGNAL}
Allow: /

Sitemap: ${SITE}/sitemap.xml
`);
write("sitemap.xml", `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${routes.map((rt) => `<url><loc>${a(full(R.pathOf(rt)))}</loc><lastmod>${R.modified(rt)}</lastmod></url>`).join("\n")}\n</urlset>\n`);

// Every move as a feed. Venues that enter or leave the list with their trading volume are left out.
const FEED = LOG.rows.filter((c) => c.date && !(["added", "removed"].includes(c.kind) && Q.byId.get(c.id)?.sector === "perp_dex")).slice(0, 80), slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 60), x = (s) => a(s).replace(/&#39;/g, "&apos;");
write("feed.xml", `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns="http://www.w3.org/2005/Atom" xml:lang="en"><title>PQAI, every change to a grade</title><subtitle>Stage, evidence and list changes with the document behind each</subtitle><id>${SITE}/feed.xml</id><link rel="self" type="application/atom+xml" href="${SITE}/feed.xml"/><link rel="alternate" type="text/html" href="${SITE}/changes"/><updated>${FEED[0]?.date ?? R.now()}T00:00:00Z</updated><author><name>PQAI</name><uri>${SITE}/</uri></author><icon>${SITE}/icon-192.png</icon>
${FEED.map((c) => { const e = c.id && Q.byId.get(c.id); return `<entry><title>${x(c.text)}</title><id>tag:${new URL(SITE).host},2026:${c.date}/${c.kind}/${slug(c.id ?? c.text)}${c.to == null ? "" : `/${c.to}`}</id><link rel="alternate" type="text/html" href="${x(e ? full(R.U.entity(e.id)) : `${SITE}/changes`)}"/>${c.url && /^https?:/.test(c.url) ? `<link rel="related" href="${x(c.url)}"/>` : ""}<updated>${c.date}T00:00:00Z</updated>${c.why ? `<summary>${x(c.why)}</summary>` : ""}</entry>`; }).join("\n")}
</feed>
`);

// ---- llms.txt: a short map of the site for language models (llmstxt.org). llms-full.txt: every grade as text.
const pct1 = (v) => `${(v * 100).toFixed(1)}%`;
const line = (r) => { const e = Q.byId.get(r.id); return `- [${e.name}](${full(V.href(r))}): ${e.gradeFine}, stage ${e.stage} of 5${r.headline ? `. ${r.headline}` : r.ev === "follow" ? `, following ${R.worstChain(e)?.name ?? "its chain"}` : ""}`; };
const lead = (s, n) => R.leadOf(s).ev.slice().sort(V.byValue).slice(0, n).map(line);
const intro = `> PQAI grades how ready banks, payment networks, market operators, central banks, crypto firms, stablecoins, trading venues and blockchains are for quantum computers. It tracks ${n0(S.entities)} names on one scale. A grade bands the quantum expected loss, the share of value still exposed when a quantum computer can break today's signatures, averaged over published arrival estimates.`;
const facts = [
  `Data as of ${R.now()}, model ${Q.version}. ${n0(OWN)} grades rest on public documents about the name itself, ${n0(S.follow)} follow the chain a coin or venue lives on, and ${n0(S.default)} are held at a marked default, stage 0, because no public document was found. A default is a rule of the model and not a finding that no programme exists.`,
  "Grades run from A, under 1% expected loss, to E, 35% or more. Each band splits in thirds, so B1 is better than B3. Stages run from 0, nothing public found, to 5, old keys retired.",
  "Institution grades are indicative. They rest on public statements only and say nothing about internal systems.",
  `Cite the page with the grade, the model version and the data date. Example: ${R.cite(Q.byId.get("ethereum") ?? Q.entities[0])}`,
];
const LLMS = ["# PQAI", "", intro, "", ...facts.map((f) => `- ${f}`), "",
  "## Answers by sector", "", ...V.ORDER.map((s) => { const L = R.leadOf(s); return `- [${V.LABEL[s]}](${full(R.U.sector(s))}): ${n0(L.rows.length)} tracked, ${n0(L.ev.length)} ${V.FOLLOWS[s] ? "on a chain with public evidence" : "with public evidence"}. ${L.h1}`; }), "",
  "## Pages", "",
  `- [Method](${full(R.U.method)}): the model, every input with its source and range, what counts as evidence, and the limits`,
  ...(has("deadlines") ? [`- [Deadlines](${full(R.U.deadlines)}): dates set by governments and regulators for post-quantum migration, each with its document and force`] : []),
  ...(P ? [`- [Research note ${P.number}](${full(R.U.research)}): ${P.title}`] : []),
  `- [Changes](${full(R.U.changes)}): every stage, evidence and grade change with its reason`,
  `- [Roadmap](${full(R.U.roadmap)}): dates that chains, firms and banks have set for post-quantum steps and what has gone live, each with its source, plus roadmap rows from postAIstatus.com under CC BY 4.0`,
  `- [Hacks database](${full(R.U.hacks)}): ${H ? `${n0(H.count)} ordinary crypto hacks since ${H.since}, from DefiLlama` : "ordinary crypto hacks"}. They never set a grade`, "",
  "## Blockchains with evidence, largest first", "", ...lead("chain", 14), "",
  "## Banks, payment networks and central banks with evidence, largest first", "", ...lead("bank", 12), ...lead("payments", 5), ...lead("central_bank", 4), "",
  "## Crypto firms with evidence", "", ...lead("crypto_firm", 10), "",
  "## Questions", "", ...R.faq().slice(0, 6).flatMap(([q, an]) => [`### ${q}`, "", an, ""]),
  "## For software", "",
  `- [MCP server](${full(R.U.agents)}): ${SITE}/api/mcp, streamable HTTP, no key, ${mcp.TOOLS.length} read only tools`,
  `- [OpenAPI](${SITE}/api/v1/openapi.json): the JSON API. One name at ${SITE}/api/v1/entities/<id>.json, search at ${SITE}/api/v1/search?q=<words>`,
  `- Markdown: add .md to any page address, for example ${SITE}/e/ethereum.md, or send Accept: text/markdown`, "",
  "## Optional", "", `- [Every grade as text](${SITE}/llms-full.txt)`, `- [Every grade as JSON](${SITE}/api/v1/entities.json)`, `- [Feed of changes](${SITE}/feed.xml)`, `- [Sitemap](${SITE}/sitemap.xml)`, ""].join("\n");
write("llms.txt", LLMS);

const compact = (e) => `- ${e.name}${e.country ? ` (${e.country})` : ""}: ${e.gradeFine}${e.stageStatus === "default" ? " by default" : ""}, ${pct1(e.qel.baseline)} expected loss, stage ${e.stage} of 5. ${full(R.U.entity(e.id))}`;
const ents = (rows) => rows.map((r) => Q.byId.get(r.id));
const changeLine = (c) => `- ${c.date} ${c.kind}: ${c.text}${c.why ? ` ${c.why}` : ""}${c.url && /^https?:/.test(c.url) ? ` (${c.url})` : ""}`;
const all = ["# PQAI, quantum readiness grades in full", "", intro, "", ...facts, "", lib.methodText(), ""];
for (const s of V.ORDER) {
  const L = R.leadOf(s), low = ents(L.rows.filter((r) => !V.solid(r)).sort(V.byValue));
  all.push(`# ${V.LABEL[s]}`, "", `${L.h1} ${L.lead} Page: ${full(R.U.sector(s))}`, "");
  ents(L.ev).forEach((e) => all.push(lib.entityText(e), ""));
  if (low.length) all.push(`## ${V.LABEL[s]} at the default, stage 0, no public document found`, "", ...low.map(compact), "");
}
all.push("# Roadmaps", "", lib.roadmapText(), "", "# Hacks database since AI", "", lib.hacksText(), "");
all.push("# Changes", "", ...LOG.rows.map(changeLine), "");
if (P) { write("research.md", `# ${lib.paperText()}\n`); all.push(`# Research note ${P.number}`, "", lib.paperText(), ""); }
write("llms-full.txt", all.join("\n"));

// ---- A markdown copy of every page, for assistants that prefer text. Served at <path>.md and for Accept: text/markdown.
const qaMd = (rt) => { const xs = R.qa(rt); return xs.length ? `\n\n## Questions\n\n${xs.map(([q, an]) => `### ${q}\n\n${an}`).join("\n\n")}` : ""; };
const deadlinesMd = () => [Q.deadlines.lead ?? "", "", ...Q.deadlines.rows.map((d) => `- ${d.date}, ${d.who}, ${d.status}: ${d.text} (${d.url})`)].join("\n");
const mdBody = (rt) => {
  switch (rt.name) {
    case "sector": { const L = R.leadOf(rt.id), low = L.rows.filter((r) => !V.solid(r)).sort(V.byValue); return [`${L.h1} ${L.lead}`, "", ...(L.ev.length ? ["## With public evidence, furthest along first", "", ...ents(L.ev).map((e, i) => `${compact(e)}${e.headline ? ` ${e.headline}.` : ""}${L.ev[i].doc ? ` Source: ${L.ev[i].doc[0]}` : ""}`), ""] : []), ...(low.length ? ["## At the default, no public document found", "", ...ents(low).map(compact)] : [])].join("\n") + qaMd(rt); }
    case "entity": return lib.entityText(Q.byId.get(rt.id)).replace(/^## .*\n\n/, "");
    case "method": return lib.methodText().replace(/^# .*\n\n/, "") + qaMd(rt);
    case "deadlines": return deadlinesMd() + qaMd(rt);
    case "roadmap": return lib.roadmapText();
    case "hacks": return lib.hacksText();
    case "changes": return LOG.rows.map(changeLine).join("\n");
    case "agents": return `Free read only access with no key.\n\n- MCP server: ${SITE}/api/mcp, streamable HTTP. Tools:\n${R.MCP_TOOLS.map(([t, d]) => `  - ${t}: ${d}`).join("\n")}\n- JSON API: ${SITE}/api/v1/index.json, described at ${SITE}/api/v1/openapi.json\n- Guides: ${SITE}/llms.txt and ${SITE}/llms-full.txt\n- Feed of changes: ${SITE}/feed.xml`;
    default: return "";
  }
};
for (const rt of routes) {
  if (rt.name === "research") continue;
  if (rt.name === "home") { write("index.md", LLMS); continue; }
  const m = R.meta(rt);
  write(mdPath(rt).slice(1), `# ${m.title.replace(/ · PQAI$/, "")}\n\nPage: ${full(R.pathOf(rt))}\nLast changed ${R.modified(rt)}. Data as of ${R.now()}, model ${Q.version}.\n\n${mdBody(rt)}\n\n---\nPQAI, ${SITE}. Guide for language models: ${SITE}/llms.txt. API and MCP: ${SITE}/agents.\n`);
}

// ---- Discovery files: RFC 9727 API catalog, an MCP server card and the IndexNow key.
const INDEXNOW_KEY = "7c1f9a4e2b5d4d3c8a6e0f1b9d2c4a58";
const wk = (rel, obj) => write(`.well-known/${rel}`, JSON.stringify(obj, null, 2) + "\n");
wk("api-catalog", { linkset: [{ anchor: `${SITE}/api/v1/`, "service-desc": [{ href: `${SITE}/api/v1/openapi.json`, type: "application/vnd.oai.openapi+json" }], "service-doc": [{ href: `${SITE}/agents`, type: "text/html" }], "describedby": [{ href: `${SITE}/llms.txt`, type: "text/plain" }] }, { anchor: `${SITE}/api/mcp`, "service-doc": [{ href: `${SITE}/agents`, type: "text/html" }], "service-desc": [{ href: `${SITE}/.well-known/mcp/server-card.json`, type: "application/json" }] }] });
wk("mcp/server-card.json", { ...mcp.SERVER, documentationUrl: `${SITE}/agents`, remotes: [{ type: "streamable-http", url: `${SITE}/api/mcp`, supportedProtocolVersions: mcp.VERSIONS }], authentication: { required: false }, tools: mcp.TOOLS.map(({ name, title, description }) => ({ name, title, description })) });
write(`${INDEXNOW_KEY}.txt`, INDEXNOW_KEY);
// Public half of the key that proves this domain to the MCP Registry. To publish from a new machine, make a new key and replace this line.
write(".well-known/mcp-registry-auth", "v=MCPv1; k=ed25519; p=clmkxk5i+wJOxoVa7JS528vizhw71jfNqKPriVks46A=\n");
json("site.webmanifest", { name: "PQAI, quantum readiness grades", short_name: "PQAI", start_url: "/", display: "browser", background_color: "#000000", theme_color: "#000000", icons: [{ src: "/icon-192.png", sizes: "192x192", type: "image/png" }, { src: "/icon-512.png", sizes: "512x512", type: "image/png" }] });

// ---- JSON API
const CITE = `PQAI, <entity> quantum readiness, <grade>, model ${Q.version}, data of ${R.dateLabel(R.now())}. <entity page URL>`;
json("api/v1/index.json", {
  name: "PQAI", description: intro.slice(2), site: `${SITE}/`, version: Q.version, status: Q.status, referenceDate: Q.referenceDate, generatedAt: Q.generatedAt,
  entities: S.entities, rated: Q.entities.filter((e) => e.rated !== false).length, withOwnEvidence: OWN, followChain: S.follow, atDefault: S.default, cite: CITE,
  endpoints: Object.fromEntries([...R.API_ROUTES, ...(has("deadlines") ? [["/api/v1/deadlines.json", "Dates set by governments and regulators"]] : [])]), mcp: `${SITE}/api/mcp`, llms: `${SITE}/llms.txt`, llmsFull: `${SITE}/llms-full.txt`, feed: `${SITE}/feed.xml`, docs: full(R.U.agents),
  rules: lib.methodJSON().rules, credits: Object.values(lib.CREDITS),
});
json("api/v1/entities.json", { referenceDate: Q.referenceDate, version: Q.version, count: Q.entities.length, cite: CITE, entities: Q.entities.map((e) => lib.entityJSON(e, true)) });
for (const e of Q.entities) json(`api/v1/entities/${e.id}.json`, lib.entityJSON(e));
for (const [old, id] of olds) json(`api/v1/entities/${old}.json`, { ...lib.entityJSON(Q.byId.get(id)), mergedFrom: old });
json("api/v1/method.json", lib.methodJSON());
json("api/v1/roadmap.json", { ...(lib.roadmapJSON() ?? {}), dates: lib.datesJSON() });
json("api/v1/changes.json", { referenceDate: Q.referenceDate, changes: lib.changesJSON({ limit: 1000 }).changes });
if (has("deadlines")) json("api/v1/deadlines.json", { referenceDate: Q.referenceDate, ...Q.deadlines });
if (H) json("api/v1/hacks.json", { source: H.source, url: H.url, credit: lib.CREDITS.hacks, since: H.since, sinceLabel: H.sinceLabel, note: H.note, syncedAt: H.syncedAt, aiMethod: H.aiMethod, aiKinds: H.aiKinds, count: H.count, incidents: H.incidents.map(lib.hackJSON) });
const ok = (ref, description) => ({ 200: { description, content: { "application/json": { schema: { $ref: `#/components/schemas/${ref}` } } } } });
const get = (operationId, summary, ref, parameters) => ({ get: { operationId, summary, ...(parameters ? { parameters } : {}), responses: ok(ref, summary) } });
const str = { type: "string" }, strN = { type: ["string", "null"] };
json("api/v1/openapi.json", {
  openapi: "3.1.0",
  info: { title: "PQAI API", version: Q.version, description: "Quantum readiness grades for banks, payment networks, market operators, central banks, crypto firms, stablecoins, trading venues and blockchains. Read only, free, no key. Cite the entity page URL, the grade, the model version and the data date. Grades run from A, the lowest expected loss, to E, and each band splits in thirds, so B1 is better than B3. Most entities have no public document and sit at a marked default, which is not a finding about them.", contact: { url: full(R.U.agents) } },
  servers: [{ url: SITE }],
  paths: {
    "/api/v1/index.json": get("getIndex", "What is available, the data date and how to cite it", "Any"),
    "/api/v1/entities.json": get("listEntities", "Every entity with its grade, compact", "EntityList"),
    "/api/v1/entities/{id}.json": get("getEntity", "One entity in full, with evidence, sources, roadmap, hacks and a citation", "Entity", [{ name: "id", in: "path", required: true, schema: str, description: "Entity id, such as ethereum, jpmorgan or usdc. Find ids with searchEntities." }]),
    "/api/v1/search": get("searchEntities", "Entities that match a name, symbol, country, sector or question, best first", "SearchResult", [
      { name: "q", in: "query", required: true, schema: str, description: "Name, symbol, country, sector or question" },
      { name: "sector", in: "query", schema: { type: "string", enum: Q.sectors.map((s) => s.id) } },
      { name: "limit", in: "query", schema: { type: "integer", minimum: 1, maximum: 50, default: 10 } }]),
    "/api/v1/method.json": get("getMethod", "Scenarios, parameters with kinds and sources, bands and stage scales", "Any"),
    "/api/v1/roadmap.json": get("getRoadmap", "Dates ahead, dates that passed and launches, each with its source, plus roadmap rows from postAIstatus.com, CC BY 4.0", "Any"),
    ...(has("deadlines") ? { "/api/v1/deadlines.json": get("getDeadlines", "Dates set by governments and regulators for post-quantum migration", "Any") } : {}),
    "/api/v1/hacks.json": get("getHacks", "Crypto hacks since 30 November 2022, from DefiLlama", "Any"),
    "/api/v1/changes.json": get("getChanges", "Stage, evidence, grade and list changes with their reasons", "Any"),
  },
  components: { schemas: {
    Any: { type: "object" },
    EntityCompact: { type: "object", properties: {
      id: str, name: str, sector: str, sectorLabel: str, country: strN, symbol: strN,
      grade: { type: ["string", "null"], description: "Grade with its notch, A1 best to E3 worst" }, band: strN,
      expectedLossPct: { type: ["object", "null"], properties: { early: { type: "number" }, baseline: { type: "number" }, late: { type: "number" } } },
      stage: { type: ["integer", "null"], description: "0 nothing public found to 5 old keys retired" }, stageLabel: strN, evidence: { type: "string", description: "primary, secondary, inherited or default. Default means no public document was found." },
      headline: str, checked: str, changed: str, updated: str, url: str, api: str } },
    Entity: { allOf: [{ $ref: "#/components/schemas/EntityCompact" }, { type: "object", properties: { answer: str, cite: str, basis: str, sources: { type: "array", items: { type: "object", properties: { title: str, url: str, publisher: str, published: str } } } } }] },
    EntityList: { type: "object", properties: { referenceDate: str, count: { type: "integer" }, entities: { type: "array", items: { $ref: "#/components/schemas/EntityCompact" } } } },
    SearchResult: { type: "object", properties: { query: str, count: { type: "integer" }, results: { type: "array", items: { $ref: "#/components/schemas/Entity" } } } },
  } },
});

console.log(`pages: ${routes.length + 1} html, ${files} files written to ${path.relative(root, OUT) || OUT} for ${SITE} in ${Date.now() - t0} ms`);
