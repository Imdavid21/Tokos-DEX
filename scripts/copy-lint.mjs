// Enforces the mechanical rules in docs/copy-guide.md. Errors fail the run, warnings print.
import fs from "node:fs";
import { extract } from "./extract-copy.mjs";

const banned = [
  ["C1", /\bdelve\b/i], ["C2", /\bleverag(e|es|ing|ed)\b/i], ["C3", /\butili[sz](e|es|ing|ed)\b/i], ["C4", /\bseamless(ly)?\b/i],
  ["C5", /\brobust(ness)?\b/i], ["C6", /\b(unlock|unleash|empower)(s|ed|ing)?\b/i], ["C7", /\b(elevate|supercharge)[sd]?\b/i], ["C8", /\bharness(es|ed|ing)?\b/i],
  ["C9", /\b(cutting[- ]edge|state[- ]of[- ]the[- ]art|next[- ]generation)\b/i], ["C10", /\b(game[- ]chang(er|ing)|revolutioni[sz]e[sd]?)\b/i],
  ["C11", /\bstreamlin(e|es|ed|ing)\b/i], ["C12", /\b(holistic|end[- ]to[- ]end)\b/i], ["C14", /\b(landscape|realm|tapestry|journey)\b/i],
  ["C15", /\bnavigat(e|es|ing)\b/i], ["C16", /\bdeep[- ]dive\b|\bdive into\b/i], ["C17", /it('| i)s (important|worth) (to )?not(e|ing)/i],
  ["C18", /at the end of the day/i], ["C19", /\bin today'?s\b/i], ["C20", /whether you('| a)re a/i], ["C21", /look no further/i],
  ["C22", /\b(simply|easily|effortless(ly)?)\b/i], ["C24", /click here/i], ["C26", /\b(unprecedented|groundbreaking|transformative)\b/i],
  ["C27", /\b(best[- ]in[- ]class|world[- ]class|industry[- ]leading)\b/i], ["C28", /\b(mission[- ]critical|enterprise[- ]grade)\b/i],
  ["C29", /\b(plethora|myriad|multitude)\b/i], ["C30", /\b(foster|bolster|underscore)(s|ed|ing)?\b/i], ["C33", /\b(innovative|novel)\b/i],
  ["B10", /\b(very|really|extremely|highly|truly)\b/i], ["B11", /\b(perhaps|somewhat|fairly|quite)\b/i], ["B12", /\bin order to\b/i],
  ["D1", /\bnot (just |only )?[a-z ]{2,30}, but\b|\bnot (just|only) [a-z ]{2,30} but\b/i], ["D2", /(^|\. )Not [a-z ]{2,24}\. [A-Z]/],
  ["D8", /\b(here is|here's) the thing\b/i], ["D9", /(^|\. )Let'?s\b/], ["D10", /(^|\. )Imagine\b/], ["D11", /(^|\. )Whether\b/],
  ["D13", /\b(isn't just|more than just)\b/i], ["D26", /\b(pro tip|fun fact|quick note)\b/i], ["D27", /the good news is/i], ["D28", /the (reality|truth) is/i],
  ["D29", /make no mistake/i], ["D30", /\bwhen it comes to\b/i], ["N4", /\b(oops|uh oh|whoops)\b/i], ["N14", /coming soon/i], ["N15", /something went wrong/i],
  ["D17", /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u], ["D18", /!/], ["D21", /[–—]/], ["D22", /\s-\s/], ["D25", /…/],
  ["E6", /\S {2,}\S/], ["E8", /\d \%/], ["E9", /\s[,.]\s/], ["E11", /\b\d+ x\b/],
  ["I7", /\b(utilisation|utilised|modelled|modelling|realised|realise|colour(ed)?|behaviour|analyse[sd]?|organis(e|ed|ation)|favour(ed|ite)?)\b/i],
  ["I17", /\bzombie\b/i], ["I18", /\bdegenerate\b/i], ["I19", /\bingest\b/i], ["I22", /\bLending open data\b/],
  ["E13", /\s\|\s/],
];
const titleOk = new Set(["Global Risk Institute", "Morpho Blue", "Aave V3", "Spark Lend", "Indenture PSL", "Monte Carlo", "Fraunces", "IBM Plex Mono", "Palo Alto Networks", "Project Quantum Leap", "Cryptography Incident Review Group", "The Next Web", "BlackRock Digital Assets Research", "United Arab Emirates"]);
let errors = 0, warns = 0;
const report = (kind, s, id, msg) => { console[kind === "ERROR" ? "error" : "log"](`${kind} ${id} ${s.file}:${s.line}  ${msg}\n    "${s.text.slice(0, 140)}"`); kind === "ERROR" ? errors++ : warns++; };

for (const s of extract()) {
  for (const [id, re] of banned) if (re.test(s.text.replace(/\{x\}/g, "x"))) report("ERROR", s, id, `matches ${re}`);
  const body = s.text.replace(/\{x\}/g, "x");
  if (s.file.startsWith("data/research/") && !String(s.line).startsWith("ref ") && /:/.test(body)) report("ERROR", s, "R1", "no colons in research prose");
  if (/\b([A-Z][a-z]+ ){2,}[A-Z][a-z]+\b/.test(body) && ![...titleOk].some((t) => body.includes(t))) report("ERROR", s, "J1", "title case, use sentence case");
  if (/\b[A-Z]{4,}\b/.test(body) && !/\b(USDC|USDT|PYUSD|RLUSD|USDG|WBTC|WETH|APY|LLTV|AAA|IBM|CSV|DEFI|ETH|BTC)\b/.test(body)) report("WARN", s, "E21", "all caps word");
  for (const sent of body.split(/(?<=[.?!])\s+(?=[A-Z])/)) { const n = sent.split(/\s+/).length; if (n > 28) report("WARN", s, "B2", `${n} word sentence`); }
  if (body.split(/\s+/).length > 70) report("WARN", s, "B3", "long paragraph");
  if ((body.match(/;/g) || []).length > 1) report("WARN", s, "D23", "more than one semicolon");
}
for (const f of ["site/styles.css"]) {
  const css = fs.readFileSync(f, "utf8");
  if (/text-transform:\s*uppercase/.test(css)) { console.error(`ERROR E22 ${f}  text-transform: uppercase is not allowed`); errors++; }
}
const rules = (fs.readFileSync("docs/copy-guide.md", "utf8").match(/^- [A-Z][0-9]+\./gm) || []).length;
console.log(`\n${rules} rules in the guide, ${errors} errors, ${warns} warnings`);
if (rules < 250) { console.error("guide has fewer than 250 rules"); process.exit(1); }
process.exit(errors ? 1 : 0);
