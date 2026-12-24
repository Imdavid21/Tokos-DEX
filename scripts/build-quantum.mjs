// Builds data/latest/quantum.json from data/quantum/registry.json, evidence.json and universe.json.
// Also appends stage and evidence changes to data/latest/changelog.json.
// A parameter without evidence keeps its stated kind and is flagged. An entity with no public document takes the default stage 0, marked default.
// Entities that share a stage, scale and evidence status share one profile, which keeps the file small.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const eng = await import(path.join(root, "packages/qel/dist/index.js"));
const ev = JSON.parse(fs.readFileSync(path.join(root, "data/quantum/evidence.json"), "utf8"));
const reg = JSON.parse(fs.readFileSync(path.join(root, "data/quantum/registry.json"), "utf8"));
const uniFile = path.join(root, "data/quantum/universe.json");
const uni = fs.existsSync(uniFile) ? JSON.parse(fs.readFileSync(uniFile, "utf8")) : { chains: [], coins: {}, stablecoins: [], feeds: {} };
// Grades age with the clock: the reference date is the build day unless REFERENCE_DATE pins it.
const referenceDate = process.env.REFERENCE_DATE ?? new Date().toISOString().slice(0, 10);
const ref = new Date(referenceDate + "T00:00:00Z");
const refYear = ref.getUTCFullYear() + (ref - Date.UTC(ref.getUTCFullYear(), 0, 1)) / (365.25 * 864e5);
const yearsTo = (y) => y - refYear;
const sigma = eng.fitLognormal(ev.arrival.baseline.fit.t1, ev.arrival.baseline.fit.p1, ev.arrival.baseline.fit.t2, ev.arrival.baseline.fit.p2);
const scenarios = {
  baseline: { id: "baseline", label: ev.arrival.baseline.label, ...sigma },
  early: { id: "early", label: ev.arrival.early.label, medianYears: yearsTo(ev.arrival.early.medianYear + 0.5), sigma: sigma.sigma },
  late: { id: "late", label: ev.arrival.late.label, medianYears: yearsTo(ev.arrival.late.medianYear + 0.5), sigma: sigma.sigma },
};
const P = ev.params;
const KIND_WEIGHT = { structural: 1, measured: 1, proxy: 0.5, assumption: 0 };
const STAGE_WEIGHT = { primary: 1, inherited: 1, secondary: 0.5, default: 0 };
const round = (n) => Math.round(n * 1e4) / 1e4;
const host = (u) => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return u; } };
const readJson = (f, key) => { try { return JSON.parse(fs.readFileSync(path.join(root, f), "utf8"))[key] ?? {}; } catch { return {}; } };
// Evidence pages: title, publisher and publication date for each link (data/quantum/sources.json). The host name stands in when a row is missing.
const pages = readJson("data/quantum/sources.json", "sources");
const src = (u) => { const s = pages[u]; return s ? { title: s.title, url: u, publisher: s.publisher, published: s.published ?? null } : { title: host(u), url: u }; };
// Dated events per entity, past and planned (data/quantum/events.json). Context for the page and the timeline, never a grade input.
const eventRows = readJson("data/quantum/events.json", "events");
const eventsOf = (id) => { const xs = eventRows[id]; return xs?.length ? [...xs].sort((a, b) => a.date.localeCompare(b.date)) : undefined; };
// Dated notes on what was searched where no document was found (data/quantum/reviews.json).
const reviews = readJson("data/quantum/reviews.json", "reviews");

// Scores one entity from a stage and an exposed share parameter key. The other parameters come from the registry.
function score({ stage, e0Key, measured, rotate }) {
  const val = (k) => {
    const m = measured?.[k];
    if (m == null) return { v: P[k].value, kind: P[k].kind, sources: P[k].sources, chainLevel: false };
    if (typeof m.value !== "number" || !m.source || !m.method || !m.measuredAt) throw new Error(`measured ${k} needs value, source, method, measuredAt`);
    return { v: m.value, kind: "measured", sources: [{ title: m.method, url: m.source }], chainLevel: true };
  };
  const E0 = val(e0Key), DM = val("dormant"), HL = val("halfLifeYears"), YS = val("yearsPerStage");
  const rf = P.rotationFactor.value, sf = P.defaultStageFactor.value;
  const hlMult = (rotate === "Yes" ? rf : rotate === "Partly" ? (1 + rf) / 2 : 1) * (stage >= 5 ? sf * sf : stage >= 4 ? sf : 1);
  const mk = (e0, dm, hl, ys) => ({ e0, dormant: dm, halfLifeYears: round(hl * hlMult), availYears: eng.availYearsForStage(stage, ys) });
  const p = mk(E0.v, DM.v, HL.v, YS.v);
  const base = scenarios.baseline;
  const q = Object.fromEntries(Object.keys(scenarios).map((k) => [k, round(eng.qel(p, scenarios[k]))]));
  const rg = (k) => P[k].range ?? [P[k].value, P[k].value];
  const at = (e0, dm, hl, ys) => round(eng.qel(mk(e0, dm, hl, ys), base));
  const sensitivity = {
    note: "Baseline arrival QEL with one parameter moved to the end of its published range, others held.",
    yearsPerStage: [at(E0.v, DM.v, HL.v, rg("yearsPerStage")[0]), at(E0.v, DM.v, HL.v, rg("yearsPerStage")[1])],
    halfLifeYears: [at(E0.v, DM.v, rg("halfLifeYears")[0], YS.v), at(E0.v, DM.v, rg("halfLifeYears")[1], YS.v)],
    dormant: [at(E0.v, rg("dormant")[0], HL.v, YS.v), at(E0.v, rg("dormant")[1], HL.v, YS.v)],
  };
  if (P[e0Key].range) sensitivity.e0 = [at(rg(e0Key)[0], DM.v, HL.v, YS.v), at(rg(e0Key)[1], DM.v, HL.v, YS.v)];
  const inputs = [[e0Key, E0], ["yearsPerStage", YS], ["halfLifeYears", HL], ["dormant", DM]];
  return { p, q, sensitivity, inputs, kindParts: [E0, DM, HL, YS].map((x) => KIND_WEIGHT[x.kind]),
    assumptions: inputs.filter(([, x]) => x.kind === "assumption").map(([k]) => k), proxies: inputs.filter(([, x]) => x.kind === "proxy").map(([k]) => k), refYear };
}

