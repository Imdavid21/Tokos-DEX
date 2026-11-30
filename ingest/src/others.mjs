/**
 * Compound v3, Euler v2 and Fluid lending, read from their contracts.
 *
 * Each reader returns rows in the same shape as aave.mjs. Addresses are listed by hand because none of these
 * protocols ships a maintained address package we can pin. A wrong or retired address fails that one market
 * and the run continues, so a stale entry costs coverage, never correctness.
 *
 * All three are pooled from a lender's point of view: one loan asset borrowed against several collaterals.
 * They are read and shown, but not graded, for the same reason Aave is not graded.
 */
import { parseAbi } from "viem";
import { chainName, rpcClient } from "./chains.mjs";
import { readJson } from "./write.mjs";

const YEAR = 31_536_000;
const ERC20 = parseAbi(["function symbol() view returns (string)", "function decimals() view returns (uint8)"]);

async function tokenMeta(client, addrs) {
  const uniq = [...new Set(addrs.map((a) => a.toLowerCase()))];
  const res = await client.multicall({ contracts: uniq.flatMap((a) => [{ address: a, abi: ERC20, functionName: "symbol" }, { address: a, abi: ERC20, functionName: "decimals" }]), allowFailure: true });
  const out = new Map();
  uniq.forEach((a, i) => out.set(a, { symbol: res[2 * i]?.status === "success" ? String(res[2 * i].result) : "?", decimals: res[2 * i + 1]?.status === "success" ? Number(res[2 * i + 1].result) : null }));
  return out;
}
const apyFromPerSecond = (rate, scale) => { const apr = (Number(rate) / scale) * YEAR; return Number.isFinite(apr) && apr > 0 ? Math.expm1(apr) : 0; };

/* ---------------- Compound v3 (Comet) ---------------- */
const COMETS = [
  [1, "USDC", "0xc3d688B66703497DAA19211EEdff47f25384cdc3"],
  [1, "WETH", "0xA17581A9E3356d9A858b789D68B4d866e593aE94"],
  [1, "USDT", "0x3Afdc9BCA9213A35503b077a6072F3D0d5AB0840"],
  [8453, "USDC", "0xb125E6687d4313864e53df431d5425969c15Eb2F"],
  [8453, "WETH", "0x46e6b214b524310239732D51387075E0e70970bf"],
  [42161, "USDC", "0x9c4ec768c28520B50860ea7a15bd7213a9fF58bf"],
  [42161, "USDT", "0xd98Be00b5D27fc98112BdE293e487f8D4cA57d07"],
  [137, "USDC", "0xF25212E676D1F7F89Cd72fFEe66158f541246445"],
  [10, "USDC", "0x2e44e174f7D53F0212823acC11C01A11d58c5bCB"],
];
const COMET = parseAbi([
  "function baseToken() view returns (address)",
  "function totalSupply() view returns (uint256)",
  "function totalBorrow() view returns (uint256)",
  "function getUtilization() view returns (uint256)",
  "function getSupplyRate(uint256) view returns (uint64)",
  "function getBorrowRate(uint256) view returns (uint64)",
  "function numAssets() view returns (uint8)",
  "function getAssetInfo(uint8) view returns ((uint8 offset, address asset, address priceFeed, uint64 scale, uint64 borrowCollateralFactor, uint64 liquidateCollateralFactor, uint64 liquidationFactor, uint128 supplyCap))",
]);
async function oneComet([chainId, label, address]) {
  const c = rpcClient(chainId), call = (functionName, args) => ({ address, abi: COMET, functionName, args });
  const [base, ts, tb, util, n] = await c.multicall({ contracts: [call("baseToken"), call("totalSupply"), call("totalBorrow"), call("getUtilization"), call("numAssets")], allowFailure: false });
  const [sr, br] = await c.multicall({ contracts: [call("getSupplyRate", [util]), call("getBorrowRate", [util])], allowFailure: false });
  const infos = await c.multicall({ contracts: Array.from({ length: Number(n) }, (_, i) => call("getAssetInfo", [i])), allowFailure: true });
  const coll = infos.filter((x) => x.status === "success").map((x) => x.result);
  const meta = await tokenMeta(c, [base, ...coll.map((x) => x.asset)]);
  const bm = meta.get(base.toLowerCase());
  return {
    id: `compound-v3:${chainId}:${address.toLowerCase()}`, protocol: "compound-v3", protocolName: "Compound V3", marketName: `Compound V3 ${chainName(chainId)} ${label}`,
    chainId, chain: chainName(chainId), kind: "pooled",
    loan: { symbol: bm.symbol, address: base, decimals: bm.decimals }, collateral: null,
    collaterals: coll.map((x) => ({ symbol: meta.get(x.asset.toLowerCase())?.symbol ?? "?", address: x.asset, lltv: Number(x.liquidateCollateralFactor) / 1e18 })),
    lltv: coll.length ? Math.max(...coll.map((x) => Number(x.liquidateCollateralFactor) / 1e18)) : null,
    supplyRaw: ts.toString(), borrowRaw: tb.toString(), utilization: Number(util) / 1e18,
    supplyApy: apyFromPerSecond(sr, 1e18), borrowApy: apyFromPerSecond(br, 1e18), oracle: null, flags: { active: true },
  };
}
export async function ingestCompound() {
  const s = await Promise.allSettled(COMETS.map(oneComet));
  const rows = s.filter((x) => x.status === "fulfilled").map((x) => x.value);
  const failures = s.map((x, i) => x.status === "rejected" ? { comet: COMETS[i][2], chainId: COMETS[i][0], error: String(x.reason?.shortMessage ?? x.reason).slice(0, 160) } : null).filter(Boolean);
  console.log(`compound: ${rows.length} of ${COMETS.length} comets`);
  return { rows, failures };
}

