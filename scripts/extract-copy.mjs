// Pulls every human readable string out of the site files so copy can be reviewed and linted in one place.
import fs from "node:fs";
const files = ["site/index.html", "site/app.js", "site/render.js", "site/view.js", "site/note.js", "lib/indenture.js", "api/mcp.js", "scripts/build-pages.mjs"];
export function extract() {
  const out = [];
  for (const f of files) {
    const src = fs.readFileSync(f, "utf8").split("\n");
    src.forEach((line, i) => {
      const parts = [];
      if (f.endsWith(".html")) {
        for (const m of line.matchAll(/>([^<>]{12,})</g)) parts.push(m[1]);
        for (const m of line.matchAll(/(?:placeholder|title|aria-label)="([^"]{6,})"/g)) parts.push(m[1]);
      } else {
        for (const m of line.matchAll(/(["'`])((?:\\.|(?!\1).){14,}?)\1/g)) parts.push(m[2]);
        for (const m of line.matchAll(/>([^<>$`]{12,})</g)) parts.push(m[1]);
      }
      for (let p of parts) {
        p = p.replace(/\$\{[^}]*\}/g, "{x}");
        for (let frag of p.split(/<[^>]+>/)) {
          frag = frag.replace(/&[a-z]+;/g, " ").replace(/\s+/g, " ").trim();
          if (frag.length < 12 || !/[a-zA-Z]{3,}\s+[a-zA-Z]{2,}/.test(frag)) continue;
          if (/^(https?:|data\/|#\/|[.#\w-]+\s*[:{])/.test(frag) || /[{};]\s*$/.test(frag) || /^(function|const|return|if|for)\b/.test(frag)) continue;
          if (/=>|\)\s*[,;{]|\b(const|return|\.map|\.sort|\.filter)\b/.test(frag)) continue;
          out.push({ file: f, line: i + 1, text: frag });
        }
      }
    });
  }
  // Research notes: our own prose only. Verbatim quotes, reference keys and link targets are left out.
  for (const f of fs.existsSync("data/research") ? fs.readdirSync("data/research").filter((x) => x.endsWith(".json")) : []) {
    const P = JSON.parse(fs.readFileSync(`data/research/${f}`, "utf8"));
    const push = (where, text) => {
      const t = String(text ?? "").replace(/\*\*/g, "").replace(/\[([^\]]+)\]\([^)]*\)/g, "$1").replace(/\s*\[[a-z0-9]+\]/g, "").replace(/"[^"]*"/g, "quoted words").replace(/\s+/g, " ").trim();
      if (t.length >= 12) out.push({ file: `data/research/${f}`, line: where, text: t });
    };
    const tab = (where, t) => { push(where, t.cap); t.head.forEach((h) => push(where, h)); t.rows.forEach((r) => r.forEach((c) => push(where, c))); };
    [P.title, P.subtitle, P.description].forEach((x) => push("head", x));
    P.abstract.forEach((x) => push("abstract", x));
    tab("numbers", P.numbers);
    P.sections.forEach((sec, i) => {
      const w = `s${i + 1}`;
      push(w, sec.title);
      for (const b of sec.blocks) { if (b.t === "table") tab(w, b); else if (b.items) b.items.forEach((x) => push(w, x)); else if (b.t === "qa") { push(w, b.q); push(w, b.a); } else if (b.x) push(w, b.x); }
    });
    if (P.hero) push("hero", P.hero.cap);
    (P.findings ?? []).forEach((x) => push("findings", x));
    Object.entries(P.figures).forEach(([k, g]) => {
      push(k, g.cap);
      (g.groups ?? []).forEach((gr) => { push(k, gr.label); gr.rows.forEach((r) => { push(k, r.when); push(k, r.text); }); });
      (g.rows ?? []).forEach((r) => { push(k, r.when); push(k, r.text); });
      (g.legend ?? []).forEach((x) => push(k, x[1]));
      (g.cols ?? []).forEach((c) => { push(k, c.title); push(k, c.claim); c.cells.forEach((x) => push(k, x)); });
    });
    Object.entries(P.refs).forEach(([k, r]) => push(`ref ${k}`, r.text));
  }
  return out;
}
if (import.meta.url === `file://${process.argv[1]}`) for (const s of extract()) console.log(`${s.file}:${s.line}\t${s.text}`);
