/* Static client. Fetches the committed JSON at runtime, so new data appears
   without rebuilding or redeploying the site: the ingest commits, the files
   change, the next page load shows them. */

const $ = (id) => document.getElementById(id);
const PAGE = 100;

const state = { markets: [], view: [], shown: PAGE, sortKey: "supplyUsd", sortDir: -1 };

/* ---------- formatting. A missing figure is blank, never a zero. ---------- */

const usd = (n) => {
  if (n == null || !Number.isFinite(n)) return '<span class="na">—</span>';
  const a = Math.abs(n);
  if (a >= 1e9) return `$${(n / 1e9).toFixed(2)}B`;
  if (a >= 1e6) return `$${(n / 1e6).toFixed(1)}M`;
  if (a >= 1e3) return `$${(n / 1e3).toFixed(0)}K`;
  return `$${n.toFixed(0)}`;
};
const pct = (n, digits = 2) => {
  if (n == null || !Number.isFinite(n)) return '<span class="na">—</span>';
  return `${(n * 100).toFixed(digits)}%`;
};
const apy = (n) => {
  if (n == null || !Number.isFinite(n)) return '<span class="na">—</span>';
  const cls = n >= 0.05 ? "pos" : "";
  return `<span class="${cls}">${(n * 100).toFixed(2)}%</span>`;
};
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

const ago = (iso) => {
  const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const h = Math.round(mins / 60);
  if (h < 48) return `${h}h ago`;
  return `${Math.round(h / 24)}d ago`;
};

/* ---------- load ---------- */

async function load() {
  const [meta, markets, protocols, chains] = await Promise.all([
    fetch("data/meta.json").then((r) => r.json()),
    fetch("data/latest/markets.json").then((r) => r.json()),
    fetch("data/latest/protocols.json").then((r) => r.json()),
    fetch("data/latest/chains.json").then((r) => r.json()),
  ]);

  state.meta=meta;state.protocols=protocols.protocols;state.chains=chains.chains;
  // Flatten the fields the table sorts and filters on.
  state.markets = markets.markets.map((m) => ({
    ...m,
    loanSymbol: m.loan?.symbol ?? "",
    collateralSymbol: m.collateral?.symbol ?? "",
    search: `${m.loan?.symbol ?? ""} ${m.collateral?.symbol ?? ""} ${m.protocolName} ${m.marketName} ${m.chain}`.toLowerCase(),
  }));

  renderMeta(meta, markets, chains);
  renderMetrics(meta, markets, protocols, chains);
  renderProtocols(protocols.protocols);
  renderChains(chains.chains);
  renderAssetsHome();
  renderApi(meta);
  buildFilters(protocols.protocols, chains.chains);
  applyFilters();
}

function renderMeta(meta, markets, chains) {
  const live = state.markets.filter((m) => !m.degenerate).length;
  $("topbar-meta").textContent = `${live.toLocaleString()} markets | updated ${ago(meta.generatedAt)}`;
  $("lede-count").textContent = live.toLocaleString();
  $("lede-chains").textContent = chains.chains.length;
  $("foot-meta").textContent = `snapshot ${meta.generatedAt} | run took ${(meta.runtimeMs / 1000).toFixed(1)}s`;
}

function renderMetrics(meta, markets, protocols, chains) {
  const live = state.markets.filter((m) => !m.degenerate);
  const supply = protocols.protocols.reduce((a, p) => a + (p.supplyUsd ?? 0), 0);
  const borrow = protocols.protocols.reduce((a, p) => a + (p.borrowUsd ?? 0), 0);
  const unpriced = live.filter((m) => m.supplyUsd == null).length;

  const cards = [
    { label: "Supplied", value: usd(supply), sub: "loan side only, collateral excluded" },
    { label: "Borrowed", value: usd(borrow), sub: `${pct(borrow / supply, 1)} of supply` },
    { label: "Markets", value: live.length.toLocaleString(), sub: `${protocols.protocols.length} protocols | ${chains.chains.length} chains` },
    {
      label: "Coverage",
      value: pct(1 - unpriced / Math.max(1, live.length), 1),
      sub: unpriced ? `${unpriced} markets unpriced, shown blank` : "every market priced",
    },
    {
      label: "Flagged",
      value: (markets.degenerateCount ?? 0).toLocaleString(),
      sub: "runaway interest, excluded from totals",
    },
  ];

  $("metrics").innerHTML = cards
    .map(
      (c) => `<div class="metric">
        <div class="metric-label">${c.label}</div>
        <div class="metric-value">${c.value}</div>
        <div class="metric-sub">${esc(c.sub)}</div>
      </div>`,
    )
    .join("");
}

