// Prints the next batch of institutions at the default stage with no review to review, largest market value first.
// Usage: node scripts/review-queue.mjs [count] [sector]
// An institution is in the queue while it sits at the default stage with no dated review note.
// Tracker leads (data/quantum/tracker.json) are printed with each row because they are the cheapest place to start.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => JSON.parse(fs.readFileSync(path.join(root, f), "utf8"));
const q = read("data/latest/quantum.json");
const count = Number(process.argv[2]) || 12;
const sector = process.argv[3] || null;

const leads = new Map();
for (const r of q.tracker?.rows ?? []) if (r.entity && r.kind !== "chain") leads.set(r.entity, r);

const queue = q.entities
  .filter((e) => e.stageStatus === "default" && !e.review && e.sector !== "asset" && e.sector !== "chain" && (!sector || e.sector === sector))
  .sort((a, b) => (b.market?.value ?? 0) - (a.market?.value ?? 0));

const total = q.entities.filter((e) => e.sector !== "asset" && e.sector !== "chain").length;
const graded = q.entities.filter((e) => e.stageStatus !== "default" && e.sector !== "asset" && e.sector !== "chain").length;
const reviewed = q.entities.filter((e) => e.stageStatus === "default" && e.review).length;
console.log(`Institutions ${total}: graded on evidence ${graded}, reviewed and held at default ${reviewed}, still in the queue ${queue.length}${sector ? ` (sector ${sector})` : ""}\n`);
for (const e of queue.slice(0, count)) {
  const t = leads.get(e.id);
  const cap = e.market?.value ? `$${(e.market.value / 1e9).toFixed(0)}B` : "no value";
  console.log(`${e.id} | ${e.name} | ${e.sector} | ${e.country ?? "?"} | ${cap}${t ? ` | tracker: ${t.status}, ${(t.links ?? []).map((l) => l.url).join(" ")}` : ""}`);
}
