/* Stress, exit and oracle math on committed data only. Nothing here is fetched or guessed.
   Stress is a ceiling: every borrower is assumed to sit at the liquidation LTV and no liquidation happens,
   so it overstates what a real market loses. It is meant to rank exposure, not to forecast it. */
window.Risk = (() => {
  const keyOf = (chainId, marketId) => `${chainId}:${String(marketId).toLowerCase()}`;
  const DROPS = [0.3, 0.5];

  function index(markets) {
    const m = new Map();
    for (const x of markets) if (x.marketId) m.set(keyOf(x.chainId, x.marketId), x);
    return m;
  }

  /* share of a market's debt left uncovered after the collateral falls by d, from a start at liquidation LTV */
  const debtShortfall = (lltv, d) => (lltv > 0 ? Math.max(0, 1 - (1 - d) / lltv) : null);

  function marketStress(m, d) {
    if (!m || m.kind !== "isolated" || m.degenerate || m.borrowUsd == null || !(m.supplyUsd > 0)) return null;
    const f = debtShortfall(m.lltv, d);
    if (f == null) return null;
    const bad = m.borrowUsd * f;
    return { bad, supplyShare: Math.min(1, bad / m.supplyUsd) };
  }

  /* what a vault loses when each held market takes its own bad debt, shared pro rata with the market's suppliers */
  function vaultStress(v, idx) {
    const rows = [];
    let known = 0;
    for (const h of v.holdings ?? []) {
      const m = idx.get(keyOf(v.chainId, h.key));
      const s30 = m ? marketStress(m, 0.3) : null, s50 = m ? marketStress(m, 0.5) : null;
      if (s30) known += h.usd;
      rows.push({ h, m, loss30: s30 ? h.usd * s30.supplyShare : null, loss50: s50 ? h.usd * s50.supplyShare : null });
    }
    const total = (v.holdings ?? []).reduce((a, h) => a + h.usd, 0) || 0;
    const sum = (k) => rows.reduce((a, r) => a + (r[k] ?? 0), 0);
    return { rows, total, coverage: total ? known / total : 0, loss30: sum("loss30"), loss50: sum("loss50") };
  }

  /* upper bound on what can leave today: each market can return at most its idle cash, and other suppliers compete for it */
  function vaultExit(v, idx) {
    let out = 0, known = 0;
    const total = (v.holdings ?? []).reduce((a, h) => a + h.usd, 0) || 0;
    const rows = (v.holdings ?? []).map((h) => {
      const m = idx.get(keyOf(v.chainId, h.key));
      const cash = m?.availableUsd;
      const can = cash != null ? Math.min(h.usd, cash) : null;
      if (can != null) { out += can; known += h.usd; }
      return { h, m, can };
    });
    return { rows, out, coverage: total ? known / total : 0, shareOut: known ? out / known : null, total };
  }

  /* markets grouped by the oracle contract they read */
  function vaultOracles(v, idx) {
    const g = new Map();
    const total = (v.holdings ?? []).reduce((a, h) => a + h.usd, 0) || 0;
    for (const h of v.holdings ?? []) {
      const m = idx.get(keyOf(v.chainId, h.key));
      const o = m?.oracle ? m.oracle.toLowerCase() : "unknown";
      const x = g.get(o) ?? { oracle: m?.oracle ?? null, usd: 0, markets: 0, collateral: new Set() };
      x.usd += h.usd; x.markets += 1; if (m?.collateralSymbol) x.collateral.add(m.collateralSymbol);
      g.set(o, x);
    }
    return [...g.values()].map((x) => ({ ...x, collateral: [...x.collateral], share: total ? x.usd / total : 0 })).sort((a, b) => b.usd - a.usd);
  }

  /* ---------- alerts, from the rating log and the current snapshot ---------- */
  function alerts(state) {
    const out = [];
    const live = state.markets.filter((m) => !m.degenerate);
    const byId = new Map(state.markets.map((m) => [m.id, m]));
    const day = 864e5, now = Date.parse(state.meta.generatedAt);
    for (const a of state.actions ?? []) {
      if (!["upgrade", "downgrade", "default", "withdraw"].includes(a.action) && a.action !== "initiate") continue;
      if (a.action === "initiate") continue;
      const t = Date.parse(a.observedAt);
      if (now - t > 14 * day) continue;
      const m = byId.get(a.entityId);
      const big = (m?.supplyUsd ?? 0) >= 1e6;
      const down = a.action === "downgrade" || a.action === "default";
      out.push({ kind: down ? "Downgrade" : "Upgrade", sev: down ? (a.notches >= 2 ? 3 : 2) : 1, at: a.observedAt, id: a.entityId, m, size: m?.supplyUsd ?? 0, big,
        text: `${a.fromGrade ?? "NR"} to ${a.toGrade}${a.notches > 1 ? `, ${a.notches} notches` : ""}` });
    }
    for (const m of live) {
      const s = m.supplyUsd ?? 0;
      if (s < 1e7) continue;
      if (m.utilization >= 0.97) out.push({ kind: "Utilization", sev: 2, at: state.meta.generatedAt, id: m.id, m, size: s, text: `${(m.utilization * 100).toFixed(1)}% utilized, withdrawals may queue` });
      else if (m.availableUsd != null && m.availableUsd / s < 0.03 && m.utilization >= 0.9) out.push({ kind: "Exit liquidity", sev: 1, at: state.meta.generatedAt, id: m.id, m, size: s, text: `only ${(m.availableUsd / s * 100).toFixed(1)}% of supply is idle cash` });
      if (m.grade && ["CCC", "CC", "C", "D"].includes(m.grade)) out.push({ kind: "Distressed grade", sev: 3, at: state.meta.generatedAt, id: m.id, m, size: s, text: `rated ${m.grade}` });
    }
    const seen = new Set();
    return out.filter((a) => { const k = `${a.kind}|${a.id}`; if (seen.has(k)) return false; seen.add(k); return true; })
      .sort((a, b) => b.sev - a.sev || b.size - a.size);
  }

  return { DROPS, keyOf, index, marketStress, vaultStress, vaultExit, vaultOracles, alerts };
})();
