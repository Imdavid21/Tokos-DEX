/* Indenture grade badge. Usage:
   <span data-indenture="MARKET_ID"></span><script async src="https://HOST/embed.js"></script>
   Reads data/latest/ratings.json from the host that serves this script. No tracking, no cookies. */
(() => {
  const self = document.currentScript || [...document.scripts].find((s) => /embed\.js/.test(s.src));
  const base = self ? new URL(".", self.src).href : new URL(".", location.href).href;
  let cache;
  const load = () => (cache ??= fetch(base + "data/latest/ratings.json").then((r) => r.json()));
  const tone = (g) => (["AAA", "AA", "A", "BBB"].includes(g) ? "#2e8a6c" : ["BB", "B"].includes(g) ? "#b4842e" : "#c4604a");
  const pct = (p) => (p == null ? "n/a" : p < 0.001 ? "<0.1%" : (p * 100).toFixed(p < 0.1 ? 2 : 1) + "%");
  async function run() {
    const nodes = document.querySelectorAll("[data-indenture]:not([data-indenture-done])");
    if (!nodes.length) return;
    let data;
    try { data = await load(); } catch { return; }
    const by = new Map(data.ratings.map((r) => [r.id, r]));
    for (const el of nodes) {
      el.setAttribute("data-indenture-done", "1");
      const r = by.get(el.getAttribute("data-indenture"));
      const a = document.createElement("a");
      a.href = base + "#/market/" + encodeURIComponent(el.getAttribute("data-indenture"));
      a.target = "_blank"; a.rel = "noopener";
      a.title = r ? `Indenture grade ${r.grade}. Modeled chance of losing more than 1% of principal within a year: ${pct(r.psl)}.` : "Not rated by Indenture";
      a.style.cssText = "display:inline-flex;align-items:center;gap:6px;padding:2px 9px 2px 3px;border:1px solid rgba(128,128,128,.35);border-radius:999px;font:500 12px/1.4 system-ui,sans-serif;color:inherit;text-decoration:none;background:transparent";
      const g = document.createElement("b");
      g.textContent = r ? r.grade : "NR";
      g.style.cssText = `padding:1px 8px;border-radius:999px;color:#fff;background:${r ? tone(r.grade) : "#888"};font-weight:600`;
      const t = document.createElement("span");
      t.textContent = r ? `PSL ${pct(r.psl)} · Indenture` : "Not rated · Indenture";
      a.append(g, t); el.replaceChildren(a);
    }
  }
  window.IndentureBadge = { run };
  run();
})();
