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

  // Hero scene: circuit traces carry signal pulses into a quantum core, a rotating wireframe sphere in two superposed states
  // with a Bloch vector, orbiting electrons and a dial. The headline is an obstacle: pulses dim behind its lines. Decorative only.
  let swarmRaf = 0, swarmBound = false;
  const swarm = () => {
    cancelAnimationFrame(swarmRaf);
    const cv = document.querySelector(".swarm");
    if (!cv) return;
    const cx = cv.getContext("2d"), still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let w = 0, h = 0, cxn = 0, cyn = 0, Rr = 0, traces = [], rects = [], rings = [], core = 0, lastT = 0;
    const hud = R.hudStats();
    const rng = (seed) => () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const textRects = () => {
      const h1 = document.querySelector(".hero h1"); if (!h1) return [];
      const r = document.createRange(); r.selectNodeContents(h1); const o = cv.getBoundingClientRect();
      return [...r.getClientRects()].map((q) => ({ l: q.left - o.left, t: q.top - o.top, r: q.right - o.left, b: q.bottom - o.top })).filter((q) => q.r - q.l > 4);
    };
    const nearText = (x, y) => { let d = 1e9; for (const q of rects) d = Math.min(d, Math.hypot(Math.max(q.l - x, 0, x - q.r), Math.max(q.t - y, 0, y - q.b))); return d; };
    const size = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2); w = cv.clientWidth; h = cv.clientHeight;
      cv.width = w * dpr; cv.height = h * dpr; cx.setTransform(dpr, 0, 0, dpr, 0, 0);
      cxn = w * (w < 700 ? 0.8 : 0.78); cyn = h * 0.5; Rr = Math.min(h * 0.34, w < 700 ? 70 : 104); rects = textRects();
      const n = w < 700 ? 7 : 12, rnd = rng(11); traces = [];
      for (let i = 0; i < n; i++) {
        const y0 = h * (0.08 + 0.84 * i / (n - 1)), ty = cyn + (i / (n - 1) - 0.5) * Rr * 1.5, tx = cxn - Math.sqrt(Math.max(0, Rr * Rr - (ty - cyn) ** 2)) - 2;
        const x1 = w * (0.16 + rnd() * 0.3), dy = ty - y0, x2 = x1 + Math.abs(dy) * 0.9 + 10;
        const pts = [[0, y0], [x1, y0], [Math.min(x2, tx - 30), ty], [tx, ty]], len = [0];
        for (let k = 1; k < pts.length; k++) len.push(len[k - 1] + Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]));
        traces.push({ pts, len, L: len[len.length - 1], v: 70 + rnd() * 60, off: rnd() * 400, ty, tx, i });
      }
    };
    const at = (T, s) => { let k = 1; while (k < T.len.length - 1 && s > T.len[k]) k++; const f = Math.max(0, Math.min(1, (s - T.len[k - 1]) / (T.len[k] - T.len[k - 1] || 1))); return [T.pts[k - 1][0] + (T.pts[k][0] - T.pts[k - 1][0]) * f, T.pts[k - 1][1] + (T.pts[k][1] - T.pts[k - 1][1]) * f]; };
    // 3D helpers: rotate about Y by a, tilt about X by b, project with weak perspective
    const proj = (x, y, z, a, b) => { const x1 = x * Math.cos(a) + z * Math.sin(a), z1 = -x * Math.sin(a) + z * Math.cos(a), y2 = y * Math.cos(b) - z1 * Math.sin(b), z2 = y * Math.sin(b) + z1 * Math.cos(b), k = 1 / (1 - z2 * 0.18); return [cxn + x1 * Rr * k, cyn + y2 * Rr * k, z2]; };
    const wire = (a, b, front, back) => {
      const F = new Path2D(), Bk = new Path2D(), seg = (pa, pb) => { const P = (pa[2] + pb[2]) / 2 > 0 ? F : Bk; P.moveTo(pa[0], pa[1]); P.lineTo(pb[0], pb[1]); };
      for (let m = 0; m < 8; m++) { const lon = (m / 8) * Math.PI; let prev = null; for (let u = 0; u <= 48; u++) { const th = (u / 48) * 6.2832, p = proj(Math.sin(th) * Math.cos(lon), Math.cos(th), Math.sin(th) * Math.sin(lon), a, b); if (prev) seg(prev, p); prev = p; } }
      for (let m = 1; m < 6; m++) { const lat = -Math.PI / 2 + (m / 6) * Math.PI; let prev = null; for (let u = 0; u <= 48; u++) { const th = (u / 48) * 6.2832, p = proj(Math.cos(lat) * Math.cos(th), Math.sin(lat), Math.cos(lat) * Math.sin(th), a, b); if (prev) seg(prev, p); prev = p; } }
      cx.lineWidth = 1; cx.strokeStyle = back; cx.stroke(Bk); cx.strokeStyle = front; cx.stroke(F);
    };
    const bloch = (t) => { const th = 1.0 + 0.7 * Math.sin(t * 0.9), ph = t * 1.7; return [Math.sin(th) * Math.cos(ph), Math.cos(th), Math.sin(th) * Math.sin(ph)]; };
    const frame = (ts) => {
      if (!cv.isConnected) return;
      const t = ts / 1000, dt = Math.min(0.05, t - lastT || 0.016); lastT = t;
      const dark = document.documentElement.dataset.theme === "dark";
      const C = dark ? "90,215,255" : "0,112,146", O = dark ? "255,148,96" : "205,98,52", mode = dark ? "lighter" : "source-over", k = dark ? 1 : 0.8;
      cx.clearRect(0, 0, w, h); cx.globalCompositeOperation = mode; cx.lineCap = "round"; cx.lineJoin = "round";
      // perspective floor
      cx.strokeStyle = `rgba(${C},${0.07 * k})`; cx.lineWidth = 1; cx.beginPath();
      const hy = h * 0.62; for (let i = -10; i <= 10; i++) { cx.moveTo(w / 2 + i * 22, hy); cx.lineTo(w / 2 + i * 150, h); }
      for (let j = 1; j < 7; j++) { const y = hy + (h - hy) * (j / 7) ** 2; cx.moveTo(0, y); cx.lineTo(w, y); } cx.stroke();
      // traces and pulses
      for (const T of traces) {
        cx.strokeStyle = `rgba(${C},${0.14 * k})`; cx.lineWidth = 1; cx.beginPath(); T.pts.forEach((q, j) => (j ? cx.lineTo(q[0], q[1]) : cx.moveTo(q[0], q[1]))); cx.stroke();
        for (let j = 1; j < T.pts.length - 1; j++) { cx.fillStyle = `rgba(${C},${0.4 * k})`; cx.beginPath(); cx.arc(T.pts[j][0], T.pts[j][1], 1.8, 0, 6.2832); cx.fill(); }
        const cyc = T.L + 160, s = (t * T.v + T.off) % cyc;
        if (s <= T.L) {
          for (let q = 0; q < 14; q++) { const s0 = s - q * 5, s1 = s - (q + 1) * 5; if (s1 < 0) break; const A = at(T, s0), B = at(T, s1), veil = 0.12 + 0.88 * Math.min(1, nearText(A[0], A[1]) / 24);
            cx.strokeStyle = `rgba(${q < 3 ? "255,255,255" : C},${(1 - q / 14) * 0.9 * veil * k})`; cx.lineWidth = 2.2 - q * 0.1; cx.beginPath(); cx.moveTo(A[0], A[1]); cx.lineTo(B[0], B[1]); cx.stroke(); }
          T.hitDone = false;
        } else if (!T.hitDone) { T.hitDone = true; rings.push({ x: T.tx, y: T.ty, t0: t }); core = Math.min(1, core + 0.35); }
      }
      core *= Math.pow(0.15, dt);
      // core glow
      const g = cx.createRadialGradient(cxn, cyn, 0, cxn, cyn, Rr * 1.7); g.addColorStop(0, `rgba(${O},${(0.3 + core * 0.4) * k})`); g.addColorStop(0.45, `rgba(${C},${0.07 * k})`); g.addColorStop(1, `rgba(${C},0)`);
      cx.fillStyle = g; cx.beginPath(); cx.arc(cxn, cyn, Rr * 1.7, 0, 6.2832); cx.fill();
      // dial of ticks
      for (let i = 0; i < 90; i++) { const a = i / 90 * 6.2832 + t * 0.12; if (Math.sin(a * 0.5 + 1) > 0.82) continue; const r0 = Rr * 1.3, r1 = r0 + (i % 5 ? 4 : 9); cx.strokeStyle = `rgba(${C},${(i % 5 ? 0.18 : 0.4) * k})`; cx.beginPath(); cx.moveTo(cxn + Math.cos(a) * r0, cyn + Math.sin(a) * r0); cx.lineTo(cxn + Math.cos(a) * r1, cyn + Math.sin(a) * r1); cx.stroke(); }
      // two superposed states of the sphere
      wire(t * 0.35, 0.45, `rgba(${C},${0.5 * k})`, `rgba(${C},${0.12 * k})`);
      wire(t * 0.35 + 0.9, 0.45, `rgba(${O},${0.22 * k})`, `rgba(${O},${0.05 * k})`);
      // orbiting electrons
      for (let o = 0; o < 3; o++) {
        const tilt = [0.3, 1.1, 1.9][o], rot = o * 1.05 + t * 0.08, ra = Rr * (1.12 + o * 0.08), rb = ra * 0.34;
        cx.strokeStyle = `rgba(${C},${0.2 * k})`; cx.lineWidth = 1; cx.beginPath();
        for (let u = 0; u <= 64; u++) { const th = u / 64 * 6.2832, ex = Math.cos(th) * ra, ey = Math.sin(th) * rb; const X = cxn + ex * Math.cos(rot + tilt) - ey * Math.sin(rot + tilt), Y = cyn + ex * Math.sin(rot + tilt) * 0.5 + ey * Math.cos(rot + tilt) * 0.5 + (ex * Math.sin(tilt)) * 0.2; u ? cx.lineTo(X, Y) : cx.moveTo(X, Y); } cx.stroke();
        const th = t * (0.9 + o * 0.35) + o * 2, ex = Math.cos(th) * ra, ey = Math.sin(th) * rb, X = cxn + ex * Math.cos(rot + tilt) - ey * Math.sin(rot + tilt), Y = cyn + ex * Math.sin(rot + tilt) * 0.5 + ey * Math.cos(rot + tilt) * 0.5 + (ex * Math.sin(tilt)) * 0.2;
        const eg = cx.createRadialGradient(X, Y, 0, X, Y, 9); eg.addColorStop(0, `rgba(${O},${0.95 * k})`); eg.addColorStop(1, `rgba(${O},0)`); cx.fillStyle = eg; cx.beginPath(); cx.arc(X, Y, 9, 0, 6.2832); cx.fill();
      }
      // Bloch vector with a trail
      const a0 = t * 0.35, b0 = 0.45; cx.lineWidth = 1.4;
      for (let q = 24; q > 0; q--) { const v0 = bloch(t - q * 0.035), v1 = bloch(t - (q - 1) * 0.035), A = proj(v0[0], v0[1], v0[2], a0, b0), B = proj(v1[0], v1[1], v1[2], a0, b0); cx.strokeStyle = `rgba(${O},${(1 - q / 24) * 0.7 * k})`; cx.beginPath(); cx.moveTo(A[0], A[1]); cx.lineTo(B[0], B[1]); cx.stroke(); }
      const v = bloch(t), tip = proj(v[0], v[1], v[2], a0, b0); cx.strokeStyle = `rgba(${O},${0.85 * k})`; cx.beginPath(); cx.moveTo(cxn, cyn); cx.lineTo(tip[0], tip[1]); cx.stroke();
      cx.fillStyle = `rgba(255,255,255,${0.95 * k})`; cx.beginPath(); cx.arc(tip[0], tip[1], 2.6, 0, 6.2832); cx.fill();
      cx.fillStyle = `rgba(${O},${0.9 * k})`; cx.beginPath(); cx.arc(cxn, cyn, 2.4 + core * 3, 0, 6.2832); cx.fill();
      // impact rings on the sphere
      rings = rings.filter((r) => t - r.t0 < 0.8);
      for (const r of rings) { const a = (t - r.t0) / 0.8; cx.strokeStyle = `rgba(${O},${(1 - a) * 0.85 * k})`; cx.lineWidth = 1.4; cx.beginPath(); cx.arc(r.x, r.y, 3 + a * 30, 0, 6.2832); cx.stroke(); }
      // readouts, in mono, lower case, with leader lines
      cx.globalCompositeOperation = "source-over"; cx.font = '11px "IBM Plex Mono", ui-monospace, monospace'; cx.textBaseline = "middle";
      const lab = (x, y, tx, ty, text, col) => { tx = Math.min(tx, w - cx.measureText(text).width - 18); cx.strokeStyle = `rgba(${col},0.5)`; cx.lineWidth = 1; cx.beginPath(); cx.moveTo(x, y); cx.lineTo(tx - 4, ty); cx.lineTo(tx + 0, ty); cx.stroke(); cx.fillStyle = `rgba(${col},${dark ? 0.9 : 0.95})`; cx.fillText(text, tx + 6, ty); };
      if (w >= 700) { lab(cxn + Rr * 0.72, cyn - Rr * 0.72, cxn + Rr * 1.5, h * 0.14, `baseline median ${hud.median}`, C); lab(cxn + Rr * 0.72, cyn + Rr * 0.72, cxn + Rr * 1.5, h * 0.86, `${hud.p35}% by end of 2035`, O); }
      // corner brackets
      cx.strokeStyle = `rgba(${C},${0.35 * k})`; cx.lineWidth = 1.2; cx.beginPath(); cx.moveTo(6, 20); cx.lineTo(6, 6); cx.lineTo(20, 6); cx.moveTo(w - 6, h - 20); cx.lineTo(w - 6, h - 6); cx.lineTo(w - 20, h - 6); cx.stroke();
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
    let drag = false;
    box.addEventListener("pointerdown", (ev) => { const sv = ev.target.closest(".qsvg"); if (!sv) return; drag = true; if (ev.pointerType === "mouse") sv.setPointerCapture?.(ev.pointerId); const r = sv.getBoundingClientRect(); setYear(R.qYearAt((ev.clientX - r.left) / r.width)); });
    box.addEventListener("pointermove", (ev) => { const sv = ev.target.closest(".qsvg"); if (!sv || (ev.pointerType !== "mouse" && !drag)) return; const r = sv.getBoundingClientRect(); setYear(R.qYearAt((ev.clientX - r.left) / r.width)); });
    window.addEventListener("pointerup", () => { drag = false; });
    box.addEventListener("keydown", (ev) => { if (!ev.target.closest(".qsvg") || !["ArrowLeft", "ArrowRight", "Home", "End"].includes(ev.key)) return; ev.preventDefault(); setYear({ ArrowLeft: state.qy - 1, ArrowRight: state.qy + 1, Home: 0, End: 9999 }[ev.key]); });
    box.addEventListener("click", (ev) => {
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
      set("q", state.q); set("fgrade", state.grade); set("fev", state.evidence); set("fstage", state.stage); set("fkind", state.kind); set("fcountry", state.country); set("sec", state.sector); $("ro").checked = state.ratedOnly;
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
    $("sec").addEventListener("change", (ev) => { toSector(ev.target.value); syncControls(); draw(); });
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
