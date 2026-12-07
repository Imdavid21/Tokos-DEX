#!/usr/bin/env python3
"""Browser QA for the static site. Serves site/ with data/, drives Chromium, and checks the pages against
numbers recomputed here from the committed JSON, including an independent QEL integration.

  pip install playwright && playwright install chromium
  python3 scripts/site_qa.py            # CHROME=/path overrides the browser binary
"""
import http.server, json, math, os, shutil, socketserver, sys, tempfile, threading, re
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
    tmp = Path(tempfile.mkdtemp())
    shutil.copytree(ROOT / "site", tmp / "site")
    shutil.copytree(ROOT / "data", tmp / "site" / "data")
    class Quiet(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a): pass
    handler = lambda *a, **k: Quiet(*a, directory=str(tmp / "site"), **k)
    socketserver.TCPServer.allow_reuse_address = True
    srv = socketserver.TCPServer(("127.0.0.1", 0), handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, f"http://127.0.0.1:{srv.server_address[1]}/"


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
    check(all(r["id"] in set(ids) for r in reg["chains"] + reg["assets"] + reg["institutions"]), "every registry row becomes an entity")
    check(len([e for e in ents if e["sector"] == "chain"]) >= len(reg["chains"]) + 100, "the live universe adds chains beyond the registry")
    check(len([e for e in ents if e["sector"] == "asset"]) >= len(reg["assets"]) + 100, "the live universe adds assets beyond the registry")
    check(len(ents) >= 500, "at least 500 entities are tracked", str(len(ents)))
    check(all(e["market"] is None or e["market"]["value"] is None or e["market"]["value"] >= 0 for e in ents if "market" in e), "market values are not negative")
    valid = {b["grade"] for b in q["gradeBands"]}
    rated = [e for e in ents if e["rated"]]
    unrated = [e for e in ents if not e["rated"]]
    check(all(e["grade"] in valid for e in rated), "rated entities carry a valid grade")
    check(all(e["grade"] is None and e["qel"] is None for e in unrated), "unrated entities carry no grade or QEL")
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
    check(all(e["indicative"] for e in rated if e["sector"] not in ("chain", "asset")), "institution grades are flagged indicative")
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
    check(not (ROOT / "data/latest/entities.csv").exists() and "entities.csv" not in (ROOT / "site/app.js").read_text() + (ROOT / "site/index.html").read_text(), "no csv export")
    check('href="data/latest/quantum.json"' not in (ROOT / "site/app.js").read_text() + (ROOT / "site/index.html").read_text(), "no public json link")
    banned = re.compile(r"\b(lending|lender|borrow\w*|loss grade|PSL|vault)\b", re.I)
    site_text = (ROOT / "site/index.html").read_text() + (ROOT / "site/app.js").read_text()
    disclosure = "The maintainer does business development for onchain lending teams, and none of them is graded here."
    check(disclosure in site_text, "the lending conflict disclosure is on the method page")
    check(not banned.search(site_text.replace(disclosure, "")), "site copy has no other lending terms")

    srv, base = serve()
    with sync_playwright() as pw:
        kw = {"executable_path": os.environ["CHROME"]} if os.environ.get("CHROME") else {}
        br = pw.chromium.launch(**kw, args=["--no-sandbox"])
        pg = br.new_page(viewport={"width": 1280, "height": 900})
        errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.on("console", lambda m: errs.append(m.text) if m.type == "error" and (m.location.get("url") or base).startswith(base) and "coingecko" not in m.text and "llama.fi" not in m.text else None)
        def go(h, wait=500):
            pg.goto(base + h); pg.wait_for_timeout(wait)
        cnt = lambda: pg.inner_text("#count")
        go("", 1200)
        nrated = len([e for e in ents if e["rated"]])
        check(f"{nrated} of {len(ents)}" in pg.inner_text("#kfbody"), "overview key figures show the graded count")
        check(pg.locator("#mpbody .rail").count() == 1 and "%" in pg.inner_text("#mpbody"), "market position shows a rail and a weighted loss")
        check(pg.locator("#mpbody tbody tr").count() == 3, "market position lists three scenarios")
        check(pg.locator("#lb tr").count() == 10, "leaderboard lists ten rows")
        first_chain = pg.locator("#lb tr td a").first.inner_text()
        pg.click("#lbtabs [data-t=stable]"); pg.wait_for_timeout(200)
        check(pg.locator("#lb tr").count() == 10 and pg.locator("#lb tr td a").first.inner_text() != first_chain, "leaderboard tabs switch the list")
        pg.click("[data-g=late]"); pg.wait_for_timeout(200)
        check(pg.locator("[data-g=late]").get_attribute("aria-pressed") == "true", "scenario toggle works")
        check(pg.locator("#nav a[data-r]").count() >= 9 and pg.locator("#nav a.on").count() == 1, "sidebar lists sectors and marks one active")
        check(pg.locator("#sectors tr").count() == len(q["sectors"]), "sector table lists every sector")
        check(pg.locator("#rchg li").count() >= 1, "overview shows recent changes")
        check(pg.locator("#feeds tbody tr").count() == 3, "overview lists three feeds")
        # search palette
        pg.keyboard.press("Control+k"); pg.wait_for_timeout(200)
        check(pg.locator("#pal").is_visible(), "ctrl k opens the search palette")
        pg.fill("#pal-q", "jpmorgan"); pg.wait_for_timeout(200)
        check(pg.locator("#pal-list li").count() >= 1 and "JPMorgan" in pg.inner_text("#pal-list"), "palette finds an entity")
        pg.keyboard.press("Enter"); pg.wait_for_timeout(400)
        check(pg.url.endswith("#/e/jpmorgan") and not pg.locator("#pal").is_visible(), "enter opens the entity and closes the palette")
        # lists and facets
        go("#/all")
        check(pg.locator("#rows tr").count() == min(50, len(ents)), "all entities lists the first page", str(pg.locator("#rows tr").count()))
        pg.click("#more"); pg.wait_for_timeout(200)
        check(pg.locator("#rows tr").count() == min(100, len(ents)), "show more adds a page")
        go("#/s/bank")
        nb = len([e for e in ents if e["sector"] == "bank"])
        check(f"of {nb} matching" in cnt(), "bank page lists banks only", cnt()[:60])
        check(pg.locator("[data-f=grade][data-v='Q-C'] em").first.inner_text() == str(len([e for e in ents if e["sector"] == "bank" and e["grade"] == "Q-C"])), "facet counts match the data")
        pg.check("#ro"); pg.wait_for_timeout(200)
        nbr = len([e for e in ents if e["sector"] == "bank" and e["rated"]])
        check(f"of {nbr} matching" in cnt(), "graded only narrows banks", cnt()[:60])
        pg.uncheck("#ro"); pg.select_option("#fcountry", "UK"); pg.wait_for_timeout(200)
        nuk = len([e for e in ents if e["sector"] == "bank" and e["country"] == "UK"])
        check(f"of {nuk} matching" in cnt(), "country filter narrows banks", cnt()[:60])
        pg.click("#clear"); pg.wait_for_timeout(200)
        check(f"of {nb} matching" in cnt(), "clear resets the filters")
        pg.click("[data-f=grade][data-v=none]"); pg.wait_for_timeout(200)
        nn = len([e for e in ents if e["sector"] == "bank" and not e["rated"]])
        check(f"of {nn} matching" in cnt(), "not rated facet works", cnt()[:60])
        pg.click("#clear")
        go("#/s/asset")
        pg.click("[data-f=kind][data-v=stablecoin]"); pg.wait_for_timeout(200)
        ns = len([e for e in ents if e.get("assetKind") == "stablecoin"])
        check(f"of {ns} matching" in cnt(), "asset type facet shows stablecoins", cnt()[:60])
        go("#/s/chain")
        pg.click("[data-f=evidence][data-v=primary]"); pg.wait_for_timeout(200)
        npc = len([e for e in ents if e["sector"] == "chain" and e["stageStatus"] == "primary"])
        check(f"of {npc} matching" in cnt(), "evidence facet works", cnt()[:60])
        pg.click("#clear"); pg.click("[data-f=stage][data-v='2']"); pg.wait_for_timeout(200)
        n2 = len([e for e in ents if e["sector"] == "chain" and e["stage"] == 2])
        check(f"of {n2} matching" in cnt(), "stage facet works", cnt()[:60])
        pg.click("#clear"); pg.fill("#q", "ethereum"); pg.wait_for_timeout(200)
        check(pg.locator("#rows tr").count() >= 1 and pg.locator("#rows tr td a").first.inner_text() == "Ethereum", "search finds the chain")
        pg.fill("#q", ""); pg.click("th[data-k=name]"); pg.wait_for_timeout(200)
        chains_sorted = sorted([e["name"] for e in ents if e["sector"] == "chain"], key=str.lower)
        check(pg.locator("#rows tr td a").first.inner_text() == chains_sorted[0], "name sort starts at the first name")
        pg.click("th[data-k=name]"); pg.wait_for_timeout(200)
        check(pg.locator("#rows tr td a").first.inner_text() == chains_sorted[-1], "second click on name sorts descending")
        go("#/s/payments")
        check(f"of {len([e for e in ents if e['sector'] == 'payments'])} matching" in cnt(), "sector route filters the table")
        # entities
        go("#/e/ethereum")
        body = pg.inner_text("#view")
        check(eth["grade"] in body and f"{eth['qel']['baseline'] * 100:.1f}%" in body, "chain page shows grade and QEL")
        check(pg.locator("#kfig .kv dt").count() >= 5 and pg.locator("#panel table").count() >= 2, "chain page has key figures, adversary and risk tables")
        check("Quantum adversary model" in body and "Risk dimensions" in body, "chain page shows the adversary model and risk dimensions")
        pg.click("#etabs [data-t=evidence]"); pg.wait_for_timeout(200)
        check("Why this stage" in pg.inner_text("#panel") and "sensitivity" in pg.inner_text("#panel").lower(), "evidence tab shows the stage basis and sensitivity")
        go("#/e/usdc")
        check(pg.locator("#etabs [data-t=chains]").count() == 1, "asset page offers the chains tab")
        pg.click("#etabs [data-t=chains]"); pg.wait_for_timeout(200)
        check(pg.locator("h2", has_text="Chains tracked").count() == 1 and pg.locator("h2", has_text="Issuer").count() == 1, "asset page shows chains and issuer")
        go("#/e/jpmorgan")
        pg.click("#etabs [data-t=evidence]"); pg.wait_for_timeout(200)
        check("Indicative grade" in pg.inner_text("#view"), "institution evidence tab flags the indicative grade")
        go("#/e/visa")
        check("not rated" in pg.inner_text("#view").lower(), "unrated entity says not rated")
        go("#/e/does-not-exist")
        check("No entity" in pg.inner_text("#view"), "unknown id shows a message")
        go("#/roadmap")
        check(pg.locator(".rrow").count() >= 15, "roadmap lists chain rows")
        check("CC BY 4.0" in pg.inner_text("#view") and "postaistatus.com" in pg.inner_html("#view"), "roadmap credits its source and license")
        pg.click("#rmtabs button[data-t=infra]")
        check(pg.locator(".rrow").count() >= 40, "roadmap infrastructure tab lists rows")
        go("#/e/ethereum")
        check(pg.locator("#panel .rrow").count() == 1, "entity page shows its public roadmap row")
        go("#/changes")
        check(pg.locator(".chg li").count() >= 1, "changes page lists entries")
        go("#/method")
        check(pg.locator("table").count() >= 3, "method page shows parameter and dataset tables")
        check("Independence" in pg.inner_text("#view") and "Verdicts" in pg.inner_text("#view"), "method page states independence and verdicts")
        for hsh in ["", "#/s/chain", "#/e/ethereum", "#/e/jpmorgan", "#/method"]:
            pg.set_viewport_size({"width": 390, "height": 800}); go(hsh)
            check(pg.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"), f"no page overflow at 390px for {hsh or 'home'}")
        pg.set_viewport_size({"width": 1280, "height": 900})
        check(not errs, "no console errors", "; ".join(errs[:3]))
        # design slop audit: 0 or 1 of the 16 patterns per page is clean
        import slop_audit
        for theme, t, hits, detail in slop_audit.run(pg, base):
            check(len(hits) <= 1, f"slop audit clean for {t} in {theme}", f"{hits} {detail or ''}")
            check("p6_low_contrast" not in hits, f"body text passes contrast for {t} in {theme}", str(detail))
        br.close()
    srv.shutdown()
    print(f"\n{PASSES} passed, {len(FAILS)} failed")
    sys.exit(1 if FAILS else 0)


if __name__ == "__main__":
    main()
