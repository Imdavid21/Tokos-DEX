import { build } from "esbuild";
await build({
  entryPoints: ["src/main.jsx"], bundle: true, minify: true, format: "iife", target: "es2020",
  outfile: "../site/ui.js", jsx: "automatic", define: { "process.env.NODE_ENV": '"production"' }, legalComments: "none",
});
console.log("built ../site/ui.js");
