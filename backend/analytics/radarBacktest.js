"use strict";
// Diagnostic rétrospectif indépendant. Les règles ne modifient ni les estimations,
// ni les alertes existantes. Aucune valeur de stock ou de change n'est imputée.
const fs=require("node:fs");
const {safeEntry}=require("./radarIdentity");
const {stockKey}=require("../marketStockStore");
const day=86400000;
const dayNum=s=>Date.parse(s)/day;
const iso=d=>new Date(d*day).toISOString().slice(0,10);
const norm=s=>String(s||"").trim().toLowerCase();
const base=s=>norm(s).replace(/\s*\(v\.?\s*\d+\)\s*$/i,"");
const round=x=>Number.isFinite(x)?Math.round(x*10)/10:null;
const median=xs=>{if(!xs.length)return null;xs=[...xs].sort((a,b)=>a-b);const i=Math.floor(xs.length/2);return xs.length%2?xs[i]:(xs[i-1]+xs[i])/2;};
const pct=(a,b)=>a>0&&b>0?(b/a-1)*100:null;
function series(rows){
  const m=new Map();
  for(const p of rows||[])if(/^\d{4}-\d{2}-\d{2}$/.test(p.date||"")&&Number.isFinite(+p.price)&&+p.price>0)m.set(dayNum(p.date),+p.price);
  return m;
}
function atBefore(s,d,tol=2){
  for(let i=0;i<=tol;i++)if(s.has(d-i))return {d:d-i,p:s.get(d-i)};
  return null;
}
function atAfter(s,d,tol=2){
  for(let i=0;i<=tol;i++)if(s.has(d+i))return {d:d+i,p:s.get(d+i)};
  return null;
}
function trend(s,d,n){
  const last=atBefore(s,d);
  if(!last)return null;
  const rows=[];
  for(let i=last.d-n+1;i<=last.d;i++)if(s.has(i))rows.push([i,s.get(i)]);
  if(rows.length<Math.max(5,Math.ceil(n*.6))||rows.at(-1)[0]-rows[0][0]<Math.floor((n-1)*.8))return null;
  const x0=rows[0][0], xs=rows.map(r=>r[0]-x0), ys=rows.map(r=>r[1]), count=xs.length;
  const x=xs.reduce((a,b)=>a+b,0)/count,y=ys.reduce((a,b)=>a+b,0)/count;
  let cov=0,variance=0;
  for(let i=0;i<count;i++){cov+=(xs[i]-x)*(ys[i]-y);variance+=(xs[i]-x)**2;}
  if(!variance)return null;
  const slope=cov/variance,start=y-slope*x;
  return start>0?slope*xs.at(-1)/start*100:null;
}
const RULES=[
  {id:"us-lead",label:"Hausse US avant Europe",test:x=>x.us30>=10&&x.us14>=0&&x.eu30<=5,needs:["us30","us14","eu30"]},
  {id:"both",label:"Hausse des deux marchés",test:x=>x.us30>=5&&x.eu30>=5,needs:["us30","eu30"]},
  {id:"eu",label:"Hausse Europe ≥ 15 % (30 j)",test:x=>x.eu30>=15,needs:["eu30"]},
  {id:"us-sustained",label:"Hausse US soutenue",test:x=>x.us30>=20&&x.us14>=5,needs:["us30","us14"]},
  {id:"us-1d",label:"Hausse US ≥ 15 % (1 j)",test:x=>x.us1>=15,needs:["us1"]},
  {id:"other-editions",label:"Hausse dans une autre édition",test:x=>x.otherEdition===true,needs:["otherEdition"]}
];
function features(c,d){
  const now=atBefore(c.eu,d), us=c.us;
  if(!now||now.p<5)return null;
  return {...c,now,us14:trend(us,d,14),us30:trend(us,d,30),eu30:trend(c.eu,d,30),
    us1:us.has(d)&&us.has(d-1)?pct(us.get(d-1),us.get(d)):null};
}
function seeded(){let seed=918273;return ()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};}
function stats(events){
  const names=new Map();
  for(const e of events){if(!names.has(e.name))names.set(e.name,[]);names.get(e.name).push(e.excess);}
  const byName=[...names.values()].map(median), n=events.length, rng=seeded();
  let interval=null;
  if(byName.length>=10){
    const sample=[];
    for(let i=0;i<500;i++)sample.push(median(Array.from({length:byName.length},()=>byName[Math.floor(rng()*byName.length)])));
    sample.sort((a,b)=>a-b);interval=[round(sample[12]),round(sample[487])];
  }
  return {events:n,printings:new Set(events.map(e=>e.key)).size,names:names.size,
    anchors:new Set(events.map(e=>e.date)).size,uniqueControls:new Set(events.flatMap(e=>e.controls)).size,
    signalMedian:round(median(events.map(e=>e.ret))),controlMedian:round(median(events.map(e=>e.control))),
    medianExcess:round(median(byName)),gain10Pct:n?round(events.filter(e=>e.ret>=10).length/n*100):null,
    controlGain10Pct:n?round(events.reduce((a,e)=>a+e.controlGain,0)/n*100):null,
    clusterInterval:interval,insufficient:names.size<10||new Set(events.map(e=>e.date)).size<3};
}
function backtest(history,{stockSummaries=null}={}){
  const unique=new Map(),products=new Map();
  const report={version:1,asOf:history.updatedAt?.slice(0,10)||null,source:history.cardmarketMetric,
    method:"Règles fixes, Trend EUR futur, seuil de départ 5 €, témoins même date/édition et prix entre ½ et 2×, 3 témoins minimum. Aucune optimisation sur cet échantillon.",
    limitations:["Univers suivi actuel et identités connues aujourd’hui (biais de sélection/survivance). Une langue fixe par impression (EN puis FR puis autres).", "Témoins choisis uniquement sur les données antérieures; rendements manquants exclus et dénominateurs affichés.", "Pas de frais, pas de prix NM/EX ni de volume vendu.", "Règles exploratoires distinctes du score Radar complet; pas de test exact des percentiles de momentum. Pas de taux USD/EUR historique : l’écart US/EU et le seuil EUR exact du signal US 1j ne sont pas testés; seuil EUR sur Trend européen.", "Intervalle bootstrap descriptif par nom de carte (500 tirages), conditionnel aux dates observées; mouvements de marché corrélés non neutralisés, pas de preuve prédictive.", "Les variantes anciennes non vérifiées et produits ambigus sont exclus."],
    stockCoverage:stockSummaries?{oneOrMore:stockSummaries.size,twoOrMore:[...stockSummaries.values()].filter(s=>s.observations>=2&&s.changeCount!==null).length}:null,results:[]};
  if(history.cardmarketMetric!=="TREND")return {...report,error:"Historique Trend non confirmé"};
  for(const [key,raw] of Object.entries(history.cards||{})){
    const r=safeEntry(raw,raw), id=r.mapping?.cardmarketProductId;
    if(!id||!r.cardmarket.length)continue;
    const k=stockKey(r),eu=series(r.cardmarket),us=series(r.tcg);
    if(!products.has(String(id)))products.set(String(id),new Set());
    products.get(String(id)).add(k);
    const previous=unique.get(k);
    const candidate={key:k,id:String(id),name:base(r.nomCarte),edition:norm(r.edition),lang:norm(r.langue),eu,us};
    // Keep an actual pair of series from the same language; no cross-product splicing.
    const order=x=>x.lang==="english"?"0":x.lang==="french"?"1":"2"+x.lang;
    if(!previous||order(candidate)<order(previous))unique.set(k,candidate);
  }
  const cards=[...unique.values()].filter(c=>products.get(c.id).size===1);
  report.printings=cards.length;
  let first=Infinity,last=-Infinity;
  for(const c of cards)for(const d of c.eu.keys()){if(d<first)first=d;if(d>last)last=d;}
  if(!Number.isFinite(first)||!Number.isFinite(last))return {...report,error:"Pas d’historique exploitable"};
  // Fixed trailing window of up to 365 days for bounded runtime. Earlier data may initialize trends.
  first=Math.max(first,last-364);
  report.start=iso(first);report.end=iso(last);
  const horizons=[14,30,60], accum=new Map();
  for(const rule of RULES)for(const h of horizons)accum.set(rule.id+":"+h,{rule,h,events:[],lastSignal:new Map(),eligible:0,matched:0});
  for(let d=first;d<=last-14;d++){
    const weekly=(d-first)%7===0;
    const featuresNow=cards.map(c=>features(c,d)).filter(Boolean);
    const rising=new Map(), observedEditions=new Map();
    for(const c of featuresNow)if(c.eu30!==null){
      if(!observedEditions.has(c.name))observedEditions.set(c.name,new Set());
      observedEditions.get(c.name).add(c.edition);
    }
    for(const c of featuresNow)if(c.eu30!==null&&c.eu30>=10){
      if(!rising.has(c.name))rising.set(c.name,new Set());rising.get(c.name).add(c.edition);
    }
    for(const c of featuresNow)c.otherEdition=c.eu30===null||![...(observedEditions.get(c.name)||[])].some(e=>e!==c.edition)?null:[...(rising.get(c.name)||[])].some(e=>e!==c.edition);
    const editions=new Map();
    for(const c of featuresNow){if(!editions.has(c.edition))editions.set(c.edition,[]);editions.get(c.edition).push(c);}
    for(const rule of RULES){
      if(!weekly&&rule.id!=="us-1d")continue;
      const available=c=>rule.needs.every(k=>c[k]!==null&&c[k]!==undefined);
      for(const h of horizons){
        if(d+h>last)continue;
        const a=accum.get(rule.id+":"+h);
        for(const c of featuresNow){
          if(!available(c)||!rule.test(c)||d-(a.lastSignal.get(c.key)??-Infinity)<h+2)continue;
          a.eligible++;a.lastSignal.set(c.key,d);
          // Match before looking at outcomes. Nearest prices, maximum 5 other names.
          const near=(editions.get(c.edition)||[]).filter(o=>o.name!==c.name&&available(o)&&!rule.test(o)&&o.now.p>=c.now.p/2&&o.now.p<=c.now.p*2)
            .sort((x,y)=>Math.abs(Math.log(x.now.p/c.now.p))-Math.abs(Math.log(y.now.p/c.now.p))||x.key.localeCompare(y.key));
          const controls=[], seen=new Set();
          for(const o of near){if(seen.has(o.name))continue;seen.add(o.name);controls.push(o);if(controls.length===5)break;}
          if(controls.length<3)continue;
          a.matched++;
          const future=atAfter(c.eu,d+h);
          const observed=controls.map(o=>({key:o.key,ret:pct(o.now.p,atAfter(o.eu,d+h)?.p)})).filter(o=>o.ret!==null);
          if(!future||observed.length<3)continue;
          const ret=pct(c.now.p,future.p),control=median(observed.map(o=>o.ret));
          a.events.push({name:c.name,key:c.key,date:d,ret,control,excess:ret-control,controls:observed.map(o=>o.key),controlGain:observed.filter(o=>o.ret>=10).length/observed.length});
        }
      }
    }
  }
  report.results=[...accum.values()].map(a=>({id:a.rule.id,signal:a.rule.label,horizon:a.h,eligible:a.eligible,matched:a.matched,...stats(a.events)}));
  return report;
}
module.exports={backtest,trend,series,atBefore,atAfter,stats,RULES};
if(require.main===module){
  const [input,output]=process.argv.slice(2);
  if(!input||!output)throw Error("Usage: node radarBacktest.js historique.json resultat.json");
  fs.writeFileSync(output,JSON.stringify(backtest(JSON.parse(fs.readFileSync(input,"utf8"))),null,2));
}