const profiles = {};
// Notches: each band split in three by expected loss, 1 lowest. C1 is 5 to 8.3%.
const BANDS = [0, 0.01, 0.05, 0.15, 0.35, ev.notches?.top ?? 1];
const fine = (q) => { for (let i = 0; i < 5; i++) if (q < BANDS[i + 1] || i === 4) { const n = Math.min(3, 1 + Math.floor(((q - BANDS[i]) / (BANDS[i + 1] - BANDS[i])) * 3)); return `${eng.qelGrade(q)}${n}`; } };
const profileFor = ({ stage, status, e0Key, measured, rotate }) => {
  const key = [stage, status, e0Key, measured ? JSON.stringify(measured) : "", rotate ?? ""].join("|");
  if (profiles[key]) return key;
  const s = score({ stage, e0Key, measured, rotate });
  profiles[key] = {
    params: s.p, assumptions: s.assumptions, proxies: s.proxies,
    qel: s.q, grade: eng.qelGrade(s.q.baseline), gradeFine: fine(s.q.baseline), rotate: rotate ?? null, gradeEarly: eng.qelGrade(s.q.early), gradeLate: eng.qelGrade(s.q.late), gradeFineEarly: fine(s.q.early), gradeFineLate: fine(s.q.late),
    pathLiveYear: Math.round((refYear + s.p.availYears) * 10) / 10,
    sensitivity: s.sensitivity,
    inputs: s.inputs.map(([k, x]) => ({ param: k, label: P[k].label, value: x.v, kind: x.kind, basis: P[k].basis, sources: x.sources })),
    evidenceCoverage: round(((STAGE_WEIGHT[status] ?? 0) + s.kindParts.reduce((a, b) => a + b, 0)) / 5),
  };
  return key;
};

function row(base, { stage, status, basis, sources, e0Key, measured, scale, rotate }) {
  return {
    ...base, rated: true, stage, stageScale: scale, stageStatus: status, stageBasis: basis, sources,
    p: profileFor({ stage, status, e0Key, measured, rotate }),
  };
}

const coins = uni.coins ?? {};
// DefiLlama quantum readiness rows (transcribed): key exposure and rotation answers per chain. Rotation feeds the half-life.
const dlFile = path.join(root, "data/quantum/defillama.json");
const dl = fs.existsSync(dlFile) ? JSON.parse(fs.readFileSync(dlFile, "utf8")) : null;
const dlBy = new Map((dl?.chains ?? []).map((r) => [r.entity, r]));
const llamaToChain = new Map();
const chainRows = [];
const curatedIds = new Set(reg.chains.map((c) => c.chainId).filter((x) => x != null));
const usedIds = new Set();
const uniq = (id) => { if (usedIds.has(id)) throw new Error(`duplicate entity id ${id}`); usedIds.add(id); return id; };

// Why an entity with no public document sits at stage 0. The date is there when someone looked.
const defaultBasis = (id) => {
  const rv = reviews[id];
  return `${rv ? `No public document on its own post-quantum migration was found in our review of ${rv.checked}` : "No public document on its post-quantum migration has been reviewed yet"}, so it takes the default stage 0. This is a default under the model, not a finding that no programme exists. A published plan, pilot or rollout would raise it.`;
};
for (const c of reg.chains) {
  const u = c.llama ? uni.chains.find((x) => x.llama === c.llama) : null;
  const has = c.stage != null;
  const sources = (c.sources ?? [c.source, c.source2, c.source3]).filter(Boolean).map(src);
  const r = row({ id: uniq(c.id), name: c.name, aka: c.aka, sector: "chain", chainId: c.chainId ?? null, symbol: u?.symbol ?? null, market: u && !u.gone ? { kind: "tvl", value: u.tvl } : null, geckoId: u?.geckoId ?? c.gecko ?? null, llama: c.llama ?? null, gone: u?.gone },
    { stage: has ? c.stage : ev.defaults.stage.value, status: has ? c.status : "default", basis: has ? c.basis : defaultBasis(c.id), sources, e0Key: "e0", measured: c.measured, scale: "chain", rotate: dlBy.get(c.id)?.rotateInPlace });
  if (has) Object.assign(r, { headline: c.headline, checked: c.checked, why: c.why, events: eventsOf(c.id) });
  chainRows.push(r); if (u) llamaToChain.set(u.llama, r);
}
for (const u of uni.chains) {
  if (llamaToChain.has(u.llama) || (u.chainId != null && curatedIds.has(u.chainId))) continue;
  const r = row({ id: uniq(u.id), name: u.name, sector: "chain", chainId: u.chainId, symbol: u.symbol, market: u.gone ? null : { kind: "tvl", value: u.tvl }, geckoId: u.geckoId, llama: u.llama, discovered: true, gone: u.gone },
    { stage: ev.defaults.stage.value, status: "default", basis: defaultBasis(u.id), sources: [], e0Key: "e0", scale: "chain" });
  chainRows.push(r); llamaToChain.set(u.llama, r);
}
// DefiLlama short names that read badly on a page. The feed name stays searchable as an old name.
for (const c of chainRows) { const n = reg.chainNames?.[c.id]; if (n && n !== c.name) { c.aka = [...(c.aka ?? []), c.name]; c.name = n; } }
const chains = chainRows;
const byId = new Map(chains.map((c) => [c.id, c]));

