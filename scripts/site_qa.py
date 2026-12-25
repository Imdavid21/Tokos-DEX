#!/usr/bin/env python3
"""Browser QA for the site. Builds it the way Vercel does (scripts/build-pages.mjs), serves it with clean URLs and a
404 page, drives Chromium with and without JavaScript, and checks the pages, the crawler files and the JSON API against
numbers recomputed here from the committed JSON, including an independent QEL integration.

  pip install playwright && playwright install chromium
  python3 scripts/site_qa.py            # CHROME=/path overrides the browser binary
  python3 scripts/site_qa.py --part ui --base http://localhost:PORT/   # one part against a built site

The run builds once, then the parts (data, crawl, ui, pages, fit, slop) run side by side, each in its own process.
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
            try: self.wfile.write(body)
            except (BrokenPipeError, ConnectionResetError): pass  # the browser moved on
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


def part_data(q, ents, by, base):
    reg = json.load(open(ROOT / "data/quantum/registry.json"))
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
    site_text = "".join((ROOT / f).read_text() for f in ("site/index.html", "site/app.js", "site/render.js", "site/view.js", "site/note.js"))
    check(not (ROOT / "data/latest/entities.csv").exists() and "entities.csv" not in site_text, "no csv export")
    check('href="data/latest/quantum.json"' not in site_text and 'href="/data/latest/quantum.json"' not in site_text, "no public json link")
    banned = re.compile(r"\b(lending|lender|borrow\w*|loss grade|PSL|vault)\b", re.I)
    check(not banned.search(site_text), "site copy has no other lending terms")


own = lambda e: e["stageStatus"] != "default" and e["sector"] not in ("asset", "perp_dex")
solid = lambda e: e["stageStatus"] != "default"
text_of = lambda h: __import__("html").unescape(re.sub(r"<[^>]+>", "", h))


def part_crawl(q, ents, by, base):
    """What a crawler sees: plain HTTP, no JavaScript."""
    hk = json.load(open(ROOT / "data/hacks/hacks.json")); eth = by["ethereum"]
    page = lambda p: fetch(base + p)
    st, html, _ = page("e/ethereum")
    lede = re.search(r'<p class="lede">(.*?)</p>', html, re.S)
    check(st == 200 and lede and eth["gradeFine"] in lede.group(1) and f"{eth['qel']['baseline'] * 100:.1f}%" in lede.group(1), "an entity page answers in its first paragraph", lede.group(1)[:90] if lede else str(st))
    check(f'<link rel="canonical" href="{base}e/ethereum">' in html and f"<title>Is Ethereum quantum safe? Stage {eth['stage']} of 5, grade {eth['gradeFine']}" in html, "entity pages carry a canonical path URL and a title with the grade")
    ld = [json.loads(m) for m in re.findall(r'<script type="application/ld\+json">(.*?)</script>', html, re.S)]
    check(ld and "Ethereum" in json.dumps(ld) and eth["gradeFine"] in json.dumps(ld), "entity pages carry structured data with the grade")
    check('type="application/json" href="/api/v1/entities/ethereum.json"' in html and 'type="text/markdown" href="/e/ethereum.md"' in html, "entity pages point to their JSON and markdown")
    st, html, _ = page("")
    ids = lambda h: set(re.findall(r'<th scope="row"><a href="/e/([^"]+)"', h))
    want = {e["id"] for e in ents if own(e)}
    check(st == 200 and ids(html) == want, "home lists every name with evidence of its own", f"{len(ids(html))} vs {len(want)}")
    check(f"None of {len(ents):,}" in text_of(html) or f"of {len(ents):,}" in text_of(html), "the headline counts every name")
    cts = [int(x.replace(",", "")) for x in re.findall(r'<span class="ct">([\d,]+)</span>', html)]
    check(cts == [len([e for e in ents if e["stage"] == s]) for s in (5, 4, 3, 2, 1, 0)], "the ladder counts match the data", str(cts))
    st, html, _ = page("s/bank")
    banks = [e for e in ents if e["sector"] == "bank"]
    check(st == 200 and ids(html) == {e["id"] for e in banks}, "a sector page lists every name in plain HTML", str(len(ids(html))))
    check(f"{len([e for e in banks if own(e)])} of {len(banks)} banks" in text_of(html), "the sector page answers with its count")
    st, html, _ = page("hacks")
    check(st == 200 and html.count('<details class="hrow"') == len(hk["incidents"]) and "defillama.com/hacks" in html, "hacks page lists every incident and credits DefiLlama")
    for path in ("deadlines", "method", "roadmap", "changes", "agents", "research"):
        st, html, _ = page(path)
        check(st == 200 and f'<link rel="canonical" href="{base}{path}">' in html and re.search(r"<h1[ >]", html), f"{path} page is served at a clean path")
        st, md, _ = page(path + ".md")
        check(st == 200 and md.lstrip().startswith(("#", "---")), f"{path} has a markdown copy")
    st, html, _ = page("research")
    refs = set(re.findall(r'id="(ref-[^"]+)"', html)); cites = set(re.findall(r'href="#(ref-[^"]+)"', html))
    check(len(refs) >= 30 and cites == refs and '"Article"' in html and html.count("<figure") >= 5, "every citation in the research note resolves", f"{len(cites)} cites, {len(refs)} refs")
    st, html, _ = page("no/such/page")
    check(st == 404 and "Page not found" in html and "noindex" in html, "unknown paths get a 404 page that is not indexed")
    st, txt, _ = page("robots.txt")
    check(st == 200 and f"Sitemap: {base}sitemap.xml" in txt and all(f"User-agent: {b}" in txt for b in ("GPTBot", "OAI-SearchBot", "ClaudeBot", "Claude-SearchBot", "PerplexityBot")) and "Disallow" not in txt, "robots.txt welcomes AI crawlers and names the sitemap")
    st, txt, _ = page("sitemap.xml")
    locs = re.findall(r"<loc>(.*?)</loc>", txt)
    extra = 7 + bool((q.get("deadlines") or {}).get("rows"))
    check(len(locs) == len(ents) + len(q["sectors"]) + extra and len(set(locs)) == len(locs) and all(l.startswith(base) for l in locs), "sitemap lists every page once", str(len(locs)))
    st, txt, _ = page("llms.txt")
    check(st == 200 and txt.startswith("# PQAI") and "llms-full.txt" in txt and len(txt) < 40000 and all(f"{base}s/{s['id']}" in txt for s in q["sectors"]), "llms.txt is short and links every sector")
    st, txt, _ = page("llms-full.txt")
    check(st == 200 and all(e["name"] in txt for e in ents) and "CC BY 4.0" in txt, "llms-full.txt holds every entity with credits")
    import xml.dom.minidom
    st, txt, _ = page("feed.xml")
    check(st == 200 and len(xml.dom.minidom.parseString(txt.encode()).getElementsByTagName("entry")) >= 20, "the feed is valid XML with entries")
    api = json.loads(page("api/v1/entities.json")[1])
    check(api["count"] == len(ents) == len(api["entities"]) and api["cite"], "the JSON API lists every entity")
    one = json.loads(page("api/v1/entities/ethereum.json")[1])
    check(one["grade"] == eth["gradeFine"] and one["answer"] and one["cite"] and one["url"] == f"{base}e/ethereum", "the JSON API serves one entity with an answer and a citation")
    oa = json.loads(page("api/v1/openapi.json")[1])
    check(oa["openapi"].startswith("3.1") and "/api/v1/search" in oa["paths"], "the OpenAPI description covers the API")
    hj = json.loads(page("api/v1/hacks.json")[1])
    check(hj["count"] == len(hj["incidents"]) == len(hk["incidents"]) and "DefiLlama" in hj["credit"], "the hacks JSON carries every incident and its credit")
    old = next(iter(q["aliases"])); st, html, _ = page("e/" + old)
    check(st == 200 and f'{base}e/{q["aliases"][old]}"' in html, "a merged id leads to its new page", old)
    # every link and file that the main pages use exists
    miss = set()
    for path in ("", "e/ethereum", "e/usdc", "s/chain", "method", "agents", "research", "changes"):
        html = page(path)[1]
        for u in set(re.findall(r'(?:href|src)="(/[^"#]*)"', html)):
            if u.startswith(("/_vercel", "/api/mcp", "/api/v1/search")): continue
            f = SRV_ROOT / urllib.parse.unquote(u.split("?")[0]).lstrip("/") if SRV_ROOT else None
            if f is not None and not (f.is_file() or (f / "index.html").is_file() or Path(str(f) + ".html").is_file()): miss.add(u)
    check(not miss, "every internal link and file exists", str(sorted(miss)[:5]))


def browser(pw):
    kw = {"executable_path": os.environ["CHROME"]} if os.environ.get("CHROME") else {}
    return pw.chromium.launch(**kw, args=["--no-sandbox"])


def watch(pg, base):
    """Collects page errors. The analytics script exists on Vercel only, and outside feeds may be unreachable here."""
    errs = []
    # Chromium reports a page transition it skipped on a slow load. The page shows without the animation, and no script of ours is involved.
    pg.on("pageerror", lambda e: errs.append(str(e)) if "Transition was aborted because of invalid state" not in str(e) else None)
    pg.on("console", lambda m: errs.append(m.text) if m.type == "error" and (m.location.get("url") or base).startswith(base) and "_vercel" not in (m.location.get("url") or "") else None)
    return errs


def part_ui(q, ents, by, base):
    """The list, finding a name, the theme and the tooltip."""
    with sync_playwright() as pw:
        br = browser(pw); pg = br.new_page(viewport={"width": 1280, "height": 900}); errs = watch(pg, base)
        rows = lambda: pg.locator("#list th[scope=row]").count()
        wait = lambda f: pg.wait_for_function(f, timeout=8000)
        pg.goto(base)
        check(pg.locator(".top nav a").count() == 5 and pg.locator(".top nav a[aria-current]").inner_text() == "Grades", "header lists five pages and marks the current one")
        n = lambda f: len([e for e in ents if f(e)])
        for ev, f in (("follow", lambda e: solid(e) and not own(e)), ("default", lambda e: not solid(e)), ("all", lambda e: True), ("own", own)):
            pg.click(f"[data-ev={ev}]"); wait(f"document.querySelector('[data-ev={ev}]').getAttribute('aria-pressed') === 'true'")
            check(rows() == n(f), f"the {ev} switch lists the right names", f"{rows()} vs {n(f)}")
        pg.click("[data-sort=value]"); wait("location.search === '?by=value'")
        top = max((e for e in ents if own(e)), key=lambda e: (e.get("market") or {}).get("value") or 0)
        check(pg.locator("#list th[scope=row] a").first.get_attribute("href") == f"/e/{top['id']}", "ordering by value puts the largest first", top["id"])
        pg.reload(); wait("document.querySelector('[data-sort=value]').getAttribute('aria-pressed') === 'true'")
        check(True, "the address keeps the order after a reload")
        pg.click("[data-sort=stage]"); wait("location.search === ''")
        b = pg.locator("[data-open]").first
        hid = pg.locator("#list tr[data-x]").count(); b.click()
        check(hid > 0 and pg.locator("#list tr[data-x]").count() < hid, "show the others opens a stage")
        pg.fill("#q", "jpmorgan"); wait("document.querySelectorAll('[role=option]').length > 0")
        check("JPMorgan" in pg.locator("[role=option]").first.inner_text() and pg.locator('.steps .hit[data-id="jpmorgan"]').count() == 1, "typing finds the name and lights it on the ladder")
        pg.keyboard.press("Enter"); pg.wait_for_url("**/e/jpmorgan")
        check(True, "enter opens the match")
        pg.keyboard.press("/"); pg.wait_for_selector("#dq"); pg.fill("#dq", "xion"); wait("document.querySelectorAll('dialog [role=option]').length > 0")
        check("Verona" in pg.locator("dialog [role=option]").first.inner_text(), "slash opens the finder anywhere and old names work")
        pg.keyboard.press("Escape"); pg.keyboard.press("Escape")
        t0 = pg.evaluate("document.documentElement.dataset.theme || 'dark'"); pg.goto(base + "method"); pg.click("[data-theme-toggle]"); t1 = pg.evaluate("document.documentElement.dataset.theme"); pg.reload()
        check(t0 != t1 and pg.evaluate("document.documentElement.dataset.theme") == t1, "the theme switch works and is remembered")
        pg.goto(base); r = pg.locator(".rg i").nth(5); r.scroll_into_view_if_needed(); r.hover(); pg.wait_for_selector(".tip:not([hidden])")
        check(len(pg.inner_text(".tip")) > 10, "a ring names itself on hover")
        pg.goto(base + "s/bank"); pg.select_option("[data-country]", "UK"); wait("location.search.includes('in=UK')")
        nuk = n(lambda e: e["sector"] == "bank" and e["country"] == "UK" and solid(e)) if pg.locator("[data-ev=own][aria-pressed=true]").count() else n(lambda e: e["sector"] == "bank" and e["country"] == "UK")
        for _ in range(30):  # the address changes just before the list is drawn again
            if rows() == nuk: break
            pg.wait_for_timeout(100)
        check(rows() == nuk, "the country choice narrows banks", f"{rows()} vs {nuk}")
        pg.goto(base + "#/e/ethereum"); pg.wait_for_url("**/e/ethereum")
        check(True, "old hash links move to the path URL")
        check(not errs, "no console errors on the list and finder", "; ".join(errs[:3]))
        br.close()


def part_pages(q, ents, by, base):
    """Entity pages, charts, roadmap, changes, method, hacks and agents."""
    hk = json.load(open(ROOT / "data/hacks/hacks.json"))
    with sync_playwright() as pw:
        br = browser(pw)
        nojs = br.new_context(java_script_enabled=False).new_page()
        nojs.goto(base + "e/jpmorgan")
        check(by["jpmorgan"]["gradeFine"] in nojs.inner_text("main") and nojs.locator("#why a[href^=https]").count() >= 1, "an institution page and its sources read without JavaScript")
        nojs.context.close()
        ctx = br.new_context(viewport={"width": 1280, "height": 900}); ctx.route(re.compile("llama.fi|coingecko"), lambda r: r.abort())
        pg = ctx.new_page(); errs = watch(pg, base); main = lambda: pg.inner_text("main")
        eth = by["ethereum"]
        pg.goto(base + "e/ethereum")
        check(eth["gradeFine"] in main() and f"{eth['qel']['baseline'] * 100:.1f}%" in main(), "chain page shows grade and expected loss")
        base_txt = pg.inner_text("[data-exposure]"); pg.click("[data-arr=early]"); e_txt = pg.inner_text("[data-exposure]")
        check(f"{eth['qel']['early'] * 100:.1f}%" in e_txt and e_txt != base_txt, "the arrival switch redraws the exposure chart")
        was = pg.inner_text("[data-exposure] .ro"); pg.locator("[data-exposure] .stair li").nth(6).hover(); pg.wait_for_timeout(80)
        check(pg.inner_text("[data-exposure] .ro") != was, "the chart reads out the year under the pointer")
        check(pg.locator('a[href="/hacks?e=ethereum"]').count() == 1, "chain page links its hacks")
        pg.goto(base + "e/usdc")
        check("Where USDC lives" in main() and "Circle" in main(), "asset page shows its chains and issuer")
        d = next(e for e in ents if not solid(e) and e.get("review") and e["sector"] == "bank")
        pg.goto(base + "e/" + d["id"])
        check("by default" in main() and "not a finding that no programme exists" in main() and "checked" in main().lower(), "a default says it is a default and shows its review", d["id"])
        pg.goto(base + "e/does-not-exist")
        check("Nothing stands at this address" in main(), "unknown id shows a message"); errs.clear()  # the 404 itself is expected
        pg.goto(base + "roadmap")
        check(pg.locator(".top nav a[aria-current]").inner_text() == "Roadmap" and "CC BY 4.0" in pg.inner_text("body"), "roadmap is marked in the header and credits its source")
        n_all = pg.locator("#dbody li:not([hidden])").count(); ahead = [x for e in ents for x in e.get("events") or [] if x["kind"] == "target" and x["date"][:10] > q["generatedAt"][:10]]
        check(n_all >= len(ahead) > 20 and str(n_all) in pg.inner_text(".hd"), "the roadmap lists every dated target ahead and counts them", f"{n_all} vs {len(ahead)}")
        check(pg.locator("#dbody li .rh a[href^=https]").count() == n_all and pg.locator("#live .dates li").count() >= 20, "every date links its source and launches are listed")
        pg.click("#dtabs [data-k=firm]"); n_firm = pg.locator("#dbody li:not([hidden])").count()
        check(0 < n_firm < n_all and str(n_firm) in pg.inner_text("#dtabs [data-k=firm]") and pg.locator("#dbody li[data-k=chain]:not([hidden])").count() == 0, "the roadmap filter shows firms only", str(n_firm))
        pg.click("#rmtabs [data-t=infra]")
        check(pg.locator("#rmbody .rows[data-tab=infra]").is_visible() and not pg.locator("#rmbody .rows[data-tab=chain]").is_visible(), "the roadmap switch shows infrastructure")
        pg.goto(base + "changes"); check(pg.locator(".chg li").count() >= 20, "changes page lists entries")
        pg.goto(base + "method"); check(pg.locator("table").count() >= 4 and "limits" in main().lower(), "method page shows the model and its limits")
        vis = lambda: pg.locator("#hlist .hrow:not(.off)").count()
        X = hk["incidents"]; pg.goto(base + "hacks")
        check(vis() == len(X), "hacks page shows every incident", str(vis()))
        pg.check("#hai"); check(vis() == len([x for x in X if x.get("ai")]) and str(vis()) in pg.inner_text("#hcount"), "the AI filter shows incidents that mention AI", str(vis()))
        pg.click("#hclear"); pg.fill("#hq", "bybit"); check(0 < vis() < 20, "hack search narrows the list", str(vis()))
        pg.click("#hclear"); pg.select_option("#hyear", "2024"); check(vis() == len([x for x in X if x["date"].startswith("2024")]), "the year filter works", str(vis()))
        neth = len([1 for i in q["hacks"]["links"].values() if "ethereum" in i]); pg.goto(base + "hacks?e=ethereum"); check(vis() == neth, "an entity link filters the hacks to that entity", f"{vis()} vs {neth}")
        pg.goto(base + "agents"); check("/api/mcp" in main() and pg.locator("#mcp tbody tr").count() == 10, "agents page gives the MCP address and every tool")
        check(not errs, "no console errors on the pages", "; ".join(errs[:3]))
        br.close()


PATHS = ["", "deadlines", "e/ethereum", "e/jpmorgan", "e/ubs", "e/usdc", "s/bank", "roadmap", "changes", "method", "hacks", "agents", "research"]


def part_fit(q, ents, by, base):
    with sync_playwright() as pw:
        br = browser(pw); ctx = br.new_context(viewport={"width": 390, "height": 800}); ctx.route(re.compile("llama.fi|coingecko"), lambda r: r.abort()); pg = ctx.new_page()
        for w in (390, 320, 820):
            pg.set_viewport_size({"width": w, "height": 800})
            for path in PATHS:
                pg.goto(base + path); pg.evaluate("document.fonts.ready")
                over = pg.evaluate("[document.documentElement.scrollWidth, innerWidth]")
                head = pg.evaluate("Math.max(...[...document.querySelectorAll('.top a,.top button')].map(n => n.getBoundingClientRect().right))")
                check(over[0] <= over[1] + 1 and head <= w + 1, f"/{path} and its header fit at {w}px", f"{over} {head}")
        br.close()


def part_slop(q, ents, by, base):
    """Tells of a templated design, and text contrast in both themes. A new tell fails unless it is listed here with a reason."""
    import slop_audit
    accepted = {"/research": {"p4_vibecode_purple"},  # the purple of the hero is the owner's choice
                "/s/chain": {"p16_all_caps"}, "/hacks": {"p16_all_caps"}}  # names that are written in capitals, such as IOTA
    with sync_playwright() as pw:
        br = browser(pw); ctx = br.new_context(viewport={"width": 1280, "height": 900}); ctx.route(re.compile("llama.fi|coingecko"), lambda r: r.abort()); pg = ctx.new_page()
        for theme, t, hits, detail in slop_audit.run(pg, base):
            extra = set(hits) - accepted.get(t, set()) - {"p6_low_contrast"}
            check(not extra, f"no slop tells for {t} in {theme}", str(sorted(extra)))
            check("p6_low_contrast" not in hits, f"body text passes contrast for {t} in {theme}", str(detail))
        br.close()


PARTS = {"data": part_data, "crawl": part_crawl, "ui": part_ui, "pages": part_pages, "fit": part_fit, "slop": part_slop}
SRV_ROOT = Path(os.environ["QA_ROOT"]) if os.environ.get("QA_ROOT") else None


def main():
    arg = lambda k: sys.argv[sys.argv.index(k) + 1] if k in sys.argv else None
    if arg("--part"):
        q = json.load(open(ROOT / "data/latest/quantum.json"))
        ents = q["entities"]
        for e in ents:
            if "p" in e:
                e.update(q["profiles"][e["p"]])
                e["breakdown"] = [{"stage": True}] + e["inputs"]
        by = {e["id"]: e for e in ents}
        PARTS[arg("--part")](q, ents, by, arg("--base") or "")
        print(f"\n{arg('--part')}: {PASSES} passed, {len(FAILS)} failed")
        sys.exit(1 if FAILS else 0)
    srv, base = serve()
    env = {**os.environ, "QA_ROOT": str(srv.root)}
    runs = {p: subprocess.Popen([sys.executable, __file__, "--part", p, "--base", base], env=env, cwd=ROOT, text=True, stdout=subprocess.PIPE, stderr=subprocess.STDOUT) for p in PARTS}
    bad, total = [], 0
    outs = {}
    ts = [threading.Thread(target=lambda p=p, r=r: outs.__setitem__(p, r.communicate()[0])) for p, r in runs.items()]
    [t.start() for t in ts]; [t.join() for t in ts]
    for p, r in runs.items():
        print(f"--- {p}\n{outs[p].strip()}")
        total += outs[p].count("\nok   ") + outs[p].startswith("ok   ")
        if r.returncode: bad.append(p)
    srv.shutdown()
    print(f"\n{total} passed, parts that failed: {', '.join(bad) or 'none'}")
    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    main()
