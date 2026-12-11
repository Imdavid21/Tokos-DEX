"""Deterministic design slop audit. Encodes the 16 tells from
https://www.developersdigest.tech/blog/ai-design-slop-and-how-to-spot-it (after Adrian Krebs) plus the two CSS patterns
as DOM and computed style checks. 0 to 1 patterns is clean, 2 to 3 mild, 4 or more heavy.

Used by site_qa.py. Run alone with:  python3 scripts/slop_audit.py   (CHROME=/path overrides the browser binary)
"""
import os, sys

JS = r"""
() => {
  const out = {};
  const vis = (el) => { const r = el.getBoundingClientRect(), s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none" && s.opacity !== "0"; };
  const all = [...document.querySelectorAll("body *")].filter((el) => !["SCRIPT", "STYLE", "NOSCRIPT", "LINK", "META"].includes(el.tagName) && vis(el));
  const first = (el) => getComputedStyle(el).fontFamily.split(",")[0].replace(/["']/g, "").trim().toLowerCase();
  const rgba = (c) => { const m = c.match(/rgba?\(([^)]+)\)/); if (!m) return null; const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return { r: p[0], g: p[1], b: p[2], a: p[3] == null ? 1 : p[3] }; };
  const hsl = ({ r, g, b }) => { r /= 255; g /= 255; b /= 255; const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn; let h = 0; if (d) { h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h *= 60; if (h < 0) h += 360; } const l = (mx + mn) / 2, s = d ? d / (1 - Math.abs(2 * l - 1)) : 0; return { h, s, l }; };
  const lum = ({ r, g, b }) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const blend = (top, bot) => ({ r: top.r * top.a + bot.r * (1 - top.a), g: top.g * top.a + bot.g * (1 - top.a), b: top.b * top.a + bot.b * (1 - top.a), a: 1 });
  const bgOf = (el) => { const stack = []; for (let n = el; n; n = n.parentElement) { const c = rgba(getComputedStyle(n).backgroundColor); if (c && c.a > 0) { stack.push(c); if (c.a === 1) break; } } let base = { r: 255, g: 255, b: 255, a: 1 }; for (let i = stack.length - 1; i >= 0; i--) base = blend(stack[i], base); return base; };

  // 1 to 3 fonts
  const heads = [document.body, ...document.querySelectorAll("h1,h2")];
  out.p1_inter_everywhere = first(document.body) === "inter" && heads.every((h) => first(h) === "inter");
  const fams = new Set(all.map(first));
  out.p2_overused_font_combos = ["space grotesk", "geist", "instrument serif"].some((f) => fams.has(f));
  out.p3_serif_italic_accent = [...document.querySelectorAll("h1 em, h1 i, h1 span")].some((e) => getComputedStyle(e).fontStyle === "italic" && first(e) !== first(e.closest("h1")));

  // 4 to 8 colors
  const purple = all.some((el) => ["color", "backgroundColor", "borderTopColor", "borderLeftColor"].some((k) => { const c = rgba(getComputedStyle(el)[k]); if (!c || c.a < 0.3) return false; const x = hsl(c); return x.h >= 255 && x.h <= 290 && x.s > 0.25 && x.l > 0.3 && x.l < 0.85; }));
  out.p4_vibecode_purple = purple;
  out.p5_permanent_dark = document.documentElement.dataset.theme === "dark" && !localStorage.getItem("theme");
  let low = 0; const lows = [];
  all.forEach((el) => { const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim().length > 1); if (!own) return; const cs = getComputedStyle(el), fg = rgba(cs.color), bg = bgOf(el); if (!fg) return; const f = blend(fg, bg), a = lum(f) + 0.05, b = lum(bg) + 0.05, ratio = Math.max(a, b) / Math.min(a, b); const big = parseFloat(cs.fontSize) >= 24 || (parseFloat(cs.fontSize) >= 18.66 && +cs.fontWeight >= 700); if (ratio < (big ? 3 : 4.5)) { low++; if (lows.length < (window.__slopDetail || 5)) lows.push(`${el.tagName.toLowerCase()}.${el.className} "${el.textContent.trim().slice(0, 24)}" ${ratio.toFixed(2)}`); } });
  out.p6_low_contrast = low > 0; out.p6_detail = lows;
  out.p7_gradients = all.filter((el) => /gradient/.test(getComputedStyle(el).backgroundImage)).length >= 3;
  out.p8_glows = all.some((el) => { const s = getComputedStyle(el).boxShadow; if (!s || s === "none") return false; return [...s.matchAll(/(rgba?\([^)]+\))\s+(-?[\d.]+)px\s+(-?[\d.]+)px\s+([\d.]+)px/g)].some((m) => { const c = rgba(m[1]); return +m[4] >= 18 && c && c.a > 0.08; }); });

  // 9 to 16 layout
  const h1 = document.querySelector("h1");
  out.p9_centered_hero = !!h1 && getComputedStyle(h1).textAlign === "center";
  const prev = h1 && h1.previousElementSibling;
  out.p10_badge_above_h1 = !!prev && prev.textContent.trim().length > 0 && prev.textContent.trim().length < 32 && (parseFloat(getComputedStyle(prev).borderTopLeftRadius) >= 12 || /badge|pill|eyebrow/.test(prev.className));
  out.p11_colored_card_borders = all.some((el) => { const s = getComputedStyle(el); const rad = parseFloat(s.borderTopLeftRadius) > 0 || rgba(s.backgroundColor)?.a > 0; if (!rad) return false; return ["Left", "Top"].some((side) => { if (parseFloat(s["border" + side + "Width"]) < 3) return false; const c = rgba(s["border" + side + "Color"]); return c && c.a > 0.3 && hsl(c).s > 0.35; }); });
  out.p12_icon_feature_cards = [...document.querySelectorAll("body *")].some((p) => { const kids = [...p.children]; if (kids.length < 3 || kids.length > 6) return false; return kids.every((k) => { const f = k.firstElementChild; return f && /^(svg|img|i)$/i.test(f.tagName) && k.querySelector("h2,h3,h4,b,strong") && k.textContent.trim().length > 20; }); });
  out.p13_numbered_steps = [...document.querySelectorAll("body *")].some((p) => { if (/^(TBODY|TABLE|THEAD)$/.test(p.tagName)) return false; const kids = [...p.children]; if (kids.length < 3) return false; const nums = kids.map((k) => (k.firstElementChild?.textContent || k.textContent).trim().match(/^[1-9]$/)); for (let i = 0; i + 2 < nums.length; i++) if (nums[i] && nums[i + 1] && nums[i + 2] && +nums[i][0] + 1 === +nums[i + 1][0] && +nums[i + 1][0] + 1 === +nums[i + 2][0]) return true; return false; });
  out.p14_stat_banner = [...document.querySelectorAll("body *")].some((p) => { const s = getComputedStyle(p); if (!/grid|flex/.test(s.display) || s.flexDirection === "column") return false; const kids = [...p.children].filter(vis); if (kids.length < 3 || kids.length > 5) return false; const big = kids.filter((k) => [...k.querySelectorAll("*"), k].some((n) => parseFloat(getComputedStyle(n).fontSize) >= 22 && /\d/.test(n.textContent) && n.textContent.length < 18)); return big.length === kids.length; });
  const emoji = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;
  out.p15_emoji_nav = [...document.querySelectorAll("nav, aside")].some((n) => emoji.test(n.textContent));
  out.p16_all_caps = all.some((el) => getComputedStyle(el).textTransform === "uppercase" && el.textContent.trim().length > 1) || [...document.querySelectorAll("h1,h2,h3,h4,th,label")].some((el) => /^[A-Z0-9 ]{5,}$/.test(el.textContent.trim()));
  out.css_glassmorphism = all.some((el) => { const s = getComputedStyle(el); return (s.backdropFilter && s.backdropFilter !== "none") || (s.webkitBackdropFilter && s.webkitBackdropFilter !== "none"); });
  return out;
}
"""


