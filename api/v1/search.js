// GET /api/v1/search?q=ethereum[&sector=chain][&limit=10]: entities matching a name, symbol, country, sector or question.
// Exact names come first, and a general question gives entities with evidence before the ones at the default.
// For agents and GPT actions that cannot use MCP. Same data and citations as the pages.
const lib = require("../../lib/indenture.js");

module.exports = (req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "public, max-age=300, s-maxage=3600");
  const u = new URL(req.url, "http://x"), q = (u.searchParams.get("q") || "").slice(0, 120), wanted = u.searchParams.get("sector");
  const limit = Math.max(1, Math.min(50, parseInt(u.searchParams.get("limit") || "10", 10) || 10));
  if (!q.trim()) { res.statusCode = 400; return res.end(JSON.stringify({ error: "Pass q, such as /api/v1/search?q=ethereum" })); }
  const { Q } = lib.data(), sector = wanted ? lib.sectorOf(wanted) : null;
  if (wanted && !sector) { res.statusCode = 400; return res.end(JSON.stringify({ error: `No sector is named "${wanted.slice(0, 80)}". The sectors are ${Q.sectors.map((s) => s.id).join(", ")}.` })); }
  const hits = lib.search(q, { limit: 200, kinds: ["entity"] })
    .map((r) => Q.byId.get(r.id.slice(7))).filter((e) => e && (!sector || e.sector === sector)).slice(0, limit);
  res.end(JSON.stringify({ query: q, referenceDate: Q.referenceDate, version: Q.version, count: hits.length, results: hits.map((e) => ({ ...lib.entityJSON(e, true), answer: lib.R.answer(e), cite: lib.R.cite(e) })) }));
};
