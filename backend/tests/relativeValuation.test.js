"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const M=require("../../frontend/relative-valuation-model");
const today="2026-12-13", date="2026-12-10";
const stock=(name,edition="Legends",count=30,langue="English",observationDate=date)=>({nomCarte:name,edition,langue,availableCount:count,observationDate});
const direct=(name,id=1,price=300,edition="Legends",langue="English")=>({nomCarte:name,edition,langue,cardmarketId:id,trendPrice:price,usesExternalReference:false,marketReferenceType:"same_printing_market",marketReferenceRole:"level_and_evolution",referenceEdition:edition,referenceName:name,estimatedByCondition:{NM:price+30,EX:price-30},observationDaysCount:2});
const observed=(name,edition="Legends",langue="English",condition="NM",observedMinPrice=300,observationDate=date)=>({nomCarte:name,edition,langue,condition,observedMinPrice,observationDate});
const prepare=(stocks,watchlist,observations=[],opts={})=>M.prepare({stocks,watchlist,observations,generatedAt:date},{today,mode:"trend",...opts});
test("latest actual stock including zero, no duplication by grade/language, aliases, variant identity",()=>{
  const rows=[stock("Test","FWB",90,"French","2026-11-10"),stock("Test","Foreign White Bordered",0,"Italian"),stock("Test (V.2)","FWB",20,"French")];
  const observations=[observed("Test","Foreign White Border","French"),observed("Test (V.2)","FWB","French","NM",150)];
  const p=prepare(rows,observations,observations,{mode:"NMObserved",language:"French"});
  assert.equal(p.rows.length,2);assert.equal(p.rows.find(r=>r.name==="Test").stock,0);
  assert.equal(p.rows.find(r=>r.name==="Test").previousStock,90);
  assert.notEqual(M.stockKey(rows[0]),M.stockKey(rows[2]));
  assert.equal(M.stockKey(rows[0]),M.stockKey(rows[1]));
  const result=M.analyze(p.rows)[0];
  assert.equal(result.points[0].signal,"unclassified");
});
test("strictly own printing Trend, no Revised/FWB proxy, no duplicate ID across direct printings",()=>{
  const rev=direct("Serendib Efreet",5,9,"Revised");
  const fwb={...rev,edition:"Foreign White Bordered",langue:"French",usesExternalReference:true,marketReferenceType:"same_card_different_printing_proxy"};
  const bad={...direct("Wrong name",6,30),referenceName:"Another card"};
  const reused1=direct("Shared",8,20,"The Dark"),reused2=direct("Shared",8,20,"The Dark Italian","Italian");
  const p=prepare([stock("Serendib Efreet","FWB"),stock("Serendib Efreet","Revised"),stock("Wrong name"),stock("Shared","The Dark"),stock("Shared","The Dark Italian")],[rev,fwb,bad,reused1,reused2],[],{includeItalian:true});
  assert.deepEqual(p.rows.map(r=>r.edition),["Revised"]);
});
test("default excludes Alpha, Beta, Power Nine and Italian editions, not other FBB languages",()=>{
  const names=[["Sol Ring","Alpha"],["Sol Ring","Beta"],["Black Lotus","Unlimited"],["Timetwister","Unlimited"],["Chain Lightning","Legends Italian"],["Animate Dead","FBB"],["Sol Ring","Unlimited"]];
  const p=prepare(names.map(([n,e])=>stock(n,e)),names.map(([n,e],i)=>direct(n,i+1,10,e)));
  assert.deepEqual(p.rows.map(r=>r.name),["Animate Dead","Sol Ring"]);assert.equal(p.skipped.excluded,5);
});
test("exact language and grade, no proxy price, recent dated offer needed for existing estimates",()=>{
  const s=stock("Serendib Efreet","FWB",30,"French");
  const c={...direct("Serendib Efreet",5,2,"FWB","French"),usesExternalReference:true,marketReferenceType:"same_card_different_printing_proxy",estimatedByCondition:{NM:40,EX:30}};
  const obs=[observed(s.nomCarte,"FWB","French","NM",45),observed(s.nomCarte,"FWB","French","NM",42),observed(s.nomCarte,"FWB","Italian","NM",12),observed(s.nomCarte,"FWB","French","EX",32)];
  assert.equal(prepare([s],[c],obs,{mode:"NMObserved",language:"French"}).rows[0].price,42);
  assert.equal(prepare([s],[c],obs,{mode:"EXObserved",language:"French"}).rows[0].price,32);
  assert.equal(prepare([s],[c],obs,{mode:"NMEstimated",language:"French"}).rows[0].price,40);
  assert.equal(prepare([s],[c],obs,{mode:"NMEstimated",language:"English"}).rows.length,0);
  assert.equal(prepare([s],[c],obs.filter(o=>o.condition==="EX"),{mode:"NMEstimated",language:"French"}).rows.length,0);
});
test("stale, invalid and ambiguous stocks and prices are not silently interpolated",()=>{
  const values=[stock("Old","Legends",30,"English","2026-09-01"),stock("Conflict"),stock("Conflict","Legends",40),stock("Future","Legends",10,"English","2027-01-01"),stock("No date mate","Legends",10,"English","2026-10-15"),stock("Null","Legends",null),stock("Missing price")];
  const watch=values.map((s,i)=>direct(s.nomCarte,i+1,50,s.edition)).filter(c=>c.nomCarte!=="Missing price");
  const p=prepare(values,watch,[],{maxAge:30});
  assert.equal(p.rows.length,0);assert.equal(p.skipped.conflict,1);assert.equal(p.skipped.stale,3);assert.equal(p.skipped.outsideUniverse,1);
  const s=stock("Old offer");
  assert.equal(prepare([s],[s],[observed(s.nomCarte,"Legends","English","NM",20,"2026-04-15")],{mode:"NMObserved",maxAge:365}).rows.length,0);
});
const point=(name,stock,price,ed="legends")=>({key:name+ed,name,edition:ed,editionKey:ed,stock,price,stockAge:5});
test("direct peer signal answers 30 vs 100 at same price even without regression",()=>{
  const a=point("A",30,300),others=[point("B",100,300),point("C",95,290),point("D",105,310),point("Far price",4,1000),point("Other edition",5,300,"the dark")];
  const e=M.analyze([a,...others]).find(e=>e.key==="legends");
  const p=e.points.find(r=>r.name==="A");assert.equal(e.model.ok,false);assert.equal(p.signal,"unclassified");assert.equal(p.peerCount,3);assert.equal(p.peerStock,100);assert.equal(p.stockRatio,0.3);
});
test("robust declining curve, correct under/over direction, no pricing mutation",()=>{
  const base=Array.from({length:21},(_,i)=>point("Base "+i,20+5*i,12000/(20+5*i)));
  base.push(point("Under",55,65),point("Over",80,450),point("Zero",0,180));
  const init=JSON.stringify(base),e=M.analyze(base)[0];
  assert.equal(e.model.ok,true);assert.ok(e.model.slope<0);
  assert.equal(e.points.find(p=>p.name==="Under").signal,"under");
  assert.equal(e.points.find(p=>p.name==="Over").signal,"over");
  assert.equal(e.points.find(p=>p.name==="Zero").signal,"unclassified");
  assert.ok(e.points.find(p=>p.name==="Under").deviation<0);
  assert.equal(JSON.stringify(base),init);
});
test("no artificial decreasing curve when price and stock are positively correlated or same price",()=>{
  const base=Array.from({length:14},(_,i)=>point("Base "+i,20+5*i,10+5*i));
  assert.equal(M.analyze(base)[0].model.ok,false);
  assert.equal(M.analyze(base.map(p=>({...p,price:300})))[0].model.ok,false);
});
test("no merge of editions, no extrapolation to insufficient local support",()=>{
  const base=Array.from({length:14},(_,i)=>point("Base "+i,20+5*i,10000/(20+5*i)));
  const a=M.analyze([...base,point("Rare",1,100),point("Only other",30,300,"unlimited")]);
  assert.equal(a.length,2);assert.equal(a.find(e=>e.key==="unlimited").model.ok,false);
  assert.equal(a.find(e=>e.key==="legends").points.find(r=>r.name==="Rare").signal,"unclassified");
});

