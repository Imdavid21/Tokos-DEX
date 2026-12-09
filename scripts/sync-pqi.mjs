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
const meta = js.match(/generated_at:"([^"]+)",version:"([^"]+)"/);
const protocols = G.map((p) => ({
  id: p.protocol_id, name: p.name, ticker: p.ticker, layer: p.layer,
  stage: p.readiness_stage, stageLabel: p.stage_label, composite: p.scores.composite, scores: p.scores,
  mainnetLive: !!p.mainnet_pq_live, badge: p.headline_status_badge, target: p.short_user_pq_target ?? null,
  verifiedAsOf: p.verified_as_of,
  sources: (p.key_sources ?? []).filter((s) => s.url).sort((a, b) => String(b.date).localeCompare(String(a.date))).slice(0, 6)
    .map((s) => ({ title: s.title, url: s.url, type: s.source_type, date: s.date })),
  url: `${ORIGIN}#protocol-${p.protocol_id}`,
}));
const out = { source: "Post-Quantum Index (pqi.fyi)", url: ORIGIN, generatedAt: meta?.[1] ?? null, version: meta?.[2] ?? null, checked: new Date().toISOString().slice(0, 10),
  scale: "Stage 0 to 5 and a 0 to 100 composite of five equal dimensions, set by that index and not comparable with PQAI stages.", protocols };
fs.writeFileSync(path.join(root, "data/quantum/pqi.json"), JSON.stringify(out, null, 1) + "\n");
console.log(`pqi: ${protocols.length} protocols, generated ${out.generatedAt}`);
