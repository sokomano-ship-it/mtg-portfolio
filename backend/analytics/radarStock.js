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
module.exports={stockSummaries,enrichStock,prioritySignal,priorities,finite};