const insts = reg.institutions.map((i) => {
  const base = { id: uniq(i.id), name: i.name, aka: i.aka, sector: i.sector, country: i.country ?? null };
  // No public document found or reviewed: the model's default applies, stage 0 with status default, the same rule chains follow.
  if (i.stage == null) return { ...row(base, { stage: 0, status: "default", basis: defaultBasis(i.id), sources: [], e0Key: "e0Institution", scale: "institution" }), indicative: true };
  return { ...row(base, { stage: i.stage, status: i.status, basis: i.basis, sources: i.sources.map(src), e0Key: "e0Institution", scale: "institution" }), indicative: true,
    headline: i.headline, evidenceType: i.evidenceType, checked: i.checked, why: i.why, events: eventsOf(i.id) };
});

// What each stage would earn an institution under the same model, for unrated pages. A reading aid, not a grade.
const institutionLadder = [0, 1, 2, 3, 4, 5].map((stage) => { const q = score({ stage, e0Key: "e0Institution" }).q; return { stage, qel: q.baseline, grade: fine(q.baseline) }; });
const instById = new Map(insts.map((i) => [i.id, i]));
const pf = (c) => profiles[c.p];
const worstOf = (cs) => cs.reduce((m, c) => (pf(c).qel.baseline > pf(m).qel.baseline ? c : m));
const assetFrom = (a, cs, extra) => {
  const worst = worstOf(cs);
  return { ...worst, ...extra, llama: undefined, id: uniq(a.id), name: a.name, aka: a.aka, gone: a.gone, symbol: a.symbol, sector: "asset", assetKind: a.kind, chainId: undefined, geckoId: undefined, discovered: undefined, country: null,
    headline: undefined, why: undefined, events: undefined, worstChain: worst.name, worstChainId: worst.id, chains: cs.map((c) => ({ id: c.id, share: a.shares?.[c.id] })) };
};
const usd = (n) => (Number.isFinite(n) ? Math.round(n) : null);
const stableByGecko = new Map(uni.stablecoins.filter((s) => s.geckoId).map((s) => [s.geckoId, s]));
const assets = [];
const covered = new Set();
// The chains a stablecoin is tracked on: every tracked chain that holds at least 5% of its supply.
const MIN_SHARE = 0.05;
const spread = (s) => {
  const held = Object.entries(s.chains).map(([n, v]) => [llamaToChain.get(n), v]).filter(([c]) => c);
  const total = s.circulating || 1, tracked = held.filter(([, v]) => v / total >= MIN_SHARE).sort((a, b) => b[1] - a[1]);
  return { chains: tracked.map(([c]) => c), shares: Object.fromEntries(tracked.map(([c, v]) => [c.id, round(v / total)])), coverage: round(held.reduce((a, [, v]) => a + v, 0) / total) };
};
for (const a of reg.assets) {
  // A stablecoin with a supply feed follows the 5% rule like every other stablecoin. The hand list is the fallback.
  const sp = a.kind === "stablecoin" && stableByGecko.get(a.gecko) ? spread(stableByGecko.get(a.gecko)) : null;
  if (sp?.chains.length) a.shares = sp.shares;
  const cs = sp?.chains.length ? sp.chains : a.chains.map((id) => { const c = byId.get(id); if (!c) throw new Error(`asset ${a.id} names unknown chain ${id}`); return c; });
  const iss = a.issuer ? instById.get(a.issuer) : null;
  if (a.issuer && !iss) throw new Error(`asset ${a.id} names unknown issuer ${a.issuer}`);
  const co = coins[a.gecko], st = stableByGecko.get(a.gecko);
  covered.add(a.gecko);
  assets.push(assetFrom(a, cs, {
    feed: a.kind === "stablecoin" && st ? `stable:${st.llamaId}` : `gecko:${a.gecko}`,
    market: { kind: a.kind === "stablecoin" ? "supply" : "cap", value: usd(a.kind === "stablecoin" ? st?.circulating ?? co?.marketCap : co?.marketCap), price: co?.price ?? null, change24h: co?.change24h ?? null, rank: co?.rank ?? null },
    issuer: iss ? { id: iss.id, name: iss.name, rated: iss.rated, stage: iss.stage, stageStatus: iss.stageStatus, grade: iss.grade } : null,
    issuerSurface: a.kind === "native" ? "none" : iss && iss.rated ? "plan published, not scored" : "unassessed",
    note: "The grade is the chain with the highest QEL among those tracked. The issuer key surface is shown, not scored.",
  }));
}
// Chain tokens: each chain's own token, tracked on that chain.
for (const c of chains) {
  const co = c.geckoId ? coins[c.geckoId] : null;
  if (!co || covered.has(c.geckoId)) continue;
  covered.add(c.geckoId);
  assets.push(assetFrom({ id: `coin-${c.geckoId}`, name: co.name, symbol: co.symbol, kind: "chain token" }, [c], {
    feed: `gecko:${c.geckoId}`,
    market: { kind: "cap", value: usd(co.marketCap), price: co.price ?? null, change24h: co.change24h ?? null, rank: co.rank ?? null }, issuer: null, issuerSurface: "none",
    note: "The grade is the chain this token runs on. The issuer key surface is shown, not scored.",
  }));
}
// Stablecoins: tracked on every graded chain holding at least 5% of supply. Skipped when graded chains hold under half of supply.
for (const s of uni.stablecoins) {
  if (s.geckoId && covered.has(s.geckoId)) continue;
  const { chains: tracked, shares, coverage: covg } = spread(s);
  if (covg < 0.5 || !tracked.length) continue;
  assets.push(assetFrom({ id: `stable-${s.id}`, name: s.name, symbol: s.symbol, kind: "stablecoin", shares, gone: s.gone }, tracked, {
    feed: `stable:${s.llamaId}`,
    market: s.gone ? null : { kind: "supply", value: usd(s.circulating), price: null, change24h: null, rank: null, coverage: covg }, issuer: null, issuerSurface: "unassessed",
    note: "The grade is the chain with the highest QEL among those holding at least 5% of supply. The issuer key surface is shown, not scored.",
  }));
}