function renderProtocols(rows) {
  $("protocols").innerHTML = `
    <thead><tr>
      <th class="t-left">Protocol</th><th class="t-num">Markets</th><th class="t-num">Chains</th>
      <th class="t-num">Supplied</th><th class="t-num">Borrowed</th><th class="t-num">Utilisation</th><th class="t-num">Priced</th>
    </tr></thead>
    <tbody>${rows
      .map(
        (p) => `<tr>
        <td class="t-left sym"><a class="row-link" href="#/protocol/${encodeURIComponent(p.protocol)}">${esc(p.protocolName)}</a></td>
        <td>${p.markets.toLocaleString()}</td>
        <td>${p.chains}</td>
        <td>${usd(p.supplyUsd)}</td>
        <td>${usd(p.borrowUsd)}</td>
        <td>${p.supplyUsd ? pct(p.borrowUsd / p.supplyUsd, 1) : '<span class="na">—</span>'}</td>
        <td class="dim">${pct(p.pricedShare, 0)}</td>
      </tr>`,
      )
      .join("")}</tbody>`;
}

function renderChains(rows) {
  $("chains").innerHTML = `
    <thead><tr>
      <th class="t-left">Chain</th><th class="t-num">Markets</th>
      <th class="t-num">Supplied</th><th class="t-num">Borrowed</th><th class="t-num">Share</th>
    </tr></thead>
    <tbody>${(() => {
      const total = rows.reduce((a, c) => a + (c.supplyUsd ?? 0), 0);
      return rows
        .map(
          (c) => `<tr>
          <td class="t-left sym"><a class="row-link" href="#/chain/${c.chainId}">${esc(c.chain)}</a></td>
          <td>${c.markets.toLocaleString()}</td>
          <td>${usd(c.supplyUsd)}</td>
          <td>${usd(c.borrowUsd)}</td>
          <td class="dim">${pct((c.supplyUsd ?? 0) / total, 1)}</td>
        </tr>`,
        )
        .join("");
    })()}</tbody>`;
}

function renderApi(meta) {
  const base = location.origin + location.pathname.replace(/\/$/, "");
  const files = [
    ["data/latest/markets.json", "Every tracked market, full detail", "every run"],
    ["data/latest/protocols.json", "Per-protocol rollup", "every run"],
    ["data/latest/chains.json", "Per-chain rollup", "every run"],
    ["data/meta.json", "Run health, counts, every filter applied", "every run"],
    [`data/history/${(meta.generatedAt ?? "").slice(0, 7)}.ndjson`, "One row per market per day", "daily"],
  ];
  $("api").innerHTML = `
    <thead><tr><th class="t-left">File</th><th class="t-left">What it is</th><th class="t-left">Cadence</th></tr></thead>
    <tbody>${files
      .map(
        ([p, d, c]) => `<tr>
        <td class="t-left"><a href="${p}" rel="noopener">${p}</a></td>
        <td class="t-left dim">${esc(d)}</td>
        <td class="t-left dim">${esc(c)}</td>
      </tr>`,
      )
      .join("")}</tbody>`;
}

/* ---------- filters and table ---------- */

function buildFilters(protocols, chains) {
  $("f-protocol").insertAdjacentHTML(
    "beforeend",
    protocols.map((p) => `<option value="${esc(p.protocol)}">${esc(p.protocolName)}</option>`).join(""),
  );
  $("f-chain").insertAdjacentHTML(
    "beforeend",
    chains.map((c) => `<option value="${esc(c.chain)}">${esc(c.chain)}</option>`).join(""),
  );
}

