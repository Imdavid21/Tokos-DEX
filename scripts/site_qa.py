#!/usr/bin/env python3
"""Browser QA for the site. Builds it the way Vercel does (scripts/build-pages.mjs), serves it with clean URLs and a
404 page, drives Chromium with and without JavaScript, and checks the pages, the crawler files and the JSON API against
numbers recomputed here from the committed JSON, including an independent QEL integration.

  pip install playwright && playwright install chromium
  python3 scripts/site_qa.py            # CHROME=/path overrides the browser binary
"""
import http.server, json, math, os, subprocess, sys, tempfile, threading, re, urllib.parse, urllib.request
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
FAILS, PASSES = [], 0


def check(ok, name, detail=""):
    global PASSES
    if ok:
        PASSES += 1
        print(f"ok   {name}")
    else:
        FAILS.append(name)
        print(f"FAIL {name} {detail}")


def serve():
    """Builds the site into a temp dir and serves it like Vercel with cleanUrls: /e/x serves e/x.html, misses get 404.html."""
    root = Path(tempfile.mkdtemp())
    class Clean(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a): pass
        def do_GET(self):
            rel = urllib.parse.unquote(urllib.parse.urlsplit(self.path).path).lstrip("/")
            cands = [root / rel / "index.html", root / (rel + ".html"), root / rel] if rel else [root / "index.html"]
            f = next((c for c in cands if c.is_file() and root.resolve() in c.resolve().parents), None)
            code = 200 if f else 404
            f = f or root / "404.html"
            body = f.read_bytes()
            self.send_response(code)
            self.send_header("Content-Type", self.guess_type(str(f)))
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Clean)
    base = f"http://127.0.0.1:{srv.server_address[1]}/"
    subprocess.run(["node", "scripts/build-pages.mjs", "--out", str(root)], cwd=ROOT, check=True, stdout=subprocess.DEVNULL,
                   env={**os.environ, "SITE_URL": base.rstrip("/")})
    srv.root = root
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, base


def fetch(url):
    """Plain HTTP GET without proxies, as a crawler would see the page. Returns status, text and headers."""
    op = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    try:
        r = op.open(url, timeout=20)
        return r.status, r.read().decode("utf8"), r.headers
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode("utf8"), e.headers


def norm_cdf(x): return 0.5 * (1 + math.erf(x / math.sqrt(2)))


def qel(p, med, sigma):
    """Independent trapezoid integration of E(t) f(t) over the lognormal arrival density."""
    mu = math.log(med); dt = 0.01; tot = 0.0; prev = 0.0
    t = dt
    while t < 200:
        cdf = norm_cdf((math.log(t) - mu) / sigma)
        f = cdf - prev; prev = cdf
        tm = t - dt / 2
        e = p["e0"] if tm <= p["availYears"] else p["dormant"] + (p["e0"] - p["dormant"]) * 2 ** (-(tm - p["availYears"]) / p["halfLifeYears"])
        tot += e * f
        t += dt
    return tot


