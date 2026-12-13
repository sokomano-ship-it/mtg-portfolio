/* Independent descriptive stock/price analysis. No pricing-engine imports or writes. */
(function (root, factory) {
  "use strict";
  const model = factory();
  if (typeof module === "object" && module.exports) module.exports = model;
  else root.RelativeValuation = model;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";
  const DAY = 86400000;
  const MIN_SAMPLE = 10;
  const POWER = new Set(["black lotus","ancestral recall","time walk","timetwister","mox pearl","mox sapphire","mox jet","mox ruby","mox emerald"]);
  const norm = v => String(v ?? "").trim().toLowerCase().normalize("NFC").replace(/[’‘`]/g,"'").replace(/\s+/g," ");
  const editionKey = v => ({"fbb":"foreign black bordered","foreign black border":"foreign black bordered","fwb":"foreign white bordered","foreign white border":"foreign white bordered"})[norm(v)] || norm(v);
  const langKey = v => ({"en":"english","fr":"french","it":"italian","de":"german","es":"spanish","anglais":"english","français":"french","italien":"italian","allemand":"german"})[norm(v)] || norm(v);
  const stockKey = c => JSON.stringify([norm(c.nomCarte),editionKey(c.edition)]);
  const priceKey = c => JSON.stringify([stockKey(c),langKey(c.langue)]);
  const isItalian = c => /\bitalian\b|\bitalien(ne)?\b|rinascimento/.test(editionKey(c.edition));
  const positive = n => Number.isFinite(Number(n)) && Number(n)>0 ? Number(n) : null;
  function dateOnly(v) {
    const s = String(v ?? "").slice(0,10);
    return /^\d{4}-\d{2}-\d{2}$/.test(s) && Number.isFinite(Date.parse(s)) && new Date(s).toISOString().slice(0,10)===s ? s : "";
  }
  function age(date, today) {
    const a=dateOnly(date), b=dateOnly(today);
    return a&&b ? (Date.parse(b)-Date.parse(a))/DAY : Infinity;
  }
  const parisToday = () => new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Paris"}).format(new Date());
  function recent(date,today,maxAge) { const a=age(date,today); return a>=0 && a<=maxAge; }
  function groupBy(rows,key) {
    const m=new Map(); for(const r of rows){const k=key(r); if(!m.has(k))m.set(k,[]);m.get(k).push(r);} return m;
  }
  function median(values) {
    if(!values.length)return null;
    const a=[...values].sort((x,y)=>x-y), i=Math.floor(a.length/2);
    return a.length%2?a[i]:(a[i-1]+a[i])/2;
  }
  function rank(values) {
    const s=values.map((v,i)=>({v,i})).sort((a,b)=>a.v-b.v), result=[];
    for(let i=0;i<s.length;){let j=i+1;while(j<s.length&&s[j].v===s[i].v)j++;
      for(let k=i;k<j;k++)result[s[k].i]=(i+j-1)/2; i=j;}
    return result;
  }
  function correlation(a,b) {
    const ma=medianMean(a), mb=medianMean(b);
    let cov=0,va=0,vb=0;
    for(let i=0;i<a.length;i++){const x=a[i]-ma,y=b[i]-mb;cov+=x*y;va+=x*x;vb+=y*y;}
    return va&&vb?cov/Math.sqrt(va*vb):0;
  }
  const medianMean = a => a.reduce((s,v)=>s+v,0)/a.length;
  function directTrend(c) {
    return c.cardmarketId && c.usesExternalReference!==true &&
      c.marketReferenceType==="same_printing_market" &&
      c.marketReferenceRole!=="evolution_only" &&
      (!c.referenceEdition || editionKey(c.referenceEdition)===editionKey(c.edition)) &&
      (!c.referenceName || norm(c.referenceName)===norm(c.nomCarte)) ? positive(c.trendPrice) : null;
  }
  function selectedLanguage(c, requested) { return langKey(c.langue)===langKey(requested); }
  function validStock(s) {
    return norm(s.nomCarte)&&editionKey(s.edition)&&dateOnly(s.observationDate)&&
      typeof s.availableCount==="number"&&Number.isSafeInteger(s.availableCount)&&s.availableCount>=0;
  }
  const PERIOD_EDITIONS=new Set([
    "unlimited","arabian nights","antiquities","revised","legends","the dark","fallen empires",
    "foreign black bordered","foreign white bordered","fourth edition","ice age","chronicles",
    "renaissance","homelands","alliances","mirage","visions","fifth edition","weatherlight",
    "tempest","stronghold","exodus","urza's saga","urza's legacy","sixth edition","urza's destiny",
    "legends italian","the dark italian","rinascimento","portal","portal second age","portal three kingdoms",
    "unglued","anthologies","collector's edition","international collector's edition","summer magic",
    "fourth edition black border","chronicles japanese","renaissance french","renaissance german",
    "renaissance italian"
  ]);
  function excluded(c,includeItalian) {
    return !PERIOD_EDITIONS.has(editionKey(c.edition)) || POWER.has(norm(c.nomCarte)) ||
      (!includeItalian&&isItalian(c));
  }
  function isOwned(c) { return c.owned===true||Number(c.quantityOwned)>0; }
  function trackedUniverse(input) {
    const published=(input.watchlist||[]).filter(c=>c.nomCarte&&c.edition&&c.langue);
    // Watchlist = owned collection + followed cards; when the live tracked list is
    // available it is authoritative for non-owned entries (including recent additions).
    if(!Array.isArray(input.trackedCards))return published;
    const live=input.trackedCards.filter(c=>c.nomCarte&&c.edition&&c.langue);
    const tracking=new Set(live.map(priceKey));
    const active=published.filter(c=>isOwned(c)||tracking.has(priceKey(c)));
    const existing=new Set(active.map(priceKey));
    return [...active,...live.filter(c=>!existing.has(priceKey(c)))];
  }
  function latestObservation(rows,grade,pivot,maxAge) {
    return rows.filter(r=>norm(r.condition)===norm(grade)&&positive(r.observedMinPrice)&&
      recent(r.observationDate,pivot,maxAge))
      .sort((a,b)=>dateOnly(b.observationDate).localeCompare(dateOnly(a.observationDate))||
        Number(a.observedMinPrice)-Number(b.observedMinPrice))[0];
  }
  function ageConfidence(days) {
    if(days<=90)return {label:"Récent (≤ 90 j)",factor:1};
    if(days<=180)return {label:"90–180 j",factor:.8};
    if(days<=270)return {label:"Ancien · 181–270 j",factor:.5};
    return {label:"Très ancien · > 270 j",factor:.25};
  }
  function chooseTrend(rows,generatedAt,today,sharedIds) {
    if(!recent(generatedAt,today,14))return null;
    const candidates=rows.filter(c=>directTrend(c)&&!sharedIds.has(String(c.cardmarketId)));
    const ids=new Set(candidates.map(c=>String(c.cardmarketId)));
    const prices=new Set(candidates.map(c=>directTrend(c)));
    if(ids.size!==1||prices.size!==1)return null;
    const c=candidates[0];
    return {price:directTrend(c),priceDate:dateOnly(generatedAt),priceLabel:"Trend Cardmarket (édition propre)",card:c,langue:"Toutes"};
  }
  function chooseLanguage(rows,stock,requested) {
    if(requested!=="auto")return requested;
    const langs=[...new Map(rows.filter(c=>c.langue).map(c=>[langKey(c.langue),c.langue])).values()];
    if(!langs.length)return null;
    return langs.find(l=>langKey(l)===langKey(stock.langue))||
      langs.find(l=>langKey(l)==="english")||langs.find(l=>langKey(l)==="french")||
      langs.sort((a,b)=>langKey(a).localeCompare(langKey(b)))[0];
  }
  function ownEstimateEvidence(c,obs,sharedIds) {
    // Ordinary own-printing estimate can be used as published, even without
    // a manual entry. For indirect/no-market anchors require a real observation
    // of this exact grade/language, never the naked proxy.
    return (directTrend(c)!==null&&!sharedIds.has(String(c.cardmarketId)))||Boolean(obs);
  }
  function prepareHistorical(input,allCards) {
    // One index keyed by card ID/printing language, no re-pricing.
    const ids=new Map(), watched=new Set(allCards.map(priceKey));
    for(const c of allCards)if(c.id!==undefined&&c.id!==null)ids.set(String(c.id),priceKey(c));
    const history=new Map();
    function insert(k,h) {
      if(!k||!dateOnly(h.date)||!h.estimatedByCondition||typeof h.estimatedByCondition!=="object")return;
      if(!history.has(k))history.set(k,[]);
      history.get(k).push(h);
    }
    for(const h of input.estimatedHistory||[])insert(ids.get(String(h.cardId)),h);
    for(const h of input.trackedHistory||[]){
      const k=h.nomCarte&&h.edition&&h.langue?priceKey(h):ids.get(String(h.trackedId));
      if(watched.has(k))insert(k,h);
    }
    return history;
  }
  function chooseHistorical(matches,grade,stock,history,language,obs,sharedIds) {
    const first=matches[0];if(!first)return null;
    // Same grade, exact printing/language; last date on/before stock, max 30 d.
    const candidates=(history.get(priceKey(first))||[]).filter(h=>
      recent(h.date,stock.observationDate,30)&&positive(h.estimatedByCondition?.[grade]));
    if(!candidates.length)return null;
    const latest=candidates.reduce((d,h)=>h.date>d?h.date:d,"");
    const values=new Set(candidates.filter(h=>h.date===latest).map(h=>positive(h.estimatedByCondition[grade])));
    if(values.size!==1||!matches.some(c=>ownEstimateEvidence(c,obs,sharedIds)))return null;
    return {price:[...values][0],priceDate:dateOnly(latest),priceLabel:grade+" · estimation historique publiée",
      card:first,langue:language,evidenceDate:obs?dateOnly(obs.observationDate):null};
  }
  function chooseGrade(rows,obsRows,stock,generatedAt,options,history,sharedIds) {
    const {today,mode,timing}=options;
    const grade=mode.startsWith("NM")?"NM":"EX";
    const language=chooseLanguage(rows,stock,options.language);
    if(!language)return null;
    const matches=rows.filter(r=>selectedLanguage(r,language));
    if(!matches.length)return null;
    const meta=matches.find(isOwned)||matches[0];
    const historical=timing==="atStock";
    const pivot=historical?stock.observationDate:today;
    // Offers are dated separately. For the historical mode, no look-ahead.
    const observations=obsRows.filter(r=>selectedLanguage(r,language));
    const recentOffer=latestObservation(observations,grade,pivot,historical?30:180);
    const evidence=latestObservation(observations,grade,pivot,365);
    if(mode.endsWith("Observed")){
      if(!recentOffer)return null;
      return {price:positive(recentOffer.observedMinPrice),priceDate:dateOnly(recentOffer.observationDate),
        priceLabel:grade+" · offre minimale observée",card:meta,langue:language,evidenceDate:dateOnly(recentOffer.observationDate)};
    }
    if(historical)return chooseHistorical(matches,grade,stock,history,language,evidence,sharedIds);
    if(!recent(generatedAt,today,14))return null;
    const estimates=matches.filter(c=>positive(c.estimatedByCondition?.[grade])&&ownEstimateEvidence(c,evidence,sharedIds));
    const values=new Set(estimates.map(c=>positive(c.estimatedByCondition[grade])));
    if(values.size!==1)return null;
    const c=estimates.find(isOwned)||estimates[0];
    return {price:[...values][0],priceDate:dateOnly(generatedAt),
      priceLabel:grade+" · estimation publiée"+(!directTrend(c)?" (observation propre, référence indirecte ou manuelle)":""),
      card:c,langue:language,evidenceDate:evidence?dateOnly(evidence.observationDate):null};
  }
  function prepare(input, overrides={}) {
    const opts={today:parisToday(),maxAge:365,mode:"NMEstimated",language:"auto",timing:"current",includeItalian:false,...overrides};
    const {today,maxAge,mode,includeItalian,timing}=opts;
    const stocks=groupBy((input.stocks||[]).filter(validStock),stockKey);
    const allCards=trackedUniverse(input);
    const cards=groupBy(allCards,stockKey);
    const history=timing==="atStock"&&mode.endsWith("Estimated")?prepareHistorical(input,allCards):new Map();
    const directById=groupBy(allCards.filter(c=>directTrend(c)),c=>String(c.cardmarketId));
    const sharedIds=new Set([...directById].filter(([,a])=>new Set(a.map(stockKey)).size>1).map(([id])=>id));
    const obs=groupBy((input.observations||[]).filter(o=>o.nomCarte&&o.edition),stockKey);
    const rows=[], skipped={excluded:0,outsideUniverse:0,stale:0,missingPrice:0,conflict:0};
    for(const [key,stockHistory] of stocks){
      const valid=stockHistory.filter(s=>age(s.observationDate,today)>=0).sort((a,b)=>b.observationDate.localeCompare(a.observationDate));
      if(!valid.length){skipped.stale++;continue;}
      const stock=valid[0];
      if(excluded(stock,includeItalian)){skipped.excluded++;continue;}
      const matches=cards.get(key)||[];
      if(!matches.length){skipped.outsideUniverse++;continue;}
      if(!recent(stock.observationDate,today,maxAge)){skipped.stale++;continue;}
      if(new Set(valid.filter(s=>s.observationDate===stock.observationDate).map(s=>s.availableCount)).size>1){skipped.conflict++;continue;}
      const p=mode==="trend"?(timing==="current"?chooseTrend(matches,input.generatedAt,today,sharedIds):null):
        chooseGrade(matches,obs.get(key)||[],stock,input.generatedAt,opts,history,sharedIds);
      if(!p){skipped.missingPrice++;continue;}
      const previous=valid.find(s=>s.observationDate<stock.observationDate);
      const owned=matches.some(isOwned);
      const image=String(p.card.imageUrl||"");
      const stockAge=age(stock.observationDate,today);
      // Reference curves remain by edition AND exact price language. Historical
      // comparisons are also restricted to the same calendar semester.
      const semester=stock.observationDate.slice(0,4)+" S"+(Number(stock.observationDate.slice(5,7))<=6?1:2);
      const cohortKey=JSON.stringify([editionKey(stock.edition),mode==="trend"?"all":langKey(p.langue),timing==="atStock"?semester:"current"]);
      const cohortName=stock.edition+(mode==="trend"?"":" · "+p.langue)+(timing==="atStock"?" · "+semester:"");
      rows.push({key,name:stock.nomCarte,edition:stock.edition,editionKey:editionKey(stock.edition),cohortKey,cohortName,
        stock:stock.availableCount,stockDate:stock.observationDate,stockAge,
        freshness:ageConfidence(stockAge),timing,priceGap:Math.abs(age(p.priceDate,stock.observationDate)),
        previousStock:previous?.availableCount??null,previousDate:previous?.observationDate??null,
        stockChange:previous&&previous.availableCount>0?(stock.availableCount/previous.availableCount-1)*100:null,
        price:p.price,priceDate:p.priceDate,priceLabel:p.priceLabel,evidenceDate:p.evidenceDate||null,
        langue:p.langue,stockLanguage:stock.langue,owned,
        priceConfidence:timing==="current"&&Number.isFinite(Number(p.card.pricingConfidence))&&p.card.pricingConfidence!==null&&p.card.pricingConfidence!==undefined?Number(p.card.pricingConfidence):null,
        imageUrl:/^https:\/\/cards\.scryfall\.io\//.test(image)?image:null});
    }
    return {rows,skipped,total:stocks.size,universe:new Set(allCards.filter(c=>!excluded(c,includeItalian)).map(stockKey)).size};
  }
  function fit(rows) {
    const sample=rows.filter(r=>r.stock>0&&positive(r.price));
    const n=sample.length;
    if(n<MIN_SAMPLE)return {ok:false,n,reason:"Au moins "+MIN_SAMPLE+" cartes comparables avec stock positif sont nécessaires."};
    const x=sample.map(r=>Math.log(r.stock)), y=sample.map(r=>Math.log(r.price));
    const min=Math.min(...x),max=Math.max(...x);
    if(new Set(x).size<5||max-min<Math.log(2))return {ok:false,n,reason:"Les stocks sont trop proches pour établir une courbe."};
    const rho=correlation(rank(x),rank(y));
    const slopes=[];
    for(let i=0;i<n;i++)for(let j=i+1;j<n;j++)if(x[i]!==x[j])slopes.push((y[j]-y[i])/(x[j]-x[i]));
    const slope=median(slopes);
    if(!(slope<0&&rho<=-0.25))return {ok:false,n,rho,reason:"Relation décroissante prix/stock insuffisante : pas de sous-cotation ni de surcotation déduite."};
    const intercept=median(y.map((v,i)=>v-slope*x[i]));
    const residuals=y.map((v,i)=>v-intercept-slope*x[i]);
    const center=median(residuals),mad=median(residuals.map(v=>Math.abs(v-center)));
    const band=Math.max(Math.log(1.30),1.5*1.4826*mad);
    const predict=s=>s>0?Math.exp(intercept+slope*Math.log(s)):null;
    return {ok:true,n,slope,intercept,rho,band,minStock:Math.exp(min),maxStock:Math.exp(max),predict};
  }
  function peerCompare(card,rows) {
    const peers=rows.filter(r=>r.key!==card.key&&r.stock>0&&r.price>=card.price/1.5&&r.price<=card.price*1.5);
    if(peers.length<3)return {peerCount:peers.length,peerStock:null,stockRatio:null};
    const stock=median(peers.map(r=>r.stock));
    return {peerCount:peers.length,peerStock:stock,stockRatio:card.stock/stock};
  }
  // Restrict fitting and comparisons to one edition. Never pool languages for grade prices.
  function analyze(rows) {
    const groups=groupBy(rows,r=>r.cohortKey||r.editionKey);
    const editions=[];
    for(const [key,group] of groups){
      const model=fit(group);
      const points=group.map(r=>{
        const peer=peerCompare(r,group);
        const local=group.filter(p=>p.key!==r.key&&p.stock>0&&r.stock>0&&p.stock>=r.stock/3&&p.stock<=r.stock*3).length;
        const expected=model.ok&&r.stock>0?model.predict(r.stock):null;
        const stable=expected!==null&&Number.isFinite(expected)&&expected>0&&local>=3;
        const ratio=stable?r.price/expected:null;
        const deviation=ratio===null?null:(ratio-1)*100;
        const signal=ratio===null?"unclassified":Math.log(ratio)<-model.band?"under":Math.log(ratio)>model.band?"over":"normal";
        const confidence=signal==="unclassified"?"Non classée":
          r.timing!=="atStock"&&r.stockAge>270?"Très incertaine · stock ancien":
          r.timing!=="atStock"&&r.stockAge>180?"Faible · stock ancien":
          (model.n>=25&&local>=8&&(r.stockAge<=90||r.timing==="atStock")&&model.rho<=-0.45?"Plus étayée":"Exploratoire");
        return {...r,...peer,local,reference:stable?expected:null,deviation,signal,confidence};
      });
      editions.push({key,name:group[0].cohortName||group[0].edition,model,points});
    }
    return editions.sort((a,b)=>b.points.length-a.points.length||a.name.localeCompare(b.name));
  }
  return {stockKey,editionKey,langKey,parisToday,prepare,fit,analyze,peerCompare,ageConfidence,MIN_SAMPLE};
});
