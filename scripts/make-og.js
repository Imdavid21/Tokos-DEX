// Draws site/og.png (1200 by 630) from the real ladder on the built home page.
// usage: node scripts/build-pages.mjs --out DIR, serve DIR, then node scripts/make-og.js http://localhost:PORT
const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1400, height: 735 }, deviceScaleFactor: 1200 / 1400 });
  await p.goto(process.argv[2] + "/", { waitUntil: "load" });
  await p.addStyleTag({ content: ".fresh,.top nav,.top .hb,.by,form[data-search]{display:none!important}html{scrollbar-width:none}" });
  await p.evaluate(async () => { await document.fonts.ready; document.querySelectorAll("img").forEach((i) => { i.loading = "eager"; }); });
  await p.waitForTimeout(500);
  await p.screenshot({ path: process.argv[3] || "site/og.png" });
  await b.close();
})();
