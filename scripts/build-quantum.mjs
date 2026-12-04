// Builds data/latest/quantum.json and entities.csv from data/quantum/registry.json and data/quantum/evidence.json.
// A parameter without evidence keeps its stated kind and is flagged. An entity with no reviewed stage gets no grade.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const eng = await import(path.join(root, "packages/qel/dist/index.js"));
const ev = JSON.parse(fs.readFileSync(path.join(root, "data/quantum/evidence.json"), "utf8"));
const reg = JSON.parse(fs.readFileSync(path.join(root, "data/quantum/registry.json"), "utf8"));
const ref = new Date(ev.referenceDate + "T00:00:00Z");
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
function score({ stage, e0Key, measured }) {
  const val = (k) => {
    const m = measured?.[k];
    if (m == null) return { v: P[k].value, kind: P[k].kind, sources: P[k].sources, chainLevel: false };
    if (typeof m.value !== "number" || !m.source || !m.method || !m.measuredAt) throw new Error(`measured ${k} needs value, source, method, measuredAt`);
    return { v: m.value, kind: "measured", sources: [{ title: m.method, url: m.source }], chainLevel: true };
  };
  const E0 = val(e0Key), DM = val("dormant"), HL = val("halfLifeYears"), YS = val("yearsPerStage");
  const mk = (e0, dm, hl, ys) => ({ e0, dormant: dm, halfLifeYears: hl, availYears: eng.availYearsForStage(stage, ys) });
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

function row(base, { stage, status, basis, sources, e0Key, measured, scale }) {
  const s = score({ stage, e0Key, measured });
  const stageParts = STAGE_WEIGHT[status] ?? 0;
  const breakdown = [
    { param: "stage", label: "Migration stage", value: stage, kind: status === "primary" || status === "inherited" ? "sourced" : status === "secondary" ? "secondary" : "default", basis, sources },
    ...s.inputs.map(([k, x]) => ({ param: k, label: P[k].label, value: x.v, kind: x.kind, basis: P[k].basis, sources: x.sources })),
  ];
  return {
    ...base, rated: true, stage, stageScale: scale, stageStatus: status, stageBasis: basis, sources,
    params: s.p, assumptions: s.assumptions, proxies: s.proxies,
    qel: s.q, grade: eng.qelGrade(s.q.baseline), gradeEarly: eng.qelGrade(s.q.early), gradeLate: eng.qelGrade(s.q.late),
    pathLiveYear: Math.round((refYear + s.p.availYears) * 10) / 10,
    sensitivity: s.sensitivity, breakdown, evidenceCoverage: round((stageParts + s.kindParts.reduce((a, b) => a + b, 0)) / 5),
  };
}

const chains = reg.chains.map((c) => {
  const has = c.stage != null;
  const sources = [c.source, c.source2].filter(Boolean).map(src);
  return row({ id: c.id, name: c.name, sector: "chain", chainId: c.chainId ?? null },
    { stage: has ? c.stage : ev.defaults.stage.value, status: has ? c.status : "default", basis: has ? c.basis : ev.defaults.stage.basis, sources, e0Key: "e0", measured: c.measured, scale: "chain" });
});
const byId = new Map(chains.map((c) => [c.id, c]));

const insts = reg.institutions.map((i) => {
  const base = { id: i.id, name: i.name, sector: i.sector, country: i.country ?? null };
  if (i.stage == null) return { ...base, rated: false, stage: null, stageScale: "institution", stageStatus: "unrated", stageBasis: "No evidence reviewed yet. This is not a finding that no programme exists.", sources: [], qel: null, grade: null, indicative: false };
  return { ...row(base, { stage: i.stage, status: i.status, basis: i.basis, sources: i.sources.map(src), e0Key: "e0Institution", scale: "institution" }), indicative: true };
});

const slim = (c) => ({ id: c.id, name: c.name, stage: c.stage, stageStatus: c.stageStatus, qel: c.qel.baseline, grade: c.grade });
const instById = new Map(insts.map((i) => [i.id, i]));
const assets = reg.assets.map((a) => {
  const cs = a.chains.map((id) => { const c = byId.get(id); if (!c) throw new Error(`asset ${a.id} names unknown chain ${id}`); return c; });
  const worst = cs.reduce((m, c) => (c.qel.baseline > m.qel.baseline ? c : m));
  const iss = a.issuer ? instById.get(a.issuer) : null;
  if (a.issuer && !iss) throw new Error(`asset ${a.id} names unknown issuer ${a.issuer}`);
  return {
    ...worst, id: a.id, name: a.name, symbol: a.symbol, sector: "asset", assetKind: a.kind, chainId: undefined, country: null,
    worstChain: worst.name, chains: cs.map(slim),
    issuer: iss ? { id: iss.id, name: iss.name, rated: iss.rated, stage: iss.stage, stageStatus: iss.stageStatus, grade: iss.grade } : a.issuer === null ? null : null,
    issuerSurface: a.kind === "native" ? "none" : iss && iss.rated ? "plan published, not scored" : "unassessed",
    note: "The grade is the chain with the highest QEL among those tracked. The issuer key surface is shown, not scored.",
  };
});

const SECTORS = [
  ["chain", "Blockchains"], ["asset", "Assets"], ["bank", "Banks"], ["payments", "Payments"], ["market_infra", "Market infrastructure"],
  ["central_bank", "Central banks"], ["crypto_firm", "Crypto firms"],
];
const entities = [...chains, ...assets, ...insts];
const sectors = SECTORS.map(([id, label]) => { const xs = entities.filter((e) => e.sector === id); return { id, label, count: xs.length, rated: xs.filter((e) => e.rated).length }; });

const out = {
  version: ev.version, status: ev.status, referenceDate: ev.referenceDate, generatedAt: new Date().toISOString(), note: ev.note,
  scenarios, parameters: P, stageScale: ev.stageScale, institutionStageScale: ev.institutionStageScale, statusKey: ev.statusKey,
  gradeBands: eng.QEL_GRADES.map((g) => ({ grade: g.grade, below: g.below === Infinity ? null : g.below })),
  sectors, entities,
};
fs.mkdirSync(path.join(root, "data/latest"), { recursive: true });
fs.writeFileSync(path.join(root, "data/latest/quantum.json"), JSON.stringify(out, null, 1) + "\n");
const csv = ["id,name,sector,country,rated,grade,qel_baseline,qel_early,qel_late,stage,stage_status,evidence_coverage"].concat(entities.map((e) => [e.id, e.name, e.sector, e.country ?? "", e.rated, e.grade ?? "", e.qel?.baseline ?? "", e.qel?.early ?? "", e.qel?.late ?? "", e.stage ?? "", e.stageStatus, e.evidenceCoverage ?? ""].map((v) => (/[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : v)).join(","))).join("\n");
fs.writeFileSync(path.join(root, "data/latest/entities.csv"), csv + "\n");
console.log(`quantum.json: ${entities.length} entities`, sectors.map((s) => `${s.id} ${s.rated}/${s.count}`).join(" | "));
