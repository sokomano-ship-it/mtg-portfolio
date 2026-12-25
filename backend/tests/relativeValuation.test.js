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
test("default excludes Alpha, Beta, Power Nine; Italian editions included and optional",()=>{
  const names=[["Sol Ring","Alpha"],["Sol Ring","Beta"],["Black Lotus","Unlimited"],["Timetwister","Unlimited"],["Chain Lightning","Legends Italian"],["Animate Dead","FBB"],["Sol Ring","Unlimited"]];
  const p=prepare(names.map(([n,e])=>stock(n,e)),names.map(([n,e],i)=>direct(n,i+1,10,e)));
  assert.deepEqual(p.rows.map(r=>r.name),["Chain Lightning","Animate Dead","Sol Ring"]);assert.equal(p.skipped.excluded,4);
  const without=prepare(names.map(([n,e])=>stock(n,e)),names.map(([n,e],i)=>direct(n,i+1,10,e)),[],{includeItalian:false});
  assert.deepEqual(without.rows.map(r=>r.name),["Animate Dead","Sol Ring"]);
});
test("exact language and grade, no bare proxy price, published indirect estimate flagged and optionally excluded",()=>{
  const s=stock("Serendib Efreet","FWB",30,"French");
  const c={...direct("Serendib Efreet",5,2,"FWB","French"),usesExternalReference:true,marketReferenceType:"same_card_different_printing_proxy",estimatedByCondition:{NM:40,EX:30}};
  const obs=[observed(s.nomCarte,"FWB","French","NM",45),observed(s.nomCarte,"FWB","French","NM",42),observed(s.nomCarte,"FWB","Italian","NM",12),observed(s.nomCarte,"FWB","French","EX",32)];
  assert.equal(prepare([s],[c],obs,{mode:"NMObserved",language:"French"}).rows[0].price,42);
  assert.equal(prepare([s],[c],obs,{mode:"EXObserved",language:"French"}).rows[0].price,32);
  assert.equal(prepare([s],[c],obs,{mode:"NMEstimated",language:"French"}).rows[0].price,40);
  assert.equal(prepare([s],[c],obs,{mode:"NMEstimated",language:"English"}).rows.length,0);
  const weak=prepare([s],[c],obs.filter(o=>o.condition==="EX"),{mode:"NMEstimated",language:"French"});
  assert.equal(weak.rows[0].price,40);assert.equal(weak.rows[0].weakPrice,true);
  assert.equal(weak.rows[0].priceQuality,"indirect_unconfirmed");
  const strong=prepare([s],[c],obs.filter(o=>o.condition==="EX"),{mode:"NMEstimated",language:"French",includeWeak:false});
  assert.equal(strong.rows.length,0);assert.equal(strong.skipped.weakExcluded,1);
  assert.equal(prepare([s],[c],obs,{mode:"trend"}).rows.length,0);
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

const gpoint=(name,stock,price,e,l="English",extra={})=>({key:name+e+l,name,edition:e,editionKey:e,
  cohortKey:JSON.stringify([e,l,extra.semester||"current"]),cohortName:e+" · "+l,langue:l,stock,price,stockAge:50,timing:"current",...extra});
test("adjusted model borrows a common within-edition slope for sparse editions, keeps price source and actual reference",()=>{
  const a=Array.from({length:18},(_,i)=>gpoint("L"+i,20+5*i,20000/(20+5*i),"Legends"));
  const b=Array.from({length:18},(_,i)=>gpoint("V"+i,30+5*i,4000/(30+5*i),"Visions"));
  const c=[gpoint("R1",40,100,"Renaissance","French"),gpoint("R2",60,67,"Renaissance","French"),gpoint("R low",75,12,"Renaissance","French")];
  const rows=[...a,...b,...c,gpoint("L low",55,40,"Legends")],before=JSON.stringify(rows);
  const [global]=M.analyze(rows,"adjusted");
  assert.equal(global.model.ok,true);assert.ok(Math.abs(global.model.slope+1)<1e-9);assert.equal(global.model.editionCount,3);
  const l=global.points.find(p=>p.name==="L5"),v=global.points.find(p=>p.name==="V3"),r=global.points.find(p=>p.name==="R low");
  assert.ok(l.adjustmentFactor>v.adjustmentFactor);assert.equal(l.price,20000/45);
  assert.equal(l.chartPrice,l.price/l.adjustmentFactor);
  assert.ok(Math.abs(l.reference-global.model.predict(l.stock)*l.adjustmentFactor)<1e-9);
  assert.ok(Math.abs(l.deviation-(l.price/l.reference-1)*100)<1e-9);
  assert.equal(r.signal,"under");assert.equal(r.intraSignal,"unclassified");
  assert.equal(r.peerScope,"Global ajusté");assert.ok(r.confidence.includes("peu documenté"));
  assert.equal(global.points.find(p=>p.name==="L low").intraSignal,"under");
  assert.equal(JSON.stringify(rows),before);
});
test("adjustment does not force a negative relation caused just by between-edition differences",()=>{
  const a=Array.from({length:12},(_,i)=>gpoint("L"+i,10+i,700+10*i,"Legends"));
  const b=Array.from({length:12},(_,i)=>gpoint("V"+i,100+10*i,20+i,"Visions"));
  const rows=[...a,...b];
  assert.equal(M.analyze(rows,"raw")[0].model.ok,true);
  const global=M.analyze(rows,"adjusted")[0];
  assert.equal(global.model.ok,false);assert.ok(global.points.every(p=>p.signal==="unclassified"&&p.chartPrice===p.price));
});
test("global modes preserve semesters, stock zero never classified, singleton edition confidence limited",()=>{
  const a=Array.from({length:18},(_,i)=>gpoint("A"+i,20+5*i,4000/(20+5*i),"Legends","English",{timing:"atStock",semester:"2026 S1"}));
  const other=gpoint("C",40,10,"Chronicles","French",{timing:"atStock",semester:"2026 S1"});
  a.push(other,gpoint("Z",0,300,"Legends","English",{timing:"atStock",semester:"2026 S1"}));
  const s2=Array.from({length:14},(_,i)=>gpoint("B"+i,30+5*i,2000/(30+5*i),"Visions","English",{timing:"atStock",semester:"2026 S2"}));
  const groups=M.analyze([...a,...s2],"adjusted");
  assert.equal(groups.length,2);
  const first=groups.find(g=>g.name.endsWith("S1"));
  assert.equal(first.model.n,19);assert.equal(first.points.find(p=>p.name==="Z").signal,"unclassified");
  const singleton=first.points.find(p=>p.name==="C");
  assert.equal(singleton.editionN,1);assert.match(singleton.confidence,/très peu documentée/);
  assert.equal(M.analyze([...a,...s2],"raw").length,2);
});
test("includeWeak filter does not substitute prices, preserves model confidence and excludes weak estimates only when selected",()=>{
  const c={...direct("Uncertain",1,30),pricingConfidence:30};
  const s=stock("Uncertain");
  const p=prepare([s],[c],[],{mode:"NMEstimated"});
  assert.equal(p.rows[0].price,60);assert.equal(p.rows[0].priceConfidence,30);assert.equal(p.rows[0].weakPrice,true);
  assert.equal(prepare([s],[c],[],{mode:"NMEstimated",includeWeak:false}).rows.length,0);
  assert.equal(prepare([s],[c],[],{mode:"trend",includeWeak:false}).rows[0].price,30);
});

test("same-card comparison uses leave-one-edition-out residuals, groups artwork, rejects stale pair dates and missing stocks",()=>{
  const mk=(edition,price,ref,extra={})=>({name:"Meekstone",edition,editionKey:M.editionKey(edition),price,reference:ref,stock:30,stockAge:3,
    stockDate:date,priceDate:date,editionN:20,cohortN:20,...extra});
  const rows=[mk("Unlimited",30,60),mk("Revised",20,20),mk("Revised",25,25,{name:"Meekstone (V.2)"}),
    mk("FBB",100,100),mk("Fourth Edition",2,100,{stockDate:"2026-01-01"}),mk("FWB",3,100,{stock:0}),mk("Legends",300,1,{name:"Other"})];
  const result=M.withReprints(rows,"adjusted");
  assert.equal(result[0].reprintPeers,2);
  assert.equal(result[0].reprintReference,60);
  assert.equal(result[0].reprintDeviation,-50);
  assert.equal(result[0].reprintSignal,"under");
  assert.equal(result[4].reprintDeviation,null);
  assert.equal(result[5].reprintDeviation,null);
  assert.equal(M.withReprints(rows,"raw")[0].reprintDeviation,null);
  assert.equal(M.withReprints([{...rows[0],stockAge:200},...rows.slice(1)],"adjusted")[0].reprintQuality.startsWith("Fragile"),true);
});

test("discovery includes untracked printings only, includes Italian proxies and preserves tracked below threshold",()=>{
  const card=(name,id,price)=>({name,key:id,scryfallId:id,indicativePriceEur:price,collectorNumber:"1"});
  const checklist={generatedAt:date,editions:[
    {name:"Unlimited",cards:[card("Meekstone","unl",13),card("New","new",5),card("Cheap tracked","cheap",2),card("Black Lotus","power",999)]},
    {name:"Revised",cards:[card("Meekstone","rev",8)]},
    {name:"Foreign White Bordered",cards:[card("Meekstone","rev",null)]},
    {name:"Legends",cards:[card("Jihad","jihad",100)]},
    {name:"Legends Italian",cards:[card("Jihad","jihad",null)]},
    {name:"Alpha",cards:[card("Meekstone","alpha",20)]}]};
  const watchlist=[{...direct("Meekstone",1,12,"Unlimited"),owned:true,scryfallId:"unl"},
    {...direct("Cheap tracked",2,1,"Unlimited"),scryfallId:"cheap"}];
  const trackedCards=[watchlist[1]];
  const data={checklist,watchlist,trackedCards,generatedAt:date,today};
  const out=M.discoveries(data);
  assert.ok(out.above.some(r=>r.nomCarte==="New"&&r.price===5));
  assert.ok(out.above.some(r=>r.edition==="Legends Italian"&&r.priceType==="proxy"));
  assert.ok(out.above.some(r=>r.edition==="Foreign White Bordered"&&r.priceType==="proxy"));
  assert.ok(!out.above.some(r=>r.edition==="Unlimited"&&r.nomCarte==="Meekstone"));
  assert.ok(!out.above.some(r=>r.nomCarte==="Cheap tracked"||r.nomCarte==="Black Lotus"||r.edition==="Alpha"));
  assert.equal(M.catalogueIndex(data).find(r=>r.nomCarte==="Cheap tracked").status,"followed");
  const comp=M.comparePrintings(data,"Meekstone","NM",{adjustedPoints:[]});
  assert.equal(comp.length,3);
  assert.equal(comp.find(r=>r.edition==="Unlimited").price,42);
  assert.equal(comp.find(r=>r.edition==="Revised").priceType,"indicative");
  assert.equal(comp.find(r=>r.edition==="Foreign White Bordered").priceType,"proxy");
  assert.ok(comp.every(r=>r.stock===null&&r.adjusted===null));
});

test("ambiguous art variants are not treated as confidently untracked or given guessed version numbers",()=>{
  const checklist={generatedAt:date,editions:[{name:"Alliances",cards:[
    {name:"Carrier Pigeons",collectorNumber:"1a",key:"1",scryfallId:"1",indicativePriceEur:6},
    {name:"Carrier Pigeons",collectorNumber:"1b",key:"2",scryfallId:"2",indicativePriceEur:7}]}]};
  const input={checklist,watchlist:[direct("Carrier Pigeons (V.2)",1,2,"Alliances")],today,generatedAt:date};
  assert.ok(M.catalogueIndex(input).every(r=>r.status==="ambiguous"&&r.variantCount===2));
});

test("edition-only view groups languages but never repeats an impression or mixes historical periods",()=>{
  const cards=[{...direct("Volcanic Island",15483,1800,"FBB","French"),estimatedByCondition:{NM:1854.61}},
    {...direct("Volcanic Island",15483,1600,"FBB","Italian"),estimatedByCondition:{NM:1617.43}},
    direct("Other card",8,60,"FBB","Italian")];
  const data={stocks:[stock("Volcanic Island","FBB",30,"French"),stock("Volcanic Island","FBB",30,"Italian"),
    stock("Other card","FBB",90,"Italian")],watchlist:cards,generatedAt:date};
  const p=M.prepare(data,{today});
  assert.equal(p.rows.length,2);
  assert.equal(p.rows.find(r=>r.name==="Volcanic Island").price,1854.61);
  const merged=M.analyze(p.rows,"intraEdition");
  assert.equal(merged.length,1);assert.equal(merged[0].points.length,2);assert.equal(merged[0].languageCount,2);
  assert.equal(M.analyze(p.rows,"intra").length,2);
  const historical=p.rows.map((r,i)=>({...r,timing:"atStock",semester:"2026 S"+(i+1)}));
  assert.equal(M.analyze(historical,"intraEdition").length,2);
});
test("auto price falls back only to another followed language of same edition/grade; diagnostics explain missing stock and price",()=>{
  const bare={...direct("Volcanic Island",15483,1000,"FBB","French"),estimatedByCondition:{EX:1000}};
  const it={...direct("Volcanic Island",15483,1500,"FBB","Italian"),estimatedByCondition:{NM:1617.43}};
  const noStock={...direct("No stock",83,20,"FBB"),owned:true};
  const ambiguous={...direct("Ambiguous",84,20,"FBB"),estimatedByCondition:{EX:10}};
  const raw={watchlist:[bare,it,noStock,ambiguous],stocks:[stock("Volcanic Island","FBB",25,"French"),stock("Ambiguous","FBB",10)],generatedAt:date};
  const auto=M.prepare(raw,{today});
  assert.equal(auto.rows.length,1);assert.equal(auto.rows[0].price,1617.43);
  assert.equal(auto.rows[0].langue,"Italian");assert.equal(auto.rows[0].languageFallback,true);
  assert.equal(auto.diagnostics.find(r=>r.name==="No stock").reason,"noStock");
  assert.equal(auto.diagnostics.find(r=>r.name==="Ambiguous").reason,"missingPrice");
  const explicit=M.prepare(raw,{today,language:"French"});
  assert.equal(explicit.rows.length,0);
  assert.equal(explicit.diagnostics.find(r=>r.name==="Volcanic Island").reason,"missingPrice");
});

test("Cardmarket variant mapping is authoritative even when tracked versions reuse the same ID",()=>{
  const variantMap=require("../../frontend/data/relative-variant-map.json");
  const checklist={generatedAt:date,editions:[{name:"Antiquities",cards:["80a","80b","80c","80d"].map((n,i)=>({
    name:"Mishra's Factory",collectorNumber:n,key:"Antiquities|"+n,scryfallId:n,indicativePriceEur:100+i*10}))}]};
  const watched=[1,3].map(v=>({nomCarte:"Mishra's Factory (V."+v+")",edition:"Antiquities",langue:"English",scryfallId:"80a",cardmarketId:6938,owned:false,estimatedByCondition:{NM:100}}));
  const input={checklist,variantMap,watchlist:watched,trackedCards:watched,generatedAt:date,today};
  const indexed=M.catalogueIndex(input);
  assert.deepEqual(indexed.map(r=>[r.verifiedVersion,r.status]),[["V.2","unfollowed"],["V.3","followed"],["V.1","followed"],["V.4","unfollowed"]]);
  const discovery=M.discoveries(input);
  assert.deepEqual(discovery.above.map(r=>r.trackName),["Mishra's Factory (V.4)","Mishra's Factory (V.2)"]);
  assert.ok(discovery.above.every(r=>r.canPrefill));
  const compare=M.comparePrintings(input,"Mishra's Factory","NM",{today,adjustedPoints:[]});
  assert.equal(compare.length,4);
  assert.equal(compare.find(r=>r.name.endsWith("(V.1)")).collectorNumber,"80c");
  assert.equal(compare.find(r=>r.name.endsWith("(V.2)")).collectorNumber,"80a");
});
test("ambiguous or contradictory version maps never produce a guessed version/prefilled variant",()=>{
  const checklist={generatedAt:date,editions:[{name:"Antiquities",cards:[
    {name:"Strip Mine",collectorNumber:"82a",scryfallId:"a",key:"a",indicativePriceEur:10},
    {name:"Strip Mine",collectorNumber:"82b",scryfallId:"b",key:"b",indicativePriceEur:20}]}]};
  const variantMap={versionMatches:{"Antiquities|Strip Mine|V.1":"82a","Antiquities|Strip Mine|V.2":"82a"}};
  const data={checklist,variantMap,watchlist:[],generatedAt:date,today};
  const indexed=M.catalogueIndex(data);
  assert.ok(indexed.every(r=>r.verifiedVersion===null&&r.status==="ambiguous"&&!r.canPrefill));
  const mapped={...data,variantMap:{versionMatches:{"Antiquities|Strip Mine|V.3":"82a","Antiquities|Strip Mine|V.2":"82b"}}};
  mapped.watchlist=[{nomCarte:"Strip Mine",edition:"Antiquities",langue:"English",scryfallId:"a",owned:true}];
  assert.ok(M.catalogueIndex(mapped).every(r=>r.status==="ambiguous"&&!r.canPrefill));
});

test("ordinary Fire Ants remains below 5 and special variants never appear as discoveries, including old daily snapshots",()=>{
  const standard={name:"Fire Ants",key:"normal",scryfallId:"normal",collectorNumber:"187",category:"normal",indicativePriceEur:.43};
  const stamped={...standard,key:"stamped",scryfallId:"stamped",collectorNumber:"187s",category:"special",indicativePriceEur:68.62};
  const checklist={generatedAt:date,editions:[
    {name:"Urza's Saga",cards:[standard,stamped,{name:"Numeric special",key:"numeric",collectorNumber:"20",category:"special",indicativePriceEur:100},
      {name:"Token",key:"token",collectorNumber:"21",category:"token",indicativePriceEur:100},
      {name:"Unknown number",key:"unknown",indicativePriceEur:100},
      {name:"Custom",key:"Urza's Saga|custom:test",collectorNumber:"22",indicativePriceEur:100}]},
    {name:"Arabian Nights",cards:[{name:"Army of Allah",key:"army2",collectorNumber:"2†",category:"special",indicativePriceEur:27.34}]},
    {name:"Antiquities",cards:[{name:"Mishra's Factory",key:"m",collectorNumber:"80c",category:"normal",indicativePriceEur:100}]}
  ]};
  const legacy=(c,edition)=>({key:c.key,nomCarte:c.name,edition,collectorNumber:c.collectorNumber,price:c.indicativePriceEur,priceDate:date,priceType:"indicative"});
  const daily={generatedAt:date,rows:checklist.editions.flatMap(e=>e.cards.map(c=>legacy(c,e.name)))};
  const input={checklist,watchlist:[],today,generatedAt:date};
  for(const catalogue of [undefined,daily]){
    const data={...input,catalogue};
    assert.equal(M.catalogueRows(data).find(r=>r.nomCarte==="Fire Ants").price,.43);
    assert.equal(M.catalogueRows(data).filter(r=>r.nomCarte==="Fire Ants").length,1);
    assert.deepEqual(M.discoveries(data).above.map(r=>r.nomCarte),["Mishra's Factory","Army of Allah"]);
    assert.deepEqual(M.comparePrintings(data,"Fire Ants","NM",{adjustedPoints:[]}).map(r=>r.price),[.43]);
  }
});
test("shared Cardmarket product IDs within an edition cannot supply variant-specific discovery prices",()=>{
  const rows=["80a","80b"].map(n=>({key:n,edition:"Antiquities",nomCarte:"Mishra's Factory",collectorNumber:n,price:500,priceType:"indicative",priceDate:date,productId:123,crossedAt:date}));
  const result=M.discoveries({catalogue:{rows,generatedAt:date},today,watchlist:[]});
  assert.equal(result.above.length,0);
  assert.equal(result.missing.length,2);
  assert.ok(result.missing.every(r=>r.price===null&&r.crossedAt===null));
});

test("Pradesh Gypsies is excluded only for Renaissance and Fourth Edition across relative views",()=>{
  const name="Pradesh Gypsies",editions=["Renaissance","Fourth Edition","Legends"],watchlist=editions.map((e,i)=>direct(name,i+1,10,e));
  const stocks=editions.map(e=>stock(name,e)),checklist={generatedAt:date,editions:editions.map((e,i)=>({name:e,cards:[{name,collectorNumber:String(i+1),scryfallId:"id"+i,indicativePriceEur:10}]}))};
  const input={watchlist,stocks,checklist,generatedAt:date,today};
  assert.deepEqual(M.prepare(input,{today,mode:"trend"}).rows.map(r=>r.edition),["Legends"]);
  assert.deepEqual(M.prepare(input,{today,mode:"trend"}).diagnostics.map(r=>r.edition),["Legends"]);
  assert.deepEqual(M.catalogueIndex(input).map(r=>r.edition),["Legends"]);
  assert.deepEqual(M.comparePrintings(input,name,"NM",{today,adjustedPoints:[]}).map(r=>r.edition),["Legends"]);
  assert.deepEqual(M.evolutionCatalogue(input,today).map(r=>r.edition),["Legends"]);
});
test("B.F.M. is discovered and tracked as two separately named halves",()=>{
  const name="B.F.M. (Big Furry Monster)",variantMap=require("../../frontend/data/relative-variant-map.json");
  const checklist={generatedAt:date,editions:[{name:"Unglued",cards:["28","29"].map((n,i)=>({name,collectorNumber:n,scryfallId:n,key:n,indicativePriceEur:8+i}))}]};
  const input={checklist,variantMap,watchlist:[],generatedAt:date,today};
  assert.deepEqual(M.discoveries(input).above.map(r=>r.trackName),[name+" (V.2)",name+" (V.1)"]);
  assert.ok(M.discoveries(input).above.every(r=>r.canPrefill));
  input.watchlist=[direct(name+" (V.1)",11868,8,"Unglued")];
  assert.deepEqual(M.discoveries(input).above.map(r=>r.trackName),[name+" (V.2)"]);
});

test("discovery finds potential NM above five despite below-threshold Trend using exact cohort only",()=>{
  const peer=(i,e="Revised",l="English")=>direct("Peer "+i,100+i,3,e,l);
  const watchlist=Array.from({length:10},(_,i)=>peer(i));
  const observations=watchlist.map(c=>({...c,condition:"NM",observedMinPrice:6,observationDate:date,source:"Cardmarket",marketSnapshot:{trendPrice:3}}));
  // Duplicate readings, cheaper default, and wrong-language / proxy samples
  // cannot inflate the number of comparable observations.
  observations.push({...observations[0],source:"Forfait initialisation 0.02 EUR",observedMinPrice:.02});
  observations.push({...observations[0],observationDate:"2026-12-09",observedMinPrice:100});
  const proxyPeer={...peer(20),edition:"Foreign White Bordered",langue:"French",usesExternalReference:true};
  watchlist.push(proxyPeer);
  observations.push({...proxyPeer,condition:"NM",observedMinPrice:100,observationDate:date,source:"Cardmarket",marketSnapshot:{trendPrice:3}});
  const r=(name,edition,price,priceType="indicative",language="English",extra={})=>({key:edition+"|"+name,nomCarte:name,edition,collectorNumber:"1",price,priceType,language,priceDate:date,priceSource:"Cardmarket Trend",...extra});
  const rows=[r("Test NM","Revised",3),r("Wrong language","Revised",3,"indicative","French"),
    r("Wrong edition","Fourth Edition",3),r("Proxy unknown","Foreign White Bordered",3,"proxy","French"),
    r("Observed own NM","Fourth Edition",2),r("Already threshold","Revised",5),
    r("Bulk","Revised",.4),r("Peer 1","Revised",3)];
  observations.push({nomCarte:"Observed own NM",edition:"Fourth Edition",langue:"English",source:"Cardmarket",condition:"NM",observationDate:date,observedMinPrice:9});
  const input={watchlist,observations,catalogue:{generatedAt:date,rows},generatedAt:date,today};
  const d=M.discoveries(input);
  assert.deepEqual(d.above.map(c=>c.nomCarte),["Already threshold"]);
  assert.deepEqual(d.nm.map(c=>c.nomCarte),["Observed own NM","Test NM"]);
  assert.deepEqual(d.nm[0].nmCheck,{kind:"observed",grade:"NM",price:9,date});
  assert.deepEqual(d.nm[1].nmCheck,{kind:"cohort",grade:"NM",midpoint:6,high:6,count:10,strong:true});
  assert.equal(d.nm[1].price,3); // Never replace original raw quote.
  assert.deepEqual(d.near.map(c=>c.nomCarte).sort(),["Wrong edition","Wrong language"]);
  assert.ok(d.near.every(c=>c.nmCheck.kind==="near"&&!Object.hasOwn(c.nmCheck,"price")));
  assert.ok(!d.nm.concat(d.near).some(c=>["Bulk","Peer 1","Proxy unknown"].includes(c.nomCarte)));
  // Nine actual comparable printings is insufficient: do not make a grade estimate.
  input.observations=input.observations.filter(o=>o.nomCarte!=="Peer 9");
  assert.equal(M.discoveries(input).nm.length,1);
  assert.ok(M.discoveries(input).near.some(c=>c.nomCarte==="Test NM"));
});

test("75th percentile is only a possible NM scenario and shared/ambiguous product cannot supply one",()=>{
  const peers=Array.from({length:10},(_,i)=>direct("Comparable "+i,150+i,3,"Revised","English"));
  const observations=peers.map((c,i)=>({...c,condition:"NM",observedMinPrice:i<7?3:9,observationDate:date,source:"Cardmarket",marketSnapshot:{trendPrice:3}}));
  const row={key:"target",nomCarte:"Possible",edition:"Revised",language:"English",collectorNumber:"1",price:3,priceType:"indicative",priceSource:"Cardmarket Trend",priceDate:date};
  const input={watchlist:peers,observations,catalogue:{generatedAt:date,rows:[row]},generatedAt:date,today};
  let r=M.discoveries(input).nm[0];
  assert.equal(r.nmCheck.midpoint,3);assert.equal(r.nmCheck.high,7.5);assert.equal(r.nmCheck.strong,false);
  // Reusing the product of a different exact printing removes that observation
  // from the cohort, so only 9 remain: no speculative grade price.
  input.watchlist=[...peers,{...peers[0],nomCarte:"Another printing",edition:"Unlimited",referenceName:"Another printing",referenceEdition:"Unlimited"}];
  assert.equal(M.discoveries(input).nm.length,0);
  assert.equal(M.discoveries(input).near.length,1);
  input.watchlist=peers;
  input.catalogue.rows=[row,{...row,key:"target2",collectorNumber:"2"}];
  assert.equal(M.discoveries(input).nm.length,0); // variants not mapped
});
