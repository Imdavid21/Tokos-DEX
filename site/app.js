/* PQAI: quantum readiness for finance and crypto. Browser glue: live feeds, events and routing.
   Pages are drawn by render.js, the same code the build uses to write the static HTML, so the first paint
   matches what crawlers read. Grades come from the committed build, market values from live public feeds. */
(() => {
  const R = window.IR, ctx = R.ctx, state = ctx.state, live = ctx.live, PAGE = R.PAGE;
  const view = document.getElementById("view");
  const canon = document.querySelector('link[rel="canonical"]');
  ctx.site = canon ? new URL(canon.href).origin : location.origin;
  let Q = null, onLive = null, extraTimer = 0;

  // Live feeds. Market values refresh in the browser from public APIs. A failed feed keeps the last good value.
  const status = {}, labels = { chains: "DefiLlama chains", coins: "CoinGecko markets", stable: "DefiLlama stablecoins", stableChain: "DefiLlama stablecoins by chain", cex: "DefiLlama exchanges" };
  const getJ = async (u) => { const c = new AbortController(), t = setTimeout(() => c.abort(), 12000); try { const r = await fetch(u, { signal: c.signal }); if (!r.ok) throw new Error(r.status); return await r.json(); } finally { clearTimeout(t); } };
  const FEEDS = [
    ["chains", 90e3, async () => { const m = {}; (await getJ("https://api.llama.fi/v2/chains")).forEach((c) => { m[c.name] = c.tvl; }); live.chains = m; }],
    ["coins", 90e3, async () => {
      const ids = [...new Set(Q.entities.map((e) => e.feed).filter((x) => x && x.startsWith("gecko:")).map((x) => x.slice(6)))], m = {};
      for (let i = 0; i < ids.length; i += 200) (await getJ(`https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&ids=${ids.slice(i, i + 200).join(",")}&per_page=250&page=1&sparkline=false`)).forEach((r) => { m[r.id] = { marketCap: r.market_cap, price: r.current_price, change24h: r.price_change_percentage_24h }; });
      live.coins = m;
    }],
    ["stable", 600e3, async () => {
      const m = {}, f = {};
      (await getJ("https://stablecoins.llama.fi/stablecoins?includePrices=true")).peggedAssets.forEach((a) => {
        m[a.id] = a.circulating?.peggedUSD;
        f[a.id] = { supply: a.circulating?.peggedUSD, prevWeek: a.circulatingPrevWeek?.peggedUSD, price: a.price };
      });
      live.stable = m; live.stableFull = f;
    }],
    ["stableChain", 600e3, async () => { const m = {}; (await getJ("https://stablecoins.llama.fi/stablecoinchains")).forEach((c) => { m[c.name] = c.totalCirculatingUSD?.peggedUSD; }); live.stableChain = m; }],
    ["cex", 300e3, async () => {
      const m = {};
      (await getJ("https://api.llama.fi/cexs")).cexs.forEach((c) => { m[String(c.name).toLowerCase()] = { assets: c.cleanAssetsTvl ?? c.currentTvl, in24: c.inflows_24h, in7: c.inflows_1w, in1m: c.inflows_1m, spot: c.spotVolume }; });
      live.cex = m;
    }],
  ];
  // Per chain DEX volume and fees are large, so they load only on a chain page.
  const chainExtra = async (e) => {
    if (!e || e.sector !== "chain" || !e.llama) return;
    const q = "?excludeTotalDataChart=true&excludeTotalDataChartBreakdown=true", n = encodeURIComponent(e.llama);
    const pick = (d) => (d ? { total24h: d.total24h, change_1d: d.change_1d, change_7d: d.change_7d } : null);
    const [dex, fees] = await Promise.all([getJ(`https://api.llama.fi/overview/dexs/${n}${q}`).catch(() => null), getJ(`https://api.llama.fi/overview/fees/${n}${q}`).catch(() => null)]);
    (live.chainX ??= {})[e.llama] = { dex: pick(dex), fees: pick(fees) };
    if (onLive) onLive();
  };
  const runFeed = async ([id, , fn]) => { try { await fn(); status[id] = { ok: true, at: Date.now() }; } catch (e) { status[id] = { ok: false, at: status[id]?.at ?? 0, err: String(e.message || e) }; } };
  const refreshAll = async () => { await Promise.all(FEEDS.map(runFeed)); liveTick(); };
  const ago = (t) => { const s = Math.max(0, Math.round((Date.now() - t) / 1000)); return s < 60 ? `${s}s ago` : s < 3600 ? `${Math.round(s / 60)}m ago` : `${Math.round(s / 3600)}h ago`; };
  const liveTick = () => {
    if (!Q) return;
    const ok = FEEDS.filter(([id]) => status[id]?.ok), pill = document.getElementById("live");
    const last = Math.max(0, ...ok.map(([id]) => status[id].at));
    pill.className = "live " + (ok.length === FEEDS.length ? "on" : ok.length ? "part" : "off");
    pill.innerHTML = `<i></i><b>${ok.length ? "Live" : "Snapshot"}</b><small>${ok.length ? ago(last) : "build data"}</small>`;
    pill.title = FEEDS.map(([id]) => `${labels[id]}: ${status[id]?.ok ? "ok, " + ago(status[id].at) : "unavailable"}`).join("\n");
    if (onLive) onLive();
  };

  const load = async () => {
    const r = await fetch("/data/latest/quantum.json", { cache: "no-store" });
    if (!r.ok) throw new Error("missing");
    Q = R.setData(await r.json());
  };
  // Pick up a newer build without a reload.
  const recheck = async () => {
    try { const r = await fetch("/data/latest/quantum.json", { cache: "no-store" }); if (!r.ok) return; const n = await r.json(); if (n.generatedAt !== Q.generatedAt) { Q = R.setData(n); route({ keepScroll: true }); liveTick(); } } catch { /* offline */ }
  };

  // Hero field: dot columns trace the arrival density f(t) the grades integrate against (lognormal, median 12.36 years, sigma 0.7257), with a slow scan across them. Decorative only. The headline word rolls in once.
  let swarmRaf = 0, swarmBound = false;
  const swarm = () => {
    cancelAnimationFrame(swarmRaf);
    const cv = document.querySelector(".hcv");
    if (!cv) return;
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const roll = document.querySelector(".hero h1 .roll");
    if (roll && !roll.dataset.on && !still) {
      roll.dataset.on = "1"; const w0 = roll.textContent;
      roll.setAttribute("aria-label", w0);
      roll.innerHTML = [...w0].map((c, i) => `<span aria-hidden="true" style="--i:${i}">${c}</span>`).join("");
    }
    const cx = cv.getContext("2d");
    let w = 0, h = 0, cols = [], step = 13;
    const mu = Math.log(12.36), sg = 0.7257, span = 42;
    const pdf = (y) => y <= 0 ? 0 : Math.exp(-Math.pow(Math.log(y) - mu, 2) / (2 * sg * sg)) / (y * sg);
    const size = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2); w = cv.clientWidth; h = cv.clientHeight;
      cv.width = w * dpr; cv.height = h * dpr; cx.setTransform(dpr, 0, 0, dpr, 0, 0);
      step = w < 700 ? 11 : 13; const n = Math.ceil(w / step), peak = pdf(Math.exp(mu - sg * sg));
      cols = Array.from({ length: n }, (_, i) => ({ x: i * step + step / 2, v: pdf(Math.max(0, ((i + 0.5) / n - 0.5) / 0.5) * span) / peak }));
    };
    const rgb = () => getComputedStyle(document.documentElement).getPropertyValue("--halftone").trim() || "255,255,255";
    const frame = (ts) => {
      if (!cv.isConnected) return;
      const t = still ? 6 : ts / 1000, col = rgb(), rows = Math.floor(h / step), scan = ((t * 0.07) % 1.25) * w * 1.2 - w * 0.1;
      cx.clearRect(0, 0, w, h);
      for (const c of cols) {
        const hi = c.v * rows * 0.86, d = Math.abs(c.x - scan), near = Math.exp(-d * d / 9000);
        for (let r = 0; r < rows; r++) {
          const y = h - (r + 0.5) * step, fadeTop = Math.pow(1 - r / rows, 1.6);
          const lit = r < hi, edge = lit ? Math.max(0, 1 - (hi - r) / 3) : 0;
          let a = lit ? 0.14 + 0.5 * (1 - r / Math.max(hi, 1)) * 0.6 + 0.4 * edge : 0.05;
          a += near * (lit ? 0.4 : 0.14) + (lit ? 0.05 * Math.sin(t * 1.3 + c.x * 0.05 + r * 0.7) : 0);
          a *= 0.35 + 0.65 * fadeTop;
          cx.fillStyle = `rgba(${col},${Math.min(0.9, a)})`; cx.beginPath(); cx.arc(c.x, y, lit ? 1.5 : 1, 0, 6.2832); cx.fill();
        }
      }
      if (!still && !document.hidden) swarmRaf = requestAnimationFrame(frame);
    };
    size();
    if (still) { frame(0); return; }
    swarmRaf = requestAnimationFrame(frame);
    if (!swarmBound) {
      swarmBound = true; let rt;
      window.addEventListener("resize", () => { clearTimeout(rt); rt = setTimeout(swarm, 150); });
      document.addEventListener("visibilitychange", () => { if (document.hidden) cancelAnimationFrame(swarmRaf); else swarm(); });
    }
  };

  // Interactive quantum chart: scrub the year, pick a migration stage.
  const qBind = () => {
    const box = document.getElementById("qlab"); if (!box) return;
    const setYear = (y) => {
      y = R.qClamp(y); if (y === state.qy) return; state.qy = y;
      const svg = box.querySelector(".qsvg"); svg.querySelector("#qcur").outerHTML = R.qCursor(); svg.setAttribute("aria-valuenow", y);
      document.getElementById("qread").innerHTML = R.qRead();
    };
    // Milestone dots: hover shows the card, a click keeps it open until a click elsewhere or on the same dot.
    const tip = () => document.getElementById("qtip");
    let pinned = null;
    const showTip = (mk) => {
      const t = tip(); if (!t) return; const i = mk.dataset.i, a = mk.querySelector("circle").getBoundingClientRect(), p = t.parentElement.getBoundingClientRect();
      t.innerHTML = R.qTip(+i); t.hidden = false; t.dataset.i = i;
      const x = a.left + a.width / 2 - p.left, left = Math.max(8, Math.min(p.width - t.offsetWidth - 8, x - 18));
      t.style.left = left + "px"; t.style.top = (a.bottom - p.top + 10) + "px";
      box.querySelectorAll(".qmk").forEach((m) => m.classList.toggle("on", m === mk));
    };
    const hideTip = () => { const t = tip(); if (t) { t.hidden = true; t.dataset.i = ""; } pinned = null; box.querySelectorAll(".qmk.on").forEach((m) => m.classList.remove("on")); };
    const onTip = (n) => !!(n && n.closest && (n.closest(".qmk") || n.closest("#qtip")));
    box.addEventListener("pointerover", (ev) => { const mk = ev.target.closest(".qmk"); if (mk && ev.pointerType === "mouse" && pinned == null) showTip(mk); });
    box.addEventListener("pointerout", (ev) => { if (pinned == null && onTip(ev.target) && !onTip(ev.relatedTarget)) hideTip(); });
    const pin = (mk) => { if (pinned === mk.dataset.i) { hideTip(); return; } showTip(mk); pinned = mk.dataset.i; };
    document.addEventListener("pointerdown", (ev) => { if (pinned != null && !onTip(ev.target)) hideTip(); });
    let drag = false;
    box.addEventListener("pointerdown", (ev) => { const sv = ev.target.closest(".qsvg"); if (!sv || ev.target.closest(".qmk") || ev.target.closest("[data-qk]")) return; drag = true; if (ev.pointerType === "mouse") sv.setPointerCapture?.(ev.pointerId); const r = sv.getBoundingClientRect(); setYear(R.qYearAt((ev.clientX - r.left) / r.width)); });
    box.addEventListener("pointermove", (ev) => { const sv = ev.target.closest(".qsvg"); if (!sv || ev.target.closest(".qmk") || ev.target.closest(".qcv text") || (ev.pointerType !== "mouse" && !drag)) return; const r = sv.getBoundingClientRect(); setYear(R.qYearAt((ev.clientX - r.left) / r.width)); });
    window.addEventListener("pointerup", () => { drag = false; });
    box.addEventListener("keydown", (ev) => { const mk = ev.target.closest(".qmk"); if (mk && (ev.key === "Enter" || ev.key === " ")) { ev.preventDefault(); pin(mk); return; } if (ev.key === "Escape") { hideTip(); return; } const cv = ev.target.closest("[data-qk]"); if (cv && (ev.key === "Enter" || ev.key === " ")) { ev.preventDefault(); cv.dispatchEvent(new MouseEvent("click", { bubbles: true })); return; } if (!ev.target.closest(".qsvg") || !["ArrowLeft", "ArrowRight", "Home", "End"].includes(ev.key)) return; ev.preventDefault(); setYear({ ArrowLeft: state.qy - 1, ArrowRight: state.qy + 1, Home: 0, End: 9999 }[ev.key]); });
    box.addEventListener("click", (ev) => {
      const mk = ev.target.closest(".qmk");
      if (mk) { pin(mk); return; }
      const k = ev.target.closest("[data-qk]");
      if (k) { state.qk = k.dataset.qk; box.innerHTML = R.qlabHTML(); box.querySelector(`[data-qk="${state.qk}"]`).focus({ preventScroll: true }); return; }
      const b = ev.target.closest("[data-qs]"); if (!b) return; state.qs = +b.dataset.qs;
      box.innerHTML = R.qlabHTML(); box.querySelector(`[data-qs="${state.qs}"]`).focus();
    });
  };

  // Theme and header
  const themeBtn = document.getElementById("theme"), bar = document.getElementById("topbar");
  themeBtn.addEventListener("click", () => {
    const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    document.querySelector('meta[name="theme-color"]').setAttribute("content", next === "dark" ? "#000000" : "#ffffff");
    try { localStorage.setItem("theme", next); } catch { /* storage can be unavailable */ }
  });
  const scrolled = () => bar.toggleAttribute("data-scrolled", window.scrollY > 24);
  scrolled(); window.addEventListener("scroll", scrolled, { passive: true });
  const $ = (id) => document.getElementById(id);

  // Home and sector pages
  const homeBind = () => {
    qBind();
    const set = (id, v) => { $(id).value = v; };
    const syncControls = () => {
      set("q", state.q); set("fgrade", state.grade); set("fev", state.evidence); set("fstage", state.stage); set("fkind", state.kind); set("fcountry", state.country); $("ro").checked = state.ratedOnly;
      document.querySelectorAll(".cards .card").forEach((c) => c.classList.toggle("on", c.getAttribute("href") === (state.sector ? R.U.sector(state.sector) : R.U.home)));
      document.querySelectorAll("[data-s]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.s === state.scn)));
    };
    const top = () => {
      $("tiles").innerHTML = R.tilesHTML(); $("bystage").innerHTML = R.bystageHTML(); $("top").innerHTML = R.topHTML();
    };
    const draw = () => {
      const r = R.rowsPart();
      $("rows").innerHTML = r.rows; $("more").hidden = !r.more; $("count").textContent = r.count;
      document.querySelectorAll("#tbl th.sortable").forEach((th) => (th.dataset.k === state.sort ? th.setAttribute("aria-sort", state.dir > 0 ? "ascending" : "descending") : th.removeAttribute("aria-sort")));
    };
    const toSector = (s) => { state.sector = s; state.full = !!s; state.shown = PAGE; const p = s ? R.U.sector(s) : R.U.home; if (p !== location.pathname) history.replaceState(null, "", p); head(R.parse(p)); };
    syncControls();
    $("tbl").addEventListener("click", (ev) => { if (ev.target.closest("[data-reset]")) { $("clear").click(); return; } const tr = ev.target.closest("tr[data-href]"); if (tr && !ev.target.closest("a") && !ev.metaKey && !ev.ctrlKey) tr.querySelector("a").click(); });
    const up = document.getElementById("totop") || Object.assign(document.createElement("button"), { id: "totop", type: "button", textContent: "Back to top", hidden: true });
    if (!up.isConnected) { document.body.appendChild(up); up.addEventListener("click", () => window.scrollTo({ top: 0, behavior: "smooth" })); window.addEventListener("scroll", () => { up.hidden = window.scrollY < 1400; }, { passive: true }); }
    document.querySelectorAll("[data-scroll]").forEach((a) => a.addEventListener("click", (ev) => { ev.preventDefault(); $(a.dataset.scroll).scrollIntoView({ behavior: "smooth" }); }));
    onLive = () => { if ($("rows")) { top(); draw(); } };
    const bind = (id, key) => $(id).addEventListener("change", (ev) => { state[key] = ev.target.value; state.shown = PAGE; draw(); });
    bind("fgrade", "grade"); bind("fev", "evidence"); bind("fstage", "stage"); bind("fkind", "kind"); bind("fcountry", "country");
    $("q").addEventListener("input", (ev) => { state.q = ev.target.value; state.shown = PAGE; draw(); });
    $("ro").addEventListener("change", (ev) => { state.ratedOnly = ev.target.checked; state.shown = PAGE; draw(); });
    $("clear").addEventListener("click", () => { Object.assign(state, { q: "", ratedOnly: false, grade: "", evidence: "", stage: "", country: "", kind: "" }); toSector(""); syncControls(); draw(); });
    $("more").addEventListener("click", () => { state.shown += PAGE; draw(); });
    document.querySelectorAll("[data-s]").forEach((b) => b.addEventListener("click", () => { state.scn = b.dataset.s; top(); syncControls(); draw(); }));
    document.querySelectorAll("#tbl th.sortable").forEach((th) => th.addEventListener("click", () => { const k = th.dataset.k; state.dir = state.sort === k ? -state.dir : k === "name" || k === "grade" || k === "stageStatus" ? 1 : -1; state.sort = k; draw(); }));
  };

  // Entity pages
  const entityBind = (id) => {
    const e = Q.byId.get(id);
    if (!e) return;
    const paintLive = () => { if ($("dlive")) $("dlive").innerHTML = R.liveBox(e); };
    clearInterval(extraTimer);
    if (e.sector === "chain") { chainExtra(e); extraTimer = setInterval(() => chainExtra(e), 300e3); }
    if (!e.rated) { onLive = paintLive; paintLive(); return; }
    const paint = (k) => {
      state.scn = k;
      $("egauge").innerHTML = R.egaugeHTML(e, k); $("chart").innerHTML = R.entityChart(e, k); $("side").innerHTML = R.sideHTML(e);
      wire();
    };
    const wire = () => document.querySelectorAll("#egauge .seg button").forEach((b) => b.addEventListener("click", () => paint(b.dataset.k)));
    wire();
    onLive = () => { if ($("side")) $("side").innerHTML = R.sideHTML(e); paintLive(); };
    paintLive();
  };

  // Roadmap tabs
  const roadmapBind = () => document.querySelectorAll("#rmtabs button").forEach((b) => b.addEventListener("click", () => {
    document.querySelectorAll("#rmtabs button").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
    $("rmbody").innerHTML = R.rmbodyHTML(b.dataset.t);
  }));

  // Hacks: the build writes every incident into the page, so the browser only filters rows.
  const hacksBind = () => {
    const list = $("hlist"); if (!list) return;
    const rows = [...list.querySelectorAll(".hrow")], p = new URLSearchParams(location.search);
    rows.forEach((r) => { r._t = r.textContent.toLowerCase(); r._y = r.querySelector(".hdate").textContent.slice(0, 4); r._e = (r.dataset.e || "").split(" "); });
    const q = $("hq"), c = $("hclass"), y = $("hyear"), ai = $("hai");
    let ent = p.get("e") || "";
    if (p.get("q") || p.get("chain")) q.value = p.get("q") || p.get("chain");
    const apply = () => {
      const needle = q.value.trim().toLowerCase(); let n = 0;
      rows.forEach((r) => { const ok = (!needle || r._t.includes(needle)) && (!c.value || r.dataset.c === c.value) && (!y.value || r._y === y.value) && (!ai.checked || r.dataset.ai) && (!ent || r._e.includes(ent)); r.hidden = !ok; if (ok) n++; });
      const who = ent && Q.byId.get(ent);
      $("hcount").textContent = `${n} of ${rows.length} incidents shown${who ? `, involving ${who.name}` : ""}, newest first. Open a row for DefiLlama's account of what happened.`;
    };
    [c, y, ai].forEach((el) => el.addEventListener("change", apply));
    q.addEventListener("input", apply);
    $("hclear").addEventListener("click", () => { q.value = ""; c.value = ""; y.value = ""; ai.checked = false; ent = ""; history.replaceState(null, "", R.U.hacks); apply(); });
    if (ent || q.value) { apply(); $("every").scrollIntoView(); }
  };

  // Routing: path URLs. Every path has a static page, so a reload or a crawler gets the same content.
  const head = (rt) => {
    const m = R.meta(rt);
    document.title = m.title;
    document.querySelector('meta[name="description"]')?.setAttribute("content", m.description);
    if (canon && R.exists(rt)) canon.setAttribute("href", ctx.site + R.pathOf(rt));
  };
  const route = (o = {}) => {
    if (!Q) return;
    const rt = R.parse(location.pathname);
    const pre = view.dataset.path; delete view.dataset.path;
    if (!R.isSpa(rt)) { if (o.first && rt.name === "hacks") hacksBind(); return; } // hacks, agents and 404 stay as served
    document.querySelectorAll("#nav a[data-r]").forEach((n) => n.classList.toggle("on", n.dataset.r === R.navOn(rt)));
    ctx.small = window.innerWidth < 640;
    onLive = null; clearInterval(extraTimer);
    R.prepare(rt);
    view.innerHTML = R.render(rt);
    if (rt.name === "home" || rt.name === "sector") { if (R.exists(rt)) homeBind(); }
    else if (rt.name === "entity") entityBind(rt.id);
    else if (rt.name === "roadmap") roadmapBind();
    head(rt); swarm();
    if (!o.keepScroll && !(o.first && pre === location.pathname)) window.scrollTo(0, 0);
  };
  document.addEventListener("click", (ev) => {
    const a = ev.target.closest("a[href]");
    if (!a || ev.defaultPrevented || ev.button !== 0 || ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey || a.target || a.hasAttribute("download")) return;
    const url = new URL(a.getAttribute("href"), location.href);
    if (url.origin !== location.origin || url.search || !Q) return;
    if (url.hash && url.pathname === location.pathname) return;
    if (!R.isSpa(R.parse(url.pathname))) return;
    ev.preventDefault();
    const homeish = (p) => ["home", "sector"].includes(R.parse(p).name);
    const stay = homeish(location.pathname) && homeish(url.pathname);
    if (url.pathname !== location.pathname) history.pushState(null, "", url.pathname);
    route({ keepScroll: stay });
    if (stay) document.getElementById("list")?.scrollIntoView({ block: "start" });
  });
  window.addEventListener("popstate", () => (R.isSpa(R.parse(location.pathname)) ? route() : location.reload()));
  // Links from the old hash routes, such as /#/e/ethereum, land on the same page at its path.
  const fromOldHash = () => {
    if (!location.hash.startsWith("#/")) return false;
    const p = R.fromHash(location.hash);
    if (!R.isSpa(R.parse(p))) { location.replace(p); return true; }
    history.replaceState(null, "", p);
    return false;
  };
  window.addEventListener("hashchange", () => { if (location.hash.startsWith("#/") && !fromOldHash()) route(); });
  if (fromOldHash()) return;

  load().then(() => { route({ first: true }); refreshAll(); FEEDS.forEach(([id, ms]) => setInterval(() => runFeed(FEEDS.find((x) => x[0] === id)).then(liveTick), ms)); setInterval(recheck, 600e3); setInterval(liveTick, 15e3); })
    .catch(() => { if (!view.dataset.path) view.innerHTML = '<p class="empty">The grades could not be loaded. Try again shortly.</p>'; });
})();