def audit(page):
    r = page.evaluate(JS)
    hits = sorted(k for k, v in r.items() if v is True)
    return hits, r


def bucket(n):
    return "heavy" if n >= 4 else "mild" if n >= 2 else "clean"


def run(page, base, targets=("", "s/chain", "e/ethereum", "e/jpmorgan", "changes", "roadmap", "method", "hacks", "agents", "research")):
    results = []
    for theme in ("light", "dark"):
        for t in targets:
            page.goto(base + t)
            page.wait_for_timeout(700)
            page.evaluate(f"document.documentElement.dataset.theme = '{theme}'")
            page.wait_for_timeout(450)  # let color transitions settle before reading computed colors
            hits, raw = audit(page)
            if theme == "dark":  # permanent dark means dark by default, not an available toggle
                hits = [h for h in hits if h != "p5_permanent_dark"]
            results.append((theme, "/" + t, hits, raw.get("p6_detail")))
    return results


if __name__ == "__main__":
    sys.path.insert(0, os.path.dirname(__file__))
    import site_qa as qa  # noqa: E402  (builds the site and serves it)
    from playwright.sync_api import sync_playwright
    srv, base = qa.serve()
    bad = 0
    with sync_playwright() as pw:
        kw = {"executable_path": os.environ["CHROME"]} if os.environ.get("CHROME") else {}
        br = pw.chromium.launch(**kw, args=["--no-sandbox"])
        pg = br.new_page(viewport={"width": 1280, "height": 900})
        for theme, t, hits, detail in run(pg, base):
            print(f"{bucket(len(hits)):6} {theme:5} {t:16} {hits} {detail if 'p6_low_contrast' in hits else ''}")
            bad += len(hits) > 1
        br.close()
    srv.shutdown()
    sys.exit(1 if bad else 0)