function applyFilters() {
  const q = $("q").value.trim().toLowerCase();
  const fp = $("f-protocol").value;
  const fc = $("f-chain").value;
  const fk = $("f-kind").value;
  const showFlagged = $("f-zombie").checked;

  state.view = state.markets.filter((m) => {
    if (!showFlagged && m.degenerate) return false;
    if (fp && m.protocol !== fp) return false;
    if (fc && m.chain !== fc) return false;
    if (fk && m.kind !== fk) return false;
    if (q && !m.search.includes(q)) return false;
    return true;
  });

  sortView();
  state.shown = PAGE;

  const flagged = state.view.filter((m) => m.degenerate).length;
  $("result-note").innerHTML =
    `${state.view.length.toLocaleString()} markets` +
    (flagged ? ` | <span class="hot">${flagged} flagged</span>, excluded from the totals above` : "");

  renderMarkets();
}

function sortView() {
  const k = state.sortKey;
  const d = state.sortDir;
  state.view.sort((a, b) => {
    const x = a[k];
    const y = b[k];
    // Missing values sort last whichever way the column is pointing.
    if (x == null && y == null) return 0;
    if (x == null) return 1;
    if (y == null) return -1;
    if (typeof x === "string") return d * x.localeCompare(y);
    return d * (x - y);
  });
}

function renderMarkets() {
  const rows = state.view.slice(0, state.shown);
  if (!rows.length) {
    $("markets-body").innerHTML = `<tr><td colspan="10" class="t-left loading">No markets match.</td></tr>`;
    $("more").hidden = true;
    return;
  }

  $("markets-body").innerHTML = rows
    .map((m) => {
      const u = m.utilization ?? 0;
      const util =
        m.utilization == null
          ? '<span class="na">—</span>'
          : `<span class="util">${pct(u, 1)}<span class="util-bar"><span class="util-fill ${u > 0.9 ? "high" : ""}" style="width:${Math.min(100, u * 100).toFixed(0)}%"></span></span></span>`;
      return `<tr>
        <td class="t-left sym"><a class="row-link" href="#/market/${encodeURIComponent(m.id)}">${esc(m.loanSymbol)}</a>${m.degenerate ? ' <span class="tag flag">flagged</span>' : ""}</td>
        <td class="t-left dim">${m.collateralSymbol ? `<a class="row-link" href="#/asset/${encodeURIComponent(m.collateralSymbol)}">${esc(m.collateralSymbol)}</a>` : '<span class="na">pooled</span>'}</td>
        <td class="t-left dim"><a class="row-link" href="#/protocol/${encodeURIComponent(m.protocol)}">${esc(m.protocolName)}</a></td>
        <td class="t-left dim"><a class="row-link" href="#/chain/${m.chainId}">${esc(m.chain)}</a></td>
        <td>${usd(m.supplyUsd)}</td>
        <td>${usd(m.borrowUsd)}</td>
        <td>${util}</td>
        <td>${apy(m.supplyApy)}</td>
        <td>${apy(m.borrowApy)}</td>
        <td class="dim">${m.lltv ? pct(m.lltv, 0) : '<span class="na">—</span>'}</td>
      </tr>`;
    })
    .join("");

  $("more").hidden = state.shown >= state.view.length;
  $("more").textContent = `Show more (${(state.view.length - state.shown).toLocaleString()} left)`;
}

/* ---------- events ---------- */

document.querySelectorAll(".sortable th").forEach((th) => {
  th.addEventListener("click", () => {
    const k = th.dataset.k;
    if (!k) return;
    if (state.sortKey === k) state.sortDir *= -1;
    else {
      state.sortKey = k;
      state.sortDir = typeof state.markets[0]?.[k] === "string" ? 1 : -1;
    }
    document.querySelectorAll(".sortable th").forEach((o) => o.classList.remove("sorted-asc", "sorted-desc"));
    th.classList.add(state.sortDir === 1 ? "sorted-asc" : "sorted-desc");
    sortView();
    renderMarkets();
  });
});

