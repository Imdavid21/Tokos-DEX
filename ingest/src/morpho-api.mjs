/**
 * Morpho API helpers for discovery only. Every number that feeds a grade is re-read on chain; the API only says
 * which addresses to read and which history to check. The API has renamed fields before and does not allow schema
 * introspection, so each query is tried in a few known shapes and the first that validates is kept and logged.
 */
const API = "https://blue-api.morpho.org/graphql";
const working = new Map();

async function post(query, variables) {
  const r = await fetch(API, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ query, variables }), signal: AbortSignal.timeout(30000) });
  const t = await r.text();
  let j; try { j = JSON.parse(t); } catch { throw new Error(`morpho api ${r.status}: ${t.slice(0, 120)}`); }
  if (j.errors?.length) throw new Error(j.errors[0].message.slice(0, 160));
  return j.data;
}
async function tryVariants(name, variants, variables) {
  if (working.has(name)) return working.get(name)(variables);
  let last = "";
  for (const [label, run] of variants) {
    try { const out = await run(variables); working.set(name, run); console.log(`  morpho api: ${name} works as ${label}`); return out; }
    catch (e) { last = e.message; }
  }
  throw new Error(`${name}: no query shape validated, last error: ${last}`);
}

/** Largest borrowers of one market, by borrow shares. Returns lowercase addresses. */
export async function topBorrowers(chainId, marketId) {
  const v = [];
  for (const where of ["marketUniqueKey_in", "marketId_in", "marketKey_in"]) for (const order of ["BorrowShares", "BorrowAssets"]) {
    v.push([`${where}/${order}`, async ({ chainId, marketId }) => {
      const d = await post(`query($k:[String!],$c:[Int!]){marketPositions(first:500,orderBy:${order},orderDirection:Desc,where:{${where}:$k,chainId_in:$c}){items{user{address}}}}`, { k: [marketId], c: [chainId] });
      return (d.marketPositions?.items ?? []).map((x) => x.user?.address?.toLowerCase()).filter(Boolean);
    }]);
  }
  return tryVariants("marketPositions", v, { chainId, marketId });
}

/** Bad debt Morpho has recorded per market, in USD. Map keyed by lowercase market id. */
export async function badDebtByMarket(chainIds) {
  const v = [];
  for (const key of ["marketId", "uniqueKey"]) for (const shape of ["realizedBadDebt{usd} badDebt{usd}", "state{realizedBadDebtUsd badDebtUsd}"]) {
    v.push([`${key}/${shape.split("{")[0]}`, async ({ chainIds }) => {
      const out = new Map();
      for (let skip = 0; skip < 10000; skip += 1000) {
        const d = await post(`query($c:[Int!],$s:Int!){markets(first:1000,skip:$s,where:{chainId_in:$c}){items{${key} ${shape}}}}`, { c: chainIds, s: skip });
        const items = d.markets?.items ?? [];
        for (const m of items) {
          const realized = m.realizedBadDebt?.usd ?? m.state?.realizedBadDebtUsd ?? null, open = m.badDebt?.usd ?? m.state?.badDebtUsd ?? null;
          out.set(String(m[key]).toLowerCase(), { realizedUsd: realized, openUsd: open });
        }
        if (items.length < 1000) break;
      }
      if (!out.size) throw new Error("empty result");
      return out;
    }]);
  }
  return tryVariants("badDebt", v, { chainIds });
}
