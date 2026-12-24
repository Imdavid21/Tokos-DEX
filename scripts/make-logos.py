#!/usr/bin/env python3
"""Small greyscale logo discs for every entity whose grade rests on evidence, served from our own site.

The design uses colour for grades only and draws a hollow ring where nothing public was found, so only entities with
evidence get a logo. Reads data/latest/quantum.json, fetches each entity's logo address once, and writes
site/logos/<id>.webp at 96 by 96. A logo that cannot be fetched is skipped and the page shows a letter instead.

    python3 scripts/make-logos.py            only the missing ones
    python3 scripts/make-logos.py --all      every one again
    python3 scripts/make-logos.py --prune    also delete discs of entities that no longer need one

Needs Pillow (pip install pillow).
"""
import io, json, pathlib, sys, urllib.request
from concurrent.futures import ThreadPoolExecutor
from PIL import Image, ImageOps, ImageStat

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / "site" / "logos"
SIZE = 96
UA = {"User-Agent": "Mozilla/5.0 (X11; Linux x86_64) logo-cache/1.0"}


def disc(raw):
    im = Image.open(io.BytesIO(raw))
    if getattr(im, "n_frames", 1) > 1:
        im.seek(0)
    im = im.convert("RGBA")
    if min(im.size) < 16:
        return None
    alpha = im.getchannel("A")
    corner = max(alpha.getpixel(p) for p in [(0, 0), (im.width - 1, 0), (0, im.height - 1), (im.width - 1, im.height - 1)])
    edge = max(alpha.getpixel(p) for p in [(im.width // 2, 0), (0, im.height // 2), (im.width - 1, im.height // 2), (im.width // 2, im.height - 1)])
    round_already = corner < 40 and edge > 200
    box = alpha.getbbox()
    if box is None:
        return None
    ink = ImageStat.Stat(im.convert("L"), alpha).mean[0]
    if corner < 40 and not round_already:
        im = im.crop(box)
        inner = int(SIZE * 0.64)
        im = ImageOps.contain(im, (inner, inner), Image.LANCZOS)
        ground = 20 if ink > 200 else 255
        base = Image.new("RGBA", (SIZE, SIZE), (ground, ground, ground, 255))
        base.alpha_composite(im, ((SIZE - im.width) // 2, (SIZE - im.height) // 2))
    else:
        im = ImageOps.fit(im, (SIZE, SIZE), Image.LANCZOS)
        ground = 20 if ink > 235 else 255
        base = Image.new("RGBA", (SIZE, SIZE), (ground, ground, ground, 255))
        base.alpha_composite(im)
    grey = base.convert("L")
    mid = grey.crop((SIZE // 6, SIZE // 6, SIZE - SIZE // 6, SIZE - SIZE // 6))
    if ImageStat.Stat(mid).stddev[0] < 6 and ImageStat.Stat(mid).mean[0] < 90:
        # A mark that is one flat block of colour, such as Base's square, turns into an empty dark disc. Draw the block itself.
        grey = Image.new("L", (SIZE, SIZE), 255)
        k = int(SIZE * 0.46)
        grey.paste(20, ((SIZE - k) // 2, (SIZE - k) // 2, (SIZE + k) // 2, (SIZE + k) // 2))
    return grey


def fetch(e):
    try:
        with urllib.request.urlopen(urllib.request.Request(e["logo"], headers=UA), timeout=15) as r:
            im = disc(r.read())
        if im is None:
            return e["id"], "too small or empty"
        im.save(OUT / f"{e['id']}.webp", "WEBP", quality=82, method=6)
        return e["id"], None
    except Exception as x:  # one bad logo never stops the rest
        return e["id"], str(x)[:80]


def main():
    q = json.loads((ROOT / "data/latest/quantum.json").read_text())
    OUT.mkdir(parents=True, exist_ok=True)
    want = {e["id"]: e for e in q["entities"] if e.get("stageStatus") != "default"}
    if "--prune" in sys.argv:
        for p in OUT.glob("*.webp"):
            if p.stem not in want:
                p.unlink()
    todo = [e for e in want.values() if e.get("logo") and ("--all" in sys.argv or not (OUT / f"{e['id']}.webp").exists())]
    with ThreadPoolExecutor(16) as pool:
        res = list(pool.map(fetch, todo))
    bad = [(i, why) for i, why in res if why]
    none = [i for i, e in want.items() if not e.get("logo")]
    have = sum(1 for i in want if (OUT / f"{i}.webp").exists())
    print(f"{have} of {len(want)} discs, {len(todo) - len(bad)} written now, {len(none)} without a logo address")
    for i, why in bad:
        print("  skipped", i, why)


main()
