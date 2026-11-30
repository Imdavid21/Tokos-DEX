/* Polish layer behaviour. Vanilla, no dependencies. Loaded last. */
(function () {
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  document.documentElement.classList.add("fx");

  /* pointer glow vars on cards */
  document.addEventListener("pointermove", (e) => {
    const c = e.target.closest?.(".metric,.verdict,.rating-head,.table-wrap");
    if (!c) return;
    const r = c.getBoundingClientRect();
    c.style.setProperty("--mx", `${e.clientX - r.left}px`);
    c.style.setProperty("--my", `${e.clientY - r.top}px`);
    const g = e.target.closest?.(".v-grade,.big");
    if (g && !reduce) { const b = g.getBoundingClientRect(), x = (e.clientX - b.left) / b.width - .5, y = (e.clientY - b.top) / b.height - .5; g.style.transform = `perspective(500px) rotateY(${x * 14}deg) rotateX(${-y * 14}deg)`; }
  }, { passive: true });
  document.addEventListener("pointerout", (e) => { const g = e.target.closest?.(".v-grade,.big"); if (g) g.style.transform = ""; });

  /* ripple */
  document.addEventListener("pointerdown", (e) => {
    const b = e.target.closest?.(".chip,.pillbtn,.btn,.kbd");
    if (!b || reduce) return;
    b.classList.add("rip");
    const r = b.getBoundingClientRect(), s = Math.max(r.width, r.height) * 2, d = document.createElement("span");
    d.className = "rip-dot"; d.style.cssText = `width:${s}px;height:${s}px;left:${e.clientX - r.left - s / 2}px;top:${e.clientY - r.top - s / 2}px`;
    b.appendChild(d); setTimeout(() => d.remove(), 600);
  });

  /* toast */
  window.toast = (msg) => {
    let t = document.querySelector(".toasts");
    if (!t) { t = document.createElement("div"); t.className = "toasts"; t.setAttribute("role", "status"); document.body.appendChild(t); }
    const el = document.createElement("div"); el.className = "toast"; el.textContent = msg; t.appendChild(el);
    setTimeout(() => { el.classList.add("out"); setTimeout(() => el.remove(), 260); }, 2200);
  };
  document.addEventListener("click", (e) => {
    const s = e.target.closest?.(".star"); if (s) setTimeout(() => toast(s.classList.contains("on") ? "Added to your watchlist" : "Removed from your watchlist"), 0);
    if (e.target.closest?.("#csv")) toast("CSV downloaded");
  });

  /* tooltips from a glossary */
  const GLOSS = window.GLOSSARY = {
    "grade": "Our rating of how likely lenders are to lose money here. AAA is safest, D is worst.",
    "psl": "Probability of significant loss: the modeled chance, within a year, of losing more than 1% of principal.",
    "loss probability (psl)": "The modeled chance, within a year, of losing more than 1% of principal.",
    "lltv": "Liquidation loan to value. Borrowers get liquidated once their debt passes this share of their collateral's value.",
    "util": "Utilization: the share of deposited funds that is currently borrowed. High utilization can delay withdrawals.",
    "utilisation": "The share of deposited funds that is currently borrowed. High utilization can delay withdrawals.",
    "utilization": "The share of deposited funds that is currently borrowed. High utilization can delay withdrawals.",
    "expected loss": "Loss probability times the share of principal lost when it happens. The yield you give up for risk, on average.",
    "risk adjusted": "Supply APY minus expected loss. What you earn on average after modeled losses.",
    "risk adjusted apy": "Supply APY minus expected loss. What you earn on average after modeled losses.",
    "loss given default": "The share of principal lost when a loss event happens.",
    "coverage": "How much of the model ran on observed data instead of assumptions. Higher is better.",
    "supply apy": "What lenders earn now, annualized and compounded.",
    "borrow apy": "What borrowers pay now, annualized and compounded.",
    "outlook": "Where the grade is heading: stable, positive or negative.",
  };
  let tip;
  const showTip = (el) => {
    const k = el.dataset.tip; if (!k) return;
    tip = tip || Object.assign(document.createElement("div"), { className: "tip", role: "tooltip" }); document.body.appendChild(tip);
    tip.textContent = GLOSS[k] || k;
    const r = el.getBoundingClientRect(); tip.style.left = `${Math.min(Math.max(8, r.left), innerWidth - 300)}px`; tip.style.top = `${r.bottom + 8}px`;
    requestAnimationFrame(() => tip.classList.add("on"));
  };
  document.addEventListener("pointerover", (e) => { const t = e.target.closest?.("[data-tip]"); if (t) showTip(t); });
  document.addEventListener("pointerout", (e) => { if (e.target.closest?.("[data-tip]") && tip) tip.classList.remove("on"); });
  document.addEventListener("focusin", (e) => { const t = e.target.closest?.("[data-tip]"); if (t) showTip(t); });
  document.addEventListener("focusout", () => tip && tip.classList.remove("on"));

  /* count up numbers, preserving prefix and suffix */
  const countUp = (el) => {
    const txt = el.textContent, m = txt.match(/^([^0-9]*)([0-9][0-9,]*\.?[0-9]*)(.*)$/);
    if (!m || reduce) return;
    const [, pre, num, suf] = m, to = parseFloat(num.replace(/,/g, "")), dec = (num.split(".")[1] || "").length, comma = num.includes(",");
    const t0 = performance.now(), dur = 900;
    const f = (n) => { const v = n.toFixed(dec); return comma ? Number(v).toLocaleString("en-US", { minimumFractionDigits: dec, maximumFractionDigits: dec }) : v; };
    const step = (t) => { const p = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - p, 3); el.textContent = pre + f(to * e) + suf; if (p < 1) requestAnimationFrame(step); else el.textContent = txt; };
    el.textContent = pre + f(0) + suf; requestAnimationFrame(step);
  };

  /* reveal on scroll */
  const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } }), { threshold: 0.08 });
  const counted = new WeakSet();

  const enhance = () => {
    /* tooltips on column heads and labels */
    document.querySelectorAll(".grid th, .metric-label, .sub-title, .pill, .rating-head .pill").forEach((el) => {
      if (el.dataset.tip !== undefined || el.children.length > 1) return;
      const k = el.textContent.trim().toLowerCase().replace(/\s+\d.*$/, "");
      if (GLOSS[k]) { el.dataset.tip = k; el.tabIndex = 0; }
    });
    /* rolling labels on nav and hero pills */
    document.querySelectorAll("#nav a, .cta .pillbtn").forEach((a) => {
      if (a.querySelector(".roll")) return;
      const t = a.textContent; a.textContent = ""; const r = document.createElement("span"); r.className = "roll"; r.innerHTML = `<span>${t}</span><span aria-hidden="true">${t}</span>`; a.appendChild(r);
    });
    /* reveal */
    document.querySelectorAll("#view-home .section, #view-detail .section, .metrics .metric, .verdict, .rating-head").forEach((el, i) => {
      if (el.classList.contains("rv")) return;
      el.classList.add("rv"); el.style.setProperty("--d", `${Math.min(i % 7, 6) * 45}ms`); io.observe(el);
    });
    /* counters */
    document.querySelectorAll(".metric-value").forEach((el) => { if (counted.has(el)) return; counted.add(el); const o = new IntersectionObserver((es) => { if (es[0].isIntersecting) { countUp(el); o.disconnect(); } }); o.observe(el); });
  };
  setTimeout(() => document.querySelectorAll(".rv:not(.in)").forEach((el) => el.classList.add("in")), 2500);

  let pend;
  new MutationObserver(() => { clearTimeout(pend); pend = setTimeout(enhance, 60); }).observe(document.body, { childList: true, subtree: true });

  /* aurora and shiny word in the hero */
  const hero = document.querySelector("#view-home .hero");
  if (hero && !hero.querySelector(".aurora")) hero.insertAdjacentHTML("afterbegin", '<div class="aurora" aria-hidden="true"><i></i><i></i><i></i></div>');
  const title = document.querySelector("#view-home .page-title");
  if (title && !title.querySelector(".shine")) title.innerHTML = title.innerHTML.replace("onchain lending", '<span class="shine">onchain lending</span>');

  /* search hint in the top bar */
  const meta = document.getElementById("topbar-meta");
  if (meta && !document.getElementById("kbd")) meta.insertAdjacentHTML("beforebegin", '<button type="button" class="kbd" id="kbd">Search <kbd>⌘K</kbd></button>');
  document.getElementById("kbd")?.addEventListener("click", () => typeof openSearch === "function" && openSearch());

  /* marquee ticker of the biggest rated markets */
  window.renderTicker = function () {
    const box = document.getElementById("ticker"); if (!box || box.dataset.done || typeof live !== "function") return;
    const rows = live().filter((m) => m.grade && m.grade !== "NR").sort((a, b) => (b.supplyUsd ?? 0) - (a.supplyUsd ?? 0)).slice(0, 16);
    if (rows.length < 6) return;
    const one = rows.map((m) => `<a class="tick" href="#/market/${enc(m.id)}"><span class="grade ${gradeClass(m.grade)}">${esc(m.grade)}</span><b>${esc(m.collateralSymbol)} / ${esc(m.loanSymbol)}</b><span class="dim">${apy(m.supplyApy)}</span></a>`).join("");
    box.innerHTML = `<div class="tick-track">${one}${one}</div>`; box.dataset.done = "1";
  };

  /* density toggle on the market table */
  const sec = document.getElementById("markets")?.closest(".section")?.querySelector(".controls");
  if (sec && !document.getElementById("dense")) { sec.insertAdjacentHTML("beforeend", '<button type="button" class="btn" id="dense">Compact rows</button>'); document.getElementById("dense").addEventListener("click", (e) => { const on = document.getElementById("markets").classList.toggle("dense"); e.currentTarget.textContent = on ? "Comfortable rows" : "Compact rows"; }); }

  /* hook into the home render so the ticker appears with the data */
  const prev = window.renderHomeCharts;
  if (prev) window.renderHomeCharts = function () { prev(); window.renderTicker(); enhance(); };
  enhance();
})();
