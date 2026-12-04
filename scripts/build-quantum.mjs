// Builds data/latest/quantum.json from data/quantum/evidence.json and the latest chain totals.
// Parameters without evidence use the stated defaults and are flagged. Nothing is filled in silently.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const eng = await import(path.join(root, "packages/ratings/dist/index.js"));
const ev = JSON.parse(fs.readFileSync(path.join(root, "data/quantum/evidence.json"), "utf8"));
const chains = JSON.parse(fs.readFileSync(path.join(root, "data/latest/chains.json"), "utf8"));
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
const round = (n) => Math.round(n * 1e4) / 1e4;
const rows = chains.chains.map((c) => {
  const e = ev.chains[String(c.chainId)];
  const stage = e ? e.stage : ev.defaults.stage.value;
  // A chain level measured value in the evidence file overrides the registry value and must carry source, method and date.
  const val = (k) => {
    const m = e?.measured?.[k];
    if (m == null) return { v: P[k].value, kind: P[k].kind, sources: P[k].sources, chainLevel: false };
    if (typeof m.value !== "number" || !m.source || !m.method || !m.measuredAt) throw new Error(`measured ${k} for chain ${c.chainId} needs value, source, method, measuredAt`);
    return { v: m.value, kind: "measured", sources: [{ title: m.method, url: m.source }], chainLevel: true };
  };
  const E0 = val("e0"), DM = val("dormant"), HL = val("halfLifeYears"), YS = val("yearsPerStage");
  const mk = (e0, dm, hl, ys) => ({ e0, dormant: dm, halfLifeYears: hl, availYears: eng.availYearsForStage(stage, ys) });
  const p = mk(E0.v, DM.v, HL.v, YS.v);
  const qAll = (pp) => Object.fromEntries(Object.keys(scenarios).map((k) => [k, round(eng.qel(pp, scenarios[k]))]));
  const q = qAll(p);
  const rg = (k) => P[k].range ?? [P[k].value, P[k].value];
  const sens = {
    note: "Baseline arrival QEL with one parameter moved to the end of its published range, others held.",
    yearsPerStage: [round(eng.qel(mk(E0.v, DM.v, HL.v, rg("yearsPerStage")[0]), scenarios.baseline)), round(eng.qel(mk(E0.v, DM.v, HL.v, rg("yearsPerStage")[1]), scenarios.baseline))],
    halfLifeYears: [round(eng.qel(mk(E0.v, DM.v, rg("halfLifeYears")[0], YS.v), scenarios.baseline)), round(eng.qel(mk(E0.v, DM.v, rg("halfLifeYears")[1], YS.v), scenarios.baseline))],
    dormant: [round(eng.qel(mk(E0.v, rg("dormant")[0], HL.v, YS.v), scenarios.baseline)), round(eng.qel(mk(E0.v, rg("dormant")[1], HL.v, YS.v), scenarios.baseline))],
  };
  const stageSourced = e && (e.status === "primary" || e.status === "inherited");
  const parts = [stageSourced ? 1 : 0, ...[E0, DM, HL, YS].map((x) => KIND_WEIGHT[x.kind])];
  const breakdown = [
    { param: "stage", label: "Migration stage", value: stage, kind: stageSourced ? "sourced" : "default", basis: e ? e.basis : ev.defaults.stage.basis, sources: [e?.source, e?.source2].filter(Boolean).map((u) => ({ title: u, url: u })) },
    ...[["e0", E0], ["yearsPerStage", YS], ["halfLifeYears", HL], ["dormant", DM]].map(([k, x]) => ({ param: k, label: P[k].label, value: x.v, kind: x.kind, basis: P[k].basis, sources: x.sources })),
  ];
  return {
    chainId: c.chainId, chain: c.chain, supplyUsd: c.supplyUsd, borrowUsd: c.borrowUsd,
    stage, stageStatus: e ? e.status : "default", stageBasis: e ? e.basis : ev.defaults.stage.basis, stageSource: e?.source ?? null, stageSource2: e?.source2 ?? null,
    params: p, assumptions: [["e0", E0], ["dormant", DM], ["halfLifeYears", HL], ["yearsPerStage", YS]].filter(([, x]) => x.kind === "assumption").map(([k]) => k),
    proxies: [["e0", E0], ["dormant", DM], ["halfLifeYears", HL], ["yearsPerStage", YS]].filter(([, x]) => x.kind === "proxy").map(([k]) => k),
    qel: q, grade: eng.qelGrade(q.baseline), gradeEarly: eng.qelGrade(q.early), gradeLate: eng.qelGrade(q.late),
    pathLiveYear: Math.round((refYear + p.availYears) * 10) / 10,
    sensitivity: sens, breakdown, evidenceCoverage: round(parts.reduce((a, b) => a + b, 0) / 5),
  };
});
// Layers above the chain. A market fails on the same day as its chain, so it takes the chain's QEL. The oracle signer set,
// the collateral and loan issuers and any admin or curator key are surfaces that can only add delay, and none is assessed yet.
const read = (f) => JSON.parse(fs.readFileSync(path.join(root, "data/latest", f), "utf8"));
const byChain = new Map(rows.map((r) => [r.chainId, r]));
const SURFACES = { chain: "assessed", oracle: "unassessed", collateralIssuer: "unassessed", loanIssuer: "unassessed", admin: "unassessed" };
const wavg = (items, key, w) => { const t = items.reduce((a, x) => a + w(x), 0); return t ? round(items.reduce((a, x) => a + key(x) * w(x), 0) / t) : null; };
const gradeOf = (v) => (v == null ? null : eng.qelGrade(v));
const markets = read("markets.json").markets.filter((m) => !m.degenerate && (m.supplyUsd ?? 0) > 0);
const protoMap = new Map();
for (const m of markets) { const c = byChain.get(m.chainId); if (!c) continue; const x = protoMap.get(m.protocol) ?? { protocol: m.protocol, protocolName: m.protocolName, items: [] }; x.items.push({ supplyUsd: m.supplyUsd, c }); protoMap.set(m.protocol, x); }
const protocols = [...protoMap.values()].map((x) => { const q = Object.fromEntries(Object.keys(scenarios).map((k) => [k, wavg(x.items, (i) => i.c.qel[k], (i) => i.supplyUsd)])); return { protocol: x.protocol, protocolName: x.protocolName, supplyUsd: x.items.reduce((a, i) => a + i.supplyUsd, 0), markets: x.items.length, chains: [...new Set(x.items.map((i) => i.c.chain))], qel: q, grade: gradeOf(q.baseline), surfaces: SURFACES }; }).sort((a, b) => b.supplyUsd - a.supplyUsd);
const vaults = read("vaults.json").vaults.map((v) => { const c = byChain.get(v.chainId); if (!c) return null; return { id: v.id, name: v.name, chainId: v.chainId, chain: c.chain, totalAssetsUsd: v.totalAssetsUsd, curator: v.curator, qel: c.qel, grade: c.grade, surfaces: { ...SURFACES, curatorKey: "unassessed" } }; }).filter(Boolean);
const gradeSupply = {};
for (const m of markets) { const c = byChain.get(m.chainId); if (!c) continue; gradeSupply[c.grade] = (gradeSupply[c.grade] ?? 0) + m.supplyUsd; }
const totalSupply = Object.values(gradeSupply).reduce((a, b) => a + b, 0);
const layers = { markets: { count: markets.length, supplyUsd: totalSupply, qelBaseline: wavg(markets.filter((m) => byChain.has(m.chainId)), (m) => byChain.get(m.chainId).qel.baseline, (m) => m.supplyUsd), supplyByGrade: gradeSupply, rule: "A market takes its chain's QEL. Other surfaces are unassessed." }, protocols, vaults };
const out = {
  version: ev.version, status: ev.status, referenceDate: ev.referenceDate, generatedAt: new Date().toISOString(), note: ev.note,
  scenarios, parameters: P, stageScale: ev.stageScale, gradeBands: eng.QEL_GRADES.map((g) => ({ grade: g.grade, below: g.below === Infinity ? null : g.below })),
  layers,
  chains: rows.sort((a, b) => (b.supplyUsd ?? 0) - (a.supplyUsd ?? 0)),
};
fs.writeFileSync(path.join(root, "data/latest/quantum.json"), JSON.stringify(out, null, 1) + "\n");
console.log(`quantum.json: ${rows.length} chains`, rows.slice(0, 3).map((r) => `${r.chain} ${r.grade} ${r.qel.baseline}`).join(" | "));