let debounce;
$("q").addEventListener("input", () => {
  clearTimeout(debounce);
  debounce = setTimeout(applyFilters, 120);
});
["f-protocol", "f-chain", "f-kind", "f-zombie"].forEach((id) => $(id).addEventListener("change", applyFilters));
$("more").addEventListener("click", () => {
  state.shown += PAGE * 4;
  renderMarkets();
});

$("theme").addEventListener("click", () => {
  const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
  document.documentElement.dataset.theme = next;
  try {
    localStorage.setItem("theme", next);
  } catch {
    /* storage can be unavailable; the toggle still works for this visit */
  }
});
try {
  const saved = localStorage.getItem("theme");
  if (saved) document.documentElement.dataset.theme = saved;
} catch {
  /* ignore */
}

$("markets-body").innerHTML = `<tr><td colspan="10" class="t-left loading">Loading…</td></tr>`;
load().then(route).catch((e) => {
  console.error(e);
  $("markets-body").innerHTML = `<tr><td colspan="10" class="t-left error">Could not load the data files: ${esc(e.message)}</td></tr>`;
  $("topbar-meta").textContent = "data unavailable";
});


/* ---------- detail pages: hash routes #/market/:id, #/protocol/:id, #/chain/:id, #/asset/:symbol ---------- */

const EXPLORER = {
  1: "https://etherscan.io", 10: "https://optimistic.etherscan.io", 56: "https://bscscan.com", 100: "https://gnosisscan.io",
  130: "https://uniscan.xyz", 137: "https://polygonscan.com", 146: "https://sonicscan.org", 8453: "https://basescan.org",
  42161: "https://arbiscan.io", 43114: "https://snowtrace.io", 59144: "https://lineascan.build", 534352: "https://scrollscan.com",
};
const addr = (chainId, a) => {
  if (!a) return '<span class="na">—</span>';
  const base = EXPLORER[chainId];
  const short = `${a.slice(0, 8)}…${a.slice(-6)}`;
  return base ? `<a href="${base}/address/${a}" rel="noopener" class="mono" title="${a}">${short}</a>` : `<span class="mono" title="${a}">${short}</span>`;
};
const enc = encodeURIComponent;
const live = () => state.markets.filter((m) => !m.degenerate);
const sum = (rows, k) => rows.reduce((a, m) => a + (m[k] ?? 0), 0);

function mini(rows, { limit = 50, hideProtocol = false } = {}) {
  const shown = rows.slice(0, limit);
  return `<div class="table-wrap"><table class="grid"><thead><tr>
    <th class="t-left">Loan</th><th class="t-left">Collateral</th>${hideProtocol ? "" : '<th class="t-left">Protocol</th>'}<th class="t-left">Chain</th>
    <th class="t-num">Supplied</th><th class="t-num">Borrowed</th><th class="t-num">Util</th><th class="t-num">Supply APY</th><th class="t-num">Borrow APY</th><th class="t-num">LLTV</th>
  </tr></thead><tbody>${shown.map((m) => `<tr>
    <td class="t-left sym"><a class="row-link" href="#/market/${enc(m.id)}">${esc(m.loanSymbol)}</a></td>
    <td class="t-left dim">${m.collateralSymbol ? `<a class="row-link" href="#/asset/${encodeURIComponent(m.collateralSymbol)}">${esc(m.collateralSymbol)}</a>` : '<span class="na">pooled</span>'}</td>
    ${hideProtocol ? "" : `<td class="t-left dim"><a class="row-link" href="#/protocol/${enc(m.protocol)}">${esc(m.protocolName)}</a></td>`}
    <td class="t-left dim"><a class="row-link" href="#/chain/${m.chainId}">${esc(m.chain)}</a></td>
    <td>${usd(m.supplyUsd)}</td><td>${usd(m.borrowUsd)}</td><td>${pct(m.utilization, 1)}</td><td>${apy(m.supplyApy)}</td><td>${apy(m.borrowApy)}</td>
    <td class="dim">${m.lltv ? pct(m.lltv, 0) : '<span class="na">—</span>'}</td>
  </tr>`).join("")}</tbody></table></div>${rows.length > limit ? `<div class="result-note mono">showing top ${limit} of ${rows.length.toLocaleString()} by supply</div>` : ""}`;
}

