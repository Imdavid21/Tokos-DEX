/* Paper theme behaviour: header narrows on scroll, hero halftone band, hero search opens the palette. */
(() => {
  const bar = document.querySelector(".topbar");
  if (bar) {
    const set = () => { if (window.scrollY > 24) bar.setAttribute("data-scrolled", ""); else bar.removeAttribute("data-scrolled"); };
    set(); window.addEventListener("scroll", set, { passive: true });
  }

  const hero = document.querySelector("#view-home .hero");
  if (hero && !hero.querySelector(".halftone")) {
    const cv = document.createElement("canvas");
    cv.className = "halftone"; cv.setAttribute("aria-hidden", "true");
    hero.prepend(cv);
    const draw = () => {
      const rgb = getComputedStyle(document.documentElement).getPropertyValue("--halftone").trim() || "234,88,12";
      const w = hero.clientWidth, h = hero.clientHeight, dpr = Math.min(window.devicePixelRatio || 1, 2);
      cv.width = w * dpr; cv.height = h * dpr;
      const c = cv.getContext("2d"); c.scale(dpr, dpr); c.clearRect(0, 0, w, h);
      let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
      const cell = w < 700 ? 7 : 8, cx0 = w / 2, rx = w * 0.7, ry = h * 0.5, cy0 = h * 1.2;
      for (let y = 0; y < h; y += cell) {
        for (let x = 0; x < w; x += cell) {
          const nx = (x - cx0) / rx, ny = (y - cy0) / ry;
          const d = Math.sqrt(nx * nx + ny * ny);           // 1 = the arc
          const above = d - 1;                                // positive above the horizon
          const glow = Math.exp(-Math.pow(above / 0.1, 2));  // dense band on the arc
          const scatter = above > 0 ? Math.exp(-above / 0.16) * 0.3 : 0; // thinning dots rising off it
          const v = Math.min(1, glow + scatter);
          if (rnd() > v * 1.05) continue;
          const r = (cell * 0.5) * (0.28 + 0.72 * v) * (0.7 + rnd() * 0.5);
          c.fillStyle = `rgba(${rgb},${0.3 + 0.6 * v})`;
          c.beginPath(); c.arc(x + cell / 2, y + cell / 2, r, 0, 6.2832); c.fill();
        }
      }
    };
    draw();
    new MutationObserver(draw).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    let t; window.addEventListener("resize", () => { clearTimeout(t); t = setTimeout(draw, 120); });
  }

  if (hero && !hero.querySelector(".herosearch")) {
    const b = document.createElement("button");
    b.type = "button"; b.className = "herosearch";
    b.innerHTML = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg><span>Search a market, asset or protocol</span><kbd>⌘K</kbd>';
    b.addEventListener("click", () => typeof openSearch === "function" && openSearch());
    const cta = hero.querySelector(".cta");
    if (cta) cta.before(b); else hero.append(b);
  }
})();

/* theme toggle cycles hyperlend, paper, ink */
(() => {
  const btn = document.getElementById("theme");
  if (!btn) return;
  const fresh = btn.cloneNode(true); btn.replaceWith(fresh);
  const order = ["hyperlend", "light", "dark"], bg = { hyperlend: "#061210", light: "#f2f1ec", dark: "#0e0f0c" };
  const apply = (t) => { document.documentElement.dataset.theme = t; document.querySelector('meta[name="theme-color"]')?.setAttribute("content", bg[t]); };
  try { const s = localStorage.getItem("theme"); if (s && order.includes(s)) apply(s); else apply("hyperlend"); } catch { apply("hyperlend"); }
  fresh.title = "Switch theme";
  fresh.addEventListener("click", () => {
    const next = order[(order.indexOf(document.documentElement.dataset.theme) + 1) % order.length];
    apply(next);
    try { localStorage.setItem("theme", next); } catch { /* storage can be unavailable */ }
  });
})();
