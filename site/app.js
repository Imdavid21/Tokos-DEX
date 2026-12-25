/* PQAI in the browser. Every page arrives as complete HTML, and this adds to it: the theme, finding a name, the names
   behind the rings, the list switches, chart readouts, filters, copying a citation and live figures on a page about one name.
   The names file is fetched only when one of these needs it. */
(function () {
  "use strict";
  const V = window.PQ, $ = (s, e = document) => e.querySelector(s), $$ = (s, e = document) => [...e.querySelectorAll(s)], on = (t, f, o) => document.addEventListener(t, f, o);
  const el = (t, text) => { const n = document.createElement(t); if (text != null) n.textContent = text; return n; };

  /* Names, once */
  let ROWS = null, BY = {}, asked = null;
  const names = () => (asked ||= fetch(document.documentElement.dataset.names || "/data/names.json").then((r) => { if (!r.ok) throw new Error(`names ${r.status}`); return r.json(); }).then((j) => { ROWS = V.unpack(j.rows); BY = Object.fromEntries(ROWS.map((r) => [r.id, r])); return ROWS; }).catch((e) => { asked = null; throw e; }));

  /* Theme */
  on("click", (e) => {
    if (!e.target.closest("[data-theme-toggle]")) return;
    const d = document.documentElement, t = d.dataset.theme === "light" ? "dark" : "light", m = $("meta[name=theme-color]");
    d.dataset.theme = t; if (m) m.content = t === "light" ? "#ffffff" : "#000000";
    try { localStorage.setItem("theme", t); } catch { /* private window */ }
  });

  /* One line of facts about a name, on hover and on focus */
  const tip = el("div"); tip.className = "tip"; tip.setAttribute("role", "status"); tip.hidden = true; document.body.append(tip);
  const showTip = (r, box) => {
    const [name, grade, text] = V.tip(r);
    tip.replaceChildren(el("b", name), el("span", grade), el("small", text)); tip.hidden = false;
    const w = tip.offsetWidth, h = tip.offsetHeight, x = Math.max(8, Math.min(innerWidth - w - 8, box.left + box.width / 2 - w / 2)), y = box.top - h - 8;
    tip.style.transform = `translate(${Math.round(x)}px,${Math.round(y < 8 ? box.bottom + 8 : y)}px)`;
  };
  let lit = null;
  const light = (n) => { if (lit === n) return; lit?.classList.remove("hot"); (lit = n)?.classList.add("hot"); };
  const drop = () => { tip.hidden = true; light(null); };
  const crowds = {}, crowd = (s) => (crowds[s] ||= ROWS.filter((r) => r.sector === s && !V.solid(r)).sort(V.byValue));
  /* Rings and dots carry no name of their own: a ring is known by its place in its sector's group. */
  const nameAt = (n) => { if (!ROWS || !n) return null; if (n.dataset.id) return BY[n.dataset.id]; const g = n.closest(".rg"); return g && n !== g ? crowd(g.dataset.s)[[...g.children].indexOf(n)] : null; };
  const spot = (t) => t.closest?.(".steps [data-id]") || (t.matches?.(".rg i") ? t : null);
  let over = null;
  on("pointerover", (e) => {
    if (e.pointerType === "touch") return;
    const n = (over = spot(e.target)); if (!n) return drop();
    names().then(() => { if (over !== n) return; const r = nameAt(n); if (r) { light(n); showTip(r, n.getBoundingClientRect()); } }).catch(() => {});
  });
  on("focusin", (e) => { const n = e.target.closest?.(".steps .nm[data-id]"); if (!n) return drop(); names().then(() => { if (document.activeElement === n) showTip(BY[n.dataset.id], n.getBoundingClientRect()); }).catch(() => {}); });
  addEventListener("scroll", drop, { passive: true });
  on("click", (e) => { const n = spot(e.target); if (!n || n.tagName !== "I") return; names().then(() => { const r = nameAt(n); if (r) location.href = V.href(r); }).catch(() => {}); });

  /* Find a name. The best match lights up on the ladder while you type. */
  const point = (r) => {
    $$(".hit").forEach((n) => n.classList.remove("hit")); if (!r) return;
    let n = $(`.steps [data-id="${CSS.escape(r.id)}"]`);
    if (!n && !V.solid(r)) n = $(`.rg[data-s="${r.sector}"]`)?.children[crowd(r.sector).findIndex((x) => x.id === r.id)];
    n?.classList.add("hit");
  };
  const bindFind = (f) => {
    const i = $("input", f), l = $(".res", f); let hits = [], at = 0;
    const mark = () => { $$("[role=option]", l).forEach((o, k) => o.setAttribute("aria-selected", k === at)); if (hits.length) i.setAttribute("aria-activedescendant", `${i.id}-o${at}`); else i.removeAttribute("aria-activedescendant"); point(hits[at]); };
    const draw = () => names().then((rows) => { hits = V.rank(rows, i.value); at = 0; const open = i.value.trim().length > 0 && f.contains(document.activeElement); l.innerHTML = open ? V.results(hits, i.id) : ""; l.hidden = !open; i.setAttribute("aria-expanded", open); mark(); }).catch(() => { l.innerHTML = '<li class="nores">The names did not load. Try again in a moment.</li>'; l.hidden = false; });
    i.addEventListener("input", draw);
    i.addEventListener("focus", () => { names().catch(() => {}); if (i.value) draw(); });
    i.addEventListener("keydown", (e) => {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") { if (!hits.length) return; e.preventDefault(); at = (at + (e.key === "ArrowDown" ? 1 : hits.length - 1)) % hits.length; mark(); }
      else if (e.key === "Escape" && i.value) { e.preventDefault(); e.stopPropagation(); i.value = ""; draw(); }
    });
    f.addEventListener("submit", (e) => { e.preventDefault(); names().then((rows) => { const r = hits[at] || V.rank(rows, i.value)[0]; if (r) location.href = V.href(r); }).catch(() => {}); });
    f.addEventListener("focusout", (e) => { if (!f.contains(e.relatedTarget)) { l.hidden = true; i.setAttribute("aria-expanded", false); if (ROWS) point(null); } });
    l.addEventListener("pointerover", (e) => { const o = e.target.closest("[role=option]"); if (o) { at = $$("[role=option]", l).indexOf(o); mark(); } });
  };
  $$("[data-search]").forEach(bindFind);
  let dlg = null;
  const openFind = () => {
    const q = $("#q"), b = q?.getBoundingClientRect();
    if (b && b.top > 0 && b.bottom < innerHeight) { q.focus(); q.select(); return; }
    if (!dlg) { dlg = el("dialog"); dlg.className = "fd-dlg"; dlg.setAttribute("aria-label", "Find a name"); dlg.innerHTML = `${V.find("dq")}<button type="button" class="x" data-close>Close</button>`; document.body.append(dlg); bindFind($("form", dlg)); dlg.addEventListener("click", (e) => { if (e.target === dlg || e.target.closest("[data-close]")) dlg.close(); }); }
    if (!dlg.open) dlg.showModal(); $("#dq").focus();
  };
  on("click", (e) => { if (e.target.closest("[data-find]")) openFind(); });
  on("keydown", (e) => { if (e.key === "/" && !e.ctrlKey && !e.metaKey && !e.altKey && !/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName)) { e.preventDefault(); openFind(); } });

  /* The list: which names, in which order, from which country. The address keeps the choice. */
  const box = $("#list");
  if (box) {
    const st = { sector: $(".lad")?.dataset.sector || "", ev: $("[data-ev][aria-pressed=true]", box)?.dataset.ev || "own", sort: "stage", country: "", open: {} }, first = st.ev, p = new URLSearchParams(location.search);
    const draw = (focus) => names().then((rows) => { box.innerHTML = V.listHTML(rows, st); if (focus) $(focus, box)?.focus({ preventScroll: true }); }).catch(() => {});
    const save = () => { const u = new URLSearchParams(); if (st.ev !== first) u.set("show", st.ev); if (st.sort !== "stage") u.set("by", st.sort); if (st.country) u.set("in", st.country); history.replaceState(null, "", location.pathname + (u.size ? `?${u}` : "") + location.hash); };
    if (V.SHOW[p.get("show")]) st.ev = p.get("show"); if (["loss", "value"].includes(p.get("by"))) st.sort = p.get("by"); if (p.get("in")) st.country = p.get("in");
    if (st.ev !== first || st.sort !== "stage" || st.country) draw();
    box.addEventListener("click", (e) => {
      const t = e.target.closest("[data-ev],[data-sort],[data-open]"); if (!t) return;
      const d = t.dataset;
      if (d.open) { const body = t.closest("tbody"); $$("[data-x]", body).forEach((r) => r.removeAttribute("data-x")); st.open[d.open] = true; const next = t.closest("tr").previousElementSibling; t.closest("tr").remove(); $("a", next)?.focus({ preventScroll: true }); return; }
      if (d.ev) st.ev = d.ev; else st.sort = d.sort;
      st.open = {}; save(); draw(d.ev ? `[data-ev=${d.ev}]` : `[data-sort=${d.sort}]`);
    });
    box.addEventListener("change", (e) => { if (!e.target.matches("[data-country]")) return; st.country = e.target.value; st.open = {}; save(); draw("[data-country]"); });
  }

  /* Charts say the year under the pointer, and go back to what they said before. */
  on("pointerover", (e) => { const li = e.target.closest?.(".stair li"); $$(".stair li.hot").forEach((x) => x !== li && x.classList.remove("hot")); const f = li?.closest("figure"), ro = f && $(".ro", f); $$("figure .ro").forEach((r) => { if (r !== ro && r.dataset.base != null) { r.textContent = r.dataset.base; delete r.dataset.base; } }); if (!ro) return; ro.dataset.base ??= ro.textContent; li.classList.add("hot"); ro.textContent = li.dataset.t; });
  const X = $("#x") && JSON.parse($("#x").textContent), xb = $("[data-exposure]");
  xb?.addEventListener("click", (e) => { const b = e.target.closest("[data-arr]"); if (!b) return; xb.innerHTML = V.exposure(X.x, X.A, b.dataset.arr); $(`[data-arr=${b.dataset.arr}]`, xb).focus({ preventScroll: true }); });

  /* Copy */
  on("click", async (e) => {
    const b = e.target.closest("[data-copy]"); if (!b) return;
    const t = $("[data-cite]", b.parentElement), was = (b.dataset.was ||= b.textContent);
    try { await navigator.clipboard.writeText(t.textContent); b.textContent = "Copied"; } catch { getSelection().selectAllChildren(t); b.textContent = "Selected, press copy"; }
    setTimeout(() => { b.textContent = was; }, 2200);
  });

  /* Roadmap: chains or infrastructure */
  $("#rmtabs")?.addEventListener("click", (e) => { const b = e.target.closest("[data-t]"); if (!b) return; $$("#rmtabs [data-t]").forEach((x) => x.setAttribute("aria-pressed", x === b)); $$("#rmbody .rows").forEach((x) => { x.hidden = x.dataset.tab !== b.dataset.t; }); });

  /* Roadmap: whose dates */
  $("#dtabs")?.addEventListener("click", (e) => {
    const b = e.target.closest("[data-k]"); if (!b) return;
    $$("#dtabs [data-k]").forEach((x) => x.setAttribute("aria-pressed", x === b));
    $$("#dbody .per").forEach((p) => { let n = 0; $$("li", p).forEach((l) => { l.hidden = !!b.dataset.k && l.dataset.k !== b.dataset.k; if (!l.hidden) n++; }); p.hidden = !n; $("small", p).textContent = n; });
  });

  /* Hacks: filter the rows that are already on the page */
  const hl = $("#hlist");
  if (hl) {
    const rows = $$(".hrow", hl).map((n) => ({ n, t: n.textContent.toLowerCase(), c: n.dataset.c, y: $("time", n).dateTime.slice(0, 4), e: ` ${n.dataset.e || ""} `, ai: n.dataset.ai === "1" }));
    const q = $("#hq"), c = $("#hclass"), y = $("#hyear"), ai = $("#hai"), out = $("#hcount"), base = out.textContent, p = new URLSearchParams(location.search); let ent = p.get("e") || "";
    q.value = p.get("q") || p.get("chain") || "";
    const run = () => {
      const w = q.value.trim().toLowerCase(), any = w || c.value || y.value || ai.checked || ent; let k = 0;
      rows.forEach((r) => { const ok = (!w || r.t.includes(w)) && (!c.value || r.c === c.value) && (!y.value || r.y === y.value) && (!ai.checked || r.ai) && (!ent || r.e.includes(` ${ent} `)); r.n.classList.toggle("off", !ok); k += ok; });
      out.textContent = any ? `${V.plural(k, "incident")} match${k === 1 ? "es" : ""}${ent ? `, linked to ${BY[ent]?.name ?? ent}` : ""}.` : base;
    };
    [q, c, y, ai].forEach((n) => n.addEventListener("input", run));
    $("#hclear").addEventListener("click", () => { q.value = c.value = y.value = ""; ai.checked = false; ent = ""; history.replaceState(null, "", location.pathname); run(); });
    if (ent) names().then(run).catch(() => {}); if (ent || q.value) run();
  }

  /* Live figures from DefiLlama on a page about one name. The section stays hidden when nothing comes back. */
  const lv = $("#live");
  if (lv) {
    const get = (u) => fetch(u).then((r) => (r.ok ? r.json() : null)).catch(() => null), chg = (a, b) => (a && b ? `${a >= b ? "up" : "down"} ${Math.abs((a / b - 1) * 100).toFixed(1)}%` : ""), k = lv.dataset.key, same = (a) => String(a ?? "").toLowerCase() === k.toLowerCase();
    const show = (rows) => {
      rows = rows.filter((r) => r[1]); if (!rows.length) return;
      const h = el("h2", "Live from DefiLlama"), d = el("dl"); d.className = "live-f";
      rows.forEach(([t, v, s]) => { const w = el("div"), dd = el("dd", v); if (s) dd.append(el("small", s)); w.append(el("dt", t), dd); d.append(w); });
      const n = el("p", "Read by your browser when this page opened. Live figures never change a grade."); n.className = "dim after"; lv.replaceChildren(h, d, n); lv.hidden = false;
    };
    const cut = "?excludeTotalDataChart=true&excludeTotalDataChartBreakdown=true", read = {
      chain: async () => { const n = encodeURIComponent(k), [c, d, f] = await Promise.all([get("https://api.llama.fi/v2/chains"), get(`https://api.llama.fi/overview/dexs/${n}${cut}`), get(`https://api.llama.fi/overview/fees/${n}${cut}`)]); show([["Value locked in its apps", V.usd(c?.find((x) => same(x.name))?.tvl)], ["Exchange volume, 24 hours", V.usd(d?.total24h), d?.change_7dover7d != null ? `7 days ${d.change_7dover7d >= 0 ? "up" : "down"} ${Math.abs(d.change_7dover7d).toFixed(1)}% on the 7 before` : ""], ["Fees paid, 24 hours", V.usd(f?.total24h), f?.total7d ? `${V.usd(f.total7d)} over 7 days` : ""]]); },
      stable: async () => { const j = await get("https://stablecoins.llama.fi/stablecoins?includePrices=true"), s = j?.peggedAssets?.find((x) => String(x.id) === k || x.gecko_id === k); if (s) show([["Supply", V.usd(s.circulating?.peggedUSD), chg(s.circulating?.peggedUSD, s.circulatingPrevWeek?.peggedUSD) && `${chg(s.circulating?.peggedUSD, s.circulatingPrevWeek?.peggedUSD)} in 7 days`], ["Price", s.price ? `$${Number(s.price).toFixed(4)}` : ""], ["Chains it is issued on", s.chains?.length ? V.int(s.chains.length) : ""]]); },
      cex: async () => { const j = await get("https://api.llama.fi/cexs"), s = (j?.cexs || []).find((x) => same(x.name)); if (s) show([["Customer assets, own token left out", V.usd(s.cleanAssetsTvl)], ["Net flow, 7 days", s.inflows_1w ? `${s.inflows_1w < 0 ? "Out " : "In "}${V.usd(Math.abs(s.inflows_1w))}` : ""], ["Spot volume, 24 hours", V.usd(s.spotVolume)]]); },
    };
    (window.requestIdleCallback || setTimeout)(() => read[lv.dataset.kind]?.());
  }
})();
