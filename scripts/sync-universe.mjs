// Pulls the live chain, coin and stablecoin universe into data/quantum/universe.json.
// Sources: DefiLlama chains and stablecoins, CoinGecko markets. All three are public and keyless.
// A failed source keeps the previous values for that source, so a bad run never empties the file.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outFile = path.join(root, "data/quantum/universe.json");
const reg = JSON.parse(fs.readFileSync(path.join(root, "data/quantum/registry.json"), "utf8"));
const prev = fs.existsSync(outFile) ? JSON.parse(fs.readFileSync(outFile, "utf8")) : { chains: [], coins: {}, stablecoins: [] };

const MIN_TVL = 0;
const get = async (url) => {
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(url, { headers: { accept: "application/json" } });
      if (r.ok) return await r.json();
      if (r.status === 429) await new Promise((s) => setTimeout(s, 4000 * (i + 1)));
    } catch { /* retry */ }
  }
  throw new Error(`fetch failed: ${url}`);
};
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const feeds = {};
// A row that drops out of a feed stays for 30 days with the first day it was missing, so a page never vanishes over one bad reply or a dip under a threshold.
const today = new Date().toISOString().slice(0, 10), GRACE = 30;
const keepGone = (fresh, old) => {
  const have = new Set(fresh.map((x) => x.id)), days = (d) => (Date.parse(today) - Date.parse(d)) / 864e5;
  return [...fresh, ...old.filter((x) => !have.has(x.id)).map((x) => ({ ...x, gone: x.gone ?? today })).filter((x) => days(x.gone) < GRACE)];
};
const out = { syncedAt: new Date().toISOString(), feeds, chains: prev.chains, coins: prev.coins, stablecoins: prev.stablecoins };

// Chains
try {
  const all = await get("https://api.llama.fi/v2/chains");
  const curated = new Set(reg.chains.map((c) => c.llama).filter(Boolean));
  const picked = all.filter((c) => curated.has(c.name) || (c.tvl ?? 0) >= MIN_TVL).sort((a, b) => (b.tvl ?? 0) - (a.tvl ?? 0));
  const seen = new Set(); const chains = [];
  for (const c of picked) {
    const dup = c.chainId != null ? `id:${c.chainId}` : `n:${c.name}`;
    if (seen.has(dup)) continue; seen.add(dup);
    chains.push({ llama: c.name, id: slug(c.name), name: c.name, chainId: c.chainId ?? null, geckoId: c.gecko_id ?? null, symbol: c.tokenSymbol ?? null, tvl: Math.round(c.tvl ?? 0) });
  }
  if (chains.length < prev.chains.length / 2) throw new Error(`only ${chains.length} chains in the reply`);
  out.chains = keepGone(chains, prev.chains); feeds.chains = { source: "DefiLlama chains", ok: true, count: chains.length };
} catch (e) { feeds.chains = { source: "DefiLlama chains", ok: false, error: String(e.message) }; }

// Coin market data for each chain's token and for curated assets
try {
  const ids = [...new Set([...out.chains.map((c) => c.geckoId), ...(reg.assets.map((a) => a.gecko)), ...(reg.chains ?? []).map((c) => c.gecko)].filter(Boolean))];
  const coins = {};
  for (let i = 0; i < ids.length; i += 200) {
    const rows = await get(`https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&ids=${ids.slice(i, i + 200).join(",")}&per_page=250&page=1&sparkline=false`);
    for (const r of rows) coins[r.id] = { name: r.name, symbol: String(r.symbol).toUpperCase(), price: r.current_price, marketCap: r.market_cap ?? 0, change24h: r.price_change_percentage_24h ?? null, rank: r.market_cap_rank ?? null, image: r.image ?? null };
    await new Promise((s) => setTimeout(s, 1500));
  }
  out.coins = coins; feeds.coins = { source: "CoinGecko markets", ok: true, count: Object.keys(coins).length };
} catch (e) { feeds.coins = { source: "CoinGecko markets", ok: false, error: String(e.message) }; }

// Stablecoins: USD pegged, with supply per chain
try {
  const j = await get("https://stablecoins.llama.fi/stablecoins?includePrices=false");
  const rows = j.peggedAssets.filter((a) => a.pegType === "peggedUSD" && (a.circulating?.peggedUSD ?? 0) >= 5e6)
    .sort((a, b) => b.circulating.peggedUSD - a.circulating.peggedUSD).slice(0, 120);
  if (rows.length < prev.stablecoins.length / 2) throw new Error(`only ${rows.length} stablecoins in the reply`);
  const fresh = rows.map((a) => {
    const chains = {};
    for (const [name, v] of Object.entries(a.chainCirculating ?? {})) { const n = v?.current?.peggedUSD ?? 0; if (n > 0) chains[name] = Math.round(n); }
    return { id: slug(a.name), llamaId: a.id, name: a.name, symbol: a.symbol, geckoId: a.gecko_id ?? null, mechanism: a.pegMechanism ?? null, circulating: Math.round(a.circulating.peggedUSD), chains };
  });
  out.stablecoins = keepGone(fresh, prev.stablecoins);
  feeds.stablecoins = { source: "DefiLlama stablecoins", ok: true, count: fresh.length };
} catch (e) { feeds.stablecoins = { source: "DefiLlama stablecoins", ok: false, error: String(e.message) }; }

fs.writeFileSync(outFile, JSON.stringify(out) + "\n");
console.log("universe:", Object.entries(feeds).map(([k, v]) => `${k} ${v.ok ? v.count : "FAILED " + v.error}`).join(" | "));
if (Object.values(feeds).every((f) => !f.ok)) process.exit(1);
