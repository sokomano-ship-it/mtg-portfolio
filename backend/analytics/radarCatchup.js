"use strict";
// Independent, read-only diagnostic of cross-market catch-up.
// All features and FX are dated; price-engine and existing radar scores are untouched.
const fs=require("node:fs");
const {safeEntry}=require("./radarIdentity");
const {stockKey}=require("../marketStockStore");
const {series,trend,atBefore,atAfter,stats}=require("./radarBacktest");
const DAY=86400000, HORIZONS=[14,30,60];
const day=s=>Date.parse(s)/DAY, iso=d=>new Date(d*DAY).toISOString().slice(0,10);
const norm=s=>String(s||"").trim().toLowerCase().normalize("NFC").replace(/[’‘`]/g,"'").replace(/\s+/g," ");
const base=s=>norm(s).replace(/\s*\(v\.?\s*\d+\)\s*$/i,"");
const median=v=>{const a=[...v].sort((a,b)=>a-b);return a.length?(a[Math.floor((a.length-1)/2)]+a[Math.floor(a.length/2)])/2:null;};
const round=(x,n=1)=>Number.isFinite(x)?Number(x.toFixed(n)):null;
const pct=(a,b)=>a>0&&b>0?100*(b/a-1):null;
const editionKey=r=>JSON.parse(stockKey(r))[1];
const editionBlock=e=>/^urza's (saga|legacy|destiny)$/.test(e)?"bloc urza":
  ["tempest","stronghold","exodus"].includes(e)?"bloc tempest":
  ["mirage","visions","weatherlight"].includes(e)?"bloc mirage":
  ["ice age","alliances","coldsnap"].includes(e)?"bloc ice age":null;
const RULE={minEur:5,minPremium:40,minUS30:10,minUS14:0,maxEU30:5,priceFactor:2,gapTolerance:20};
function fxMap(data){
  if(data?.base!=="USD"||!data.rates||typeof data.rates!=="object")throw Error("Historique USD/EUR indisponible");
  const map=new Map();
  for(const [d,row] of Object.entries(data.rates)){
    const value=row?.EUR;
    if(/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(day(d))&&typeof value==="number"&&Number.isFinite(value)&&value>0)map.set(day(d),value);
  }
  if(!map.size)throw Error("Aucun taux USD/EUR historique");
  return map;
}
function fxBefore(map,d){
  // Last published business-day fixing, no use of future data or current rate for the past.
  for(let i=0;i<5;i++)if(map.has(d-i))return {d:d-i,rate:map.get(d-i)};
  return null;
}
async function fetchFxHistory(asOf,fetcher=globalThis.fetch){
  const end=day(asOf);
  if(!Number.isFinite(end))throw Error("Date de diagnostic invalide");
  const url="https://api.frankfurter.dev/v1/"+iso(end-369)+".."+asOf+"?base=USD&symbols=EUR";
  const response=await fetcher(url,{signal:AbortSignal.timeout(20000),headers:{Accept:"application/json"}});
  if(!response.ok)throw Error("Historique FX HTTP "+response.status);
  const data=await response.json();fxMap(data);return data;
}
function buildUniverse(history){
  const candidates=new Map(),cmOwners=new Map(),usOwners=new Map();
  for(const raw of Object.values(history.cards||{})){
    if(!raw?.nomCarte||!raw.edition)continue;
    const r=safeEntry(raw,raw),k=stockKey(r),cm=String(r.mapping?.cardmarketProductId||""),usId=String(r.mapping?.tcgplayerProductId||"");
    // All identifiable products (including unilateral quotes) contribute to ambiguity audit.
    for(const [id,index] of [[cm,cmOwners],[usId,usOwners]]){
      if(!id)continue;if(!index.has(id))index.set(id,new Set());index.get(id).add(k);
    }
    const eu=series(r.cardmarket),us=series(r.tcg);
    if(!cm||!usId||!eu.size||!us.size)continue;
    const lang=norm(r.langue),order=lang==="english"?"0":lang==="french"?"1":"2"+lang;
    const c={key:k,card:r.nomCarte,name:base(r.nomCarte),edition:r.edition,ed:editionKey(r),lang:r.langue,order,cm,usId,eu,us};
    if(!candidates.has(k))candidates.set(k,[]);
    candidates.get(k).push(c);
  }
  const exact=[],unavailable=new Map();
  for(const [k,list] of candidates){
    // Refuse conflicting products even across languages of one printing.
    if(new Set(list.map(c=>c.cm+"||"+c.usId)).size!==1||list.some(c=>cmOwners.get(c.cm).size!==1||usOwners.get(c.usId).size!==1)){
      unavailable.set(k,"Produits US/EU partagés ou contradictoires entre impressions.");continue;
    }
    exact.push(list.sort((a,b)=>a.order.localeCompare(b.order))[0]);
  }
  return {exact,unavailable};
}
function marketAt(c,d,fx){
  const eu=atBefore(c.eu,d), us=atBefore(c.us,d), fixing=fxBefore(fx,d);
  if(!eu||!us||!fixing)return null;
  const usd=us.p, eur=usd*fixing.rate;
  return {eu:eu.p,us:eur,usd,premium:pct(eu.p,eur),euDate:iso(eu.d),usDate:iso(us.d),fxDate:iso(fixing.d),fx:fixing.rate};
}
function features(c,d,fx){
  const m=marketAt(c,d,fx);
  if(!m)return null;
  return {...m,c,us30:trend(c.us,d,30),us14:trend(c.us,d,14),eu30:trend(c.eu,d,30)};
}
function available(x){return x&&[x.us30,x.us14,x.eu30,x.premium].every(Number.isFinite);}
function qualifies(x){
  return available(x)&&x.eu>=RULE.minEur&&x.premium>=RULE.minPremium&&x.us30>=RULE.minUS30&&x.us14>=RULE.minUS14&&x.eu30<=RULE.maxEU30;
}
function outcome(x,d,h,fx){
  const target=atAfter(x.c.eu,d+h);
  if(!target)return null;
  const ret=pct(x.eu,target.p);
  const u=atAfter(x.c.us,d+h), fixing=u?fxBefore(fx,Math.max(target.d,u.d)):null;
  const futureGap=u&&fixing?pct(target.p,u.p*fixing.rate):null;
  return {ret,futureGap};
}
function buildEvents(cards,fx,start,end){
  const events=new Map(HORIZONS.map(h=>[h,[]])),seen=new Map(HORIZONS.map(h=>[h,new Map()]));
  for(let d=start;d<=end-14;d+=7){
    const rows=cards.map(c=>features(c,d,fx)).filter(x=>available(x)&&x.eu>=RULE.minEur);
    const byEd=new Map();
    for(const x of rows){if(!byEd.has(x.c.ed))byEd.set(x.c.ed,[]);byEd.get(x.c.ed).push(x);}
    for(const x of rows){
      if(!qualifies(x))continue;
      // Matching only contemporaneous features; never select witnesses on later prices.
      const peers=(byEd.get(x.c.ed)||[]).filter(o=>o.c.name!==x.c.name&&!qualifies(o)&&o.eu>=x.eu/RULE.priceFactor&&o.eu<=x.eu*RULE.priceFactor)
        .sort((a,b)=>Math.abs(Math.log(a.eu/x.eu))-Math.abs(Math.log(b.eu/x.eu))||a.c.key.localeCompare(b.c.key));
      const controls=[],names=new Set();
      for(const o of peers){if(names.has(o.c.name))continue;names.add(o.c.name);controls.push(o);if(controls.length===5)break;}
      for(const h of HORIZONS){
        // Full possible +2 day outcome window must be mature at the cutoff.
        if(d+h+2>end||d-(seen.get(h).get(x.c.key)??-Infinity)<h+2)continue;
        seen.get(h).set(x.c.key,d);
        if(controls.length<3)continue;
        const future=outcome(x,d,h,fx);
        if(!future)continue;
        const matched=controls.map(o=>({name:o.c.name,key:o.c.key,ret:outcome(o,d,h,fx)?.ret})).filter(o=>Number.isFinite(o.ret));
        if(matched.length<3)continue;
        events.get(h).push({name:x.c.name,key:x.c.key,edition:x.c.ed,cardLabel:x.c.card,editionLabel:x.c.edition,date:d,price:x.eu,premium:x.premium,ret:future.ret,
          witnesses:matched,futureGap:future.futureGap});
      }
    }
  }
  return events;
}
// Exact two-sided sign test on median paired excess per group; descriptive because the
// group medians share market shocks and tests/cohorts are not preregistered.
function signTest(values){
  const positive=values.filter(x=>x>1e-10).length,negative=values.filter(x=>x< -1e-10).length,n=positive+negative;
  if(!n)return {positive,negative,p:null};
  // compute probability in log space, stable even when there are many names.
  let logp=-n*Math.log(2), terms=[logp];
  for(let k=1;k<=Math.min(positive,negative);k++){logp+=Math.log(n-k+1)-Math.log(k);terms.push(logp);}
  const largest=Math.max(...terms);
  return {positive,negative,p:Math.min(1,2*Math.exp(largest)*terms.reduce((s,x)=>s+Math.exp(x-largest),0))};
}
function clusterSigns(events,group){
  const map=new Map();
  for(const e of events){const key=group(e);if(!map.has(key))map.set(key,[]);map.get(key).push(e.excess);}
  return signTest([...map.values()].map(median));
}
function matchedEvents(events,excludedName){
  const out=[];
  for(const e of events){
    if(e.name===excludedName)continue;
    const witnesses=e.witnesses.filter(w=>w.name!==excludedName);
    if(witnesses.length<3)continue;
    const control=median(witnesses.map(w=>w.ret));
    out.push({...e,control,excess:e.ret-control,controls:witnesses.map(w=>w.key),controlGain:witnesses.filter(w=>w.ret>=10).length/witnesses.length});
  }
  return out;
}
function summarise(events,h,start){
  const s=stats(events);
  const closure=events.filter(e=>Number.isFinite(e.futureGap));
  const sign=clusterSigns(events,e=>e.name),blocks=clusterSigns(events,e=>Math.floor((e.date-start)/h));
  return {...s,clusterInterval:s.insufficient?null:s.clusterInterval,pairedSigns:{...sign,p:s.insufficient?null:sign.p},blockSigns:blocks,
    positiveClosureCount:closure.filter(e=>e.futureGap<e.premium&&e.ret>0).length,
    closureN:closure.length,medianGap:round(median(events.map(e=>e.premium)))};
}
function ownSummary(c,d,fx,start){
  const m=features(c,d,fx);if(!m)return null;
  const prior=[];
  for(let i=start;i<d;i++){const val=marketAt(c,i,fx);if(val)prior.push(val.premium);}
  const priorMedian=prior.length>=30?median(prior):null;
  const percentile=prior.length>=30?100*prior.filter(n=>n<=m.premium).length/prior.length:null;
  const scenario=priorMedian!==null&&priorMedian>-100?m.us/(1+priorMedian/100):null;
  return {eu:round(m.eu,2),us:round(m.us,2),usd:round(m.usd,2),premium:round(m.premium),euDate:m.euDate,usDate:m.usDate,fxDate:m.fxDate,
    usdEur:m.fx,us30:round(m.us30,2),us14:round(m.us14,2),eu30:round(m.eu30,2),eligible:qualifies(m),
    // Threshold pass/fail based on unrounded estimates; displayed values can round to threshold.
    conditions:[["Prix Europe ≥ 5 €",m.eu>=5],["Prime US ≥ 40 %",m.premium>=40],["US 30 j ≥ 10 %",Number.isFinite(m.us30)?m.us30>=10:null],["US 14 j ≥ 0 %",Number.isFinite(m.us14)?m.us14>=0:null],["Europe 30 j ≤ 5 %",Number.isFinite(m.eu30)?m.eu30<=5:null]],
    ownDays:prior.length,ownMedian:round(priorMedian),ownPercentile:round(percentile),scenarioPrice:round(scenario,2),scenarioPct:scenario===null?null:round(pct(m.eu,scenario)),
    // unrounded only for cohort membership; omit from published report
    raw:m};
}
function ownEpisodes(c,fx,start,end){
  return HORIZONS.map(h=>{
    let last=-Infinity;const events=[];
    for(let d=start;d+h+2<=end;d++){
      if(d-last<h+2)continue;
      const x=features(c,d,fx);if(!qualifies(x))continue;
      last=d;
      const result=outcome(x,d,h,fx);
      if(result)events.push({date:iso(d),returnPct:round(result.ret),premium:round(x.premium)});
    }
    return {horizon:h,events:events.length,median:round(median(events.map(e=>e.returnPct))),last:events.at(-1)||null};
  });
}
function buildCatchupReport(history,fxData,{asOf,printings=[],stockSummaries=null}={}){
  if(history.cardmarketMetric!=="TREND")throw Error("Historique Trend non confirmé");
  const fx=fxMap(fxData);
  asOf=asOf||history.updatedAt?.slice(0,10);
  const end=day(asOf);
  if(!Number.isFinite(end)||!fxBefore(fx,end))throw Error("Taux USD/EUR récent indisponible");
  const {exact,unavailable}=buildUniverse(history);
  let oldest=Infinity;
  for(const c of exact)for(const d of c.eu.keys())if(d<oldest)oldest=d;
  const firstFx=Math.min(...fx.keys());
  const start=Math.max(end-364,oldest,firstFx);
  if(!Number.isFinite(start)||start>end)throw Error("Historique comparable indisponible");
  const events=buildEvents(exact,fx,start,end),cards=Object.create(null);
  const stockFor=key=>stockSummaries===null?null:(stockSummaries.get(key)||null);
  for(const r of [...printings,...Object.values(history.cards||{})]){
    if(!r?.nomCarte||!r.edition)continue;
    const key=stockKey(r);
    if(!cards[key])cards[key]={name:r.nomCarte,edition:r.edition,stock:stockFor(key),
      reason:unavailable.get(key)||"Deux historiques récents et une identité de produit propre sont nécessaires."};
  }
  const summaryCache=new Map();
  // Cache on the actual event IDs AND excluded controls. No repeated costly bootstrap
  // for identical cohorts across language/printing selections.
  function aggregate(list,h,name){
    const sub=matchedEvents(list,name);
    const cacheKey=JSON.stringify([h,sub.map(e=>[e.key,e.date,e.controls])]);
    if(!summaryCache.has(cacheKey))summaryCache.set(cacheKey,summarise(sub,h,start));
    return summaryCache.get(cacheKey);
  }
  let qualified=0;
  for(const c of exact){
    const m=ownSummary(c,end,fx,start);if(!m)continue;
    const {raw,...current}=m;
    const entry={name:c.card,edition:c.edition,language:c.lang,cardmarketProductId:c.cm,stock:stockFor(c.key),current};
    if(current.eligible){
      qualified++;
      const closePrice=e=>e.price>=raw.eu/RULE.priceFactor&&e.price<=raw.eu*RULE.priceFactor;
      const closeGap=e=>Math.abs(e.premium-raw.premium)<=RULE.gapTolerance;
      const block=editionBlock(c.ed);
      const cohorts=[["global",()=>true],["close",e=>closePrice(e)&&closeGap(e)],["price",closePrice],["gap",closeGap],["edition",e=>e.edition===c.ed]];
      if(block)cohorts.push(["block",e=>editionBlock(e.edition)===block]);
      entry.block=block;
      entry.ownEpisodes=ownEpisodes(c,fx,start,end);
      entry.cohorts=Object.fromEntries(cohorts.map(([label,filter])=>[label,HORIZONS.map(h=>({horizon:h,...aggregate(events.get(h).filter(filter),h,c.name)}))]));
      const distance=e=>Math.abs(Math.log2(e.price/raw.eu))+Math.abs(e.premium-raw.premium)/RULE.gapTolerance;
      entry.closest30=matchedEvents(events.get(30).filter(e=>closePrice(e)&&closeGap(e)),c.name)
        .sort((a,b)=>distance(a)-distance(b)||a.key.localeCompare(b.key)||a.date-b.date).slice(0,8)
        .map(e=>({name:e.cardLabel,edition:e.editionLabel,date:iso(e.date),price:round(e.price,2),premium:round(e.premium),returnPct:round(e.ret),controlPct:round(e.control)}));
      // Broad cohort alone never labels the individual as supported.
      const close30=entry.cohorts.close.find(x=>x.horizon===30),close60=entry.cohorts.close.find(x=>x.horizon===60);
      const usable=[close30,close60].filter(x=>!x.insufficient);
      const positive=usable.some(x=>x.clusterInterval?.[0]>0),negative=usable.some(x=>x.clusterInterval?.[1]<0);
      entry.reading=!usable.length?"insufficient":
        positive&&!negative?"positive_exploratory":negative&&!positive?"negative_exploratory":"not_demonstrated";
    }
    cards[c.key]=entry;
  }
  return {version:1,asOf,start:iso(start),end:asOf,printings:exact.length,qualified,stockStatus:stockSummaries===null?"unavailable":"available",rule:RULE,
    limitations:["Résultats rétrospectifs conditionnés au périmètre suivi aujourd’hui, pas une validation hors échantillon ni une probabilité personnelle.",
      "Témoins de même édition, même date et prix initial entre ½ et 2× ; jusqu’à cinq noms distincts, minimum trois. Le nom de la carte choisie est exclu des signaux et témoins.",
      "Signaux échantillonnés chaque semaine, sans répétition d’une impression avant horizon + 2 j. Trend futur à la date cible ou dans les deux jours suivants.",
      "Taux historiques USD/EUR Frankfurter ; dernier taux publié au plus quatre jours avant la date. Prix US/EU au plus deux jours avant la date. Aucune conversion rétroactive au taux courant.",
      "Une seule langue représentative par impression (EN puis FR puis autres). Produits partagés entre impressions et identités de variantes non vérifiées exclus.",
      "IC 95 % bootstrap descriptif (500 tirages par nom), test des signes bilatéral par nom; les chocs communs, la sélection des seuils et les horizons multiples empêchent de conclure à une significativité confirmatoire. Pas de test des signes affiché si moins de dix noms ou trois dates.",
      "Rattrapage observé = hausse Europe ET diminution de l'écart US/EU ; une baisse US seule ne compte pas.",
      "Le scénario de retour à la médiane suppose un prix US constant. Il ne concerne ni les grades NM/EX, ni les frais, ni les ventes. Aucun score n’est modifié."],cards};
}
module.exports={buildCatchupReport,fetchFxHistory,fxMap,fxBefore,marketAt,features,qualifies,buildUniverse,buildEvents,matchedEvents,signTest,ownSummary,ownEpisodes,summarise};
if(require.main===module){
  const [history,fx,output,asOf]=process.argv.slice(2);
  if(!history||!fx||!output)throw Error("Usage: node radarCatchup.js historique.json taux.json resultat.json [date ISO]");
  fs.writeFileSync(output,JSON.stringify(buildCatchupReport(JSON.parse(fs.readFileSync(history)),JSON.parse(fs.readFileSync(fx)),{asOf}),null,0));
}
