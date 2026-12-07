// Copies the DefiLlama hacks feed into data/hacks/hacks.json, from 30 November 2022, the public release of ChatGPT, on.
// Incidents keep DefiLlama's own fields. AI tags come from data/hacks/ai-review.json, read by hand against DefiLlama's
// description. A new incident whose text mentions AI is marked unreviewed until someone reviews it. Never moves a grade.
// A failed fetch keeps the last good file.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SINCE = "2022-11-30";
const FEED = "https://api.llama.fi/hacks";
const OUT = path.join(root, "data/hacks/hacks.json");
const review = JSON.parse(fs.readFileSync(path.join(root, "data/hacks/ai-review.json"), "utf8"));
const AI = /\b(AI|A\.I\.|LLMs?|GPT|ChatGPT|deepfakes?|artificial intelligence|machine learning|prompt injection|chatbots?)\b/;

const res = await fetch(FEED, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(30000) });
if (!res.ok) throw new Error(`hacks feed returned ${res.status}`);
const raw = await res.json();
if (!Array.isArray(raw) || raw.length < 500) throw new Error("hacks feed looks incomplete, keeping the last file");

const since = Date.parse(`${SINCE}T00:00:00Z`) / 1000;
const slug = (s) => s.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "incident";
const seen = new Map();
const num = (x) => (Number.isFinite(x) ? x : null);
const incidents = raw
  .filter((h) => Number.isFinite(h.date) && h.date >= since && h.name)
  .sort((a, b) => b.date - a.date || String(a.name).localeCompare(String(b.name)))
  .map((h) => {
    const date = new Date(h.date * 1000).toISOString().slice(0, 10);
    const base = `${slug(String(h.name))}-${date}`, k = (seen.get(base) ?? 0) + 1;
    seen.set(base, k);
    const id = k === 1 ? base : `${base}-${k}`;
    const text = `${h.name} ${h.technique ?? ""} ${h.description ?? ""}`;
    const r = review.items[id];
    const ai = r ? { kind: r.kind, note: r.note } : AI.test(text) ? { kind: "unreviewed", note: "The DefiLlama text mentions AI. Not reviewed yet." } : null;
    return {
      id, date, name: String(h.name), classification: h.classification ?? null, technique: h.technique ?? null,
      amountUsd: num(h.amount), returnedUsd: num(h.returnedFunds), chains: Array.isArray(h.chain) ? h.chain : [],
      bridge: !!h.bridgeHack, target: h.targetType ?? null, language: h.language ?? null,
      description: h.description ?? null, source: h.source || null, defillamaId: h.defillamaId ?? null, ai,
    };
  });

const stale = Object.keys(review.items).filter((id) => !incidents.some((x) => x.id === id));
if (stale.length) console.warn(`ai-review entries with no incident: ${stale.join(", ")}`);
const out = {
  source: "DefiLlama", url: "https://defillama.com/hacks", dataUrl: FEED,
  since: SINCE, sinceLabel: "the public release of ChatGPT",
  note: "Every hack and exploit DefiLlama records from the public release of ChatGPT on. Amounts are DefiLlama's reported USD losses at the time. Context only, never a grade input.",
  aiMethod: review.method, aiReviewedAt: review.reviewedAt, aiKinds: review.kinds,
  syncedAt: new Date().toISOString(), count: incidents.length, incidents,
};
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify(out, null, 1) + "\n");
const ai = incidents.filter((x) => x.ai);
console.log(`hacks: ${incidents.length} incidents since ${SINCE}, ${ai.length} mention AI (${ai.filter((x) => x.ai.kind === "unreviewed").map((x) => x.id).join(", ") || "all reviewed"})`);
