// Shared by the page build (scripts/build-pages.mjs) and the serverless functions (api/): loads the built data once
// and answers questions about it in the forms machines use, as plain text cards, JSON objects and search results.
// Facts, wording and citations come from site/render.js, so the API, the MCP server and the pages always agree.
const R = require("../site/render.js");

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
const CREDITS = {
  roadmap: "Roadmap rows: postAIstatus.com by Adithya, licensed CC BY 4.0, https://postaistatus.com",
  hacks: "Hacks: DefiLlama, https://defillama.com/hacks",
  market: "Market values: DefiLlama and CoinGecko",
};

const sectorLabel = (id) => data().Q.sectors.find((s) => s.id === id)?.label ?? id;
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

// One entity as the API and the MCP server give it. compact drops the long fields.
const entityJSON = (e, compact) => {
  const { Q } = data();
  const scale = R.scaleOf(e);
  const base = {
    id: e.id, name: e.name, sector: e.sector, sectorLabel: sectorLabel(e.sector), country: e.country ?? null, symbol: e.symbol ?? null,
    assetKind: e.assetKind ?? null, rated: e.rated, grade: e.gradeFine ?? e.grade ?? null, band: e.grade ?? null, logo: e.logo ?? null, website: e.website ?? null,
    expectedLossPct: e.rated ? { early: PCT(e.qel.early), baseline: PCT(e.qel.baseline), late: PCT(e.qel.late) } : null,
    stage: e.stage ?? null, stageLabel: e.stage == null ? null : scale[e.stage], evidence: e.stageStatus,
    url: url(R.U.entity(e.id)), api: url(`/api/v1/entities/${e.id}.json`),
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

// One entity as plain text, for llms-full.txt and the fetch tool.
const entityText = (e) => {
  const j = entityJSON(e);
  const L = [`## ${e.name}`, "", j.answer, "", `Page: ${j.url}`, `Sector: ${j.sectorLabel}${j.country ? `. Country: ${j.country}` : ""}${j.symbol ? `. Symbol: ${j.symbol}` : ""}.`];
  if (e.rated) {
    L.push(`Grade: ${j.grades.baseline} on the baseline scenario, ${j.grades.early} if arrival is early, ${j.grades.late} if late.`);
    L.push(`Quantum expected loss: early ${j.expectedLossPct.early}%, baseline ${j.expectedLossPct.baseline}%, late ${j.expectedLossPct.late}%.`);
    L.push(`Migration stage: ${j.stage} of 5, ${String(j.stageLabel).toLowerCase()}. Evidence: ${j.evidence}, ${String(j.evidenceMeaning).toLowerCase()}.`);
    if (j.indicative) L.push("Indicative grade: scored from public statements only, says nothing about internal systems.");
  } else L.push("Grade: not rated. No reviewed public evidence on its post-quantum migration. That is not a finding that no programme exists.");
  if (e.stageBasis && e.rated) L.push(`Why this stage: ${e.stageBasis}`);
  if (j.review) L.push(`Review of ${j.review.checked}: ${j.review.note}${j.review.leads.length ? ` Leads: ${j.review.leads.map((l) => `${l.title} (${l.url})`).join("; ")}` : ""}`);
  if (j.market?.kind === "marketCap") L.push(`Market cap: ${R.money(j.market.usd)} (${j.market.ticker}, ${j.market.asOf}, companiesmarketcap.com).`);
  if (j.sources.length) L.push(`Sources: ${j.sources.map((s) => `${s.title} (${s.url})`).join("; ")}`);
  if (j.chains?.length) L.push(`Chains tracked: ${j.chains.map((c) => `${c.name} ${c.grade} ${c.expectedLossPct}%${c.share != null ? `, ${Math.round(c.share * 100)}% of supply` : ""}`).join("; ")}`);
  if (j.roadmap) L.push(`Public roadmap, ${j.roadmap.status}: ${j.roadmap.now} (${CREDITS.roadmap}. Context only.)`);
  { const a = data().Q.alchemy?.chains?.find((x) => x.entity === e.id); if (a) L.push(`Alchemy tracker (context, never a grade input): stage ${a.stage}${a.nextMilestone ? `. Next milestone: ${a.nextMilestone.name}, ${a.nextMilestone.timing}` : ""}${a.target ? `. Target: ${a.target.timing}${a.target.scope ? `, ${a.target.scope}` : ""}` : ""}${a.schemes?.length ? `. Schemes: ${a.schemes.join(", ")}` : ""}. https://www.alchemy.com/quantum-readiness`); }
  if (j.hacks) L.push(`Hacks database since AI: ${j.hacks.incidents}, ${R.money(j.hacks.reportedLossUsd)} reported lost (DefiLlama). Not quantum attacks, never a grade input.`);
  L.push(`Cite as: ${j.cite}`);
  return L.join("\n");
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
    evidence: Q.statusKey,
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

// Search across entities, pages and hacks. Plain token scoring, good enough for names and symbols.
const PAGES = [
  { id: "page:method", title: "Method and sources", path: R.U.method, words: "method model qel quantum expected loss grade band scenario parameter source evidence stage how graded independence limits" },
  { id: "page:research", title: "What AI and quantum computers have broken, and what they have not", path: R.U.research, words: "research note paper ai quantum bitcoin break crack rsa encryption scare anthropic openai cloudflare lattice qubits fear deadline institutions faq" },
  { id: "page:roadmap", title: "Post-quantum roadmaps for chains and infrastructure", path: R.U.roadmap, words: "roadmap plan timeline post quantum pq migration chains infrastructure postaistatus" },
  { id: "page:hacks", title: "Crypto hacks database since AI", path: R.U.hacks, words: "hacks hack exploit exploits stolen theft incidents ai chatgpt key compromise defillama losses" },
  { id: "page:changes", title: "Changes to grades", path: R.U.changes, words: "changes change log history updates new added" },
  { id: "page:agents", title: "API and MCP server", path: R.U.agents, words: "api mcp json agents llm assistant connector cite citation openapi" },
];
const score = (hay, q, toks) => {
  const h = norm(hay); if (!h) return 0;
  if (h === q) return 100;
  let s = h.startsWith(q) ? 60 : h.includes(q) ? 35 : 0;
  for (const t of toks) if (t.length > 1 && new RegExp(`\\b${t.replace(/[^a-z0-9]/g, "")}`).test(h)) s += 8;
  return s;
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
const search = (query, { limit = 10, kinds = ["entity", "page", "hack"] } = {}) => {
  const { Q, H } = data();
  const q = norm(query), toks = q.split(" ").filter(Boolean);
  if (!q) return [];
  const out = [];
  if (kinds.includes("entity")) for (const e of Q.entities) {
    const s = Math.max(score(e.name, q, toks), score(e.id, q, toks), e.symbol ? score(e.symbol, q, toks) * 0.9 : 0, score(`${e.name} ${e.symbol ?? ""} ${e.country ?? ""} ${sectorLabel(e.sector)}`, q, toks) * 0.6);
    if (s > 0) out.push({ id: `entity:${e.id}`, title: `${e.name}: ${e.rated ? e.gradeFine ?? e.grade : "not rated"} quantum readiness`, url: url(R.U.entity(e.id)), s: s + (e.rated && e.stageStatus !== "default" ? 4 : 0) + (e.sector !== "asset" ? 1 : 0) });
  }
  if (kinds.includes("page")) for (const p of PAGES) { const s = score(`${p.title} ${p.words}`, q, toks) * 0.7; if (s > 0) out.push({ id: p.id, title: p.title, url: url(p.path), s }); }
  if (kinds.includes("hack") && H) for (const x of H.incidents) {
    const s = Math.max(score(x.name, q, toks), score(`${x.name} ${x.technique ?? ""} ${x.classification ?? ""} ${x.chains.join(" ")}`, q, toks) * 0.5);
    if (s > 20) out.push({ id: `hack:${x.id}`, title: `${x.name} hack, ${x.date}, ${R.money(x.amountUsd)}`, url: url(`${R.U.hacks}?q=${encodeURIComponent(x.name)}`), s: s * 0.8 });
  }
  return out.sort((a, b) => b.s - a.s).slice(0, limit).map(({ s, ...r }) => r);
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
    if (s === "page:method") text = methodText();
    else if (s === "page:research") text = paperText();
    else if (s === "page:roadmap") text = roadmapText();
    else if (s === "page:hacks") text = hacksText();
    else if (s === "page:changes") text = (Q.changes ?? []).map((c) => `- ${c.date} ${c.kind}: ${c.text}`).join("\n");
    else text = "PQAI serves the same data over a JSON API under /api/v1 and an MCP server at /api/mcp. See the page for routes and tools.";
    return { id: s, title: p.title, text, url: url(p.path), metadata: { version: Q.version, referenceDate: Q.referenceDate } };
  }
  if (s.startsWith("hack:") && H) {
    const x = H.incidents.find((h) => h.id === s.slice(5)); if (!x) return null;
    return { id: s, title: `${x.name} hack, ${x.date}`, text: hackText(x), url: url(`${R.U.hacks}?q=${encodeURIComponent(x.name)}`), metadata: { source: "DefiLlama", date: x.date, amountUsd: x.amountUsd } };
  }
  const e = findEntity(s.replace(/^entity:/, ""));
  if (!e) return null;
  return { id: `entity:${e.id}`, title: `${e.name} quantum readiness`, text: entityText(e), url: url(R.U.entity(e.id)), metadata: { grade: e.gradeFine ?? e.grade ?? "not rated", version: Q.version, referenceDate: Q.referenceDate, cite: R.cite(e) } };
};

const roadmapJSON = (f = {}) => {
  const { Q } = data();
  const T = Q.tracker; if (!T) return null;
  let rows = T.rows;
  if (f.kind) rows = rows.filter((r) => r.kind === f.kind);
  if (f.status) rows = rows.filter((r) => r.status === f.status);
  if (f.entity) { const n = norm(f.entity), e = findEntity(f.entity); rows = rows.filter((r) => (e && r.entity === e.id) || norm(r.name).includes(n)); }
  return { source: T.source, url: T.url, author: T.author, license: T.license, credit: CREDITS.roadmap, checked: T.checked, note: "Third party summaries with their own links. Context only, never a grade input.", count: rows.length, rows: rows.map((r) => ({ ...r, entityUrl: r.entity ? url(R.U.entity(r.entity)) : null })) };
};
const roadmapText = () => { const r = roadmapJSON(); return r ? [`Source: ${r.credit}. Checked ${r.checked}. ${r.note}`, "", ...r.rows.map((x) => `- ${x.name} (${x.kind}), ${x.status}${x.dateLabel ? `, ${x.dateLabel}` : ""}: ${x.headline}`)].join("\n") : "No roadmap data."; };

const inRange = (d, since, until) => (!since || d >= since) && (!until || d <= until);
const hacksFilter = (f = {}) => {
  const { Q, H } = data();
  if (!H) return [];
  const q = norm(f.query), ch = f.chain ? norm(f.chain) : null, e = f.entity ? findEntity(f.entity) : null, cl = f.classification ? norm(f.classification) : null;
  return H.incidents.filter((x) => inRange(x.date, f.since, f.until)
    && (!q || norm(`${x.name} ${x.technique ?? ""} ${x.classification ?? ""} ${x.description ?? ""}`).includes(q))
    && (!ch || x.chains.some((c) => norm(c) === ch))
    && (!e || (Q.hacks?.links?.[x.id] ?? []).includes(e.id))
    && (!cl || norm(x.classification) === cl || norm(x.technique) === cl)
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
  if (f.top) groups = groups.slice(0, f.top);
  return { by, filters: { ...f, by: undefined }, incidents: xs.length, reportedLossUsd: Math.round(xs.reduce((a, x) => a + (x.amountUsd ?? 0), 0)), groups, note: by === "chain" ? "An incident on several chains counts once per chain, with its full amount." : undefined, credit: CREDITS.hacks };
};
const hacksText = () => {
  const { H } = data(); if (!H) return "No hacks data.";
  const s = hackStats({ by: "year" }), c = hackStats({ by: "classification", top: 8 });
  return [`${H.count} crypto hacks and exploits since ${H.since} (${H.sinceLabel}), ${R.money(s.reportedLossUsd)} reported lost. ${CREDITS.hacks}. ${H.note}`, "",
    "By year:", ...s.groups.map((g) => `- ${g.key}: ${g.incidents} incidents, ${R.money(g.reportedLossUsd)}, largest ${g.largest.name} ${R.money(g.largest.amountUsd)}`), "",
    "By type:", ...c.groups.map((g) => `- ${g.key}: ${g.incidents} incidents, ${R.money(g.reportedLossUsd)}`), "",
    `AI mentions, reviewed by hand: ${H.incidents.filter((x) => x.ai).map((x) => `${x.name} (${x.date}, ${H.aiKinds[x.ai.kind]})`).join("; ") || "none"}. ${H.aiMethod}`].join("\n");
};

const listEntities = (f = {}) => {
  const { Q } = data();
  let xs = Q.entities.filter((e) => (!f.sector || e.sector === f.sector) && (!f.country || norm(e.country) === norm(f.country))
    && (!f.grade || (f.grade === "not_rated" ? !e.rated : e.grade === f.grade)) && (!f.evidence || e.stageStatus === f.evidence)
    && (f.stage == null || e.stage === f.stage) && (f.rated == null || e.rated === f.rated)
    && (!f.query || norm(`${e.name} ${e.symbol ?? ""} ${e.country ?? ""}`).includes(norm(f.query))));
  const key = { expected_loss: (e) => e.qel?.baseline ?? 9, name: (e) => e.name.toLowerCase(), value: (e) => -(e.market?.value ?? -1), stage: (e) => -(e.stage ?? -1) }[f.sort ?? "expected_loss"] ?? ((e) => e.qel?.baseline ?? 9);
  xs = xs.sort((a, b) => { const x = key(a), y = key(b); return x < y ? -1 : x > y ? 1 : a.name.localeCompare(b.name); });
  if (f.order === "desc") xs.reverse();
  const limit = Math.max(1, Math.min(200, f.limit ?? 25)), offset = Math.max(0, f.offset ?? 0);
  return { total: xs.length, offset, limit, entities: xs.slice(offset, offset + limit).map((e) => entityJSON(e, true)), referenceDate: Q.referenceDate };
};

module.exports = {
  R, SITE, url, data, CREDITS, norm, findEntity, entityJSON, entityText, methodJSON, methodText, paperText, plain, search, fetchDoc,
  roadmapJSON, roadmapText, hacksFilter, hackStats, hackJSON, hackText, hacksText, listEntities, PCT,
};
