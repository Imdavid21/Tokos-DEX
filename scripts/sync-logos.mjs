#!/usr/bin/env node
// Institution thumbnails: match each institution to Wikidata by name, keep the official website (P856),
// and let the page show that site's icon. The Wikidata id is stored so every match can be checked.
// Writes data/quantum/logos.json. Run by hand or by the scheduled sync. Never a grade input.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const reg = JSON.parse(fs.readFileSync(path.join(root, "data/quantum/registry.json"), "utf8"));
const out = path.join(root, "data/quantum/logos.json");
const prev = fs.existsSync(out) ? JSON.parse(fs.readFileSync(out, "utf8")) : { institutions: {} };
const UA = { "user-agent": "pqai-data-sync/1.0 (quantum readiness grades)" };
const get = async (u) => { for (let i = 0; i < 3; i++) { try { const r = await fetch(u, { headers: UA }); if (r.ok) return r.json(); } catch {} await new Promise((s) => setTimeout(s, 1500 * (i + 1))); } return null; };
const API = "https://www.wikidata.org/w/api.php?format=json&origin=*";
const FIN = /bank|banco|banque|financ|payment|card|exchange|bourse|stock|securities|clearing|depositor|settlement|monetary|reserve|cryptocurrenc|crypto|bitcoin|blockchain|stablecoin|wallet|broker|asset manag|investment|insurance|fintech|trading|money|credit|lender|lending|remittance|custod/i;
const ANY = /company|corporation|enterprise|business|holding/i;
const norm = (x) => String(x ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
// Checked by hand: same name, different company.
const DENY = new Set(["taurus", "bitbank"]);
// A match is a financial description, or a generic company whose label is exactly the institution's name.
const ok = (inst, x) => !DENY.has(inst.id) && (FIN.test(x.description ?? "") || (ANY.test(x.description ?? "") && norm(x.label) === norm(inst.name)));
const host = (u) => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return null; } };

const insts = reg.institutions;
const res = { ...prev.institutions };
for (const inst of insts) { const x = res[inst.id]; if (x?.qid && !ok(inst, x)) res[inst.id] = { qid: null, rejected: x.qid }; }
let n = 0;
for (const inst of insts) {
  if ((res[inst.id]?.qid || res[inst.id]?.rejected) && !process.argv.includes("--all")) continue;
  const s = await get(`${API}&action=wbsearchentities&language=en&type=item&limit=7&search=${encodeURIComponent(inst.name)}`);
  const hit = s?.search?.find((x) => ok(inst, x));
  if (!hit) { res[inst.id] = { qid: null }; continue; }
  const e = await get(`${API}&action=wbgetentities&props=claims&ids=${hit.id}`);
  const c = e?.entities?.[hit.id]?.claims ?? {};
  const site = c.P856?.find((x) => x.rank === "preferred")?.mainsnak?.datavalue?.value ?? c.P856?.[0]?.mainsnak?.datavalue?.value ?? null;
  res[inst.id] = { qid: hit.id, label: hit.label, description: hit.description ?? null, website: site, domain: site ? host(site) : null };
  if (++n % 50 === 0) console.log(`logos: ${n} looked up`);
  await new Promise((s) => setTimeout(s, 120));
}
fs.writeFileSync(out, JSON.stringify({ source: "Wikidata official website (P856), icon served by Google's favicon service", checked: new Date().toISOString().slice(0, 10), institutions: res }, null, 1) + "\n");
const got = Object.values(res).filter((x) => x.domain).length;
console.log(`logos: ${got} of ${insts.length} institutions have a website from Wikidata`);
