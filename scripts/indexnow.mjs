// Tell Bing, Yandex and other IndexNow engines that pages changed. ChatGPT search and Copilot lean on the Bing index.
// Usage: node scripts/indexnow.mjs          core pages only
//        node scripts/indexnow.mjs --all    every URL in the sitemap
import fs from "node:fs";
const SITE = (process.env.SITE_URL || "https://pqai.uddalak.xyz").replace(/\/+$/, "");
const KEY = "7c1f9a4e2b5d4d3c8a6e0f1b9d2c4a58";
const core = ["/", "/changes", "/research", "/method", "/roadmap", "/hacks", "/agents", "/s/chain", "/s/asset", "/s/bank", "/s/payments", "/s/market_infra", "/s/central_bank", "/s/crypto_firm"].map((p) => SITE + p);
let urls = core;
if (process.argv.includes("--all")) {
  const xml = fs.existsSync("dist/sitemap.xml") ? fs.readFileSync("dist/sitemap.xml", "utf8") : await (await fetch(`${SITE}/sitemap.xml`)).text();
  urls = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
}
const host = new URL(SITE).host;
for (let i = 0; i < urls.length; i += 9000) {
  const r = await fetch("https://api.indexnow.org/indexnow", { method: "POST", headers: { "content-type": "application/json; charset=utf-8" }, body: JSON.stringify({ host, key: KEY, keyLocation: `${SITE}/${KEY}.txt`, urlList: urls.slice(i, i + 9000) }) });
  console.log(`IndexNow ${r.status} for ${Math.min(9000, urls.length - i)} urls`);
  if (r.status >= 300) console.log(await r.text());
}
