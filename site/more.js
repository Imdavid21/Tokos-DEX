/* Alerts, API page, collateral token grades and market stress. All computed in the browser from committed JSON. */
(() => {
  const R = window.Risk;
  const live = () => state.markets.filter((m) => !m.degenerate);
  const mlink = (m) => `<a class="row-link" href="#/market/${enc(m.id)}">${esc(m.loanSymbol)} / ${esc(m.collateralSymbol || "pooled")}</a> <span class="dim">${esc(m.protocolName)} ${esc(m.chain)}</span>`;
  const when = (t) => (typeof ago === "function" ? ago(t) : t);

  /* ---------- alerts ---------- */
  function alertsView() {
    const all = R.alerts(state);
    const sevName = ["", "Watch", "Warning", "Critical"];
    const kinds = [...new Set(all.map((a) => a.kind))];
    const rows = all.slice(0, 200).map((a) => `<tr data-kind="${esc(a.kind)}">
      <td class="t-left"><span class="grade ${a.sev === 3 ? "ds" : a.sev === 2 ? "sp" : "ig"}">${sevName[a.sev]}</span></td>
      <td class="t-left">${esc(a.kind)}</td>
      <td class="t-left">${a.m ? mlink(a.m) : esc(a.id)}</td>
      <td class="t-left dim">${esc(a.text)}</td>
      <td>${a.size ? usd(a.size) : ""}</td>
      <td class="t-left dim">${esc(when(a.at))}</td></tr>`).join("");
    return `<div class="crumb"><a href="#/">Earn</a><span>/</span><span>Alerts</span></div>
    <h1 class="d-title">Alerts</h1>
    <p class="d-sub">Rating changes in the last 14 days, and live conditions that matter to a lender: very high utilization, thin exit cash and distressed grades. Computed from the latest snapshot, markets above $10M supplied for conditions. There is no push delivery; the same rating changes are in <a class="row-link" href="data/latest/actions.atom">the Atom feed</a>.</p>
    <div class="chips" id="alert-kinds" style="margin-bottom:14px"><button class="chip on" data-k="">All ${all.length}</button>${kinds.map((k) => `<button class="chip" data-k="${esc(k)}">${esc(k)} ${all.filter((a) => a.kind === k).length}</button>`).join("")}</div>
    ${all.length ? `<div class="table-wrap"><table class="grid" id="alert-table"><thead><tr><th class="t-left">Level</th><th class="t-left">Type</th><th class="t-left">Market</th><th class="t-left">Detail</th><th class="t-num">Supplied</th><th class="t-left">When</th></tr></thead><tbody>${rows}</tbody></table></div>` : `<p class="empty"><b>Nothing to flag</b><span>No rating changes in 14 days and no market above the thresholds.</span></p>`}`;
  }
  function wireAlerts() {
    const box = document.getElementById("alert-kinds");
    if (!box) return;
    box.addEventListener("click", (e) => {
      const b = e.target.closest("button"); if (!b) return;
      box.querySelectorAll(".chip").forEach((c) => c.classList.toggle("on", c === b));
      document.querySelectorAll("#alert-table tbody tr").forEach((tr) => { tr.hidden = !!b.dataset.k && tr.dataset.kind !== b.dataset.k; });
    });
  }

  /* ---------- api page, field tables read from the live files ---------- */
  const FILES = [
    ["data/latest/markets.json", "markets", "Every market with rates, balances and parameters"],
    ["data/latest/ratings.json", "ratings", "Grade, PSL range, drivers and every input per market"],
    ["data/latest/vaults.json", null, "Vaults with holdings, grade, curator and timelock"],
    ["data/latest/actions.json", "actions", "Rating changes, newest last"],
    ["data/latest/calibration.json", null, "Published calibration of the grades"],
    ["data/latest/protocols.json", "protocols", "Totals per protocol"],
    ["data/latest/chains.json", "chains", "Totals per chain"],
    ["data/meta.json", null, "Run status and filters applied"],
  ];
  const sample = (v) => { const s = typeof v === "object" && v !== null ? (Array.isArray(v) ? `array of ${v.length}` : "object") : String(v); return s.length > 48 ? s.slice(0, 45) + "…" : s; };
  async function apiView() {
    const base = location.origin + location.pathname.replace(/\/$/, "");
    const blocks = await Promise.all(FILES.map(async ([p, key, d]) => {
      let fields = "";
      try {
        const j = await (await fetch(p, { cache: "no-store" })).json();
        const arr = key ? j[key] : Array.isArray(j) ? j : null;
        const first = arr?.[0] ?? (key ? null : j);
        if (first && typeof first === "object") fields = Object.entries(first).map(([k, v]) => `<tr><td class="t-left mono">${esc(k)}</td><td class="t-left dim">${esc(sample(v))}</td></tr>`).join("");
      } catch { /* file missing */ }
      return `<section class="section"><h2 class="section-title"><a class="row-link" href="${p}">${p}</a></h2><p class="d-sub">${esc(d)}</p>
        ${fields ? `<details class="inputs"><summary class="sub-title">Fields of the first record</summary><div class="table-wrap"><table class="grid"><thead><tr><th class="t-left">Field</th><th class="t-left">Example</th></tr></thead><tbody>${fields}</tbody></table></div></details>` : ""}</section>`;
    }));
    return `<div class="crumb"><a href="#/">Earn</a><span>/</span><span>API</span></div>
    <h1 class="d-title">Open data and embeds</h1>
    <p class="d-sub">No key, no signup, no rate limit we enforce. Files refresh every hour, cross origin reads are allowed, and the repository is the source of truth. Free to use with credit.</p>
    <section class="section"><h2 class="section-title">Quick start</h2>
      <pre class="code">curl -s ${esc(base)}/data/latest/ratings.json | jq '.ratings[] | select(.grade=="AA") | {id, psl}'</pre>
      <pre class="code">const r = await fetch("${esc(base)}/data/latest/ratings.json").then((x) => x.json());</pre></section>
    <section class="section"><h2 class="section-title">Grade badge</h2>
      <p class="d-sub">Paste this where a market or vault is listed. It reads the same public file, shows the grade, PSL and a link back, and updates by itself. Use the id from the market page URL.</p>
      <pre class="code">&lt;span data-indenture="${esc(live().find((m) => m.grade && m.grade !== "NR")?.id ?? "market-id")}"&gt;&lt;/span&gt;
&lt;script async src="${esc(base)}/embed.js"&gt;&lt;/script&gt;</pre>
      <p class="d-sub">Preview</p><div id="badge-demo"><span data-indenture="${esc(live().find((m) => m.grade && m.grade !== "NR")?.id ?? "")}"></span></div></section>
    <section class="section"><h2 class="section-title">Notes</h2>
      <ul class="prose"><li>PSL is the modeled chance of losing more than 1% of principal within a year. Grades map PSL to a letter using the scale in ratings.json.</li>
      <li>A field that is null was not available. We leave it blank instead of filling it in.</li>
      <li>Morpho rates are also fetched live in the page; the files hold the hourly snapshot.</li>
      <li>History: one ndjson file per month under data/history.</li></ul></section>
    ${blocks.join("")}`;
  }
  async function wireApi() { if (window.IndentureBadge) window.IndentureBadge.run(); }

  /* ---------- collateral token grades on the ratings page ---------- */
  function tokenSection() {
    const scale = state.ratingsFile?.scale ?? [];
    const toGrade = (p) => { for (const s of scale) if (s.maxPsl == null || p <= s.maxPsl) return s.grade; return "D"; };
    const g = new Map();
    for (const m of live()) {
      if (m.kind !== "isolated" || !m.collateralSymbol || !m.grade || m.grade === "NR") continue;
      const r = state.rating.get(m.id); if (!r || r.psl == null || !(m.supplyUsd > 0)) continue;
      const x = g.get(m.collateralSymbol) ?? { sym: m.collateralSymbol, w: 0, wp: 0, n: 0, worst: null };
      x.w += m.supplyUsd; x.wp += m.supplyUsd * r.psl; x.n += 1; x.worst = Math.max(x.worst ?? 0, r.psl);
      g.set(m.collateralSymbol, x);
    }
    const rows = [...g.values()].filter((x) => x.n >= 2 && x.w >= 5e6).map((x) => ({ ...x, psl: x.wp / x.w })).sort((a, b) => b.w - a.w).slice(0, 40);
    if (!rows.length) return "";
    return `<section class="section" id="token-grades"><h2 class="section-title">Collateral tokens</h2>
      <p class="d-sub">Supply weighted PSL of the graded markets that accept each token as collateral, with at least two markets and $5M supplied. This summarizes our market grades; it is not a separate rating of the token itself.</p>
      <div class="table-wrap"><table class="grid"><thead><tr><th class="t-left">Token</th><th class="t-left">Grade</th><th class="t-num">Weighted PSL</th><th class="t-num">Worst market PSL</th><th class="t-num">Markets</th><th class="t-num">Supplied</th></tr></thead><tbody>
      ${rows.map((x) => `<tr><td class="t-left sym">${esc(x.sym)}</td><td class="t-left"><span class="grade ${["AAA", "AA", "A", "BBB"].includes(toGrade(x.psl)) ? "ig" : ["BB", "B"].includes(toGrade(x.psl)) ? "sp" : "ds"}">${toGrade(x.psl)}</span></td><td>${(x.psl * 100).toFixed(2)}%</td><td>${(x.worst * 100).toFixed(2)}%</td><td>${x.n}</td><td>${usd(x.w)}</td></tr>`).join("")}
      </tbody></table></div></section>`;
  }

  /* ---------- stress card on isolated market pages ---------- */
  function marketStressHtml(m) {
    if (m.kind !== "isolated" || m.degenerate) return "";
    const rows = R.DROPS.map((d) => { const s = R.marketStress(m, d); return s ? `<tr><td class="t-left">Collateral down ${Math.round(d * 100)}%</td><td>${usd(s.bad)}</td><td>${(s.supplyShare * 100).toFixed(1)}%</td></tr>` : ""; }).join("");
    if (!rows) return "";
    const cash = m.availableUsd != null && m.supplyUsd ? `<p class="d-sub">Idle cash today is ${usd(m.availableUsd)}, ${((m.availableUsd / m.supplyUsd) * 100).toFixed(1)}% of supply, which is the most that can be withdrawn right now.</p>` : "";
    return `<section class="section" id="stress-est"><h2 class="section-title">Stress estimate</h2>
      <p class="d-sub">Bad debt if the collateral falls and nothing is liquidated, with every borrower at the ${((m.lltv ?? 0) * 100).toFixed(0)}% liquidation LTV. A ceiling, so real losses are lower. The last column is the share of supply lost.</p>
      <div class="table-wrap"><table class="grid"><thead><tr><th class="t-left">Scenario</th><th class="t-num">Bad debt</th><th class="t-num">Share of supply</th></tr></thead><tbody>${rows}</tbody></table></div>${cash}</section>`;
  }

  /* ---------- wiring ---------- */
  PAGES.alerts = { title: "Alerts", view: alertsView, wire: wireAlerts };
  PAGES.api = { title: "API", view: () => `<p class="d-sub">Loading…</p>`, wire: async () => { const h = await apiView(); const el = document.getElementById("view-detail"); if (location.hash.startsWith("#/api")) { el.innerHTML = h; await wireApi(); } } };

  const _setNav = setNav;
  setNav = function () {
    _setNav();
    const h = (location.hash || "#/").split("?")[0];
    if (/^#\/(alerts|api)/.test(h)) document.querySelectorAll("#nav a").forEach((a) => a.classList.toggle("on", a.getAttribute("href") === h));
  };

  const _route = route;
  route = async function () {
    await _route();
    const h = location.hash;
    const mm = h.match(/^#\/market\/([^?]+)/);
    if (mm && !document.getElementById("stress-est")) {
      const m = state.markets.find((x) => x.id === decodeURIComponent(mm[1]));
      if (m) document.getElementById("view-detail").insertAdjacentHTML("beforeend", marketStressHtml(m));
    }
    if (/^#\/ratings/.test(h) && !document.getElementById("token-grades")) {
      document.getElementById("view-detail").insertAdjacentHTML("beforeend", tokenSection());
    }
  };
})();