/* ---------------- Euler v2 (EVK vaults from the factory) ---------------- */
const EULER_FACTORIES = [[1, "0x29a56a1b8214D9Cf7c5561811750D5cBDb45CC8e"]];
const FACTORY = parseAbi(["function getProxyListLength() view returns (uint256)", "function getProxyListSlice(uint256 start, uint256 end) view returns (address[])"]);
const EVK = parseAbi([
  "function asset() view returns (address)",
  "function totalAssets() view returns (uint256)",
  "function totalBorrows() view returns (uint256)",
  "function interestRate() view returns (uint256)",
  "function interestFee() view returns (uint16)",
  "function LTVList() view returns (address[])",
  "function name() view returns (string)",
]);
async function eulerChain([chainId, factory]) {
  const c = rpcClient(chainId);
  const len = Number(await c.readContract({ address: factory, abi: FACTORY, functionName: "getProxyListLength" }));
  const vaults = [];
  for (let i = 0; i < len; i += 500) vaults.push(...(await c.readContract({ address: factory, abi: FACTORY, functionName: "getProxyListSlice", args: [BigInt(i), BigInt(Math.min(len, i + 500))] })));
  const fns = ["asset", "totalAssets", "totalBorrows", "interestRate", "interestFee", "LTVList", "name"];
  const res = [];
  for (let i = 0; i < vaults.length; i += 100) res.push(...(await c.multicall({ contracts: vaults.slice(i, i + 100).flatMap((v) => fns.map((functionName) => ({ address: v, abi: EVK, functionName }))), allowFailure: true })));
  if (!res.some((r) => r.status === "success")) console.log(`  euler chain ${chainId}: first read error: ${String(res[0]?.error?.shortMessage ?? res[0]?.error?.message ?? "none").slice(0, 200)}`);
  const ok = (k) => res[k]?.status === "success" ? res[k].result : null;
  const raw = vaults.map((v, i) => { const o = i * fns.length; return { v, asset: ok(o), ta: ok(o + 1), tb: ok(o + 2), rate: ok(o + 3), fee: ok(o + 4), colls: ok(o + 5) ?? [], name: ok(o + 6) }; })
    .filter((x) => x.asset && x.ta != null && x.ta > 0n && x.colls.length);
  const okCount = fns.map((f, k) => res.filter((r, i) => i % fns.length === k && r.status === "success").length);
  console.log(`  euler chain ${chainId}: ${len} proxies, reads ok ${fns.map((f, k) => `${f} ${okCount[k]}`).join(", ")}, ${raw.length} lending vaults`);
  if (!raw.length) return [];
  const meta = await tokenMeta(c, raw.flatMap((x) => [x.asset, ...x.colls]));
  return raw.map((x) => {
    const am = meta.get(x.asset.toLowerCase()), util = x.ta > 0n ? Number((x.tb * 1_000_000n) / x.ta) / 1e6 : 0;
    const borrowApy = x.rate != null ? apyFromPerSecond(x.rate, 1e27) : null;
    return {
      id: `euler-v2:${chainId}:${x.v.toLowerCase()}`, protocol: "euler-v2", protocolName: "Euler V2", marketName: x.name ? String(x.name) : `Euler ${am.symbol}`,
      chainId, chain: chainName(chainId), kind: "pooled",
      loan: { symbol: am.symbol, address: x.asset, decimals: am.decimals }, collateral: null,
      collaterals: x.colls.map((a) => ({ symbol: meta.get(a.toLowerCase())?.symbol ?? "?", address: a })),
      lltv: null, supplyRaw: x.ta.toString(), borrowRaw: (x.tb ?? 0n).toString(), utilization: util,
      supplyApy: borrowApy != null ? borrowApy * util * (1 - Number(x.fee ?? 0) / 1e4) : null, borrowApy, oracle: null, flags: { active: true },
    };
  });
}
export async function ingestEuler() {
  const s = await Promise.allSettled(EULER_FACTORIES.map(eulerChain));
  const rows = s.flatMap((x) => (x.status === "fulfilled" ? x.value : []));
  const failures = s.map((x, i) => x.status === "rejected" ? { chainId: EULER_FACTORIES[i][0], error: String(x.reason?.shortMessage ?? x.reason).slice(0, 160) } : null).filter(Boolean);
  console.log(`euler: ${rows.length} vaults with collateral`);
  return { rows, failures };
}

