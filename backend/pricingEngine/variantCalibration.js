"use strict";

// Variant-specific calibration. No price magnitude filter, no cross-product
// substitution, no write to historic observations or raw price histories.
const {inspectVariant}=require("./variantIdentity");
const GUIDE="https://downloads.s3.cardmarket.com/productCatalog/priceGuide/price_guide_1.json";
const CONDITIONS=["PO","PL","LP","GD","EX","NM"];
const normalize=v=>String(v||"").trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"");
function key(c){
  const m=inspectVariant(c);
  if(m.reason==="version_name_conflict")return null;
  if(["verified","unverified"].includes(m.status)&&m.key){
    const [edition,name,version]=m.key.split("|");
    return [name+" ("+version+")",edition,c.langue].map(normalize).join("|");
  }
  return [c.nomCarte||c.nomBase,c.edition,c.langue].map(normalize).join("|");
}
const positive=v=>Number.isFinite(Number(v))&&Number(v)>0?Number(v):null;
function dateOnly(v){
  const d=String(v||"").slice(0,10);
  return /^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d?d:null;
}
function marketPrice(row){
  for(const field of ["trendPrice","avg30","avg7","avg1","avgPrice","lowPrice"]){
    const price=positive(row[field]);if(price!==null)return {price,field};
  }
  return null;
}
function sourceProductId(url){
  const prefix=GUIDE+"#idProduct=";
  const s=String(url||"");
  return s.startsWith(prefix)&&/^\d+$/.test(s.slice(prefix.length))?Number(s.slice(prefix.length)):null;
}
function expectedProduct(card){
  const match=inspectVariant(card);
  return match.status==="verified"?Number(match.entry.cardmarketId):null;
}
// Current card metadata isn't provenance for a historical price. Owned
// quotes have the importer's per-row source URL; tracked quotes have an
// explicit marker set only by the exact-product daily importer.
function verifiedCurrentQuote(card,{tracked=false}={}){
  const product=expectedProduct(card);
  if(!product||Number(card.cardmarketId)!==product)return null;
  const sourceId=tracked?Number(card.verifiedPriceProductId):sourceProductId(card.priceSourceUrl||card.sourceUrl);
  const date=dateOnly(tracked?card.priceUpdatedAt:card.marketPriceDate||card.date);
  const quote=marketPrice(card);
  if(sourceId!==product||!date||!quote)return null;
  return {date,anchor:quote.price,field:quote.field,productId:product};
}
function verifiedSnapshotQuote(row){
  const product=expectedProduct(row),date=dateOnly(row.date),quote=marketPrice(row);
  if(!product||Number(row.cardmarketId)!==product||!date||!quote)return null;
  return {date,anchor:quote.price,field:quote.field,productId:product};
}
// Only a genuine quote with its own product ID can be used. The legacy
// card_price_history and external_market_history join current identities
// to past rows; neither provides a per-point product ID.
function buildVariantAnchors({snapshots=[],directQuotes=[],trackedCards=[],today=new Date().toISOString().slice(0,10)}={}){
  const grouped=new Map();
  function add(row,quote,priority){
    if(!quote||quote.date>today)return;
    const k=key(row);if(!k)return;if(!grouped.has(k))grouped.set(k,new Map());
    const dates=grouped.get(k),old=dates.get(quote.date);
    if(!old||priority>old.priority)dates.set(quote.date,{...quote,priority,values:new Set([quote.anchor])});
    else if(priority===old.priority)old.values.add(quote.anchor);
  }
  for(const row of snapshots)add(row,verifiedSnapshotQuote(row),1);
  // Don't borrow c.cardmarketId from present metadata: sourceUrl contains
  // the actual product used on that historic row.
  for(const row of directQuotes){
    const product=sourceProductId(row.sourceUrl),expected=expectedProduct(row),date=dateOnly(row.date),quote=marketPrice(row);
    if(expected&&product===expected&&date&&quote)add(row,{date,anchor:quote.price,field:quote.field,productId:product},2);
  }
  for(const row of trackedCards)add(row,verifiedCurrentQuote(row,{tracked:true}),2);
  const result=new Map();
  for(const [k,dates] of grouped){
    const series=[];
    for(const q of dates.values()){
      // Multiple copies with conflicting values are an ambiguous source,
      // not an outlier to trim. Prefer the tagged importer over legacy
      // snapshots; never choose one of two same-priority conflicting quotes.
      if(q.values.size!==1)continue;
      const {priority,values,...point}=q;series.push(point);
    }
    series.sort((a,b)=>a.date.localeCompare(b.date));result.set(k,series);
  }
  return result;
}
function lastOnOrBefore(series,date){
  if(!date)return null;
  let lo=0,hi=series.length;
  while(lo<hi){const mid=(lo+hi)>>1;if(series[mid].date<=date)lo=mid+1;else hi=mid;}
  return series[lo-1]||null;
}
function observationRows(card,observations){
  const identity=key(card);
  return identity?observations.filter(o=>key(o)===identity&&positive(o.observedMinPrice)!==null&&dateOnly(o.observationDate||o.date||o.createdAt)):[];
}
// Historic ratios use actual dates. When no observation has a matched
// exact-product quote, explicitly initialise a ratio from the observed
// grade level and the FIRST known correct quote. This is a bootstrap,
// not a past quote. The reference date/value stays fixed as new quotes
// arrive, so daily trend variations continue to move the estimate.
function trainVariantCalibration(card,{observations=[],series=[],currentQuote,weightedAverage,today=new Date().toISOString().slice(0,10)}){
  const match=inspectVariant(card);
  if(!["verified","unverified"].includes(match.status))return null;
  const product=expectedProduct(card);
  const rows=observationRows(card,observations).filter(o=>dateOnly(o.observationDate||o.date||o.createdAt)<=today);
  const exact=series.filter(p=>p.productId===product&&p.date<=today&&positive(p.anchor)).sort((a,b)=>a.date.localeCompare(b.date));
  const usable=currentQuote&&currentQuote.productId===product&&currentQuote.date<=today&&positive(currentQuote.anchor);
  const provenance={schemaVersion:1,productId:product,variantKey:match.key,verifiedQuoteCount:exact.length,marketDate:usable?currentQuote.date:null};
  // If the current market price isn't provably from the correct ID,
  // keep observation-only estimates (existing manual path, factor 1).
  if(!usable){
    return {modelType:"manual_only",marketAnchorPrice:null,syntheticAnchor:{factor:1,rawFactor:1,comparableCount:0,source:"variant_observation_only"},byCondition:Object.fromEntries(CONDITIONS.flatMap(condition=>{
      const group=rows.filter(o=>normalize(o.condition)===normalize(condition)).map(o=>({value:Number(o.observedMinPrice),date:dateOnly(o.observationDate||o.date||o.createdAt)}));
      const observed=weightedAverage(group);
      return observed>0?[[condition,{observedPrice:Number(observed.toFixed(2)),observationCount:group.length,firstObservationDate:group.map(o=>o.date).sort()[0],lastObservationDate:group.map(o=>o.date).sort().at(-1)}]]:[];
    })),variantCalibration:{...provenance,mode:"observation_only",bootstrap:null}};
  }
  // Current verified quote is real evidence even if it wasn't yet archived.
  if(!exact.some(p=>p.date===currentQuote.date))exact.push(currentQuote);
  exact.sort((a,b)=>a.date.localeCompare(b.date));
  const bootstrap=exact[0];
  const byCondition={};
  let usedBootstrap=false;
  for(const condition of CONDITIONS){
    const group=rows.filter(o=>normalize(o.condition)===normalize(condition)).map(o=>({value:Number(o.observedMinPrice),date:dateOnly(o.observationDate||o.date||o.createdAt)}));
    const observed=weightedAverage(group);
    if(!(observed>0))continue;
    const paired=group.flatMap(o=>{const p=lastOnOrBefore(exact,o.date);return p?[{value:o.value/p.anchor,date:o.date}]:[];});
    const historical=weightedAverage(paired);
    const ratio=historical||observed/bootstrap.anchor;
    if(!historical)usedBootstrap=true;
    byCondition[condition]={ratioToMarketAnchor:Number(ratio.toFixed(4)),observedPrice:Number(observed.toFixed(2)),observationCount:group.length,historicalRatioCount:paired.length,
      ratioSource:historical?"verified_variant_historical_anchor":"verified_variant_bootstrap",
      ...(historical?{}:{bootstrapDate:bootstrap.date,bootstrapAnchor:bootstrap.anchor})};
  }
  return {modelType:"standard_market_anchor",marketAnchorPrice:currentQuote.anchor,byCondition,
    variantCalibration:{...provenance,verifiedQuoteCount:exact.length,mode:usedBootstrap?"bootstrap":Object.keys(byCondition).length?"historical":"market_only",bootstrap:usedBootstrap?{date:bootstrap.date,anchor:bootstrap.anchor}:null}};
}
function calibrationLabel(cal){
  if(!cal)return "";
  if(cal.mode==="observation_only")return "Variante : observations seules (aucune cotation propre vérifiée)";
  if(cal.mode==="bootstrap")return "Variante : calibration initiale sur cotation propre du "+cal.bootstrap.date+" (pas un prix historique à la date des observations)";
  if(cal.mode==="historical")return "Variante : historique produit exact #"+cal.productId;
  return "Variante : cotation propre #"+cal.productId+" (sans observation)";
}
module.exports={key,expectedProduct,dateOnly,marketPrice,sourceProductId,verifiedCurrentQuote,verifiedSnapshotQuote,buildVariantAnchors,trainVariantCalibration,calibrationLabel};
