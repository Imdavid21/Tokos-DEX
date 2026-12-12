/* PQAI renderer. Pure HTML builders shared by the browser (app.js) and the static page build
   (scripts/build-pages.mjs), so a reader that runs no JavaScript, such as an AI crawler, gets the page a person sees.
   Nothing in this file touches the DOM. */
(function (root, make) {
  const R = make();
  if (typeof module === "object" && module.exports) module.exports = R;
  else root.IR = R;
})(typeof self !== "undefined" ? self : globalThis, function () {
  const ctx = {
    Q: null, H: null, small: false, site: "",
    live: { chains: null, coins: null, stable: null },
    state: { q: "", sector: "", full: false, ratedOnly: false, grade: "", evidence: "", stage: "", country: "", kind: "", scn: "baseline", qk: "baseline", qs: 1, qy: 2035, sort: "value", dir: -1, shown: 60 },
  };
  const state = ctx.state, live = ctx.live;
  const PAGE = 60, SCN = ["early", "baseline", "late"], SECTOR = {};
  let Q = null, REF = 2026.93;

  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const pct = (n) => (n == null ? '<span class="dim">n/a</span>' : `${(n * 100).toFixed(1)}%`);
  const KIND = { structural: "ok", measured: "ok", sourced: "ok", inherited: "ok", primary: "ok", secondary: "warn", proxy: "warn", assumption: "bad", default: "bad", unrated: "" };
  const chip = (t, cls) => `<span class="chip ${cls ?? KIND[t] ?? ""}">${esc(t)}</span>`;
  const gcls = (g) => (g ? "g" + g.charAt(0) : "");
  const grade = (g) => (g ? `<span class="grade ${gcls(g)}">${esc(g)}</span>` : '<span class="grade nr">Not rated</span>');
  const fineOf = (e, k) => ({ early: e.gradeFineEarly ?? e.gradeEarly, baseline: e.gradeFine ?? e.grade, late: e.gradeFineLate ?? e.gradeLate })[k];
  const mono = (n) => esc(String(n ?? "?").replace(/[^A-Za-z0-9 ]/g, " ").trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join("").toUpperCase() || "?");
  const thumb = (e, big) => `<span class="thumb${big ? " big" : ""}" aria-hidden="true">${mono(e.name)}${e.logo ? `<img${e.logo.includes("/s2/favicons") ? ' class="fav"' : ""} src="${esc(e.logo)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" onerror="this.remove()">` : ""}</span>`;
  const GC = { A: "var(--gA)", B: "var(--gB)", C: "var(--gC)", D: "var(--gD)", E: "var(--gE)" };
  const money = (n) => (n == null ? "n/a" : n >= 1e12 ? `$${(n / 1e12).toFixed(2)}T` : n >= 1e9 ? `$${(n / 1e9).toFixed(1)}B` : n >= 1e6 ? `$${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `$${(n / 1e3).toFixed(0)}K` : `$${Math.round(n)}`);
  const MKIND = { tvl: "TVL", cap: "Market cap", supply: "Supply", equity: "Market cap", oi: "Open interest" };
  const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const dateLabel = (d) => { const [y, m, dd] = String(d).slice(0, 10).split("-").map(Number); return `${dd} ${MONTHS[m - 1]} ${y}`; };
  const U = { home: "/", sector: (s) => `/s/${encodeURIComponent(s)}`, entity: (id) => `/e/${encodeURIComponent(id)}`, roadmap: "/roadmap", changes: "/changes", method: "/method", hacks: "/hacks", agents: "/agents", research: "/research" };

  // Market values: live feed values when the browser has them, else the build snapshot.
  const val = (e) => {
    const m = e.market; if (!m) return null; let v = null;
    if (e.feed?.startsWith("gecko:")) v = live.coins?.[e.feed.slice(6)]?.marketCap;
    else if (e.sector === "chain" && m.kind === "tvl") v = live.chains?.[e.llama];
    else if (e.feed?.startsWith("stable:")) v = live.stable?.[e.feed.slice(7)];
    return Number.isFinite(v) && v > 0 ? v : m.value;
  };
  const quote = (e) => (e.feed?.startsWith("gecko:") && live.coins?.[e.feed.slice(6)]) || { price: e.market?.price, change24h: e.market?.change24h };

  const setData = (q) => {
    Q = ctx.Q = q;
    Object.keys(SECTOR).forEach((k) => delete SECTOR[k]);
    Q.sectors.forEach((s) => (SECTOR[s.id] = s.label));
    const d = new Date(Q.referenceDate + "T00:00:00Z");
    REF = d.getUTCFullYear() + (d - Date.UTC(d.getUTCFullYear(), 0, 1)) / 31557600000;
    const kindOf = { primary: "sourced", inherited: "sourced", secondary: "secondary" };
    Q.byId = new Map();
    Q.entities.forEach((e) => {
      if (e.p) { Object.assign(e, Q.profiles[e.p]); e.breakdown = [{ label: "Migration stage", kind: kindOf[e.stageStatus] ?? "default", value: e.stage, basis: e.stageBasis, sources: e.sources }, ...e.inputs]; }
      Q.byId.set(e.id, e);
    });
    // Merged duplicates: an old coin id still opens the chain it was folded into.
    Object.entries(Q.aliases ?? {}).forEach(([a, id]) => { if (!Q.byId.has(a) && Q.byId.has(id)) Q.byId.set(a, Q.byId.get(id)); });
    return Q;
  };
  const setHacks = (h) => { ctx.H = h; return h; };

  const links = (ss) => (ss && ss.length ? `<span class="links">${ss.map((s) => `<a href="${esc(s.url)}" rel="noopener">${esc(s.title)}</a>`).join("")}</span>` : '<span class="dim">none</span>');
  const sectorName = (e) => SECTOR[e.sector] ?? e.sector;
  const yr = (t) => Math.floor(REF + t);
  const scnName = (k) => ({ early: "Early", baseline: "Baseline", late: "Late" }[k]);
  const scaleOf = (e) => (e.stageScale === "institution" ? Q.institutionStageScale : Q.stageScale);

  // Model, mirrored from packages/qel so the page can draw it. Numbers shown come from the data file.
  const f = (t, m, s) => (t <= 0 ? 0 : Math.exp(-((Math.log(t) - Math.log(m)) ** 2) / (2 * s * s)) / (t * s * Math.sqrt(2 * Math.PI)));
  const expo = (t, p) => (t <= p.availYears ? p.e0 : p.dormant + (p.e0 - p.dormant) * Math.pow(2, -(t - p.availYears) / p.halfLifeYears));

  // Chart geometry
  let W = 720, H = 300, AF = 12;
  const L = 46, Rm = 14, T = 14, B = 34, SPAN = 34;
  const X = (t) => L + (t / SPAN) * (W - L - Rm);
  const Y = (v) => T + (1 - v) * (H - T - B);
  const axes = (yAxis) => {
    let s = "";
    for (let y = Math.ceil(REF / 5) * 5; y <= REF + SPAN; y += 5) s += `<line x1="${X(y - REF)}" x2="${X(y - REF)}" y1="${T}" y2="${H - B}" stroke="var(--line)"/><text x="${X(y - REF)}" y="${H - 12}" text-anchor="middle" font-size="${AF}" fill="var(--dim)">${y}</text>`;
    if (yAxis) [0, 0.5, 1].forEach((v) => (s += `<line x1="${L}" x2="${W - Rm}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--line)" ${v === 0 ? "" : 'stroke-dasharray="3 4"'}/><text x="${L - 8}" y="${Y(v) + 4}" text-anchor="end" font-size="${AF}" fill="var(--dim)">${Math.round(v * 100)}%</text>`));
    else s += `<line x1="${L}" x2="${W - Rm}" y1="${Y(0)}" y2="${Y(0)}" stroke="var(--line)"/>`;
    return s;
  };
  const pts = (fn) => { const a = []; for (let t = 0.1; t <= SPAN; t += 0.25) a.push([X(t), fn(t)]); return a; };
  const line = (a) => a.map((p, i) => `${i ? "L" : "M"}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join("");
  const area = (a) => `${line(a)}L${a[a.length - 1][0].toFixed(1)} ${Y(0)}L${a[0][0].toFixed(1)} ${Y(0)}Z`;

  // Home figure: an interactive model. Cumulative odds a capable quantum computer exists by each year, for three scenarios,
  // against the exposed share of an entity at a chosen migration stage. Milestones link to public documents.
  const erf = (x) => { const a = Math.abs(x), t = 1 / (1 + 0.3275911 * a), y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-a * a); return x < 0 ? -y : y; };
  const cdf = (t, sc) => (t <= 0 ? 0 : 0.5 * (1 + erf((Math.log(t) - Math.log(sc.medianYears)) / (sc.sigma * Math.SQRT2))));
  const QSPAN = 28, QSTAGES = [0, 1, 2, 3];
  const QMILE = [
    { when: "Aug 2024", at: 2024.62, h: 0.12, text: "NIST publishes the first post-quantum standards, FIPS 203, 204 and 205.", href: "https://csrc.nist.gov/news/2024/postquantum-cryptography-fips-approved" },
    { when: "Nov 2024", at: 2024.87, h: 0.26, text: "NIST draft IR 8547 deprecates RSA and elliptic curve signatures in 2030 and disallows them in 2035, the dashed lines above.", href: "https://csrc.nist.gov/pubs/ir/8547/ipd" },
    { when: "May 2025", at: 2025.37, h: 0.4, text: "Gidney estimates RSA-2048 could fall to under one million noisy qubits in under a week.", href: "https://arxiv.org/abs/2505.15917" },
  ];
  // Plot starts today. Margins: left for the % axis, top for the policy year labels, bottom for the year axis.
  const qdim = () => (ctx.small ? { w: 420, h: 300, l: 50, r: 84, top: 20, pb: 268, fs: 14 } : { w: 1060, h: 360, l: 44, r: 124, top: 34, pb: 330, fs: 12.5 });
  const qBack = () => REF - 2024, qX = (t, d) => d.l + ((t + qBack()) / (QSPAN + qBack())) * (d.w - d.l - d.r), qY = (v, d) => d.top + (1 - v) * (d.pb - d.top);
  const qYear = (y) => y + 1 - REF; // end of year y, in years from the reference date
  const qParams = (stage) => { const P = Q.parameters; return { e0: P.e0.value, dormant: P.dormant.value, halfLifeYears: P.halfLifeYears.value, availYears: Math.max(0, 3 - stage) * P.yearsPerStage.value }; };
  const qNotch = (q) => { const B = [0, 0.01, 0.05, 0.15, 0.35, 1]; for (let i = 0; i < 5; i++) if (q < B[i + 1] || i === 4) return gradeOf(q) + Math.min(3, 1 + Math.floor(((q - B[i]) / (B[i + 1] - B[i])) * 3)); };
  const SC_IDS = ["early", "baseline", "late"], SC_COL = { early: "var(--loss)", baseline: "var(--arrive)", late: "var(--expo)" };
  const qCursor = () => {
    const d = qdim(), y = qClamp(state.qy), t = qYear(y), x = qX(t, d);
    const k = state.qk, dots = `<circle cx="${x.toFixed(1)}" cy="${qY(cdf(t, Q.scenarios[k]), d).toFixed(1)}" r="5.5" fill="${SC_COL[k]}" stroke="var(--surface)" stroke-width="2.5"/>`;
    const lx = Math.max(d.l + 20, Math.min(d.w - d.r - 20, x));
    let ticks = "";
    for (let yy = 2025; yy <= REF + QSPAN; yy += 5) { const tx = qX(yy - REF, d); if (Math.abs(tx - lx) > 42) ticks += `<text x="${tx.toFixed(1)}" y="${d.pb + d.fs + 7}" text-anchor="middle" font-size="${d.fs}" fill="var(--dim)">${yy}</text>`; }
    return `<g id="qcur">${ticks}<line x1="${x.toFixed(1)}" x2="${x.toFixed(1)}" y1="${d.top}" y2="${d.pb}" stroke="var(--text)" stroke-opacity=".5"/>${dots}<rect x="${(lx - 20).toFixed(1)}" y="${d.pb + 4}" width="40" height="${d.fs + 8}" rx="${(d.fs + 8) / 2}" fill="var(--text)"/><text x="${lx.toFixed(1)}" y="${d.pb + d.fs + 7}" text-anchor="middle" font-size="${d.fs}" font-weight="600" fill="var(--bg)">${y}</text></g>`;
  };
  const qRead = () => {
    const y = qClamp(state.qy), k = state.qk, v = cdf(qYear(y), Q.scenarios[k]);
    return `<div class="qbig"><b>${(v * 100).toFixed(0)}%</b><span>chance a capable quantum computer exists by the end of ${y}</span><small>${scnName(k)} arrival, median ${yr(Q.scenarios[k].medianYears)}</small></div>`;
  };
  const qlabHTML = () => {
    const d = qdim(), st = state.qs, p = qParams(st), x1 = d.w - d.r;
    let grid = "";
    [0, 0.5, 1].forEach((v) => (grid += `<line x1="${d.l}" x2="${x1}" y1="${qY(v, d)}" y2="${qY(v, d)}" stroke="var(--line)"${v ? ' stroke-dasharray="2 5"' : ""}/><text x="${d.l - 8}" y="${qY(v, d) + 4}" text-anchor="end" font-size="${d.fs}" fill="var(--dim)">${v * 100}%</text>`));
    // NIST IR 8547 policy years, the only milestones that sit in the future
    const policy = [[2030, "Deprecated"], [2035, "Disallowed"]].map(([y, label]) => { const x = qX(y - REF, d); return `<line x1="${x.toFixed(1)}" x2="${x.toFixed(1)}" y1="${d.top - 6}" y2="${d.pb}" stroke="var(--muted-2)" stroke-dasharray="2 4"/>${ctx.small ? "" : `<text x="${(x + 5).toFixed(1)}" y="${d.top - 10}" font-size="${d.fs - 1}" fill="var(--muted)">${label}</text>`}`; }).join("");
    const path = (fn) => { const a = []; for (let t = 0.02; t <= QSPAN; t += 0.2) a.push(`${a.length ? "L" : "M"}${qX(t, d).toFixed(1)} ${qY(fn(t), d).toFixed(1)}`); return a.join(""); };
    const eline = `M${qX(-qBack(), d).toFixed(1)} ${qY(p.e0, d).toFixed(1)}` + path((t) => expo(t, p)).replace(/^M/, "L");
    const exposure = `<path d="${eline}L${qX(QSPAN, d).toFixed(1)} ${qY(0, d)}L${qX(-qBack(), d).toFixed(1)} ${qY(0, d)}Z" fill="var(--ok)" opacity=".14"/><path d="${eline}" fill="none" stroke="var(--ok)" stroke-width="2"/>`;
    // Three lines, each labelled at its end. Tap a line or its label to read it in the big number.
    const ends = SC_IDS.map((k) => ({ k, y: qY(cdf(QSPAN, Q.scenarios[k]), d) })).sort((a, b) => a.y - b.y);
    for (let n = 1; n < ends.length; n++) ends[n].y = Math.max(ends[n].y, ends[n - 1].y + d.fs + 6);
    const ly = Object.fromEntries(ends.map((e) => [e.k, e.y]));
    const curves = SC_IDS.map((k) => { const on = k === state.qk, dd = path((t) => cdf(t, Q.scenarios[k])), m = yr(Q.scenarios[k].medianYears);
      return `<g class="qcv" data-qk="${k}" role="button" tabindex="0" aria-pressed="${on}" aria-label="${scnName(k)} arrival, median ${m}"><path d="${dd}" fill="none" stroke="transparent" stroke-width="16"/><path d="${dd}" fill="none" stroke="${SC_COL[k]}" stroke-width="${on ? 3 : 2}" stroke-linejoin="round"/><text x="${(d.w - d.r + 8).toFixed(1)}" y="${(ly[k] + 4).toFixed(1)}" font-size="${d.fs}" font-weight="${on ? 600 : 400}" fill="${SC_COL[k]}">${scnName(k)}${ctx.small ? "" : ` <tspan fill="var(--muted)" font-weight="400">${m}</tspan>`}</text></g>`; }).join("");
    const lx = qX(Math.max(0.15, p.availYears), d) + 6;
    const elabel = `<text x="${lx.toFixed(1)}" y="${qY(p.availYears > 0 ? 0.93 : 0.62, d).toFixed(1)}" font-size="${d.fs - 1}" font-weight="600" fill="var(--ok)">${p.availYears > 0 ? `Exposed until ${Math.floor(REF + p.availYears + 0.99)}` : "Exposure falling"}</text>`;
    const x0 = qX(0, d), past = `<rect x="${d.l}" y="${d.top}" width="${(x0 - d.l).toFixed(1)}" height="${d.pb - d.top}" fill="var(--fill-2)" opacity=".6"/><line x1="${x0.toFixed(1)}" x2="${x0.toFixed(1)}" y1="${d.top}" y2="${d.pb}" stroke="var(--muted-2)"/>`;
    // Milestones: dots in the band before today. Hover shows the card, a click keeps it open.
    const marks = QMILE.map((m, i) => { const x = qX(m.at - REF, d), y = qY(0.78 - i * 0.26, d); return `<line x1="${x.toFixed(1)}" x2="${x.toFixed(1)}" y1="${y}" y2="${d.pb}" stroke="var(--ok)" stroke-opacity=".5" stroke-dasharray="1 3" pointer-events="none"/><g class="qmk" data-i="${i}" role="button" tabindex="0" aria-label="${esc(m.when + ": " + m.text)}"><circle cx="${x.toFixed(1)}" cy="${y}" r="6" fill="var(--surface)" stroke="var(--ok)" stroke-width="2"/><circle cx="${x.toFixed(1)}" cy="${y}" r="14" fill="transparent"/></g>`; }).join("");
    const svg = `<svg class="qsvg" viewBox="0 0 ${d.w} ${d.h}" tabindex="0" role="slider" aria-label="Year" aria-valuemin="${Math.ceil(REF)}" aria-valuemax="${Math.floor(REF) + QSPAN - 1}" aria-valuenow="${state.qy}">${past}${grid}${policy}${exposure}${curves}${elabel}${marks}${qCursor()}</svg>`;
    const seg = QSTAGES.map((s) => `<button type="button" data-qs="${s}" aria-pressed="${s === st}">${s === 3 ? "3+" : s}</button>`).join("");
    return `<div class="qtop"><div id="qread">${qRead()}</div></div>
      <div class="qmain">${svg}<div class="qtip" id="qtip" hidden></div></div>
      <div class="qfoot"><div class="qpick"><span class="qlbl" title="How far an entity has moved to post-quantum signatures: 0 no plan found, 1 draft proposals, 2 testnet or accepted spec, 3 opt-in on mainnet. It sets when the green exposure starts to fall.">Migration stage</span><div class="qnums" role="group" aria-label="Migration stage">${seg}</div></div></div>`;
  };
  const hudStats = () => ({ median: yr(Q.scenarios.baseline.medianYears), p35: Math.round(cdf(qYear(2035), Q.scenarios.baseline) * 100), early: yr(Q.scenarios.early.medianYears) });
  const qTip = (i) => { const m = QMILE[i]; return `<b>${m.when}</b><a href="${m.href}" rel="noopener">${esc(m.text)}</a>`; };
  const qClamp = (y) => Math.min(Math.floor(REF) + QSPAN - 1, Math.max(Math.ceil(REF), y));
  const qYearAt = (frac) => { const d = qdim(), t = ((frac * d.w - d.l) / (d.w - d.l - d.r)) * (QSPAN + qBack()) - qBack(); return qClamp(Math.round(REF + t - 1)); };

  // Entity figure: arrival shape, exposed share, and the part that becomes expected loss
  const simP = (p, sc) => { let q = 0; for (let t = 0.0125; t < 150; t += 0.025) q += expo(t, p) * f(t, sc.medianYears, sc.sigma) * 0.025; return q; };
  const sim = (e, sc) => simP(e.params, sc);
  const entityChart = (e, k) => {
    const small = ctx.small;
    W = small ? 420 : 720; H = 300; AF = small ? 14 : 12;
    const sc = Q.scenarios[k], p = e.params;
    let peak = 0; for (let t = 0.1; t < SPAN; t += 0.25) peak = Math.max(peak, f(t, sc.medianYears, sc.sigma));
    const dens = pts((t) => Y((f(t, sc.medianYears, sc.sigma) / peak) * 0.92));
    const loss = pts((t) => Y((expo(t, p) * f(t, sc.medianYears, sc.sigma) / peak) * 0.92));
    const ex = pts((t) => Y(expo(t, p)));
    const xm = X(sc.medianYears), xp = X(p.availYears);
    return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(e.name)}: exposed share over time against the chance of quantum arrival in the ${esc(sc.label)} scenario. Expected loss ${(sim(e, sc) * 100).toFixed(1)} percent.">${axes(true)}
      <path d="${area(dens)}" fill="var(--arrive-a)"/><path d="${line(dens)}" fill="none" stroke="var(--arrive)" stroke-width="1.6"/>
      <path d="${area(loss)}" fill="var(--loss-a)"/>
      <path d="${line(ex)}" fill="none" stroke="var(--expo)" stroke-width="2.6" stroke-linejoin="round"/>
      <line x1="${xp}" x2="${xp}" y1="${T}" y2="${Y(0)}" stroke="var(--ok)" stroke-dasharray="4 4"/><text x="${xp + 6}" y="${T + 12}" class="lbl" font-size="${small ? 14 : 12.5}" font-weight="600" fill="var(--ok)">${small ? "Path live" : "Post-quantum path live"} ${yr(p.availYears)}</text>
      <line x1="${xm}" x2="${xm}" y1="${T + 22}" y2="${Y(0)}" stroke="var(--arrive)" stroke-dasharray="4 4"/><text x="${xm + 6}" y="${T + 34}" class="lbl" font-size="${small ? 14 : 12.5}" font-weight="600" fill="var(--arrive)">${small ? "Median" : "Median arrival"} ${yr(sc.medianYears)}</text></svg>`;
  };

  // Gauge: five equal bands from A to E, each drawn as concentric rings, with a needle at the value.
  const barPos = (q) => { const b = [0, 0.01, 0.05, 0.15, 0.35, 0.6]; for (let i = 0; i < 5; i++) if (q <= b[i + 1]) return (i + (q - b[i]) / (b[i + 1] - b[i])) / 5; return 1; };
  const gradeOf = (q) => { for (const b of Q.gradeBands) if (b.below == null || q < b.below) return b.grade; return "E"; };
  const gauge = (q, small) => {
    const cx = 160, cy = 150, r0 = 128, rings = small ? 3 : 4, gap = 0.035, pos = barPos(q), on = Math.min(4, Math.floor(pos * 5 - 1e-9));
    const pt = (r, a) => [cx + r * Math.cos(Math.PI * (1 - a)), cy - r * Math.sin(Math.PI * (1 - a))];
    const arc = (r, a0, a1) => { const [x0, y0] = pt(r, a0), [x1, y1] = pt(r, a1); return `M${x0.toFixed(1)} ${y0.toFixed(1)}A${r} ${r} 0 0 1 ${x1.toFixed(1)} ${y1.toFixed(1)}`; };
    let s = "";
    for (let i = 0; i < 5; i++) for (let k = 0; k < rings; k++) s += `<path d="${arc(r0 - k * 8, i / 5 + gap, (i + 1) / 5 - gap)}" fill="none" stroke="${GC["ABCDE"[i]]}" stroke-width="4.5" stroke-linecap="round" opacity="${i === on ? 1 : 0.3}"/>`;
    const [nx, ny] = pt(r0 - rings * 8 - 6, pos), [bx, by] = pt(r0 - rings * 8 + 4, pos);
    const tick = ["A", "B", "C", "D", "E"].map((n, i) => { const [x, y] = pt(r0 + 16, (i + 0.5) / 5); return `<text x="${x.toFixed(1)}" y="${(y + 4).toFixed(1)}" text-anchor="middle" font-size="11" font-family="var(--font-mono)" fill="var(--muted)">${n}</text>`; }).join("");
    return `<svg class="gauge" viewBox="0 0 320 178" role="img" aria-label="Expected loss ${(q * 100).toFixed(1)} percent, band ${gradeOf(q)}">${s}${tick}<line x1="${cx}" y1="${cy}" x2="${nx.toFixed(1)}" y2="${ny.toFixed(1)}" stroke="var(--text)" stroke-width="2.4" stroke-linecap="round"/><circle cx="${cx}" cy="${cy}" r="6" fill="var(--text)"/><circle cx="${bx.toFixed(1)}" cy="${by.toFixed(1)}" r="3.5" fill="var(--accent)"/></svg>`;
  };

  // Aggregates over live values
  const assets = () => Q.entities.filter((e) => e.rated && (e.market?.kind === "cap" || e.market?.kind === "supply"));
  const weighted = (k) => {
    let w = 0, s = 0, n = 0;
    assets().forEach((e) => { const v = val(e); if (v > 0) { w += v; s += v * e.qel[k]; n++; } });
    return { q: w ? s / w : 0, value: w, exposed: s, n };
  };
  const seg = (name, cur, attr) => `<div class="seg" role="group" aria-label="${name}">${SCN.map((k) => `<button type="button" ${attr}="${k}" aria-pressed="${k === cur}">${scnName(k)}</button>`).join("")}</div>`;
  const donut = (parts, centre, sub) => {
    const r = 46, C = 2 * Math.PI * r, tot = parts.reduce((a, p) => a + p.n, 0) || 1; let off = 0;
    const segs = parts.filter((p) => p.n > 0).map((p) => { const len = (p.n / tot) * C, d = `<circle cx="60" cy="60" r="${r}" fill="none" stroke="${p.color}" stroke-width="12" stroke-dasharray="${Math.max(0, len - 2).toFixed(2)} ${(C - Math.max(0, len - 2)).toFixed(2)}" stroke-dashoffset="${(-off).toFixed(2)}" transform="rotate(-90 60 60)"/>`; off += len; return d; }).join("");
    return `<svg class="donut" viewBox="0 0 120 120" role="img" aria-label="${esc(centre)} ${esc(sub)}"><circle cx="60" cy="60" r="${r}" fill="none" stroke="var(--fill-2)" stroke-width="12"/>${segs}<text x="60" y="60" text-anchor="middle" font-family="var(--font-mono)" font-size="19" font-weight="500" fill="var(--text)">${esc(centre)}</text><text x="60" y="76" text-anchor="middle" font-size="9.5" fill="var(--muted)">${esc(sub)}</text></svg>`;
  };
  const arrowBtn = (href, label, scroll) => `<a class="go" href="${href}" ${scroll ? `data-scroll="${scroll}"` : ""} aria-label="${esc(label)}"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 17L17 7M8 7h9v9"/></svg></a>`;
  const tag = (t, cls) => `<span class="tag ${cls ?? ""}">${esc(t)}</span>`;

  // Answer first: one plain paragraph a reader or a model can quote without the rest of the page.
  const EVID = { primary: "the entity's own published documents", inherited: "its parent stack's published plan", secondary: "secondary reporting, with a primary link pending", default: "no evidence found, so stage 0 is assumed" };
  const worstChain = (e) => (e.chains ?? []).map((c) => Q.byId.get(c.id)).filter(Boolean).sort((a, b) => b.qel.baseline - a.qel.baseline)[0];
  const answer = (e) => {
    if (e.stageStatus === "default" && e.stageScale === "institution") return `${e.name} is graded ${e.gradeFine ?? e.grade} by default. ${e.review ? `A review on ${dateLabel(e.review.checked)} found no public document on its own post-quantum migration` : "No public document on its post-quantum migration has been reviewed yet"}, so it takes stage 0 under the model rules. That is a default, not a finding that no programme exists.`;
    if (!e.rated) return `${e.name} has no PQAI grade.`;
    const sc = Q.scenarios.baseline, scale = scaleOf(e);
    const head = e.stage >= 3 ? `${e.name} has a post-quantum path live and is graded ${e.gradeFine ?? e.grade}.` : `${e.name} is not quantum safe yet and is graded ${e.gradeFine ?? e.grade}.`;
    const loss = `Under the baseline arrival scenario, median ${yr(sc.medianYears)}, its quantum expected loss is ${(e.qel.baseline * 100).toFixed(1)}% of value.`;
    const w = e.sector === "asset" || e.sector === "perp_dex" ? worstChain(e) : null;
    const stage = w ? `It takes the grade of its weakest tracked chain, ${w.name}, at stage ${w.stage} of 5.` : `Its migration stage is ${e.stage} of 5, ${String(scale[e.stage] ?? "").toLowerCase()}, based on ${EVID[e.stageStatus] ?? e.stageStatus}.`;
    return `${head} ${loss} ${stage} Early arrival makes it ${fineOf(e, "early")} and late arrival ${fineOf(e, "late")}.`;
  };
  const entityUrl = (e) => `${ctx.site}${U.entity(e.id)}`;
  const cite = (e) => `PQAI, ${e.name} quantum readiness, ${e.rated ? `${e.gradeFine ?? e.grade} at ${(e.qel.baseline * 100).toFixed(1)}% baseline expected loss` : "not rated"}, model ${Q.version}, data of ${dateLabel(Q.referenceDate)}. ${entityUrl(e)}`;

  // Home

  const TIPS = { "Backed by evidence": "Entities whose stage rests on a public document. The rest take the default stage 0.", "Value tracked": "Live market value of the coins and stablecoins PQAI grades, counted once each.", "Value exposed": "Value times quantum expected loss, in the selected arrival scenario." };
  const findingText = () => { const r = Q.entities.filter((e) => e.rated), gs = [...new Set(r.map((e) => e.grade))].sort(), lo = r.filter((e) => e.grade < "C").length; return gs.length === 1 ? `Every graded entity is ${gs[0]} today.` : `Grades span ${gs.join(" to ")} today. ${lo} of ${r.length} sit below C, and most entities rest on the default stage 0 because no public plan was found.`; };
  const tilesHTML = () => {
    const ents = Q.entities, rated = ents.filter((e) => e.rated).length;
        const w1 = weighted(state.scn);
    return [
      ["Value tracked", money(w1.value), "coins and stablecoins, live", "live", U.sector("asset")],
      ["Value exposed", money(w1.exposed), `${scnName(state.scn).toLowerCase()} arrival, rate times value`, "", U.sector("asset")],
    ].map(([t, n, s, cls, h]) => `<div class="tile"><div class="th"><span title="${esc(TIPS[t] ?? "")}">${t}</span>${arrowBtn(h, t)}</div><b>${n}</b><small>${s}</small>${cls ? tag(cls === "live" ? "Live" : "Mostly default", cls === "live" ? "lime" : "orange") : ""}</div>`).join("");
  };
  const evmixHTML = () => {
    const base = Q.entities.filter((e) => e.sector !== "asset" && e.sector !== "perp_dex"), n = (k) => base.filter((e) => e.stageStatus === k).length;
    const parts = [["primary", "var(--verdigris)"], ["inherited", "var(--amber)"], ["secondary", "var(--accent)"], ["default", "var(--ember)"], ["unrated", "var(--muted-2)"]].map(([k, color]) => ({ k, color, n: n(k) }));
    const srcd = n("primary") + n("inherited");
    return `<div class="donutbox">${donut(parts, `${Math.round((srcd / base.length) * 100)}%`, "sourced")}<ul class="leg">${parts.map((p) => `<li><i style="background:${p.color}"></i>${p.k}<b>${p.n}</b></li>`).join("")}</ul></div>`;
  };
  const bystageHTML = () => {
    const byStage = {}; assets().forEach((e) => { const v = val(e); if (v > 0) byStage[e.stage] = (byStage[e.stage] || 0) + v; });
    const tv = Object.values(byStage).reduce((a, b) => a + b, 0) || 1;
    return Object.keys(byStage).sort().map((s) => `<div class="prow"><div><span>Stage ${s}, ${esc((Q.stageScale[s] || "").toLowerCase())}</span><b>${((byStage[s] / tv) * 100).toFixed(1)}%</b></div><div class="prog"><i style="width:${((byStage[s] / tv) * 100).toFixed(1)}%"></i></div><small>${money(byStage[s])}</small></div>`).join("");
  };
  const topHTML = () => {
    const by = {};
    Q.entities.forEach((e) => { const v = e.rated && e.qel ? val(e) : null; if (!v) return; const r = (by[e.sector] ||= { n: 0, value: 0, x: 0 }); r.n++; r.value += v; r.x += v * e.qel[state.scn]; });
    const ranked = Q.sectors.filter((s) => by[s.id]).map((s) => ({ s, ...by[s.id] })).sort((a, b) => b.x - a.x).slice(0, 4);
    const bare = Q.sectors.filter((s) => !by[s.id]).sort((a, b) => b.count - a.count).slice(0, 4 - ranked.length)
      .map((s) => `<a class="lrow" href="${U.sector(s.id)}"><span class="mark">${esc(s.label.slice(0, 3))}</span><span class="lname"><b>${esc(s.label)}</b><small>${s.rated} of ${s.count} graded</small></span></a>`).join("");
    return ranked
      .map(({ s, n, value, x }) => `<a class="lrow" href="${U.sector(s.id)}"><span class="mark">${esc(s.label.slice(0, 3))}</span><span class="lname"><b>${esc(s.label)}</b><small>${n} graded with live value, ${(x / value * 100).toFixed(1)}% loss</small></span><span class="lval"><b>${money(x)}</b></span></a>`).join("") + bare;
  };
  const KEYS = { name: (e) => e.name.toLowerCase(), grade: (e) => e.gradeFine ?? e.grade ?? "~", qel: (e) => e.qel?.[state.scn] ?? 9, value: (e) => val(e) ?? -1, exposed: (e) => (e.qel && val(e) ? val(e) * e.qel[state.scn] : -1), stage: (e) => e.stage ?? -1, stageStatus: (e) => e.stageStatus };
  const filtered = () => {
    const needle = state.q.trim().toLowerCase();
    return Q.entities.filter((e) => (!state.sector || e.sector === state.sector) && (!state.ratedOnly || e.stageStatus !== "default")
      && (!state.grade || (state.grade === "none" ? !e.rated : e.grade === state.grade)) && (!state.evidence || e.stageStatus === state.evidence)
      && (state.stage === "" || String(e.stage) === state.stage) && (!state.country || e.country === state.country) && (!state.kind || e.assetKind === state.kind)
      && (!needle || `${e.name} ${e.symbol ?? ""} ${e.country ?? ""}`.toLowerCase().includes(needle)));
  };
  const shownN = () => (state.full ? Infinity : state.shown);
  const rowsPart = () => {
    const key = KEYS[state.sort];
    const xs = filtered().sort((a, b) => { const x = key(a), y = key(b); if (a.rated !== b.rated) return a.rated ? -1 : 1; return (x < y ? -1 : x > y ? 1 : a.name.localeCompare(b.name)) * (x === y ? 1 : state.dir); });
    const n = shownN();
    const rows = xs.slice(0, n).map((e) => {
      const sub = [sectorName(e), e.assetKind, e.symbol, e.country].filter(Boolean).join(", ");
      const q = e.qel?.[state.scn], g = e.qel ? fineOf(e, state.scn) : null, v = val(e);
      const exp = e.qel ? `<div class="exp"><div class="bar" aria-hidden="true"><b style="width:${(barPos(q) * 100).toFixed(1)}%;background:${GC[g.charAt(0)]}"></b></div><span>${(q * 100).toFixed(1)}%</span></div>` : '<span class="dim">n/a</span>';
      const pips = e.stage == null ? '<span class="dim">n/a</span>' : `<span class="pips" title="Stage ${e.stage} of 5">${[0, 1, 2, 3, 4, 5].map((i) => `<i class="${i <= e.stage ? "f" : ""}"></i>`).join("")}</span>`;
      const vc = v == null ? '<span class="dim">n/a</span>' : `${money(v)}<small class="kind">${MKIND[e.market.kind]}</small>`;
      const ex = v != null && e.qel ? money(v * q) : '<span class="dim">n/a</span>';
      if (!e.rated) return `<tr class="nr-row" data-href="${U.entity(e.id)}"><td class="l who"><div class="wh">${thumb(e)}<span class="wn"><a href="${U.entity(e.id)}">${esc(e.name)}</a><small>${esc(sub)}</small></span></div></td><td class="l">${grade(null)}</td><td class="l dim" colspan="5">No reviewed evidence yet</td></tr>`;
      return `<tr data-href="${U.entity(e.id)}"><td class="l who"><div class="wh">${thumb(e)}<span class="wn"><a href="${U.entity(e.id)}">${esc(e.name)}</a><small>${esc(sub)}</small></span></div></td><td class="l">${grade(g)}</td><td>${exp}</td><td>${vc}</td><td class="hide-s">${ex}</td><td class="l hide-s">${pips}</td><td class="l hide-s"><span class="ev ${KIND[e.stageStatus] ?? ""}"><i></i>${esc(e.stageStatus)}</span></td></tr>`;
    }).join("") || '<tr><td class="l" colspan="7">No entity matches. <button type="button" class="ghost" data-reset>Reset filters</button></td></tr>';
    return { rows, more: xs.length > n, count: `${Math.min(xs.length, n)} of ${xs.length} matching` };
  };
  const sortAttr = (k) => (k === state.sort ? ` aria-sort="${state.dir > 0 ? "ascending" : "descending"}"` : "");
  const homeHTML = () => {
    const ents = Q.entities;
    const sectorCards = Q.sectors.map((s) => `<a class="card ${state.sector === s.id ? "on" : ""}" href="${U.sector(s.id)}">${esc(s.label)} <span>${s.count}</span></a>`).join("");
    const countries = [...new Set(ents.map((e) => e.country).filter(Boolean))].sort();
    const kinds = [...new Set(ents.filter((e) => e.sector === "asset").map((e) => e.assetKind))].sort();
    const stageCount = Math.max(Q.stageScale.length, Q.institutionStageScale.length);
    const sel = (v, cur) => (String(v) === String(cur) ? " selected" : "");
    const r = rowsPart();
    const th = (k, label, cls) => `<th class="${cls}"${sortAttr(k)} data-k="${k}">${label}</th>`;
    return `<section class="hero"><canvas class="hcv" aria-hidden="true"></canvas><div class="hero-grid"><div class="hero-copy">
        <h1>Quantum readiness for <em class="roll">finance</em> and crypto</h1>
        <p class="lede">Grades for banks, payment networks, market infrastructure, central banks, crypto firms, assets and blockchains.</p>
      </div></div></section>
    <div class="tiles" id="tiles">${tilesHTML()}</div>
    <div class="duo">
      <div class="panel"><div class="ph"><h3>Value by migration stage</h3>${arrowBtn(U.method, "How stages are scored")}</div><div id="bystage">${bystageHTML()}</div></div>
      <div class="panel"><div class="ph"><h3>Most value exposed by sector</h3>${arrowBtn(U.home, "Browse every entity", "list")}</div><div id="top">${topHTML()}</div></div>
    </div>
    <h2>When quantum arrives</h2><p class="sec-sub">Grades average over a range of arrival dates. Move the year to read the odds, then pick a migration stage to see the grade it earns.</p><div class="qlab" id="qlab">${qlabHTML()}</div>
    <h2 id="list">Browse and filter</h2>
    <div class="cards"><a class="card ${state.sector === "" ? "on" : ""}" href="${U.home}">All <span>${ents.length}</span></a>${sectorCards}</div>
    <div class="filters">
      <input type="search" id="q" placeholder="Search by name, symbol or country" aria-label="Search entities" value="${esc(state.q)}">
      <select id="fgrade" aria-label="Grade"><option value="">Any grade</option>${Q.gradeBands.map((b) => `<option value="${b.grade}"${sel(b.grade, state.grade)}>${b.grade}</option>`).join("")}</select>
      <select id="fev" aria-label="Evidence"><option value="">Any evidence</option>${Object.keys(Q.statusKey).map((k) => `<option value="${k}"${sel(k, state.evidence)}>${k}</option>`).join("")}</select>
      <select id="fstage" aria-label="Migration stage"><option value="">Any stage</option>${Array.from({ length: stageCount }, (_, i) => `<option value="${i}"${sel(i, state.stage)}>Stage ${i}</option>`).join("")}</select>
      <select id="fkind" aria-label="Asset type"><option value="">Any asset type</option>${kinds.map((k) => `<option value="${esc(k)}"${sel(k, state.kind)}>${esc(k)}</option>`).join("")}</select>
      <select id="fcountry" aria-label="Country or region"><option value="">Any country</option>${countries.map((c) => `<option value="${esc(c)}"${sel(c, state.country)}>${esc(c)}</option>`).join("")}</select>
      <label class="check"><input type="checkbox" id="ro"${state.ratedOnly ? " checked" : ""}> Backed by evidence only</label>
      <button type="button" class="ghost" id="clear">Clear filters</button>
      ${seg("Scenario for the table", state.scn, "data-s")}
    </div>
    <div class="table-wrap"><table id="tbl"><thead><tr>${th("name", "Entity", "l sortable")}${th("grade", "Grade", "l sortable")}${th("qel", "Expected loss", "sortable")}${th("value", "Value, live", "sortable")}${th("exposed", "Value exposed", "sortable hide-s")}${th("stage", "Migration stage", "l hide-s sortable")}${th("stageStatus", "Evidence", "l hide-s sortable")}</tr></thead><tbody id="rows">${r.rows}</tbody></table></div>
    <div class="more"><button type="button" class="pillbtn" id="more"${r.more ? "" : " hidden"}>Show more</button></div>
    <p class="note-s" id="count" hidden>${r.count}</p>`;
  };

  // Entity
  const egaugeHTML = (e, k) => {
    const sc = Q.scenarios, g = fineOf(e, k), band = g.slice(0, 1), q = e.qel[k];
    return `<div class="gh"><h2>Quantum expected loss</h2>${seg("Arrival scenario", k, "data-k")}</div>${gauge(q, false)}
        <div class="gnum"><b>${(q * 100).toFixed(1)}%</b><span>${grade(g)}</span></div>
        <p class="gsub">${esc(sc[k].label.split(",")[0])} arrival, median ${yr(sc[k].medianYears)}. Rated ${esc(g)}: band ${esc(band)} covers ${esc(({ "A": "under 1%", "B": "1 to 5%", "C": "5 to 15%", "D": "15 to 35%", "E": "35% or more" })[band])} expected loss, and the digit places it in the lower, middle or upper third.</p>
        <div class="infobox"><div><small>Evidence</small><b>${esc(e.stageStatus)}</b></div><div><small>Stage</small><b>${e.stage} of 5</b></div><div><small>Path live</small><b>${yr(e.params.availYears)}</b></div></div>
        <a class="textlink" href="${U.method}">What does this grade mean?</a>`;
  };
  const ring = (p) => { const r = 20, C = 2 * Math.PI * r; return `<svg width="52" height="52" viewBox="0 0 52 52" aria-hidden="true"><circle cx="26" cy="26" r="${r}" fill="none" stroke="var(--fill-2)" stroke-width="6"/><circle cx="26" cy="26" r="${r}" fill="none" stroke="var(--text)" stroke-width="6" stroke-linecap="round" stroke-dasharray="${(p * C).toFixed(1)} ${C.toFixed(1)}" transform="rotate(-90 26 26)"/><text x="26" y="30" text-anchor="middle" font-size="11" font-family="var(--font-mono)" fill="var(--text)">${Math.round(p * 100)}%</text></svg>`; };
  const sideHTML = (e) => {
    const scale = scaleOf(e), sc = Q.scenarios;
    const peers = Q.entities.filter((x) => x.sector === e.sector && x.rated), better = peers.filter((x) => x.qel.baseline > e.qel.baseline).length;
    const yps = Q.parameters.yearsPerStage.value, nextStage = e.stage + 1;
    const sf = Q.parameters.defaultStageFactor?.value ?? 1, hlStep = nextStage >= 4 && e.stage >= 3 ? sf : 1;
    const nextQ = nextStage < scale.length ? simP({ ...e.params, availYears: Math.max(0, 3 - nextStage) * yps, halfLifeYears: e.params.halfLifeYears * hlStep }, sc.baseline) : null;
    const v = val(e), q = quote(e), ex = v ? v * e.qel[state.scn] : null;
    const mcard = e.market && v != null ? `<div class="scard"><div class="sh"><span class="mark dark"></span><div><b>${esc(MKIND[e.market.kind])}</b><small>${e.market.kind === "equity" ? `Listed as ${esc(e.market.ticker)}, ${dateLabel(e.market.asOf)}` : q.price != null ? `Price $${q.price >= 1 ? q.price.toLocaleString("en-US", { maximumFractionDigits: 2 }) : q.price.toPrecision(3)}${q.change24h != null ? `, ${q.change24h >= 0 ? "up" : "down"} ${Math.abs(q.change24h).toFixed(1)}% in 24h` : ""}` : "Live market value"}</small></div></div>
        <div class="msum"><b>${money(ex)}</b><span>exposed</span><em>of ${money(v)}</em></div><div class="prog big"><i style="width:${Math.min(100, e.qel[state.scn] * 100).toFixed(1)}%"></i></div>
        <p class="mini">${e.market.kind === "equity" ? `Expected loss rate of ${(e.qel[state.scn] * 100).toFixed(1)}% applied to the stock market value (${esc(e.market.ticker)}, ${dateLabel(e.market.asOf)}), a stand in for what the firm is worth. Client assets it holds are larger. It sizes the exposure and does not forecast a loss.` : `Expected loss rate of ${(e.qel[state.scn] * 100).toFixed(1)}% applied to the ${e.market.kind === "oi" ? "open interest" : "live value"}. It sizes the exposure and does not forecast a loss.`}</p></div>` : "";
    return mcard + `<div class="scard row"><div class="ringbox">${ring(peers.length ? better / peers.length : 0)}</div><div><b>Lower expected loss than ${Math.round((peers.length ? better / peers.length : 0) * 100)}% of graded ${esc(sectorName(e).toLowerCase())}.</b><small>${peers.length} graded in this group, baseline arrival.</small></div></div>
        <div class="scard row"><span class="mark lime">${nextStage < scale.length ? nextStage : "+"}</span><div><small>Next stage</small><b>${nextStage < scale.length ? esc(scale[nextStage]) : "Top of the scale"}</b>${nextQ != null && (nextStage <= 3 || hlStep < 1) ? `<small>Reaches baseline loss of ${(nextQ * 100).toFixed(1)}%, from ${(e.qel.baseline * 100).toFixed(1)}%.</small>` : ""}</div></div>`;
  };
  const hackBox = (e) => {
    const h = Q.hacks, s = h?.byEntity?.[e.id];
    if (!s) return "";
    const named = s.top.filter((x) => x.usd).map((x) => `${esc(x.name)} (${money(x.usd)}, ${dateLabel(x.date)})`);
    const largest = named.length ? ` The largest ${named.length === 1 ? "was" : "were"} ${named.length > 1 ? named.slice(0, -1).join(", ") + " and " + named[named.length - 1] : named[0]}.` : "";
    return `<h2>Hacks database since AI</h2><p class="sub">DefiLlama records ${s.n} ${s.n === 1 ? "hack or exploit" : "hacks and exploits"} involving ${esc(e.name)} since ${dateLabel(h.since)}, with ${money(s.usd)} reported lost.${largest} These are ordinary hacks, not quantum attacks, and they never move this grade. <span class="src"><a href="${U.hacks}?e=${encodeURIComponent(e.id)}">See each incident</a></span></p>`;
  };
  // DefiLlama live data, read in the browser. Server pages render it empty; the browser fills it.
  const CEXMAP = { "upbit-dunamu": "Upbit", hashkey: "HashKey Exchange", osl: "OSL Exchange" };
  const dlPct = (v) => (Number.isFinite(v) ? ` <i class="${v >= 0 ? "up" : "dn"}">${v >= 0 ? "+" : ""}${v.toFixed(1)}%</i>` : "");
  const signed = (v) => `${v >= 0 ? "+" : "-"}${money(Math.abs(v))}`;
  const liveBox = (e) => {
    const c = [], cell = (k, v, x) => c.push(`<div><small>${k}</small><b>${v}${x ?? ""}</b></div>`);
    if (e.sector === "chain" && e.llama) {
      const tvl = live.chains?.[e.llama], sc = live.stableChain?.[e.llama], x = live.chainX?.[e.llama];
      if (tvl > 0) cell("TVL", money(tvl));
      if (sc > 0) cell("Stablecoins on chain", money(sc));
      if (x?.dex?.total24h != null) cell("DEX volume, 24h", money(x.dex.total24h), dlPct(x.dex.change_1d));
      if (x?.fees?.total24h != null) cell("Fees paid, 24h", money(x.fees.total24h), dlPct(x.fees.change_1d));
    } else if (e.feed?.startsWith("stable:")) {
      const s = live.stableFull?.[e.feed.slice(7)];
      if (s?.supply > 0) cell("Circulating supply", money(s.supply), dlPct(s.prevWeek > 0 ? (s.supply / s.prevWeek - 1) * 100 : NaN));
      if (s?.price > 0) cell("Price", `$${s.price.toFixed(4)}`);
    } else if (e.sector === "crypto_firm") {
      const x = live.cex?.[(CEXMAP[e.id] ?? e.name).toLowerCase()];
      if (x?.assets > 0) {
        cell("Assets held, on chain", money(x.assets));
        if (Number.isFinite(x.in24)) cell("Net flow, 24h", signed(x.in24));
        if (Number.isFinite(x.in7)) cell("Net flow, 7d", signed(x.in7));
        if (x.spot > 0) cell("Spot volume, 24h", money(x.spot));
      }
    }
    if (!c.length) return "";
    return `<h2>DefiLlama, live</h2><div class="infobox wide">${c.join("")}</div><p class="sub">Read from DefiLlama in your browser and refreshed while the page is open. These figures give context and never change a grade.</p>`;
  };
  const liveStrip = () => {
    const sum = (o) => Object.values(o ?? {}).reduce((a, v) => a + (Number.isFinite(v) ? v : 0), 0);
    const tvl = sum(live.chains), st = sum(live.stable), cx = Object.values(live.cex ?? {}).reduce((a, x) => a + (x.assets > 0 ? x.assets : 0), 0);
    const cells = [["Chain TVL", tvl], ["Stablecoins", st], ["Exchange reserves", cx]].filter(([, v]) => v > 0);
    return cells.length ? `<span class="dls-t">DefiLlama, live</span>${cells.map(([k, v]) => `<span><small>${k}</small><b>${money(v)}</b></span>`).join("")}` : "";
  };
  // DefiLlama quantum readiness table, transcribed by hand. Signature facts feed the rotation factor; the status line is context.
  const dlBox = (e) => {
    const d = Q.defillama, r = d?.chains?.find((x) => x.entity === e.id), J = (v) => (Array.isArray(v) ? v.join(", ") : v);
    const tok = "";
    if (!r) return tok;
    const bx = e.id === "bitcoin" && d.bitcoinExposed ? `<p class="sub">Bitcoin supply with a public key already on chain: ${pct(d.bitcoinExposed.share)}${d.bitcoinExposed.usd ? `, ${money(d.bitcoinExposed.usd)}` : ""}. By type: ${Object.entries(d.bitcoinExposed.byType ?? {}).map(([k, v]) => `${esc({ reused: "reused addresses", p2pk: "P2PK", taproot: "Taproot" }[k] ?? k)} ${v <= 0.001 ? "under 0.1%" : pct(v)}`).join(", ")}. This share is the exposed share used in the grade.</p>` : "";
    const cell = (k, v) => `<div><small>${k}</small><b>${esc(v ?? "n/a")}</b></div>`;
    return `${tok}<h2>Signature facts</h2><div class="infobox wide">${cell("Signs with", J(r.signsWith))}${cell("Key exposure", r.keyExposure)}${cell("Rotate keys in place", r.rotateInPlace)}${cell("Post-quantum status", r.status)}${cell("Native post-quantum use", r.pqUsable)}${cell("Scheme families", J(r.families))}</div>
      <p class="sub">${esc(r.statusNote)}${r.schemes?.length ? ` Schemes in play: ${esc(J(r.schemes))}.` : ""} ${r.rotateInPlace === "Yes" ? "Keys can rotate without moving funds, so the model lets exposure fall faster once a path is live." : r.rotateInPlace === "Partly" ? "Some accounts can rotate keys without moving funds, so the model lets exposure fall a little faster once a path is live." : ""}</p>${bx}
      ${r.plan ? `<div class="table-wrap"><table class="facts"><tbody>${[["Post-quantum plan", r.plan], ["Usable today", r.usableToday], ["Public keys exposed", r.exposedDetail], ["Transaction signatures", r.txSignatures], ["Validator signatures", r.validatorSignatures], ["Key rotation", r.rotateDetail], ["In short", r.highlight]].filter(([, v]) => v).map(([k, v]) => `<tr><th class="l" scope="row">${k}</th><td class="l wrap-cell">${esc(v)}</td></tr>`).join("")}</tbody></table></div>` : ""}
      <p class="src">Source: <a href="${esc(d.url)}" rel="noopener">DefiLlama quantum readiness</a>, as of ${dateLabel(d.asOf)}. Context and review leads. A stage set from it is marked secondary.</p>`;
  };
  // Alchemy post-quantum tracker panel: its stage, next milestone and target, and signature facts. Context and review leads only.
  const alBox = (e) => {
    const A = Q.alchemy, r = A?.chains?.find((x) => x.entity === e.id);
    if (!r) return "";
    const J = (v) => (Array.isArray(v) ? v.join(", ") : v);
    const cell = (k, v) => `<div><small>${k}</small><b>${esc(v || "n/a")}</b></div>`;
    const ours = scaleOf(e)[e.stage];
    const gap = e.stageStatus !== "default" ? "" : ` We hold this chain at stage 0 with no document read, so this is a lead.`;
    const rows = [["Where it stands", r.progress], ["What changed", r.changed], ["Next milestone", r.nextMilestone ? `${r.nextMilestone.name}, ${r.nextMilestone.timing}` : null], ["Migration target", r.target ? `${r.target.timing}${r.target.scope ? `, ${r.target.scope}` : ""}` : null]].filter((x) => x[1]);
    return `<h2>Alchemy tracker</h2><div class="infobox wide">${cell("Their stage", r.stage)}${cell("Signs with today", J(r.signsWith))}${cell("Key exposure", r.keyExposure)}${cell("Rotate keys in place", r.rotation)}${cell("Post-quantum schemes", J(r.schemes?.length ? r.schemes : ["Not chosen yet"]))}${cell("Account signing", r.signing === "native" ? "Native" : r.signing === "smartAccount" ? "Smart account" : null)}</div>
      ${rows.length ? `<div class="table-wrap"><table class="facts"><tbody>${rows.map(([k, v]) => `<tr><th class="l" scope="row">${esc(k)}</th><td class="l wrap-cell">${esc(v)}</td></tr>`).join("")}</tbody></table></div>` : ""}
      <p class="src">Source: <a href="${esc(A.url)}" rel="noopener">Alchemy post-quantum tracker</a>, as of ${dateLabel(A.asOf)}${r.source ? `, citing <a href="${esc(r.source.url)}" rel="noopener">${esc(r.source.title ?? "the team's post")}</a>` : ""}. Our stage is ${e.stage}, ${esc(String(ours ?? "").toLowerCase())}.${gap} Context and review leads. It never sets a grade here.</p>`;
  };
  const crumbFor = (e) => `<div class="crumb"><a href="${U.home}">Grades</a><i>/</i><a href="${U.sector(e.sector)}">${esc(sectorName(e))}</a><i>/</i>${esc(e.name)}</div>`;
  const siteLink = (e) => (e.website ? `, <a class="site" href="${esc(e.website)}" rel="noopener nofollow">${esc(e.website.replace(/^https?:\/\//, ""))}</a>` : "");
  // Unrated institutions: what was checked, what the firm is worth, what each stage would earn, and graded peers.
  const unratedBody = (e) => {
    const r = e.review, scale = scaleOf(e);
    const rev = r ? `<h2>What we checked</h2><p class="sub">${esc(r.note)} Last checked ${dateLabel(r.checked)}.</p>${r.leads?.length ? `<ul class="leads">${r.leads.map((l) => `<li><a href="${esc(l.url)}" rel="noopener">${esc(l.title)}</a></li>`).join("")}</ul>` : ""}`
      : `<h2>What we checked</h2><p class="sub">Nobody has reviewed this entity by hand yet. A grade needs at least one public document on the entity's own migration plan, such as a programme announcement, a pilot or a production rollout.</p>`;
    const v = e.market?.kind === "equity" ? `<div class="infobox vbox"><div><small>Market cap</small><b>${money(e.market.value)}</b></div><div><small>Listed as</small><b>${esc(e.market.ticker)}</b></div><div><small>As of</small><b>${esc(dateLabel(e.market.asOf))}</b></div></div><p class="mini">Stock market value from companiesmarketcap.com. With no grade there is no exposure figure.</p>` : "";
    const lad = Q.institutionLadder ? `<h2>What a grade would look like</h2><p class="sub">Institutions are graded on the same model as chains, from the stage their public documents show. Under baseline arrival:</p><div class="table-wrap"><table class="facts"><thead><tr><th class="l">Stage</th><th>Expected loss</th><th class="l">Grade</th></tr></thead><tbody>${Q.institutionLadder.slice(0, 4).map((x) => `<tr><td class="l">${x.stage}, ${esc(String(scale[x.stage] ?? "").toLowerCase())}</td><td>${pct(x.qel)}</td><td class="l">${grade(x.grade)}</td></tr>`).join("")}</tbody></table></div>` : "";
    const peers = Q.entities.filter((x) => x.sector === e.sector && x.rated).sort((a, b) => a.qel.baseline - b.qel.baseline);
    const all = Q.entities.filter((x) => x.sector === e.sector).length;
    const pe = peers.length ? `<h2>Graded ${esc(sectorName(e).toLowerCase())}</h2><p class="sub">${peers.length} of ${all} have a grade. Each rests on a linked public document.</p><ul class="peers">${peers.slice(0, 12).map((x) => `<li><a href="${U.entity(x.id)}">${esc(x.name)}</a> ${grade(x.gradeFine ?? x.grade)}<small>stage ${x.stage}, ${esc(x.stageStatus)}</small></li>`).join("")}</ul>` : "";
    return v + rev + lad + pe;
  };
  // Institutions at the default stage: the hand review and the stock market value, shown on the graded page.
  const instExtras = (e) => {
    if (e.stageScale !== "institution") return "";
    const r = e.review;
    const rev = r ? `<h2>What we checked</h2><p class="sub">${esc(r.note)} Last checked ${dateLabel(r.checked)}.</p>${r.leads?.length ? `<ul class="leads">${r.leads.map((l) => `<li><a href="${esc(l.url)}" rel="noopener">${esc(l.title)}</a></li>`).join("")}</ul>` : ""}` : "";
    const v = e.market?.kind === "equity" ? `<div class="infobox vbox"><div><small>Market cap</small><b>${money(e.market.value)}</b></div><div><small>Listed as</small><b>${esc(e.market.ticker)}</b></div><div><small>As of</small><b>${esc(dateLabel(e.market.asOf))}</b></div></div><p class="mini">Stock market value from companiesmarketcap.com.</p>` : "";
    return v + rev;
  };
  // Dependency map: one entity in the centre, what its grade depends on (asset) or what depends on it (chain) as branches.
  const xKid = (c, o) => `<li class="xt-kid${o.weak ? " weak" : ""}"><a href="${U.entity(c.id)}">${thumb(c)}<span class="xk-n"><b>${esc(c.name)}</b><small>${o.line}</small></span><span class="xk-g">${o.flag ? `<i>${esc(o.flag)}</i>` : ""}${grade(c.gradeFine ?? c.grade)}</span></a></li>`;
  const treeHTML = (e) => {
    const row = (k, v) => `<div><dt>${k}</dt><dd>${v}</dd></div>`;
    let rootRows = "", kids = "", lead = "", tail = "";
    if (e.sector === "asset") {
      const cs = (e.chains ?? []).map((c) => ({ c: Q.byId.get(c.id), share: c.share })).filter((x) => x.c);
      if (!cs.length) return "";
      const top = Math.max(...cs.map((x) => x.c.qel.baseline)), tied = cs.every((x) => x.c.qel.baseline >= top - 1e-9), usd = e.market?.value;
      cs.sort((a, b) => (b.share ?? 0) - (a.share ?? 0));
      rootRows = row("Asset class", esc(e.assetKind ?? "asset")) + row("Chains tracked", String(cs.length)) + (usd ? row("Supply", money(usd)) : "") + (e.issuer ? row("Issuer", esc(e.issuer.name)) : "");
      kids = cs.map(({ c, share }) => xKid(c, { weak: !tied && c.qel.baseline >= top - 1e-9, flag: !tied && c.qel.baseline >= top - 1e-9 ? "Sets the grade" : "", line: `${share == null ? "" : `${Math.round(share * 100)}% of supply${usd ? `, ${money(usd * share)}` : ""}, `}stage ${c.stage}, ${(c.qel.baseline * 100).toFixed(1)}% expected loss` })).join("");
      if (e.issuer) { const i = Q.byId.get(e.issuer.id); tail = i ? `<li class="xt-kid issuer"><a href="${U.entity(i.id)}">${thumb(i)}<span class="xk-n"><b>${esc(i.name)}</b><small>Issuer, stage ${e.issuer.stage ?? 0}, key surface shown and not scored</small></span><span class="xk-g"><i>Issuer</i>${grade(i.gradeFine ?? i.grade)}</span></a></li>` : ""; }
      lead = `${esc(e.name)} takes the grade of its weakest tracked chain${tied ? ", and every chain below grades the same today" : ""}. The chains below are every chain that holds at least 5% of its supply.`;
    } else if (e.sector === "perp_dex") {
      const cs = (e.chains ?? []).map((c) => Q.byId.get(c.id)).filter(Boolean);
      if (!cs.length) return "";
      const top = Math.max(...cs.map((c) => c.qel.baseline)), tied = cs.every((c) => c.qel.baseline >= top - 1e-9);
      rootRows = row("Venue type", "Perp DEX") + row("Chains tracked", String(cs.length)) + (e.market?.value ? row("Open interest", money(e.market.value)) : "");
      kids = cs.map((c) => xKid(c, { weak: !tied && c.qel.baseline >= top - 1e-9, flag: !tied && c.qel.baseline >= top - 1e-9 ? "Sets the grade" : "", line: `stage ${c.stage}, ${(c.qel.baseline * 100).toFixed(1)}% expected loss` })).join("");
      lead = `${esc(e.name)} takes the grade of its weakest tracked chain${tied && cs.length > 1 ? ", and every chain below grades the same today" : ""}.`;
    } else if (e.sector === "chain") {
      const ps = Q.entities.filter((a) => a.sector === "perp_dex" && (a.chains ?? []).some((c) => c.id === e.id)).sort((a, b) => (b.market?.value ?? 0) - (a.market?.value ?? 0));
      const as = Q.entities.filter((a) => a.sector === "asset" && (a.chains ?? []).some((c) => c.id === e.id));
      if (!as.length && !ps.length) return "";
      const val = (a) => (a.market?.value ?? 0) * ((a.chains.find((c) => c.id === e.id)?.share) ?? 0);
      as.sort((a, b) => val(b) - val(a));
      const shown = as.slice(0, 8), sum = as.reduce((t, a) => t + val(a), 0), follow = (a) => e.qel.baseline >= Math.max(...a.chains.map((c) => Q.byId.get(c.id)?.qel.baseline ?? 0)) - 1e-9;
      const pShown = ps.slice(0, 8), oiSum = ps.reduce((t, a) => t + (a.market?.value ?? 0), 0);
      rootRows = (e.token ? row("Native token", esc(`${e.token.name} (${e.token.symbol})`)) : "") + row("Stage", `${e.stage} of ${Q.stageScale.length - 1}`) + (as.length ? row("Assets tracked here", String(as.length)) : "") + (sum ? row("Stablecoin supply here", money(sum)) : "") + (ps.length ? row("Perp DEXs here", String(ps.length)) : "") + (oiSum ? row("Perp open interest here", money(oiSum)) : "");
      kids = pShown.map((a) => xKid(a, { weak: follow(a), flag: follow(a) ? "Grade follows this chain" : "", line: `perp dex${a.market?.value ? `, ${money(a.market.value)} open interest` : ""}, ${a.chains.length} ${a.chains.length === 1 ? "chain" : "chains"}` })).join("")
        + shown.map((a) => xKid(a, { weak: follow(a), flag: follow(a) ? "Grade follows this chain" : "", line: `${esc(a.assetKind ?? "asset")}${val(a) ? `, ${money(val(a))} on this chain` : ""}, ${(a.chains.length)} ${a.chains.length === 1 ? "chain" : "chains"}` })).join("");
      const moreA = as.length - shown.length, moreP = ps.length - pShown.length;
      if (moreA > 0 || moreP > 0) tail = `<li class="xt-more">and ${[moreP > 0 ? `${moreP} more perp DEXs` : "", moreA > 0 ? `${moreA} more assets` : ""].filter(Boolean).join(" and ")} tracked on ${esc(e.name)}</li>`;
      lead = `${as.length ? `Assets that hold at least 5% of their supply on ${esc(e.name)}. A stablecoin takes the grade of its weakest chain, so a weak chain holds back everything built on it.` : ""}${ps.length ? ` Perp DEXs that run on ${esc(e.name)} take its grade unless another chain they use is weaker.` : ""}`.trim();
    } else return "";
    return `<section class="xtree" aria-label="Dependency map"><h2>Dependency map</h2><p class="sub">${lead}</p>
      <div class="xt"><div class="xt-root">${thumb(e, true)}<div class="xr-h"><b>${esc(e.name)}</b>${e.symbol ? `<small>${esc(e.symbol)}</small>` : ""}</div>${grade(e.gradeFine ?? e.grade)}<dl>${rootRows}</dl></div><ul class="xt-kids">${kids}${tail}</ul></div></section>`;
  };

  const entityHTML = (id) => {
    const e = Q.byId.get(id);
    if (!e) return `<p class="empty">No entity with that id. <a href="${U.home}">Back to the grades</a>.</p>`;
    const scale = scaleOf(e);
    const sub = [sectorName(e), e.assetKind, e.symbol, e.country].filter(Boolean).join(", ");
    if (!e.rated) {
      return `${crumbFor(e)}<div class="ehead"><div class="etitle">${thumb(e, true)}<div><h1>${esc(e.name)}</h1><p>${esc(sub)}${siteLink(e)}</p></div></div><div class="big">${grade(null)}</div></div>
      <p class="lede answer">${esc(answer(e))}</p>
      <div id="dlive">${liveBox(e)}</div>${unratedBody(e)}${ethBox(e)}${roadBox(e)}${pqiBox(e)}${hackBox(e)}`;
    }
    const sc = Q.scenarios;
    const track = `<div class="track">${scale.map((n, i) => `<div class="${i < e.stage ? "f" : i === e.stage ? "now" : ""}"><span class="node">${i < e.stage ? '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>' : i}</span>${esc(n)}</div>`).join("")}</div>`;
    const scen = `<div class="table-wrap"><table><thead><tr><th class="l">Arrival of a capable quantum computer</th><th>Median</th><th>Expected loss</th><th class="l">Grade</th></tr></thead><tbody>
      ${[["early", fineOf(e, "early")], ["baseline", fineOf(e, "baseline")], ["late", fineOf(e, "late")]].map(([k, g]) => `<tr><td class="l">${k === "baseline" ? "<b>" : ""}${esc(sc[k].label)}${k === "baseline" ? "</b>" : ""}</td><td>${yr(sc[k].medianYears)}</td><td>${pct(e.qel[k])}</td><td class="l">${grade(g)}</td></tr>`).join("")}</tbody></table></div>`;
    const brk = `<div class="table-wrap"><table><thead><tr><th class="l">Input</th><th class="l">Kind</th><th>Value</th><th class="l">Basis</th><th class="l">Sources</th></tr></thead><tbody>${e.breakdown.map((b) => `<tr><td class="l">${esc(b.label)}</td><td class="l">${chip(b.kind)}</td><td>${esc(b.value)}</td><td class="l dim wrap-cell">${esc(b.basis)}</td><td class="l">${links(b.sources)}</td></tr>`).join("")}</tbody></table></div>`;
    const s = e.sensitivity, rng = (a) => `${pct(a[0])} to ${pct(a[1])}`;
    const sens = `<p class="sub">Baseline expected loss when one input moves to the end of its published range: years per stage ${rng(s.yearsPerStage)}, half-life ${rng(s.halfLifeYears)}, dormant floor ${rng(s.dormant)}${s.e0 ? `, exposed share ${rng(s.e0)}` : ""}.</p>`;
    let extra = "";
    if (e.sector === "perp_dex") {
      const cs = e.chains.map((c) => Q.byId.get(c.id)).filter(Boolean), pf = e.perp ?? {};
      extra = `<h2>Chains tracked</h2><p class="sub">${esc(e.note)}</p>${cs.length ? `<div class="table-wrap"><table><thead><tr><th class="l">Chain</th><th class="l">Grade</th><th>Expected loss</th><th>Stage</th><th class="l">Evidence</th></tr></thead><tbody>${cs.map((c) => `<tr><td class="l who"><a href="${U.entity(c.id)}">${esc(c.name)}</a></td><td class="l">${grade(c.gradeFine ?? c.grade)}</td><td>${pct(c.qel.baseline)}</td><td>${c.stage}</td><td class="l"><span class="ev ${KIND[c.stageStatus] ?? ""}"><i></i>${esc(c.stageStatus)}</span></td></tr>`).join("")}</tbody></table></div>` : ""}`;
      if (pf.products?.length) extra += `<h2>Markets</h2><p class="sub">${esc(e.name)} reports ${pf.products.length === 1 ? "one product" : `${pf.products.length} products`} to DefiLlama${e.market?.asOf ? `, open interest as of ${dateLabel(e.market.asOf)}` : ""}. <a href="${esc(pf.defillama)}" rel="noopener">DefiLlama page</a>.</p><div class="table-wrap"><table><thead><tr><th class="l">Product</th><th class="l">Chains</th><th>Open interest</th></tr></thead><tbody>${pf.products.map((x) => `<tr><td class="l">${esc(x.name)}</td><td class="l">${esc(x.chains.join(", "))}</td><td>${money(x.openInterestUsd)}</td></tr>`).join("")}</tbody></table></div>`;
      extra += `<h2>Venue keys</h2><p class="sub">A perp venue also holds keys that sit outside its chain, such as API and session keys, withdrawal signers and bridge or custody keys. They are shown here and not scored, because no public document describing them was reviewed.</p>`;
    }
    if (e.sector === "asset") {
      const cs = e.chains.map((c) => ({ ...Q.byId.get(c.id), share: c.share }));
      extra = `<h2>Chains tracked</h2><p class="sub">${esc(e.note)}</p><div class="table-wrap"><table><thead><tr><th class="l">Chain</th><th class="l">Grade</th><th>Expected loss</th><th>Stage</th><th>Share of supply</th><th class="l">Evidence</th></tr></thead><tbody>${cs.map((c) => `<tr><td class="l who"><a href="${U.entity(c.id)}">${esc(c.name)}</a></td><td class="l">${grade(c.gradeFine ?? c.grade)}</td><td>${pct(c.qel.baseline)}</td><td>${c.stage}</td><td>${c.share == null ? '<span class="dim">n/a</span>' : pct(c.share)}</td><td class="l"><span class="ev ${KIND[c.stageStatus] ?? ""}"><i></i>${esc(c.stageStatus)}</span></td></tr>`).join("")}</tbody></table></div>`;
      extra += e.issuer ? `<h2>Issuer</h2><p class="sub"><a href="${U.entity(e.issuer.id)}"><b>${esc(e.issuer.name)}</b></a> issues this asset. ${e.issuer.rated ? `Its own migration stage is ${e.issuer.stage} (${esc(e.issuer.stageStatus)}). The issuer's key surface is shown here and not scored.` : "Its migration plan has not been reviewed yet."}</p>` : `<h2>Issuer</h2><p class="sub">${e.assetKind === "native" ? "This asset has no issuer. Its keys sit with holders." : "No issuer is linked yet, so its key surface is not assessed."}</p>`;
    }
    const note = e.indicative ? `<div class="notice">${e.stageStatus === "default" ? "Default grade. No public document was found, so the model assumes stage 0. It moves up as soon as a public plan, pilot or rollout is linked." : "Indicative grade."} This institution is scored with the same arrival model as chains. The migration stage comes from public statements, and the exposed share is an assumption of 1. It says nothing about internal systems.</div>` : "";
    return `${crumbFor(e)}<div class="ehead"><div class="etitle">${thumb(e, true)}<div><h1>${esc(e.name)}</h1><p>${esc(sub)}${siteLink(e)}</p></div></div></div>
      <p class="lede answer">${esc(answer(e))}</p>
      <div class="egrid"><div class="gauge-card" id="egauge">${egaugeHTML(e, state.scn)}</div><div class="side" id="side">${sideHTML(e)}</div></div>
      <figure class="figure"><div class="legend"><span><i style="background:var(--arrive-a);border:1px solid var(--arrive)"></i>Chance of arrival in each year</span><span><i style="background:var(--expo)"></i>Share still exposed</span><span><i style="background:var(--loss-a)"></i>Expected loss</span></div><div id="chart">${entityChart(e, state.scn)}</div>
      <figcaption>Expected loss is the red area as a share of the blue area. It grows when exposure stays high through the years a quantum computer is likely to arrive, and shrinks when a post-quantum path goes live early. Change the scenario to see how the answer moves.</figcaption></figure>
      <p class="sub">${esc(Q.statusKey[e.stageStatus])}. Evidence share ${Math.round(e.evidenceCoverage * 100)}%. A post-quantum path is assumed live around ${yr(e.params.availYears)}.</p>${note}
      ${treeHTML(e)}
      <h2>Why this stage</h2>${track}<p class="sub">${esc(e.stageBasis)}</p><p class="src">${links(e.sources)}</p>
      <div id="dlive">${liveBox(e)}</div>${instExtras(e)}${dlBox(e)}${alBox(e)}${ethBox(e)}${roadBox(e)}${pqiBox(e)}
      <h2>Expected loss by arrival scenario</h2>${scen}
      <h2>Breakdown and sensitivity</h2>${brk}${sens}${extra}${hackBox(e)}`;
  };

  // Roadmap: third party tracker rows (postAIstatus.com, CC BY 4.0). Context only, never moves a grade.
  const T0 = Date.UTC(2026, 0, 1), T1 = Date.UTC(2030, 0, 1);
  const RST = { live: ["Live", "ok"], in_progress: ["In progress", "warn"], planned: ["Planned", ""], research: ["Research", ""], no_public_plan: ["No public plan", ""], not_established: ["Unconfirmed", ""] };
  const tpos = (ms) => Math.max(0, Math.min(100, ((ms - T0) / (T1 - T0)) * 100));
  const rtrack = (r) => {
    const now = tpos(new Date(Q.referenceDate + "T00:00:00Z").getTime());
    const tgt = r.date ? tpos(new Date(r.date + "T00:00:00Z").getTime()) : null;
    return `<div class="rtrack" aria-hidden="true">${[0, 25, 50, 75].map((x) => `<i style="left:${x}%"></i>`).join("")}<i class="now" style="left:${now}%"></i>${tgt != null && r.status !== "live" ? `<b style="left:${Math.min(now, tgt)}%;width:${Math.abs(tgt - now)}%"></b>` : ""}${tgt != null ? `<em style="left:${tgt}%"></em>` : ""}</div>`;
  };
  const roadRow = (r, open) => {
    const [lab, cls] = RST[r.status] ?? [r.status, ""], e = r.entity && Q.byId.get(r.entity);
    const detail = `<div class="rdet"><p>${esc(r.now)}</p>${r.next ? `<p><b>${r.kind === "chain" ? "Still missing." : "Next."}</b> ${esc(r.next)}</p>` : ""}${r.protects ? `<p><b>Covers.</b> ${esc(r.protects.toLowerCase())}${r.control ? `. <b>Who can stop it.</b> ${esc(r.control.toLowerCase())}` : ""}</p>` : ""}<p class="src">${links(r.links)}</p></div>`;
    return `<details class="rrow"${open ? " open" : ""}><summary><span class="rname"><b>${e ? `<a href="${U.entity(e.id)}">${esc(r.name)}</a>` : esc(r.name)}</b><small>${esc(r.headline)}</small></span>${rtrack(r)}<span class="rdate">${esc(r.dateLabel ?? "No date")}</span>${chip(lab, cls)}</summary>${detail}</details>`;
  };
  const DIM = [["roadmap_governance", "Roadmap and governance"], ["protocol_research", "Protocol research"], ["account_migration", "Account migration"], ["code_velocity", "Code velocity"], ["execution_delivery", "Execution delivery"]];
  const lk = (t, u) => (u ? `<a href="${esc(u)}" rel="noopener">${esc(t)}</a>` : esc(t));
  const pqiMore = (p) => {
    const li = (a) => `<ul class="pqsrc">${a.join("")}</ul>`;
    const d = (title, n, body) => (n ? `<details class="pqd"><summary>${title} <small>${n}</small></summary>${body}</details>` : "");
    return `<p class="pqmeta">${[p.stance && `Stance: ${esc(p.stance.replace(/_/g, " "))}`, p.roadmapStatus && `Roadmap: ${esc(p.roadmapStatus.replace(/_/g, " "))}`, p.shorRisk && `Signature risk: ${esc(p.shorRisk)}`, p.hndlRisk && `Harvest now risk: ${esc(p.hndlRisk)}`].filter(Boolean).join(". ")}.</p>
      ${p.exposedSupply ? `<p class="pqmeta">Exposure. ${esc(p.exposedSupply)}</p>` : ""}
      ${d("Strengths", p.strengths.length, li(p.strengths.map((x) => `<li>${esc(x)}</li>`)))}
      ${d("Critical gaps", p.gaps.length, li(p.gaps.map((x) => `<li>${esc(x)}</li>`)))}
      ${d("Milestones", p.milestones.length, li(p.milestones.map((m) => `<li>${lk(m.title, m.url)}<small>${esc(m.when ?? "")}, ${esc(String(m.status ?? "").replace(/_/g, " "))}</small></li>`)))}
      ${d("Proposals and specs", p.proposals.length, li(p.proposals.map((x) => `<li>${lk(`${x.id}: ${x.title}`, x.url)}<small>${esc(x.status ?? "")}</small></li>`)))}
      ${d("Repositories", p.repos.length, li(p.repos.map((x) => `<li>${lk(x.name, x.url)}<small>${esc(String(x.affiliation ?? "").replace(/_/g, " "))}, ${esc(x.status ?? "")}</small></li>`)))}
      ${d("Initiatives and teams", p.initiatives.length, li(p.initiatives.map((x) => `<li>${lk(x.name, x.url)}<small>${esc(x.org ?? "")}, ${esc(x.status ?? "")}</small></li>`)))}
      ${d("All cited documents", p.sources.length, li(p.sources.map((x) => `<li>${lk(x.title, x.url)}<small>${esc(x.date ?? "")}</small></li>`)))}`;
  };
  const pqiIndustry = () => {
    const P = Q.pqi; if (!P?.timeline?.length) return "";
    const tl = P.timeline.map((x) => `<li><time datetime="${esc(x.date)}">${esc(x.date)}</time><span>${lk(x.title, x.url)}<small>${esc(x.impact ?? "")}</small></span></li>`).join("");
    const tr = P.trackers.map((x) => `<li><time datetime="${esc(x.date)}">${esc(x.date)}</time><span>${lk(x.title, x.url)}<small>${esc(x.org ?? "")}. ${esc(x.findings ?? "")}</small></span></li>`).join("");
    return `<h2>Industry timeline</h2><p class="sub">Standards, research results and announcements that shaped post-quantum plans for chains, from the Post-Quantum Index. Context only.</p><ol class="tline">${tl}</ol>
      <h2>Reports and independent trackers</h2><ol class="tline">${tr}</ol>
      <p class="sub">Data from <span class="src"><a href="${esc(P.url)}" rel="noopener">${esc(P.source)}</a></span>, data of ${esc(P.generatedAt)}. It never sets a grade here.</p>`;
  };
  const ethBox = (e) => {
    const P = Q.ethpq;
    if (!P || e.id !== "ethereum") return "";
    const ms = P.milestones.map((m) => `<li class="${esc(m.state)}"><b>${esc(m.when)}</b><span>${esc(m.text)}</span>${m.state === "today" ? "<em>Today</em>" : ""}</li>`).join("");
    const ly = P.layers.map((l) => `<tr><td class="l"><b>${esc(l.layer)}</b></td><td>${esc(l.today)}</td><td class="l">${esc(l.plan)}</td></tr>`).join("");
    const dv = P.devnets.map((d) => `<li><b>${esc(d.name)}</b><span>${esc(d.text)}</span></li>`).join("");
    const up = P.updates.map((u) => `<li><time datetime="${esc(u.date)}">${esc(u.date)}</time><span>${esc(u.title)}<small>${esc(u.text)}</small></span></li>`).join("");
    const cl = P.calls.map((c) => `<li><time datetime="${esc(c.date)}">${esc(c.date)}</time><span>${esc(c.title)}<small>${esc(c.time)}</small></span></li>`).join("");
    return `<h2>Ethereum Foundation plan</h2><p class="sub">The Foundation targets ${esc(P.target)} for a post-quantum Ethereum. This is its own plan, so it supports the stage shown above and does not raise it until a path is live on mainnet.</p>
      <ol class="mtl">${ms}</ol>
      <div class="table-wrap"><table class="facts lay"><thead><tr><th class="l">Layer</th><th>Today</th><th class="l">Plan</th></tr></thead><tbody>${ly}</tbody></table></div>
      <h3>Devnets</h3><ul class="pqsrc">${dv}</ul>
      <div class="duo"><div><h3>Latest decisions</h3><ol class="tline">${up}</ol></div><div><h3>Upcoming public calls</h3><ol class="tline">${cl}</ol></div></div>
      <p class="sub">${esc(P.users)} Source: <span class="src"><a href="${esc(P.url)}" rel="noopener">${esc(P.source)}</a></span>, checked ${esc(P.checked)}.</p>`;
  };
  const pqiBox = (e) => {
    const P = Q.pqi, p = P?.protocols.find((x) => x.entities.includes(e.id));
    if (!p) return "";
    const bars = DIM.map(([k, l]) => `<div class="pqrow"><span>${l}</span><div class="prog"><i style="width:${p.scores[k]}%"></i></div><b>${p.scores[k]}</b></div>`).join("");
    const srcs = p.sources.slice(0, 6).map((x) => `<li><a href="${esc(x.url)}" rel="noopener">${esc(x.title)}</a><small>${esc(x.date ?? "")}</small></li>`).join("");
    return `<h2>Post-Quantum Index view</h2><div class="pqbox"><div class="pqhead"><div><b>${p.composite}</b><span>of 100 composite</span></div><div><b>${p.stage}</b><span>of 5, ${esc(p.stageLabel)}</span></div><div><b>${p.mainnetLive ? "Yes" : "No"}</b><span>post-quantum live on mainnet</span></div></div>
      <p>${esc(p.badge)}</p><div class="pqbars">${bars}</div><h3>Documents it cites</h3><ul class="pqsrc">${srcs}</ul>${pqiMore(p)}</div>
      <p class="sub">From ${esc(P.source)}, data of ${esc(P.generatedAt)}, checked ${esc(P.checked)}. Its scale differs from PQAI stages. Shown for context and as review leads. It does not set this grade. <span class="src"><a href="${esc(p.url)}" rel="noopener">Full dossier</a></span></p>`;
  };
  const roadBox = (e) => {
    const r = Q.tracker?.rows.find((x) => x.entity === e.id);
    return r ? `<h2>Public roadmap</h2><div class="rbox">${roadRow(r, true)}</div><p class="sub">From ${esc(Q.tracker.source)} (${esc(Q.tracker.license)}), checked ${esc(Q.tracker.checked)}. Shown for context. It does not set this grade. <span class="src"><a href="${U.roadmap}">All roadmaps</a></span></p>` : "";
  };
  const rmbodyHTML = (tab) => {
    const T = Q.tracker, rows = T.rows.filter((r) => r.kind === tab);
    const rank = (r) => (r.status === "live" ? 0 : r.date ? 1 : 2);
    rows.sort((a, b) => rank(a) - rank(b) || (a.date ?? "9").localeCompare(b.date ?? "9") || a.name.localeCompare(b.name));
    const nlive = rows.filter((r) => r.status === "live").length;
    return `<p class="sub">${rows.length} ${tab === "chain" ? "chains" : "companies and protocols"}, ${nlive} with post-quantum live in some form. The bar runs from the build date to the date each team has published. A name links to our entity page when we track it.</p>
        <div class="rbox"><div class="rhead"><span>${tab === "chain" ? "Chain" : "Company"}</span><span class="ryears"><b>2026</b><b>2027</b><b>2028</b><b>2029</b></span><span>Date</span><span>Status</span></div>${rows.map((r) => roadRow(r)).join("")}</div>`;
  };
  // Roadmap summary counts, each with its definition one click away (after the Alchemy tracker).
  const readyStats = () => {
    const ch = Q.entities.filter((e) => e.sector === "chain"), n = ch.length;
    const documented = ch.filter((e) => e.stageStatus !== "default" && e.stage >= 1), live = ch.filter((e) => e.stage >= 3 && e.stageStatus !== "default");
    const capOf = (e) => (e.market?.kind === "cap" ? e.market.value : e.token && e.market?.value ? e.market.value : 0);
    const withCap = ch.filter((e) => capOf(e) > 0), totalCap = withCap.reduce((t, e) => t + capOf(e), 0), liveCap = live.reduce((t, e) => t + capOf(e), 0);
    const share = totalCap ? liveCap / totalCap : 0;
    const card = (t, big, small) => `<div class="tile"><div class="th"><span>${t}</span></div><b>${big}</b><small>${small}</small></div>`;
    return `<div class="tiles rstats">${card("Chains with a documented plan", `${Math.round(documented.length / n * 100)}%`, `${documented.length} of ${n} chains, backed by a public document`)}${card("Post-quantum path live on mainnet", `${live.length}`, esc(live.map((e) => e.name).join(", ")))}${card("Share of chain market value", `${(share * 100).toFixed(1)}%`, `${money(liveCap)} of ${money(totalCap)} across chains with a token market cap`)}</div>
    <details class="how"><summary>How these counts are calculated</summary><p class="sub">A documented plan is any chain at stage 1 or later on a primary, secondary or inherited source. A chain held at the default stage 0 with nothing public found does not count. A path live on mainnet means stage 3 or later, where users can authorize real transactions with a post-quantum signature as an opt-in or by default. A testnet or a signature check inside a contract does not count. The market value share adds the market cap of those chains over the market cap of every chain we track with one. Every count measures availability, not the share of users or assets protected.</p></details>`;
  };
  const roadmapHTML = () => {
    const T = Q.tracker;
    if (!T) return '<p class="empty">The roadmap is not available in this build.</p>';
    return `<h1>Roadmap</h1>
      <p class="lede">What each chain and infrastructure provider says is live and when the rest is planned. This is a third party tracker shown for context. It never changes a grade here, which moves only on a document we have reviewed.</p>
      ${readyStats()}
      <div class="seg" role="group" aria-label="Roadmap group" id="rmtabs"><button type="button" data-t="chain" aria-pressed="true">Chains</button><button type="button" data-t="infra" aria-pressed="false">Infrastructure</button></div><div id="rmbody">${rmbodyHTML("chain")}</div>
      <p class="sub">Data from <span class="src"><a href="${esc(T.url)}" rel="noopener">${esc(T.source)}</a></span> under ${esc(T.license)}.</p>${pqiIndustry()}`;
  };

  // Changes: every build compares itself with the last one
  const chgRow = (c) => `<li><span class="k">${esc(c.kind)}</span><span>${c.id && Q.byId.get(c.id) ? `<a href="${U.entity(c.id)}">${esc(c.name)}</a>${esc(c.text.slice(c.name.length))}` : esc(c.text)}</span></li>`;
  const changesHTML = () => {
    const by = {}; (Q.changes ?? []).forEach((c) => (by[c.date] = by[c.date] || []).push(c));
    return `<h1>Changes</h1>
      <p class="lede">Every build compares itself with the last one and logs the date. Stage, evidence and grade changes and new entities appear here. Market values move all day and are not logged.</p>
      ${Object.keys(by).sort().reverse().map((d) => `<div class="panel chgbox"><div class="ph"><h3><time datetime="${esc(d)}">${dateLabel(d)}</time></h3><span class="dim">${by[d].length} ${by[d].length === 1 ? "change" : "changes"}</span></div><ul class="chg">${by[d].map(chgRow).join("")}</ul></div>`).join("") || '<p class="empty">No changes logged yet.</p>'}`;
  };

  // Questions people and assistants ask about PQAI. One source for the Method page, its FAQPage data, llms.txt and the markdown pages.
  const faq = () => {
    const n = Q.entities.length, live = Q.entities.filter((e) => e.sector === "chain" && e.stage >= 3 && e.stageStatus !== "default").map((e) => e.name);
    const joinList = (xs) => xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`;
    return [
      ["What is PQAI?", `PQAI grades quantum readiness for finance and crypto. It covers ${n.toLocaleString("en-US")} banks, payment networks, market infrastructure, central banks, crypto firms, assets and blockchains, and links every grade to the public evidence behind it. It is made by uddalak.xyz.`],
      ["How is a quantum readiness grade calculated?", `A grade bands quantum expected loss, the share of an entity's value still exposed when a quantum computer can break its signatures. The loss is averaged over arrival dates drawn from a lognormal curve fitted to the Global Risk Institute 2025 expert survey, with a median of 12.4 years. Exposure stays at its starting level until a post-quantum path is live, then decays. Bands run A under 1%, B 1 to 5%, C 5 to 15%, D 15 to 35% and E 35% or more.`],
      ["What does a C grade mean?", "A C means 5 to 15% of value is expected to be lost to a future quantum attack. Most graded entities are C because few have a post-quantum path live. Each band splits in thirds, so C1 has the lowest loss in C and C3 the highest."],
      ["What does a default grade mean?", "Where no public document on an entity's post-quantum migration was found, PQAI holds it at stage 0 and marks it default, which grades C3. A default is not a finding that no programme exists. It means nothing public was found."],
      ["Which blockchains have a post-quantum path live today?", live.length ? `${joinList(live)} offer a post-quantum path on mainnet as of ${dateLabel(Q.referenceDate)}. Most other chains are at stage 0 or 1, with drafts, testnets or roadmaps.` : "No chain has a reviewed post-quantum path on mainnet yet."],
      ["Can a quantum computer break bitcoin today?", "No. A practical attack on bitcoin signatures needs on the order of 1,200 error-corrected logical qubits, and the largest machine reported has 96. The risk is real for the coming decade, and the sound response is to migrate on a schedule. PQAI research note 1 sets the December 2026 warnings against the public record."],
      ["How often is PQAI updated?", "Market values and chain data refresh from public feeds, and the grades rebuild every six hours. A stage changes only when a person reviews a public document and links it. The Changes page logs every change."],
      ["How do I get the data or cite it?", `Read the free JSON API under /api/v1 or connect an MCP client to /api/mcp. No key is needed. Cite the entity page URL with the grade, the model version and the data date, for example ${cite(Q.byId.get("ethereum") ?? Q.entities[0])}`],
    ];
  };

  // Method
  const methodHTML = () => {
    const P = Q.parameters, sc = Q.scenarios;
    const prow = Object.keys(P).map((k) => `<tr><td class="l">${esc(P[k].label)}</td><td class="l">${chip(P[k].kind)}</td><td class="num">${P[k].value}</td><td class="num">${P[k].range ? `${P[k].range[0]} to ${P[k].range[1]}` : '<span class="dim">n/a</span>'}</td><td class="l dim wrap-cell">${esc(P[k].basis)}<br><span class="dim">Limits: ${esc(P[k].limits)}</span></td><td class="l">${links(P[k].sources)}</td></tr>`).join("");
    const ds = P.yearsPerStage.dataset.map((d) => `<tr><td class="l">${esc(d.item)}</td><td class="num">${esc(d.created)}</td><td class="num">${esc(d.activated)}</td><td class="num">${d.years.toFixed(2)}</td></tr>`).join("");
    const bands = Q.gradeBands.map((b) => `${b.grade} ${b.below == null ? "35% or more" : "under " + b.below * 100 + "%"}`).join(", ");
    const list = (a) => a.map((s, i) => `${i} ${esc(s.toLowerCase())}`).join(", ");
    const n = (id) => Q.sectors.find((s) => s.id === id)?.count ?? 0;
    return `<h1>Method and sources</h1>
    <p class="lede">Quantum expected loss, QEL, is the share of an entity's value still exposed when a quantum computer can break its signatures. It is averaged over a published range of arrival dates.</p>
    <h2>Model</h2>
    <p class="sub">QEL integrates the exposed share E(t) against the arrival density f(t). Exposure stays at E0 until a post-quantum path is live, then halves every h years toward a dormant floor. Bands: ${esc(bands)}.</p>
    <p class="sub">Arrival is lognormal. The baseline median is ${sc.baseline.medianYears.toFixed(1)} years, fitted to the Global Risk Institute 2025 expert survey. Early uses a 2030 median and late a 2042 median, both with the baseline spread.</p>
    <p class="sub">Chain stage scale: ${list(Q.stageScale)}. Institution stage scale: ${list(Q.institutionStageScale)}. The stage sets how soon a post-quantum path is live.</p>
    <p class="sub">Each band is split in thirds, so B1 is the lowest loss in B and C3 the highest in C. Two signature facts now move the half-life. A chain whose keys can rotate without moving funds multiplies it by the rotation factor, and a chain where post-quantum signing is the default, stage 4, multiplies it by the default stage factor, applied twice at stage 5. Where a dated measurement of the exposed share exists, as for Bitcoin from DefiLlama, it replaces the structural value of 1.</p>
    <p class="sub">That is why Near, with ML-DSA live on mainnet and keys that rotate in place, sits in B while BNB Chain, with no post-quantum path yet, sits in C. Most chains still have no reviewed plan and stay at stage 0 in C3.</p>
    <h2>Evidence</h2>
    <div class="table-wrap"><table><tbody>${Object.entries(Q.statusKey).map(([k, v]) => `<tr><td class="l">${chip(k)}</td><td class="l">${esc(v)}</td></tr>`).join("")}</tbody></table></div>
    <h2>Live feeds and coverage</h2>
    <p class="sub">The page reads three public feeds in your browser: DefiLlama chains for TVL, CoinGecko for token market caps and DefiLlama stablecoins for supply. Chains and tokens refresh every 90 seconds and stablecoins every 10 minutes. A feed that fails keeps the last good value and the header shows Snapshot.</p>
    <p class="sub">The grades rebuild every six hours from the same feeds. They also age with the clock, because arrival years are counted from the build date. A stage changes only when a person reviews a new public document, so feeds move values and never move a stage.</p>
    <p class="sub">The chain list is every chain DefiLlama tracks, ${n("chain")} today. A chain with no reviewed evidence is held at stage 0. Assets are each chain's own token plus the largest USD stablecoins. A stablecoin is tracked on every chain holding 5% or more of its supply and skipped when graded chains hold under half. Tokens with no published supply per chain are not tracked yet.</p>
    <p class="sub">Institutions are listed by name from public registers of large banks, payment networks, exchanges, central banks and crypto firms, ${n("bank") + n("payments") + n("market_infra") + n("central_bank") + n("crypto_firm")} in all. A listing is not a finding. An institution with no public document on its migration plan takes the default stage 0, marked default, and moves up when a plan, pilot or rollout is linked.</p>
    <h2>Roadmap data, hacks and the change log</h2>
    <p class="sub">Thirty chains show signature facts from the DefiLlama quantum readiness table. Where a chain had no primary document, its DefiLlama status sets the stage with the secondary label until a primary link is found. Thumbnails come from DefiLlama and CoinGecko. A coin that lives on one chain is merged into that chain, so each appears once.</p>
    <p class="sub">Ten major chains also show a Post-Quantum Index panel from pqi.fyi, with its scores and cited documents. It is context and a source of review leads, and it never sets a stage here. The Roadmap page and the roadmap panel on an entity page use the postAIstatus.com tracker, licensed CC BY 4.0, which we copy every six hours. Its rows give context and review leads and never set a stage or a grade here.</p>
    <p class="sub">The <span class="src"><a href="${U.hacks}">hacks page</a></span> lists every hack and exploit DefiLlama records since the public release of ChatGPT, with each mention of AI read by hand. It gives context on how keys and code fail today and is never a grade input.</p>
    <p class="sub">The <span class="src"><a href="${U.changes}">Changes page</a></span> logs every stage, evidence and grade change and every new entity, computed by each build against the last one.</p>
    <h2>Parameters and sources</h2>
    <p class="sub">Kind says how solid each input is. Structural follows from how the system works, measured comes from dated data, proxy is measured on an analog, assumption is stated and not measured.</p>
    <div class="table-wrap"><table><thead><tr><th class="l">Input</th><th class="l">Kind</th><th>Value</th><th>Range</th><th class="l">Basis</th><th class="l">Sources</th></tr></thead><tbody>${prow}</tbody></table></div>
    <p class="sub">Latency data behind years per stage, from each change's draft date to its mainnet fork.</p>
    <div class="table-wrap"><table><thead><tr><th class="l">Change</th><th>Drafted</th><th>Live</th><th>Years</th></tr></thead><tbody>${ds}</tbody></table></div>
    <h2>Limits</h2>
    <p class="sub">Latency rests on three Ethereum upgrades and is applied to every entity as a proxy. Half-life is a Bitcoin analog. The dormant floor and the institutional exposed share are assumptions. Oracle signers, asset issuer keys and administrator keys are not scored.</p><p class="sub">A chain with no evidence found is held at stage 0. An institution with no reviewed evidence gets no grade, because silence from an institution is not a finding. Treat every grade as a provisional estimate and use the ranges.</p>
    <h2>Machine access</h2>
    <p class="sub">Every page here is plain HTML that reads without JavaScript. Assistants and programs can use the <span class="src"><a href="${U.agents}">API and MCP server</a></span>, which serve the same data and say how to cite it.</p>
    <h2>Independence</h2>
    <p class="sub">No entity pays for a grade or a change to one.</p>
    <h2>Questions</h2>
    ${faq().map(([q, an]) => `<h3>${esc(q)}</h3><p class="sub">${esc(an)}</p>`).join("")}`;
  };

  // Hacks database since AI (DefiLlama). Rendered by the build; the browser only filters the rows.
  const groupBy = (xs, key) => {
    const m = new Map();
    for (const x of xs) { const k = key(x); const g = m.get(k) ?? { n: 0, usd: 0, top: null }; g.n++; g.usd += x.amountUsd ?? 0; if (!g.top || (x.amountUsd ?? 0) > (g.top.amountUsd ?? 0)) g.top = x; m.set(k, g); }
    return m;
  };
  const hackEntities = (x) => (Q.hacks?.links?.[x.id] ?? []).map((id) => Q.byId.get(id)).filter(Boolean);
  const hackRow = (x) => {
    const H0 = ctx.H, ents = hackEntities(x);
    const chains = x.chains.length ? x.chains.slice(0, 3).join(", ") + (x.chains.length > 3 ? ` and ${x.chains.length - 3} more` : "") : "Not stated";
    const aiLine = x.ai ? `<p><b>AI.</b> ${esc(H0.aiKinds[x.ai.kind] ?? x.ai.kind)}. ${esc(x.ai.note)}</p>` : "";
    const tracked = ents.length ? `<p><b>Tracked here.</b> ${ents.map((e) => `<a href="${U.entity(e.id)}">${esc(e.name)}</a>`).join(", ")}</p>` : "";
    return `<details class="hrow" data-c="${esc(x.classification ?? "")}"${ents.length ? ` data-e="${esc(ents.map((e) => e.id).join(" "))}"` : ""}${x.ai ? ' data-ai="1"' : ""}><summary><span class="rname"><b>${esc(x.name)}</b><small>${esc(x.technique ?? x.classification ?? "Unclassified")}</small></span><span class="hdate">${x.date}</span><span class="hch">${esc(chains)}</span><span class="hamt">${x.amountUsd == null ? '<span class="dim">n/a</span>' : money(x.amountUsd)}</span></summary><div class="rdet">${x.description ? `<p>${esc(x.description)}</p>` : ""}<p><b>Type.</b> ${esc(x.classification ?? "Unclassified")}${x.target ? `, ${esc(x.target)}` : ""}${x.bridge ? ", bridge" : ""}${x.returnedUsd ? `. <b>Returned.</b> ${money(x.returnedUsd)}` : ""}</p>${aiLine}${tracked}</div></details>`;
  };
  const hacksHTML = () => {
    const H0 = ctx.H;
    if (!H0) return '<h1>Hacks database since AI</h1><p class="empty">The hacks database is not in this build.</p>';
    const xs = H0.incidents, tot = xs.reduce((a, x) => a + (x.amountUsd ?? 0), 0);
    const last = xs.reduce((a, x) => (x.date > a ? x.date : a), H0.since);
    const years = [...groupBy(xs, (x) => x.date.slice(0, 4))].sort((a, b) => b[0].localeCompare(a[0]));
    const classes = [...groupBy(xs, (x) => x.classification ?? "Unclassified")].sort((a, b) => b[1].usd - a[1].usd);
    const kc = classes.find(([k]) => k === "Key Compromise")?.[1];
    const ai = xs.filter((x) => x.ai), kinds = Object.keys(H0.aiKinds);
    const aiCount = kinds.map((k) => [k, ai.filter((x) => x.ai.kind === k).length]).filter(([, n]) => n);
    const aiSentence = aiCount.map(([k, n]) => `${n} ${String(H0.aiKinds[k]).toLowerCase()}`).join(", ");
    const yearRows = years.map(([y, g]) => `<tr><td class="l">${y}</td><td>${g.n}</td><td>${money(g.usd)}</td><td class="l">${esc(g.top.name)}, ${money(g.top.amountUsd)}</td></tr>`).join("");
    const classRows = classes.map(([k, g]) => `<tr><td class="l">${esc(k)}</td><td>${g.n}</td><td>${money(g.usd)}</td><td><div class="exp"><div class="bar" aria-hidden="true"><b style="width:${((g.usd / tot) * 100).toFixed(1)}%;background:var(--accent)"></b></div><span>${((g.usd / tot) * 100).toFixed(1)}%</span></div></td></tr>`).join("");
    const aiRows = ai.map((x) => `<tr><td class="l">${esc(x.name)}</td><td class="l">${x.date}</td><td class="l">${chip(H0.aiKinds[x.ai.kind] ?? x.ai.kind, x.ai.kind === "unreviewed" ? "warn" : "")}</td><td>${money(x.amountUsd)}</td><td class="l dim wrap-cell">${esc(x.ai.note)}</td></tr>`).join("");
    const opts = (vals) => vals.map((v) => `<option value="${esc(v)}">${esc(v)}</option>`).join("");
    return `<h1>Hacks database since AI</h1>
    <p class="lede">Every crypto hack and exploit DefiLlama has recorded since ${dateLabel(H0.since)}, the day ChatGPT was released to the public: ${xs.length} incidents and ${money(tot)} reported lost, through ${dateLabel(last)}. Shown for context. It never changes a grade.</p>
    <h2>By year</h2>
    <div class="table-wrap"><table><thead><tr><th class="l">Year</th><th>Incidents</th><th>Reported lost</th><th class="l">Largest</th></tr></thead><tbody>${yearRows}</tbody></table></div>
    <p class="sub">${H0.since.slice(0, 4)} counts from ${dateLabel(H0.since)} only, and ${last.slice(0, 4)} runs to ${dateLabel(last)}.</p>
    <h2>By type of attack</h2>
    <div class="table-wrap"><table><thead><tr><th class="l">Type, as DefiLlama classifies it</th><th>Incidents</th><th>Reported lost</th><th>Share of losses</th></tr></thead><tbody>${classRows}</tbody></table></div>
    ${kc ? `<h2>Key compromise and the quantum threat</h2><p class="sub">${kc.n} incidents and ${money(kc.usd)} of reported losses came from compromised keys: keys that leaked, were stolen or were taken through hacked infrastructure. A capable quantum computer would add one more way to compromise a key, by deriving it from a public key already visible onchain. That exposure is what the grades on this site measure. None of the incidents here was a quantum attack.</p>` : ""}
    <h2>Where AI shows up</h2>
    <p class="sub">${ai.length} incidents mention AI in DefiLlama's name, technique or description: ${esc(aiSentence)}. ${esc(H0.aiMethod)}</p>
    ${ai.length ? `<div class="table-wrap"><table><thead><tr><th class="l">Incident</th><th class="l">Date</th><th class="l">Kind</th><th>Reported lost</th><th class="l">Note</th></tr></thead><tbody>${aiRows}</tbody></table></div>` : ""}
    <h2 id="every">Every incident</h2>
    <div class="filters">
      <input type="search" id="hq" placeholder="Search by name, chain or attack" aria-label="Search hacks">
      <select id="hclass" aria-label="Type of attack"><option value="">Any type</option>${opts(classes.map(([k]) => k).sort())}</select>
      <select id="hyear" aria-label="Year"><option value="">Any year</option>${opts(years.map(([y]) => y))}</select>
      <label class="check"><input type="checkbox" id="hai"> Mentions AI</label>
      <button type="button" class="ghost" id="hclear">Clear filters</button>
    </div>
    <p class="note-s" id="hcount">${xs.length} of ${xs.length} incidents shown, newest first. Open a row for DefiLlama's account of what happened.</p>
    <div class="rbox hbox" id="hlist"><div class="rhead hhead"><span>Incident</span><span>Date</span><span>Chains</span><span>Reported lost</span></div>${xs.map(hackRow).join("")}</div>
    <p class="sub">Data from <span class="src"><a href="${esc(H0.url)}" rel="noopener">DefiLlama</a></span>, synced ${dateLabel(H0.syncedAt)}. Amounts are DefiLlama's reported losses in US dollars at the time, before any recovery. Descriptions and attack types are DefiLlama's. AI kinds were reviewed here on ${dateLabel(H0.aiReviewedAt)}.</p>`;
  };

  // API and MCP: how assistants and programs read this site
  const MCP_TOOLS = [
    ["search", "Find entities, pages and hacks by name. Returns ids to fetch."],
    ["fetch", "The full text of one result, with its sources and a citation."],
    ["get_grade", "One entity's grade, expected loss by scenario, stage, evidence and sources."],
    ["list_entities", "Entities filtered by sector, country, grade, evidence or stage."],
    ["compare_entities", "Two to ten entities side by side."],
    ["get_method", "The model, its parameters with kinds and sources, and the grade bands."],
    ["get_roadmap", "Published post-quantum roadmaps from postAIstatus.com, CC BY 4.0."],
    ["search_hacks", "Hacks database since AI by name, chain, entity, type, date, size or AI mention."],
    ["hack_stats", "Hack counts and losses grouped by year, month, type, technique or chain."],
    ["recent_changes", "Stage, evidence and grade changes from recent builds."],
  ];
  const API_ROUTES = [
    ["/api/v1/index.json", "What is available, the data date and how to cite it"],
    ["/api/v1/entities.json", "Every entity with its grade, in compact form"],
    ["/api/v1/entities/{id}.json", "One entity in full, with evidence, sources and a citation"],
    ["/api/v1/search?q=ethereum", "Entities that match a name, symbol or country"],
    ["/api/v1/method.json", "Scenarios, parameters, bands and stage scales"],
    ["/api/v1/roadmap.json", "Roadmap rows with their license and credit"],
    ["/api/v1/hacks.json", "The hacks database with its source"],
    ["/api/v1/changes.json", "The change log"],
    ["/api/v1/openapi.json", "An OpenAPI description of all of the above"],
  ];
  const agentsHTML = () => {
    const site = ctx.site, eth = Q.byId.get("ethereum");
    return `<h1>API and MCP</h1>
    <p class="lede">PQAI is built to be read by people and by software. Assistants can connect over MCP and any program can read the JSON API. Both are free, need no key and serve the same data as these pages.</p>
    <h2>Connect an assistant</h2>
    <p class="sub">MCP server: <code>${esc(site)}/api/mcp</code></p>
    <p class="sub">In Claude, open Settings, then Connectors, add a custom connector and paste the address. In ChatGPT, turn on developer mode and add the address as a connector. Any client that speaks MCP over streamable HTTP can use it, and the search and fetch tools follow the shape ChatGPT expects for research.</p>
    <div class="table-wrap"><table><thead><tr><th class="l">Tool</th><th class="l">What it returns</th></tr></thead><tbody>${MCP_TOOLS.map(([t, d]) => `<tr><td class="l"><code>${t}</code></td><td class="l">${esc(d)}</td></tr>`).join("")}</tbody></table></div>
    <h2>Read the JSON API</h2>
    <p class="sub">Plain HTTPS with open CORS. Files rebuild with the grades every six hours.</p>
    <div class="table-wrap"><table><thead><tr><th class="l">Path</th><th class="l">What it returns</th></tr></thead><tbody>${API_ROUTES.map(([p, d]) => `<tr><td class="l"><code>${esc(p)}</code></td><td class="l">${esc(d)}</td></tr>`).join("")}</tbody></table></div>
    <h2>Files for crawlers and models</h2>
    <p class="sub"><span class="src"><a href="/llms.txt">llms.txt</a></span> is a short guide to the site for language models. <span class="src"><a href="/llms-full.txt">llms-full.txt</a></span> holds every grade and its evidence as plain text. <span class="src"><a href="/sitemap.xml">sitemap.xml</a></span> lists every page, and robots.txt welcomes AI crawlers.</p>
    <h2>Cite a grade</h2>
    <p class="sub">Name the entity, the grade, the model version and the data date, and link the entity page. For example: ${eth ? esc(cite(eth)) : "PQAI, entity, grade, model, date, link."}</p>
    <h2>Third party data</h2>
    <p class="sub">Roadmap rows come from postAIstatus.com under CC BY 4.0 and carry that credit in every response. Hacks come from DefiLlama. Market values come from DefiLlama and CoinGecko. Grades rest only on documents reviewed here.</p>`;
  };
  // Research note: long form page drawn at build time from data/research/note-1.json. The browser leaves it as served.
  const setPaper = (p) => { ctx.P = p; return p; };
  const researchHTML = () => {
    const P0 = ctx.P;
    if (!P0) return '<h1>Research</h1><p class="empty">The research note is not in this build.</p>';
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
    const url = (ctx.site ?? "") + U.research;
    const words = JSON.stringify([P0.abstract, P0.sections]).split(/\s+/).length, mins = Math.max(1, Math.round(words / 230));
    // Built in reading order so references number by first use.
    const abs = P0.abstract.map((x) => `<p>${rich(x)}</p>`).join("");
    const finds = `<section class="pfind" id="findings"><h2>Key findings</h2><ol>${P0.findings.map((x) => `<li>${rich(x)}</li>`).join("")}</ol></section>`;
    const nums = table(P0.numbers);
    const secs = P0.sections.map((sec, i) => `<section id="s${i + 1}"><h2>${i + 1}. ${esc(sec.title)}</h2>${sec.blocks.map(block).join("")}</section>`).join("");
    const refs = [...num.keys()].map((k) => { const r = P0.refs[k]; let host = r.url; try { host = new URL(r.url).hostname.replace(/^www\./, ""); } catch { /* keep the address */ } return `<li id="ref-${num.get(k)}">${esc(r.text)}. <a href="${esc(r.url)}" rel="noopener">${esc(host)}</a></li>`; }).join("");
    return `<article class="paper">
    <header class="phead"><h1>${esc(P0.title)}</h1>
    <p class="psub">${esc(P0.subtitle)}</p>
    <p class="pmeta"><span>Research note ${P0.number}</span><span><time datetime="${esc(P0.published)}">${dateLabel(P0.published)}</time></span><span>${mins} minute read</span></p></header>
    ${hero()}
    <section class="pabs" id="abstract"><h2>Abstract</h2>${abs}</section>
    ${finds}
    ${nums}
    ${secs}
    <section id="references"><h2>References</h2><ol class="refs">${refs}</ol></section>
    </article>`;
  };
  const missingHTML = () => `<h1>Page not found</h1><p class="lede">There is no page at this address. <span class="src"><a href="${U.home}">Back to the grades</a></span></p>`;

  // Routes
  const SPA = new Set(["home", "sector", "entity", "roadmap", "changes", "method"]);
  const parse = (p) => {
    const s = String(p || "/").replace(/[?#].*$/, "").replace(/\.html$/, "").replace(/^\/+|\/+$/g, "");
    const [a, b, c] = s.split("/");
    if (!a || (a === "index" && !b)) return { name: "home" };
    if ((a === "s" || a === "e") && b && !c) return { name: a === "s" ? "sector" : "entity", id: decodeURIComponent(b) };
    if (["roadmap", "changes", "method", "hacks", "agents", "research"].includes(a) && !b) return { name: a };
    return { name: "missing" };
  };
  const pathOf = (rt) => ({ home: U.home, sector: U.sector(rt.id), entity: U.entity(rt.id), roadmap: U.roadmap, changes: U.changes, method: U.method, hacks: U.hacks, agents: U.agents, research: U.research }[rt.name] ?? "/404");
  const fromHash = (h) => "/" + String(h).replace(/^#\/?/, "").replace(/\/+$/, "");
  const prepare = (rt) => {
    if (rt.name === "home") Object.assign(state, { sector: "", full: false, shown: PAGE });
    if (rt.name === "sector") Object.assign(state, { sector: rt.id, full: true, shown: PAGE });
  };
  const exists = (rt) => (rt.name === "entity" ? Q.byId.has(rt.id) : rt.name === "sector" ? SECTOR[rt.id] != null : rt.name !== "missing");
  const render = (rt) => {
    switch (rt.name) {
      case "home": case "sector": return SECTOR[rt.id] != null || rt.name === "home" ? homeHTML() : missingHTML();
      case "entity": return entityHTML(rt.id);
      case "roadmap": return roadmapHTML();
      case "changes": return changesHTML();
      case "method": return methodHTML();
      case "hacks": return hacksHTML();
      case "agents": return agentsHTML();
      case "research": return researchHTML();
      default: return missingHTML();
    }
  };
  const navOn = (rt) => (["method", "roadmap", "research"].includes(rt.name) ? rt.name : ["home", "sector", "entity"].includes(rt.name) ? "home" : "");
  const firstSentences = (s, n) => s.split(/(?<=\.)\s+/).slice(0, n).join(" ");
  const meta = (rt) => {
    const n = Q.entities.length, site = "PQAI";
    if (rt.name === "home") return { title: "PQAI: quantum readiness for finance and crypto", description: `Quantum readiness grades for ${n} banks, payment networks, market infrastructure, central banks, crypto firms, assets and blockchains, with every grade linked to its evidence.` };
    if (rt.name === "sector" && SECTOR[rt.id] != null) { const s = Q.sectors.find((x) => x.id === rt.id); return { title: `${s.label}: quantum readiness grades · ${site}`, description: `${s.count} ${s.label.toLowerCase()} tracked for quantum readiness and ${s.rated} graded, each with its expected loss, migration stage and evidence.` }; }
    if (rt.name === "entity" && Q.byId.has(rt.id)) { const e = Q.byId.get(rt.id); return { title: `${e.name} quantum readiness: ${e.rated ? e.gradeFine ?? e.grade : "not rated"} · ${site}`, description: firstSentences(answer(e), 2) }; }
    if (rt.name === "roadmap") return { title: `Post-quantum roadmaps for chains and infrastructure · ${site}`, description: "What each blockchain and infrastructure provider says is live for post-quantum security and when the rest is planned, from the postAIstatus.com tracker." };
    if (rt.name === "changes") return { title: `Changes to quantum readiness grades · ${site}`, description: "Every stage, evidence and grade change and every new entity, logged by each build against the last one." };
    if (rt.name === "method") return { title: `How quantum readiness is graded · ${site}`, description: "The quantum expected loss model, its arrival scenarios, parameters with kinds and sources, grade bands, limits and independence." };
    if (rt.name === "hacks") { const H0 = ctx.H; return { title: `Crypto hacks database since AI · ${site}`, description: H0 ? `${H0.incidents.length} crypto hacks and exploits since the public release of ChatGPT on 30 November 2022, ${money(H0.incidents.reduce((a, x) => a + (x.amountUsd ?? 0), 0))} reported lost, from DefiLlama, with AI mentions reviewed by hand.` : "Crypto hacks since the public release of ChatGPT." }; }
    if (rt.name === "agents") return { title: `API and MCP server for AI assistants · ${site}`, description: "Connect Claude, ChatGPT or any MCP client to quantum readiness grades, or read the JSON API. Free, no key, with citations." };
    if (rt.name === "research") { const P0 = ctx.P; return { title: `${P0 ? P0.title : "Research"} · ${site}`, description: P0 ? P0.description : "Research notes on AI, quantum computers and cryptography." }; }
    return { title: `Page not found · ${site}`, description: "There is no page at this address." };
  };
  const footMeta = () => `Grades are ${Q.status}. ${Q.version}, built ${Q.generatedAt.slice(0, 10)}, ${Q.entities.length} entities.`;

  return {
    ctx, PAGE, U, SECTOR,
    setData, setHacks, setPaper, parse, pathOf, fromHash, prepare, exists, render, navOn, meta, footMeta, isSpa: (rt) => SPA.has(rt.name),
    homeHTML, qTip, hudStats, qClamp, qlabHTML, qCursor, qRead, qYearAt, liveBox, liveStrip, tilesHTML, evmixHTML, bystageHTML, topHTML, rowsPart, entityHTML, egaugeHTML, sideHTML, entityChart, rmbodyHTML,
    answer, cite, faq, entityUrl, dateLabel, money, esc, f, gradeOf, scaleOf, worstChain, MCP_TOOLS, API_ROUTES,
  };
});