// Merge duplicates: a native coin or chain token tracked on exactly one chain is that chain, so it becomes one entry.
// The chain keeps its id, takes the token's market cap as its value and keeps TVL beside it. The token id becomes an alias.
const aliases = {};
for (let i = assets.length - 1; i >= 0; i--) {
  const a = assets[i];
  if (!["native", "chain token"].includes(a.assetKind) || a.chains.length !== 1) continue;
  const c = byId.get(a.chains[0].id);
  if (!c) continue;
  c.tvl = c.market?.kind === "tvl" ? c.market.value : null;
  c.market = a.market; c.feed = a.feed; c.symbol = a.symbol ?? c.symbol; c.token = { id: a.id, name: a.name.replace(/[\u200b-\u200d\ufeff]/g, ""), symbol: a.symbol };
  if (!c.geckoId && a.feed?.startsWith("gecko:")) c.geckoId = a.feed.slice(6);
  aliases[a.id] = c.id;
  assets.splice(i, 1);
}

// Perpetual futures DEXs (DefiLlama open interest, scripts/sync-perps.mjs). A venue takes the worst QEL among the tracked chains it runs on,
// like an asset. A venue on no tracked chain (off chain matching, own app chain) takes the default stage 0. Open interest is its value.
let perpsFile = null;
try { perpsFile = JSON.parse(fs.readFileSync(path.join(root, "data/quantum/perps.json"), "utf8")); } catch { /* not synced yet */ }
const chainByLlama = new Map([...llamaToChain].map(([k, c]) => [k.toLowerCase(), c]));
// A venue that shares its name with a tracked chain says what it is, so two pages never carry the same title.
const chainNames = new Set(chains.map((c) => c.name.toLowerCase()));
const perps = (perpsFile?.perps ?? []).map((v0) => {
  const v = chainNames.has(v0.name.toLowerCase()) ? { ...v0, name: `${v0.name} perps` } : v0;
  const cs = [...new Set(v.chains.map((n) => chainByLlama.get(n.toLowerCase())).filter(Boolean))];
  const untracked = v.chains.filter((n) => !chainByLlama.has(n.toLowerCase()));
  const market = v.gone ? null : { kind: "oi", value: v.openInterestUsd, change7dPct: v.change7dPct, asOf: perpsFile.asOf };
  const common = { id: uniq(v.id), name: v.name, aka: undefined, gone: v.gone, sector: "perp_dex", assetKind: "perp dex", symbol: null, country: null, market, logo: v.logo, website: v.url, perp: { defillama: v.defillama, products: v.products, chains: v.chains, untracked, twitter: v.twitter } };
  if (!cs.length) {
    const basis = `${v.name} runs on ${v.chains.join(", ")}, which PQAI does not track as a chain with its own evidence, so the venue takes the default stage 0. This is a default under the model, not a finding that no programme exists. Venue level key handling (API keys, session keys, withdrawal signers) is shown on the page and not scored.`;
    return { ...row(common, { stage: 0, status: "default", basis, sources: [], e0Key: "e0", scale: "chain" }), chains: [], worstChain: null,
      note: "No tracked chain, so the venue takes the default stage 0. Venue level keys are shown, not scored." };
  }
  const w = worstOf(cs);
  return { ...w, ...common, llama: undefined, chainId: undefined, geckoId: undefined, discovered: undefined, token: undefined, tvl: undefined, feed: undefined, aliases: undefined,
    headline: undefined, why: undefined, events: undefined, review: undefined, worstChain: w.name, worstChainId: w.id, chains: cs.map((c) => ({ id: c.id })),
    note: `The grade is the chain with the highest QEL among those the venue runs on${untracked.length ? ` (${untracked.join(", ")} not tracked)` : ""}. Venue level keys are shown, not scored.` };
});
// Thumbnails: DefiLlama chain icons, CoinGecko coin images, DefiLlama stablecoin icons. Institutions get a monogram in the page.
const stableGecko = new Map(uni.stablecoins.map((s) => [`stable:${s.llamaId}`, s.geckoId]));
let noLlamaIcon = new Set();
try { noLlamaIcon = new Set(JSON.parse(fs.readFileSync(path.join(root, "data/quantum/chain-logo-missing.json"), "utf8")).ids); } catch { /* none */ }
for (const e of [...chains, ...assets]) {
  const gid = e.geckoId ?? (e.feed?.startsWith("gecko:") ? e.feed.slice(6) : stableGecko.get(e.feed));
  e.logo = e.sector === "chain" && e.llama && !noLlamaIcon.has(e.id) ? `https://icons.llamao.fi/icons/chains/rsz_${encodeURIComponent(e.llama.toLowerCase())}.jpg`
    : coins[gid]?.image ?? (e.feed?.startsWith("stable:") ? `https://icons.llamao.fi/icons/pegged/${encodeURIComponent(String(e.id).replace(/^stable-/, ""))}` : null);
}
// Institutions: official website from Wikidata (scripts/sync-logos.mjs), shown as that site's icon.
let instLogos = {};
try { instLogos = JSON.parse(fs.readFileSync(path.join(root, "data/quantum/logos.json"), "utf8")).institutions ?? {}; } catch { /* not synced yet */ }
// Hand checked official sites (data/quantum/logo-domains.json) fill in where Wikidata found no match, and win over it.
let handDomains = {};
try { handDomains = JSON.parse(fs.readFileSync(path.join(root, "data/quantum/logo-domains.json"), "utf8")).institutions ?? {}; } catch { /* none */ }
const fav = (d) => `https://www.google.com/s2/favicons?domain=${encodeURIComponent(d)}&sz=128`;
for (const e of insts) {
  const h = handDomains[e.id];
  // A hand row always wins. domain null means that no site is certain, and it blocks a wrong Wikidata match.
  if (h && "domain" in h) { if (h.domain) e.website = `https://${h.domain}`; if (h.icon) e.logo = fav(h.icon); if (h.wikidata) e.wikidata = h.wikidata; continue; }
  const l = instLogos[e.id];
  if (l?.domain) { e.logo = fav(l.domain); e.website = `https://${l.domain}`; e.wikidata = l.qid; }
}
// Hand merged institution duplicates keep their old id as an alias.
Object.assign(aliases, reg.institutionAliases ?? {});
// Evidence reviews for entities at the default stage: what was searched and what turned up. Context, never a grade input.
for (const e of [...chains, ...insts]) { const r = reviews[e.id]; if (r && e.stageStatus === "default") e.review = r; }
// Listed institutions: market cap from companiesmarketcap.com (scripts/sync-inst-values.mjs, tickers in listings.json).
let instValues = null;
try { instValues = JSON.parse(fs.readFileSync(path.join(root, "data/quantum/values.json"), "utf8")); } catch { /* not synced yet */ }
for (const e of insts) { const v = instValues?.institutions?.[e.id]; if (v?.marketCapUsd) e.market = { kind: "equity", value: v.marketCapUsd, ticker: v.ticker, asOf: instValues.asOf }; }
const SECTORS = [
  ["chain", "Blockchains"], ["asset", "Stablecoins"], ["perp_dex", "Perp DEXs"], ["bank", "Banks"], ["payments", "Payments"], ["market_infra", "Market infrastructure"],
  ["central_bank", "Central banks"], ["crypto_firm", "Crypto firms"],
];
const entities = [...chains, ...assets, ...perps, ...insts];
const sectors = SECTORS.map(([id, label]) => { const xs = entities.filter((e) => e.sector === id); return { id, label, count: xs.length, rated: xs.filter((e) => e.rated).length }; });

