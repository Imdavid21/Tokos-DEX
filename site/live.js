/* Live rates. Grades come from the committed snapshot; supply APY, borrow APY and utilization
   for Morpho markets are refreshed in the browser from Morpho's public API every minute.
   If the request fails, the snapshot figures stay and the label says so. */
(() => {
  const API = "https://blue-api.morpho.org/graphql";
  const Q = `query($chains:[Int!]){markets(first:1000,orderBy:SupplyAssetsUsd,orderDirection:Desc,where:{chainId_in:$chains}){items{uniqueKey morphoBlue{chain{id}} state{supplyApy borrowApy utilization}}}}`;
  let liveAt = null, timer = null;

  function label() {
    const el = document.getElementById("topbar-meta");
    if (!el || typeof state === "undefined" || !state.meta) return;
    const n = state.markets.filter((m) => !m.degenerate).length.toLocaleString();
    const snap = typeof ago === "function" ? ago(state.meta.generatedAt) : "";
    const t = liveAt ? liveAt.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : null;
    el.textContent = `${n} markets · grades ${snap} · ${t ? `Morpho rates live ${t}` : "rates from snapshot"}`;
    el.title = "Grades and non Morpho figures come from the latest snapshot. Morpho supply APY, borrow APY and utilization refresh every minute from Morpho's public API.";
  }

  async function refresh() {
    if (document.hidden || typeof state === "undefined" || !state.markets?.length) return;
    try {
      const chains = [...new Set(state.markets.filter((m) => m.protocol === "morpho-blue").map((m) => m.chainId))];
      const r = await fetch(API, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ query: Q, variables: { chains } }), signal: AbortSignal.timeout(15000) });
      if (!r.ok) throw new Error(r.status);
      const items = (await r.json())?.data?.markets?.items;
      if (!Array.isArray(items) || !items.length) throw new Error("empty");
      const by = new Map(items.map((x) => [String(x.uniqueKey).toLowerCase(), x.state]));
      let n = 0;
      for (const m of state.markets) {
        if (m.protocol !== "morpho-blue" || m.degenerate) continue;
        const s = by.get(String(m.marketId).toLowerCase());
        if (!s || s.supplyApy == null || s.borrowApy == null || s.utilization == null) continue;
        m.supplyApy = s.supplyApy; m.borrowApy = s.borrowApy; m.utilization = s.utilization; m.live = true; n++;
      }
      if (!n) throw new Error("no matches");
      liveAt = new Date(); label();
      if (typeof applyFilters === "function") applyFilters();
      if (typeof route === "function") route();
    } catch { label(); }
  }

  function start() {
    if (timer) return;
    label(); refresh();
    timer = setInterval(refresh, 60000);
    document.addEventListener("visibilitychange", () => { if (!document.hidden) refresh(); });
  }
  const wait = setInterval(() => { if (typeof state !== "undefined" && state.meta) { clearInterval(wait); start(); } }, 300);
})();
