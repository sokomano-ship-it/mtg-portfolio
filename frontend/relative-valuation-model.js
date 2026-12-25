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
  const editionKey = v => ({"fbb":"foreign black bordered","foreign black border":"foreign black bordered","fwb":"foreign white bordered","foreign white border":"foreign white bordered","renaissance italian":"rinascimento"})[norm(v)] || norm(v);
  const langKey = v => ({"en":"english","fr":"french","it":"italian","de":"german","es":"spanish","anglais":"english","français":"french","italien":"italian","allemand":"german"})[norm(v)] || norm(v);
  const stockKey = c => JSON.stringify([norm(c.nomCarte),editionKey(c.edition)]);
  const baseName = v => norm(String(v ?? "").replace(/\s*\(V\.\d+\)\s*$/i,""));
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
  // User-maintained exception, scoped to relative valuation only.
  // Other editions (e.g. original Legends), administration and price engine remain intact.
  function manualBulkExcluded(c){
    return baseName(c.nomCarte)==="pradesh gypsies" &&
      ["renaissance","renaissance french","renaissance german","fourth edition"].includes(editionKey(c.edition));
  }
  function excluded(c,includeItalian) {
    const edition=editionKey(c.edition);
    return !PERIOD_EDITIONS.has(edition) || POWER.has(baseName(c.nomCarte)) || manualBulkExcluded(c) ||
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
    return {price:directTrend(c),priceDate:dateOnly(generatedAt),priceLabel:"Trend Cardmarket (édition propre)",card:c,langue:"Toutes",quality:"direct"};
  }
  function chooseLanguage(rows,stock,requested) {
    if(requested!=="auto")return requested;
    const langs=[...new Map(rows.filter(c=>c.langue).map(c=>[langKey(c.langue),c.langue])).values()];
    if(!langs.length)return null;
    return langs.find(l=>langKey(l)===langKey(stock.langue))||
      langs.find(l=>langKey(l)==="english")||langs.find(l=>langKey(l)==="french")||
      langs.sort((a,b)=>langKey(a).localeCompare(langKey(b)))[0];
  }
  function estimateQuality(c,obs,sharedIds) {
    if(directTrend(c)!==null&&!sharedIds.has(String(c.cardmarketId)))return "direct";
    return obs?"indirect_observed":"indirect_unconfirmed";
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
    if(values.size!==1)return null;
    return {price:[...values][0],priceDate:dateOnly(latest),priceLabel:grade+" · estimation historique publiée",
      card:first,langue:language,evidenceDate:obs?dateOnly(obs.observationDate):null,quality:"historical"};
  }
  function chooseGrade(rows,obsRows,stock,generatedAt,options,history,sharedIds) {
    // Auto means a single available price for the printing, not duplicated
    // stock per language. Try the preferred language first; if unavailable,
    // another owned/followed language of the exact grade/printing is valid.
    if(options.language!=="auto")return chooseGradeForLanguage(rows,obsRows,stock,generatedAt,options,history,sharedIds);
    const preferred=chooseLanguage(rows,stock,"auto");
    if(!preferred)return null;
    const available=[...new Map(rows.filter(c=>c.langue).map(c=>[langKey(c.langue),c.langue])).values()];
    const order=[preferred,...["english","french"].map(k=>available.find(l=>langKey(l)===k)).filter(Boolean),
      ...available.sort((a,b)=>langKey(a).localeCompare(langKey(b)))];
    for(const language of [...new Map(order.map(l=>[langKey(l),l])).values()]){
      const p=chooseGradeForLanguage(rows,obsRows,stock,generatedAt,{...options,language},history,sharedIds);
      if(p)return langKey(language)===langKey(preferred)?p:{...p,languageFallback:true,priceLabel:p.priceLabel+" (autre langue suivie, "+language+")"};
    }
    return null;
  }
  function chooseGradeForLanguage(rows,obsRows,stock,generatedAt,options,history,sharedIds) {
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
        priceLabel:grade+" · offre minimale observée",card:meta,langue:language,evidenceDate:dateOnly(recentOffer.observationDate),quality:"observed"};
    }
    if(historical)return chooseHistorical(matches,grade,stock,history,language,evidence,sharedIds);
    if(!recent(generatedAt,today,14))return null;
    const estimates=matches.filter(c=>positive(c.estimatedByCondition?.[grade]));
    const values=new Set(estimates.map(c=>positive(c.estimatedByCondition[grade])));
    if(values.size!==1)return null;
    const c=estimates.find(isOwned)||estimates[0];
    const quality=estimateQuality(c,evidence,sharedIds);
    return {price:[...values][0],priceDate:dateOnly(generatedAt),
      priceLabel:grade+" · estimation publiée"+(quality==="indirect_observed"?" (référence indirecte/manuelle, observation propre)":quality==="indirect_unconfirmed"?" (référence indirecte/manuelle, sans observation propre récente)":""),
      card:c,langue:language,evidenceDate:evidence?dateOnly(evidence.observationDate):null,quality};
  }
  function prepare(input, overrides={}) {
    const opts={today:parisToday(),maxAge:365,mode:"NMEstimated",language:"auto",timing:"current",includeItalian:true,includeWeak:true,...overrides};
    const {today,maxAge,mode,includeItalian,timing}=opts;
    const stocks=groupBy((input.stocks||[]).filter(validStock),stockKey);
    const rawStockKeys=new Set((input.stocks||[]).filter(s=>s?.nomCarte&&s?.edition).map(stockKey));
    const allCards=trackedUniverse(input);
    const cards=groupBy(allCards,stockKey);
    const history=timing==="atStock"&&mode.endsWith("Estimated")?prepareHistorical(input,allCards):new Map();
    const directById=groupBy(allCards.filter(c=>directTrend(c)),c=>String(c.cardmarketId));
    const sharedIds=new Set([...directById].filter(([,a])=>new Set(a.map(stockKey)).size>1).map(([id])=>id));
    const obs=groupBy((input.observations||[]).filter(o=>o.nomCarte&&o.edition),stockKey);
    const rows=[], skipped={excluded:0,outsideUniverse:0,stale:0,missingPrice:0,conflict:0,weakExcluded:0},diagnostics=new Map();
    const record=(key,c,reason)=>{if(!manualBulkExcluded(c))diagnostics.set(key,{key,name:c.nomCarte,edition:c.edition,editionKey:editionKey(c.edition),reason});};
    const reject=(key,c,reason)=>{skipped[reason]++;record(key,c,reason);};
    for(const [key,stockHistory] of stocks){
      const valid=stockHistory.filter(s=>age(s.observationDate,today)>=0).sort((a,b)=>b.observationDate.localeCompare(a.observationDate));
      if(!valid.length){reject(key,stockHistory[0],"stale");continue;}
      const stock=valid[0];
      if(excluded(stock,includeItalian)){reject(key,stock,"excluded");continue;}
      const matches=cards.get(key)||[];
      if(!matches.length){reject(key,stock,"outsideUniverse");continue;}
      if(!recent(stock.observationDate,today,maxAge)){reject(key,stock,"stale");continue;}
      if(new Set(valid.filter(s=>s.observationDate===stock.observationDate).map(s=>s.availableCount)).size>1){reject(key,stock,"conflict");continue;}
      const p=mode==="trend"?(timing==="current"?chooseTrend(matches,input.generatedAt,today,sharedIds):null):
        chooseGrade(matches,obs.get(key)||[],stock,input.generatedAt,opts,history,sharedIds);
      if(!p){reject(key,stock,"missingPrice");continue;}
      const priceConfidence=timing==="current"&&mode.endsWith("Estimated")&&Number.isFinite(Number(p.card.pricingConfidence))&&p.card.pricingConfidence!==null&&p.card.pricingConfidence!==undefined?Number(p.card.pricingConfidence):null;
      const weakPrice=p.quality==="indirect_unconfirmed"||(priceConfidence!==null&&priceConfidence<50);
      if(!opts.includeWeak&&weakPrice){reject(key,stock,"weakExcluded");continue;}
      const previous=valid.find(s=>s.observationDate<stock.observationDate);
      const owned=matches.some(isOwned);
      const image=String(p.card.imageUrl||"");
      const stockAge=age(stock.observationDate,today);
      // Reference curves remain by edition AND exact price language. Historical
      // comparisons are also restricted to the same calendar semester.
      const semester=stock.observationDate.slice(0,4)+" S"+(Number(stock.observationDate.slice(5,7))<=6?1:2);
      const cohortKey=JSON.stringify([editionKey(stock.edition),mode==="trend"?"all":langKey(p.langue),timing==="atStock"?semester:"current"]);
      const cohortName=stock.edition+(mode==="trend"?"":" · "+p.langue)+(timing==="atStock"?" · "+semester:"");
      rows.push({key,name:stock.nomCarte,baseName:baseName(p.card.nomBase||stock.nomCarte),edition:stock.edition,editionKey:editionKey(stock.edition),cohortKey,cohortName,semester,
        stock:stock.availableCount,stockDate:stock.observationDate,stockAge,
        freshness:ageConfidence(stockAge),timing,priceGap:Math.abs(age(p.priceDate,stock.observationDate)),
        previousStock:previous?.availableCount??null,previousDate:previous?.observationDate??null,
        stockChange:previous&&previous.availableCount>0?(stock.availableCount/previous.availableCount-1)*100:null,
        price:p.price,priceDate:p.priceDate,priceLabel:p.priceLabel,evidenceDate:p.evidenceDate||null,
        langue:p.langue,stockLanguage:stock.langue,languageFallback:!!p.languageFallback,owned,
        priceConfidence,priceQuality:p.quality,weakPrice,
        imageUrl:/^https:\/\/cards\.scryfall\.io\//.test(image)?image:null});
    }
    for(const r of rows)diagnostics.set(r.key,{key:r.key,name:r.name,edition:r.edition,editionKey:r.editionKey,reason:"ready"});
    for(const [key,matches] of cards)if(!diagnostics.has(key)){
      const c=matches[0];
      record(key,c,excluded(c,includeItalian)?"excluded":rawStockKeys.has(key)?"invalidStock":"noStock");
    }
    return {rows,skipped,diagnostics:[...diagnostics.values()],total:stocks.size,universe:new Set(allCards.filter(c=>!excluded(c,includeItalian)).map(stockKey)).size};
  }
  // Robust pairwise slopes; the deterministic cap bounds CPU/memory for the
  // all-edition view. All observations still contribute to intercept, bands and ranks.
  function robustSlope(sample,cap=400) {
    let a=sample;
    if(a.length>cap){
      const sorted=[...a].sort((u,v)=>u.stock-v.stock||u.price-v.price||String(u.key).localeCompare(String(v.key)));
      a=Array.from({length:cap},(_,i)=>sorted[Math.round(i*(sorted.length-1)/(cap-1))]);
    }
    const x=a.map(r=>Math.log(r.stock)),y=a.map(r=>Math.log(r.price)),slopes=[];
    for(let i=0;i<a.length;i++)for(let j=i+1;j<a.length;j++)if(x[i]!==x[j])slopes.push((y[j]-y[i])/(x[j]-x[i]));
    return median(slopes);
  }
  function weightedMedian(items) {
    if(!items.length)return null;
    const sorted=[...items].sort((a,b)=>a.value-b.value), total=sorted.reduce((n,v)=>n+v.weight,0);
    let sum=0;
    for(const v of sorted){sum+=v.weight;if(sum>=total/2)return v.value;}
    return sorted.at(-1).value;
  }
  function baseSample(rows) {
    const sample=rows.filter(r=>r.stock>0&&positive(r.price));
    const n=sample.length;
    if(n<MIN_SAMPLE)return {ok:false,n,reason:"Au moins "+MIN_SAMPLE+" cartes comparables avec stock positif sont nécessaires."};
    const x=sample.map(r=>Math.log(r.stock)),min=Math.min(...x),max=Math.max(...x);
    if(new Set(x).size<5||max-min<Math.log(2))return {ok:false,n,reason:"Les stocks sont trop proches pour établir une courbe."};
    return {ok:true,sample,n,x,min,max};
  }
  function makeCurve(base,slope,intercept,rho,residuals,extra={}) {
    const center=median(residuals),mad=median(residuals.map(v=>Math.abs(v-center)));
    const band=Math.max(Math.log(1.30),1.5*1.4826*mad);
    const predict=s=>s>0?Math.exp(intercept+slope*Math.log(s)):null;
    return {ok:true,n:base.n,slope,intercept,rho,band,minStock:Math.exp(base.min),maxStock:Math.exp(base.max),predict,...extra};
  }
  function fit(rows) {
    const b=baseSample(rows);
    if(!b.ok)return b;
    const y=b.sample.map(r=>Math.log(r.price)),rho=correlation(rank(b.x),rank(y));
    const slope=robustSlope(b.sample);
    if(!(slope<0&&rho<=-0.25))return {ok:false,n:b.n,rho,reason:"Relation décroissante prix/stock insuffisante : aucun écart statistique classé."};
    const intercept=median(y.map((v,i)=>v-slope*b.x[i]));
    return makeCurve(b,slope,intercept,rho,y.map((v,i)=>v-intercept-slope*b.x[i]));
  }
  const editionOf=r=>r.editionKey||editionKey(r.edition);
  const languageOf=r=>langKey(r.langue||"Toutes");
  const subgroupOf=r=>JSON.stringify([editionOf(r),languageOf(r)]);
  const periodOf=r=>r.timing==="atStock"?(r.semester||String(r.stockDate||"").slice(0,4)+" S"+(Number(String(r.stockDate||"").slice(5,7))<=6?1:2)):"current";
  const shrink=(n,k)=>n/(n+k);
  // Partial pooling: estimate a common slope from within edition/language
  // variations (not from differences between high-/low-print-run editions).
  // Robust residual offsets then account for language, edition, and remaining
  // edition-language interaction, shrunk toward zero for small groups.
  function fitAdjusted(rows) {
    const b=baseSample(rows);
    if(!b.ok)return b;
    const bySub=groupBy(b.sample,subgroupOf),slopes=[],centerX=[],centerY=[];
    let withinN=0;
    for(const group of bySub.values()){
      const x=group.map(r=>Math.log(r.stock)),y=group.map(r=>Math.log(r.price));
      if(group.length<3||new Set(x).size<3||Math.max(...x)-Math.min(...x)<Math.log(1.5))continue;
      const slope=robustSlope(group,200);
      if(slope===null||!Number.isFinite(slope))continue;
      const mx=median(x),my=median(y);
      centerX.push(...x.map(v=>v-mx));centerY.push(...y.map(v=>v-my));
      slopes.push({value:slope,weight:Math.min(group.length,40)});withinN+=group.length;
    }
    if(withinN<MIN_SAMPLE||!slopes.length)return {ok:false,n:b.n,withinN,reason:"Pas assez de variation au sein des éditions/langues pour établir une pente commune fiable."};
    const slope=weightedMedian(slopes),rho=correlation(rank(centerX),rank(centerY));
    if(!(slope<0&&rho<=-0.25))return {ok:false,n:b.n,withinN,rho,reason:"Pas de relation décroissante suffisante après contrôle des différences entre éditions/langues."};
    const residual=r=>Math.log(r.price)-slope*Math.log(r.stock);
    const initial=median(b.sample.map(residual));
    const byLang=groupBy(b.sample,languageOf),byEdition=groupBy(b.sample,editionOf);
    const languages=new Map(),editions=new Map(),interactions=new Map();
    for(const [k,g] of byLang)languages.set(k,byLang.size>1?shrink(g.length,12)*median(g.map(r=>residual(r)-initial)):0);
    for(const [k,g] of byEdition)editions.set(k,byEdition.size>1?shrink(g.length,8)*median(g.map(r=>residual(r)-initial-(languages.get(languageOf(r))||0))):0);
    for(const [k,g] of bySub){
      const mixed=new Set((byEdition.get(editionOf(g[0]))||[]).map(languageOf)).size>1;
      interactions.set(k,mixed?shrink(g.length,12)*median(g.map(r=>residual(r)-initial-(languages.get(languageOf(r))||0)-(editions.get(editionOf(r))||0))):0);
    }
    const offset=r=>(languages.get(languageOf(r))||0)+(editions.get(editionOf(r))||0)+(interactions.get(subgroupOf(r))||0);
    const intercept=median(b.sample.map(r=>residual(r)-offset(r)));
    const residuals=b.sample.map(r=>residual(r)-offset(r)-intercept);
    if(!Number.isFinite(intercept)||rows.some(r=>{const f=Math.exp(offset(r));return !Number.isFinite(f)||f<=0||!positive(r.price/f);}))
      return {ok:false,n:b.n,withinN,rho,reason:"Ajustement numériquement instable : aucune référence calculée."};
    return makeCurve(b,slope,intercept,rho,residuals,{
      adjusted:true,withinN,editionCount:byEdition.size,languageCount:byLang.size,
      editionN:r=>(byEdition.get(editionOf(r))||[]).length, cohortN:r=>(bySub.get(subgroupOf(r))||[]).length,
      factor:r=>Math.exp(offset(r)),editionFactor:r=>Math.exp(editions.get(editionOf(r))||0)
    });
  }
  function peerCompare(card,rows,accessor=r=>r.price) {
    const p=accessor(card);
    const peers=rows.filter(r=>r.key!==card.key&&r.stock>0&&accessor(r)>=p/1.5&&accessor(r)<=p*1.5);
    if(peers.length<3)return {peerCount:peers.length,peerStock:null,stockRatio:null};
    const stock=median(peers.map(r=>r.stock));
    return {peerCount:peers.length,peerStock:stock,stockRatio:card.stock/stock};
  }
  function classify(r,group,model,mode,localGroup,intra) {
    const factor=mode==="adjusted"&&model.ok?model.factor(r):1;
    const chartPrice=r.price/factor;
    const local=group.filter(p=>p.key!==r.key&&p.stock>0&&r.stock>0&&p.stock>=r.stock/3&&p.stock<=r.stock*3).length;
    const predicted=model.ok&&r.stock>0?model.predict(r.stock)*factor:null;
    const stable=predicted!==null&&Number.isFinite(predicted)&&predicted>0&&local>=3;
    const ratio=stable?r.price/predicted:null,deviation=ratio===null?null:(ratio-1)*100;
    const signal=ratio===null?"unclassified":Math.log(ratio)<-model.band?"under":Math.log(ratio)>model.band?"over":"normal";
    const editionN=mode==="adjusted"&&model.ok?model.editionN(r):group.filter(p=>editionOf(p)===editionOf(r)&&p.stock>0).length;
    const cohortN=mode==="adjusted"&&model.ok?model.cohortN(r):localGroup.filter(p=>p.stock>0).length;
    let peer=peerCompare(r,mode==="raw"?group:localGroup);
    let peerScope=mode==="raw"?"Global brut":mode==="intraEdition"?"Même édition · langues regroupées":"Même édition/langue";
    if(mode==="adjusted"&&peer.peerStock===null&&model.ok){
      peer=peerCompare(r,group,p=>p.price/model.factor(p));peerScope="Global ajusté";
    }
    const confidence=signal==="unclassified"?"Non classée":
      r.timing!=="atStock"&&r.stockAge>270?"Très incertaine · stock ancien":
      r.timing!=="atStock"&&r.stockAge>180?"Faible · stock ancien":
      r.weakPrice?"Faible · prix peu étayé":
      mode==="adjusted"&&editionN<3?"Faible · édition très peu documentée":
      mode==="adjusted"&&cohortN<6?"Exploratoire · groupe peu documenté":
      mode==="intraEdition"&&new Set(group.map(languageOf)).size>1?"Exploratoire · langues regroupées":
      (model.n>=25&&local>=8&&(r.stockAge<=90||r.timing==="atStock")&&model.rho<=-0.45?"Plus étayée":"Exploratoire");
    return {...r,...peer,peerScope,local,chartPrice,adjustmentFactor:factor,editionFactor:mode==="adjusted"&&model.ok?model.editionFactor(r):null,
      editionN,cohortN,comparisonMode:mode,reference:stable?predicted:null,deviation,signal,confidence,
      intraSignal:intra?.signal||null,intraDeviation:intra?.deviation??null};
  }
  function analyzeIntra(rows) {
    const groups=groupBy(rows,r=>r.cohortKey||r.editionKey);
    const result=[];
    for(const [key,group] of groups){
      const model=fit(group);
      result.push({key,name:group[0].cohortName||group[0].edition,model,mode:"intra",
        points:group.map(r=>classify(r,group,model,"intra",group,null))});
    }
    return result;
  }
  function analyze(rows,mode="intra") {
    if(mode==="intraEdition"){
      const result=[];
      for(const [key,group] of groupBy(rows,r=>JSON.stringify(["edition",editionOf(r),periodOf(r)]))){
        const model=fit(group),period=periodOf(group[0]);
        const languages=new Set(group.map(languageOf));
        result.push({key,name:group[0].edition+(languages.size>1?" · langues regroupées":"")+(period==="current"?"":" · "+period),mode,model,languageCount:languages.size,
          points:group.map(r=>classify(r,group,model,mode,group,null))});
      }
      return result.sort((a,b)=>b.points.length-a.points.length||a.name.localeCompare(b.name));
    }
    const inside=analyzeIntra(rows);
    if(mode==="intra")return inside.sort((a,b)=>b.points.length-a.points.length||a.name.localeCompare(b.name));
    if(mode!=="raw"&&mode!=="adjusted")throw new Error("Mode de comparaison inconnu.");
    const intraIndex=new Map(inside.flatMap(e=>e.points.map(p=>[p.key,p])));
    const result=[];
    for(const [period,group] of groupBy(rows,periodOf)){
      const sub=groupBy(group,subgroupOf);
      const model=mode==="adjusted"?fitAdjusted(group):fit(group);
      result.push({key:JSON.stringify(["global",mode,period]),name:"Toutes éditions"+(period==="current"?" · actuel":" · "+period),
        model,mode,points:withReprints(group.map(r=>classify(r,group,model,mode,sub.get(subgroupOf(r))||[],intraIndex.get(r.key))),mode)});
    }
    return result.sort((a,b)=>b.points.length-a.points.length||a.name.localeCompare(b.name));
  }
  // Same-card, different-edition signal: compare residual price/reference ratios.
  // The candidate is excluded from its own same-card baseline, and each other
  // edition contributes once, irrespective of the number of artwork variants.
  function withReprints(points,mode) {
    const byName=groupBy(points,p=>baseName(p.baseName||p.name));
    return points.map(p=>{
      const empty={reprintReference:null,reprintDeviation:null,reprintPeers:0,reprintSignal:null,reprintQuality:null};
      if(mode!=="adjusted"||!p.reference||p.stock<=0)return {...p,...empty};
      const peers=(byName.get(baseName(p.baseName||p.name))||[]).filter(q=>q.editionKey!==p.editionKey&&q.reference>0&&q.stock>0&&Math.abs(age(q.stockDate,p.stockDate))<=90&&
        Math.abs(age(q.priceDate,p.priceDate))<=30);
      const byEdition=groupBy(peers,q=>q.editionKey);
      if(!byEdition.size)return {...p,...empty};
      const ratios=[...byEdition.values()].map(g=>median(g.map(q=>Math.log(q.price/q.reference))));
      const ref=p.reference*Math.exp(median(ratios));
      if(!positive(ref))return {...p,...empty};
      const ratio=p.price/ref,delta=(ratio-1)*100;
      const weak=p.weakPrice||p.editionN<3||p.cohortN<6||p.stockAge>180||peers.some(q=>q.weakPrice||q.editionN<3||q.cohortN<6||q.stockAge>180);
      return {...p,reprintReference:ref,reprintDeviation:delta,reprintPeers:byEdition.size,
        reprintSignal:ratio<1/1.3?"under":ratio>1.3?"over":"normal",
        reprintQuality:weak?"Fragile · prix, stock ou édition":byEdition.size<2?"Exploratoire · une autre édition":"Comparaison indicative"};
    });
  }
  function languageHint(edition) {
    const k=editionKey(edition);
    if(isItalian({edition}))return "Italian";
    if(["foreign black bordered","foreign white bordered","renaissance","renaissance french"].includes(k))return "French";
    if(k==="renaissance german")return "German";
    return "English";
  }
  // Catalogue export is independent of the owned/tracked price engine. A proxy
  // is only a candidate to verify manually, never a real price or model input.
  // Scryfall also catalogues stamped cards, misprints, tokens and test
  // printings under the parent set code. Never turn those into candidates
  // for a normally printed card. Arabian Nights has 14 legitimate dagger
  // variants (light/dark mana); keep the verified regular variants.
  const ARABIAN_DAGGERS=new Set(["2†","7†","8†","11†","13†","15†","25†","27†","31†","33†","37†","43†","52†","55†"]);
  function catalogueEligible(c) {
    const n=norm(c.collectorNumber??c.collector_number),e=editionKey(c.edition);
    const arabian=e==="arabian nights"&&ARABIAN_DAGGERS.has(n);
    if(!c.nomCarte||!e||excluded(c,true)||String(c.key||"").includes("|custom:"))return false;
    if(c.category&&c.category!=="normal"&&!(arabian&&c.category==="special"))return false;
    if(c.promo===true||c.digital===true||c.oversized===true||c.nonfoil===false||
      c.set_type==="promo"||["token","double_faced_token","emblem","art_series"].includes(c.layout))return false;
    if(e==="foreign black bordered"&&n==="306a")return false;
    return arabian||/^\d+[a-d]?$/.test(n);
  }
  function catalogueFallback(checklist) {
    if(!Array.isArray(checklist?.editions))return [];
    const rows=[], lookup=new Map();
    for(const e of checklist.editions)for(const c of e.cards||[]){
      if(catalogueEligible({...c,edition:e.name,nomCarte:c.name})&&c.scryfallId&&positive(c.indicativePriceEur))lookup.set(JSON.stringify([editionKey(e.name),c.scryfallId]),positive(c.indicativePriceEur));
    }
    const proxies={"foreign white bordered":"revised","legends italian":"legends","the dark italian":"the dark"};
    for(const e of checklist.editions)for(const c of e.cards||[]){
      const entry={edition:e.name,nomCarte:c.name,collectorNumber:c.collectorNumber||"",scryfallId:c.scryfallId||null,
        category:c.category,key:c.key||JSON.stringify([editionKey(e.name),c.scryfallId||c.collectorNumber||c.name]),language:languageHint(e.name),variant:c.variant||"",owned:Number(c.owned)>0};
      if(!catalogueEligible({...c,...entry}))continue;
      const proxy=proxies[editionKey(e.name)],direct=proxy?null:positive(c.indicativePriceEur);
      const proxyPrice=proxy&&c.scryfallId&&!String(c.key||"").includes("|custom:")?lookup.get(JSON.stringify([proxy,c.scryfallId])):null;
      rows.push({...entry,price:direct??proxyPrice??null,priceType:direct?"indicative":proxyPrice?"proxy":"missing",
        sourceEdition:proxyPrice?proxy:e.name,priceSource:"Scryfall EUR",priceDate:dateOnly(checklist.generatedAt),crossedAt:null});
    }
    return rows;
  }
  function rejectSharedVariantPrices(rows) {
    const ids=new Map();
    for(const r of rows)if(r.productId&&positive(r.price)){
      const key=JSON.stringify([editionKey(r.edition),String(r.productId)]);
      if(!ids.has(key))ids.set(key,new Set());
      ids.get(key).add(JSON.stringify([baseName(r.nomCarte),norm(r.collectorNumber)]));
    }
    return rows.map(r=>{
      const key=JSON.stringify([editionKey(r.edition),String(r.productId)]);
      return ids.get(key)?.size>1?{...r,price:null,priceType:"missing",priceSource:null,crossedAt:null}:r;
    });
  }
  function catalogueRows(input) {
    const fallback=catalogueFallback(input.checklist);
    // Older deployed snapshots did not include the category or promo flag.
    // Apply the same rule on read, and reject known nonstandard checklist
    // identities (including numeric exceptions) before using their prices.
    const rejected=new Set();
    for(const e of input.checklist?.editions||[])for(const c of e.cards||[]){
      if(!catalogueEligible({...c,edition:e.name,nomCarte:c.name})){
        if(c.key)rejected.add(JSON.stringify([editionKey(e.name),c.key]));
      }
    }
    const rows=Array.isArray(input.catalogue?.rows)?input.catalogue.rows.filter(c=>catalogueEligible(c)&&!rejected.has(JSON.stringify([editionKey(c.edition),c.key]))):[];
    const fresh=recent(input.catalogue?.generatedAt,input.today||parisToday(),14);
    if(!fresh||!rows.length)return fallback;
    // Current catalogue export can contain extra printings, e.g. Rinascimento.
    // Do not duplicate the fallback if the same edition was freshly exported.
    const covered=new Set(rows.map(c=>editionKey(c.edition)));
    return rejectSharedVariantPrices([...rows,...fallback.filter(c=>!covered.has(editionKey(c.edition)))]);
  }
  // Cardmarket version numbers are not Scryfall artwork/collector order.
  // Version associations come exclusively from the verified mapping table.
  function versionLabel(v){
    const m=String(v??"").trim().match(/^v\.?\s*(\d+)$/i);
    return m&&Number(m[1])>0?"V."+Number(m[1]):null;
  }
  function trackedVersion(c){
    const m=String(c.nomCarte||"").match(/\(v\.?\s*(\d+)\)\s*$/i);
    const a=m?versionLabel("V."+m[1]):null,b=versionLabel(c.version);
    return a&&b&&a!==b?null:a||b;
  }
  function displayVariant(name,version){
    if(!version)return name;
    return String(name).replace(/\s*\(v\.?\s*\d+\)\s*$/i,"")+" ("+version+")";
  }
  function variantLookup(input){
    const sources=[input.variantMap?.versionMatches,input.catalogue?.versionMatches];
    const merged=Object.assign({},...sources.filter(x=>x&&typeof x==="object"&&!Array.isArray(x)));
    const vToNumber=new Map(),nToVersion=new Map();
    for(const [raw,value] of Object.entries(merged)){
      const parts=raw.split("|");if(parts.length!==3)continue;
      const [edition,name,v]=parts,version=versionLabel(v),number=norm(value);
      if(!edition||!name||!version||!number)continue;
      const family=JSON.stringify([editionKey(edition),baseName(name)]);
      const vk=JSON.stringify([family,version]),nk=JSON.stringify([family,number]);
      if(!vToNumber.has(vk))vToNumber.set(vk,new Set());
      if(!nToVersion.has(nk))nToVersion.set(nk,new Set());
      vToNumber.get(vk).add(number);nToVersion.get(nk).add(version);
    }
    return (c)=>{
      const family=JSON.stringify([editionKey(c.edition),baseName(c.nomCarte)]),number=norm(c.collectorNumber);
      const versions=nToVersion.get(JSON.stringify([family,number]));
      if(versions?.size!==1)return null;
      const v=[...versions][0],numbers=vToNumber.get(JSON.stringify([family,v]));
      return numbers?.size===1?v:null;
    };
  }
  function catalogueIndex(input) {
    const rows=catalogueRows(input), universe=trackedUniverse(input).filter(c=>!excluded(c,true));
    const nameKey=c=>JSON.stringify([editionKey(c.edition),baseName(c.nomBase||c.nomCarte)]);
    const byName=groupBy(universe,nameKey),catalogNames=groupBy(rows,nameKey),mappedVersion=variantLookup(input);
    return rows.map(c=>{
      const candidates=byName.get(nameKey(c))||[],variants=catalogNames.get(nameKey(c))||[];
      const uniqueNumber=norm(c.collectorNumber)&&variants.filter(v=>norm(v.collectorNumber)===norm(c.collectorNumber)).length===1;
      const version=uniqueNumber&&!String(c.key||"").includes("|custom:")?mappedVersion(c):null;
      const idUnique=c.scryfallId&&variants.filter(v=>v.scryfallId===c.scryfallId).length===1;
      // For verified variants, the *name version* is authoritative. Some tracked
      // variants share one incorrect Scryfall/Cardmarket id, so never use that id
      // as a substitute for the known version association.
      let matches=[],ambiguous=false;
      if(version){
        matches=candidates.filter(v=>trackedVersion(v)===version);
        ambiguous=!matches.length&&candidates.some(v=>!trackedVersion(v));
      }else if(variants.length===1){
        matches=candidates;
      }else{
        // No verified version: an exact ID can only match a non-versioned
        // catalogue/collection record. Versioned tracked rows are not resolved
        // through IDs that could have been reused across artwork.
        matches=idUnique?candidates.filter(v=>!trackedVersion(v)&&!v.version&&!/\(v\.?\s*\d+\)/i.test(v.nomCarte)&&v.scryfallId===c.scryfallId):[];
        ambiguous=!matches.length;
      }
      const status=matches.length||(!Array.isArray(input.watchlist)&&c.owned)?"followed":ambiguous?"ambiguous":"unfollowed";
      const trackName=displayVariant(c.nomCarte,version);
      return {...c,status,matches,variantCount:variants.length,verifiedVersion:version,trackName,
        canPrefill:status!=="ambiguous"&&(!!version||variants.length===1)};
    });
  }
  // Discovery screening only: neither an official NM estimate nor a quote.
  // One latest real manual NM/EX observation per exact printing/language/grade.
  function discoveryGradeEvidence(input,today){
    const latest=new Map();
    for(const o of input.observations||[]){
      const grade=String(o.condition||"").toUpperCase(), price=positive(o.observedMinPrice);
      if(!["NM","EX"].includes(grade)||norm(o.source)!=="cardmarket"||
        !o.nomCarte||!o.edition||!o.langue||!price||!recent(o.observationDate,today,180))continue;
      const key=JSON.stringify([priceKey(o),grade]),date=dateOnly(o.observationDate),prev=latest.get(key);
      if(!prev||date>prev.date||date===prev.date&&price<prev.price)latest.set(key,{o,price,date,grade});
    }
    const universe=trackedUniverse(input).filter(c=>!excluded(c,true)&&c.priceMode!=="manual"&&directTrend(c));
    const productKeys=groupBy(universe,c=>String(c.cardmarketId));
    const good=groupBy(universe.filter(c=>new Set(productKeys.get(String(c.cardmarketId)).map(stockKey)).size===1),priceKey);
    const cohorts=new Map();
    for(const {o,price,grade} of latest.values()){
      if(grade!=="NM"||!good.has(priceKey(o))||new Set(good.get(priceKey(o)).map(c=>String(c.cardmarketId))).size!==1)continue;
      const trend=positive(o.marketSnapshot?.trendPrice);
      if(trend===null)continue; // a compact observation or proxy is not a usable ratio
      const key=JSON.stringify([editionKey(o.edition),langKey(o.langue)]);
      if(!cohorts.has(key))cohorts.set(key,[]);
      cohorts.get(key).push({trend,ratio:price/trend});
    }
    return {latest,cohorts};
  }
  function percentile(values,p){
    if(!values.length)return null;
    const sorted=[...values].sort((a,b)=>a-b),i=(sorted.length-1)*p,lo=Math.floor(i),hi=Math.ceil(i);
    return sorted[lo]+(sorted[hi]-sorted[lo])*(i-lo);
  }
  function discoveryNMCheck(c,evidence,today,threshold){
    const exact=c.canPrefill&&c.status!=="ambiguous";
    if(!exact)return null;
    const k=priceKey({nomCarte:c.trackName,edition:c.edition,langue:c.language});
    // A prior observation on this exact printing/language can itself reach the
    // threshold (including a manual special card), independently of the Trend.
    const manual=["NM","EX"].map(g=>evidence.latest.get(JSON.stringify([k,g]))).find(r=>r&&r.price>=threshold);
    if(manual)return {kind:"observed",grade:manual.grade,price:manual.price,date:manual.date};
    // Do not infer this edition's NM from Revised / Italian proxies or a Scryfall
    // ungraded quote. The catalogue's raw price and crossing remain untouched.
    const trend=positive(c.price);
    if(c.priceType!=="indicative"||c.priceSource!=="Cardmarket Trend"||
      !recent(c.priceDate,today,14)||!trend||trend<threshold*.4||trend>=threshold)return null;
    const group=evidence.cohorts.get(JSON.stringify([editionKey(c.edition),langKey(c.language)]))||[];
    const peers=group.filter(r=>r.trend>=trend/2&&r.trend<=trend*2).map(r=>r.ratio);
    if(peers.length>=10){
      const midpoint=trend*median(peers),high=trend*percentile(peers,.75);
      if(high>=threshold)return {kind:"cohort",grade:"NM",midpoint,high,count:peers.length,strong:midpoint>=threshold};
    }
    // A separate verification list for near-threshold quotes, even where no
    // sufficiently comparable real NM observations exist. No fabricated NM.
    return trend>=threshold*.6?{kind:"near",grade:"NM"}:null;
  }
  function discoveries(input,threshold=5) {
    const rows=catalogueIndex(input),today=input.today||parisToday();
    const unfollowed=rows.filter(c=>c.status!=="followed");
    const above=unfollowed.filter(c=>positive(c.price)>=threshold&&recent(c.priceDate,today,14))
      .sort((a,b)=>(a.priceType==="proxy")-(b.priceType==="proxy")||Boolean(b.crossedAt)-Boolean(a.crossedAt)||b.price-a.price||a.nomCarte.localeCompare(b.nomCarte));
    const aboveKeys=new Set(above.map(c=>c.key)),evidence=discoveryGradeEvidence(input,today);
    const extra=unfollowed.filter(c=>!aboveKeys.has(c.key)).map(c=>({...c,nmCheck:discoveryNMCheck(c,evidence,today,threshold)})).filter(c=>c.nmCheck);
    const order=c=>c.nmCheck.kind==="observed"?0:c.nmCheck.strong?1:2;
    const nm=extra.filter(c=>c.nmCheck.kind!=="near").sort((a,b)=>order(a)-order(b)||
      (b.nmCheck.price??b.nmCheck.high)-(a.nmCheck.price??a.nmCheck.high)||a.nomCarte.localeCompare(b.nomCarte));
    const near=extra.filter(c=>c.nmCheck.kind==="near").sort((a,b)=>b.price-a.price||a.nomCarte.localeCompare(b.nomCarte));
    return {above,nm,near,missing:unfollowed.filter(c=>!positive(c.price)||!recent(c.priceDate,today,14)||c.priceType==="proxy"&&c.price<threshold),
      covered:rows.length,unfollowed:unfollowed.length};
  }
  function comparePrintings(input,query,grade="NM",options={}) {
    if(!["NM","EX"].includes(grade))throw Error("Grade non reconnu");
    const today=options.today||input.today||parisToday(), name=baseName(query);
    if(!name)return [];
    const universe=trackedUniverse(input).filter(c=>!excluded(c,true));
    const directById=groupBy(universe.filter(c=>directTrend(c)),c=>String(c.cardmarketId));
    const sharedIds=new Set([...directById].filter(([,g])=>new Set(g.map(stockKey)).size>1).map(([id])=>id));
    const current=options.adjustedPoints||analyze(prepare(input,{today,mode:grade+"Estimated",includeItalian:true}).rows,"adjusted").flatMap(e=>e.points);
    const adjusted=new Map(current.map(p=>[p.key,p]));
    const stocks=groupBy((input.stocks||[]).filter(s=>validStock(s)&&age(s.observationDate,today)>=0),stockKey);
    const observations=groupBy(input.observations||[],stockKey);
    const catalogue=catalogueIndex(input).filter(c=>baseName(c.nomCarte)===name);
    const byPrinting=groupBy(universe.filter(c=>baseName(c.nomBase||c.nomCarte)===name),stockKey);
    const result=[];
    for(const [key,matches] of byPrinting){
      const latest=(stocks.get(key)||[]).sort((a,b)=>b.observationDate.localeCompare(a.observationDate))[0];
      const valid=latest&&new Set(stocks.get(key).filter(s=>s.observationDate===latest.observationDate).map(s=>s.availableCount)).size===1;
      const stock=valid?latest:null;
      const p=chooseGrade(matches,observations.get(key)||[],stock||{langue:languageHint(matches[0].edition)},input.generatedAt,
        {today,mode:grade+"Estimated",timing:"current",language:"auto"},new Map(),sharedIds);
      const card=p?.card||matches[0],a=adjusted.get(key);
      const confidence=p&&p.card.pricingConfidence!==null&&p.card.pricingConfidence!==undefined&&Number.isFinite(Number(p.card.pricingConfidence))?Number(p.card.pricingConfidence):null;
      const cat=catalogue.find(c=>c.matches.some(v=>stockKey(v)===key));
      result.push({name:displayVariant(card.nomCarte,trackedVersion(card)),edition:card.edition,language:p?.langue||card.langue,price:p?.price??null,
        priceType:p?"estimated":"missing",priceDate:p?.priceDate||null,weak:p?.quality==="indirect_unconfirmed"||(confidence!==null&&confidence<50),
        owned:matches.some(isOwned),tracked:true,stock:stock?.availableCount??null,stockDate:stock?.observationDate||null,stockAge:stock?age(stock.observationDate,today):null,
        adjusted:a&&p&&a.price===p.price&&langKey(a.langue)===langKey(p.langue)?a:null,collectorNumber:cat?.collectorNumber||"",verifiedVersion:cat?.verifiedVersion||null,key});
    }
    for(const c of catalogue.filter(c=>c.status!=="followed")){
      result.push({name:c.trackName,edition:c.edition,language:c.language,price:recent(c.priceDate,today,14)?positive(c.price):null,
        priceType:c.priceType,priceDate:c.priceDate,weak:true,owned:false,tracked:false,stock:null,stockDate:null,stockAge:null,
        adjusted:null,collectorNumber:c.collectorNumber,key:c.key,status:c.status,sourceEdition:c.sourceEdition,priceSource:c.priceSource,variantCount:c.variantCount,verifiedVersion:c.verifiedVersion,canPrefill:c.canPrefill});
    }
    result.sort((a,b)=>(a.adjusted?.reprintDeviation??Infinity)-(b.adjusted?.reprintDeviation??Infinity)||
      (a.priceType!=="estimated")-(b.priceType!=="estimated")||(a.price??Infinity)-(b.price??Infinity)||a.edition.localeCompare(b.edition));
    return result;
  }
  // V7: historical comparisons of the SAME printing. All dates remain actual
  // observation/snapshot dates. No new quotes, no demand score, no interpolation.
  const EVOLUTION_MODES=new Set(["NMEstimated","EXEstimated","NMObserved","EXObserved","trend"]);
  function evolutionKey(c) {
    if(!c||!c.nomCarte||!c.edition)return null;
    const name=String(c.nomCarte).trim();
    const suffix=name.match(/\s*\(V\.?\s*(\d+)\)\s*$/i);
    const raw=String(c.version||c.variant||"").trim();
    const version=raw.match(/^\(?V\.?\s*(\d+)\)?$/i);
    // Do not guess if the version field disagrees with the explicit name.
    if(raw&&!version)return null;
    if(suffix&&version&&Number(suffix[1])!==Number(version[1]))return null;
    const v=suffix||version;
    const exact=v?name.replace(/\s*\(V\.?\s*\d+\)\s*$/i,"").trim()+" (V."+Number(v[1])+")":name;
    return stockKey({nomCarte:exact,edition:c.edition});
  }
  const evolutionPriceKey=(key,lang)=>JSON.stringify([key,langKey(lang)]);
  function evolutionCatalogue(input, today=parisToday()) {
    const cards=trackedUniverse(input).filter(c=>!excluded(c,true)&&evolutionKey(c));
    const groups=groupBy(cards,evolutionKey);
    const byStock=groupBy((input.stocks||[]).filter(s=>validStock(s)&&evolutionKey(s)&&recent(s.observationDate,today,Infinity)),evolutionKey);
    const entries=[];
    for(const [key,cards] of groups){
      const identity=cards[0], dates=groupBy(byStock.get(key)||[],s=>dateOnly(s.observationDate));
      const stocks=[...dates].sort((a,b)=>a[0].localeCompare(b[0])).map(([date,rows])=>{
        const values=new Set(rows.map(s=>s.availableCount));
        const languages=new Set(rows.map(s=>langKey(s.langue)).filter(Boolean));
        return {date,stock:values.size===1?[...values][0]:null,conflict:values.size!==1,langue:languages.size===1?rows.find(r=>r.langue)?.langue:null};
      });
      const languages=[...new Map(cards.filter(c=>c.langue).map(c=>[langKey(c.langue),c.langue])).values()].sort((a,b)=>a.localeCompare(b));
      const preferred=chooseLanguage(cards,{langue:stocks.at(-1)?.langue},"auto");
      const normalizedName=JSON.parse(key)[0], v=normalizedName.match(/\(v\.(\d+)\)$/i);
      const name=v?String(identity.nomCarte).replace(/\s*\(V\.?\s*\d+\)\s*$/i,"")+" (V."+v[1]+")":identity.nomCarte;
      entries.push({key,name,edition:identity.edition,editionKey:editionKey(identity.edition),languages,preferredLanguage:preferred,
        owned:cards.some(isOwned),stocks,cards,variant:!!v});
    }
    return entries.sort((a,b)=>a.name.localeCompare(b.name,"fr")||a.edition.localeCompare(b.edition,"fr"));
  }
  // One latest pair per exact impression, regardless of languages. This is
  // a descriptive census of the repeated readings, not a random market sample.
  function stockMovementOverview(entries, minDays=10, maxDays=21) {
    const pairs=[];let repeated=0,invalid=0;
    for(const entry of entries){
      if(entry.stocks.length<2)continue;
      repeated++;
      const [from,to]=entry.stocks.slice(-2);
      const days=age(from.date,to.date);
      if(!Number.isFinite(days)||days<=0||from.conflict||to.conflict||
        !Number.isSafeInteger(from.stock)||!Number.isSafeInteger(to.stock)||from.stock<0||to.stock<0){invalid++;continue;}
      if(days<minDays||days>maxDays)continue;
      const absolute=to.stock-from.stock;
      pairs.push({key:entry.key,name:entry.name,edition:entry.edition,from,to,days,absolute,
        pct:from.stock>0?absolute/from.stock*100:null});
    }
    const percentages=pairs.filter(p=>p.pct!==null),down=pairs.filter(p=>p.absolute<0).length,
      up=pairs.filter(p=>p.absolute>0).length;
    const drops=percentages.filter(p=>p.absolute<0).sort((a,b)=>a.pct-b.pct||a.absolute-b.absolute||a.name.localeCompare(b.name));
    return {repeated,invalid,pairs:pairs.length,percentages:percentages.length,down,up,flat:pairs.length-down-up,
      medianPct:median(percentages.map(p=>p.pct)),down5:drops.filter(p=>-p.absolute*20>=p.from.stock).length,
      down10:drops.filter(p=>-p.absolute*10>=p.from.stock).length,drops};
  }
  function evolutionIndex(input, mode="NMEstimated", today=parisToday(), entries=evolutionCatalogue(input,today)) {
    if(!EVOLUTION_MODES.has(mode))throw Error("Source historique inconnue.");
    const byKey=new Map(entries.map(e=>[e.key,e]));
    const allCards=entries.flatMap(e=>e.cards);
    // Only a unique ID -> exact printing AND language association is eligible
    // for the compact owned/estimated snapshot archive.
    const idKeys=new Map();
    for(const c of allCards){
      if(c.id===null||c.id===undefined||!c.langue)continue;
      const id=String(c.id), key=evolutionPriceKey(evolutionKey(c),c.langue);
      if(!idKeys.has(id))idKeys.set(id,new Set());
      idKeys.get(id).add(key);
    }
    const byPriceKey=new Map();
    const accept=(key,lang,date,price)=>{
      const entry=byKey.get(key),d=dateOnly(date),p=positive(price);
      if(!entry||!d||!recent(d,today,Infinity)||p===null)return;
      if(mode!=="trend"&&!entry.languages.some(l=>langKey(l)===langKey(lang)))return;
      const pk=evolutionPriceKey(key,lang);
      if(!byPriceKey.has(pk))byPriceKey.set(pk,new Map());
      const days=byPriceKey.get(pk);
      if(!days.has(d))days.set(d,new Set());
      days.get(d).add(p);
    };
    const directById=groupBy(allCards.filter(c=>directTrend(c)),c=>String(c.cardmarketId));
    const sharedIds=new Set([...directById].filter(([,a])=>new Set(a.map(evolutionKey)).size>1).map(([id])=>id));
    const trendIds=new Map();
    if(mode==="trend"){
      for(const entry of entries){
        const ids=new Set(entry.cards.filter(c=>directTrend(c)&&!sharedIds.has(String(c.cardmarketId))).map(c=>String(c.cardmarketId)));
        if(ids.size===1)trendIds.set(entry.key,[...ids][0]);
      }
      // Never use external series or observations with a missing/different
      // Cardmarket ID. No English proxy can stand in for FWB/Italian.
      for(const h of [...(input.trendHistory||[]),...(input.trackedHistory||[])]){
        const key=evolutionKey(h);
        if(!key||!trendIds.has(key)||String(h.cardmarketId)!==trendIds.get(key))continue;
        accept(key,"Toutes",h.date,h.trendPrice);
      }
    }else if(mode.endsWith("Observed")){
      for(const o of input.observations||[]){
        if(norm(o.condition)!==norm(mode.slice(0,2)))continue;
        accept(evolutionKey(o),o.langue,o.observationDate,o.observedMinPrice);
      }
    }else {
      const grade=mode.slice(0,2);
      for(const h of input.estimatedHistory||[]){
        const keys=idKeys.get(String(h.cardId));
        if(!keys||keys.size!==1)continue;
        const [key,lang]=JSON.parse([...keys][0]);
        if(h.nomCarte&&h.edition&&evolutionKey(h)!==key)continue;
        if(h.langue&&langKey(h.langue)!==lang)continue;
        accept(key,lang,h.date,h.estimatedByCondition?.[grade]);
      }
      for(const h of input.trackedHistory||[]){
        // Tracked snapshots have an explicit printing and language; no
        // cross-version/name fallback, and no estimatedPrice-only fallback.
        const key=evolutionKey(h);
        if(!key||!h.langue)continue;
        accept(key,h.langue,h.date,h.estimatedByCondition?.[grade]);
      }
    }
    const series=new Map();
    for(const [key,days] of byPriceKey){
      series.set(key,[...days].sort((a,b)=>a[0].localeCompare(b[0])).map(([date,values])=>{
        // Several offers of the same grade/day: take the observed minimum.
        // Conflicting estimates/Trends cannot be treated as an average.
        const observed=mode.endsWith("Observed"),ok=observed||values.size===1;
        return {date,price:ok?(observed?Math.min(...values):[...values][0]):null,conflict:!ok};
      }));
    }
    return {mode,today,entries,byKey,series,trendIds};
  }
  function previousPrice(series, date, maxGap) {
    let lo=0,hi=series.length;
    while(lo<hi){const mid=(lo+hi)>>1;if(series[mid].date<=date)lo=mid+1;else hi=mid;}
    const p=series[lo-1];
    if(!p||!recent(p.date,date,maxGap))return {price:null,priceDate:null,priceGap:null,priceStatus:"missing"};
    return {price:p.price,priceDate:p.date,priceGap:age(p.date,date),priceStatus:p.conflict?"conflict":"matched"};
  }
  const direction=n=>n>0?"up":n<0?"down":"flat";
  function evolutionChange(old,value){
    if(old===null||value===null||old===undefined||value===undefined)return null;
    const absolute=value-old;
    return {absolute,pct:old>0?(value/old-1)*100:null,direction:direction(absolute)};
  }
  function evolutionInterval(first,last) {
    if(!first||!last)return null;
    const stock=evolutionChange(first.stock,last.stock);
    // A single reused price point cannot document a change over the interval.
    const price=first.priceDate&&last.priceDate&&first.priceDate!==last.priceDate?
      evolutionChange(first.price,last.price):null;
    const code=stock&&price?"price_"+price.direction+"_stock_"+stock.direction:"incomplete";
    let reason="";
    if(!stock)reason="Relevé de stock contradictoire";
    else if(first.priceStatus==="conflict"||last.priceStatus==="conflict")reason="Prix contradictoires à une date";
    else if(first.price===null||last.price===null)reason="Prix historique manquant à une date";
    else if(!price)reason="Même date de prix pour les deux stocks";
    return {from:first,to:last,days:age(first.date,last.date),stock,price,code,reason};
  }
  function analyzeEvolution(index,key,language="auto",maxGap=30){
    const entry=index.byKey.get(key);
    if(!entry)return null;
    const chosen=index.mode==="trend"?"Toutes":language==="auto"?entry.preferredLanguage:entry.languages.find(l=>langKey(l)===langKey(language));
    const series=chosen?index.series.get(evolutionPriceKey(key,chosen))||[]:[];
    const gap=[0,7,30].includes(Number(maxGap))?Number(maxGap):30;
    const dates=entry.stocks.map(s=>({...s,...previousPrice(series,s.date,gap)}));
    const intervals=dates.slice(1).map((s,i)=>evolutionInterval(dates[i],s));
    // Last two entries, never skipping a contradictory/latest date to
    // produce a more favorable comparison.
    const latest=intervals.at(-1)||null;
    return {key,entry,mode:index.mode,language:chosen||null,maxGap:gap,series,dates,intervals,latest,
      trendId:index.trendIds.get(key)||null};
  }

  return {stockKey,editionKey,langKey,baseName,excluded,languageHint,parisToday,prepare,fit,fitAdjusted,analyze,peerCompare,ageConfidence,MIN_SAMPLE,
    withReprints,catalogueEligible,rejectSharedVariantPrices,catalogueFallback,catalogueRows,catalogueIndex,discoveries,comparePrintings,evolutionKey,evolutionCatalogue,stockMovementOverview,evolutionIndex,analyzeEvolution};
});
