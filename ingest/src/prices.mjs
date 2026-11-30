/**
 * Token pricing via coins.llama.fi.
 *
 * This is the one upstream HTTP dependency the pipeline cannot replace with a
 * contract read, so it is isolated here. The endpoint is free, keyless, and not
 * among the endpoints DefiLlama has marked deprecated.
 *
 * Prices are requested in batches and failures are returned as misses rather than
 * guesses: a market with no price keeps its raw token amounts and reports no USD
 * figure, which the renderer shows as unavailable. Never substitute a fabricated price.
 */

import { llamaKey } from "./chains.mjs";

const BATCH = 60;
const ENDPOINT = "https://coins.llama.fi/prices/current/";

/**
 * @param {Array<{chainId:number, address:string}>} tokens
 * @returns {Promise<Map<string, {priceUsd:number, decimals:number|null, symbol:string|null, confidence:number|null}>>}
 *   keyed by `${chainId}:${lowercased address}`
 */
export async function fetchPrices(tokens) {
  const out = new Map();
  const unique = new Map();
  for (const t of tokens) {
    const key = llamaKey(t.chainId);
    if (!key || !t.address) continue;
    const id = `${key}:${t.address.toLowerCase()}`;
    if (!unique.has(id)) unique.set(id, { ...t, id });
  }

  const ids = [...unique.keys()];
  for (let i = 0; i < ids.length; i += BATCH) {
    const slice = ids.slice(i, i + BATCH);
    try {
      const res = await fetch(ENDPOINT + slice.join(","), {
        headers: { accept: "application/json", "user-agent": "tokos-data-ingest" },
        signal: AbortSignal.timeout(30_000),
      });
      if (!res.ok) {
        console.warn(`  prices: HTTP ${res.status} on batch ${i / BATCH}, ${slice.length} tokens unpriced`);
        continue;
      }
      const body = await res.json();
      for (const [id, v] of Object.entries(body?.coins ?? {})) {
        const t = unique.get(id);
        if (!t || typeof v?.price !== "number") continue;
        out.set(`${t.chainId}:${t.address.toLowerCase()}`, {
          priceUsd: v.price,
          decimals: typeof v.decimals === "number" ? v.decimals : null,
          symbol: v.symbol ?? null,
          confidence: typeof v.confidence === "number" ? v.confidence : null,
        });
      }
    } catch (e) {
      console.warn(`  prices: batch ${i / BATCH} failed, ${slice.length} tokens unpriced: ${e}`);
    }
    // Deliberate pacing. The endpoint is free and shared; a scheduled job has no
    // reason to hammer it.
    if (i + BATCH < ids.length) await new Promise((r) => setTimeout(r, 120));
  }

  const missing = ids.length - out.size;
  console.log(`  prices: ${out.size}/${ids.length} resolved${missing ? `, ${missing} unpriced (reported as unavailable, never estimated)` : ""}`);
  return out;
}

/**
 * Convert a raw integer token amount to USD. Returns null when any input is missing.
 *
 * Scaling happens in bigint space so a large balance does not lose precision, and
 * tokens with fewer than six decimals scale up rather than being silently divided
 * by the wrong power of ten.
 */
export function toUsd(raw, decimals, price) {
  if (raw == null || decimals == null || price == null) return null;
  const v = typeof raw === "bigint" ? raw : BigInt(raw);
  if (v === 0n) return 0;
  const d = BigInt(decimals);
  const scaled = d >= 6n ? v / 10n ** (d - 6n) : v * 10n ** (6n - d);
  const amount = Number(scaled) / 1e6;
  if (!Number.isFinite(amount)) return null;
  return amount * price;
}
