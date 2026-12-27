"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const {buildStockValidation,buildPairs,spearman,matched,nonOverlapping}=require("../analytics/stockValidation");
const {buildPanel}=require("../analytics/buildStockReferencePanel");
const {radarKey,stockKey}=require("../marketStockStore");
const day=86400000,origin=Date.parse("2026-01-01")/day,iso=d=>new Date((origin+d)*day).toISOString().slice(0,10);
function fixture(){
  const cards=[],stocks=[],history={cardmarketMetric:"TREND",cards:{}};
  const add=({name,n0=100,n1=80,price=10,change=10,future=10,start=0,end=15,id,edition="Unlimited",langue="English",omitFuture=false})=>{
    const row={nomCarte:name,edition,langue};cards.push(row);
    const p=price*(1+change/100);
    history.cards[radarKey(row)]={...row,mapping:{cardmarketProductId:id||cards.length},cardmarket:[
      {date:iso(start),price},{date:iso(end),price:p},...omitFuture?[]:[{date:iso(end+30),price:p*(1+future/100)},{date:iso(end+60),price:p*(1+future/100)}]]};
    stocks.push({...row,observationDate:iso(start),availableCount:n0},{...row,observationDate:iso(end),availableCount:n1});
    return row;
  };
  return {cards,stocks,history,add};
}
test("Spearman handles ties and undefined constant vectors",()=>{
  assert.equal(spearman([[1,4],[2,3],[3,2],[4,1]]),-1);
  assert.equal(spearman([[1,4],[1,3],[1,2]]),null);
  assert.equal(spearman([[1,1],[1,1],[3,3]]),1);
});
test("contemporaneous and mature forward correlations, counts, no future leakage",()=>{
  const f=fixture();
  for(let i=0;i<5;i++)f.add({name:"Card "+i,n1:60+i*20,change:20-i*10,future:20-i*10});
  const early=buildStockValidation(f.history,f.cards,f.stocks,iso(20));
  const b=early.populations[0].buckets[0];
  assert.equal(b.concurrent.rho,-1);
  assert.equal(b.concurrent.names,5);
  assert.equal(b.future[0].rho,null);
  assert.equal(b.future[0].pending,5);
  assert.equal(b.concurrent.insufficient,true);
  assert.equal(b.concurrent.interval,null);
  const late=buildStockValidation(f.history,f.cards,f.stocks,iso(80)).populations[0].buckets[0];
  assert.equal(late.future[0].rho,-1);assert.equal(late.future[1].rho,-1);
  assert.equal(late.future[0].pending,0);assert.equal(late.future[0].names,5);
  assert.equal(late.monthly[0].month,"2026-01");
  assert.equal(late.monthly[0].stockMedian,0);
});
test("matched future returns isolate stock effect from already rising prices; same edition, pre-outcome controls only",()=>{
  const f=fixture();
  f.add({name:"Signal",n1:70,change:10,future:20});
  f.add({name:"Control A",n1:100,change:10,future:0});
  f.add({name:"Control B",n1:101,change:12,future:4});
  f.add({name:"Other edition",n1:100,change:10,future:100,edition:"Revised"});
  f.add({name:"Later observation",n1:100,start:1,end:16,change:10,future:100});
  f.add({name:"Stock increase",n1:130,change:10,future:100});
  f.add({name:"Different price momentum",n1:100,change:30,future:100});
  const b=buildStockValidation(f.history,f.cards,f.stocks,iso(80)).populations[0].buckets[0];
  assert.equal(b.matched[0].pairs,1);assert.equal(b.matched[0].controlNames,2);
  assert.equal(b.matched[0].signalMedian,20);assert.equal(b.matched[0].controlMedian,2);assert.equal(b.matched[0].excess,18);
  assert.equal(b.matched[0].insufficient,true);
  assert.equal(b.groups.find(g=>g.id==="down-up").d30.names,1);
});
test("matched controls fixed before outcome availability; no replacement from later stock dates",()=>{
  const f=fixture();
  f.add({name:"Signal",n1:70,change:10,future:20});
  f.add({name:"Control A",n1:100,change:10,future:0,omitFuture:true});
  f.add({name:"Control B",n1:100,change:10,future:4});
  f.add({name:"Later control",n1:100,start:1,end:16,change:10,future:100});
  const b=buildStockValidation(f.history,f.cards,f.stocks,iso(80)).populations[0].buckets[0];
  assert.equal(b.matched[0].eligible,1);assert.equal(b.matched[0].matched,1);
  assert.equal(b.matched[0].pairs,0);assert.equal(b.matched[0].excess,null);
});
test("uses distinct exact printing, excludes shared IDs, conflicting dates and pre-identity prices",()=>{
  const f=fixture();
  f.add({name:"Shared A",id:9});f.add({name:"Shared B",id:9});
  const conflict=f.add({name:"Conflict",id:10});
  f.stocks.push({...conflict,observationDate:iso(15),availableCount:55});
  const cutoff=f.add({name:"Repaired",id:11});
  f.history.cards[radarKey(cutoff)].mapping.cardmarketValidFrom=iso(5);
  const exact=f.add({name:"Exact",id:12});
  f.stocks.push({...exact,observationDate:iso(15),availableCount:80,langue:"French"});
  const result=buildPairs(f.history,f.cards,f.stocks,iso(80));
  assert.deepEqual(result.pairs.map(r=>r.key),[stockKey(exact)]);
});
test("panel is prospectively measured from its inception, separately from historical selected cards",()=>{
  const f=fixture(),old=f.add({name:"Old"}),now=f.add({name:"New",start:20,end:35});
  const p={startDate:iso(20),cards:[old,now]};
  const r=buildStockValidation(f.history,f.cards,f.stocks,iso(100),p);
  assert.equal(r.panel.active,2);assert.equal(r.panel.oneOrMore,1);assert.equal(r.panel.twoOrMore,1);
  assert.equal(r.populations[0].buckets[0].concurrent.pairs,2);
  assert.equal(r.populations[1].buckets[0].concurrent.pairs,1);
  assert.equal(buildStockValidation({...f.history,cardmarketMetric:"AVG1"},f.cards,f.stocks,iso(100),p).status,"trend-unavailable");
  assert.equal(buildStockValidation(f.history,f.cards,null,iso(100),p).status,"stocks-unavailable");
});
test("overlapping prospective outcomes from the same card name are not duplicated",()=>{
  const rows=[{base:"a",key:"1",end:0},{base:"a",key:"2",end:10},{base:"a",key:"3",end:30},{base:"b",key:"4",end:10}];
  assert.deepEqual(nonOverlapping(rows,30).map(r=>r.key),["1","4","3"]);
});
test("reference panel is deterministic and contains 30 distinct names in five price bands",()=>{
  const watchlistCards=[];
  for(const [band,p] of [5,20,50,100,250].entries())for(let i=0;i<9;i++)watchlistCards.push({nomCarte:"Card "+band+"-"+i,edition:i%2?"Revised":"Unlimited",langue:"English",cardmarketId:band*100+i+1,marketReferenceType:"same_printing_market",usesExternalReference:false,trendPrice:p});
  const args={generatedAt:iso(0),watchlistCards};
  const p=buildPanel(args,iso(1));assert.deepEqual(p,buildPanel({...args,watchlistCards:[...watchlistCards].reverse()},iso(1)));
  assert.equal(p.cards.length,30);
  assert.equal(new Set(p.cards.map(c=>c.nomCarte)).size,30);
  for(const band of new Set(p.cards.map(c=>c.band)))assert.equal(p.cards.filter(c=>c.band===band).length,6);
  const installed=require("../../frontend/data/stock-reference-panel.json");
  assert.equal(installed.cards.length,30);
  assert.equal(new Set(installed.cards.map(c=>c.nomCarte)).size,30);
});