// Roadmap tracker (postAIstatus.com, CC BY 4.0): third party rows matched to our entities by name. Never moves a grade.
let tracker = null;
try {
  const t = JSON.parse(fs.readFileSync(path.join(root, "data/quantum/tracker.json"), "utf8"));
  const norm = (x) => x.toLowerCase().replace(/[^a-z0-9]/g, "");
  const alias = { xrpl: "xrpl" };
  const byName = new Map();
  for (const e of entities) if (e.sector !== "asset") for (const n of [e.name, ...(e.aka ?? [])]) { const k = norm(n); if (!byName.has(k)) byName.set(k, []); byName.get(k).push(e); }
  const rows = t.rows.map((r) => {
    const want = r.kind === "chain" ? (e) => e.sector === "chain" : (e) => e.sector !== "chain";
    const direct = entities.find((e) => e.id === alias[r.id] && want(e));
    const hit = direct ?? (byName.get(norm(r.name)) ?? []).find(want);
    return { ...r, entity: hit?.id ?? null };
  });
  tracker = { ...t, rows };
  console.log(`tracker: ${rows.filter((r) => r.entity).length}/${rows.length} rows matched to entities`);
} catch { /* no tracker file yet */ }

// Ethereum Foundation post-quantum site (pq.ethereum.org): own-source plan for Ethereum. Context for the stage, never a grade input.
let ethpq = null;
try { ethpq = JSON.parse(fs.readFileSync(path.join(root, "data/quantum/ethpq.json"), "utf8")); } catch { /* none */ }

