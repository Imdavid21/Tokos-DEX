// Builds data/latest/quantum.json from data/quantum/registry.json, evidence.json and universe.json.
// A parameter without evidence keeps its stated kind and is flagged. An entity with no reviewed stage gets no grade.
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
const src = (u) => ({ title: host(u), url: u });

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

for (const c of reg.chains) {
  const u = c.llama ? uni.chains.find((x) => x.llama === c.llama) : null;
  const has = c.stage != null;
  const sources = [c.source, c.source2, c.source3].filter(Boolean).map(src);
  const r = row({ id: uniq(c.id), name: c.name, sector: "chain", chainId: c.chainId ?? null, symbol: u?.symbol ?? null, market: u ? { kind: "tvl", value: u.tvl } : null, geckoId: u?.geckoId ?? c.gecko ?? null, llama: c.llama ?? null },
    { stage: has ? c.stage : ev.defaults.stage.value, status: has ? c.status : "default", basis: has ? c.basis : ev.defaults.stage.basis, sources, e0Key: "e0", measured: c.measured, scale: "chain", rotate: dlBy.get(c.id)?.rotateInPlace });
  chainRows.push(r); if (u) llamaToChain.set(u.llama, r);
}
for (const u of uni.chains) {
  if (llamaToChain.has(u.llama) || (u.chainId != null && curatedIds.has(u.chainId))) continue;
  const r = row({ id: uniq(u.id), name: u.name, sector: "chain", chainId: u.chainId, symbol: u.symbol, market: { kind: "tvl", value: u.tvl }, geckoId: u.geckoId, llama: u.llama, discovered: true },
    { stage: ev.defaults.stage.value, status: "default", basis: ev.defaults.stage.basis, sources: [], e0Key: "e0", scale: "chain" });
  chainRows.push(r); llamaToChain.set(u.llama, r);
}
const chains = chainRows;
const byId = new Map(chains.map((c) => [c.id, c]));

let reviews = {};
try { reviews = JSON.parse(fs.readFileSync(path.join(root, "data/quantum/reviews.json"), "utf8")).reviews ?? {}; } catch { /* none */ }
const insts = reg.institutions.map((i) => {
  const base = { id: uniq(i.id), name: i.name, sector: i.sector, country: i.country ?? null };
  // No public document found or reviewed: the model's default applies, stage 0 with status default, the same rule chains follow.
  if (i.stage == null) {
    const rv = reviews[i.id];
    const basis = rv
      ? `No public document on its own post-quantum migration was found in our review of ${rv.checked}, so it takes the default stage 0. This is a default under the model, not a finding that no programme exists. A published plan, pilot or rollout would raise it.`
      : "No public document on its post-quantum migration has been reviewed yet, so it takes the default stage 0. This is a default under the model, not a finding that no programme exists. A published plan, pilot or rollout would raise it.";
    return { ...row(base, { stage: 0, status: "default", basis, sources: [], e0Key: "e0Institution", scale: "institution" }), indicative: true };
  }
  return { ...row(base, { stage: i.stage, status: i.status, basis: i.basis, sources: i.sources.map(src), e0Key: "e0Institution", scale: "institution" }), indicative: true };
});

