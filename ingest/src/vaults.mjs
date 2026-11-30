/**
 * Morpho vault layer. A vault is a basket of isolated markets run by a curator, so its credit quality is the
 * look-through of the market ratings it holds. Vault list and allocations come from the free Morpho API
 * (blue-api.morpho.org); every market it points at is rated by our own engine, not taken from Morpho.
 * Writes data/latest/vaults.json. Failure leaves the previous file in place.
 */
import { readJson, writeJson } from "./write.mjs";

const API = "https://blue-api.morpho.org/graphql";
const CHAINS = [1, 8453, 137, 42161, 10, 130, 480, 747474, 999];
const GRADE_ORDER = ["AAA", "AA", "A", "BBB", "BB", "B", "CCC", "CC", "C", "D"];

// The Morpho API has renamed the market key field before. Try each known name and keep the first that validates.
const KEY_FIELDS = ["marketId", "uniqueKey", "id"];
const q = (key, withChains) => `query($skip:Int!${withChains ? ",$chains:[Int!]" : ""}){vaults(first:100,skip:$skip,orderBy:TotalAssetsUsd,orderDirection:Desc${withChains ? ",where:{chainId_in:$chains,totalAssetsUsd_gte:250000}" : ""}){items{address chain{id} name symbol asset{symbol} state{totalAssetsUsd netApy${withChains ? " fee curator timelock" : ""} allocation{supplyAssetsUsd market{${key}}}}}}}`;
let WORKING = null;
async function post(query, variables) {
  const r = await fetch(API, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ query, variables }), signal: AbortSignal.timeout(30000) });
  const t = await r.text();
  let j; try { j = JSON.parse(t); } catch { throw new Error(`morpho api ${r.status}: ${t.slice(0, 200)}`); }
  if (!r.ok || j.errors) throw new Error(`morpho api ${r.status}: ${(j.errors?.[0]?.message ?? t).slice(0, 200)}`);
  return j.data.vaults.items;
}
async function gql(skip) {
  if (WORKING) { const items = await post(WORKING.query, { skip, ...(WORKING.chains ? { chains: CHAINS } : {}) }); return items.map((x) => norm(x, WORKING.key)); }
  let last = "";
  for (const key of KEY_FIELDS) for (const chains of [true, false]) {
    try { const query = q(key, chains); const items = await post(query, { skip, ...(chains ? { chains: CHAINS } : {}) }); WORKING = { query, key, chains }; return items.map((x) => norm(x, key)); }
    catch (e) { last = e.message; }
  }
  throw new Error(last);
}
const norm = (v, key) => ({ ...v, state: v.state && { ...v.state, allocation: (v.state.allocation ?? []).map((a) => ({ ...a, market: { uniqueKey: String(a.market?.[key] ?? "") } })) } });

export async function buildVaults() {
  const rf = await readJson("latest/ratings.json", null), ratings = rf?.ratings ?? [], scale = rf?.scale ?? [];
  const byKey = new Map(ratings.map((r) => [`${r.id.split(":")[1]}:${r.id.split(":")[2].toLowerCase()}`, r]));
  const items = [];
  for (let skip = 0; skip < 500; skip += 100) { const page = await gql(skip); items.push(...page); if (page.length < 100) break; }
  if (!items.length) throw new Error("no vaults returned");
  const out = items.map((v) => {
    const alloc = (v.state?.allocation ?? []).filter((a) => a.supplyAssetsUsd > 0);
    const total = alloc.reduce((s, a) => s + a.supplyAssetsUsd, 0) || 1;
    let rated = 0, pslW = 0, worst = null; const dist = {};
    const holdings = alloc.map((a) => {
      const r = byKey.get(`${v.chain.id}:${a.market.uniqueKey.toLowerCase()}`);
      if (r && r.grade !== "NR") { rated += a.supplyAssetsUsd; pslW += r.psl * a.supplyAssetsUsd; dist[r.grade] = (dist[r.grade] ?? 0) + a.supplyAssetsUsd; if (worst == null || GRADE_ORDER.indexOf(r.grade) > GRADE_ORDER.indexOf(worst)) worst = r.grade; }
      return { marketId: r?.id ?? null, key: a.market.uniqueKey, usd: a.supplyAssetsUsd, share: a.supplyAssetsUsd / total, grade: r?.grade ?? null, psl: r?.psl ?? null };
    }).sort((a, b) => b.usd - a.usd);
    const psl = rated > 0 ? pslW / rated : null;
    return {
      id: `vault:${v.chain.id}:${v.address.toLowerCase()}`, address: v.address, chainId: v.chain.id, name: v.name, symbol: v.symbol, asset: v.asset?.symbol ?? null,
      curator: v.state?.curator ?? null, timelockSeconds: v.state?.timelock ?? null, fee: v.state?.fee ?? null,
      totalAssetsUsd: v.state?.totalAssetsUsd ?? 0, netApy: v.state?.netApy ?? null,
      ratedShare: rated / total, psl, worstGrade: worst, gradeMix: Object.fromEntries(Object.entries(dist).map(([g, u]) => [g, u / total])),
      topShare: holdings[0]?.share ?? null, marketCount: holdings.length, holdings: holdings.slice(0, 25),
      ...score({ psl, ratedShare: rated / total, topShare: holdings[0]?.share ?? 0, timelock: v.state?.timelock ?? null, curator: v.state?.curator ?? null }, scale),
    };
  });
  const file = { generatedAt: new Date().toISOString(), count: out.length, note: "Look-through of Indenture market ratings. Share of a vault in unrated markets is shown as ratedShare below 1.", vaults: out };
  await writeJson("latest/vaults.json", file);
  return { count: out.length, totalUsd: out.reduce((s, v) => s + v.totalAssetsUsd, 0) };
}

