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

  // Hero scene in the site palette: soft terracotta Blackwall on the right with glitching data rain, a faint skyline at the bottom.
  // AI agents, drawn as hexagon nodes, fly in lanes linked into a mesh and break against the wall. Decorative only.
  let swarmRaf = 0, swarmBound = false;
  const swarm = () => {
    cancelAnimationFrame(swarmRaf);
    const cv = document.querySelector(".swarm");
    if (!cv) return;
    const cx = cv.getContext("2d"), still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let w = 0, h = 0, wx = 0, bow = 0, lanes = [], bars = [], city = [], rects = [], bits = [], lastT = 0;
    const hs = (a, b) => { const x = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return x - Math.floor(x); };
    const wallX = (y) => { const k = (y - h / 2) / (h * 0.6); return wx - (1 - Math.min(1, k * k)) * bow; };
    const textRects = () => {
      const h1 = document.querySelector(".hero h1"); if (!h1) return [];
      const r = document.createRange(); r.selectNodeContents(h1); const o = cv.getBoundingClientRect();
      return [...r.getClientRects()].map((q) => ({ l: q.left - o.left, t: q.top - o.top, r: q.right - o.left, b: q.bottom - o.top })).filter((q) => q.r - q.l > 4);
    };
    const nearText = (x, y) => { let d = 1e9; for (const q of rects) d = Math.min(d, Math.hypot(Math.max(q.l - x, 0, x - q.r), Math.max(q.t - y, 0, y - q.b))); return d; };
    const size = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2); w = cv.clientWidth; h = cv.clientHeight;
      cv.width = w * dpr; cv.height = h * dpr; cx.setTransform(dpr, 0, 0, dpr, 0, 0);
      wx = w * (w < 700 ? 0.82 : 0.74); bow = h * 0.12; rects = textRects();
      const n = Math.max(9, Math.round(h / 21)), gap = w < 700 ? 76 : 62;
      lanes = Array.from({ length: n }, (_, i) => ({ i, y: h * 0.08 + (h * 0.8) * i / (n - 1), v: 66 + 30 * Math.sin(i * 0.55), gap, off: (i * 31) % gap, hit: 0, hy: h / 2, ring: -9, pos: [] }));
      bars = Array.from({ length: w < 700 ? 18 : 46 }, (_, i) => ({ x: wx - bow + hs(i, 1) * (w - wx + bow), y0: hs(i, 2) * h * 2, len: 24 + hs(i, 3) * 90, v: 40 + hs(i, 4) * 110, wd: 2 + Math.floor(hs(i, 5) * 3), c: hs(i, 6) }));
      city = []; for (let L = 0; L < 2; L++) { let x = -10; while (x < w) { const bw = 14 + hs(x, L) * 30, bh = 26 + hs(x, L + 5) * (L ? 60 : 90); city.push({ x, bw, bh, L }); x += bw + 2 + hs(x, 9) * 8; } }
    };
    const cs = getComputedStyle(document.documentElement);
    const rgbOf = (v, d) => { const m = cs.getPropertyValue(v).trim().replace("#", ""); const x = m.length === 3 ? m.replace(/./g, "$&$&") : m; return /^[0-9a-f]{6}$/i.test(x) ? [0, 2, 4].map((i) => parseInt(x.slice(i, i + 2), 16)).join(",") : d; };
    let INK = "52,49,43", ACC = "223,138,91", EMB = "180,71,75", SUR = "250,249,246";
    const hexa = (x, y, r) => { cx.beginPath(); for (let q = 0; q < 6; q++) { const an = q * 1.0472 + 0.5236; q ? cx.lineTo(x + Math.cos(an) * r, y + Math.sin(an) * r) : cx.moveTo(x + Math.cos(an) * r, y + Math.sin(an) * r); } cx.closePath(); };
    const ACT = ["probing", "harvesting", "forging", "retrying"];
    const frame = (ts) => {
      if (!cv.isConnected) return;
      const t = ts / 1000, dt = Math.min(0.05, t - lastT || 0.016); lastT = t;
      cx.clearRect(0, 0, w, h); INK = rgbOf("--text", INK); ACC = rgbOf("--accent", ACC); EMB = rgbOf("--ember", EMB); SUR = rgbOf("--surface", SUR);
      // skyline
      for (const b of city) { cx.fillStyle = b.L ? `rgba(${INK},.035)` : `rgba(${INK},.06)`; cx.fillRect(b.x, h - b.bh, b.bw, b.bh); }
      // the Blackwall
      const gr = cx.createLinearGradient(wx - bow, 0, w, 0); gr.addColorStop(0, `rgba(${ACC},.1)`); gr.addColorStop(0.5, `rgba(${ACC},.36)`); gr.addColorStop(1, `rgba(${EMB},.55)`);
      const fl = Math.floor(t * 4);
      for (let y = 0; y < h; y += 6) {
        const ex = wallX(y + 3) + (hs(y, fl) - 0.5) * (hs(y, 7) > 0.72 ? 12 : 3);
        cx.fillStyle = gr; cx.fillRect(ex, y, w - ex + 2, 6);
        if (hs(y, fl + 3) > 0.62) { cx.fillStyle = `rgba(${ACC},.9)`; cx.fillRect(ex - 2, y, 2, 6); }
      }
      for (const b of bars) { // data rain inside the wall
        const y = ((t * b.v + b.y0) % (h + b.len)) - b.len;
        if (b.x < wallX(y) + 6) continue;
        cx.fillStyle = b.c > 0.8 ? `rgba(${INK},.16)` : b.c > 0.35 ? `rgba(${EMB},.4)` : `rgba(${ACC},.5)`; cx.fillRect(b.x, y, b.wd, b.len);
      }
      for (let g = 0; g < 5; g++) { const gy = hs(g, fl) * h, gx = wallX(gy) + 6 + hs(g, fl + 9) * 40; cx.fillStyle = g % 2 ? `rgba(${ACC},.5)` : `rgba(${INK},.14)`; cx.fillRect(gx, gy, 20 + hs(g, fl + 2) * 70, 2 + hs(g, fl + 5) * 4); }
      cx.font = '11px "IBM Plex Mono", ui-monospace, monospace'; cx.textBaseline = "middle";
      // agents
      for (const L of lanes) {
        L.hit *= Math.pow(0.02, dt); L.pos = [];
        const C = wallX(L.y) + 50, n = Math.max(2, Math.floor(C / L.gap));
        for (let j = 0; j < n; j++) {
          const pos = (t * L.v + L.off + j * L.gap) % C, x = pos - 40, f = Math.max(0, Math.min(1, x / wx));
          const y = h / 2 + (L.y - h / 2) * (1 - 0.2 * f * f * (3 - 2 * f)) + 3 * Math.sin(x * 0.012 + L.i * 0.9 + t * 1.2);
          const hx = wallX(y) - 6;
          if (x > hx) { if (t - L.ring > 0.5) { L.ring = t; L.hy = y; for (let q = 0; q < 7; q++) bits.push({ x: hx, y, vx: -(30 + hs(q, L.i) * 110), vy: (hs(q, L.i + 4) - 0.5) * 90, l: 1, c: q % 3 }); } L.hit = 1; continue; }
          const fade = Math.min(1, Math.max(0, (x + 40) / (w * 0.1)), (hx - x) / 16), veil = 0.14 + 0.86 * Math.min(1, nearText(x, y) / 26), a = fade * veil;
          L.pos.push({ x, y, a, j });
          cx.globalAlpha = a;
          const tail = 26 + f * 40; cx.strokeStyle = `rgba(${INK},.3)`; cx.lineWidth = 1.3; cx.setLineDash([4, 5]); cx.beginPath(); cx.moveTo(x - tail, y); cx.lineTo(x - 8, y); cx.stroke(); cx.setLineDash([]);
          const sz = 4.2 + (L.i % 3) * 1; hexa(x, y, sz); cx.fillStyle = `rgba(${SUR},.95)`; cx.fill(); cx.strokeStyle = `rgba(${ACC},1)`; cx.lineWidth = 1.5; cx.stroke(); cx.fillStyle = `rgba(${INK},.85)`; cx.beginPath(); cx.arc(x, y, 1.4, 0, 6.2832); cx.fill();
          if (L.i % 4 === 0 && j === 1 && w >= 700 && nearText(x, y) > 70) { // a tagged agent: target brackets and its state
            cx.strokeStyle = `rgba(${INK},.8)`; cx.lineWidth = 1.2; cx.beginPath();
            for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const bx = x + sx * 13, by = y + sy * 10; cx.moveTo(bx, by - sy * 5); cx.lineTo(bx, by); cx.lineTo(bx - sx * 5, by); }
            cx.stroke(); cx.fillStyle = `rgba(${INK},.85)`; cx.fillText(`a-${1000 + ((L.i * 37 + 11) % 8999)} ${ACT[(L.i / 4 + Math.floor(t / 2)) % 4 | 0]}`, x + 19, y - 14);
          }
          cx.globalAlpha = 1;
        }
        for (let q = 0; q < L.pos.length; q++) { // mesh: each agent links to the nearest one in the next lane
          const A = L.pos[q], nx = lanes[L.i + 1]; if (!nx) break; let best = null, bd = 46;
          for (const B of nx.pos || []) { const d = Math.abs(B.x - A.x); if (d < bd) { bd = d; best = B; } }
          if (best) { cx.strokeStyle = `rgba(${INK},${0.16 * Math.min(A.a, best.a)})`; cx.lineWidth = 1; cx.beginPath(); cx.moveTo(A.x, A.y); cx.lineTo(best.x, best.y); cx.stroke(); }
        }
        if (L.hit > 0.04) { const ex = wallX(L.hy); cx.fillStyle = `rgba(${ACC},${L.hit * 0.7})`; cx.fillRect(ex - 14, L.hy + 1, 80 * L.hit + 20, 4); cx.fillStyle = `rgba(${SUR},${L.hit * 0.9})`; cx.fillRect(ex - 12, L.hy - 3, 70 * L.hit + 16, 5); cx.fillStyle = `rgba(${EMB},${L.hit * 0.55})`; cx.fillRect(ex - 4, L.hy - 6, 110 * L.hit, 11); }
      }
      bits = bits.filter((b) => (b.l -= dt * 1.6) > 0);
      for (const b of bits) { b.x += b.vx * dt; b.y += b.vy * dt; cx.fillStyle = b.c === 0 ? `rgba(${ACC},${b.l})` : b.c === 1 ? `rgba(${INK},${b.l * 0.7})` : `rgba(${EMB},${b.l})`; cx.fillRect(b.x, b.y, 2 + b.c * 1.5, 2 + (b.c % 2) * 2); }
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
