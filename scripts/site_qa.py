#!/usr/bin/env python3
"""Browser QA for the static site. Serves site/ with data/, drives Chromium, and checks the new pages
against numbers recomputed here from the committed JSON.

  pip install playwright && playwright install chromium
  python3 scripts/site_qa.py            # uses CHROME=/path to override the browser binary
"""
import http.server, json, os, shutil, socketserver, sys, tempfile, threading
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


def usd(n):
    a = abs(n)
    if a >= 1e9: return f"${n / 1e9:.2f}B"
    if a >= 1e6: return f"${n / 1e6:.1f}M"
    if a >= 1e3: return f"${n / 1e3:.0f}K"
    return f"${n:.0f}"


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


def main():
    D = ROOT / "data" / "latest"
    markets = json.load(open(D / "markets.json"))["markets"]
    ratings = json.load(open(D / "ratings.json"))
    vaults = json.load(open(D / "vaults.json"))
    vaults = vaults if isinstance(vaults, list) else vaults.get("vaults", [])
    by_key = {f"{m['chainId']}:{m['marketId'].lower()}": m for m in markets if m.get("marketId")}
    rated = {r["id"]: r for r in ratings["ratings"]}

    big = next(m for m in sorted(markets, key=lambda m: -(m.get("supplyUsd") or 0))
               if m["protocol"] == "morpho-blue" and not m.get("degenerate") and m.get("lltv") and m["borrowUsd"] > 1e7 and (m["supplyUsd"] or 0) > 1e8)
    aave = next(m for m in markets if m["protocol"] == "aave-v3" and not m.get("degenerate"))
    vault = next(v for v in sorted(vaults, key=lambda v: -v["totalAssetsUsd"]) if v.get("grade") and len(v["holdings"]) > 2
                 and all(by_key.get(f"{v['chainId']}:{h['key'].lower()}") for h in v["holdings"] if h["usd"] > 1))

    srv, base = serve()
    exe = os.environ.get("CHROME") or ("/usr/bin/google-chrome" if os.path.exists("/usr/bin/google-chrome") else None)
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path=exe, args=["--no-sandbox"]) if exe else p.chromium.launch(args=["--no-sandbox"])
        ctx = b.new_context(viewport={"width": 1280, "height": 900})
        ctx.route("**/blue-api.morpho.org/**", lambda r: r.abort())
        ctx.route("**/coins.llama.fi/**", lambda r: r.abort())
        pg = ctx.new_page()
        errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)))

        def go(h, wait=1600):
            pg.goto(base + h, wait_until="load")
            pg.wait_for_timeout(wait)

        # 1 routes render with content and no script errors
        routes = ["#/", "#/ratings", "#/vaults", "#/alerts", "#/api", "#/exposure", "#/stress", "#/compare", "#/methodology",
                  "#/protocols", "#/chains", "#/assets", "#/protocol/aave-v3", "#/chain/1", "#/asset/USDC",
                  "#/vault/" + vault["id"], "#/market/" + big["id"]]
        for r in routes:
            go(r, 2200 if r == "#/api" else 1500)
            n = pg.evaluate("document.querySelector('#view-home').hidden ? document.querySelector('#view-detail').innerText.length : document.querySelector('#view-home').innerText.length")
            check(n > 150, f"route {r[:28]} renders", f"len={n}")
        check(not errs, "no uncaught script errors", str(errs[:3]))

        # 2 stress math on an isolated market, and none on a pooled one
        go("#/market/" + big["id"])
        txt = pg.inner_text("#view-detail")
        for d in (0.3, 0.5):
            exp = usd(big["borrowUsd"] * (1 - (1 - d) / big["lltv"]))
            check(exp in txt, f"stress {int(d * 100)}% bad debt {exp}")
        go("#/market/" + aave["id"])
        check(pg.evaluate("!document.getElementById('stress-est')"), "no stress card on pooled market")

        # 3 vault exit, oracle shares and stress recomputed
        go("#/vault/" + vault["id"], 2000)
        txt = pg.inner_text("#view-detail")
        tot = sum(h["usd"] for h in vault["holdings"])
        out = sum(min(h["usd"], by_key[f"{vault['chainId']}:{h['key'].lower()}"].get("availableUsd") or 0) for h in vault["holdings"])
        check(usd(out) in txt, f"vault idle cash {usd(out)}")
        shares = {}
        for h in vault["holdings"]:
            o = by_key[f"{vault['chainId']}:{h['key'].lower()}"].get("oracle", "unknown").lower()
            shares[o] = shares.get(o, 0) + h["usd"] / tot
        top = max(shares.values())
        check(f"{round(top * 100)}%" in txt, f"top oracle share {round(top * 100)}%")
        check(abs(sum(shares.values()) - 1) < 1e-6, "oracle shares sum to 100%")
        loss30 = 0
        for h in vault["holdings"]:
            m = by_key[f"{vault['chainId']}:{h['key'].lower()}"]
            if m["kind"] == "isolated" and not m.get("degenerate") and m["supplyUsd"] > 0:
                bad = m["borrowUsd"] * max(0, 1 - 0.7 / m["lltv"])
                loss30 += h["usd"] * min(1, bad / m["supplyUsd"])
        check(usd(loss30) in txt, f"vault stress 30% {usd(loss30)}")

        # 4 collateral token table equals a manual weighted average
        go("#/ratings", 1800)
        row = pg.evaluate("(() => { const r = document.querySelector('#token-grades tbody tr'); return r ? [...r.children].map(c => c.innerText) : null; })()")
        check(row is not None, "token grade table present")
        if row:
            sym, w, wp = row[0], 0.0, 0.0
            for m in markets:
                r = rated.get(m["id"])
                if m["kind"] == "isolated" and not m.get("degenerate") and m.get("collateral") and m["collateral"]["symbol"] == sym and r and r.get("psl") is not None and m.get("grade") not in (None, "NR") and (m["supplyUsd"] or 0) > 0:
                    w += m["supplyUsd"]; wp += m["supplyUsd"] * r["psl"]
            check(abs(wp / w * 100 - float(row[2].rstrip("%"))) < 0.006, f"token {sym} weighted PSL {wp / w * 100:.2f}%", row[2])

        # 5 alerts point at real, non degenerate markets, and the filter works
        go("#/alerts")
        bad = pg.evaluate("""(() => { const ids = [...document.querySelectorAll('#alert-table a.row-link')].map(a => decodeURIComponent(a.getAttribute('href').replace('#/market/','')));
          return ids.filter(id => { const m = state.markets.find(x => x.id === id); return !m || m.degenerate; }).length; })()""")
        check(bad == 0, "alerts reference real live markets", str(bad))
        pg.click("#alert-kinds .chip:nth-child(2)")
        kind = pg.inner_text("#alert-kinds .chip.on").rsplit(" ", 1)[0]
        vis = pg.evaluate("[...document.querySelectorAll('#alert-table tbody tr')].filter(t => !t.hidden).map(t => t.dataset.kind)")
        check(vis and all(k == kind for k in vis), f"alert filter {kind}")

        # 6 badge on the api page
        go("#/api", 2500)
        check(any(g in pg.inner_text("#badge-demo") for g in ["AAA", "AA", "A", "BBB", "BB", "B", "CCC", "CC", "C", "D"]), "badge shows a grade")

        # 7 live feed: mocked success updates rates and label, failure keeps the snapshot label
        mk = next(m for m in markets if m["protocol"] == "morpho-blue" and not m.get("degenerate"))
        feed = {"data": {"markets": {"items": [{"uniqueKey": mk["marketId"], "state": {"supplyApy": 0.1234, "borrowApy": 0.2, "utilization": 0.5}}]}}}
        pg2 = ctx.new_page()
        pg2.route("**/blue-api.morpho.org/**", lambda r: r.fulfill(status=200, content_type="application/json", body=json.dumps(feed)))
        pg2.goto(base + "#/", wait_until="load"); pg2.wait_for_timeout(2500)
        label = pg2.inner_text("#topbar-meta")
        check("Morpho rates live" in label, "live label after mocked feed", label)
        check(pg2.evaluate(f"state.markets.find(m => m.id === {json.dumps(mk['id'])}).supplyApy") == 0.1234, "market rate replaced by feed")
        pg.goto(base + "#/", wait_until="load"); pg.wait_for_timeout(2200)
        check("rates from snapshot" in pg.inner_text("#topbar-meta"), "snapshot label when feed fails")

        # 7b quantum page: grades come from the committed file and match the engine bands
        qd = json.load(open(ROOT / "data/latest/quantum.json")) if "ROOT" in globals() else json.load(open("data/latest/quantum.json"))
        pg.goto(base + "#/quantum", wait_until="load"); pg.wait_for_timeout(1500)
        qtxt = pg.inner_text("#view-detail")
        check(all(c["chain"] in qtxt for c in qd["chains"][:5]), "quantum page lists chains")
        check(f"{qd['chains'][0]['qel']['baseline'] * 100:.1f}%" in qtxt, "quantum top chain QEL shown")
        check("provisional" in qtxt, "quantum page states assumptions")
        L = qd["layers"]
        check(L["protocols"][0]["protocolName"] in qtxt, "quantum page lists protocols")
        check(sum(1 for r in pg.query_selector_all("#view-detail table")) >= 3, "quantum page has chain, protocol and vault tables")
        check(all(c["grade"] in ("Q-A","Q-B","Q-C","Q-D","Q-E") for c in qd["chains"]), "quantum grades are valid")
        bands = [(0.01,"Q-A"),(0.05,"Q-B"),(0.15,"Q-C"),(0.35,"Q-D"),(9,"Q-E")]
        check(all(next(g for b,g in bands if c["qel"]["baseline"] < b) == c["grade"] for c in qd["chains"]), "quantum grade matches band for every chain")
        check(all(c["qel"]["early"] >= c["qel"]["baseline"] >= c["qel"]["late"] for c in qd["chains"]), "early QEL above baseline above late")
        PK = ("structural", "measured", "proxy", "assumption")
        check(all(v["kind"] in PK for v in qd["parameters"].values()), "every parameter has a valid kind")
        check(all(v["sources"] for v in qd["parameters"].values() if v["kind"] != "assumption"), "every non assumption parameter has a source link")
        check(all(s["url"].startswith("https://") for v in qd["parameters"].values() for s in v["sources"]), "parameter sources are https links")
        ds = qd["parameters"]["yearsPerStage"]["dataset"]
        check(abs(sum(d["years"] for d in ds) / len(ds) / 2 - qd["parameters"]["yearsPerStage"]["value"]) < 0.005, "years per stage equals half the mean of its dataset")
        check(all(len(c["breakdown"]) == 5 for c in qd["chains"]), "every chain has a full breakdown")
        check(all(c["sensitivity"]["yearsPerStage"][0] <= c["qel"]["baseline"] <= c["sensitivity"]["yearsPerStage"][1] for c in qd["chains"]), "baseline sits inside its latency sensitivity range")
        check(pg.evaluate("document.querySelectorAll('#view-detail details').length") == len(qd["chains"]), "quantum page has a breakdown per chain")
        check(all(c["stageStatus"] == "default" or c["stageSource"] for c in qd["chains"]), "every non-default stage carries a source link")

        # 8 phone width, no horizontal scroll
        m = ctx.new_page(); m.set_viewport_size({"width": 390, "height": 800})
        for r in ["#/", "#/ratings", "#/alerts", "#/api", "#/quantum", "#/vault/" + vault["id"], "#/market/" + big["id"]]:
            m.goto(base + r, wait_until="load"); m.wait_for_timeout(1800)
            check(m.evaluate("document.documentElement.scrollWidth") <= 392, f"no overflow at 390px {r[:24]}")
        b.close()
    srv.shutdown()
    print(f"\n{PASSES} passed, {len(FAILS)} failed")
    sys.exit(1 if FAILS else 0)


if __name__ == "__main__":
    main()
