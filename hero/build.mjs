// Bundles the hero island into site/hero.js and site/hero.css. Run `npm install` here first, then `node build.mjs`.
import { build } from "esbuild";
import path from "node:path";
import { fileURLToPath } from "node:url";
const here = path.dirname(fileURLToPath(import.meta.url));
await build({
  entryPoints: [path.join(here, "src/index.jsx")],
  outfile: path.join(here, "../site/hero.js"),
  bundle: true, minify: true, format: "iife", target: ["es2020"], jsx: "automatic", legalComments: "none",
  alias: { "@": path.join(here, "src") },
  define: { "process.env.NODE_ENV": '"production"' },
  loader: { ".css": "css" },
});
console.log("hero bundle written to site/hero.js and site/hero.css");