// Post-Quantum Index (pqi.fyi): third party scores for ten chains, matched by id. Context and review leads only, never moves a grade.
let pqi = null;
try {
  const t = JSON.parse(fs.readFileSync(path.join(root, "data/quantum/pqi.json"), "utf8"));
  const map = { ethereum: ["ethereum", "eth"], bitcoin: ["bitcoin", "btc"], solana: ["solana", "sol"], near: ["near"], bnb: ["bnb-chain"], zcash: ["zcash"], avalanche: ["avalanche"], arbitrum: ["arbitrum"], base: ["base"], hyperliquid: ["hyperevm"] };
  const ids = new Set(entities.map((e) => e.id));
  pqi = { ...t, protocols: t.protocols.map((p) => ({ ...p, entities: (map[p.id] ?? []).filter((i) => ids.has(i)) })) };
  console.log(`pqi: ${pqi.protocols.length} protocols, ${pqi.protocols.reduce((n, p) => n + p.entities.length, 0)} entity links`);
} catch { /* no pqi file yet */ }

// Alchemy post-quantum tracker: stage, signature facts and dated milestones for 44 tracked chains. Context and review leads, never moves a grade.
let alchemy = null;
try { alchemy = JSON.parse(fs.readFileSync(path.join(root, "data/quantum/alchemy.json"), "utf8")); console.log(`alchemy: ${alchemy.chains.length} chains`); } catch { /* none */ }

// Hacks (DefiLlama, from the public release of ChatGPT on): totals per chain and per crypto firm for entity pages.
// Chains match on DefiLlama's chain name, firms on their exact name. Context only, never moves a grade.
let hacks = null;
try {
  const h = JSON.parse(fs.readFileSync(path.join(root, "data/hacks/hacks.json"), "utf8"));
  const norm = (x) => String(x).toLowerCase().replace(/[^a-z0-9]/g, "");
  const chainAlias = { "BNB Chain": "BSC", Binance: "BSC" };
  const chainBy = new Map();
  for (const e of entities) if (e.sector === "chain") { if (e.llama) chainBy.set(norm(e.llama), e); if (!chainBy.has(norm(e.name))) chainBy.set(norm(e.name), e); }
  const firmBy = new Map(entities.filter((e) => e.sector === "crypto_firm").flatMap((e) => [e.name, ...(e.aka ?? [])].map((n) => [norm(n), e])));
  const by = {}, links = {};
  for (const x of h.incidents) {
    const ids = new Set();
    for (const c of x.chains) { const e = chainBy.get(norm(chainAlias[c] ?? c)); if (e) ids.add(e.id); }
    const f = ["CEX", "Wallet", "Payments"].includes(x.target) ? firmBy.get(norm(x.name)) ?? firmBy.get(norm(x.name.replace(/\b(CEX|exchange)\b/gi, ""))) : null;
    if (f) ids.add(f.id);
    if (ids.size) links[x.id] = [...ids];
    for (const id of ids) {
      const s = (by[id] ??= { n: 0, usd: 0, last: null, top: [] });
      s.n++; s.usd += x.amountUsd ?? 0; if (!s.last || x.date > s.last) s.last = x.date; s.top.push(x);
    }
  }
  for (const s of Object.values(by)) {
    s.usd = Math.round(s.usd);
    s.top = s.top.sort((a, b) => (b.amountUsd ?? 0) - (a.amountUsd ?? 0)).slice(0, 3).map((x) => ({ id: x.id, name: x.name, date: x.date, usd: x.amountUsd }));
  }
  hacks = {
    source: h.source, url: h.url, since: h.since, sinceLabel: h.sinceLabel, syncedAt: h.syncedAt, count: h.count,
    usd: Math.round(h.incidents.reduce((a, x) => a + (x.amountUsd ?? 0), 0)), byEntity: by, links,
  };
  console.log(`hacks: ${h.count} incidents, ${Object.keys(by).length} entities with at least one`);
} catch { /* no hacks file yet */ }