/** Logs the shape of the Morpho API types we depend on, so renamed fields are caught by reading the run log. */
export async function probeMorphoSchema() {
  const t = (n) => `${n}: __type(name:"${n}"){fields{name args{name} type{name ofType{name ofType{name}}}}}`;
  const query = `{${["Query", "MarketPosition", "MarketPositionState", "Market", "MarketState", "VaultState"].map((n) => t(n)).join(" ")}}`;
  const r = await fetch(API, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ query }), signal: AbortSignal.timeout(30000) });
  const j = await r.json();
  const out = {};
  for (const [k, v] of Object.entries(j.data ?? {})) {
    const fields = (v?.fields ?? []).map((f) => `${f.name}${f.args?.length ? `(${f.args.map((a) => a.name).join(",")})` : ""}:${f.type?.name ?? f.type?.ofType?.name ?? f.type?.ofType?.ofType?.name ?? "?"}`);
    out[k] = k === "Query" ? fields.filter((f) => /position|market|vault/i.test(f)) : fields;
    console.log(`  schema ${k}: ${out[k].join(" ")}`.slice(0, 3000));
  }
  return { ok: true, ...out };
}

/**
 * Vault grade. Starts from the supply weighted PSL of the graded markets the vault holds, then adjusts for
 * what the curator controls, in the spirit of published vault methodologies:
 *   concentration: more than half the vault in one market raises PSL in proportion to the excess;
 *   timelock: under 1 day raises PSL by 25%, 3 days or more lowers it by 5%;
 *   curator: no curator address set raises PSL by 10%.
 * A vault is graded only when at least 80% of its deposits sit in graded markets. Every factor is returned so
 * the grade can be checked by hand.
 */
function score(v, scale) {
  if (v.psl == null || v.ratedShare < 0.8) return { grade: null, gradePsl: null, factors: [{ key: "coverage", note: `${Math.round(v.ratedShare * 100)}% of deposits in graded markets, 80% needed` }] };
  const f = [];
  let m = 1;
  if (v.topShare > 0.5) { const x = 1 + (v.topShare - 0.5); m *= x; f.push({ key: "concentration", mult: x, note: `${Math.round(v.topShare * 100)}% in one market` }); }
  if (v.timelock != null) {
    if (v.timelock < 86400) { m *= 1.25; f.push({ key: "timelock", mult: 1.25, note: "timelock under 1 day" }); }
    else if (v.timelock >= 3 * 86400) { m *= 0.95; f.push({ key: "timelock", mult: 0.95, note: `timelock ${Math.round(v.timelock / 86400)} days` }); }
  }
  if (!v.curator || /^0x0{40}$/i.test(v.curator)) { m *= 1.1; f.push({ key: "curator", mult: 1.1, note: "no curator address set" }); }
  const p = Math.min(1, v.psl * m);
  const band = scale.find((b) => p <= b.maxPsl);
  return { grade: band ? band.grade : "D", gradePsl: p, factors: f };
}
