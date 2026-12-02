import { useEffect, useMemo, useState } from "react";
import { Area, BarList, Card, Empty, Grade, Scatter, Stack, Stats, Table, Tabs } from "./ui.jsx";
import { EXPLORER, GRADE_ORDER, LLAMA_CHAIN, aggregateHistory, days, enc, gc, gradeMix, groupBy, loadHistory, pct, psl, rollup, short, sum, usd } from "./lib.js";

const marketName = (m) => `${m.loanSymbol} / ${m.collateralSymbol || "pooled"}`;
const mhref = (m) => `#/market/${enc(m.id)}`;
const chainHref = (id) => `#/chain/${id}`;
const protoHref = (id) => `#/protocol/${enc(id)}`;
const assetHref = (s) => `#/asset/${enc(s)}`;

function Head({ crumb, title, sub, chips }) {
  return (
    <>
      <div className="crumb">{crumb.map(([h, l], i) => <span key={l}>{i > 0 && <span> / </span>}{h ? <a href={h}>{l}</a> : <span>{l}</span>}</span>)}</div>
      <h1 className="d-title">{title}{chips}</h1>
      <p className="d-sub">{sub}</p>
    </>
  );
}

function marketCols({ protocol = true, chain = true } = {}) {
  return [
    { key: "grade", label: "Grade", align: "l", render: (m) => <Grade g={m.grade} />, sortVal: (m) => (m.grade ? GRADE_ORDER.indexOf(m.grade) : 99) },
    { key: "marketName", label: "Market", align: "l", render: (m) => <a className="row-link" href={mhref(m)}>{marketName(m)}</a>, sortVal: (m) => marketName(m) },
    protocol && { key: "protocolName", label: "Protocol", align: "l", render: (m) => <a href={protoHref(m.protocol)}>{m.protocolName}</a> },
    chain && { key: "chain", label: "Chain", align: "l", render: (m) => <a href={chainHref(m.chainId)}>{m.chain}</a> },
    { key: "supplyUsd", label: "Supplied", mono: true, render: (m) => usd(m.supplyUsd) },
    { key: "borrowUsd", label: "Borrowed", mono: true, render: (m) => usd(m.borrowUsd) },
    { key: "utilization", label: "Util", mono: true, render: (m) => pct(m.utilization, 0) },
    { key: "supplyApy", label: "Supply APY", mono: true, render: (m) => pct(m.supplyApy) },
    { key: "ra", label: "Risk adj.", mono: true, tip: "Supply APY minus modeled loss", render: (m) => (m.ra == null ? "n/a" : pct(m.ra)) },
    { key: "psl", label: "PSL", mono: true, tip: "Chance of losing more than 1% of principal in a year", render: (m) => psl(m.psl) },
  ].filter(Boolean);
}

const scatterPoints = (rows) => rows.filter((m) => m.psl != null && m.supplyApy != null && m.supplyUsd > 0).map((m) => ({
  x: m.psl, y: m.supplyApy, r: m.supplyUsd, tone: gc(m.grade), href: mhref(m), label: `${marketName(m)} on ${m.chain}`,
  detail: `${m.grade} · ${usd(m.supplyUsd)} supplied · ${pct(m.supplyApy)} APY · PSL ${psl(m.psl)}`,
}));

function RiskYield({ rows }) {
  return (
    <Card title="Risk against yield" sub="Each bubble is a graded market. Size is supply. Up and to the left is more yield for less risk." wide>
      <Scatter points={scatterPoints(rows)} xFmt={(v) => pct(v, 1)} yFmt={(v) => pct(v, 0)} xLabel="PSL, chance of losing more than 1% in a year" yLabel="Supply APY" />
    </Card>
  );
}

function History({ D, rows }) {
  const [hist, setHist] = useState(null);
  useEffect(() => { let on = true; loadHistory(D.meta?.generatedAt).then((h) => on && setHist(h)); return () => { on = false; }; }, []);
  const series = useMemo(() => (hist ? aggregateHistory(hist, new Set(rows.map((r) => r.id))) : null), [hist, rows]);
  if (!series) return <Empty>Loading history.</Empty>;
  if (series.length < 3) return <Empty>History is committed once a day and starts {series[0]?.d ?? "with the next run"}. Charts appear after three days of data. {series.length} so far.</Empty>;
  const t = (d) => d.d.slice(5);
  return (
    <div className="u-grid">
      <Card title="Supplied"><Area data={series.map((d) => ({ t: t(d), v: d.s }))} fmt={usd} /></Card>
      <Card title="Borrowed"><Area data={series.map((d) => ({ t: t(d), v: d.b }))} fmt={usd} /></Card>
      <Card title="Supply APY, supply weighted"><Area data={series.map((d) => ({ t: t(d), v: d.supplyApy }))} fmt={(v) => pct(v)} /></Card>
      <Card title="Utilization"><Area data={series.map((d) => ({ t: t(d), v: d.util }))} fmt={(v) => pct(v, 0)} /></Card>
    </div>
  );
}

