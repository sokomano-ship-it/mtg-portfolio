"use strict";
// Exploratory validation of actual stock observations. No forecasts, no price writes.
// All predictors are known at the second stock observation; future Trend is outcome only.
const {stockKey,radarKey}=require("../marketStockStore");
const day=86400000;
const dateNum=s=>typeof s==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(Date.parse(s)).toISOString().slice(0,10)===s?Date.parse(s)/day:NaN;
const norm=s=>String(s||"").trim().toLowerCase().normalize("NFC").replace(/[’‘`]/g,"'").replace(/\s+/g," ");
const base=s=>norm(s).replace(/\s*\(v\.?\s*\d+\)\s*$/i,"");
const iso=d=>new Date(d*day).toISOString().slice(0,10);
const median=a=>{if(!a.length)return null;const v=[...a].sort((a,b)=>a-b),i=Math.floor(v.length/2);return v.length%2?v[i]:(v[i-1]+v[i])/2;};
const round=(v,n=1)=>Number.isFinite(v)?Math.round(v*10**n)/10**n:null;
const change=(a,b)=>a>0?100*(b-a)/a:null;
const buckets=[{id:"short",label:"7–30 j",lo:7,hi:30,tol:7},{id:"medium",label:"31–90 j",lo:31,hi:90,tol:14},{id:"long",label:"91–180 j",lo:91,hi:180,tol:30}];
function grouped(rows,keyFn){const m=new Map();for(const r of rows){const k=keyFn(r);if(!m.has(k))m.set(k,[]);m.get(k).push(r);}return m;}
function ranks(values){
  const sorted=values.map((v,i)=>({v,i})).sort((a,b)=>a.v-b.v),out=[];
  for(let i=0;i<sorted.length;){let j=i+1;while(j<sorted.length&&sorted[j].v===sorted[i].v)j++;for(let k=i;k<j;k++)out[sorted[k].i]=(i+j+1)/2;i=j;}
  return out;
}
function spearman(points){
  if(points.length<3)return null;
  const x=ranks(points.map(p=>p[0])),y=ranks(points.map(p=>p[1])),m=(x.length+1)/2;
  let cov=0,vx=0,vy=0;
  for(let i=0;i<x.length;i++){cov+=(x[i]-m)*(y[i]-m);vx+=(x[i]-m)**2;vy+=(y[i]-m)**2;}
  return vx&&vy?Math.max(-1,Math.min(1,cov/Math.sqrt(vx*vy))):null;
}
function coverage(rows){return {pairs:rows.length,names:new Set(rows.map(r=>r.base)).size,dates:new Set(rows.map(r=>r.end)).size,weeks:new Set(rows.map(r=>Math.floor((r.end+3)/7))).size};}
function interval(values,stat){
  // Name-cluster bootstrap, conditional on observed dates; not a seasonality-adjusted CI.
  let seed=873291;const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/2**32;};
  const v=[];for(let i=0;i<500;i++){const s=Array.from({length:values.length},()=>values[Math.floor(random()*values.length)]);const z=stat(s);if(Number.isFinite(z))v.push(z);}
  if(v.length<450)return null;v.sort((a,b)=>a-b);return [round(v[Math.floor(v.length*.025)],3),round(v[Math.floor(v.length*.975)],3)];
}
function correlation(rows,y) {
  const valid=rows.filter(r=>Number.isFinite(r.stockPct)&&Number.isFinite(r[y]));
  // Each underlying card gets equal weight across repeated measurements and reprints.
  const points=[...grouped(valid,r=>r.base).values()].map(g=>[median(g.map(r=>r.stockPct)),median(g.map(r=>r[y]))]);
  const c=coverage(valid),rho=spearman(points);
  return {...c,rho:round(rho,3),interval:c.names>=20&&c.weeks>=5&&rho!==null?interval(points,spearman):null,
    insufficient:c.names<20||c.weeks<5||rho===null};
}
function priceSeries(entry,asOf){
  const m=new Map();
  for(const p of entry.cardmarket||[]){const d=dateNum(p.date),v=Number(p.price);if(!Number.isFinite(d)||d>asOf||!Number.isFinite(v)||v<=0)continue;
    if(m.has(d)&&m.get(d)!==v)m.set(d,null);else if(!m.has(d))m.set(d,v);}
  return m;
}
function priceNear(series,d,gap=7){
  for(let i=0;i<=gap;i++)if(series.has(d-i)){const p=series.get(d-i);return Number.isFinite(p)?{d:d-i,p}:null;}return null;
}
function exactSeries(history,printings,asOf,stockKeys){
  const pk=new Map(),owners=new Map();
  // Input is already safeEntry-filtered in production. Respect identity cutoffs again.
  for(const row of printings||[]){
    const k=stockKey(row),raw=history.cards?.[radarKey(row)],m=raw?.mapping,id=m?.cardmarketProductId;
    if(!id)continue;
    if(!owners.has(String(id)))owners.set(String(id),new Set());owners.get(String(id)).add(k);
    if(!stockKeys.has(k))continue;
    if(!pk.has(k))pk.set(k,[]);
    const cutoff=m.cardmarketValidFrom;
    const series=priceSeries({...raw,cardmarket:(raw.cardmarket||[]).filter(p=>!cutoff||p.date>=cutoff)},asOf);
    pk.get(k).push({row,id:String(id),series});
  }
  const exact=new Map();
  for(const [k,g] of pk){
    const ids=new Set(g.map(r=>r.id));if(ids.size!==1||owners.get(g[0].id).size!==1)continue;
    const nonempty=g.filter(r=>r.series.size);
    if(!nonempty.length)continue;
    // Do not splice across language series or silently choose between conflicting Trend data.
    const all=new Map();let conflict=false;
    for(const r of nonempty)for(const [d,p] of r.series){if(all.has(d)&&all.get(d)!==p)conflict=true;else all.set(d,p);}
    if(conflict)continue;
    const lang=r=>norm(r.row.langue)==="english"?"0":norm(r.row.langue)==="french"?"1":"2"+norm(r.row.langue);
    nonempty.sort((a,b)=>b.series.size-a.series.size||lang(a).localeCompare(lang(b)));
    exact.set(k,nonempty[0]);
  }
  return exact;
}
function stockHistories(rows,asOf){
  const map=new Map();
  for(const s of rows||[]){
    const d=dateNum(s.observationDate),n=s.availableCount;if(!s.nomCarte||!s.edition||!Number.isFinite(d)||d>asOf||!Number.isSafeInteger(n)||n<0)continue;
    const k=stockKey(s);if(!map.has(k))map.set(k,new Map());
    const m=map.get(k);if(m.has(d)&&m.get(d)!==n)m.set(d,null);else if(!m.has(d))m.set(d,n);
  }
  return map;
}
function buildPairs(history,printings,stockRows,asOf){
  const end=dateNum(asOf),stocks=stockHistories(stockRows,end),exact=exactSeries(history,printings,end,new Set(stocks.keys())),pairs=[];
  for(const [key,dates] of stocks){
    const c=exact.get(key);if(!c)continue;
    const sorted=[...dates].sort((a,b)=>a[0]-b[0]);
    for(let i=1;i<sorted.length;i++){
      const [start,n0]=sorted[i-1],[t,n1]=sorted[i],duration=t-start;
      const bucket=buckets.find(b=>duration>=b.lo&&duration<=b.hi);
      if(!bucket||n0===null||n0<=0||n1===null)continue;
      const a=priceNear(c.series,start),b=priceNear(c.series,t);
      if(!a||!b||a.d>=b.d||b.p<5)continue;
      const row={key,base:base(c.row.nomCarte),edition:norm(c.row.edition),start,end:t,bucket:bucket.id,n0,n1,price:b.p,
        stockPct:change(n0,n1),pricePct:change(a.p,b.p)};
      row.stockDown=row.stockPct<=-5&&n0-n1>=2;
      row.stockStable=Math.abs(row.stockPct)<5;
      for(const h of [30,60]){
        // An outcome must be mature at asOf; never use a price after the target date.
        const future=t+h<=end?priceNear(c.series,t+h,3):null;
        row["ret"+h]=future&&future.d>t?change(b.p,future.p):null;
      }
      pairs.push(row);
    }
  }
  return {stocks,pairs,exact};
}
function nonOverlapping(rows,h){
  const last=new Map(),out=[];
  for(const r of [...rows].sort((a,b)=>a.end-b.end||a.key.localeCompare(b.key)||a.start-b.start)){
    if(r.end<(last.get(r.base)??-Infinity)+h)continue;
    last.set(r.base,r.end);out.push(r);
  }return out;
}
const groups=[
  {id:"down-up",label:"Stock ↓ · prix ↑",test:r=>r.stockDown&&r.pricePct>=5},
  {id:"down-flat",label:"Stock ↓ · prix stable",test:r=>r.stockDown&&Math.abs(r.pricePct)<5},
  {id:"flat-up",label:"Stock stable · prix ↑",test:r=>r.stockStable&&r.pricePct>=5},
  {id:"flat-flat",label:"Stock stable · prix stable",test:r=>r.stockStable&&Math.abs(r.pricePct)<5}
];
function cohort(rows,h){
  const valid=rows.filter(r=>Number.isFinite(r["ret"+h])),by=grouped(valid,r=>r.base);
  const returns=[...by.values()].map(g=>median(g.map(r=>r["ret"+h])));
  return {...coverage(valid),median:round(median(returns)),gain10Pct:returns.length?round(100*returns.filter(v=>v>=10).length/returns.length):null};
}
function matched(rows,bucket,h,asOf,kind="rising"){
  // Match solely on observed pre-outcome information and same edition. No fallback to a different edition.
  const priceTest=kind==="stable"?r=>Math.abs(r.pricePct)<5:r=>r.pricePct>=5;
  const candidates=nonOverlapping(rows.filter(r=>r.stockDown&&priceTest(r)&&r.end+h<=asOf),h);
  const controls=rows.filter(r=>r.stockStable&&priceTest(r));
  const events=[];let matchedCount=0;
  for(const s of candidates){
    const near=controls.filter(c=>c.base!==s.base&&c.edition===s.edition&&c.end<=s.end&&s.end-c.end<=bucket.tol&&
      Math.abs(c.start-s.start)<=bucket.tol&&c.n0>=s.n0/2&&c.n0<=s.n0*2&&c.price>=s.price/2&&c.price<=s.price*2&&Math.abs(c.pricePct-s.pricePct)<=5)
      .sort((a,b)=>Math.abs(a.end-s.end)-Math.abs(b.end-s.end)||Math.abs(a.pricePct-s.pricePct)-Math.abs(b.pricePct-s.pricePct)||Math.abs(Math.log(a.price/s.price))-Math.abs(Math.log(b.price/s.price))||a.key.localeCompare(b.key));
    const selected=[],seen=new Set();for(const c of near){if(seen.has(c.base))continue;seen.add(c.base);selected.push(c);if(selected.length===5)break;}
    if(selected.length<2)continue;
    matchedCount++;
    // Select before checking future outcomes: do not replace a missing control with a better hindsight match.
    const ret=s["ret"+h],valid=selected.filter(c=>Number.isFinite(c["ret"+h]));
    if(!Number.isFinite(ret)||valid.length<2)continue;
    const control=median(valid.map(c=>c["ret"+h]));
    events.push({...s,ret,control,excess:ret-control,controlNames:valid.map(c=>c.base)});
  }
  const c=coverage(events),by=[...grouped(events,r=>r.base).values()];
  const effect=by.map(g=>median(g.map(x=>x.excess)));
  const controlNames=new Set(events.flatMap(r=>r.controlNames)).size;
  return {...c,eligible:candidates.length,matched:matchedCount,controlNames,signalMedian:round(median(by.map(g=>median(g.map(x=>x.ret))))),controlMedian:round(median(by.map(g=>median(g.map(x=>x.control))))),excess:round(median(effect)),
    interval:c.names>=20&&c.weeks>=5&&controlNames>=20?interval(effect,median):null,
    insufficient:c.names<20||c.weeks<5||controlNames<20};
}
function analyze(rows,bucket,asOf){
  const out={id:bucket.id,label:bucket.label,concurrent:correlation(rows,"pricePct"),future:[],groups:[],matched:[]};
  for(const h of [30,60]){
    const mature=rows.filter(r=>r.end+h<=asOf),nonOverlap=nonOverlapping(mature,h);
    out.future.push({horizon:h,mature:mature.length,pending:rows.length-mature.length,...correlation(nonOverlap,"ret"+h)});
    out.matched.push({kind:"rising",horizon:h,...matched(rows,bucket,h,asOf)});
  }
  for(const h of [30,60])out.matched.push({kind:"stable",horizon:h,...matched(rows,bucket,h,asOf,"stable")});
  out.groups=groups.map(g=>({id:g.id,label:g.label,...Object.fromEntries([30,60].map(h=>["d"+h,cohort(nonOverlapping(rows.filter(r=>r.end+h<=asOf),h).filter(g.test),h)]))}));
  out.monthly=[...grouped(rows,r=>iso(r.end).slice(0,7)).entries()].sort((a,b)=>b[0].localeCompare(a[0])).slice(0,12).map(([month,rs])=>{
    const names=[...grouped(rs,r=>r.base).values()];
    return {month,names:names.length,pairs:rs.length,stockMedian:round(median(names.map(g=>median(g.map(r=>r.stockPct))))),priceMedian:round(median(names.map(g=>median(g.map(r=>r.pricePct)))))};
  });
  return out;
}
function buildStockValidation(history,printings,stockRows,asOf,panel={cards:[]}){
  const panelCards=Array.isArray(panel.cards)?panel.cards:[],panelKeys=new Set(panelCards.map(stockKey)),panelStart=dateNum(panel.startDate);
  const end=dateNum(asOf),status=!Number.isFinite(end)?"error":!Array.isArray(stockRows)?"stocks-unavailable":history.cardmarketMetric!=="TREND"?"trend-unavailable":"ok";
  const report={version:1,asOf,status,panel:{size:panelKeys.size,startDate:panel.startDate||null},populations:[]};
  if(status!=="ok"||!Number.isFinite(end))return report;
  const {stocks,pairs,exact}=buildPairs(history,printings,stockRows,asOf);
  const current=new Set(printings.map(stockKey));
  const usable=[...stocks].filter(([k])=>current.has(k));
  report.coverage={oneOrMore:usable.length,twoOrMore:usable.filter(([,d])=>[...d.values()].filter(Number.isSafeInteger).length>=2).length,
    alignedNames:new Set(pairs.map(r=>r.base)).size,alignedPairs:pairs.length,exactSeries:exact.size};
  const pDates=[...stocks].filter(([k])=>panelKeys.has(k)&&current.has(k)).map(([,d])=>[...d].filter(([date,n])=>date>=panelStart&&Number.isSafeInteger(n)));
  report.panel={...report.panel,active:[...panelKeys].filter(k=>current.has(k)).length,oneOrMore:pDates.filter(d=>d.length>=1).length,twoOrMore:pDates.filter(d=>d.length>=2).length};
  const sample=pairs.filter(r=>panelKeys.has(r.key)&&Number.isFinite(panelStart)&&r.start>=panelStart);
  for(const [id,rows] of [["all",pairs],["panel",sample]])report.populations.push({id,buckets:buckets.map(b=>analyze(rows.filter(r=>r.bucket===b.id),b,end))});
  return report;
}
module.exports={buildStockValidation,buildPairs,spearman,nonOverlapping,matched};
