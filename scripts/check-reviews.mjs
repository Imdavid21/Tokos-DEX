// Checks the evidence files before a push. Exits 1 on any error.
// Rules: every graded institution has a primary or secondary status, a basis and at least one https source;
// every review has a date, a note and https leads; no entity is both graded and reviewed; ids exist;
// no dashes in notes and bases, as the copy guide asks.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => JSON.parse(fs.readFileSync(path.join(root, f), "utf8"));
const reg = read("data/quantum/registry.json");
const rv = read("data/quantum/reviews.json");
const reviews = rv.reviews ?? rv;
const inst = Array.isArray(reg.institutions) ? reg.institutions : Object.values(reg.institutions);
const ids = new Set(inst.map((i) => i.id));
const errors = [], warns = [];
const err = (m) => errors.push(m);
const dash = /[–—]| - /;
const https = (u) => typeof u === "string" && u.startsWith("https://");

for (const i of inst) {
  if (i.stage == null) continue;
  if (!["primary", "secondary", "inherited"].includes(i.status)) err(`${i.id}: graded without a status`);
  if (!i.basis || i.basis.length < 40) err(`${i.id}: graded without a basis`);
  if (!Array.isArray(i.sources) || !i.sources.length || !i.sources.every(https)) err(`${i.id}: graded without https sources`);
  if (i.status === "primary" && i.sources?.every((s) => /defillama\.com/.test(s))) err(`${i.id}: primary status resting on DefiLlama only`);
  if (dash.test(i.basis ?? "")) err(`${i.id}: basis contains a dash`);
  if (reviews[i.id]) err(`${i.id}: has evidence for a grade, remove the review note`);
}
for (const [id, r] of Object.entries(reviews)) {
  if (!ids.has(id)) err(`review ${id}: no such institution`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(r.checked ?? "")) err(`review ${id}: missing checked date`);
  if (!r.note || r.note.length < 30) err(`review ${id}: missing note`);
  if (dash.test(r.note ?? "")) err(`review ${id}: note contains a dash`);
  for (const l of r.leads ?? []) {
    if (!https(l.url)) err(`review ${id}: lead without https url`);
    if (!l.title) err(`review ${id}: lead without title`);
  }
  if (!(r.leads ?? []).length) warns.push(`review ${id}: no leads (fine when the search found nothing)`);
}
console.log(`${inst.filter((i) => i.stage != null).length} graded, ${Object.keys(reviews).length} reviewed, ${errors.length} errors, ${warns.length} warnings`);
for (const e of errors) console.log("ERROR " + e);
process.exit(errors.length ? 1 : 0);
