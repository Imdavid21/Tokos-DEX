// Syncs perpetual futures DEXs from DefiLlama (open interest feed, free API) into data/quantum/perps.json.
// Protocols that share a DefiLlama parent are one venue. Keeps open interest, chains, site and DefiLlama page. Context for a sector, never a grade input.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const out = path.join(root, "data/quantum/perps.json");
const get = async (u) => { const r = await fetch(u, { headers: { "user-agent": "pqai-sync" } }); if (!r.ok) throw new Error(`${u} ${r.status}`); return r.json(); };
const oi = await get("https://api.llama.fi/overview/open-interest?excludeTotalDataChart=true&excludeTotalDataChartBreakdown=true");
let meta = new Map();
try { meta = new Map((await get("https://api.llama.fi/protocols")).map((p) => [String(p.id), p])); } catch (e) { console.log("protocols list unavailable:", e.message); }
const MIN_OI = 1e6;
const groups = new Map();
for (const p of oi.protocols) {
  if (p.category !== "Derivatives" || p.protocolType === "chain" || !(p.total24h > 0)) continue;
  const k = p.parentProtocol ?? `own#${p.defillamaId}`;
  if (!groups.has(k)) groups.set(k, []);
  groups.get(k).push(p);
}
const clean = (n) => n.replace(/\s+(Perps|Perp|Perpetual Exchange|Perpetuals)$/i, "").trim();
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const site = (u) => { try { return u ? new URL(u).origin : null; } catch { return null; } };
const rows = [];
for (const [k, ps] of groups) {
  ps.sort((a, b) => b.total24h - a.total24h);
  let name;
  if (ps.length === 1) name = clean(ps[0].name);
  else {
    const w = ps.map((p) => clean(p.name).split(/\s+/)); const pre = [];
    for (let i = 0; i < w[0].length && w.every((x) => x[i] === w[0][i]); i++) pre.push(w[0][i]);
    name = pre.length ? pre.join(" ") : clean(ps[0].name);
  }
  const total = ps.reduce((a, p) => a + p.total24h, 0), prev = ps.reduce((a, p) => a + (p.total7DaysAgo ?? 0), 0);
  if (total < MIN_OI) continue;
  const m = meta.get(String(ps[0].defillamaId));
  rows.push({
    id: `perp-${slug(name)}`, name, openInterestUsd: Math.round(total), change7dPct: prev > 0 ? Math.round((total / prev - 1) * 1000) / 10 : null,
    chains: [...new Set(ps.flatMap((p) => p.chains))], products: ps.map((p) => ({ name: p.name, openInterestUsd: Math.round(p.total24h), chains: p.chains })),
    url: site(m?.url), twitter: m?.twitter ?? null, logo: ps[0].logo ?? null, defillama: `https://defillama.com/protocol/${ps[0].slug}`,
  });
}
rows.sort((a, b) => b.openInterestUsd - a.openInterestUsd);
// A venue under the threshold or missing from the feed stays for 30 days with the first day it was missing.
let old = [];
try { old = JSON.parse(fs.readFileSync(out, "utf8")).perps; } catch { /* first run */ }
if (rows.length < old.length / 2) throw new Error(`only ${rows.length} venues in the reply, keeping the last copy`);
const today = new Date().toISOString().slice(0, 10), have = new Set(rows.map((r) => r.id));
for (const o of old) if (!have.has(o.id)) { const gone = o.gone ?? today; if ((Date.parse(today) - Date.parse(gone)) / 864e5 < 30) rows.push({ ...o, gone }); }
const ids = new Set(); for (const r of rows) { let i = r.id, n = 2; while (ids.has(r.id)) r.id = `${i}-${n++}`; ids.add(r.id); }
fs.writeFileSync(out, JSON.stringify({ source: "https://defillama.com/open-interest", api: "https://api.llama.fi/overview/open-interest", asOf: today, minOpenInterestUsd: MIN_OI, perps: rows }, null, 1) + "\n");
console.log(`perps: ${rows.filter((r) => !r.gone).length} venues, ${rows.filter((r) => r.gone).length} on hold, total open interest $${(rows.filter((r) => !r.gone).reduce((a, r) => a + r.openInterestUsd, 0) / 1e9).toFixed(2)}B`);