// What each stage would earn an institution under the same model, for unrated pages. A reading aid, not a grade.
const institutionLadder = [0, 1, 2, 3, 4, 5].map((stage) => { const q = score({ stage, e0Key: "e0Institution" }).q; return { stage, qel: q.baseline, grade: fine(q.baseline) }; });
const instById = new Map(insts.map((i) => [i.id, i]));
const pf = (c) => profiles[c.p];
const worstOf = (cs) => cs.reduce((m, c) => (pf(c).qel.baseline > pf(m).qel.baseline ? c : m));
const assetFrom = (a, cs, extra) => {
  const worst = worstOf(cs);
  return { ...worst, ...extra, llama: undefined, id: uniq(a.id), name: a.name, symbol: a.symbol, sector: "asset", assetKind: a.kind, chainId: undefined, geckoId: undefined, discovered: undefined, country: null,
    worstChain: worst.name, chains: cs.map((c) => ({ id: c.id, share: a.shares?.[c.id] })) };
};
const usd = (n) => (Number.isFinite(n) ? Math.round(n) : null);
const stableByGecko = new Map(uni.stablecoins.filter((s) => s.geckoId).map((s) => [s.geckoId, s]));
const assets = [];
const covered = new Set();
for (const a of reg.assets) {
  const cs = a.chains.map((id) => { const c = byId.get(id); if (!c) throw new Error(`asset ${a.id} names unknown chain ${id}`); return c; });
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
  const held = Object.entries(s.chains).map(([n, v]) => [llamaToChain.get(n), v]).filter(([c]) => c);
  const total = s.circulating || 1, covg = held.reduce((a, [, v]) => a + v, 0) / total;
  const tracked = held.filter(([, v]) => v / total >= 0.05);
  if (covg < 0.5 || !tracked.length) continue;
  const shares = Object.fromEntries(tracked.map(([c, v]) => [c.id, round(v / total)]));
  assets.push(assetFrom({ id: `stable-${s.id}`, name: s.name, symbol: s.symbol, kind: "stablecoin", shares }, tracked.map(([c]) => c), {
    feed: `stable:${s.llamaId}`,
    market: { kind: "supply", value: usd(s.circulating), price: null, change24h: null, rank: null, coverage: round(covg) }, issuer: null, issuerSurface: "unassessed",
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
  c.market = a.market; c.feed = a.feed; c.symbol = a.symbol ?? c.symbol; c.token = { id: a.id, name: a.name, symbol: a.symbol };
  if (!c.geckoId && a.feed?.startsWith("gecko:")) c.geckoId = a.feed.slice(6);
  aliases[a.id] = c.id;
  assets.splice(i, 1);
}

// Perpetual futures DEXs (DefiLlama open interest, scripts/sync-perps.mjs). A venue takes the worst QEL among the tracked chains it runs on,
// like an asset. A venue on no tracked chain (off chain matching, own app chain) takes the default stage 0. Open interest is its value.
let perpsFile = null;
try { perpsFile = JSON.parse(fs.readFileSync(path.join(root, "data/quantum/perps.json"), "utf8")); } catch { /* not synced yet */ }
const chainByLlama = new Map([...llamaToChain].map(([k, c]) => [k.toLowerCase(), c]));
const perps = (perpsFile?.perps ?? []).map((v) => {
  const cs = [...new Set(v.chains.map((n) => chainByLlama.get(n.toLowerCase())).filter(Boolean))];
  const untracked = v.chains.filter((n) => !chainByLlama.has(n.toLowerCase()));
  const market = { kind: "oi", value: v.openInterestUsd, change7dPct: v.change7dPct, asOf: perpsFile.asOf };
  const common = { id: uniq(v.id), name: v.name, sector: "perp_dex", assetKind: "perp dex", symbol: null, country: null, market, logo: v.logo, website: v.url, perp: { defillama: v.defillama, products: v.products, chains: v.chains, untracked, twitter: v.twitter } };
  if (!cs.length) {
    const basis = `${v.name} runs on ${v.chains.join(", ")}, which PQAI does not track as a chain with its own evidence, so the venue takes the default stage 0. This is a default under the model, not a finding that no programme exists. Venue level key handling (API keys, session keys, withdrawal signers) is shown on the page and not scored.`;
    return { ...row(common, { stage: 0, status: "default", basis, sources: [], e0Key: "e0", scale: "chain" }), chains: [], worstChain: null,
      note: "No tracked chain, so the venue takes the default stage 0. Venue level keys are shown, not scored." };
  }
  const w = worstOf(cs);
  return { ...w, ...common, llama: undefined, chainId: undefined, geckoId: undefined, discovered: undefined, token: undefined, tvl: undefined, feed: undefined, aliases: undefined,
    worstChain: w.name, chains: cs.map((c) => ({ id: c.id })),
    note: `The grade is the chain with the highest QEL among those the venue runs on${untracked.length ? ` (${untracked.join(", ")} not tracked)` : ""}. Venue level keys are shown, not scored.` };
});
// Thumbnails: DefiLlama chain icons, CoinGecko coin images, DefiLlama stablecoin icons. Institutions get a monogram in the page.
const stableGecko = new Map(uni.stablecoins.map((s) => [`stable:${s.llamaId}`, s.geckoId]));
let noLlamaIcon = new Set();
try { noLlamaIcon = new Set(JSON.parse(fs.readFileSync(path.join(root, "data/quantum/chain-logo-missing.json"), "utf8")).ids); } catch { /* none */ }
for (const e of [...chains, ...assets]) {
  const gid = e.geckoId ?? (e.feed?.startsWith("gecko:") ? e.feed.slice(6) : stableGecko.get(e.feed));
  e.logo = e.sector === "chain" && e.llama && !noLlamaIcon.has(e.id) ? `https://icons.llamao.fi/icons/chains/rsz_${encodeURIComponent(e.llama.toLowerCase())}.jpg`
    : coins[gid]?.image ?? (gid && e.feed?.startsWith("stable:") ? `https://icons.llamao.fi/icons/pegged/${encodeURIComponent(gid)}.jpg` : null);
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
  if (h?.domain) { e.website = `https://${h.domain}`; if (h.icon) e.logo = fav(h.icon); continue; }
  const l = instLogos[e.id];
  if (l?.domain) { e.logo = fav(l.domain); e.website = `https://${l.domain}`; e.wikidata = l.qid; }
}
// Hand merged institution duplicates keep their old id as an alias.
Object.assign(aliases, reg.institutionAliases ?? {});
// Evidence reviews for institutions at the default stage: what was searched and what turned up. Context, never a grade input.
for (const e of insts) { const r = reviews[e.id]; if (r && e.stageStatus === "default") e.review = r; }
// Listed institutions: market cap from companiesmarketcap.com (scripts/sync-inst-values.mjs, tickers in listings.json).
let instValues = null;
try { instValues = JSON.parse(fs.readFileSync(path.join(root, "data/quantum/values.json"), "utf8")); } catch { /* not synced yet */ }
for (const e of insts) { const v = instValues?.institutions?.[e.id]; if (v?.marketCapUsd) e.market = { kind: "equity", value: v.marketCapUsd, ticker: v.ticker, asOf: instValues.asOf }; }
const SECTORS = [
  ["chain", "Blockchains"], ["asset", "Assets"], ["perp_dex", "Perp DEXs"], ["bank", "Banks"], ["payments", "Payments"], ["market_infra", "Market infrastructure"],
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
  for (const e of entities) if (e.sector !== "asset") { const k = norm(e.name); if (!byName.has(k)) byName.set(k, []); byName.get(k).push(e); }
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
  const firmBy = new Map(entities.filter((e) => e.sector === "crypto_firm").map((e) => [norm(e.name), e]));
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

// Change log: compare with the previous build and carry earlier entries forward.
const prevFile = process.env.PREV_FILE ?? path.join(root, "data/latest/quantum.json");
let prev = null;
try { prev = JSON.parse(fs.readFileSync(prevFile, "utf8")); } catch { /* first build */ }
const today = new Date().toISOString().slice(0, 10);
const changes = [...(prev?.changes ?? [])];
if (prev) {
  const pm = new Map(prev.entities.map((e) => [e.id, { ...e, ...(e.p ? prev.profiles[e.p] : {}) }]));
  const cur = new Map(entities.map((e) => [e.id, { ...e, ...(e.p ? profiles[e.p] : {}) }]));
  const added = entities.filter((e) => !pm.has(e.id)), fresh = [];
  for (const e of cur.values()) {
    const o = pm.get(e.id); if (!o) continue;
    if (o.stage !== e.stage) fresh.push({ date: today, kind: "stage", id: e.id, name: e.name, text: `${e.name} moved from stage ${o.stage ?? "none"} to stage ${e.stage ?? "none"}.` });
    else if (o.stageStatus !== e.stageStatus) fresh.push({ date: today, kind: "evidence", id: e.id, name: e.name, text: `${e.name} evidence changed from ${o.stageStatus} to ${e.stageStatus}.` });
    const og = o.grade?.replace(/^Q-/, "") ?? null; // grades lost their Q- prefix in December 2026, which is not a change
    if (og !== (e.grade ?? null)) fresh.push({ date: today, kind: "grade", id: e.id, name: e.name, text: `${e.name} grade changed from ${og ?? "not rated"} to ${e.grade ?? "not rated"}.` });
  }
  if (added.length > 8) {
    const by = {}; added.forEach((e) => { by[e.sector] = (by[e.sector] || 0) + 1; });
    fresh.push({ date: today, kind: "added", id: null, name: null, text: `${added.length} entities added: ${SECTORS.filter(([id]) => by[id]).map(([id, l]) => `${by[id]} ${l.toLowerCase()}`).join(", ")}.` });
  } else added.forEach((e) => fresh.push({ date: today, kind: "added", id: e.id, name: e.name, text: `${e.name} added to ${SECTORS.find(([id]) => id === e.sector)[1].toLowerCase()}.` }));
  const removed = [...pm.keys()].filter((id) => !cur.has(id) && !aliases?.[id]).map((id) => pm.get(id).name ?? id);
  if (removed.length) fresh.push({ date: today, kind: "removed", id: null, name: null, text: `${removed.length === 1 ? "1 entity left" : `${removed.length} entities left`} the universe: ${removed.slice(0, 6).join(", ")}${removed.length > 6 ? " and more" : ""}.` });
  changes.unshift(...fresh);
}
const out = {
  changes: changes.slice(0, 80),
  feeds: { syncedAt: uni.syncedAt ?? null, sources: Object.values(uni.feeds ?? {}) },
  version: ev.version, status: ev.status, referenceDate, evidenceDate: ev.evidenceDate, generatedAt: new Date().toISOString(), note: ev.note,
  scenarios, profiles, parameters: P, stageScale: ev.stageScale, institutionStageScale: ev.institutionStageScale, statusKey: ev.statusKey,
  gradeBands: eng.QEL_GRADES.map((g) => ({ grade: g.grade, below: g.below === Infinity ? null : g.below })),
  sectors, entities, aliases, institutionLadder, defillama: dl, alchemy, tracker, pqi, ethpq, hacks,
};
fs.mkdirSync(path.join(root, "data/latest"), { recursive: true });
fs.writeFileSync(path.join(root, "data/latest/quantum.json"), JSON.stringify(out) + "\n");
console.log(`quantum.json (${Object.keys(profiles).length} profiles): ${entities.length} entities`, sectors.map((s) => `${s.id} ${s.rated}/${s.count}`).join(" | "));