/* ---------------- Fluid lending (fTokens) ---------------- */
// Supply APY is measured, not asserted: the fToken share price now against the share price in the previous
// snapshot. The first run after adding a token leaves the APY blank.
const FLUID = [[1, "0x54B91A0D94cb471F37f949c60F7Fa7935b551D03", ["0x9Fb7b4477576Fe5B32be4C1843aFB1e55F251B33", "0x5C20B550819128074FD538Edf79791733ccEdd18", "0x90551c1795392094FE6D29B758EcCD233cFAa260"]]];
const LFACT = parseAbi(["function allTokens() view returns (address[])"]);
const FTOKEN = parseAbi(["function asset() view returns (address)", "function totalAssets() view returns (uint256)", "function convertToAssets(uint256) view returns (uint256)", "function decimals() view returns (uint8)"]);
async function fluidChain([chainId, factory, fallbackList], prev) {
  const c = rpcClient(chainId);
  let list = fallbackList;
  try { const l = await c.readContract({ address: factory, abi: LFACT, functionName: "allTokens" }); if (l?.length) list = l; } catch { /* use the fallback list */ }
  const fns = ["asset", "totalAssets", "decimals"];
  const res = await c.multicall({ contracts: list.flatMap((t) => fns.map((functionName) => ({ address: t, abi: FTOKEN, functionName }))), allowFailure: true });
  const rows = [];
  for (let i = 0; i < list.length; i++) {
    const [a, ta, dec] = [0, 1, 2].map((k) => res[i * 3 + k]?.status === "success" ? res[i * 3 + k].result : null);
    if (!a || ta == null) continue;
    let pps = null;
    try { pps = await c.readContract({ address: list[i], abi: FTOKEN, functionName: "convertToAssets", args: [10n ** BigInt(dec ?? 18)] }); } catch { /* leave blank */ }
    rows.push({ t: list[i], a, ta, pps });
  }
  const meta = await tokenMeta(c, rows.map((r) => r.a));
  const now = Date.now();
  return rows.map((r) => {
    const id = `fluid:${chainId}:${r.t.toLowerCase()}`, m = meta.get(r.a.toLowerCase()), p = prev.get(id);
    const pps = r.pps != null ? r.pps.toString() : null;
    let supplyApy = null;
    if (pps && p?.sharePrice && p?.sharePriceAt) {
      const dt = (now - p.sharePriceAt) / 1000, g = Number(BigInt(pps) * 1_000_000_000n / BigInt(p.sharePrice)) / 1e9;
      if (dt > 3600 && g > 0) supplyApy = Math.pow(g, YEAR / dt) - 1;
    }
    const keepOld = p && (now - p.sharePriceAt) / 1000 < 6 * 3600 && supplyApy == null ? p : null;
    return {
      id, protocol: "fluid", protocolName: "Fluid", marketName: `Fluid ${chainName(chainId)} ${m.symbol}`, chainId, chain: chainName(chainId), kind: "pooled",
      loan: { symbol: m.symbol, address: r.a, decimals: m.decimals }, collateral: null, lltv: null,
      supplyRaw: r.ta.toString(), borrowRaw: null, utilization: null, supplyApy: supplyApy != null && supplyApy < 1 ? supplyApy : (keepOld?.supplyApy ?? null), borrowApy: null,
      sharePrice: keepOld ? keepOld.sharePrice : pps, sharePriceAt: keepOld ? keepOld.sharePriceAt : now, oracle: null, flags: { active: true },
    };
  });
}
export async function ingestFluid() {
  const prevFile = await readJson("latest/markets.json", null);
  const prev = new Map((prevFile?.markets ?? []).filter((m) => m.protocol === "fluid").map((m) => [m.id, m]));
  const s = await Promise.allSettled(FLUID.map((f) => fluidChain(f, prev)));
  const rows = s.flatMap((x) => (x.status === "fulfilled" ? x.value : []));
  const failures = s.map((x, i) => x.status === "rejected" ? { chainId: FLUID[i][0], error: String(x.reason?.shortMessage ?? x.reason).slice(0, 160) } : null).filter(Boolean);
  console.log(`fluid: ${rows.length} fTokens`);
  return { rows, failures };
}
