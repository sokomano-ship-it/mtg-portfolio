"use strict";
const {stockKey}=require("../marketStockStore");
const day=86400000;
function stockSummaries(rows, asOf) {
  const groups=new Map();
  for(const r of rows||[]) {
    const date=r.observationDate, n=r.availableCount;
    if(!/^\d{4}-\d{2}-\d{2}$/.test(date||"") || date>asOf || !Number.isSafeInteger(n)||n<0)continue;
    const k=stockKey(r);
    if(!groups.has(k))groups.set(k,new Map());
    const dates=groups.get(k);
    if(dates.has(date)&&dates.get(date)!==n)dates.set(date,null);
    else if(!dates.has(date))dates.set(date,n);
  }
  const out=new Map();
  for(const [k,dates] of groups){
    const sorted=[...dates].sort((a,b)=>a[0].localeCompare(b[0]));
    const [date,count]=sorted.at(-1), [previousDate,previousCount]=sorted.at(-2)||[null,null];
    const valid=count!==null&&previousCount!==null;
    out.set(k,{date,count,observations:sorted.length,previousDate,previousCount,
      changeCount:valid?count-previousCount:null,
      changePct:valid&&previousCount>0?Math.round((count/previousCount-1)*1000)/10:null,
      ageDays:Math.round((Date.parse(asOf)-Date.parse(date))/day),
      intervalDays:previousDate?Math.round((Date.parse(date)-Date.parse(previousDate))/day):null});
  }
  return out;
}
// Compare exact Trend at or shortly before each actual stock observation.
function enrichStock(stock,series){
  if(!stock||!stock.previousDate||stock.changeCount===null)return stock;
  const near=date=>{
    for(let i=series.length-1;i>=0;i--){
      const p=series[i];
      if(p.date>date)continue;
      if(Date.parse(date)-Date.parse(p.date)>7*day)return null;
      return finite(p.price)>0?p:null;
    }
    return null;
  };
  const previous=near(stock.previousDate),latest=near(stock.date);
  if(!previous||!latest||previous.date>=latest.date)return stock;
  return {...stock,trendChangePct:Math.round((latest.price/previous.price-1)*1000)/10,
    trendPreviousDate:previous.date,trendDate:latest.date};
}
// Two dated observations only. Never extrapolate or annualize a stock change.
function stockPair(stock,asOf){
  if(!stock||!Number.isSafeInteger(stock.count)||stock.count<0||
     !Number.isSafeInteger(stock.previousCount)||stock.previousCount<=0||
     !Number.isSafeInteger(stock.observations)||stock.observations<2)return null;
  const validDate=d=>typeof d==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(Date.parse(d)).toISOString().slice(0,10)===d;
  if(![stock.date,stock.previousDate,asOf].every(validDate))return null;
  const ageDays=(Date.parse(asOf)-Date.parse(stock.date))/day;
  const intervalDays=(Date.parse(stock.date)-Date.parse(stock.previousDate))/day;
  if(ageDays<0||intervalDays<7)return null;
  const horizon=intervalDays<=30?"7–30 j":intervalDays<=90?"31–90 j":intervalDays<=180?"91–180 j":"> 180 j";
  return {ageDays,intervalDays,horizon,date:stock.date,previousDate:stock.previousDate,count:stock.count,previousCount:stock.previousCount,
    dropCount:stock.previousCount-stock.count,dropPct:100*(stock.previousCount-stock.count)/stock.previousCount};
}
function stockThreshold(){
  return {minimumPct:5,minimumCount:2};
}
// Matched descriptive cohort, not a random sample or a statistical test.
// Use at most one median per card name (including variants/reprints).
function stockContext(target,pairs){
  if(target.intervalDays>180||target.ageDays>180)return null;
  const tolerance=target.intervalDays<=30?7:target.intervalDays<=90?14:30;
  const norm=s=>String(s||"").trim().toLowerCase();
  const base=s=>norm(s).replace(/\s*\(v\.?\s*\d+\)\s*$/i,"");
  const median=v=>{const s=[...v].sort((a,b)=>a-b),i=Math.floor(s.length/2);return s.length%2?s[i]:(s[i-1]+s[i])/2;};
  const comparable=p=>base(p.name)!==base(target.name)&&p.horizon===target.horizon&&p.ageDays<=180&&
    p.previousCount>=target.previousCount/2&&p.previousCount<=target.previousCount*2&&
    Math.abs(Date.parse(p.previousDate)-Date.parse(target.previousDate))<=tolerance*day&&
    Math.abs(Date.parse(p.date)-Date.parse(target.date))<=tolerance*day;
  const cohort=(rows,min,scope)=>{
    const groups=new Map();
    for(const p of rows){const k=base(p.name);if(!groups.has(k))groups.set(k,[]);groups.get(k).push(-p.dropPct);}
    if(groups.size<min)return null;
    const m=median([...groups.values()].map(median)),round=x=>Math.round(x*10)/10;
    return {scope,count:groups.size,medianPct:round(m),excessDropPts:round(target.dropPct+m)};
  };
  const peers=pairs.filter(comparable);
  return cohort(peers.filter(p=>norm(p.edition)===norm(target.edition)),5,"Même édition")||cohort(peers,10,"Global");
}
// Exploratory alert, not a probability, a sale count, or a price valuation.
function stockSignal(stock,referencePrice,asOf){
  const pair=stockPair(stock,asOf);
  if(!pair||!Number.isFinite(referencePrice)||referencePrice<5)return null;
  const {dropCount,dropPct,ageDays,intervalDays}=pair;
  const threshold=stockThreshold(pair.previousCount);
  if(dropCount<threshold.minimumCount||dropPct<threshold.minimumPct)return null;
  const pricePct=finite(stock.trendChangePct);
  const trendKnown=pricePct!==null&&stock.trendPreviousDate&&stock.trendDate&&
    stock.trendPreviousDate<stock.trendDate&&stock.trendPreviousDate<=stock.previousDate&&stock.trendDate<=stock.date&&
    Date.parse(stock.previousDate)-Date.parse(stock.trendPreviousDate)<=7*day&&Date.parse(stock.date)-Date.parse(stock.trendDate)<=7*day;
  const trend=trendKnown?pricePct:null;
  const priceState=trend===null?"unknown":trend>=5?"up":trend<=-5?"down":"stable";
  const fresh=ageDays<=30&&intervalDays<=180;
  const eligible=fresh&&priceState!=="down";
  const reobserve=ageDays>30&&ageDays<=180&&intervalDays<=180&&priceState!=="down";
  const severity=dropPct>=20?"strong":dropPct>=10?"important":"notable";
  const label=priceState==="up"?"Stock en baisse · Trend en hausse (tension prix/stock)":
    priceState==="stable"?"Stock en baisse · Trend stable (précurseur potentiel)":
    priceState==="down"?"Stock et Trend en baisse":"Stock en baisse · Trend non comparable";
  return {...pair,...threshold,eligible,fresh,reobserve,severity,priceState,label,dropPct:Math.round(dropPct*10)/10,
    trendPct:trend,trendDate:trendKnown?stock.trendDate:null,trendPreviousDate:trendKnown?stock.trendPreviousDate:null,
    referencePrice,reason:"Variation nette des offres disponibles entre deux relevés réels, pas un volume de ventes ni une preuve de hausse future."};
}
function finite(v){return v!=null&&v!==""&&Number.isFinite(Number(v))?Number(v):null;}
function prioritySignal(row,asOf){
  const m=row.marketRadar||{}, now=Date.parse(asOf);
  const recent=s=>s?.latestDate&&now>=Date.parse(s.latestDate)&&now-Date.parse(s.latestDate)<=7*day;
  const h=(s,d)=>recent(s)&&s.horizons?.[d+"d"]?.available?finite(s.horizons[d+"d"].trendPct):null;
  const us=h(m.tcg,30), eu=h(m.cardmarket,30), u14=h(m.tcg,14);
  // Do not chase fluctuations of bulk cards just because the percentage is high.
  const value=Math.max(finite(m.cardmarket?.cardmarketTrend)||0,finite(m.tcg?.currentPriceEur)||0,finite(row.latestPrice)||0);
  if(value<5)return null;
  const spike=m.tcgOneDay;
  if(spike?.eligible&&recent({latestDate:spike.date}))return {score:3,reason:"Hausse rapide US (1 jour)"};
  if(us!==null&&eu!==null&&us>=10&&u14!==null&&u14>=0&&eu<=5)return {score:4,reason:"Hausse US avant l’Europe"};
  if(eu!==null&&eu>=15)return {score:2,reason:"Hausse Europe ≥ 15 % (30 j)"};
  if(us!==null&&eu!==null&&us>=5&&eu>=5)return {score:2,reason:"Hausse sur les deux marchés"};
  if(us!==null&&us>=20&&u14!==null&&u14>=5)return {score:2,reason:"Hausse US soutenue (30 j)"};
  return null;
}
function priorities(rows,asOf){
  const signals=Object.create(null);
  for(const r of rows){
    const signal=prioritySignal(r,asOf), k=stockKey(r);
    if(signal&&(!signals[k]||signals[k].score<signal.score))signals[k]=signal;
  }
  return {asOf,signals};
}
module.exports={stockSummaries,enrichStock,stockPair,stockContext,stockThreshold,stockSignal,prioritySignal,priorities,finite};