const vaultCols = (D) => [
  { key: "grade", label: "Grade", align: "l", render: (v) => <Grade g={v.grade} />, sortVal: (v) => (v.grade ? GRADE_ORDER.indexOf(v.grade) : 99) },
  { key: "name", label: "Vault", align: "l", render: (v) => <a className="row-link" href={`#/vault/${enc(v.id)}`}>{v.name}</a> },
  { key: "asset", label: "Asset", align: "l" },
  { key: "chainId", label: "Chain", align: "l", render: (v) => D.chainName(v.chainId), sortVal: (v) => D.chainName(v.chainId) },
  { key: "totalAssetsUsd", label: "Deposits", mono: true, render: (v) => usd(v.totalAssetsUsd) },
  { key: "netApy", label: "Net APY", mono: true, render: (v) => (v.netApy != null && v.netApy >= 0 && v.netApy < 1 ? pct(v.netApy) : "n/a") },
  { key: "topShare", label: "Top market", mono: true, render: (v) => pct(v.topShare, 0) },
  { key: "timelockSeconds", label: "Timelock", mono: true, render: (v) => days(v.timelockSeconds) },
];

/* ---------------- protocol ---------------- */
const REVIEW = [
  ["age", "Years live", (v) => `${v}`], ["audits", "Audits", (v) => `${v}`], ["formalVerification", "Formal verification", (v) => (v ? "yes" : "no")],
  ["immutable", "Immutable core", (v) => (v ? "yes" : "no")], ["governanceScore", "Governance", (v) => `${Math.round(v * 100)}/100`], ["bounty", "Bug bounty", (v) => (v ? "live" : "none")], ["lossIncidents", "Loss incidents", (v) => `${v}`],
];
export function ProtocolPage({ id, D }) {
  const rows = D.markets.filter((m) => m.protocol === id);
  const [tab, setTab] = useState("overview");
  if (!rows.length) return <NotFound />;
  const r = rollup(rows), name = rows[0].protocolName, rev = D.risk?.protocols?.[id];
  const vaults = D.vaults.filter((v) => v.holdings?.some((h) => h.marketId?.startsWith(`${id}:`)));
  const byChain = groupBy(rows, (m) => m.chainId, (m) => m.chain, chainHref).map((g) => ({ key: g.key, label: g.label, href: g.href, value: g.supply, text: usd(g.supply) }));
  const coll = groupBy(rows.filter((m) => m.collateralSymbol), (m) => m.collateralSymbol).sort((a, b) => b.borrow - a.borrow).map((g) => ({ key: g.key, label: g.label, value: g.borrow, text: `${usd(g.borrow)} · ${g.rows.length}` }));
  const gm = gradeMix(rows);
  return (
    <>
      <Head crumb={[["#/", "Earn"], ["#/protocols", "Protocols"], [null, name]]} title={name} sub={`${r.n} markets on ${new Set(rows.map((m) => m.chainId)).size} chains, read from the contracts.`} />
      <Stats items={[
        { label: "Supplied", value: usd(r.supply) }, { label: "Borrowed", value: usd(r.borrow), sub: `${pct(r.util, 0)} utilization` },
        { label: "Markets", value: r.n, sub: `${r.rated} graded` }, { label: "Graded share", value: pct(r.ratedShare, 0), sub: "of supply" },
        { label: "Supply weighted PSL", value: psl(r.wPsl), sub: "graded markets" }, { label: "Risk adjusted APY", value: r.wRa == null ? "n/a" : pct(r.wRa), sub: "supply weighted, graded", tone: r.wRa > 0 ? "pos" : "" },
      ]} />
      <Tabs value={tab} onChange={setTab} tabs={[{ id: "overview", label: "Overview" }, { id: "markets", label: "Markets", count: r.n }, vaults.length && { id: "vaults", label: "Vaults", count: vaults.length }, { id: "history", label: "History" }].filter(Boolean)} />
      {tab === "overview" && (
        <div className="u-grid">
          <Card title="Supply by chain"><BarList rows={byChain} /></Card>
          <Card title="Grade mix" sub="Share of supply by grade"><Stack parts={gm.parts} fmt={usd} /></Card>
          <RiskYield rows={rows} />
          <Card title="Collateral behind the loans" sub="Borrowed against each collateral, and markets"><BarList rows={coll} /></Card>
          {rev && (
            <Card title="Protocol review" sub={`Hand scored from audits and incident history, reviewed ${D.risk.reviewed}`}>
              <dl className="u-dl">{REVIEW.filter(([k]) => rev[k] != null).map(([k, l, f]) => <div key={k}><dt>{l}</dt><dd>{f(rev[k])}</dd></div>)}</dl>
              {rev.curatorRisk && <p className="u-note">{rev.curatorRisk}</p>}
            </Card>
          )}
        </div>
      )}
      {tab === "markets" && <Table cols={marketCols({ protocol: false })} rows={rows} sort={{ key: "supplyUsd", dir: -1 }} search={(m) => `${marketName(m)} ${m.chain}`} placeholder="Filter by asset or chain" />}
      {tab === "vaults" && <Table cols={vaultCols(D)} rows={vaults} sort={{ key: "totalAssetsUsd", dir: -1 }} search={(v) => `${v.name} ${v.asset}`} placeholder="Filter vaults" />}
      {tab === "history" && <History D={D} rows={rows} />}
    </>
  );
}