test("default estimated NM and semiannual stocks; freshness does not fabricate stock",()=>{
  const old=stock("Six months","Unlimited",30,"English","2026-06-13"),older=stock("Ten months","Unlimited",5,"English","2026-02-13");
  const oldYear=stock("Old year","Unlimited",80,"English","2025-12-12");
  const w=[direct("Six months",1,300,"Unlimited"),direct("Ten months",2,50,"Unlimited"),direct("Old year",3,30,"Unlimited")];
  const result=M.prepare({stocks:[old,older,oldYear],watchlist:w,generatedAt:date},{today});
  assert.equal(result.rows.length,2);
  assert.equal(result.rows[0].price,330);assert.equal(result.rows[0].stock,30);
  assert.equal(result.rows[0].stockAge,183);assert.equal(result.rows[0].freshness.factor,.5);
  assert.equal(result.rows[1].freshness.factor,.25);assert.equal(result.skipped.stale,1);
  assert.ok(result.rows[0].priceGap>170);
});
test("universe equals current owned or followed cards and release period only",()=>{
  const owned={...direct("Owned",1,50,"Legends"),owned:true};
  const followed={...direct("Followed",2,50,"Legends"),owned:false};
  const removed={...direct("Removed",3,50,"Legends"),owned:false};
  const later={...direct("Later",4,50,"Mercadian Masques"),owned:true};
  const newlyTracked={nomCarte:"New",edition:"Legends",langue:"English"};
  const result=M.prepare({stocks:[stock("Owned"),stock("Followed"),stock("Removed"),stock("New"),stock("Never followed"),stock("Later","Mercadian Masques")],
    watchlist:[owned,followed,removed,later],trackedCards:[followed,newlyTracked],observations:[observed("Owned"),observed("Followed"),observed("Removed"),observed("New"),observed("Never followed")],generatedAt:date},{today,mode:"NMObserved"});
  assert.deepEqual(result.rows.map(r=>r.name),["Owned","Followed","New"]);
  assert.equal(result.skipped.outsideUniverse,2);assert.equal(result.skipped.excluded,1);
});
test("auto language uses stock identity without duplicating count or mixing localized price cohorts",()=>{
  const w=[direct("French card",1,50,"Legends","French"),direct("English card",2,75,"Legends","English"),
    direct("Both",3,30,"Legends","French"),direct("Both",3,50,"Legends","English")];
  const result=M.prepare({stocks:[stock("French card","Legends",30,"French"),stock("English card"),stock("Both","Legends",4,"French")],watchlist:w,generatedAt:date},{today});
  assert.equal(result.rows.length,3);
  assert.equal(result.rows.find(r=>r.name==="Both").price,60);
  assert.equal(M.analyze(result.rows).length,2);
  assert.equal(M.analyze(result.rows).find(r=>r.name.includes("French")).points.length,2);
});
test("historical price uses only exact-grade snapshots on or before stock, no generic estimate or look-ahead",()=>{
  const owned={...direct("Owned",1,50,"Legends"),id:101,owned:true};
  const followed={...direct("Followed",2,100,"Legends"),id:"id-f",owned:false};
  const stockDate="2026-06-15";
  const input={stocks:[stock("Owned","Legends",30,"English",stockDate),stock("Followed","Legends",100,"English","2026-09-01")],
    watchlist:[owned,followed],generatedAt:date,estimatedHistory:[
      {cardId:101,date:"2026-06-01",estimatedByCondition:{NM:45,EX:35}},
      {cardId:101,date:"2026-06-14",estimatedPrice:500,estimatedByCondition:null},
      {cardId:101,date:"2026-06-16",estimatedByCondition:{NM:999,EX:999}}],
    trackedHistory:[{trackedId:"id-f",nomCarte:"Followed",edition:"Legends",langue:"English",date:"2026-08-18",estimatedByCondition:{NM:70,EX:55}},
      {trackedId:"id-f",nomCarte:"Followed",edition:"Legends",langue:"French",date:"2026-08-31",estimatedByCondition:{NM:1000,EX:1000}}]};
  const result=M.prepare(input,{today,mode:"EXEstimated",timing:"atStock"});
  assert.deepEqual(result.rows.map(r=>r.price),[35,55]);
  assert.equal(result.rows[0].priceDate,"2026-06-01");assert.equal(result.rows[0].priceGap,14);
  assert.equal(M.analyze(result.rows).length,2); // semesters differ
  assert.equal(M.prepare({...input,estimatedHistory:input.estimatedHistory.slice(1)},{today,mode:"EXEstimated",timing:"atStock"}).rows.length,1);
  assert.equal(M.prepare({...input,estimatedHistory:[{cardId:101,date:"2026-04-01",estimatedByCondition:{NM:40,EX:30}}]},{today,mode:"EXEstimated",timing:"atStock"}).rows.length,1);
});
test("historical observation never taken from future and no historical trend fabricated",()=>{
  const c=direct("Test",1,200);
  const s=stock("Test","Legends",30,"English","2026-09-10");
  const observations=[observed("Test","Legends","English","NM",123,"2026-09-05"),observed("Test","Legends","English","NM",400,"2026-09-11")];
  assert.equal(prepare([s],[c],observations,{mode:"NMObserved",timing:"atStock"}).rows[0].price,123);
  assert.equal(prepare([s],[c],observations,{mode:"trend",timing:"atStock"}).rows.length,0);
});