def main():
    q = json.load(open(ROOT / "data/latest/quantum.json"))
    reg = json.load(open(ROOT / "data/quantum/registry.json"))
    ents = q["entities"]
    for e in ents:
        if "p" in e:
            e.update(q["profiles"][e["p"]])
            e["breakdown"] = [{"stage": True}] + e["inputs"]
    ids = [e["id"] for e in ents]
    check(len(ids) == len(set(ids)), "entity ids are unique")
    check(all(r["id"] in set(ids) or q.get("aliases", {}).get(r["id"]) in set(ids) for r in reg["chains"] + reg["assets"] + reg["institutions"]), "every registry row becomes an entity or merges into one")
    check(len([e for e in ents if e["sector"] == "chain"]) >= len(reg["chains"]) + 100, "the live universe adds chains beyond the registry")
    check(len([e for e in ents if e["sector"] == "asset"]) >= len(reg["assets"]) + 100, "the live universe adds assets beyond the registry")
    check(len(ents) >= 500, "at least 500 entities are tracked", str(len(ents)))
    check(all(e["market"] is None or e["market"]["value"] is None or e["market"]["value"] >= 0 for e in ents if "market" in e), "market values are not negative")
    valid = {b["grade"] for b in q["gradeBands"]}
    rated = [e for e in ents if e["rated"]]
    unrated = [e for e in ents if not e["rated"]]
    check(all(e["grade"] in valid for e in rated), "rated entities carry a valid grade")
    check(len(unrated) == 0, "every entity is graded, evidence or default")
    check(all(e["stageStatus"] == "default" for e in ents if e["rated"] and e["stage"] == 0 and e["sector"] not in ("chain", "asset", "perp_dex")), "institutions at stage 0 are marked default")
    check(all(e["sector"] in {s["id"] for s in q["sectors"]} for e in ents), "every entity sector is declared")
    check(sum(s["count"] for s in q["sectors"]) == len(ents), "sector counts add up to the entities")
    check(all(s["rated"] == len([e for e in ents if e["sector"] == s["id"] and e["rated"]]) for s in q["sectors"]), "sector graded counts match")
    check(all(e["qel"]["early"] > e["qel"]["baseline"] > e["qel"]["late"] for e in rated), "early above baseline above late for every graded entity")
    bands = sorted([(b["below"] if b["below"] is not None else 9, b["grade"]) for b in q["gradeBands"]])
    gr = lambda v: next(g for b, g in bands if v < b)
    check(all(gr(e["qel"]["baseline"]) == e["grade"] for e in rated), "grades match the published bands")
    check(all(e["sources"] and all(s["url"].startswith("https://") for s in e["sources"]) for e in rated if e["stageStatus"] not in ("default",)), "every evidenced entity links https sources")
    check(all(not e["sources"] for e in rated if e["stageStatus"] == "default" and e["sector"] == "chain" and e.get("discovered")), "discovered chains claim no sources")
    check(all(e["stageStatus"] in q["statusKey"] for e in ents), "every status is in the status key")
    check(all(e["indicative"] for e in rated if e["sector"] not in ("chain", "asset", "perp_dex")), "institution grades are flagged indicative")
    by = {e["id"]: e for e in ents}
    check(all(c["id"] in by for e in ents if e["sector"] == "asset" for c in e["chains"]), "every asset chain resolves to an entity")
    check(all(len(e["breakdown"]) == 5 for e in rated), "five breakdown rows per graded entity")
    check(all(p["kind"] in ("structural", "measured", "proxy", "assumption") for p in q["parameters"].values()), "parameter kinds are valid")
    check(all(p["kind"] in ("structural", "measured") or True for p in q["parameters"].values()) and all(p["sources"] or p["kind"] == "assumption" for p in q["parameters"].values()), "only assumptions may lack a source")
    ds = q["parameters"]["yearsPerStage"]["dataset"]
    check(all(abs(d["years"] - (((__import__("datetime").date.fromisoformat(d["activated"]) - __import__("datetime").date.fromisoformat(d["created"])).days) / 365.25)) < 0.02 for d in ds), "latency dataset years match the dates")
    # independent recompute for one entity per distinct stage and parameter set
    seen = set()
    for e in rated:
        key = (e["stage"], e["params"]["e0"])
        if key in seen: continue
        seen.add(key)
        sc = q["scenarios"]["baseline"]
        v = qel(e["params"], sc["medianYears"], sc["sigma"])
        check(abs(v - e["qel"]["baseline"]) < 0.004, f"independent QEL matches for stage {e['stage']} e0 {e['params']['e0']}", f"{v:.4f} vs {e['qel']['baseline']}")
    eth = next(e for e in ents if e["id"] == "ethereum"); usdc = next(e for e in ents if e["id"] == "usdc")
    check(all(e["qel"]["baseline"] == max(by[c["id"]]["qel"]["baseline"] for c in e["chains"]) for e in ents if e["sector"] == "asset"), "every asset takes the worst tracked chain")
    check(all(abs(sum(c["share"] for c in e["chains"]) - 1) < 1.0 and all(c["share"] >= 0.05 for c in e["chains"]) for e in ents if e["id"].startswith("stable-")), "stablecoins track chains holding 5% or more of supply")
    site_text = "".join((ROOT / f).read_text() for f in ("site/index.html", "site/app.js", "site/render.js"))
    check(not (ROOT / "data/latest/entities.csv").exists() and "entities.csv" not in site_text, "no csv export")
    check('href="data/latest/quantum.json"' not in site_text and 'href="/data/latest/quantum.json"' not in site_text, "no public json link")
    banned = re.compile(r"\b(lending|lender|borrow\w*|loss grade|PSL|vault)\b", re.I)
    check(not banned.search(site_text.replace("tokos-lending.vercel.app", "")), "site copy has no other lending terms")

    srv, base = serve()
    hk = json.load(open(ROOT / "data/hacks/hacks.json"))
    nb = len([e for e in ents if e["sector"] == "bank"])
    rows_of = lambda html: (re.search(r'<tbody id="rows">(.*?)</tbody>', html, re.S) or re.search("()", "")).group(1).count("<tr")
    # What a crawler sees: plain HTTP, no JavaScript
    st, html, _ = fetch(base + "e/ethereum")
    ans = re.search(r'<p class="lede answer">(.*?)</p>', html, re.S)
    check(st == 200 and ans is not None and eth["grade"] in ans.group(1) and f"{eth['qel']['baseline'] * 100:.1f}%" in ans.group(1), "an entity page answers in plain HTML", ans.group(1)[:90] if ans else str(st))
    check(f'<link rel="canonical" href="{base}e/ethereum">' in html and "<title>Ethereum quantum readiness: " in html, "entity pages carry a canonical path URL and a descriptive title")
    ld = [json.loads(m) for m in re.findall(r'<script type="application/ld\+json">(.*?)</script>', html, re.S)]
    check(len(ld) == 1 and "@graph" in ld[0] and eth["name"] in json.dumps(ld[0]), "entity pages carry structured data")
    check('type="application/json" href="/api/v1/entities/ethereum.json"' in html, "entity pages point to their JSON")
    st, html, _ = fetch(base)
    check(st == 200 and rows_of(html) == min(60, len(ents)), "home lists the first page in plain HTML", str(rows_of(html)))
    st, html, _ = fetch(base + "s/bank")
    check(st == 200 and rows_of(html) == nb, "a sector page lists every entity in plain HTML", str(rows_of(html)))
    st, html, _ = fetch(base + "hacks")
    check(st == 200 and html.count('<details class="hrow"') == len(hk["incidents"]) and "defillama.com/hacks" in html, "hacks page lists every incident and credits DefiLlama")
    st, html, _ = fetch(base + "method")
    check(st == 200, "method page is served in plain HTML")
    for path in ("roadmap", "changes", "agents", "research"):
        st, html, _ = fetch(base + path)
        check(st == 200 and f'<link rel="canonical" href="{base}{path}">' in html and "<h1>" in html, f"{path} page is served at a clean path")
    st, html, _ = fetch(base + "research")
    cites = set(re.findall(r'class="cite" href="#(ref-\d+)"', html)); refs = set(re.findall(r'<li id="(ref-\d+)"', html))
    check(st == 200 and len(refs) >= 30 and cites == refs and '"@type":"Article"' in html and html.count("<figure") >= 5, "research note is in plain HTML and every citation resolves to a reference", f"{len(cites)} cites, {len(refs)} refs")
    st, html, _ = fetch(base + "no/such/page")
    check(st == 404 and "Page not found" in html and '<meta name="robots" content="noindex">' in html, "unknown paths get a 404 page that is not indexed")
    st, txt, _ = fetch(base + "robots.txt")
    check(st == 200 and f"Sitemap: {base}sitemap.xml" in txt and all(f"User-agent: {b}" in txt for b in ("GPTBot", "OAI-SearchBot", "ClaudeBot", "Claude-SearchBot", "PerplexityBot")) and "Disallow" not in txt, "robots.txt welcomes AI crawlers and names the sitemap")
    st, txt, _ = fetch(base + "sitemap.xml")
    locs = re.findall(r"<loc>(.*?)</loc>", txt)
    check(len(locs) == len(ents) + len(q["sectors"]) + 7 and len(set(locs)) == len(locs) and all(l.startswith(base) for l in locs), "sitemap lists every page once", str(len(locs)))
    st, txt, _ = fetch(base + "llms.txt")
    inst = [e for e in ents if e["rated"] and e["sector"] not in ("chain", "asset", "perp_dex")]
    check(st == 200 and txt.startswith("# PQAI") and "llms-full.txt" in txt and all(e["name"] in txt for e in inst), "llms.txt maps the site and names every graded institution")
    st, txt, _ = fetch(base + "llms-full.txt")
    check(st == 200 and all(e["name"] in txt for e in ents) and "CC BY 4.0" in txt, "llms-full.txt holds every entity with credits")
    api = json.loads(fetch(base + "api/v1/entities.json")[1])
    check(api["count"] == len(ents) == len(api["entities"]) and api["cite"], "the JSON API lists every entity")
    one = json.loads(fetch(base + "api/v1/entities/ethereum.json")[1])
    check(one["grade"] == eth.get("gradeFine", eth["grade"]) and one["answer"] and one["cite"] and one["url"] == f"{base}e/ethereum", "the JSON API serves one entity with an answer and a citation")
    oa = json.loads(fetch(base + "api/v1/openapi.json")[1])
    check(oa["openapi"].startswith("3.1") and "/api/v1/search" in oa["paths"], "the OpenAPI description covers the API")
    hj = json.loads(fetch(base + "api/v1/hacks.json")[1])
    check(hj["count"] == len(hj["incidents"]) == len(hk["incidents"]) and "DefiLlama" in hj["credit"], "the hacks JSON carries every incident and its credit")
    with sync_playwright() as pw:
        kw = {"executable_path": os.environ["CHROME"]} if os.environ.get("CHROME") else {}
        br = pw.chromium.launch(**kw, args=["--no-sandbox"])
        # Without JavaScript the prerendered pages still read
        nojs = br.new_context(java_script_enabled=False).new_page()
        nojs.goto(base + "e/jpmorgan")
        check("Indicative grade" in nojs.inner_text("#view") and nojs.locator(".answer").count() == 1, "an institution page reads without JavaScript")
        nojs.goto(base + "s/bank")
        check(nojs.locator("#rows tr").count() == nb, "a sector table reads without JavaScript")
        nojs.context.close()
        pg = br.new_page(viewport={"width": 1280, "height": 900})
        errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.on("console", lambda m: errs.append(m.text) if m.type == "error" and (m.location.get("url") or base).startswith(base) and "coingecko" not in m.text and "llama.fi" not in m.text and "status of 404" not in m.text else None)
        def go(h, wait=500):
            pg.goto(base + h); pg.wait_for_timeout(wait)
        cnt = lambda: pg.text_content("#count")
        go("", 1200)
        nrows = pg.locator("#rows tr").count()
        check(nrows == min(60, len(ents)), "home lists the first page of entities", str(nrows))
        check(pg.locator("#more").is_visible(), "show more is offered")
        pg.click("#more"); pg.wait_for_timeout(200)
        check(pg.locator("#rows tr").count() == min(120, len(ents)), "show more adds a page")
        check("Value tracked" in pg.inner_text("#tiles") and "Value exposed" in pg.inner_text("#tiles"), "tiles show value tracked and exposed")
        check(pg.locator(".cards .card").count() == len(q["sectors"]) + 1, "one card per sector plus all")
        check(pg.locator("#nav a").count() == 4 and pg.locator("#nav a.on").inner_text() == "Grades", "header lists four pages and marks the current one")
        # filters
        pg.click('.cards .card[href="/s/bank"]'); pg.wait_for_timeout(200)
        check(f"of {nb} matching" in cnt() and pg.evaluate("location.pathname") == "/s/bank", "sector filter shows banks only and moves to the sector path", cnt()[:60])
        pg.check("#ro"); pg.wait_for_timeout(200)
        nbr = len([e for e in ents if e["sector"] == "bank" and e["stageStatus"] != "default"])
        check(pg.locator("#rows tr").count() == nbr, "evidence only filter narrows banks", str(pg.locator("#rows tr").count()))
        pg.uncheck("#ro"); pg.select_option("#fcountry", "UK"); pg.wait_for_timeout(200)
        nuk = len([e for e in ents if e["sector"] == "bank" and e["country"] == "UK"])
        check(f"of {nuk} matching" in cnt(), "country filter narrows banks", cnt()[:60])
        pg.click("#clear"); pg.wait_for_timeout(200)
        check(f"of {len(ents)} matching" in cnt() and pg.evaluate("location.pathname") == "/", "clear resets every filter")
        pg.select_option("#fkind", "stablecoin"); pg.wait_for_timeout(200)
        ns = len([e for e in ents if e.get("assetKind") == "stablecoin"])
        check(f"of {ns} matching" in cnt(), "asset type filter shows stablecoins", cnt()[:60])
        pg.click("#clear"); pg.select_option("#fev", "primary"); pg.wait_for_timeout(200)
        np_ = len([e for e in ents if e["stageStatus"] == "primary"])
        check(f"of {np_} matching" in cnt(), "evidence filter works", cnt()[:60])
        pg.click("#clear"); pg.select_option("#fstage", "2"); pg.wait_for_timeout(200)
        n2 = len([e for e in ents if e["stage"] == 2])
        check(f"of {n2} matching" in cnt(), "stage filter works", cnt()[:60])
        pg.click("#clear"); pg.select_option("#fev", "default"); pg.wait_for_timeout(200)
        nn = len([e for e in ents if e["stageStatus"] == "default"])
        check(f"of {nn} matching" in cnt(), "default evidence filter works", cnt()[:60])
        pg.click("#clear"); pg.fill("#q", "jpmorgan"); pg.wait_for_timeout(200)
        check(pg.locator("#rows tr").count() == 1, "search finds one match")
        pg.fill("#q", ""); pg.click("th[data-k=name]"); pg.wait_for_timeout(200)
        first = pg.locator("#rows tr td a").first.inner_text()
        check(first == sorted([e["name"] for e in ents], key=str.lower)[0], "name sort starts at the first name", first)
        pg.click("th[data-k=name]"); pg.wait_for_timeout(200)
        first = pg.locator("#rows tr td a").first.inner_text()
        check(first == sorted([e["name"] for e in ents], key=str.lower)[-1], "second click on name sorts descending", first)
        # links move between pages without a reload, and back returns
        go("")
        pg.evaluate("window.__spa = 1")
        target = pg.locator("#rows tr td a").first
        href = target.get_attribute("href")
        target.click(); pg.wait_for_timeout(300)
        check(pg.evaluate("location.pathname") == href and pg.evaluate("window.__spa") == 1 and pg.locator("#egauge .gauge").count() == 1, "a link opens an entity page without a reload", href)
        pg.go_back(); pg.wait_for_timeout(300)
        check(pg.evaluate("location.pathname") == "/" and pg.locator("#rows tr").count() > 0 and pg.evaluate("window.__spa") == 1, "back returns to the grades without a reload")
        go("")
        pg.evaluate("document.getElementById('list').scrollIntoView()"); pg.wait_for_timeout(800); y0 = pg.evaluate("scrollY")
        pg.locator('.cards .card[href="/s/bank"]').click(); pg.wait_for_timeout(400)
        check(y0 > 300 and pg.evaluate("scrollY") > 300 and pg.evaluate("location.pathname") == "/s/bank", "a sector card keeps the scroll position", f"{y0} {pg.evaluate('scrollY')} {pg.evaluate('location.pathname')}")
        go("method"); go("#/e/ethereum")
        check(pg.evaluate("location.pathname") == "/e/ethereum" and pg.locator("#egauge .gauge").count() == 1, "old hash links move to the path URL")
        pg.evaluate("location.hash = '#/roadmap'"); pg.wait_for_timeout(300)
        check(pg.evaluate("location.pathname") == "/roadmap" and pg.locator(".rrow").count() > 0, "a hash change to an old route moves to its path")
        go("s/payments")
        check(f"of {len([e for e in ents if e['sector'] == 'payments'])} matching" in cnt(), "sector route filters the table")
        # entities
        go("e/ethereum")
        body = pg.inner_text("#view")
        check(eth["grade"] in body and f"{eth['qel']['baseline'] * 100:.1f}%" in body, "chain page shows grade and QEL")
        check(pg.locator("table").count() >= 2 and pg.locator("#egauge .gauge").count() == 1 and pg.locator("#side .scard").count() >= 2, "chain page has gauge, side cards and tables")
        check("Sensitivity" in body or "range" in body, "chain page shows the sensitivity line")
        check(pg.locator(".rbox .rrow").count() == 1 and "Public roadmap" in body, "chain page shows its public roadmap row")
        check("Hacks database since AI" in body and pg.locator('a[href="/hacks?e=ethereum"]').count() == 1, "chain page links its hacks")
        go("e/usdc")
        check(pg.locator("h2", has_text="Chains tracked").count() == 1 and pg.locator("h2", has_text="Issuer").count() == 1, "asset page shows chains and issuer")
        go("e/jpmorgan")
        check("Indicative grade" in pg.inner_text("#view"), "institution page flags the indicative grade")
        go("e/bybit")
        check("graded C3 by default" in pg.inner_text("#view") or "by default" in pg.inner_text("#view"), "default institution says its grade is a default")
        check(pg.locator(".rbox .rrow").count() == 1, "default institution still shows its public roadmap row")
        check("What we checked" in pg.inner_text("#view"), "default institution shows its review")
        go("e/goldman-sachs")
        check("Market cap" in pg.inner_text("#view") and "GS" in pg.inner_text("#view"), "unrated listed bank shows its market cap")
        go("e/does-not-exist")
        check("No entity" in pg.inner_text("#view") or "Page not found" in pg.inner_text("#view"), "unknown id shows a message")
        # roadmap, changes, method
        go("roadmap")
        check(pg.locator("#nav a.on").inner_text() == "Roadmap", "header marks the roadmap page")
        check(pg.locator(".rrow").count() == len([r for r in q["tracker"]["rows"] if r["kind"] == "chain"]), "roadmap lists every chain row")
        check("CC BY 4.0" in pg.inner_text("#view") and "postaistatus.com" in pg.inner_html("#view"), "roadmap credits its source and license")
        pg.click("#rmtabs button[data-t=infra]"); pg.wait_for_timeout(200)
        check(pg.locator(".rrow").count() == len([r for r in q["tracker"]["rows"] if r["kind"] == "infra"]), "roadmap infrastructure tab lists every row")
        pg.locator(".rrow summary").first.click(); pg.wait_for_timeout(100)
        check(pg.locator(".rrow[open] .rdet .src a").count() >= 1, "an opened roadmap row shows source links")
        go("changes")
        check(pg.locator(".chg li").count() >= 1, "changes page lists entries")
        go("method")
        check(pg.locator("table").count() >= 3, "method page shows parameter and dataset tables")
        check("Independence" in pg.inner_text("#view") and "Roadmap data" in pg.inner_text("#view"), "method page states independence and the roadmap source")
        # hacks and the agents page
        vis = lambda: pg.locator("#hlist .hrow:not([hidden])").count()
        go("hacks", 800)
        check(vis() == len(hk["incidents"]), "hacks page shows every incident", str(vis()))
        pg.check("#hai"); pg.wait_for_timeout(200)
        check(vis() == len([x for x in hk["incidents"] if x.get("ai")]) and str(vis()) in pg.inner_text("#hcount"), "the AI filter shows incidents that mention AI")
        pg.click("#hclear"); pg.fill("#hq", "bybit"); pg.wait_for_timeout(200)
        check(0 < vis() < 20, "hack search narrows the list", str(vis()))
        pg.click("#hclear"); pg.select_option("#hyear", "2024"); pg.wait_for_timeout(200)
        check(vis() == len([x for x in hk["incidents"] if x["date"].startswith("2024")]), "the year filter works")
        neth = len([1 for ids in q["hacks"]["links"].values() if "ethereum" in ids])
        go("hacks?e=ethereum", 800)
        check(vis() == neth, "an entity link filters the hacks to that entity", f"{vis()} vs {neth}")
        go("agents")
        check("/api/mcp" in pg.inner_text("#view") and pg.locator("#view table").first.locator("tbody tr").count() == 10, "agents page gives the MCP address and every tool")
        for path in ["", "e/ethereum", "e/jpmorgan", "s/bank", "roadmap", "changes", "method", "hacks", "agents", "research"]:
            pg.set_viewport_size({"width": 390, "height": 800}); go(path)
            check(pg.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"), f"no page overflow at 390px for /{path}")
            check(pg.evaluate("document.getElementById('theme').getBoundingClientRect().right <= document.getElementById('topbar').getBoundingClientRect().right"), f"header fits at 390px for /{path}")
        pg.set_viewport_size({"width": 1280, "height": 900})
        check(not errs, "no console errors", "; ".join(errs[:3]))
        # Design slop audit. The dashboard look is a deliberate choice and trips the tells listed here (glass header,
        # soft shadows, stat tiles, serif italic accent, numbered stage tracker). Any other tell fails, and text contrast always must pass.
        import slop_audit
        common = {"css_glassmorphism", "p8_glows"}
        home = common | {"p11_colored_card_borders", "p14_stat_banner", "p2_overused_font_combos", "p3_serif_italic_accent", "p7_gradients"}
        entity = common | {"p13_numbered_steps", "p11_colored_card_borders", "p7_gradients"}
        accepted = {"/": home, "/s/chain": home, "/e/ethereum": entity, "/e/jpmorgan": entity, "/roadmap": common | {"p14_stat_banner"}, "/research": common | {"p4_vibecode_purple"}}
        for theme, t, hits, detail in slop_audit.run(pg, base):
            extra = set(hits) - accepted.get(t, common)
            check(not extra, f"no new slop tells for {t} in {theme}", str(sorted(extra)))
            check("p6_low_contrast" not in hits, f"body text passes contrast for {t} in {theme}", str(detail))
        br.close()
    srv.shutdown()
    print(f"\n{PASSES} passed, {len(FAILS)} failed")
    sys.exit(1 if FAILS else 0)


if __name__ == "__main__":
    main()
