/* Entity pages (protocol, chain, asset, vault) render through the React bundle in ui.js. Market pages keep the original view. */
(() => {
  const KINDS = /^#\/(protocol|chain|asset|vault)\/([^?]+)/;
  let extra, built;
  const optional = (u) => fetch(u).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  const loadExtra = () => (extra ??= Promise.all([optional("data/latest/correlations.json"), optional("data/protocol-risk.json")]).then(([corr, risk]) => ({ corr, risk })));
  function build(x) {
    if (built && built.src === state.markets) return built.D;
    const markets = state.markets.filter((m) => !m.degenerate).map((m) => { const r = state.rating.get(m.id); return { ...m, ra: r?.riskAdjustedApy ?? null, outlook: r?.outlook ?? null }; });
    const chains = state.chains, names = new Map(chains.map((c) => [String(c.chainId), c.chain]));
    const D = {
      meta: state.meta, markets, chains, protocols: state.protocols, vaults: state.vaults ?? [], corr: x.corr, risk: x.risk,
      byId: new Map(markets.map((m) => [m.id, m])), chainName: (id) => names.get(String(id)) ?? String(id), loanSet: new Set(markets.map((m) => m.loanSymbol)),
    };
    built = { src: state.markets, D };
    return D;
  }
  const prev = route;
  route = async function () {
    const m = location.hash.match(KINDS);
    if (!m || !window.UI) { window.UI?.unmount(); return prev(); }
    const [, kind, raw] = m, id = decodeURIComponent(raw);
    const D = build(await loadExtra());
    setNav();
    if (kind === "vault") document.querySelectorAll("#nav a").forEach((a) => a.classList.toggle("on", a.getAttribute("href") === "#/vaults"));
    const detail = $("view-detail");
    $("view-home").hidden = true; detail.hidden = false;
    window.UI.render(detail, kind, id, D);
    document.title = `${id.length > 40 ? id.slice(0, 18) + "…" : id} · Indenture`;
  };
  if (state.meta) route();
})();
