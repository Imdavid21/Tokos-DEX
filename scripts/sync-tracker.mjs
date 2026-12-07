// Pulls the postAIstatus.com roadmap tracker into data/quantum/tracker.json.
// The source publishes data.json under CC BY 4.0, so every row keeps its attribution and source links.
// A failed fetch keeps the previous file. The tracker feeds a Roadmap view and never moves a grade.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outFile = path.join(root, "data/quantum/tracker.json");
const URL_ = "https://postaistatus.com/data.json";
try {
  let d = null;
  for (let i = 0; i < 3 && !d; i++) { try { const r = await fetch(URL_, { headers: { accept: "application/json" } }); if (r.ok) d = await r.json(); } catch { /* retry */ } }
  if (!d) throw new Error("fetch failed");
  const links = (l) => (l ?? []).filter((x) => /^https?:\/\//.test(x.url)).map((x) => ({ title: String(x.title), url: x.url }));
  const rows = [
    ...d.chains.chains.map((c) => ({ kind: "chain", id: c.id, name: c.name, ticker: c.ticker ?? null, status: c.status, headline: c.headline, date: c.fullDate ?? null, dateLabel: c.fullLabel ?? null, now: c.now, next: c.missing ?? null, protects: null, control: null, links: links(c.links) })),
    ...d.infrastructure.items.map((c) => ({ kind: "infra", id: c.id, name: c.name, ticker: null, category: c.category ?? [], status: c.status, headline: c.headline, date: c.sortDate ?? null, dateLabel: c.dateLabel ?? null, now: c.now, next: c.next ?? null, protects: c.protects ?? null, control: c.control ?? null, links: links(c.links) })),
  ];
  fs.writeFileSync(outFile, JSON.stringify({ source: "postAIstatus.com", url: "https://postaistatus.com/", dataUrl: URL_, license: d.license, author: d.author?.name ?? null, authorUrl: d.author?.url ?? null, checked: d.checked, syncedAt: new Date().toISOString(), rows }) + "\n");
  console.log(`tracker: ${rows.length} rows, checked ${d.checked}`);
} catch (e) { console.log("tracker sync failed, kept previous:", e.message); process.exit(fs.existsSync(outFile) ? 0 : 1); }
