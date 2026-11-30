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
        <td class="t-left sym">${esc(p.protocolName)}</td>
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
          <td class="t-left sym">${esc(c.chain)}</td>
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
        <td class="t-left sym">${esc(m.loanSymbol)}${m.degenerate ? ' <span class="tag flag">flagged</span>' : ""}</td>
        <td class="t-left dim">${m.collateralSymbol ? esc(m.collateralSymbol) : '<span class="na">pooled</span>'}</td>
        <td class="t-left dim">${esc(m.marketName)}</td>
        <td class="t-left dim">${esc(m.chain)}</td>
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
load().catch((e) => {
  console.error(e);
  $("markets-body").innerHTML = `<tr><td colspan="10" class="t-left error">Could not load the data files: ${esc(e.message)}</td></tr>`;
  $("topbar-meta").textContent = "data unavailable";
});
