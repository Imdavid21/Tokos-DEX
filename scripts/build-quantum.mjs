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
const yearsTo = (y) => y - (ref.getUTCFullYear() + (ref - Date.UTC(ref.getUTCFullYear(), 0, 1)) / (365.25 * 864e5));
const sigma = eng.fitLognormal(ev.arrival.baseline.fit.t1, ev.arrival.baseline.fit.p1, ev.arrival.baseline.fit.t2, ev.arrival.baseline.fit.p2);
const scenarios = {
  baseline: { id: "baseline", label: ev.arrival.baseline.label, ...sigma },
  early: { id: "early", label: ev.arrival.early.label, medianYears: yearsTo(ev.arrival.early.medianYear + 0.5), sigma: sigma.sigma },
  late: { id: "late", label: ev.arrival.late.label, medianYears: yearsTo(ev.arrival.late.medianYear + 0.5), sigma: sigma.sigma },
};
const d = ev.defaults;
const round = (n) => Math.round(n * 1e4) / 1e4;
const rows = chains.chains.map((c) => {
  const e = ev.chains[String(c.chainId)];
  const stage = e ? e.stage : d.stage.value;
  const p = { e0: d.e0.value, dormant: d.dormant.value, halfLifeYears: d.halfLifeYears.value, availYears: eng.availYearsForStage(stage, d.yearsPerStage.value) };
  const q = Object.fromEntries(Object.keys(scenarios).map((k) => [k, round(eng.qel(p, scenarios[k]))]));
  const sourced = e && e.status !== "default" ? 1 : 0;
  return {
    chainId: c.chainId, chain: c.chain, supplyUsd: c.supplyUsd, borrowUsd: c.borrowUsd,
    stage, stageStatus: e ? e.status : "default", stageBasis: e ? e.basis : d.stage.basis, stageSource: e?.source ?? null,
    params: p, assumptions: ["e0", "dormant", "halfLifeYears", "yearsPerStage"],
    qel: q, grade: eng.qelGrade(q.baseline), gradeEarly: eng.qelGrade(q.early), gradeLate: eng.qelGrade(q.late),
    evidenceCoverage: round((sourced) / 5),
  };
});
const out = {
  version: ev.version, status: ev.status, referenceDate: ev.referenceDate, generatedAt: new Date().toISOString(), note: ev.note,
  scenarios, defaults: d, stageScale: ev.stageScale, gradeBands: eng.QEL_GRADES.map((g) => ({ grade: g.grade, below: g.below === Infinity ? null : g.below })),
  chains: rows.sort((a, b) => (b.supplyUsd ?? 0) - (a.supplyUsd ?? 0)),
};
fs.writeFileSync(path.join(root, "data/latest/quantum.json"), JSON.stringify(out, null, 1) + "\n");
console.log(`quantum.json: ${rows.length} chains`, rows.slice(0, 3).map((r) => `${r.chain} ${r.grade} ${r.qel.baseline}`).join(" | "));
