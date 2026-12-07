// Pulls every human readable string out of the site files so copy can be reviewed and linted in one place.
import fs from "node:fs";
const files = ["site/index.html", "site/app.js", "site/render.js", "lib/indenture.js", "api/mcp.js", "scripts/build-pages.mjs"];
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
  return out;
}
if (import.meta.url === `file://${process.argv[1]}`) for (const s of extract()) console.log(`${s.file}:${s.line}\t${s.text}`);