// Change log: every build compares itself with the last one. A stage or evidence change carries its reason and link from the registry.
// Assets and venues that only follow a chain are counted on the chain's row, so one decision is one line.
// The full log is data/latest/changelog.json. quantum.json keeps the newest rows.
const prevFile = process.env.PREV_FILE ?? path.join(root, "data/latest/quantum.json");
const logFile = process.env.LOG_FILE ?? path.join(root, "data/latest/changelog.json");
let prev = null;
try { prev = JSON.parse(fs.readFileSync(prevFile, "utf8")); } catch { /* first build */ }
let log = prev?.changes ?? [];
try { log = JSON.parse(fs.readFileSync(logFile, "utf8")).rows; } catch { /* first log */ }
const today = new Date().toISOString().slice(0, 10);
const FOLLOWS = new Set(["asset", "perp_dex"]);
if (prev) {
  const flat = (list, prof) => new Map(list.map((e) => [e.id, { ...e, ...(e.p ? prof[e.p] : {}) }]));
  const pm = flat(prev.entities, prev.profiles), cur = flat(entities, profiles);
  // A renamed entity keeps its history: its old id is an alias, so the row before it is found under that id.
  const renamed = new Map();
  for (const [old, id] of Object.entries(aliases)) if (pm.has(old) && cur.has(id) && !pm.has(id)) { renamed.set(id, pm.get(old).name); pm.set(id, { ...pm.get(old), id }); }
  const fresh = [], moved = new Map(), drift = new Map();
  const REST = { primary: "its own published document", secondary: "outside reporting", inherited: "the published plan of its stack", default: "no document, so the default applies" };
  const g = (o, e) => (o.gradeFine !== e.gradeFine ? `, grade ${o.gradeFine} to ${e.gradeFine}` : "");
  for (const e of cur.values()) {
    const o = pm.get(e.id); if (!o || FOLLOWS.has(e.sector)) continue;
    const why = e.why && e.why !== o.why ? e.why : null;
    const base = { date: today, id: e.id, name: e.name, gradeFrom: o.gradeFine ?? null, gradeTo: e.gradeFine ?? null, why, url: e.sources?.[0]?.url ?? null };
    let r = null;
    if (o.stage !== e.stage) r = { ...base, kind: "stage", from: o.stage ?? null, to: e.stage, text: `${e.name} moved from stage ${o.stage ?? "none"} to stage ${e.stage}${g(o, e)}.` };
    else if (o.stageStatus !== e.stageStatus) r = { ...base, kind: "evidence", from: e.stage, to: e.stage, text: `${e.name} now rests on ${REST[e.stageStatus] ?? e.stageStatus}. Stage ${e.stage} is unchanged${g(o, e)}.` };
    else if (why) r = { ...base, kind: "evidence", from: e.stage, to: e.stage, text: `${e.name} has new evidence. Stage ${e.stage} is unchanged${g(o, e)}.` };
    if (r) { fresh.push(r); moved.set(e.id, r); }
    else if (o.gradeFine !== e.gradeFine) { const k = `${o.gradeFine} ${e.gradeFine}`; if (!drift.has(k)) drift.set(k, []); drift.get(k).push(e); }
  }
  for (const e of cur.values()) {
    const o = pm.get(e.id); if (!o || !FOLLOWS.has(e.sector) || (o.stage === e.stage && o.gradeFine === e.gradeFine)) continue;
    const by = moved.get(e.worstChainId) ?? moved.get(o.worstChainId);
    if (by) { by.followers = (by.followers ?? 0) + 1; continue; }
    if (o.stage === e.stage && o.worstChain === e.worstChain) { const k = `${o.gradeFine} ${e.gradeFine}`; if (!drift.has(k)) drift.set(k, []); drift.get(k).push(e); continue; }
    fresh.push({ date: today, kind: "grade", id: e.id, name: e.name, gradeFrom: o.gradeFine ?? null, gradeTo: e.gradeFine ?? null, why: null, url: null,
      text: `${e.name} now follows ${e.worstChain ?? "no tracked chain"}, the weakest chain it is tracked on${g(o, e)}.` });
  }
  // The same evidence can cross a notch as the reference date moves. Many at once share one line.
  for (const [k, xs] of drift) {
    const [from, to] = k.split(" ");
    if (xs.length > 5) fresh.push({ date: today, kind: "grade", id: null, name: null, gradeFrom: from, gradeTo: to, count: xs.length, text: `${xs.length} entities moved from ${from} to ${to} on the same evidence, because the model counts from today.` });
    else for (const e of xs) fresh.push({ date: today, kind: "grade", id: e.id, name: e.name, gradeFrom: from, gradeTo: to, text: `${e.name} moved from ${from} to ${to} on the same evidence, because the model counts from today.` });
  }
  for (const [id, was] of renamed) fresh.push({ date: today, kind: "renamed", id, name: cur.get(id).name, text: `${was} is now listed as ${cur.get(id).name}.`, url: cur.get(id).website ?? null });
  const added = entities.filter((e) => !pm.has(e.id));
  if (added.length > 8) {
    const by = {}; added.forEach((e) => { by[e.sector] = (by[e.sector] || 0) + 1; });
    fresh.push({ date: today, kind: "added", id: null, name: null, text: `${added.length} entities added: ${SECTORS.filter(([id]) => by[id]).map(([id, l]) => `${by[id]} ${l.toLowerCase()}`).join(", ")}.` });
  } else added.forEach((e) => fresh.push({ date: today, kind: "added", id: e.id, name: e.name, text: `${e.name} added to ${SECTORS.find(([id]) => id === e.sector)[1].toLowerCase()}.`, why: e.why ?? null, url: e.sources?.[0]?.url ?? null }));
  // Two entries for one body, folded into one.
  const merged = Object.entries(aliases).filter(([old, id]) => pm.has(old) && cur.has(id) && !renamed.has(id));
  if (merged.length) fresh.push({ date: today, kind: "removed", id: null, name: null, count: merged.length, text: `${merged.length === 1 ? "1 duplicate was" : `${merged.length} duplicates were`} merged: ${merged.slice(0, 12).map(([old, id]) => `${pm.get(old).name} into ${cur.get(id).name}`).join(", ")}${merged.length > 12 ? " and more" : ""}.` });
  // An entry taken off by hand says why (registry.json removed). The rest left a feed.
  const reasons = new Map((reg.removed ?? []).map((r) => [r.id, r]));
  const left = [...pm.keys()].filter((id) => !cur.has(id) && !aliases[id]);
  for (const id of left) { const r = reasons.get(id); if (r) fresh.push({ date: today, kind: "removed", id: null, name: r.name, text: `${r.name} left the list.`, why: r.why, url: r.url ?? null }); }
  const removed = left.filter((id) => !reasons.has(id)).map((id) => pm.get(id).name ?? id);
  if (removed.length) fresh.push({ date: today, kind: "removed", id: null, name: null, text: `${removed.length === 1 ? "1 entity left" : `${removed.length} entities left`} the list: ${removed.slice(0, 6).join(", ")}${removed.length > 6 ? " and more" : ""}.` });
  // Stage rises first, then new evidence, then the rest.
  const RANK = { stage: 0, evidence: 1, added: 2, renamed: 3, grade: 4, removed: 5 };
  fresh.sort((a, b) => RANK[a.kind] - RANK[b.kind] || (b.to ?? 0) - (a.to ?? 0) || (b.followers ?? 0) - (a.followers ?? 0));
  // A rebuild against an older file (after a merge, say) must not log the same change twice.
  const key = (r) => `${r.date} ${r.kind} ${r.id} ${r.text}`, seen = new Set(log.map(key));
  const news = fresh.filter((r) => !seen.has(key(r)));
  if (news.length) {
    log = [...news, ...log];
    fs.writeFileSync(logFile, `{"note":"Every logged change to a stage, its evidence, a grade or the list of entities, newest first.","rows":[\n${log.map((r) => JSON.stringify(r)).join(",\n")}\n]}\n`);
  }
  // updated: the day the evidence shown for an entity last changed. Prices and the moving reference date do not count.
  const sig = (e) => JSON.stringify([e.stage, e.stageStatus, e.stageStatus === "default" ? null : e.stageBasis, e.stageStatus === "default" ? [] : (e.sources ?? []).map((s) => s.url), e.review ? [e.review.checked, e.review.note] : null, (e.events ?? []).map((x) => [x.date, x.text])]);
  for (const e of entities) { const o = pm.get(e.id); e.updated = o && sig(o) === sig(e) ? o.updated ?? today : today; }
}
// changed: the day of the last stage change. history: every logged stage or evidence change, newest first.
{
  const byEntity = new Map();
  for (const r of log) if (r.id && (r.kind === "stage" || r.kind === "evidence")) { const id = aliases[r.id] ?? r.id; if (!byEntity.has(id)) byEntity.set(id, []); byEntity.get(id).push(r); }
  for (const e of entities) {
    if (FOLLOWS.has(e.sector)) continue;
    const xs = byEntity.get(e.id); if (!xs) continue;
    e.changed = xs.find((r) => r.kind === "stage")?.date;
    e.history = xs.map((r) => ({ date: r.date, kind: r.kind, from: r.from, to: r.to, gradeFrom: r.gradeFrom, gradeTo: r.gradeTo, why: r.why ?? null, url: r.url ?? null }));
  }
}
// How much of the list rests on its own evidence. Every page that counts entities reads these numbers.
const own = (e) => !FOLLOWS.has(e.sector) && (e.stageStatus === "primary" || e.stageStatus === "secondary");
const summary = {
  entities: entities.length, own: entities.filter(own).length, stack: entities.filter((e) => !FOLLOWS.has(e.sector) && e.stageStatus === "inherited").length,
  follow: entities.filter((e) => FOLLOWS.has(e.sector) && e.stageStatus !== "default").length, default: entities.filter((e) => e.stageStatus === "default").length,
  reviewed: entities.filter((e) => e.stageStatus === "default" && e.review).length,
};
let deadlines = null;
try { deadlines = JSON.parse(fs.readFileSync(path.join(root, "data/quantum/deadlines.json"), "utf8")); } catch { /* none */ }
const out = {
  changes: log.slice(0, 120), summary,
  feeds: { syncedAt: uni.syncedAt ?? null, sources: Object.values(uni.feeds ?? {}) },
  version: ev.version, status: ev.status, referenceDate, evidenceDate: ev.evidenceDate, generatedAt: new Date().toISOString(), note: ev.note,
  scenarios, profiles, parameters: P, stageScale: ev.stageScale, institutionStageScale: ev.institutionStageScale, statusKey: ev.statusKey,
  gradeBands: eng.QEL_GRADES.map((g) => ({ grade: g.grade, below: g.below === Infinity ? null : g.below })),
  sectors, entities, aliases, institutionLadder, deadlines, defillama: dl, alchemy, tracker, pqi, ethpq, hacks,
};
fs.mkdirSync(path.join(root, "data/latest"), { recursive: true });
fs.writeFileSync(path.join(root, "data/latest/quantum.json"), JSON.stringify(out) + "\n");
console.log(`quantum.json (${Object.keys(profiles).length} profiles): ${entities.length} entities`, sectors.map((s) => `${s.id} ${s.rated}/${s.count}`).join(" | "));
