/* PQAI: quantum readiness for finance and crypto. Browser glue: live feeds, events and routing.
   Pages are drawn by render.js, the same code the build uses to write the static HTML, so the first paint
   matches what crawlers read. Grades come from the committed build, market values from live public feeds. */
(() => {
  const R = window.IR, ctx = R.ctx, state = ctx.state, live = ctx.live, PAGE = R.PAGE;
  const view = document.getElementById("view");
  const canon = document.querySelector('link[rel="canonical"]');
  ctx.site = canon ? new URL(canon.href).origin : location.origin;
  let Q = null, onLive = null;

  // Live feeds. Market values refresh in the browser from public APIs. A failed feed keeps the last good value.
  const status = {}, labels = { chains: "DefiLlama chains", coins: "CoinGecko markets", stable: "DefiLlama stablecoins" };
  const getJ = async (u) => { const c = new AbortController(), t = setTimeout(() => c.abort(), 12000); try { const r = await fetch(u, { signal: c.signal }); if (!r.ok) throw new Error(r.status); return await r.json(); } finally { clearTimeout(t); } };
  const FEEDS = [
    ["chains", 90e3, async () => { const m = {}; (await getJ("https://api.llama.fi/v2/chains")).forEach((c) => { m[c.name] = c.tvl; }); live.chains = m; }],
    ["coins", 90e3, async () => {
      const ids = [...new Set(Q.entities.map((e) => e.feed).filter((x) => x && x.startsWith("gecko:")).map((x) => x.slice(6)))], m = {};
      for (let i = 0; i < ids.length; i += 200) (await getJ(`https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&ids=${ids.slice(i, i + 200).join(",")}&per_page=250&page=1&sparkline=false`)).forEach((r) => { m[r.id] = { marketCap: r.market_cap, price: r.current_price, change24h: r.price_change_percentage_24h }; });
      live.coins = m;
    }],
    ["stable", 600e3, async () => { const m = {}; (await getJ("https://stablecoins.llama.fi/stablecoins?includePrices=false")).peggedAssets.forEach((a) => { m[a.id] = a.circulating?.peggedUSD; }); live.stable = m; }],
  ];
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

  // Hero scene in the manner of Anthropic's illustration language: a calm cream field, thin ink line work, clay, olive and sky accents.
  // AI agents are small radial sparks that follow soft curves to a tall gate (the firewall) and dissolve into dots against it.
  let swarmRaf = 0, swarmBound = false;
  const swarm = () => {
    cancelAnimationFrame(swarmRaf);
    const cv = document.querySelector(".swarm");
    if (!cv) return;
    const cx = cv.getContext("2d"), still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let w = 0, h = 0, gx = 0, gy = 0, gR = 0, gH = 0, agents = [], ripples = [], rects = [], charge = 0, lastT = 0;
    const hs = (a, b) => { const x = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return x - Math.floor(x); };
    const textRects = () => {
      const h1 = document.querySelector(".hero h1"); if (!h1) return [];
      const r = document.createRange(); r.selectNodeContents(h1); const o = cv.getBoundingClientRect();
      return [...r.getClientRects()].map((q) => ({ l: q.left - o.left, t: q.top - o.top, r: q.right - o.left, b: q.bottom - o.top })).filter((q) => q.r - q.l > 4);
    };
    const nearText = (x, y) => { let d = 1e9; for (const q of rects) d = Math.min(d, Math.hypot(Math.max(q.l - x, 0, x - q.r), Math.max(q.t - y, 0, y - q.b))); return d; };
    const gateLeft = (y) => { const dy = Math.abs(y - gy), flat = gH / 2 - gR; return dy <= flat ? gx - gR : gx - Math.sqrt(Math.max(0, gR * gR - (dy - flat) ** 2)); };
    const size = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2); w = cv.clientWidth; h = cv.clientHeight;
      cv.width = w * dpr; cv.height = h * dpr; cx.setTransform(dpr, 0, 0, dpr, 0, 0);
      gx = w * (w < 700 ? 0.84 : 0.78); gy = h / 2; gR = Math.min(w * 0.05, 64); gH = h * 0.86; rects = textRects();
      const n = w < 700 ? 30 : Math.min(90, Math.round(w / 20));
      agents = Array.from({ length: n }, (_, i) => ({ y0: h * (0.08 + 0.84 * hs(i, 1)), ty: gy + (hs(i, 2) - 0.5) * gH * 0.86, T: 7 + hs(i, 3) * 6, ph: hs(i, 4), wob: hs(i, 5) * 6.28, r: 4.6 + hs(i, 6) * 3.2, lens: [0, 1, 2, 3, 4, 5, 6, 7].map((k) => hs(i, 10 + k)), rot: hs(i, 7) * 6.28, spin: (hs(i, 8) - 0.5) * 0.9, c: hs(i, 9) < 0.72 ? 0 : hs(i, 9) < 0.86 ? 1 : 2, done: -1 }));
    };
    const cs = getComputedStyle(document.documentElement);
    const rgbOf = (v, d) => { const m = cs.getPropertyValue(v).trim().replace("#", ""); const x = m.length === 3 ? m.replace(/./g, "$&$&") : m; return /^[0-9a-f]{6}$/i.test(x) ? [0, 2, 4].map((i) => parseInt(x.slice(i, i + 2), 16)).join(",") : d; };
    const pill = (inset) => { const r = gR - inset, top = gy - gH / 2 + gR, bot = gy + gH / 2 - gR; cx.beginPath(); cx.arc(gx, top, r, Math.PI, 0); cx.arc(gx, bot, r, 0, Math.PI); cx.closePath(); };
    const bez = (a, b, c, d, u) => { const v = 1 - u; return v * v * v * a + 3 * v * v * u * b + 3 * v * u * u * c + u * u * u * d; };
    const spark = (x, y, r, rot, lens, col, a) => { cx.strokeStyle = `rgba(${col},${a})`; cx.lineWidth = 1.5; cx.lineCap = "round"; cx.beginPath(); for (let k = 0; k < 8; k++) { const an = rot + (k * Math.PI) / 4, l = r * (0.55 + 0.45 * lens[k]); cx.moveTo(x + Math.cos(an) * r * 0.26, y + Math.sin(an) * r * 0.26); cx.lineTo(x + Math.cos(an) * l, y + Math.sin(an) * l); } cx.stroke(); };
    const frame = (ts) => {
      if (!cv.isConnected) return;
      const t = ts / 1000, dt = Math.min(0.05, t - lastT || 0.016); lastT = t; charge *= Math.pow(0.25, dt);
      const INK = rgbOf("--text", "52,49,43"), CLAY = "217,119,87", OLIVE = "120,140,93", SKY = "106,155,204", COL = [CLAY, OLIVE, SKY];
      cx.clearRect(0, 0, w, h);
      // the gate: a tall rounded doorway with a quiet lattice that brightens when agents arrive
      pill(0); cx.fillStyle = `rgba(${CLAY},${0.05 + charge * 0.1})`; cx.fill();
      cx.save(); pill(0); cx.clip();
      cx.strokeStyle = `rgba(${INK},.09)`; cx.lineWidth = 1; cx.beginPath(); for (let x = gx - gR; x <= gx + gR; x += 9) { cx.moveTo(x, gy - gH / 2); cx.lineTo(x, gy + gH / 2); } for (let y = gy - gH / 2; y <= gy + gH / 2; y += 9) { cx.moveTo(gx - gR, y); cx.lineTo(gx + gR, y); } cx.stroke();
      const sy = gy - gH / 2 + ((t * 55) % (gH + 120)) - 60, sg = cx.createLinearGradient(0, sy - 50, 0, sy + 50); sg.addColorStop(0, `rgba(${CLAY},0)`); sg.addColorStop(0.5, `rgba(${CLAY},${0.16 + charge * 0.12})`); sg.addColorStop(1, `rgba(${CLAY},0)`); cx.fillStyle = sg; cx.fillRect(gx - gR, sy - 50, gR * 2, 100);
      cx.restore();
      pill(0); cx.strokeStyle = `rgba(${INK},.55)`; cx.lineWidth = 1.5; cx.stroke();
      pill(7); cx.strokeStyle = `rgba(${INK},.28)`; cx.lineWidth = 1; cx.setLineDash([3, 6]); cx.stroke(); cx.setLineDash([]);
      // agents
      for (const A of agents) {
        const u = ((t / A.T + A.ph) % 1), fly = 0.86;
        const ex = gateLeft(A.ty) - 8, P = (q) => [bez(-24, w * 0.28, w * 0.52, ex, q), bez(A.y0, A.y0 + Math.sin(A.wob + t * 0.25) * 42, A.ty + (A.y0 - A.ty) * 0.25 + Math.cos(A.wob) * 26, A.ty, q)];
        const col = COL[A.c];
        if (u < fly) {
          const q = u / fly, e = q * q * (3 - 2 * q) * 0.35 + q * 0.65, [x, y] = P(e), veil = 0.12 + 0.88 * Math.min(1, nearText(x, y) / 28), a = Math.min(1, (x + 24) / (w * 0.07)) * veil;
          let px = x, py = y; for (let k = 1; k <= 9; k++) { const [tx, ty] = P(Math.max(0, e - k * 0.012)); cx.strokeStyle = `rgba(${col},${a * 0.5 * (1 - k / 9)})`; cx.lineWidth = 1.5 * (1 - k / 11); cx.lineCap = "round"; cx.beginPath(); cx.moveTo(px, py); cx.lineTo(tx, ty); cx.stroke(); px = tx; py = ty; }
          spark(x, y, A.r, A.rot + t * A.spin, A.lens, col, a * 0.95);
          A.done = -1;
        } else {
          const d = (u - fly) / (1 - fly), [x, y] = P(1); // contact: ripple once, then four dots drift back and fade
          if (A.done !== Math.floor(t / A.T + A.ph)) { A.done = Math.floor(t / A.T + A.ph); ripples.push({ x, y, t0: t }); charge = Math.min(1, charge + 0.05); }
          for (let k = 0; k < 4; k++) { const an = Math.PI + (k - 1.5) * 0.55; cx.fillStyle = `rgba(${col},${(1 - d) * 0.8})`; cx.beginPath(); cx.arc(x + Math.cos(an) * d * 26, y + Math.sin(an) * d * 26, 1.7 * (1 - d * 0.5), 0, 6.2832); cx.fill(); }
        }
      }
      ripples = ripples.filter((r) => t - r.t0 < 1);
      for (const r of ripples) { const q = t - r.t0; cx.strokeStyle = `rgba(${CLAY},${(1 - q) * 0.7})`; cx.lineWidth = 1.2; cx.beginPath(); cx.arc(r.x, r.y, 5 + q * 30, Math.PI - 1.1, Math.PI + 1.1); cx.stroke(); cx.strokeStyle = `rgba(${INK},${(1 - q) * 0.25})`; cx.beginPath(); cx.arc(r.x, r.y, 3 + q * 18, Math.PI - 1.1, Math.PI + 1.1); cx.stroke(); }
      if (!still && !document.hidden) swarmRaf = requestAnimationFrame(frame);
    };
    size();
    if (document.fonts) document.fonts.ready.then(() => { rects = textRects(); });
    if (still) { frame(9000); return; }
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
    const tip = () => document.getElementById("qtip");
    const showTip = (mk) => {
      const t = tip(); if (!t) return; const i = +mk.dataset.i, c = mk.querySelector("circle"), a = c.getBoundingClientRect(), p = t.parentElement.getBoundingClientRect();
      t.innerHTML = R.qTip(i); t.hidden = false; t.dataset.i = i;
      const x = a.left + a.width / 2 - p.left, left = Math.max(8, Math.min(p.width - t.offsetWidth - 8, x - t.offsetWidth / 2));
      t.style.left = left + "px"; t.style.top = Math.max(0, a.top - p.top - t.offsetHeight - 10) + "px";
    };
    const hideTip = () => { const t = tip(); if (t) { t.hidden = true; t.dataset.i = ""; } };
    box.addEventListener("pointerover", (ev) => { const mk = ev.target.closest(".qmk"); if (mk) showTip(mk); });
    box.addEventListener("pointerout", (ev) => { if (ev.target.closest(".qmk") && !(ev.relatedTarget && ev.relatedTarget.closest && ev.relatedTarget.closest(".qmk"))) hideTip(); });
    box.addEventListener("focusin", (ev) => { const mk = ev.target.closest(".qmk"); if (mk) showTip(mk); });
    box.addEventListener("focusout", (ev) => { if (ev.target.closest(".qmk")) hideTip(); });
    let drag = false;
    box.addEventListener("pointerdown", (ev) => { const sv = ev.target.closest(".qsvg"); if (!sv || ev.target.closest(".qmk")) return; drag = true; if (ev.pointerType === "mouse") sv.setPointerCapture?.(ev.pointerId); const r = sv.getBoundingClientRect(); setYear(R.qYearAt((ev.clientX - r.left) / r.width)); });
    box.addEventListener("pointermove", (ev) => { const sv = ev.target.closest(".qsvg"); if (!sv || ev.target.closest(".qmk") || (ev.pointerType !== "mouse" && !drag)) return; const r = sv.getBoundingClientRect(); setYear(R.qYearAt((ev.clientX - r.left) / r.width)); });
    window.addEventListener("pointerup", () => { drag = false; });
    box.addEventListener("keydown", (ev) => { if (!ev.target.closest(".qsvg") || !["ArrowLeft", "ArrowRight", "Home", "End"].includes(ev.key)) return; ev.preventDefault(); setYear({ ArrowLeft: state.qy - 1, ArrowRight: state.qy + 1, Home: 0, End: 9999 }[ev.key]); });
    box.addEventListener("click", (ev) => {
      const mk = ev.target.closest(".qmk");
      if (mk && matchMedia("(hover: none)").matches && tip().dataset.i !== mk.dataset.i) { ev.preventDefault(); showTip(mk); return; } // touch: first tap shows, second opens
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
      $("tiles").innerHTML = R.tilesHTML(); $("evmix").innerHTML = R.evmixHTML(); $("bystage").innerHTML = R.bystageHTML(); $("top").innerHTML = R.topHTML();
    };
    const draw = () => {
      const r = R.rowsPart();
      $("rows").innerHTML = r.rows; $("more").hidden = !r.more; $("count").textContent = r.count;
      document.querySelectorAll("#tbl th.sortable").forEach((th) => (th.dataset.k === state.sort ? th.setAttribute("aria-sort", state.dir > 0 ? "ascending" : "descending") : th.removeAttribute("aria-sort")));
    };
    const toSector = (s) => { state.sector = s; state.full = !!s; state.shown = PAGE; const p = s ? R.U.sector(s) : R.U.home; if (p !== location.pathname) history.replaceState(null, "", p); head(R.parse(p)); };
    syncControls();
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
    if (!e || !e.rated) return;
    const paint = (k) => {
      state.scn = k;
      $("egauge").innerHTML = R.egaugeHTML(e, k); $("chart").innerHTML = R.entityChart(e, k); $("side").innerHTML = R.sideHTML(e);
      wire();
    };
    const wire = () => document.querySelectorAll("#egauge .seg button").forEach((b) => b.addEventListener("click", () => paint(b.dataset.k)));
    wire();
    onLive = () => { if ($("side")) $("side").innerHTML = R.sideHTML(e); };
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
    onLive = null;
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
