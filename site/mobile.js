/* Phone navigation: a bottom tab bar for the four jobs people come for, and a sheet for everything else. */
(function () {
  const I = {
    earn: '<path d="M4 17l5-5 4 4 7-8"/><path d="M14 8h6v6"/>',
    ratings: '<rect x="4" y="4" width="16" height="16" rx="4"/><path d="M8 15l2.5-6 2.5 6M9 13h3M15 9v6"/>',
    vaults: '<rect x="4" y="5" width="16" height="14" rx="3"/><circle cx="12" cy="12" r="3"/><path d="M12 9v-1M15 12h1"/>',
    stress: '<path d="M4 18h16"/><path d="M6 15l4-6 3 4 5-8"/>',
    more: '<circle cx="6" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="18" cy="12" r="1.3"/>',
  };
  const svg = (k) => `<svg viewBox="0 0 24 24" aria-hidden="true">${I[k]}</svg>`;
  const bar = document.createElement("nav");
  bar.className = "tabbar"; bar.setAttribute("aria-label", "Main");
  bar.innerHTML = `<a href="#/" data-sec="#/">${svg("earn")}Earn</a><a href="#/quantum" data-sec="#/quantum">${svg("ratings")}Quantum</a><a href="#/ratings" data-sec="#/ratings">${svg("ratings")}Loss</a><a href="#/vaults" data-sec="#/vaults">${svg("vaults")}Vaults</a><a href="#/stress" data-sec="#/stress">${svg("stress")}Stress</a><button type="button" id="more" aria-haspopup="dialog">${svg("more")}More</button>`;
  document.body.appendChild(bar);

  const sheet = document.createElement("div");
  sheet.className = "sheet"; sheet.setAttribute("role", "dialog"); sheet.setAttribute("aria-label", "More");
  sheet.innerHTML = `<div class="sheet-box"><div class="sheet-grab"></div>
    <button type="button" data-act="search">Search <span class="dim">markets, protocols, assets</span></button>
    <a href="#/exposure">Exposure <span class="dim">families, correlation, feeds</span></a>
    <a href="#/compare">Compare <span class="dim">up to five markets</span></a>
    <a href="#/alerts">Alerts <span class="dim">rating changes and thin exits</span></a>
    <a href="#/api">API <span class="dim">open data and badge</span></a>
    <a href="#/protocols">Explore <span class="dim">protocols, chains, assets</span></a>
    <a href="#/methodology">Method <span class="dim">and raw data</span></a>
    <button type="button" data-act="theme">Switch theme <span class="dim">light or dark</span></button></div>`;
  document.body.appendChild(sheet);
  const close = () => sheet.classList.remove("open");
  document.getElementById("more").addEventListener("click", () => sheet.classList.add("open"));
  sheet.addEventListener("click", (e) => {
    if (e.target === sheet || e.target.closest("a")) return close();
    const b = e.target.closest("[data-act]"); if (!b) return;
    close();
    if (b.dataset.act === "search" && typeof openSearch === "function") openSearch();
    if (b.dataset.act === "theme") document.getElementById("theme")?.click();
  });
  addEventListener("keydown", (e) => { if (e.key === "Escape") close(); });

  const mark = () => {
    const h = (location.hash || "#/").split("?")[0];
    const sec = h === "#/" ? "#/" : /^#\/quantum/.test(h) ? "#/quantum" : /^#\/(ratings|market)/.test(h) ? "#/ratings" : /^#\/vaults/.test(h) ? "#/vaults" : /^#\/stress/.test(h) ? "#/stress" : "more";
    bar.querySelectorAll("[data-sec]").forEach((a) => a.classList.toggle("on", a.dataset.sec === sec));
    document.getElementById("more").classList.toggle("on", sec === "more");
  };
  addEventListener("hashchange", mark); mark();

  /* the treemap gets a taller shape on a phone so labels stay readable */
  const prev = window.renderHomeCharts;
  if (prev && matchMedia("(max-width: 760px)").matches) {
    window.renderHomeCharts = function () {
      prev();
      const el = document.getElementById("charts-home"), svgEl = el?.querySelector("svg.treemap");
      if (svgEl && typeof treemapSvg === "function") svgEl.outerHTML = treemapSvg(live(), { limit: 40, W: 400, H: 520 });
    };
  }
})();
