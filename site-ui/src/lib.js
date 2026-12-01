export const IG = ["AAA", "AA", "A", "BBB"], SP = ["BB", "B"];
export const GRADE_ORDER = ["AAA", "AA", "A", "BBB", "BB", "B", "CCC", "CC", "C", "D"];
export const gc = (g) => (IG.includes(g) ? "ig" : SP.includes(g) ? "sp" : !g || g === "NR" ? "nr" : "ds");

export const usd = (n) => {
  if (n == null || !Number.isFinite(n)) return "n/a";
  const a = Math.abs(n), s = n < 0 ? "-" : "";
  if (a >= 1e9) return `${s}$${(a / 1e9).toFixed(2)}B`;
  if (a >= 1e6) return `${s}$${(a / 1e6).toFixed(1)}M`;
  if (a >= 1e3) return `${s}$${(a / 1e3).toFixed(0)}K`;
  return `${s}$${a.toFixed(0)}`;
};
export const pct = (n, d = 2) => (n == null || !Number.isFinite(n) ? "n/a" : `${(n * 100).toFixed(d)}%`);
export const psl = (p) => (p == null ? "n/a" : p < 0.001 ? "<0.1%" : pct(p, p < 0.1 ? 2 : 1));
export const short = (a) => (a ? `${a.slice(0, 6)}…${a.slice(-4)}` : "n/a");
export const days = (s) => (s == null ? "n/a" : s >= 86400 ? `${Math.round(s / 86400)}d` : s >= 3600 ? `${Math.round(s / 3600)}h` : `${s}s`);
export const enc = encodeURIComponent;

export const EXPLORER = {
  1: "https://etherscan.io", 10: "https://optimistic.etherscan.io", 56: "https://bscscan.com", 100: "https://gnosisscan.io",
  130: "https://uniscan.xyz", 137: "https://polygonscan.com", 146: "https://sonicscan.org", 8453: "https://basescan.org",
  42161: "https://arbiscan.io", 43114: "https://snowtrace.io", 59144: "https://lineascan.build", 534352: "https://scrollscan.com",
};
export const LLAMA_CHAIN = { 1: "ethereum", 10: "optimism", 56: "bsc", 100: "xdai", 130: "unichain", 137: "polygon", 146: "sonic", 8453: "base", 42161: "arbitrum", 43114: "avax", 59144: "linea", 534352: "scroll", 999: "hyperliquid" };

export const sum = (rows, k) => rows.reduce((a, r) => a + (typeof k === "function" ? k(r) : r[k]) || 0, 0);

export function rollup(rows) {
  const supply = sum(rows, "supplyUsd"), borrow = sum(rows, "borrowUsd");
  const rated = rows.filter((m) => m.grade && m.grade !== "NR" && m.psl != null);
  const rs = sum(rated, "supplyUsd");
  const wPsl = rs > 0 ? sum(rated, (m) => m.psl * m.supplyUsd) / rs : null;
  const ra = rated.filter((m) => m.ra != null);
  const ras = sum(ra, "supplyUsd");
  const wRa = ras > 0 ? sum(ra, (m) => m.ra * m.supplyUsd) / ras : null;
  const wApy = supply > 0 ? sum(rows, (m) => (m.supplyApy ?? 0) * m.supplyUsd) / supply : null;
  return { supply, borrow, util: supply > 0 ? borrow / supply : null, n: rows.length, rated: rated.length, ratedShare: supply > 0 ? rs / supply : 0, wPsl, wRa, wApy };
}

export function groupBy(rows, keyFn, labelFn, hrefFn) {
  const g = new Map();
  for (const r of rows) {
    const k = keyFn(r);
    if (k == null || k === "") continue;
    const x = g.get(k) ?? { key: k, rows: [], label: labelFn ? labelFn(r) : String(k), href: hrefFn ? hrefFn(k) : null, supply: 0, borrow: 0 };
    x.rows.push(r); x.supply += r.supplyUsd ?? 0; x.borrow += r.borrowUsd ?? 0; g.set(k, x);
  }
  return [...g.values()].sort((a, b) => b.supply - a.supply);
}

export function gradeMix(rows) {
  const m = new Map(); let total = 0;
  for (const r of rows) { const g = r.grade && r.grade !== "NR" ? r.grade : "NR"; m.set(g, (m.get(g) ?? 0) + (r.supplyUsd ?? 0)); total += r.supplyUsd ?? 0; }
  return { total, parts: [...GRADE_ORDER, "NR"].filter((g) => m.has(g)).map((g) => ({ label: g, value: m.get(g), tone: gc(g) })) };
}

/* ---- history: daily ndjson files committed by the ingest job ---- */
let histPromise;
export function loadHistory(generatedAt) {
  if (histPromise) return histPromise;
  const base = new Date(generatedAt ?? Date.now());
  const months = [0, 1, 2].map((i) => { const d = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth() - i, 1)); return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`; });
  histPromise = Promise.all(months.map((m) => fetch(`data/history/${m}.ndjson`).then((r) => (r.ok ? r.text() : "")).catch(() => ""))).then((t) =>
    t.join("\n").split("\n").filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean));
  return histPromise;
}
export function aggregateHistory(hist, ids) {
  const by = new Map();
  for (const h of hist) {
    if (!ids.has(h.id)) continue;
    const x = by.get(h.d) ?? { d: h.d, s: 0, b: 0, sa: 0, ba: 0, n: 0 };
    x.s += h.s ?? 0; x.b += h.b ?? 0; x.sa += (h.sa ?? 0) * (h.s ?? 0); x.ba += (h.ba ?? 0) * (h.b ?? 0); x.n++; by.set(h.d, x);
  }
  return [...by.values()].sort((a, b) => (a.d < b.d ? -1 : 1)).map((x) => ({ ...x, supplyApy: x.s > 0 ? x.sa / x.s : null, borrowApy: x.b > 0 ? x.ba / x.b : null, util: x.s > 0 ? x.b / x.s : null }));
}
