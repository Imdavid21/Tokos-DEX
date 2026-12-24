/* PQAI, the views shared by the page build (Node) and the browser. Data in, HTML string out. Nothing here touches the DOM.
   Three rules hold the site together.
   1. One picture, the ladder, at every scale. Names stand on their stage.
   2. Solid means a public document stands behind it. Hollow means a default: nothing public was found.
   3. The only colour is a grade that rests on evidence, and it always carries its letter. */
(function (root, make) {
  const V = make();
  if (typeof module === "object" && module.exports) module.exports = V;
  else root.PQ = V;
})(typeof self !== "undefined" ? self : globalThis, function () {
  "use strict";

  /* Text helpers */
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const int = (n) => Number(n).toLocaleString("en-US");
  const usd = (v) => (!v ? "" : v >= 1e12 ? `$${(v / 1e12).toFixed(2)}T` : v >= 1e9 ? `$${(v / 1e9).toFixed(1)}B` : v >= 1e6 ? `$${(v / 1e6).toFixed(1)}M` : `$${int(Math.round(v))}`);
  const pct = (v) => `${(v * 100).toFixed(1)}%`;
  const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const date = (iso, year = true) => { const [y, m, d] = String(iso).slice(0, 10).split("-").map(Number); return d ? `${d} ${MONTHS[m - 1]}${year ? ` ${y}` : ""}` : m ? `${MONTHS[m - 1]}${year ? ` ${y}` : ""}` : String(y); };
  const when = (iso, year = true) => `<time datetime="${esc(String(iso).slice(0, 10))}">${date(iso, year)}</time>`;
  const list = (a, and = "and") => (a.length < 2 ? a.join("") : `${a.slice(0, -1).join(", ")} ${and} ${a[a.length - 1]}`);
  const lower = (s) => s.charAt(0).toLowerCase() + s.slice(1);
  const nb = (s) => s.replace(/post-quantum/g, '<span class="nb">post-quantum</span>');
  const sum = (a) => a.reduce((x, y) => x + y, 0);
  const plural = (n, one, many) => `${int(n)} ${n === 1 ? one : many ?? `${one}s`}`;

  /* The words of the ladder */
  const STAGE = ["Nothing public found", "A plan is public", "Testnet or pilot", "Live for some use", "Default for everyone", "No old keys accepted"];
  const NEED = {
    chain: [null, "a draft proposal or a published plan", "a public testnet, or a specification the network has accepted", "a post-quantum signature people can opt into on mainnet", "post-quantum signatures as the default for every account", "no other signature accepted any more"],
    inst: [null, "a published plan, roadmap or committed programme", "a pilot or a limited deployment", "post-quantum cryptography in production for some systems", "post-quantum cryptography as the default for new systems", "the old algorithms retired"],
  };
  const FOLLOWS = { asset: 1, perp_dex: 1 };
  const INST = { bank: 1, payments: 1, market_infra: 1, central_bank: 1, crypto_firm: 1 };
  const kindOf = (s) => (INST[s] ? "inst" : "chain");
  const ORDER = ["chain", "bank", "payments", "market_infra", "central_bank", "crypto_firm", "asset", "perp_dex"];
  const LABEL = { chain: "Blockchains", asset: "Stablecoins", perp_dex: "Perp DEXs", bank: "Banks", payments: "Payments", market_infra: "Market infrastructure", central_bank: "Central banks", crypto_firm: "Crypto firms" };
  const ONE = { chain: "blockchain", asset: "stablecoin", perp_dex: "perp DEX", bank: "bank", payments: "payment firm", market_infra: "market operator", central_bank: "central bank", crypto_firm: "crypto firm" };
  const MANY = { chain: "blockchains", asset: "stablecoins", perp_dex: "perp DEXs", bank: "banks", payments: "payment firms", market_infra: "market operators", central_bank: "central banks", crypto_firm: "crypto firms" };
  const EVS = ["own", "report", "stack", "follow", "default"];
  const EVID = { own: "Own document", report: "Secondary report", stack: "Plan of its stack", follow: "Follows its chain", default: "None found" };
  const VKIND = { tvl: "TVL", cap: "market cap", supply: "supply", equity: "market cap", oi: "open interest" };

  /* Rows: what a ladder or a list needs to draw one name. The browser gets them packed as arrays in /data/names.json. */
  const COLS = ["id", "name", "symbol", "sector", "country", "grade", "loss", "stage", "ev", "value", "kind", "live", "logo", "checked", "headline", "aka", "doc"];
  const pack = (rows) => rows.map((r) => { const a = COLS.map((k) => (k === "sector" ? ORDER.indexOf(r.sector) : k === "ev" ? EVS.indexOf(r.ev) : k === "logo" ? (r.logo ? 1 : 0) : r[k] ?? 0)); while (a.length && a[a.length - 1] === 0) a.pop(); return a; });
  const unpack = (rows) => rows.map((a) => { const r = {}; COLS.forEach((k, i) => { r[k] = a[i] || null; }); r.sector = ORDER[a[3] ?? 0]; r.ev = EVS[a[8] ?? 0]; r.stage = a[7] ?? 0; r.loss = a[6] ?? 0; return r; });
  const solid = (r) => r.ev !== "default";
  const byValue = (a, b) => (b.value || 0) - (a.value || 0) || a.name.localeCompare(b.name);
  const href = (r) => `/e/${encodeURIComponent(r.id)}`;

  /* The loss model, qel-v0.4, mirrored from packages/qel so the page can draw it. Grades shown come from the data file. */
  const model = (() => {
    const erf = (x) => { const a = Math.abs(x), t = 1 / (1 + 0.3275911 * a), y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-a * a); return x < 0 ? -y : y; };
    const pdf = (t, m, s) => (t <= 0 ? 0 : Math.exp(-((Math.log(t) - Math.log(m)) ** 2) / (2 * s * s)) / (t * s * Math.sqrt(2 * Math.PI)));
    const cdf = (t, m, s) => (t <= 0 ? 0 : 0.5 * (1 + erf(Math.log(t / m) / (s * Math.SQRT2))));
    const exposed = (t, p) => (t <= p.availYears ? p.e0 : p.dormant + (p.e0 - p.dormant) * Math.pow(2, -(t - p.availYears) / p.halfLifeYears));
    const loss = (p, m, s, a = 0, b = 150) => { const n = Math.max(40, Math.round((b - a) / 0.025)), d = (b - a) / n; let q = 0; for (let i = 0; i < n; i++) { const t = a + (i + 0.5) * d; q += exposed(t, p) * pdf(t, m, s) * d; } return q; };
    /* The odds, and the loss, that fall in each calendar year. A holds { ref, sigma }. */
    const years = (A, med, p, from, to) => { const o = []; for (let y = from; y <= to; y++) { const a = Math.max(0, y - A.ref), b = y + 1 - A.ref; o.push({ y, by: cdf(b, med, A.sigma), chance: cdf(b, med, A.sigma) - cdf(a, med, A.sigma), loss: p ? loss(p, med, A.sigma, a, b) : 0, exposed: p ? exposed((a + b) / 2, p) : 0 }); } return o; };
    const grade = (q) => { const B = [0, 0.01, 0.05, 0.15, 0.35, 1]; for (let i = 0; i < 5; i++) if (q < B[i + 1] || i === 4) return "ABCDE"[i] + Math.min(3, 1 + Math.floor(((q - B[i]) / (B[i + 1] - B[i])) * 3)); };
    return { erf, pdf, cdf, exposed, loss, years, grade };
  })();

  /* Marks */
  const logo = (r, cls = "") => (r.logo
    ? `<img class="lg${cls}" src="/logos/${esc(r.id)}.webp" alt="" width="48" height="48" loading="lazy" decoding="async">`
    : `<span class="lg mono${cls}" aria-hidden="true">${esc(r.name.replace(/[^\p{L}\p{N}]/gu, "").charAt(0).toUpperCase() || "?")}</span>`);
  const mark = (r) => (solid(r) ? logo(r) : '<i class="ring" aria-hidden="true"></i>');
  const tone = (g) => (/^[AB]/.test(g) ? "ok" : /^C/.test(g) ? "mid" : "bad");
  const grade = (r) => `<b class="g ${solid(r) ? tone(r.grade) : "def"}">${esc(r.grade)}</b>`;
  /* The ladder as a glyph: the same stair, small enough for a table row. */
  const mini = (s, isSolid = true) => {
    const X = (i) => 2 + i * 9, Y = (i) => +(21 - i * 3.4).toFixed(1);
    const stair = (a, b) => { let d = `M${X(a)} ${Y(a)}h9`; for (let i = a + 1; i <= b; i++) d += `V${Y(i)}h9`; return d; };
    return `<svg class="mini" viewBox="0 0 58 24" width="58" height="24" aria-hidden="true"><path class="m0" d="${stair(0, 5)}"/><path class="m1" d="${stair(0, s)}"/><circle class="${isSolid ? "mk" : "mh"}" cx="${X(s) + 4.5}" cy="${(Y(s) - 4.4).toFixed(1)}" r="3.1"/></svg>`;
  };
  const vt = (r) => ` style="--vt:n-${esc(r.id)}"`;

  /* Find a name */
  const LENS = '<svg viewBox="0 0 20 20" width="22" height="22" aria-hidden="true"><circle cx="8.5" cy="8.5" r="6"/><path d="M13 13l5.5 5.5"/></svg>';
  const find = (id, hint = "Find your bank, coin or chain") => `<form class="find" role="search" action="/api/v1/search" data-search autocomplete="off"><label for="${id}">Find a bank, coin, wallet or chain</label><div class="fl">${LENS}<input id="${id}" name="q" type="text" role="combobox" aria-expanded="false" aria-controls="${id}-r" aria-autocomplete="list" placeholder="${hint}" spellcheck="false" autocapitalize="off" enterkeyhint="go"><kbd>/</kbd></div><ul class="res" id="${id}-r" role="listbox" aria-label="Matching names" hidden></ul></form>`;
  const results = (hits, id) => hits.map((r, i) => `<li role="option" id="${id}-o${i}" aria-selected="${i === 0}"><a href="${href(r)}" tabindex="-1">${mark(r)}<span class="rn">${esc(r.name)}<small>${esc(LABEL[r.sector])}${r.country ? `, ${esc(r.country)}` : ""}</small></span><span class="rs">${solid(r) ? `Stage ${r.stage}` : "Default"}</span><b>${esc(r.grade)}</b></a></li>`).join("") || '<li class="nores">No name matches. Try a symbol or a shorter word.</li>';
  const rank = (rows, q, n = 7) => {
    q = q.trim().toLowerCase(); if (!q) return [];
    const words = (s) => s.split(/[\s(,.&/-]+/);
    const score = (r) => {
      const all = [r.name, ...(r.aka || [])].map((s) => s.toLowerCase()), y = (r.symbol || "").toLowerCase();
      if (y === q || r.id === q || all.includes(q)) return 0;
      if (all.some((s) => s.startsWith(q))) return 1;
      if (y.startsWith(q) || r.id.startsWith(q)) return 2;
      if (all.some((s) => words(s).some((w) => w.startsWith(q)))) return 3;
      if (all.some((s) => s.includes(q))) return 4;
      return (r.country || "").toLowerCase().startsWith(q) ? 5 : 9;
    };
    return rows.map((r) => [score(r), r]).filter((x) => x[0] < 9).sort((a, b) => a[0] - b[0] || solid(b[1]) - solid(a[1]) || byValue(a[1], b[1])).slice(0, n).map((x) => x[1]);
  };

  /* The ladder. rows: the names to place. o.all: every entity, for the crowd. o.sector: one sector. o.copy: HTML in the notch. */
  const size = (n) => (n <= 3 ? 1 : n <= 9 ? 2 : n <= 15 ? 3 : n <= 26 ? 4 : n <= 60 ? 5 : 6);
  const followText = (f) => { const a = f.filter((r) => r.sector === "asset").length, p = f.length - a; return `${list([a ? plural(a, "stablecoin") : "", p ? plural(p, "perp DEX", "perp DEXs") : ""].filter(Boolean))} that ${f.length === 1 ? "follows its" : "follow their"} chain`; };
  const ladder = (rows, o = {}) => {
    const all = o.all || rows, sector = o.sector || "";
    const step = (s) => {
      const here = rows.filter((r) => r.stage === s).sort(byValue), ev = here.filter(solid);
      const own = sector ? ev : ev.filter((r) => !FOLLOWS[r.sector]), fol = sector ? [] : ev.filter((r) => FOLLOWS[r.sector]);
      const names = own.map((r) => `<a class="nm" href="${href(r)}" data-id="${esc(r.id)}"${vt(r)}>${logo(r)}<span>${esc(r.name)}</span></a>`).join(" ");
      const more = own.length > 15 ? `<a class="more" href="#stage-${s}">and ${int(own.length - 10)} more</a>` : "";
      const tail = fol.length ? `<span class="fol"><span class="fd" aria-hidden="true" style="--c:${Math.ceil(fol.length / Math.ceil(fol.length / 60))}">${fol.map((r) => `<i data-id="${esc(r.id)}"></i>`).join("")}</span> <span class="fn">${followText(fol)}</span></span>` : "";
      const said = s === 0 && own.length ? '<span class="fn">read, and no plan of its own yet</span>' : "";
      return `<li class="st s${s}${here.length ? "" : " none"}" style="--i:${s}"><h3 class="lab"><b>${s}</b> <span>${STAGE[s]}</span></h3>
<div class="on n${size(own.length)}">${here.length ? "" : '<span class="vh">Nobody.</span>'}${names}${said}${more}${tail}</div> <span class="ct">${int(here.length)}</span>${s === 0 ? crowd(all, sector) : ""}</li>`;
    };
    return `<div class="lad" data-sector="${sector}">${o.copy || ""}<ol class="steps" reversed start="5" aria-label="Names by stage">${[5, 4, 3, 2, 1, 0].map(step).join("\n")}</ol></div>`;
  };
  /* One hollow ring per default, grouped by sector. The names under the ground line open the sector pages. */
  const crowd = (all, sector) => {
    const S = ORDER.map((s) => ({ s, d: all.filter((r) => r.sector === s && !solid(r)).length, n: all.filter((r) => r.sector === s).length }));
    const shown = sector ? S.find((x) => x.s === sector).d : sum(S.map((x) => x.d));
    return `<p class="cr">${plural(shown, "ring")}, one per default${sector ? ` among ${MANY[sector]}` : ""}. Nothing public was found for them. That is not a finding that no programme exists.</p>
<div class="crowd" role="group" aria-label="Sectors" style="grid-template-columns:${S.map((x) => `minmax(max-content,${Math.max(8, x.d)}fr)`).join(" ")}"><a class="cn all" href="/"${sector ? "" : ' aria-current="page"'}>Everyone</a>${S.map((x) => `<div class="cl${sector && sector !== x.s ? " off" : ""}"><span class="rg" data-s="${x.s}" aria-hidden="true">${"<i></i>".repeat(x.d)}</span><a class="cn" href="/s/${x.s}"${sector === x.s ? ' aria-current="page"' : ""}>${LABEL[x.s]} <small>${int(x.n)}</small></a></div>`).join("")}</div>`;
  };

  /* The list. st: { sector, ev, sort, country, open } */
  const where = (r) => [r.sector && !FOLLOWS[r.sector] && INST[r.sector] ? r.country : null, r.symbol].filter(Boolean)[0] || "";
  const said = (r) => (r.headline ? esc(r.headline) : !solid(r) ? (r.checked ? `Checked ${date(r.checked)}, nothing public found` : "Nothing public found so far") : r.ev === "follow" ? `Stands on a chain at stage ${r.stage}` : `${STAGE[r.stage]}${r.ev === "report" ? ", by a secondary report" : ""}`);
  const row = (r, o = {}) => `<tr${solid(r) ? "" : ' class="df"'}${o.hide ? " data-x" : ""}><th scope="row"><a href="${href(r)}">${mark(r)}<span>${esc(r.name)}<small>${esc([o.sector ? "" : LABEL[r.sector], where(r)].filter(Boolean).join(", "))}</small></span></a></th><td class="c-w">${said(r)}${r.doc ? ` <a class="doc" href="${esc(r.doc[0])}" rel="noopener">${esc(r.doc[1])}</a>` : ""}</td><td class="c-g">${grade(r)}${solid(r) ? "" : " <small>default</small>"}</td><td class="c-l">${pct(r.loss)}</td><td class="c-v">${usd(r.value) || '<span class="na">Not listed</span>'}${r.value && r.kind ? ` <small>${VKIND[r.kind] ?? r.kind}</small>` : ""}</td></tr>`;
  const HEADROW = '<thead><tr><th scope="col">Name</th><th scope="col" class="c-w">What is public</th><th scope="col" class="c-g">Grade</th><th scope="col" class="c-l">Expected loss</th><th scope="col" class="c-v">Value</th></tr></thead>';
  const own = (r) => solid(r) && r.ev !== "follow";
  const SHOW = { own: ["Own evidence", own], follow: ["Follows its chain", (r) => r.ev === "follow"], default: ["Defaults", (r) => !solid(r)], all: ["All", () => true] };
  const listPool = (rows, st) => rows.filter((r) => (!st.sector || r.sector === st.sector) && (!st.country || r.country === st.country));
  const listing = (rows, st) => {
    const pool = listPool(rows, st), set = pool.filter(SHOW[st.ev][1]), rowOpt = (hide) => ({ sector: st.sector, hide }), small = st.ev === "own" ? 8 : 12;
    const more = (n, key, what) => `<tr class="mr"><td colspan="5"><button type="button" data-open="${key}">Show the other ${int(n)}${what}</button></td></tr>`;
    if (st.sort !== "stage") {
      const g = set.slice().sort(st.sort === "value" ? byValue : (a, b) => a.loss - b.loss || byValue(a, b)), cap = st.open?.flat ? 1e9 : 30;
      return `<table class="tb">${HEADROW}<tbody>${g.map((r, i) => row(r, rowOpt(i >= cap))).join("")}${g.length > cap ? more(g.length - cap, "flat", "") : ""}</tbody></table>`;
    }
    let body = "";
    for (let s = 5; s >= 0; s--) {
      const g = set.filter((r) => r.stage === s).sort((a, b) => solid(b) - solid(a) || a.loss - b.loss || byValue(a, b)), k = g.filter(solid).length;
      if (!g.length) continue;
      const cap = st.open?.[s] ? 1e9 : s === 0 ? Math.max(k, small) : small, live = g.find((r) => r.live)?.live;
      body += `<tbody id="stage-${s}"><tr class="gh"><th colspan="5" scope="rowgroup">${mini(s, k > 0)}<b>${s}</b> ${STAGE[s]} <small>${plural(g.length, "name")}${s > 0 && s < 3 && live ? `, a path live in ${live} at the pace the model assumes` : ""}</small></th></tr>${g.map((r, i) => row(r, rowOpt(i >= cap))).join("")}${g.length > cap ? more(g.length - cap, s, ` at stage ${s}`) : ""}</tbody>`;
    }
    return `<table class="tb">${HEADROW}${body || '<tbody><tr><td colspan="5">No name matches.</td></tr></tbody>'}</table>`;
  };
  const listTitle = (rows, st) => {
    const n = listPool(rows, st).filter(SHOW[st.ev][1]).length, who = st.sector ? (n === 1 ? ONE[st.sector] : MANY[st.sector]) : n === 1 ? "name" : "names", at = st.country ? ` in ${st.country}` : "";
    return st.ev === "own" ? `${int(n)} ${who}${at} with public evidence of ${n === 1 ? "its" : "their"} own` : st.ev === "default" ? `${int(n)} ${who}${at} held at the default` : st.ev === "follow" ? `${int(n)} ${who}${at} that follow the chain they live on` : `All ${int(n)} ${who}${at}, by ${st.sort === "stage" ? "stage" : st.sort === "loss" ? "expected loss" : "value"}`;
  };
  const listHTML = (rows, st) => {
    const pool = listPool(rows, st), cs = st.sector && INST[st.sector] ? Object.entries(rows.filter((r) => r.sector === st.sector && r.country).reduce((m, r) => { m[r.country] = (m[r.country] || 0) + 1; return m; }, {})).sort((a, b) => a[0].localeCompare(b[0])) : [];
    const opt = (k, v, t, n) => `<button type="button" data-${k}="${v}" aria-pressed="${st[k] === v}">${t}${n == null ? "" : ` <small>${int(n)}</small>`}</button>`;
    const shows = Object.entries(SHOW).map(([k, [t, f]]) => [k, t, pool.filter(f).length]).filter(([k, , n]) => n || k === "all");
    return `<h2>${esc(listTitle(rows, st))}</h2>
<div class="ctl"><div class="seg" role="group" aria-label="Which names"><span>Show</span>${shows.map(([k, t, n]) => opt("ev", k, t, n)).join("")}</div><div class="seg" role="group" aria-label="Order"><span>Order by</span>${opt("sort", "stage", "Stage")}${opt("sort", "loss", "Expected loss")}${opt("sort", "value", "Value")}</div>${cs.length > 1 ? `<label class="sel"><span>Country</span><select data-country><option value="">Any</option>${cs.map(([c, n]) => `<option value="${esc(c)}"${st.country === c ? " selected" : ""}>${esc(c)}, ${n}</option>`).join("")}</select></label>` : ""}</div>
<div class="tw" data-by="${st.sort}">${listing(rows, st)}</div>`;
  };

  /* The chance that the machine exists by the end of each year, as a stair, with the dates already set under it. */
  const odds = (A, o = {}) => {
    const from = 2027, to = o.to || 2045, Y = model.years(A, A.baseline, null, from, to), key = new Set([2030, 2035, 2040]);
    const D = (o.dates || []).filter((d) => d.year >= from && d.year <= to);
    return `<figure class="odds" style="--n:${Y.length}"><figcaption><p class="lede">The chance that a quantum computer able to break today’s signatures exists by the end of each year, fitted to the Global Risk Institute 2025 expert survey.</p><p class="ro" aria-live="polite"></p></figcaption><ol class="stair" aria-label="Chance that a capable quantum computer exists by the end of each year">${Y.map((d, i) => { const v = d.by * 100, p = i ? Y[i - 1].by * 100 : 0; return `<li style="--h:${v.toFixed(2)};--p:${p.toFixed(2)}" data-t="By the end of ${d.y} the chance is ${v < 1 ? v.toFixed(1) : Math.round(v)}%."${key.has(d.y) ? ' class="key"' : ""}>${key.has(d.y) ? `<b>${Math.round(v)}%</b>` : ""}<span>${d.y}</span></li>`; }).join("")}</ol>
${D.length ? `<div class="dl"><h3>Dates already set</h3><ol style="--k:${D.length}">${D.map((d, i) => `<li style="--x:${d.year - from};--d:${D.length - 1 - i}"><b>${d.year}</b> <span>${esc(d.label)}</span></li>`).join("")}</ol></div>` : ""}
<details class="tbl"><summary>The same numbers as a table</summary><table><thead><tr><th scope="col">By the end of</th><th scope="col">Chance</th></tr></thead><tbody>${Y.map((d) => `<tr><td>${d.y}</td><td>${(d.by * 100).toFixed(1)}%</td></tr>`).join("")}</tbody></table></details></figure>`;
  };

  /* One name: the odds by year, and what would still be exposed. x: { params, loss, grades, live, solid }. */
  const exposure = (x, A, k = "baseline") => {
    const Y = model.years(A, A[k], x.params, 2027, 2050), top = Math.max(...Y.map((d) => d.chance)), peak = Y.find((d) => d.chance === top), g = x.grades[k];
    const cols = Y.map((d, i) => `<li style="--h:${((d.chance / top) * 100).toFixed(2)};--p:${i ? ((Y[i - 1].chance / top) * 100).toFixed(2) : 0};--l:${((d.loss / top) * 100).toFixed(2)}" data-t="${d.y}, ${(d.chance * 100).toFixed(1)}% chance of arrival, ${Math.round(d.exposed * 100)}% of value still exposed."${d.y % 5 === 0 ? ' class="key"' : ""}><i></i><span>${d.y}</span>${d === peak ? `<b>${(d.chance * 100).toFixed(1)}% in ${d.y}</b>` : ""}${d.y === x.live ? "<em>Path live, at the pace the model assumes</em>" : ""}</li>`).join("");
    const opt = (id, t) => `<button type="button" data-arr="${id}" aria-pressed="${k === id}">${t}, ${Math.floor(A.ref + A[id])}</button>`;
    return `<figure class="exp ${x.solid ? tone(g) : "def"}" style="--n:${Y.length}"><figcaption><p class="lede">Each column is the chance that the machine arrives in that year. The filled part is what would still be exposed then. Added up, the filled parts are the expected loss.</p>
<div class="seg" role="group" aria-label="Median arrival"><span>Median arrival</span>${opt("early", "Early")}${opt("baseline", "Baseline")}${opt("late", "Late")}</div><p class="ro" aria-live="polite">${pct(x.loss[k])} expected loss, grade ${esc(g)}${x.solid ? "" : " by default"}.</p></figcaption>
<ol class="stair" aria-label="Chance of arrival and value still exposed, by year">${cols}</ol>
<details class="tbl"><summary>The same numbers as a table</summary><table><thead><tr><th scope="col">Year</th><th scope="col">Chance of arrival</th><th scope="col">Still exposed</th><th scope="col">Loss</th></tr></thead><tbody>${Y.map((d) => `<tr><td>${d.y}</td><td>${(d.chance * 100).toFixed(1)}%</td><td>${Math.round(d.exposed * 100)}%</td><td>${(d.loss * 100).toFixed(2)}%</td></tr>`).join("")}</tbody></table></details></figure>`;
  };

  const tip = (r) => [r.name, solid(r) ? `${r.grade}, stage ${r.stage}` : `${r.grade} by default`, solid(r) ? `${pct(r.loss)} expected loss. ${EVID[r.ev]}.` : r.checked ? `Checked ${date(r.checked)}, nothing public found.` : "Nothing public found so far."];

  return { esc, int, usd, pct, date, when, list, lower, nb, sum, plural, STAGE, NEED, FOLLOWS, INST, ORDER, LABEL, ONE, MANY, EVS, EVID, VKIND, COLS, kindOf, pack, unpack, solid, own, byValue, href, model, logo, mark, tone, grade, mini, vt, find, results, rank, ladder, crowd, row, said, SHOW, listing, listTitle, listHTML, odds, exposure, tip };
});