function tiles(items) {
  return `<section class="metrics">${items.map((c) => `<div class="metric"><div class="metric-label">${c.label}</div><div class="metric-value">${c.value}</div><div class="metric-sub">${esc(c.sub ?? "")}</div></div>`).join("")}</section>`;
}

function breakdown(title, rows, keyFn, linkFn, nameFn) {
  const g = new Map();
  for (const m of rows) { const k = keyFn(m); const x = g.get(k) ?? { k, name: nameFn(m), rs: [] }; x.rs.push(m); g.set(k, x); }
  const list = [...g.values()].sort((a, b) => sum(b.rs, "supplyUsd") - sum(a.rs, "supplyUsd"));
  const total = sum(rows, "supplyUsd") || 1;
  return `<section class="section"><h2 class="section-title">${title}</h2><div class="table-wrap"><table class="grid"><thead><tr>
    <th class="t-left">Name</th><th class="t-num">Markets</th><th class="t-num">Supplied</th><th class="t-num">Borrowed</th><th class="t-num">Share</th></tr></thead><tbody>
    ${list.map((x) => `<tr><td class="t-left sym"><a class="row-link" href="${linkFn(x.k)}">${esc(x.name)}</a></td><td>${x.rs.length}</td><td>${usd(sum(x.rs, "supplyUsd"))}</td><td>${usd(sum(x.rs, "borrowUsd"))}</td><td class="dim">${pct(sum(x.rs, "supplyUsd") / total, 1)}</td></tr>`).join("")}
    </tbody></table></div></section>`;
}

function entityView({ kind, title, sub, rows, crumb }) {
  const supply = sum(rows, "supplyUsd"), borrow = sum(rows, "borrowUsd");
  const top = [...rows].sort((a, b) => (b.supplyUsd ?? 0) - (a.supplyUsd ?? 0));
  const best = [...rows].filter((m) => m.supplyApy != null && (m.supplyUsd ?? 0) >= 1e6).sort((a, b) => b.supplyApy - a.supplyApy)[0];
  const parts = [
    `<div class="crumb"><a href="#/">Overview</a><span>/</span><span>${esc(crumb)}</span></div>`,
    `<h1 class="d-title">${esc(title)}</h1><p class="d-sub">${esc(sub)}</p>`,
    tiles([
      { label: "Supplied", value: usd(supply), sub: "loan side only" },
      { label: "Borrowed", value: usd(borrow), sub: supply ? `${pct(borrow / supply, 1)} utilisation` : "" },
      { label: "Markets", value: rows.length.toLocaleString(), sub: `${new Set(rows.map((m) => m.chain)).size} chains | ${new Set(rows.map((m) => m.protocol)).size} protocols` },
      { label: "Best supply APY", value: best ? apy(best.supplyApy) : '<span class="na">—</span>', sub: best ? `${best.loanSymbol} on ${best.protocolName}, over $1M supplied` : "no market over $1M" },
    ]),
  ];
  if (kind !== "protocol") parts.push(breakdown("By protocol", rows, (m) => m.protocol, (k) => `#/protocol/${enc(k)}`, (m) => m.protocolName));
  if (kind !== "chain") parts.push(breakdown("By chain", rows, (m) => m.chainId, (k) => `#/chain/${k}`, (m) => m.chain));
  if (kind !== "asset") parts.push(breakdown("By loan asset", rows, (m) => m.loanSymbol, (k) => `#/asset/${enc(k)}`, (m) => m.loanSymbol));
  parts.push(`<section class="section"><h2 class="section-title">Largest markets</h2>${mini(top, { limit: 60 })}</section>`);
  return parts.join("");
}

