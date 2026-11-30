/**
 * The data store. There is no database: the repository is the database and the
 * committed JSON is simultaneously the site's build input and its public API.
 *
 * Two retention rules keep "run forever" from meaning "grow forever":
 *
 *  1. `latest/` is overwritten every run. Git stores one blob per change and
 *     delta-compresses it, so a file that changes shape slowly stays cheap.
 *  2. History is appended once a day, not once a run, as compact NDJSON in a file
 *     per month. Finished months are never rewritten, so they pack once and stay
 *     packed. Only markets above HISTORY_MIN_USD get a row, because a daily
 *     forever-series on every dust market is what actually blows up a git repo.
 */

import { mkdir, readFile, writeFile, readdir } from "node:fs/promises";
import { dirname, join } from "node:path";

export const HISTORY_MIN_USD = 250_000;

const ROOT = new URL("../../data/", import.meta.url).pathname;

async function writeJson(relPath, value) {
  const full = join(ROOT, relPath);
  await mkdir(dirname(full), { recursive: true });
  // Stable key order and a trailing newline keep diffs small and reviewable.
  await writeFile(full, JSON.stringify(value, null, 1) + "\n", "utf8");
  return full;
}

async function readJson(relPath, fallback) {
  try {
    return JSON.parse(await readFile(join(ROOT, relPath), "utf8"));
  } catch {
    return fallback;
  }
}

/** Round to a fixed number of significant figures so history diffs stay stable. */
const sig = (n, digits = 6) => (n == null || !Number.isFinite(n) ? null : Number(n.toPrecision(digits)));

export async function writeLatest(markets, meta) {
  const generatedAt = new Date().toISOString();

  await writeJson("latest/markets.json", {
    generatedAt,
    count: markets.length,
    // Stated plainly so a consumer of this file knows the totals exclude them.
    degenerateCount: markets.filter((m) => m.degenerate).length,
    markets,
  });

  // Protocol rollup, computed here so the site never has to aggregate at render time.
  const live = markets.filter((m) => !m.degenerate);

  const byProtocol = new Map();
  for (const m of live) {
    const key = m.protocol;
    if (!byProtocol.has(key)) {
      byProtocol.set(key, {
        protocol: key,
        protocolName: m.protocolName,
        markets: 0,
        chains: new Set(),
        supplyUsd: 0,
        borrowUsd: 0,
        pricedMarkets: 0,
      });
    }
    const p = byProtocol.get(key);
    p.markets += 1;
    p.chains.add(m.chainId);
    if (m.supplyUsd != null) {
      p.supplyUsd += m.supplyUsd;
      p.borrowUsd += m.borrowUsd ?? 0;
      p.pricedMarkets += 1;
    }
  }
  const protocols = [...byProtocol.values()]
    .map((p) => ({
      ...p,
      chains: [...p.chains].length,
      supplyUsd: sig(p.supplyUsd),
      borrowUsd: sig(p.borrowUsd),
      // Honesty: say what share of the protocol's markets actually carried a price.
      pricedShare: p.markets ? sig(p.pricedMarkets / p.markets, 4) : 0,
    }))
    .sort((a, b) => (b.supplyUsd ?? 0) - (a.supplyUsd ?? 0));
  await writeJson("latest/protocols.json", { generatedAt, protocols });

  // Chain rollup.
  const byChain = new Map();
  for (const m of live) {
    if (!byChain.has(m.chainId)) byChain.set(m.chainId, { chainId: m.chainId, chain: m.chain, markets: 0, supplyUsd: 0, borrowUsd: 0 });
    const c = byChain.get(m.chainId);
    c.markets += 1;
    c.supplyUsd += m.supplyUsd ?? 0;
    c.borrowUsd += m.borrowUsd ?? 0;
  }
  const chains = [...byChain.values()]
    .map((c) => ({ ...c, supplyUsd: sig(c.supplyUsd), borrowUsd: sig(c.borrowUsd) }))
    .sort((a, b) => (b.supplyUsd ?? 0) - (a.supplyUsd ?? 0));
  await writeJson("latest/chains.json", { generatedAt, chains });

  await writeJson("meta.json", { generatedAt, ...meta });

  return { protocols, chains };
}

/**
 * Append one row per qualifying market to the current month's history file, but
 * only once per UTC day. Re-running the ingest within the same day updates nothing
 * historical, which keeps the hourly cadence of `latest/` decoupled from the daily
 * cadence of history.
 */
export async function appendDailyHistory(markets) {
  const now = new Date();
  const day = now.toISOString().slice(0, 10);
  const month = day.slice(0, 7);
  const rel = `history/${month}.ndjson`;
  const full = join(ROOT, rel);

  let existing = "";
  try {
    existing = await readFile(full, "utf8");
  } catch {
    /* first write of the month */
  }

  if (existing.includes(`"d":"${day}"`)) {
    console.log(`history: ${day} already written, skipping (ingest runs more often than history does)`);
    return { appended: 0, day, file: rel };
  }

  const eligible = markets.filter((m) => !m.degenerate && (m.supplyUsd ?? 0) >= HISTORY_MIN_USD);
  const lines = eligible.map((m) =>
    JSON.stringify({
      d: day,
      id: m.id,
      s: sig(m.supplyUsd),
      b: sig(m.borrowUsd),
      u: sig(m.utilization, 4),
      sa: sig(m.supplyApy, 4),
      ba: sig(m.borrowApy, 4),
      l: m.lltv,
      g: m.grade ?? undefined,
      p: m.psl != null ? sig(m.psl, 3) : undefined,
    }),
  );

  await mkdir(dirname(full), { recursive: true });
  await writeFile(full, existing + lines.join("\n") + "\n", "utf8");
  console.log(`history: appended ${lines.length} rows for ${day} to ${rel} (${markets.length - eligible.length} below the $${(HISTORY_MIN_USD / 1000).toFixed(0)}k floor)`);
  return { appended: lines.length, day, file: rel };
}

/** Report how large the committed store has grown, so the retention rules can be checked against reality. */
export async function storeSize() {
  const out = {};
  for (const dir of ["latest", "history"]) {
    try {
      const files = await readdir(join(ROOT, dir));
      let bytes = 0;
      for (const f of files) {
        const { size } = await import("node:fs/promises").then((fs) => fs.stat(join(ROOT, dir, f)));
        bytes += size;
      }
      out[dir] = { files: files.length, bytes };
    } catch {
      out[dir] = { files: 0, bytes: 0 };
    }
  }
  return out;
}

export { readJson, writeJson };
