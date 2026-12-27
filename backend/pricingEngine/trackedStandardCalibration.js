"use strict";

// Only ordinary, automatic, non-owned tracked printings with an exact
// Cardmarket identity and a per-quote product marker may train this path.
// No old untagged external history, no proxy and no price magnitude filter.
const {validProof}=require("./trackedPrintingIdentity");
const {inspectVariant}=require("./variantIdentity");
const {dateOnly,marketPrice}=require("./variantCalibration");
const MAX_ANCHOR_AGE_DAYS=7;
const key=c=>[c.nomCarte||c.nomBase,c.edition,c.langue].map(v=>String(v||"").trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"")).join("|");
function verifiedTrackedStandardQuote(card) {
  if(!card||inspectVariant(card).status!=="ordinary"||!validProof(card)||
     card.priceMode==="manual"||/manual_only|edition_ratio|fwb|fbb|italian/i.test(String(card.pricingModel||"")))return null;
  const productId=Number(card.cardmarketId);
  const date=dateOnly(card.priceUpdatedAt),quote=marketPrice(card);
  if(Number(card.verifiedPriceProductId)!==productId||!date||!quote)return null;
  return {date,anchor:quote.price,productId};
}
function ageDays(date,earlier) {
  return (Date.parse(date)-Date.parse(earlier))/86400000;
}
// An old published watchlist can supply its real dated quote on the first
// run. It is not a backfill from today's price and must independently pass
// exact identity checks. Never use a price from before a product remapping.
function previousPublishedQuote(card,previous,today) {
  const current=verifiedTrackedStandardQuote(card),old=verifiedTrackedStandardQuote(previous);
  return current&&old&&key(card)===key(previous)&&old.productId===current.productId&&
    old.date<today&&ageDays(today,old.date)<=MAX_ANCHOR_AGE_DAYS?old:null;
}
function buildTrackedStandardAnchors(cards,snapshots,today) {
  const identities=new Map(),conflicts=new Set();
  for(const card of cards){
    const quote=verifiedTrackedStandardQuote(card);
    if(!quote||quote.date>today)continue;
    const k=key(card),previous=identities.get(k);
    if(previous&&previous.productId!==quote.productId)conflicts.add(k);
    if(!previous||quote.date>=previous.date)identities.set(k,quote);
  }
  for(const k of conflicts)identities.delete(k);
  const points=new Map();
  function add(k,date,anchor){
    if(!points.has(k))points.set(k,new Map());
    const series=points.get(k);
    if(!series.has(date))series.set(date,new Set());
    series.get(date).add(anchor);
  }
  for(const row of snapshots){
    if(!row.verifiedTrackedStandardProductId)continue;
    // Historical product marker is written only when the quote itself was
    // verified, never inferred from the current product ID or a legacy row.
    const k=key(row),expected=identities.get(k),date=dateOnly(row.date),quote=marketPrice(row);
    if(!expected||!date||date>today||!quote||
       Number(row.cardmarketId)!==expected.productId||
       Number(row.verifiedTrackedStandardProductId)!==expected.productId)continue;
    add(k,date,quote.price);
  }
  for(const [k,quote] of identities){
    // Keep an already archived same-day anchor stable across reruns.
    if(!points.get(k)?.has(quote.date))add(k,quote.date,quote.anchor);
  }
  return new Map([...points].map(([k,series])=>[k,[...series]
    .filter(([,values])=>values.size===1)
    .map(([date,values])=>({date,anchor:[...values][0]}))
    .sort((a,b)=>a.date.localeCompare(b.date))]));
}
module.exports={key,verifiedTrackedStandardQuote,previousPublishedQuote,buildTrackedStandardAnchors,MAX_ANCHOR_AGE_DAYS};