test("future stocks and prices after report date cannot enter a historical analysis",()=>{
  const f=fixture();f.add({name:"Future",start:20,end:40});f.add({name:"Current",start:0,end:15});
  const r=buildStockValidation(f.history,f.cards,f.stocks,iso(20));
  assert.equal(r.coverage.oneOrMore,2);
  assert.equal(r.coverage.twoOrMore,1);
  assert.equal(r.coverage.alignedPairs,1);
  assert.equal(r.populations[0].buckets[0].future[0].pairs,0);
});

test("pre-catchup cohort: stable price and falling stock compared with stable stock and stable price",()=>{
  const f=fixture();
  f.add({name:"Precursor",n1:70,change:1,future:15});
  f.add({name:"Flat A",n1:100,change:0,future:0});
  f.add({name:"Flat B",n1:99,change:2,future:4});
  f.add({name:"Rising",n1:100,change:10,future:100});
  const b=buildStockValidation(f.history,f.cards,f.stocks,iso(80)).populations[0].buckets[0];
  const r=b.matched.find(x=>x.kind==="stable"&&x.horizon===30);
  assert.equal(r.pairs,1);assert.equal(r.signalMedian,15);assert.equal(r.controlMedian,2);assert.equal(r.excess,13);
});
test("bootstrap interval remains absent until sufficient independent names and weeks; reproducible with adequate coverage",()=>{
  const f=fixture();
  for(let i=0;i<30;i++)f.add({name:"Distinct "+i,start:(i%6)*7,end:15+(i%6)*7,n1:60+i*2,change:20-i,future:20-i});
  const r=buildStockValidation(f.history,f.cards,f.stocks,iso(130)).populations[0].buckets[0];
  assert.equal(r.concurrent.names,30);assert.equal(r.concurrent.weeks,6);
  assert.equal(r.concurrent.insufficient,false);assert.deepEqual(r.concurrent.interval,[-1,-1]);
  assert.deepEqual(r.future[0].interval,[-1,-1]);
});
