// Tell Bing, Yandex and other IndexNow engines which pages changed.
// Usage: node scripts/indexnow.mjs          main pages, plus every name whose page changed in the last two days
//        node scripts/indexnow.mjs --all    every URL in the sitemap
// Sends nothing while the site is down: an address that answers with an error would be dropped from the index.
const SITE = (process.env.SITE_URL || "https://pqai.uddalak.xyz").replace(/\/+$/, "");
const KEY = "7c1f9a4e2b5d4d3c8a6e0f1b9d2c4a58";
const home = await fetch(SITE + "/").catch((e) => ({ status: e.message }));
const sm = home.status === 200 ? await fetch(`${SITE}/sitemap.xml`) : home;
if (sm.status !== 200) { console.log(`The site answers ${sm.status}, so nothing was sent.`); process.exit(0); }
const rows = [...(await sm.text()).matchAll(/<loc>([^<]+)<\/loc>(?:\s*<lastmod>([^<]+)<\/lastmod>)?/g)].map((m) => ({ url: m[1], mod: m[2] ?? "" }));
const since = new Date(Date.now() - 2 * 864e5).toISOString().slice(0, 10);
const urls = rows.filter((r) => process.argv.includes("--all") || !r.url.includes("/e/") || r.mod.slice(0, 10) >= since).map((r) => r.url);
for (let i = 0; i < urls.length; i += 9000) {
  const list = urls.slice(i, i + 9000);
  const r = await fetch("https://api.indexnow.org/indexnow", { method: "POST", headers: { "content-type": "application/json; charset=utf-8" }, body: JSON.stringify({ host: new URL(SITE).host, key: KEY, keyLocation: `${SITE}/${KEY}.txt`, urlList: list }) });
  console.log(`IndexNow ${r.status} for ${list.length} urls`);
  if (r.status >= 300) console.log(await r.text());
}
