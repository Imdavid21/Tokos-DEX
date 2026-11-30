/**
 * Real lending markets (Aave V3, Morpho Blue) read from the JSON that the ingest workflow commits to data/latest.
 * Fetched from GitHub at request time and cached, so new snapshots appear without a rebuild or redeploy.
 */
type Raw={id:string;protocol:string;protocolName:string;marketName:string;chainId:number;chain:string;kind:string;loan:{symbol:string};collateral:{symbol:string}|null;lltv:number|null;utilization:number|null;supplyApy:number|null;borrowApy:number|null;supplyUsd:number|null;borrowUsd:number|null;availableUsd:number|null;degenerate?:boolean};
const REPO=process.env.LENDING_DATA_REPO??"Imdavid21/Tokos-DEX";
const BRANCH=process.env.LENDING_DATA_BRANCH??"static-rebuild";
const BASE=`https://raw.githubusercontent.com/${REPO}/${BRANCH}/data`;
const slug=(v:string)=>v.toLowerCase().trim().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"");
const group=(s:string)=>{const x=s.toUpperCase();if(["USDC","USDBC","USDT","DAI","USDE","SUSDE","USDS","PYUSD","FDUSD","GHO","RLUSD"].includes(x))return"usd";if(["ETH","WETH","WSTETH","WEETH","CBETH","RETH"].includes(x))return"eth";if(["BTC","WBTC","CBBTC","TBTC","LBTC"].includes(x))return"btc";return slug(x)};

export const isLendingId=(id:string)=>id.startsWith("aave-v3:")||id.startsWith("spark:")||id.startsWith("compound-v3:")||id.startsWith("euler-v2:")||id.startsWith("fluid:")||id.startsWith("morpho-blue:");

// The snapshot is over Next's 2MB fetch-cache limit, so keep it in memory for ten minutes instead.
let memo:{at:number;value:{rows:Raw[];asOf:string}}|null=null;
async function load(){
  if(memo&&Date.now()-memo.at<600_000)return memo.value;
  const [m,meta]=await Promise.all([
    fetch(`${BASE}/latest/markets.json`,{cache:"no-store"}).then(r=>{if(!r.ok)throw new Error(String(r.status));return r.json()}),
    fetch(`${BASE}/meta.json`,{cache:"no-store"}).then(r=>r.ok?r.json():null).catch(()=>null),
  ]);
  const value={rows:(m.markets as Raw[]).filter(x=>!x.degenerate),asOf:(meta?.generatedAt??m.generatedAt)as string};
  memo={at:Date.now(),value};
  return value;
}
export async function lendingRows(){try{return await load()}catch{return null}}

const median=(v:number[])=>{if(!v.length)return null;const s=[...v].sort((a,b)=>a-b),i=Math.floor(s.length/2);return s.length%2?s[i]!:(s[i-1]!+s[i]!)/2};
const symbolOf=(r:Raw)=>r.loan.symbol||"UNKNOWN";
const label=(r:Raw)=>r.collateral?`${r.collateral.symbol} / ${r.loan.symbol}`:`${r.loan.symbol} (${r.protocolName})`;

export function toScreener(rows:Raw[],asOf:string){
  return rows.map(r=>({id:r.id,assetId:slug(symbolOf(r)),assetSymbol:symbolOf(r),assetGroup:group(symbolOf(r)),marketName:label(r),protocolId:r.protocol,protocolName:r.protocolName,chainId:String(r.chainId),chainName:r.chain,rateType:"floating",supplyApr:r.supplyApy,borrowApr:r.borrowApy,fixedApy:null,impliedApy:null,underlyingApy:null,rewardApr:null,liquidityUsd:r.availableUsd,tvlUsd:r.supplyUsd,depositsUsd:r.supplyUsd,debtUsd:r.borrowUsd,utilization:r.utilization,change1hBps:null,change24hBps:null,change7dBps:null,change30dBps:null,liquidityChange24h:null,tvlChange24h:null,utilizationChange24h:null,rateChangeVolatility30d:null,headlineEffectiveGapBps:null,volatility30d:null,ratePercentile:null,daysToMaturity:null,maturity:null,observedAt:asOf,stale:Date.now()-Date.parse(asOf)>9*3600e3,rateTrend:[]}));
}

export function toDirectory(rows:Raw[],kind:"asset"|"protocol"|"chain"){
  const g=new Map<string,{label:string;rs:Raw[]}>();
  for(const r of rows){const id=kind==="asset"?symbolOf(r):kind==="protocol"?r.protocol:String(r.chainId),lab=kind==="asset"?symbolOf(r):kind==="protocol"?r.protocolName:r.chain;const x=g.get(id)??{label:lab,rs:[]};x.rs.push(r);g.set(id,x)}
  return[...g.entries()].map(([id,{label:lab,rs}])=>{const rates=rs.map(r=>r.supplyApy).filter((x):x is number=>x!=null),dep=rs.reduce((a,r)=>a+(r.supplyUsd??0),0),debt=rs.reduce((a,r)=>a+(r.borrowUsd??0),0);return{id,label:lab,markets:rs.length,assets:new Set(rs.map(symbolOf)).size,protocols:new Set(rs.map(r=>r.protocol)).size,chains:new Set(rs.map(r=>r.chainId)).size,medianRate:median(rates),bestRate:rates.length?Math.max(...rates):null,depositsUsd:dep||null,liquidityUsd:rs.reduce((a,r)=>a+(r.availableUsd??0),0)||null,utilization:dep?debt/dep:null}}).sort((a,b)=>(b.depositsUsd??0)-(a.depositsUsd??0));
}

export function mergeDirectory(a:ReturnType<typeof toDirectory>,b:Array<Record<string,unknown>>|undefined){
  if(!b?.length)return a;
  const m=new Map<string,Record<string,unknown>>(a.map(x=>[x.id,{...x}]));
  for(const y of b){const id=String(y.id),x=m.get(id);if(!x){m.set(id,y);continue}const add=(k:string)=>{x[k]=Number(x[k]??0)+Number(y[k]??0)};add("markets");if(y.depositsUsd!=null)x.depositsUsd=Number(x.depositsUsd??0)+Number(y.depositsUsd);if(y.liquidityUsd!=null)x.liquidityUsd=Number(x.liquidityUsd??0)+Number(y.liquidityUsd);x.bestRate=Math.max(Number(x.bestRate??0),Number(y.bestRate??0))||null}
  return[...m.values()].sort((p,q)=>Number(q.depositsUsd??0)-Number(p.depositsUsd??0));
}

export function marketDetail(r:Raw,asOf:string){
  const base=toScreener([r],asOf)[0]!;
  const market={...base,marketType:"lending",provider:r.protocol,providerMarketId:r.id.split(":").slice(2).join(":"),status:"active",executionModel:r.kind==="isolated"?"isolated-market":"pooled-market",sourceObservedAt:asOf,ingestedAt:asOf,provenance:{source:"On-chain contract reads",sourceEndpoint:"public RPC multicall",observedAt:asOf,ingestedAt:asOf,freshnessSeconds:Math.max(0,Math.round((Date.now()-Date.parse(asOf))/1000)),stale:base.stale}};
  return{market,statistics:{observations:0,low:null,high:null,mean:null,median:null,volatility:null,low7d:null,high7d:null,low30d:null,high30d:null,percentile30d:null,marketAgeDays:null,daysToMaturity:null},history:[],depth:[],basis:[],methodologyVersion:"onchain-snapshot"};
}
