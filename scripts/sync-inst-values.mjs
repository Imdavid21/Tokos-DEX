#!/usr/bin/env node
// Institution values: live market capitalisation in US dollars for listed institutions, from the public CSV that
// companiesmarketcap.com offers for download. Tickers are matched by hand in data/quantum/listings.json.
// Writes data/quantum/values.json. Context for the value card and an exposure figure, never a grade input.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const listings = JSON.parse(fs.readFileSync(path.join(root, "data/quantum/listings.json"), "utf8")).tickers;
const out = path.join(root, "data/quantum/values.json");
const URL_CSV = "https://companiesmarketcap.com/?download=csv";

let text = null;
for (let i = 0; i < 3 && !text; i++) {
  try { const r = await fetch(URL_CSV, { headers: { "user-agent": "pqai-data-sync/1.0 (quantum readiness grades)" } }); if (r.ok) text = await r.text(); } catch {}
  if (!text) await new Promise((s) => setTimeout(s, 2000 * (i + 1)));
}
if (!text || !text.startsWith('"Rank"')) { console.log("values: market cap list unavailable, keeping the previous file"); process.exit(0); }

// RFC 4180 parse: quoted fields can hold commas and line breaks.
const rows = []; let row = [], cur = "", q = false;
for (let i = 0; i < text.length; i++) {
  const c = text[i];
  if (q) { if (c === '"' && text[i + 1] === '"') { cur += '"'; i++; } else if (c === '"') q = false; else cur += c; }
  else if (c === '"') q = true;
  else if (c === ",") { row.push(cur); cur = ""; }
  else if (c === "\n") { row.push(cur); rows.push(row); row = []; cur = ""; }
  else if (c !== "\r") cur += c;
}
if (cur || row.length) { row.push(cur); rows.push(row); }
const bySym = new Map(rows.slice(1).filter((r) => r.length >= 6).map((r) => [r[2], { name: r[1].replace(/\s+/g, " "), usd: Math.round(Number(r[3])), price: Number(r[4]) }]));

const res = {};
for (const [id, sym] of Object.entries(listings)) { const x = bySym.get(sym); if (x?.usd > 0) res[id] = { ticker: sym, listedAs: x.name, marketCapUsd: x.usd }; }
const asOf = new Date().toISOString().slice(0, 10);
fs.writeFileSync(out, JSON.stringify({ source: "companiesmarketcap.com", url: "https://companiesmarketcap.com/", asOf, institutions: res }, null, 1) + "\n");
console.log(`values: ${Object.keys(res).length} of ${Object.keys(listings).length} listed institutions priced`);
