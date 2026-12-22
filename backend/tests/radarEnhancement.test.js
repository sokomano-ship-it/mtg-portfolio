"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const vm=require("node:vm");
const {stockKey}=require("../marketStockStore");
const {stockSummaries,enrichStock,priorities}=require("../analytics/radarStock");
const {exactVariant,reconcile,safeEntry}=require("../analytics/radarIdentity");
const {inspectVariant}=require("../pricingEngine/variantIdentity");
const {backtest,series,trend,stats}=require("../analytics/radarBacktest");
const card={nomCarte:"Rukh Egg (V.2)",edition:"Arabian Nights",langue:"English"};
test("variant selection uses independent verified ID; wrong historical identity excluded without rewriting rows",()=>{
  const v1={...card,nomCarte:"Rukh Egg (V.1)"};
  const match=inspectVariant(card),other=inspectVariant(v1);
  const a={uuid:"bad",language:"English",identifiers:{mcmId:other.entry.cardmarketId,tcgplayerProductId:7}};
  const b={uuid:"good",language:"English",identifiers:{mcmId:match.entry.cardmarketId,tcgplayerProductId:8}};
  const selected=exactVariant(card,[a,b]);
  assert.equal(selected.card,b);
  assert.notEqual(selected.productId,String(other.entry.cardmarketId));
  assert.equal(exactVariant(card,[a]).card,null);
  assert.equal(exactVariant({...card,nomCarte:"Stone-Throwing Devils (V.2)"},[a,b]).productId,null);
  const points=[{date:"2026-01-01",price:99}], old={mapping:{mtgjsonUuid:"bad",cardmarketProductId:String(other.entry.cardmarketId),tcgplayerProductId:7},cardmarket:points,tcg:points,cardmarketCurrent:{trend:99}};
  assert.equal(safeEntry(card,old).cardmarket.length,0);
  const next=reconcile(old,{mtgjsonUuid:"good",cardmarketProductId:selected.productId,tcgplayerProductId:8},"2026-12-22",card);
  assert.equal(next.cardmarket.length,0);assert.equal(next.tcg.length,0);assert.equal(next.cardmarketCurrent,null);
  assert.equal(next.mapping.cardmarketValidFrom,"2026-12-22");
  assert.deepEqual(old.cardmarket,points);
  const rebuilt=safeEntry(card,{...next,cardmarket:[...points,{date:"2026-12-22",price:40}]});
  assert.deepEqual(rebuilt.cardmarket,[{date:"2026-12-22",price:40}]);
});
test("stock only counts real dates, same impression across languages, zero remains valid and variants separate",()=>{
  const mk=(d,n,c=card)=>({...c,observationDate:d,availableCount:n});
  const data=stockSummaries([mk("2026-01-01",100),mk("2026-02-01",0),mk("2026-02-01",0,{...card,langue:"French"}),
    mk("2026-02-02",50,{...card,nomCarte:"Rukh Egg (V.1)"}),mk("2030-01-01",10)],"2026-12-22");
  const val=data.get(stockKey(card));
  assert.equal(data.size,2);assert.equal(val.count,0);assert.equal(val.observations,2);assert.equal(val.changePct,-100);
  const only=data.get(stockKey({...card,nomCarte:"Rukh Egg (V.1)"}));
  assert.equal(only.changePct,null);assert.equal(only.previousDate,null);
  const zero=stockSummaries([mk("2026-01-01",0),mk("2026-02-01",10)],"2026-12-22").get(stockKey(card));
  assert.equal(zero.changePct,null);assert.equal(zero.changeCount,10);
  const enriched=enrichStock(val,[{date:"2025-12-31",price:20},{date:"2026-01-31",price:30},{date:"2026-02-02",price:500}]);
  assert.equal(enriched.trendChangePct,50);assert.equal(enriched.trendDate,"2026-01-31");
  assert.equal(enrichStock(val,[{date:"2026-02-02",price:500}]).trendChangePct,undefined);
});
test("stock priorities require genuine recent price signals and do not duplicate languages",()=>{
  const m={tcg:{latestDate:"2026-12-20",currentPriceEur:20,horizons:{"30d":{available:true,trendPct:12},"14d":{available:true,trendPct:8}}},
    cardmarket:{latestDate:"2026-12-21",cardmarketTrend:15,horizons:{"30d":{available:true,trendPct:0}}}};
  const rows=[{...card,marketRadar:m},{...card,langue:"French",marketRadar:m},
    {...card,nomCarte:"Missing EU",marketRadar:{...m,cardmarket:{...m.cardmarket,horizons:{"30d":{available:true,trendPct:null}}}}},
    {...card,nomCarte:"Stale",marketRadar:{...m,tcg:{...m.tcg,latestDate:"2026-11-01"}}},
    {...card,nomCarte:"Bulk",marketRadar:{tcg:{...m.tcg,currentPriceEur:.2},cardmarket:{...m.cardmarket,cardmarketTrend:.1}}}];
  const result=priorities(rows,"2026-12-22");
  assert.equal(Object.keys(result.signals).length,1);assert.equal(result.signals[stockKey(card)].score,4);
});
test("trend uses only past points; actual future returns and matched controls, no cheap cards",()=>{
  function points(start,scale=0,n=120){return Array.from({length:n},(_,i)=>({date:new Date(Date.UTC(2026,0,1+i)).toISOString().slice(0,10),price:start*(1+scale*i)}));}
  const before=series(points(10,.01)), d=Date.parse("2026-02-15")/86400000;
  const orig=trend(before,d,30);before.set(d+1,10000);assert.equal(trend(before,d,30),orig);
  const cards={};
  for(let i=0;i<15;i++){
    const us=points(10,i<5?.02:0), eu=points(i===14?1:10,i<5?.001:0);
    cards[i]={nomCarte:"Card "+i,edition:"Unlimited",langue:"English",mapping:{mtgjsonUuid:"uuid"+i,tcgplayerProductId:i+1,cardmarketProductId:i+1},tcg:us,cardmarket:eu};
  }
  const r=backtest({cardmarketMetric:"TREND",cards});
  assert.equal(r.printings,15);
  const lead=r.results.find(s=>s.id==="us-lead"&&s.horizon===14);
  assert.ok(lead.events>0);assert.ok(lead.events<lead.eligible+1);assert.ok(lead.medianExcess>0);
  assert.equal(lead.insufficient,true); // only five unique signal card names
  assert.equal(backtest({cardmarketMetric:"AVG1",cards}).results.length,0);
});
test("frontend distinguishes missing estimate and gap from zero and labels sparse stock without fabricating a trend",()=>{
  const code=fs.readFileSync(path.join(__dirname,"../../frontend/script.js"),"utf8");
  const grab=(name,next)=>code.slice(code.indexOf("function "+name+"("),code.indexOf("function "+next+"("));
  const ctx=vm.createContext({radarStockStatus:"available",normalizeText:s=>String(s).toLowerCase()});
  vm.runInContext(grab("getRadarGroupValues","parseRadarNumericFilter")+
    grab("radarPrintingCount","updateRadarLevelCounts")+grab("formatRadarPercent","getRadarPerformanceClass"),ctx);
  const result=vm.runInContext('getRadarGroupValues({nm:{latestPrice:null},ex:{latestPrice:""},marketRadar:{usEuPct:0,tcg:{horizons:{"14d":{available:true,trendPct:null}}}}})',ctx);
  assert.equal(result.estimatedNM,null);assert.equal(result.estimatedEX,null);assert.equal(result.usEuPct,null);assert.equal(result.tcg14,null);
  assert.match(vm.runInContext('radarStockLabel({date:"2026-12-22",count:0,observations:1,previousDate:null})',ctx),/0 ex.*1 relevé/);
  assert.equal(vm.runInContext('radarPrintingCount([{nomCarte:"Card",edition:"FWB",langue:"French"},{nomCarte:"Card",edition:"Foreign White Bordered",langue:"English"}])',ctx),1);
});
