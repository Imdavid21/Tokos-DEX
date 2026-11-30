/* Small behaviours that help reading: glossary tooltips, toasts, a search hint and compact rows.
   Decorative motion was removed on purpose: analysts read numbers, they do not wait for them. */
(function () {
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

  const enhance = () => {
    document.querySelectorAll('.grid th, .metric-label, .sub-title, .pill').forEach((el) => {
      if (el.dataset.tip !== undefined || el.children.length > 1) return;
      const k = el.textContent.trim().toLowerCase().replace(/\s+\d.*$/, '');
      if (GLOSS[k]) { el.dataset.tip = k; el.tabIndex = 0; }
    });
  };
  let pend;
  new MutationObserver(() => { clearTimeout(pend); pend = setTimeout(enhance, 60); }).observe(document.body, { childList: true, subtree: true });

  /* search hint in the top bar */
  const meta = document.getElementById("topbar-meta");
  if (meta && !document.getElementById("kbd")) meta.insertAdjacentHTML("beforebegin", '<button type="button" class="kbd" id="kbd">Search <kbd>⌘K</kbd></button>');
  document.getElementById("kbd")?.addEventListener("click", () => typeof openSearch === "function" && openSearch());
  /* density toggle on the market table */
  const sec = document.getElementById("markets")?.closest(".section")?.querySelector(".controls");
  if (sec && !document.getElementById("dense")) { sec.insertAdjacentHTML("beforeend", '<button type="button" class="btn" id="dense">Compact rows</button>'); document.getElementById("dense").addEventListener("click", (e) => { const on = document.getElementById("markets").classList.toggle("dense"); e.currentTarget.textContent = on ? "Comfortable rows" : "Compact rows"; }); }
  enhance();
})();
