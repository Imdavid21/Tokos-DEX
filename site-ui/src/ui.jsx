import { useEffect, useMemo, useRef, useState } from "react";
import { gc } from "./lib.js";

export function useWidth() {
  const ref = useRef(null);
  const [w, setW] = useState(640);
  useEffect(() => {
    if (!ref.current) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(240, Math.round(e.contentRect.width))));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);
  return [ref, w];
}

export const Grade = ({ g, title }) => <span className={`grade ${gc(g)}`} title={title}>{g || "NR"}</span>;

export function Tabs({ tabs, value, onChange }) {
  return (
    <div className="u-tabs" role="tablist">
      {tabs.map((t) => (
        <button key={t.id} role="tab" aria-selected={value === t.id} className={value === t.id ? "on" : ""} onClick={() => onChange(t.id)}>
          {t.label}{t.count != null && <span className="u-count">{t.count}</span>}
        </button>
      ))}
    </div>
  );
}

export const Stat = ({ label, value, sub, tone, href }) => (
  <div className="u-stat">
    <div className="u-stat-l">{label}</div>
    <div className={`u-stat-v ${tone ?? ""}`}>{href ? <a href={href}>{value}</a> : value}</div>
    {sub && <div className="u-stat-s">{sub}</div>}
  </div>
);
export const Stats = ({ items }) => <div className="u-stats">{items.filter(Boolean).map((s) => <Stat key={s.label} {...s} />)}</div>;

export const Card = ({ title, sub, right, children, wide }) => (
  <section className={`u-card ${wide ? "wide" : ""}`}>
    {(title || right) && <header><div><h3>{title}</h3>{sub && <p>{sub}</p>}</div>{right}</header>}
    {children}
  </section>
);

export const Empty = ({ children }) => <div className="u-empty">{children}</div>;

/* horizontal bars with a label, a share fill and a right hand value */
export function BarList({ rows, max, limit = 8, labelW }) {
  const top = rows.slice(0, limit);
  const m = max ?? Math.max(...top.map((r) => r.value), 1);
  return (
    <div className="u-bars" style={labelW ? { "--lw": labelW } : undefined}>
      {top.map((r) => (
        <div className="u-bar" key={r.key ?? r.label}>
          <span className="u-bar-l">{r.href ? <a href={r.href}>{r.label}</a> : r.label}</span>
          <span className="u-bar-t"><i className={r.tone ?? ""} style={{ width: `${Math.max(1.5, (r.value / m) * 100)}%` }} /></span>
          <span className="u-bar-v">{r.text}</span>
        </div>
      ))}
      {rows.length > limit && <div className="u-more">{rows.length - limit} more</div>}
    </div>
  );
}

/* one stacked bar with a legend */
export function Stack({ parts, fmt }) {
  const total = parts.reduce((a, p) => a + p.value, 0) || 1;
  return (
    <div className="u-stack">
      <div className="u-stack-bar">
        {parts.map((p) => <i key={p.label} className={p.tone} style={{ width: `${(p.value / total) * 100}%` }} title={`${p.label} ${(p.value / total * 100).toFixed(1)}%`} />)}
      </div>
      <div className="u-legend">
        {parts.map((p) => <span key={p.label}><b className={`grade ${p.tone}`}>{p.label}</b>{(p.value / total * 100).toFixed(p.value / total < 0.1 ? 1 : 0)}%{fmt ? ` · ${fmt(p.value)}` : ""}</span>)}
      </div>
    </div>
  );
}

const niceTicks = (min, max, n = 4) => { const out = []; for (let i = 0; i <= n; i++) out.push(min + ((max - min) * i) / n); return out; };

/* bubble scatter, pixel accurate width */
export function Scatter({ points, xFmt, yFmt, xLabel, yLabel, height = 300 }) {
  const [ref, w] = useWidth();
  const [hov, setHov] = useState(null);
  const pad = { l: 52, r: 14, t: 28, b: 36 };
  const pts = points.filter((p) => Number.isFinite(p.x) && Number.isFinite(p.y));
  if (pts.length < 2) return <Empty>Not enough rated markets to plot.</Empty>;
  const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(0, ...ys), y1 = Math.max(...ys);
  const X = (v) => pad.l + ((v - x0) / (x1 - x0 || 1)) * (w - pad.l - pad.r);
  const Y = (v) => height - pad.b - ((v - y0) / (y1 - y0 || 1)) * (height - pad.t - pad.b);
  const rmax = Math.max(...pts.map((p) => p.r ?? 1), 1);
  const R = (v) => 3 + Math.sqrt((v ?? 1) / rmax) * 11;
  return (
    <div className="u-chart" ref={ref}>
      <svg width={w} height={height} role="img">
        {niceTicks(y0, y1).map((t) => (<g key={`y${t}`}><line x1={pad.l} x2={w - pad.r} y1={Y(t)} y2={Y(t)} className="grid" /><text x={pad.l - 8} y={Y(t) + 4} textAnchor="end">{yFmt(t)}</text></g>))}
        {niceTicks(x0, x1).map((t) => (<text key={`x${t}`} x={X(t)} y={height - 14} textAnchor="middle">{xFmt(t)}</text>))}
        <text x={pad.l} y={height - 1} className="ax">{xLabel}</text>
        <text x={10} y={10} className="ax">{yLabel}</text>
        {pts.map((p, i) => (
          <circle key={i} cx={X(p.x)} cy={Y(p.y)} r={R(p.r)} className={`dot ${p.tone ?? ""} ${hov === i ? "hov" : ""}`}
            onMouseEnter={() => setHov(i)} onMouseLeave={() => setHov(null)} onClick={() => p.href && (location.hash = p.href)} style={{ cursor: p.href ? "pointer" : "default" }} />
        ))}
      </svg>
      {hov != null && (
        <div className="u-tip" style={{ left: Math.min(w - 180, Math.max(0, X(pts[hov].x) - 80)), top: Math.max(0, Y(pts[hov].y) - 64) }}>
          <b>{pts[hov].label}</b><span>{pts[hov].detail}</span>
        </div>
      )}
    </div>
  );
}

