// Copies the Post-Quantum Index (pqi.fyi) summary into data/quantum/pqi.json.
// The site ships its dataset inside its JS bundle as JSON.parse('...') strings, so we read the bundle.
// We keep only scores, stage, one status line and source links, and link back to the page. Context only, never a grade input.
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const ORIGIN = "https://pqi.fyi/";
const html = await (await fetch(ORIGIN)).text();
const bundle = html.match(/src="\.\/(assets\/index-[^"]+\.js)"/)?.[1];
if (!bundle) throw new Error("bundle not found");
const js = await (await fetch(ORIGIN + bundle)).text();
const grab = (name) => {
  const m = js.match(new RegExp(`[,\\s;]${name}=JSON\\.parse\\('`));
  if (!m) throw new Error("no " + name);
  let a = m.index + m[0].length, k = a;
  while (js[k] !== "'") k += js[k] === "\\" ? 2 : 1;
  return vm.runInNewContext("JSON.parse('" + js.slice(a, k) + "')");
};
const G = grab("G");
const Z = grab("Z");
const cut = (t, n) => (t && t.length > n ? t.slice(0, t.lastIndexOf(" ", n)) + "..." : t ?? null);
const meta = js.match(/generated_at:"([^"]+)",version:"([^"]+)"/);
const protocols = G.map((p) => ({
  id: p.protocol_id, name: p.name, ticker: p.ticker, layer: p.layer,
  stage: p.readiness_stage, stageLabel: p.stage_label, composite: p.scores.composite, scores: p.scores,
  mainnetLive: !!p.mainnet_pq_live, badge: p.headline_status_badge, target: p.short_user_pq_target ?? null,
  verifiedAsOf: p.verified_as_of,
  stance: p.pq_roadmap?.cryptographic_stance ?? null, roadmapStatus: p.pq_roadmap?.roadmap_status ?? null,
  shorRisk: p.quantum_threat_surface?.shor_risk_level ?? null, hndlRisk: p.quantum_threat_surface?.hndl_risk_level ?? null,
  exposedSupply: cut(p.current_cryptography?.exposed_supply_estimate, 280),
  strengths: (p.key_strengths ?? []).map((x) => cut(x, 260)), gaps: (p.critical_gaps ?? []).map((x) => cut(x, 260)),
  milestones: (p.pq_roadmap?.milestones ?? []).sort((a, b) => (a.sort_year ?? 0) - (b.sort_year ?? 0)).map((m) => ({ title: m.title, when: m.phase_or_date, status: m.status, url: m.source_url ?? null })),
  proposals: (p.proposals ?? []).map((x) => ({ id: x.id, title: x.title, type: x.type, status: cut(x.status, 120), date: x.date, url: x.url ?? null })),
  repos: (p.repositories ?? []).map((x) => ({ name: x.full_name, url: x.url, affiliation: x.affiliation, category: x.category, status: x.status, signal: x.pq_signal_type, language: x.primary_language ?? null })),
  initiatives: (p.key_initiatives_and_teams ?? []).map((x) => ({ name: x.name, org: x.organization, status: x.status, type: x.type, url: x.url ?? null, summary: cut(x.summary, 240) })),
  sources: (p.key_sources ?? []).filter((s) => s.url).sort((a, b) => String(b.date).localeCompare(String(a.date)))
    .map((s) => ({ title: s.title, url: s.url, type: s.source_type, date: s.date })),
  url: `${ORIGIN}#protocol-${p.protocol_id}`,
}));
const timeline = (Z.timeline_events ?? []).map((x) => ({ date: x.date, category: x.category, title: x.title ?? x.event_title ?? null, impact: cut(x.impact_summary, 260), url: x.canonical_url ?? null })).sort((a, b) => String(a.date).localeCompare(String(b.date)));
const trackers = (Z.external_trackers_and_reports ?? []).map((x) => ({ date: x.date, title: x.title ?? x.name ?? null, org: x.organization ?? x.publisher ?? null, type: x.type ?? x.category ?? null, findings: cut(x.key_findings, 260), url: x.canonical_url ?? null })).sort((a, b) => String(a.date).localeCompare(String(b.date)));
const out = { source: "Post-Quantum Index (pqi.fyi)", url: ORIGIN, generatedAt: meta?.[1] ?? null, version: meta?.[2] ?? null, checked: new Date().toISOString().slice(0, 10),
  scale: "Stage 0 to 5 and a 0 to 100 composite of five equal dimensions, set by that index and not comparable with PQAI stages.", protocols, timeline, trackers };
fs.writeFileSync(path.join(root, "data/quantum/pqi.json"), JSON.stringify(out, null, 1) + "\n");
console.log(`pqi: ${protocols.length} protocols, generated ${out.generatedAt}`);
