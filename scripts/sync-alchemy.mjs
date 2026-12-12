// Copies the structured data behind Alchemy's post-quantum tracker (alchemy.com/quantum-readiness) into data/quantum/alchemy.json.
// The page ships its data in the Next.js payload, so this reads it from there and can break when they rebuild.
// We keep facts and short status lines, link to the page, and never use it to set a grade. Stages here are review leads.
// Usage: node scripts/sync-alchemy.mjs            fetch the live page
//        node scripts/sync-alchemy.mjs file.html  read a saved copy
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const URL_ = "https://www.alchemy.com/quantum-readiness";
const html = process.argv[2] ? fs.readFileSync(process.argv[2], "utf8") : await (await fetch(URL_, { headers: { "user-agent": "Mozilla/5.0 (compatible; PQAI data sync)" } })).text();
let rsc = "";
for (const m of html.matchAll(/self\.__next_f\.push\(\[1,("(?:[^"\\]|\\.)*")\]\)/g)) { try { rsc += JSON.parse(m[1]); } catch { /* skip */ } }
const at = rsc.indexOf('"chains":[{"id"');
if (at < 0) throw new Error("tracker data not found in the page");
const start = at + 9, depth = { n: 0 };
let i = start, inStr = false;
for (; i < rsc.length; i++) { const c = rsc[i]; if (inStr) { if (c === "\\") i++; else if (c === '"') inStr = false; } else if (c === '"') inStr = true; else if (c === "[" || c === "{") depth.n++; else if (c === "]" || c === "}") { depth.n--; if (depth.n === 0) { i++; break; } } }
const chains = JSON.parse(rsc.slice(start, i));
const asOf = (html.match(/Data as of ([A-Z][a-z]{2}) (\d{1,2}), (\d{4})/) ?? []).slice(1);
const MON = { Jan: "01", Feb: "02", Mar: "03", Apr: "04", May: "05", Jun: "06", Jul: "07", Aug: "08", Sep: "09", Oct: "10", Nov: "11", Dec: "12" };
const asOfIso = asOf.length ? `${asOf[2]}-${MON[asOf[0]]}-${asOf[1].padStart(2, "0")}` : null;

const Q = JSON.parse(fs.readFileSync(path.join(root, "data/latest/quantum.json"), "utf8"));
const norm = (s) => String(s ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
const idx = new Map();
for (const e of Q.entities) if (e.sector === "chain") { idx.set(norm(e.id), e.id); idx.set(norm(e.name), e.id); for (const a of e.aliases ?? []) idx.set(norm(a), e.id); }
const OVERRIDE = { bnb: "bnb-chain", opMainnet: "optimism", zksync: "zksync-era", bitcoinCash: "bitcoin-cash", cosmosHub: "cosmos", ethereumClass: "ethereum-classic" };
const STAGE = { none: "No public plan found", research: "Research", proposal: "Proposal", testnet: "Testnet", optIn: "Mainnet opt-in", default: "Mainnet default" };
const EXPOSE = { always: "Always exposed", afterSpend: "After first spend", depends: "Depends on address type", never: "Not exposed" };
const ROTATE = { yes: "Yes", no: "No, funds must move", partial: "Partly" };
const out = [], untracked = [];
let none = 0;
for (const c of chains) {
  const entity = OVERRIDE[c.id] && idx.has(norm(OVERRIDE[c.id])) ? idx.get(norm(OVERRIDE[c.id])) : idx.get(norm(c.id)) ?? idx.get(norm(c.name));
  if (c.stage === "none") { none++; continue; }
  if (!entity) { untracked.push({ name: c.name, stage: STAGE[c.stage] }); continue; }
  const t = c.text ?? {};
  out.push({
    entity, name: c.name, stage: STAGE[c.stage] ?? c.stage, signing: c.plan?.signing ?? null, capability: t.capability ?? null,
    curves: c.curves ?? [], signsWith: c.signatures ?? [], schemes: c.schemes ?? [],
    keyExposure: EXPOSE[c.keyExposure] ?? c.keyExposure ?? null, rotation: ROTATE[c.keyRotation] ?? c.keyRotation ?? null,
    nextMilestone: t.nextMilestone ? { name: t.nextMilestone.name, timing: t.nextMilestone.timing } : null,
    target: t.migrationTarget ? { timing: t.migrationTarget.timing, scope: t.migrationTarget.scope ?? null } : null,
    changed: t.changed ?? null, progress: t.progress ?? null,
    source: c.plan?.sourceHref ? { title: t.source ?? null, url: c.plan.sourceHref } : null,
  });
}
const doc = {
  source: "Alchemy post-quantum tracker", url: URL_, asOf: asOfIso, syncedAt: new Date().toISOString(),
  note: "A third party tracker of 100 networks. We keep its stage, signature facts, dated milestones and short status lines, and link to its source documents. It never sets a grade here. A stage changes only when we read the primary document.",
  tracked: chains.length, noPlan: none, documented: out.length + untracked.length,
  stageScale: ["No public plan found", "Research", "Proposal", "Testnet", "Mainnet opt-in", "Mainnet default"],
  chains: out, untracked,
};
fs.writeFileSync(path.join(root, "data/quantum/alchemy.json"), JSON.stringify(doc, null, 1) + "\n");
console.log(`alchemy: ${chains.length} networks, ${out.length} matched to entities, ${untracked.length} not tracked here, ${none} with no plan, as of ${asOfIso}`);