/* ---------------- chain ---------------- */
export function ChainPage({ id, D }) {
  const rows = D.markets.filter((m) => String(m.chainId) === String(id));
  const [tab, setTab] = useState("overview");
  if (!rows.length) return <NotFound />;
  const r = rollup(rows), name = rows[0].chain;
  const vaults = D.vaults.filter((v) => String(v.chainId) === String(id));
  const byProto = groupBy(rows, (m) => m.protocol, (m) => m.protocolName, protoHref).map((g) => ({ key: g.key, label: g.label, href: g.href, value: g.supply, text: `${usd(g.supply)} · ${g.rows.length}` }));
  const byAsset = groupBy(rows, (m) => m.loanSymbol, (m) => m.loanSymbol, assetHref).map((g) => ({ key: g.key, label: g.label, href: g.href, value: g.supply, text: usd(g.supply) }));
  const buckets = Array.from({ length: 10 }, (_, i) => ({ key: i, label: `${i * 10}-${i * 10 + 10}%`, value: 0, text: "" }));
  for (const m of rows) { if (m.utilization == null) continue; const b = Math.min(9, Math.floor(m.utilization * 10)); buckets[b].value += m.supplyUsd ?? 0; }
  buckets.forEach((b) => (b.text = usd(b.value)));
  const share = D.chains.find((c) => String(c.chainId) === String(id));
  const total = sum(D.chains, "supplyUsd");
  return (
    <>
      <Head crumb={[["#/", "Earn"], ["#/chains", "Chains"], [null, name]]} title={name} sub={`Lending on ${name} across ${byProto.length} protocols.`} />
      <Stats items={[
        { label: "Supplied", value: usd(r.supply), sub: share && total ? `${pct(share.supplyUsd / total, 1)} of tracked supply` : undefined }, { label: "Borrowed", value: usd(r.borrow), sub: `${pct(r.util, 0)} utilization` },
        { label: "Markets", value: r.n, sub: `${r.rated} graded` }, { label: "Graded share", value: pct(r.ratedShare, 0), sub: "of supply" },
        { label: "Supply weighted PSL", value: psl(r.wPsl) }, { label: "Vaults", value: vaults.length, sub: usd(sum(vaults, "totalAssetsUsd")) },
      ]} />
      <Tabs value={tab} onChange={setTab} tabs={[{ id: "overview", label: "Overview" }, { id: "markets", label: "Markets", count: r.n }, vaults.length && { id: "vaults", label: "Vaults", count: vaults.length }, { id: "history", label: "History" }].filter(Boolean)} />
      {tab === "overview" && (
        <div className="u-grid">
          <Card title="Protocols"><BarList rows={byProto} /></Card>
          <Card title="Loan assets"><BarList rows={byAsset} /></Card>
          <Card title="Utilization" sub="Supply by how fully lent each market is"><BarList rows={buckets} max={Math.max(...buckets.map((b) => b.value), 1)} limit={10} /></Card>
          <Card title="Grade mix"><Stack parts={gradeMix(rows).parts} fmt={usd} /></Card>
          <RiskYield rows={rows} />
        </div>
      )}
      {tab === "markets" && <Table cols={marketCols({ chain: false })} rows={rows} sort={{ key: "supplyUsd", dir: -1 }} search={(m) => `${marketName(m)} ${m.protocolName}`} placeholder="Filter by asset or protocol" />}
      {tab === "vaults" && <Table cols={vaultCols(D)} rows={vaults} sort={{ key: "totalAssetsUsd", dir: -1 }} search={(v) => `${v.name} ${v.asset}`} placeholder="Filter vaults" />}
      {tab === "history" && <History D={D} rows={rows} />}
    </>
  );
}