/* line and area over dates */
export function Area({ data, fmt, height = 190, color = "var(--accent)" }) {
  const [ref, w] = useWidth();
  const [hi, setHi] = useState(null);
  const pad = { l: 56, r: 12, t: 10, b: 26 };
  const pts = data.filter((d) => Number.isFinite(d.v));
  if (pts.length < 2) return null;
  const vs = pts.map((p) => p.v), lo = Math.min(...vs), hiV = Math.max(...vs), span = hiV - lo || Math.abs(hiV) || 1;
  const y0 = lo - span * 0.08, y1 = hiV + span * 0.08;
  const X = (i) => pad.l + (i / (pts.length - 1)) * (w - pad.l - pad.r);
  const Y = (v) => height - pad.b - ((v - y0) / (y1 - y0)) * (height - pad.t - pad.b);
  const line = pts.map((p, i) => `${i ? "L" : "M"}${X(i).toFixed(1)},${Y(p.v).toFixed(1)}`).join("");
  const area = `${line}L${X(pts.length - 1)},${height - pad.b}L${X(0)},${height - pad.b}Z`;
  const onMove = (e) => { const r = e.currentTarget.getBoundingClientRect(); const i = Math.round(((e.clientX - r.left - pad.l) / (w - pad.l - pad.r)) * (pts.length - 1)); setHi(Math.max(0, Math.min(pts.length - 1, i))); };
  return (
    <div className="u-chart" ref={ref}>
      <svg width={w} height={height} onMouseMove={onMove} onMouseLeave={() => setHi(null)}>
        {niceTicks(y0, y1, 3).map((t) => (<g key={t}><line x1={pad.l} x2={w - pad.r} y1={Y(t)} y2={Y(t)} className="grid" /><text x={pad.l - 8} y={Y(t) + 4} textAnchor="end">{fmt(t)}</text></g>))}
        <path d={area} style={{ fill: color, opacity: 0.12 }} />
        <path d={line} style={{ stroke: color }} className="ln" />
        <text x={pad.l} y={height - 6}>{pts[0].t}</text>
        <text x={w - pad.r} y={height - 6} textAnchor="end">{pts[pts.length - 1].t}</text>
        {hi != null && (<g><line x1={X(hi)} x2={X(hi)} y1={pad.t} y2={height - pad.b} className="cur" /><circle cx={X(hi)} cy={Y(pts[hi].v)} r="4" style={{ fill: color }} /></g>)}
      </svg>
      {hi != null && <div className="u-tip" style={{ left: Math.min(w - 150, Math.max(0, X(hi) - 60)), top: 0 }}><b>{fmt(pts[hi].v)}</b><span>{pts[hi].t}</span></div>}
    </div>
  );
}

/* sortable, searchable, paged table */
export function Table({ cols, rows, sort = { key: null, dir: -1 }, search, placeholder = "Filter", pageSize = 25, rowHref }) {
  const [s, setS] = useState(sort);
  const [q, setQ] = useState("");
  const [n, setN] = useState(pageSize);
  const list = useMemo(() => {
    let r = rows;
    if (q && search) { const t = q.toLowerCase(); r = r.filter((x) => search(x).toLowerCase().includes(t)); }
    const c = cols.find((x) => x.key === s.key);
    if (c) { const v = c.sortVal ?? ((x) => x[c.key]); r = [...r].sort((a, b) => { const A = v(a), B = v(b); if (A == null && B == null) return 0; if (A == null) return 1; if (B == null) return -1; return (A < B ? -1 : A > B ? 1 : 0) * s.dir; }); }
    return r;
  }, [rows, q, s, cols, search]);
  const head = (c) => () => c.sortable !== false && setS((p) => ({ key: c.key, dir: p.key === c.key ? -p.dir : c.align === "l" ? 1 : -1 }));
  return (
    <div className="u-table">
      {search && (
        <div className="u-table-bar"><input type="search" value={q} onChange={(e) => { setQ(e.target.value); setN(pageSize); }} placeholder={placeholder} spellCheck="false" /><span>{list.length.toLocaleString()} rows</span></div>
      )}
      <div className="u-scroll">
        <table>
          <thead><tr>{cols.map((c) => (
            <th key={c.key} className={`${c.align === "l" ? "l" : ""} ${s.key === c.key ? (s.dir < 0 ? "desc" : "asc") : ""}`} onClick={head(c)} title={c.tip}>{c.label}</th>
          ))}</tr></thead>
          <tbody>
            {list.slice(0, n).map((r, i) => (
              <tr key={r.id ?? i} className={rowHref ? "click" : ""} onClick={rowHref ? (e) => { if (!e.target.closest("a")) location.hash = rowHref(r); } : undefined}>
                {cols.map((c) => <td key={c.key} className={`${c.align === "l" ? "l" : ""} ${c.mono ? "mono" : ""}`}>{c.render ? c.render(r) : r[c.key]}</td>)}
              </tr>
            ))}
            {!list.length && <tr><td colSpan={cols.length} className="l u-none">Nothing matches.</td></tr>}
          </tbody>
        </table>
      </div>
      {list.length > n && <button className="u-showmore" onClick={() => setN(n + pageSize * 2)}>Show more</button>}
    </div>
  );
}