async function loadHistory() {
  if (state.hist) return state.hist;
  const d = new Date(state.meta.generatedAt);
  const months = [0, 1, 2].map((i) => { const x = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - i, 1)); return `${x.getUTCFullYear()}-${String(x.getUTCMonth() + 1).padStart(2, "0")}`; });
  const texts = await Promise.all(months.map((mo) => fetch(`data/history/${mo}.ndjson`).then((r) => (r.ok ? r.text() : "")).catch(() => "")));
  const by = new Map();
  for (const t of texts) for (const line of t.split("\n")) { if (!line) continue; try { const r = JSON.parse(line); (by.get(r.id) ?? by.set(r.id, []).get(r.id)).push(r); } catch { /* skip bad line */ } }
  for (const arr of by.values()) arr.sort((a, b) => a.d.localeCompare(b.d));
  state.hist = by;
  return by;
}

function sparkline(points, key, cls) {
  const vals = points.map((p) => p[key]).filter((v) => v != null);
  if (vals.length < 2) return "";
  const lo = Math.min(...vals), hi = Math.max(...vals), span = hi - lo || 1;
  const d = points.map((p, i) => `${i ? "L" : "M"}${(i / (points.length - 1)) * 600},${110 - ((p[key] - lo) / span) * 100}`).join("");
  return `<path class="spark-line ${cls}" d="${d}"/>`;
}

async function marketView(id) {
  const m = state.markets.find((x) => x.id === id);
  if (!m) return `<div class="crumb"><a href="#/">Overview</a></div><p class="error">No market with that id in the current snapshot.</p>`;
  const hist = (await loadHistory()).get(id) ?? [];
  const same = live().filter((x) => x.loanSymbol === m.loanSymbol && x.id !== m.id && x.supplyApy != null).sort((a, b) => (b.supplyUsd ?? 0) - (a.supplyUsd ?? 0));
  const pair = m.collateralSymbol ? live().filter((x) => x.id !== m.id && x.loanSymbol === m.loanSymbol && x.collateralSymbol === m.collateralSymbol) : [];
  const f = m.flags ?? {};
  const kv = [
    ["Protocol", `<a href="#/protocol/${enc(m.protocol)}">${esc(m.protocolName)}</a> (${m.kind})`],
    ["Chain", `<a href="#/chain/${m.chainId}">${esc(m.chain)}</a>`],
    ["Loan asset", `<a href="#/asset/${enc(m.loanSymbol)}">${esc(m.loanSymbol)}</a> ${m.loan?.address ? addr(m.chainId, m.loan.address) : ""}`],
    ["Collateral", m.collateral ? `${esc(m.collateralSymbol)} ${addr(m.chainId, m.collateral.address)}` : "pooled across the protocol's collateral set"],
    ["Loan to value limit (LLTV)", m.lltv ? pct(m.lltv, 1) : "—"],
    ["Liquidation bonus", m.liquidationBonus != null ? pct(m.liquidationBonus, 2) : "—"],
    ["Reserve factor / fee", m.reserveFactor != null ? pct(m.reserveFactor, 1) : "—"],
    ["Oracle", addr(m.chainId, m.oracle)],
    ["Interest rate model", addr(m.chainId, m.irm)],
    ["Supply cap / borrow cap", m.caps ? `${m.caps.supplyCap ?? "none"} / ${m.caps.borrowCap ?? "none"}` : "none reported"],
    ["Status", m.degenerate ? `flagged: ${esc(m.degenerateReason ?? "")}` : [f.active === false ? "inactive" : "active", f.frozen ? "frozen" : null, f.borrowingEnabled === false ? "borrowing off" : null].filter(Boolean).join(", ") || "active"],
    ["Read at block", m.blockNumber ? m.blockNumber.toLocaleString() : "—"],
    ["Market id", `<span class="mono">${esc(m.marketId ?? m.id)}</span>`],
  ].map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join("");
  const chart = hist.length >= 2
    ? `<div class="legend"><span><i></i>supply APY</span><span><i class="b"></i>borrow APY</span></div><svg viewBox="0 0 600 120" preserveAspectRatio="none">${sparkline(hist, "sa", "")}${sparkline(hist, "ba", "b")}</svg><div class="note mono">${hist.length} daily points, ${hist[0].d} to ${hist.at(-1).d}</div>`
    : `<div class="note mono">${hist.length ? `History starts ${hist[0].d}. A chart appears once there are two or more daily snapshots.` : m.degenerate || (m.supplyUsd ?? 0) < 250000 ? "Markets under $250k supplied, and flagged markets, are not kept in history." : "No history recorded for this market yet."}</div>`;
  return [
    `<div class="crumb"><a href="#/">Overview</a><span>/</span><a href="#/protocol/${enc(m.protocol)}">${esc(m.protocolName)}</a><span>/</span><span>${esc(m.chain)}</span></div>`,
    `<h1 class="d-title">${esc(m.collateralSymbol ? `${m.collateralSymbol} / ${m.loanSymbol}` : m.loanSymbol)}</h1>`,
    `<p class="d-sub">${esc(m.marketName)}. ${m.kind === "isolated" ? "An isolated market: one loan asset against one collateral asset." : "A pooled reserve: lenders share one pool, borrowers post from the protocol's collateral set."}</p>`,
    tiles([
      { label: "Supplied", value: usd(m.supplyUsd), sub: "loan asset deposited" },
      { label: "Borrowed", value: usd(m.borrowUsd), sub: `${usd(m.availableUsd)} available` },
      { label: "Utilisation", value: pct(m.utilization, 1), sub: "borrowed over supplied" },
      { label: "Supply APY", value: apy(m.supplyApy), sub: "what lenders earn now" },
      { label: "Borrow APY", value: apy(m.borrowApy), sub: "what borrowers pay now" },
    ]),
    `<section class="section"><h2 class="section-title">Parameters</h2><dl class="kv">${kv}</dl></section>`,
    `<section class="section"><h2 class="section-title">Rate history</h2><div class="spark-wrap">${chart}</div></section>`,
    same.length ? `<section class="section"><h2 class="section-title">${esc(m.loanSymbol)} elsewhere</h2><p class="d-sub">Other venues lending the same asset, largest first.</p>${mini(same, { limit: 25 })}</section>` : "",
    pair.length ? `<section class="section"><h2 class="section-title">Same pair</h2>${mini(pair, { limit: 25 })}</section>` : "",
  ].join("");
}