/* ---------------- asset ---------------- */
function PriceCard({ rows }) {
  const [p, setP] = useState(undefined);
  useEffect(() => {
    let on = true;
    const cands = [...rows].filter((m) => m.loan?.address && LLAMA_CHAIN[m.chainId]).sort((a, b) => b.supplyUsd - a.supplyUsd);
    const seen = new Set(), picks = cands.filter((m) => { const k = `${m.chainId}:${m.loan.address}`; if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, 2);
    (async () => {
      for (const m of picks) {
        const key = `${LLAMA_CHAIN[m.chainId]}:${m.loan.address}`;
        try {
          const start = Math.floor(Date.now() / 1000) - 91 * 86400;
          const r = await fetch(`https://coins.llama.fi/chart/${key}?start=${start}&span=90&period=1d`);
          const j = await r.json(); const prices = j?.coins?.[key]?.prices;
          if (prices?.length > 5) { if (on) setP({ chain: m.chain, prices }); return; }
        } catch { /* try the next venue */ }
      }
      if (on) setP(null);
    })();
    return () => { on = false; };
  }, [rows[0]?.id]);
  if (p === undefined) return <Card title="Price, 90 days"><Empty>Loading.</Empty></Card>;
  if (p === null) return null;
  const data = p.prices.map((x) => ({ t: new Date(x.timestamp * 1000).toISOString().slice(5, 10), v: x.price }));
  const vs = data.map((d) => d.v), lo = Math.min(...vs), hi = Math.max(...vs), chg = vs[vs.length - 1] / vs[0] - 1;
  const fmt = (v) => (v >= 100 ? `$${v.toFixed(0)}` : `$${v.toFixed(v > 5 ? 2 : 4)}`);
  return (
    <Card wide title="Price, 90 days" sub={`DefiLlama prices for the ${p.chain} token. Low ${fmt(lo)}, high ${fmt(hi)}, change ${pct(chg, 1)}.`}>
      <Area data={data} fmt={fmt} />
    </Card>
  );
}

function Correlation({ sym, D }) {
  const c = D.corr; const i = c?.assets?.findIndex((a) => a.symbol === sym);
  if (!c || i == null || i < 0) return null;
  const a = c.assets[i];
  const others = c.assets.map((x, j) => ({ s: x.symbol, v: c.matrix[i][j], j })).filter((x) => x.j !== i && Number.isFinite(x.v)).sort((p, q) => q.v - p.v);
  const tone = (v) => (v > 0.8 ? "ds" : v > 0.5 ? "sp" : "ig");
  const row = (x) => ({ key: x.s, label: x.s, href: D.loanSet.has(x.s) ? assetHref(x.s) : null, value: Math.max(0.02, x.v), text: x.v.toFixed(2), tone: tone(x.v) });
  return (
    <Card title="Collateral risk" sub={`${c.window}. Correlation shows what moves with it in a selloff.`}>
      <dl className="u-dl"><div><dt>90 day volatility</dt><dd>{pct(a.vol90d, 0)}</dd></div><div><dt>Max drawdown</dt><dd>{pct(a.maxDrawdown90d, 0)}</dd></div></dl>
      <h4 className="u-h4">Most correlated</h4><BarList rows={others.slice(0, 4).map(row)} max={1} limit={4} />
      <h4 className="u-h4">Least correlated</h4><BarList rows={others.slice(-3).reverse().map(row)} max={1} limit={3} />
    </Card>
  );
}

export function AssetPage({ id: sym, D }) {
  const rows = D.markets.filter((m) => m.loanSymbol === sym);
  const asColl = D.markets.filter((m) => m.collateralSymbol === sym);
  const [tab, setTab] = useState("overview");
  if (!rows.length && !asColl.length) return <NotFound />;
  const r = rollup(rows);
  const rated = rows.filter((m) => m.ra != null).sort((a, b) => b.ra - a.ra);
  const best = rated[0];
  const byProto = groupBy(rows, (m) => m.protocol, (m) => m.protocolName, protoHref).map((g) => ({ key: g.key, label: g.label, href: g.href, value: g.supply, text: `${usd(g.supply)} · ${g.rows.length}` }));
  const byChain = groupBy(rows, (m) => m.chainId, (m) => m.chain, chainHref).map((g) => ({ key: g.key, label: g.label, href: g.href, value: g.supply, text: usd(g.supply) }));
  const collBy = groupBy(asColl, (m) => m.loanSymbol, (m) => m.loanSymbol, assetHref).sort((a, b) => b.borrow - a.borrow).map((g) => ({ key: g.key, label: g.label, href: g.href, value: g.borrow, text: `${usd(g.borrow)} · ${g.rows.length}` }));
  const wrap = (list) => list.slice(0, 8);
  return (
    <>
      <Head crumb={[["#/", "Earn"], ["#/assets", "Assets"], [null, sym]]} title={sym} sub={rows.length ? `Where ${sym} can be lent, what each venue pays, and how it is used as collateral.` : `${sym} is used as collateral, not lent, in tracked markets.`} />
      <Stats items={[
        rows.length > 0 && { label: "Supplied", value: usd(r.supply), sub: `${r.n} markets` },
        rows.length > 0 && { label: "Best risk adjusted", value: best ? pct(best.ra) : "n/a", sub: best ? `${best.protocolName} on ${best.chain}` : "no graded market", tone: best?.ra > 0 ? "pos" : "", href: best ? mhref(best) : undefined },
        rows.length > 0 && { label: "Supply APY, weighted", value: pct(r.wApy) }, rows.length > 0 && { label: "Utilization", value: pct(r.util, 0), sub: usd(r.borrow) + " borrowed" },
        asColl.length > 0 && { label: "As collateral", value: usd(sum(asColl, "borrowUsd")), sub: `borrowed against it in ${asColl.length} markets` },
      ]} />
      <Tabs value={tab} onChange={setTab} tabs={[{ id: "overview", label: "Overview" }, rows.length && { id: "markets", label: "Where to lend", count: rows.length }, asColl.length && { id: "collateral", label: "As collateral", count: asColl.length }, { id: "history", label: "History" }].filter(Boolean)} />
      {tab === "overview" && (
        <div className="u-grid">
          {rows.length > 0 && <Card title="Best risk adjusted venues" sub="Supply APY after modeled loss, graded markets only">
            <BarList rows={wrap(rated).map((m) => ({ key: m.id, label: `${m.collateralSymbol || "pooled"} · ${m.protocolName} ${m.chain}`, href: mhref(m), value: Math.max(m.ra, 0.001), text: `${pct(m.ra)} ${m.grade}`, tone: gc(m.grade) }))} limit={8} labelW="58%" />
          </Card>}
          {rows.length > 0 && <Card title="By protocol"><BarList rows={byProto} /></Card>}
          {rows.length > 0 && <Card title="By chain"><BarList rows={byChain} /></Card>}
          <Correlation sym={sym} D={D} />
          {asColl.length > 0 && <Card title="What borrows against it" sub="Loan asset, borrowed amount, markets"><BarList rows={collBy} /></Card>}
          {rows.length > 0 && <RiskYield rows={rows} />}
          <PriceCard rows={rows.length ? rows : asColl.map((m) => ({ ...m, loan: m.collateral }))} />
        </div>
      )}
      {tab === "markets" && <Table cols={marketCols()} rows={rows} sort={{ key: "ra", dir: -1 }} search={(m) => `${marketName(m)} ${m.protocolName} ${m.chain}`} placeholder="Filter venues" />}
      {tab === "collateral" && <Table cols={marketCols()} rows={asColl} sort={{ key: "borrowUsd", dir: -1 }} search={(m) => `${marketName(m)} ${m.protocolName} ${m.chain}`} placeholder="Filter markets" />}
      {tab === "history" && <History D={D} rows={rows} />}
    </>
  );
}

/* ---------------- vault ---------------- */

function VaultRisk({ v, D, addr }) {
  const R = window.Risk;
  const idx = useMemo(() => R.index(D.markets), [D]);
  const st = useMemo(() => R.vaultStress(v, idx), [v, idx]);
  const ex = useMemo(() => R.vaultExit(v, idx), [v, idx]);
  const or = useMemo(() => R.vaultOracles(v, idx), [v, idx]);
  const none = !v.holdings?.length;
  if (none) return null;
  const top = [...st.rows].filter((r) => r.loss30 != null).sort((a, b) => b.loss30 - a.loss30);
  const lossShare = (x) => (st.total && st.coverage ? x / (st.total * st.coverage) : null);
  return (
    <>
      <h2 className="section-title u-sec">Exit and oracle exposure</h2>
      <div className="u-grid">
        <Card title="Exit today" sub="Most the vault could pull out right now, if no other depositor exits first">
          {ex.shareOut != null ? (
            <div className="u-steps">
              <div><span>Idle cash in held markets</span><b>{usd(ex.out)}</b></div>
              <div><span>Share of deposits that can leave</span><b>{pct(ex.shareOut, 0)}</b></div>
              <div><span>Holdings read</span><b>{pct(ex.coverage, 0)}</b></div>
              <div><span>Timelock on governance changes</span><b>{days(v.timelockSeconds)}</b></div>
            </div>
          ) : <Empty>Market cash could not be read for this vault.</Empty>}
          <p className="u-note">Depositors withdraw from the underlying markets, so the timelock covers curator changes, not exits. Cash is per market and shared with every other supplier.</p>
        </Card>
        <Card title="Oracle exposure" sub="Share of deposits behind each price oracle contract">
          <BarList labelW="42%" rows={or.map((o) => ({ key: o.oracle ?? "unknown", label: o.oracle ? addr(o.oracle) : "not read", value: o.share, text: `${pct(o.share, 0)} · ${o.markets} mkt`, tone: o.share > 0.5 ? "neg" : "" }))} />
          <p className="u-note">The feed vendor and who controls each oracle are not read yet. Treat each share as the amount at stake if that oracle misprices.</p>
        </Card>
        <Card title="Stress estimate" sub="Bad debt reaching the vault if collateral falls, ceiling" wide>
          {st.coverage > 0 ? (
            <>
              <Stats items={[
                { label: "Collateral down 30%", value: usd(st.loss30), sub: `${pct(lossShare(st.loss30), 1)} of read deposits` },
                { label: "Collateral down 50%", value: usd(st.loss50), sub: `${pct(lossShare(st.loss50), 1)} of read deposits` },
                { label: "Holdings read", value: pct(st.coverage, 0), sub: "isolated markets only" },
              ]} />
              <BarList labelW="40%" rows={top.map((r) => ({ key: r.h.key, label: marketName(r.m), href: mhref(r.m), value: r.loss30, text: `${usd(r.loss30)} at 30%, ${usd(r.loss50)} at 50%`, tone: "neg" }))} />
            </>
          ) : <Empty>No isolated market holdings could be matched, so there is nothing to stress.</Empty>}
          <p className="u-note">Assumes every borrower sits at the liquidation LTV and nothing is liquidated, so real losses are lower. It ranks exposure, it does not forecast.</p>
        </Card>
      </div>
    </>
  );
}

export function VaultPage({ id, D }) {
  const v = D.vaults.find((x) => x.id === id);
  if (!v) return <NotFound />;
  const chain = D.chainName(v.chainId), ex = EXPLORER[v.chainId];
  const holdings = (v.holdings ?? []).map((h) => ({ ...h, m: D.byId.get(h.marketId) })).sort((a, b) => b.usd - a.usd);
  const sibs = D.vaults.filter((x) => x.id !== v.id && x.asset === v.asset && x.chainId === v.chainId).sort((a, b) => b.totalAssetsUsd - a.totalAssetsUsd);
  const grades = (v.gradeMix && Object.entries(v.gradeMix).map(([g, s]) => ({ label: g, value: s, tone: gc(g) }))) || [];
  if (v.ratedShare < 1) grades.push({ label: "NR", value: 1 - v.ratedShare, tone: "nr" });
  let run = v.psl;
  const steps = (v.factors ?? []).map((f) => { const before = run; run = run != null ? run * f.mult : null; return { ...f, before, after: run }; });
  const addr = (a) => (ex && a ? <a href={`${ex}/address/${a}`} rel="noopener" className="mono">{short(a)}</a> : <span className="mono">{short(a)}</span>);
  const cols = [
    { key: "name", label: "Market", align: "l", render: (h) => (h.m ? <a className="row-link" href={mhref(h.m)}>{marketName(h.m)}</a> : <span className="u-dim">{short(h.key)}</span>), sortVal: (h) => (h.m ? marketName(h.m) : "") },
    { key: "grade", label: "Grade", align: "l", render: (h) => <Grade g={h.grade} />, sortVal: (h) => (h.grade ? GRADE_ORDER.indexOf(h.grade) : 99) },
    { key: "psl", label: "PSL", mono: true, render: (h) => psl(h.psl) },
    { key: "usd", label: "Held", mono: true, render: (h) => usd(h.usd) },
    { key: "share", label: "Share", mono: true, render: (h) => pct(h.share, 1) },
    { key: "apy", label: "Market APY", mono: true, render: (h) => (h.m ? pct(h.m.supplyApy) : "n/a"), sortVal: (h) => h.m?.supplyApy },
    { key: "util", label: "Util", mono: true, render: (h) => (h.m ? pct(h.m.utilization, 0) : "n/a"), sortVal: (h) => h.m?.utilization },
  ];
  return (
    <>
      <Head crumb={[["#/", "Earn"], ["#/vaults", "Vaults"], [null, v.name]]} title={v.name} chips={<Grade g={v.grade} title={(v.factors ?? []).map((f) => f.note).join("; ")} />}
        sub={`${v.asset} vault on ${chain}. ${v.grade ? "Graded from the markets it holds." : "Not graded: less than 80% of deposits sit in graded markets."}`} />
      <Stats items={[
        { label: "Deposits", value: usd(v.totalAssetsUsd) }, { label: "Net APY", value: v.netApy != null && v.netApy >= 0 && v.netApy < 1 ? pct(v.netApy) : "n/a", sub: "after fee" },
        { label: "Grade PSL", value: psl(v.gradePsl ?? v.psl), sub: v.psl != null ? `base ${psl(v.psl)}` : undefined }, { label: "Graded share", value: pct(v.ratedShare, 0), sub: "of deposits" },
        { label: "Largest market", value: pct(v.topShare, 0), tone: v.topShare > 0.5 ? "neg" : "" }, { label: "Timelock", value: days(v.timelockSeconds) },
        { label: "Fee", value: v.fee != null ? pct(v.fee, 0) : "n/a" }, { label: "Curator", value: v.curator ? addr(v.curator) : "unset" },
      ]} />
      <div className="u-grid">
        <Card title="How the grade is built" sub="Supply weighted PSL of held markets, then adjusted">
          <div className="u-steps">
            <div><span>Weighted PSL of graded markets</span><b>{psl(v.psl)}</b></div>
            {steps.map((s) => <div key={s.key}><span>{s.note}</span><b>x{s.mult.toFixed(2)} → {psl(s.after)}</b></div>)}
            {!steps.length && <div><span>No adjustment applied</span><b>{psl(v.psl)}</b></div>}
          </div>
        </Card>
        <Card title="Grade mix of holdings" sub="Share of deposits by market grade"><Stack parts={grades} /></Card>
        <Card title="Concentration" sub="Share of deposits in each market" wide>
          <BarList rows={holdings.map((h) => ({ key: h.key, label: h.m ? marketName(h.m) : short(h.key), href: h.m ? mhref(h.m) : null, value: h.share, text: pct(h.share, 1), tone: h.grade ? gc(h.grade) : "nr" }))} limit={10} />
        </Card>
      </div>
      <VaultRisk v={v} D={D} addr={addr} />
      <h2 className="section-title u-sec">Holdings</h2>
      <Table cols={cols} rows={holdings} sort={{ key: "usd", dir: -1 }} />
      {sibs.length > 0 && <><h2 className="section-title u-sec">Other {v.asset} vaults on {chain}</h2><Table cols={vaultCols(D)} rows={sibs} sort={{ key: "totalAssetsUsd", dir: -1 }} pageSize={10} /></>}
    </>
  );
}

const NotFound = () => (
  <>
    <div className="crumb"><a href="#/">Earn</a></div>
    <p className="error">Nothing matches this link. It may have dropped below $25K supplied.</p>
  </>
);
