// Checks the evidence files before a push. Exits 1 on any error.
// Rules: every entity with a stage has a status, a basis and at least one https source, and every source has a row with
// its title, publisher and date in sources.json; every review has a date, a note and https leads; no entity is both
// graded and reviewed; ids exist; events and deadlines have a date, a text and a link; no dashes in our own sentences.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (f, or) => { try { return JSON.parse(fs.readFileSync(path.join(root, f), "utf8")); } catch (e) { if (or !== undefined && e.code === "ENOENT") return or; throw e; } };
const reg = read("data/quantum/registry.json");
const reviews = read("data/quantum/reviews.json").reviews;
const pages = read("data/quantum/sources.json", { sources: {} }).sources;
const events = read("data/quantum/events.json", { events: {} }).events;
const deadlines = read("data/quantum/deadlines.json", { rows: [] }).rows;
const uni = read("data/quantum/universe.json", { chains: [] });
const inst = reg.institutions, chains = reg.chains;
const ids = new Set([...inst, ...chains, ...uni.chains].map((i) => i.id));
const errors = [], warns = [];
const err = (m) => errors.push(m);
const dash = /[–—]| - /;
const https = (u) => typeof u === "string" && u.startsWith("https://");
const DAY = /^\d{4}(-(\d\d(-\d\d)?|Q[1-4]|H[12]))?$/;
const TYPES = new Set(["production", "pilot", "programme", "statement", "careers", "inherited"]);
const KINDS = new Set(["live", "test", "spec", "vote", "plan", "statement", "target"]);
const links = (x) => (x.sources ?? [x.source, x.source2, x.source3]).filter(Boolean);
const used = new Set();

for (const [list, what] of [[inst, "institution"], [chains, "chain"]]) for (const i of list) {
  if (i.stage == null) continue;
  if (!Number.isInteger(i.stage) || i.stage < 0 || i.stage > 5) err(`${i.id}: stage ${i.stage} is outside 0 to 5`);
  if (!["primary", "secondary", "inherited"].includes(i.status)) err(`${i.id}: graded without a status`);
  if (!i.basis || i.basis.length < 40) err(`${i.id}: graded without a basis`);
  const src = links(i);
  if (!src.length || !src.every(https)) err(`${i.id}: graded without https sources`);
  if (i.status === "primary" && src.every((s) => /defillama\.com/.test(s))) err(`${i.id}: primary status resting on DefiLlama only`);
  for (const u of src) { used.add(u); if (!pages[u]) err(`${i.id}: no row in sources.json for ${u}`); }
  for (const k of ["basis", "headline", "why"]) if (dash.test(i[k] ?? "")) err(`${i.id}: ${k} contains a dash`);
  if (i.headline && i.headline.length > 140) err(`${i.id}: headline has ${i.headline.length} characters, at most 140`);
  if (i.why && i.why.length > 220) err(`${i.id}: why has ${i.why.length} characters, at most 220`);
  if (i.checked && !/^\d{4}-\d{2}-\d{2}$/.test(i.checked)) err(`${i.id}: checked is not a date`);
  if (what === "institution" && i.evidenceType && !TYPES.has(i.evidenceType)) err(`${i.id}: unknown evidence type ${i.evidenceType}`);
  if (reviews[i.id]) err(`${i.id}: has evidence for a grade, remove the review note`);
}
for (const [u, s] of Object.entries(pages)) {
  if (!https(u)) err(`source ${u}: not https`);
  if (!s.title || s.title.length < 4 || !s.publisher) err(`source ${u}: needs a title and a publisher`);
  if (s.published && !DAY.test(s.published)) err(`source ${u}: published is not a date`);
}
for (const [id, r] of Object.entries(reviews)) {
  if (!ids.has(id)) err(`review ${id}: no such entity`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(r.checked ?? "")) err(`review ${id}: missing checked date`);
  if (!r.note || r.note.length < 30) err(`review ${id}: missing note`);
  if (dash.test(r.note ?? "")) err(`review ${id}: note contains a dash`);
  for (const l of r.leads ?? []) {
    if (!https(l.url)) err(`review ${id}: lead without https url`);
    if (!l.title) err(`review ${id}: lead without title`);
  }
  if (!(r.leads ?? []).length) warns.push(`review ${id}: no leads (fine when the search found nothing)`);
}
for (const [id, xs] of Object.entries(events)) {
  if (!ids.has(id)) err(`events ${id}: no such entity`);
  for (const x of xs) {
    if (!DAY.test(x.date ?? "")) err(`events ${id}: ${x.date} is not a date`);
    if (!KINDS.has(x.kind)) err(`events ${id}: unknown kind ${x.kind}`);
    if (!https(x.url)) err(`events ${id}: event without https url`);
    if (!x.text || x.text.length > 220 || dash.test(x.text)) err(`events ${id}: text is missing, too long or contains a dash: ${x.text}`);
  }
}
// A target whose whole period is over needs its result: rewrite it as what happened, or leave it to stand under dates that have passed.
const today = new Date().toISOString().slice(0, 10), endOf = (d) => { const m = d.match(/^\d{4}-(Q|H)?(\d\d?)$/), mo = !m ? 12 : m[2] * (m[1] === "Q" ? 3 : m[1] === "H" ? 6 : 1); return d.length === 10 ? d : `${d.slice(0, 4)}-${String(mo).padStart(2, "0")}-31`; };
for (const [id, xs] of Object.entries(events)) for (const x of xs) if (x.kind === "target" && endOf(x.date) < today) warns.push(`events ${id}: the target of ${x.date} has passed, look for its result: ${x.text}`);
for (const d of deadlines) {
  if (!DAY.test(d.date ?? "")) err(`deadline ${d.who}: ${d.date} is not a date`);
  if (!["binding", "guidance", "proposal"].includes(d.status)) err(`deadline ${d.who}: unknown status ${d.status}`);
  if (!https(d.url) || !d.who || !d.text || dash.test(d.text)) err(`deadline ${d.who} ${d.date}: needs who, text without dashes and an https url`);
}
const instIds = new Set(inst.map((i) => i.id)), allIds = new Set([...ids]);
for (const [old, id] of Object.entries(reg.institutionAliases ?? {})) { if (!allIds.has(id)) err(`alias ${old}: ${id} does not exist`); if (instIds.has(old)) err(`alias ${old}: still listed as an institution`); }
const stale = Object.keys(pages).filter((u) => !used.has(u));
if (stale.length) warns.push(`sources.json holds ${stale.length} rows no entity uses`);
console.log(`${[...inst, ...chains].filter((i) => i.stage != null).length} with evidence, ${Object.keys(reviews).length} reviewed, ${Object.keys(pages).length} source pages, ${Object.values(events).flat().length} events, ${deadlines.length} deadlines, ${errors.length} errors, ${warns.length} warnings`);
for (const e of errors) console.log("ERROR " + e);
process.exit(errors.length ? 1 : 0);
