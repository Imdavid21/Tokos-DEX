/* The research note, a long page drawn at build time from data/research/note-1.json. Node only.
   Set in its own serif, with numbered references in the order they are first used. */
"use strict";
module.exports = (P0, { esc, dateLabel }) => {
  const num = new Map();
  const cite = (k) => {
    if (!P0.refs[k]) return `[${esc(k)}]`;
    if (!num.has(k)) num.set(k, num.size + 1);
    const n = num.get(k);
    return `<a class="cite" href="#ref-${n}">[${n}]</a>`;
  };
  // Verbatim quotes get curly marks, [key] becomes a numbered reference, [text](/path) a site link.
  const rich = (s) => esc(s).replace(/&quot;(.+?)&quot;/g, "“$1”").replace(/&#39;/g, "’").replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/2\^(\d+)/g, "2<sup>$1</sup>")
    .replace(/\[([^\]]+)\]\((\/[^)]*)\)/g, '<a class="in" href="$2">$1</a>').replace(/\s+(?=\[[a-z0-9]+\])/g, "").replace(/\[([a-z0-9]+)\]/g, (_, k) => cite(k));
  let tn = 0, fn = 0;
  const table = (t) => `<figure class="ptab${t.cls ? " " + t.cls : ""}"><figcaption><b>Table ${++tn}.</b> ${rich(t.cap)}</figcaption><div class="table-wrap"><table><thead><tr>${t.head.map((h) => `<th class="l" scope="col">${esc(h)}</th>`).join("")}</tr></thead><tbody>${t.rows.map((r) => `<tr>${r.map((c, i) => `<td class="l" data-h="${esc(t.head[i])}">${rich(c)}</td>`).join("")}</tr>`).join("")}</tbody></table></div></figure>`;
  const fig = (id) => {
    const g = P0.figures[id]; if (!g) return "";
    const n = ++fn, cap = `<figcaption><b>Figure ${n}.</b> ${rich(g.cap)}${g.ref ? " " + rich(g.ref) : ""}</figcaption>`;
    const wrap = (cls, body) => `<figure class="pfig ${cls}" id="fig-${n}">${body}${cap}</figure>`;
    if (g.type === "timeline") return wrap("ptl", `<ol>${g.rows.map((r) => `<li><time>${esc(r.when)}</time><span>${rich(r.text)}${r.ref ? " " + rich(r.ref) : ""}</span></li>`).join("")}</ol>`);
    if (g.type === "routes") return wrap("prt", `<div class="proutes">${g.cols.map((c) => `<div><b>${esc(c.title)}</b><p>${esc(c.claim)}</p><dl>${c.cells.map((x, i) => `<dt>${esc(g.head[i])}</dt><dd>${esc(x)}</dd>`).join("")}</dl></div>`).join("")}</div>`);
    if (g.type === "waffle") return wrap("pwf", `<div class="pwaf"><div class="pwg" aria-hidden="true">${Array.from({ length: 100 }, (_, i) => `<i${i < g.filled ? ' class="on"' : ""}></i>`).join("")}</div><ul>${g.legend.map(([k, t]) => `<li><i class="${k}"></i>${esc(t)}</li>`).join("")}</ul></div>`);
    if (g.type === "rail") return wrap("prl", `<div class="prail">${g.rows.map((r) => `<div${r.text ? "" : ' class="none"'}><b>${esc(r.when)}</b><span>${esc(r.text)}</span></div>`).join("")}</div>`);
    if (g.type === "diverge") return wrap("pdv", `<div class="pbars">${g.rows.map((r) => `<div class="pbar ${r.value < 0 ? "neg" : "pos"}"><span class="pw">${esc(r.when)}</span><span class="pt"><i style="${r.value < 0 ? "right" : "left"}:50%;width:${((Math.abs(r.value) / g.max) * 50).toFixed(1)}%"></i></span><span class="pv">${esc(r.text)}</span></div>`).join("")}</div>`);
    if (g.type === "curve") {
      // Lognormal arrival curve, drawn from the frozen parameters in the note.
      const W = 520, H = 300, L = 44, Rr = 14, T = 16, B = 34, [y0, y1] = g.years;
      const erf = (x) => { const t = 1 / (1 + 0.3275911 * Math.abs(x)), y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x); return x < 0 ? -y : y; };
      const cdf = (yr, med) => { const t = yr - g.t0; return t <= 0 ? 0 : 0.5 * (1 + erf(Math.log(t / med) / (g.sigma * Math.SQRT2))); };
      const X = (yr) => L + ((yr - y0) / (y1 - y0)) * (W - L - Rr), Y = (pr) => T + (1 - pr) * (H - T - B);
      const line = (med) => { let d = ""; for (let yr = y0; yr <= y1 + 1e-9; yr += 0.25) d += `${d ? "L" : "M"}${X(yr).toFixed(1)} ${Y(cdf(yr, med)).toFixed(1)}`; return d; };
      const grid = [0, 0.25, 0.5, 0.75, 1].map((v) => `<line x1="${L}" x2="${W - Rr}" y1="${Y(v)}" y2="${Y(v)}" class="g"/><text x="${L - 8}" y="${Y(v) + 4}" text-anchor="end">${v * 100}%</text>`).join("");
      const xs = []; for (let yr = y0; yr <= y1; yr += 3) xs.push(`<text x="${X(yr)}" y="${H - 10}" text-anchor="middle">${yr}</text>`);
      const dl = g.deadlines.map((yr) => `<line x1="${X(yr)}" x2="${X(yr)}" y1="${T}" y2="${H - B}" class="d"/>`).join("");
      const pts = g.points.map(([yr, t]) => `<circle cx="${X(yr).toFixed(1)}" cy="${Y(cdf(yr, g.medians.baseline)).toFixed(1)}" r="4"/><text x="${(X(yr) + 8).toFixed(1)}" y="${(Y(cdf(yr, g.medians.baseline)) + 16).toFixed(1)}" class="b">${esc(t)} by ${yr}</text>`).join("");
      const end = (k, t) => `<text x="${W - Rr - 4}" y="${(Y(cdf(y1, g.medians[k])) - 8).toFixed(1)}" text-anchor="end">${t}</text>`;
      return wrap("pcv", `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(g.cap)}">${grid}${xs.join("")}${dl}<path d="${line(g.medians.early)}" class="s"/><path d="${line(g.medians.late)}" class="s"/><path d="${line(g.medians.baseline)}" class="m"/>${pts}${end("early", "Early")}${end("late", "Late")}</svg>`);
    }
    const w = (v) => (v <= 0 ? 0 : g.linear ? (v / g.max) * 100 : (Math.log10(v) / Math.log10(g.max)) * 100);
    const axis = g.linear ? "" : `<div class="pbar pax" aria-hidden="true"><span class="pw"></span><span class="pt">${g.ticks.map((t) => `<em style="left:${w(t.value).toFixed(1)}%">${esc(t.text)}</em>`).join("")}</span><span class="pv"></span></div>`;
    const groups = g.groups.map((gr) => `${g.groups.length > 1 ? `<p class="pgl">${esc(gr.label)}</p>` : ""}${gr.rows.map((r) => `<div class="pbar ${r.kind ?? gr.kind}${r.value <= 0 ? " zero" : ""}"><span class="pw">${esc(r.when)}</span><span class="pt"><i style="width:${w(r.value).toFixed(1)}%"></i></span><span class="pv">${esc(r.text)}${r.ref ? " " + rich(r.ref) : ""}</span></div>`).join("")}`).join("");
    return wrap(`pb-${id}`, `<div class="pbars">${groups}${axis}</div>`);
  };
  const block = (b) => (b.t === "p" ? `<p>${rich(b.x)}</p>` : b.t === "h3" ? `<h3>${esc(b.x)}</h3>` : b.t === "list" ? `<ul>${b.items.map((x) => `<li>${rich(x)}</li>`).join("")}</ul>`
    : b.t === "olist" ? `<ol>${b.items.map((x) => `<li>${rich(x)}</li>`).join("")}</ol>` : b.t === "table" ? table(b) : b.t === "fig" ? fig(b.id) : b.t === "quote" ? `<p class="pq">${esc(b.x)}</p>` : b.t === "qa" ? `<h3>${esc(b.q)}</h3><p>${rich(b.a)}</p>` : "");
  // Hero: character art, rings of glyphs whose weight follows distance from the centre. Decorative.
  const hero = () => {
    const C = 60, Rw = 15, W = 720, H = 240, px = W / C, py = H / Rw, ramp = " .-=+*#%@";
    const rows = [];
    for (let r = 0; r < Rw; r++) {
      const main = { x: [], t: "" }, tint = { x: [], t: "" };
      for (let c = 0; c < C; c++) {
        const u = ((c + 0.5) / C - 0.5) * 2 * (W / H) * 0.62, v = ((r + 0.5) / Rw - 0.5) * 2;
        const d = Math.pow(Math.pow(Math.abs(u), 3) + Math.pow(Math.abs(v), 3), 1 / 3), n = (((c * 73856093) ^ (r * 19349663)) >>> 0) % 100 / 100;
        const k = Math.max(0, Math.min(1, 0.5 + 0.5 * Math.cos(d * 7.2) - (d > 1.75 ? (d - 1.75) * 2 : 0) + (n - 0.5) * 0.22));
        const ch = ramp[Math.round(k * (ramp.length - 1))]; if (ch === " ") continue;
        const g = k < 0.62 ? tint : main; g.x.push((c * px + px / 2).toFixed(0)); g.t += ch === "." ? "·" : ch;
      }
      const y = (r * py + py * 0.72).toFixed(0);
      rows.push(`${main.t ? `<text y="${y}" x="${main.x.join(" ")}">${esc(main.t)}</text>` : ""}${tint.t ? `<text y="${y}" x="${tint.x.join(" ")}" class="v">${esc(tint.t)}</text>` : ""}`);
    }
    return `<figure class="phero" aria-hidden="true"><svg viewBox="0 0 ${W} ${H}" text-anchor="middle">${rows.join("")}</svg></figure>`;
  };
  // Built in reading order so references number by first use.
  const abs = P0.abstract.map((x) => `<p>${rich(x)}</p>`).join("");
  const finds = `<section class="pfind" id="findings"><h2>Key findings</h2><ol>${P0.findings.map((x) => `<li>${rich(x)}</li>`).join("")}</ol></section>`;
  const nums = table(P0.numbers);
  const secs = P0.sections.map((sec, i) => `<section id="s${i + 1}"><h2>${i + 1}. ${esc(sec.title)}</h2>${sec.blocks.map(block).join("")}</section>`).join("");
  const refs = [...num.keys()].map((k) => { const r = P0.refs[k]; let host = r.url; try { host = new URL(r.url).hostname.replace(/^www\./, ""); } catch { /* keep the address */ } return `<li id="ref-${num.get(k)}">${esc(r.text)}. <a href="${esc(r.url)}" rel="noopener">${esc(host)}</a></li>`; }).join("");
  return `<article class="paper">
  <header class="phead"><h1>${esc(P0.title)}</h1>
  <p class="psub">${esc(P0.subtitle)}</p>
  <p class="pmeta"><span><time datetime="${esc(P0.published)}">${dateLabel(P0.published)}</time></span></p></header>
  ${hero()}
  <section class="pabs" id="abstract"><h2>Abstract</h2>${abs}</section>
  ${finds}
  ${nums}
  ${secs}
  <section id="references"><h2>References</h2><ol class="refs">${refs}</ol></section>
  </article>`;
};

/* One paragraph of the note for another page: no reference numbers, curly quotes, site links kept. */
module.exports.plain = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"(.+?)"/g, "“$1”").replace(/'/g, "’").replace(/\*\*(.+?)\*\*/g, "$1")
  .replace(/\[([^\]]+)\]\((\/[^)]*)\)/g, '<a class="ul" href="$2">$1</a>').replace(/\s*\[[a-z0-9]+\]/g, "");