async function routeDetail() {
  const home = $("view-home"), detail = $("view-detail");
  const m = location.hash.match(/^#\/(market|protocol|chain|asset)\/(.+)$/);
  if (!m) { home.hidden = false; detail.hidden = true; document.title = "Lending"; return; }
  const [, kind, raw] = m;
  const id = decodeURIComponent(raw);
  const rows = live();
  let html = "";
  if (kind === "market") html = await marketView(id);
  else if (kind === "protocol") {
    const rs = rows.filter((x) => x.protocol === id);
    html = rs.length ? entityView({ kind, title: rs[0].protocolName, sub: `Every ${rs[0].protocolName} market tracked, read from the contracts on ${new Set(rs.map((x) => x.chain)).size} chains.`, rows: rs, crumb: rs[0].protocolName }) : "";
  } else if (kind === "chain") {
    const rs = rows.filter((x) => String(x.chainId) === id);
    html = rs.length ? entityView({ kind, title: rs[0].chain, sub: `Lending markets on ${rs[0].chain} across ${new Set(rs.map((x) => x.protocol)).size} protocols.`, rows: rs, crumb: rs[0].chain }) : "";
  } else {
    const rs = rows.filter((x) => x.loanSymbol === id);
    html = rs.length ? entityView({ kind, title: id, sub: `Where ${id} can be lent, and what each venue pays.`, rows: rs, crumb: id }) : "";
  }
  detail.innerHTML = html || `<div class="crumb"><a href="#/">Overview</a></div><p class="error">Nothing found for that address.</p>`;
  home.hidden = true; detail.hidden = false;
  document.title = `${id.length > 40 ? id.slice(0, 18) + "…" : id} | Lending`;
  window.scrollTo(0, 0);
}
window.addEventListener("hashchange", () => { if (state.meta) route(); });


/* ---------- assets on home, directory pages, nav state ---------- */

function assetRows() {
  const g = new Map();
  for (const m of live()) { const x = g.get(m.loanSymbol) ?? []; x.push(m); g.set(m.loanSymbol, x); }
  return [...g.entries()].map(([sym, rs]) => {
    const rates = rs.filter((m) => m.supplyApy != null && (m.supplyUsd ?? 0) >= 1e6);
    const best = rates.sort((a, b) => b.supplyApy - a.supplyApy)[0];
    return { sym, rs, supply: sum(rs, "supplyUsd"), borrow: sum(rs, "borrowUsd"), protocols: new Set(rs.map((m) => m.protocol)).size, chains: new Set(rs.map((m) => m.chainId)).size, best };
  }).sort((a, b) => b.supply - a.supply);
}
function assetTable(rows) {
  return `<div class="table-wrap"><table class="grid"><thead><tr><th class="t-left">Asset</th><th class="t-num">Markets</th><th class="t-num">Protocols</th><th class="t-num">Chains</th><th class="t-num">Supplied</th><th class="t-num">Borrowed</th><th class="t-num">Best supply APY</th></tr></thead><tbody>${rows.map((a) => `<tr>
    <td class="t-left sym"><a class="row-link" href="#/asset/${enc(a.sym)}">${esc(a.sym)}</a></td><td>${a.rs.length}</td><td>${a.protocols}</td><td>${a.chains}</td><td>${usd(a.supply)}</td><td>${usd(a.borrow)}</td>
    <td>${a.best ? `${apy(a.best.supplyApy)} <span class="dim">on <a class="row-link" href="#/market/${enc(a.best.id)}">${esc(a.best.protocolName)}</a></span>` : '<span class="na">—</span>'}</td></tr>`).join("")}</tbody></table></div>`;
}
function renderAssetsHome() { $("assets").innerHTML = assetTable(assetRows().slice(0, 12)); }

function directoryView(kind) {
  const crumb = `<div class="crumb"><a href="#/">Overview</a><span>/</span><span>${kind}</span></div>`;
  if (kind === "assets") return `${crumb}<h1 class="d-title">Assets</h1><p class="d-sub">Every loan asset tracked, with where it is lent and the best rate on offer. Open one to compare venues.</p>${assetTable(assetRows())}`;
  const list = kind === "protocols" ? state.protocols : state.chains;
  const rows = list.map((x) => ({ href: kind === "protocols" ? `#/protocol/${enc(x.protocol)}` : `#/chain/${x.chainId}`, name: kind === "protocols" ? x.protocolName : x.chain, ...x }));
  return `${crumb}<h1 class="d-title">${kind === "protocols" ? "Protocols" : "Chains"}</h1><p class="d-sub">Open one for its markets, breakdowns and parameters.</p><div class="table-wrap"><table class="grid"><thead><tr><th class="t-left">Name</th><th class="t-num">Markets</th><th class="t-num">Supplied</th><th class="t-num">Borrowed</th></tr></thead><tbody>${rows.map((r) => `<tr><td class="t-left sym"><a class="row-link" href="${r.href}">${esc(r.name)}</a></td><td>${r.markets.toLocaleString()}</td><td>${usd(r.supplyUsd)}</td><td>${usd(r.borrowUsd)}</td></tr>`).join("")}</tbody></table></div>`;
}
async function route() {
  const m = location.hash.match(/^#\/(protocols|assets|chains)$/);
  document.querySelectorAll("#nav a").forEach((a) => a.classList.toggle("on", a.getAttribute("href") === (m ? location.hash : "") || (location.hash.startsWith("#/protocol/") && a.getAttribute("href") === "#/protocols") || (location.hash.startsWith("#/asset/") && a.getAttribute("href") === "#/assets") || (location.hash.startsWith("#/chain/") && a.getAttribute("href") === "#/chains")));
  if (m) { $("view-detail").innerHTML = directoryView(m[1]); $("view-home").hidden = true; $("view-detail").hidden = false; document.title = `${m[1]} | Lending`; window.scrollTo(0, 0); return; }
  return routeDetail();
}
