"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const {attachPurchase,assess,targetsFor,referenceIndex}=require("../analytics/radarPurchase");
const {purchaseRows,purchaseSection}=require("../analytics/radarPurchaseEmail");
const {stockKey}=require("../marketStockStore");
const date="2026-12-22";
const sample=(over={})=>({horizon:30,events:11,names:11,anchors:6,signalMedian:12,medianExcess:9,clusterInterval:[1,15],pairedSigns:{p:.03},insufficient:false,...over});
const card=(over={})=>({name:"Treachery",edition:"Urza's Destiny",language:"English",cardmarketProductId:"10750",
current:{eligible:true,eu:31.49,us:50.10,ownPercentile:94.7,scenarioPct:19.6,us30:20.9,eu30:3.1},
cohorts:{global:[sample()],close:[sample()]},...over});
const grade=(over={})=>({nomCarte:"Treachery",edition:"Urza's Destiny",langue:"English",cardmarketId:10750,marketReferenceType:"same_printing_market",usesExternalReference:false,gradeModelConfidence:60,observationDaysCount:1,
estimatedByCondition:{NM:35,EX:28},lastObservedMinByCondition:{NM:31,EX:27},...over});
const key=stockKey(grade());
test("raw catch-up alone not a purchase signal; insufficient and negative comparable examples retained in search",()=>{
  assert.equal(assess(card()).level,"priority");
  const weak=card({cohorts:{global:[sample()],close:[sample({names:6,insufficient:true,clusterInterval:null})]}});
  assert.equal(assess(weak).level,"potential");
  assert.equal(assess(card({cohorts:{global:[sample()],close:[sample({names:6,signalMedian:-1.3,medianExcess:-3.8,insufficient:true})]}})).level,"watch");
  assert.equal(assess(card({current:{...card().current,ownPercentile:80}})).level,"watch");
  assert.equal(assess(card({current:{...card().current,eligible:false}})).level,"none");
  assert.equal(assess(card({current:null})).level,"unavailable");
  assert.equal(assess(card({cohorts:{global:[sample({pairedSigns:{p:.12}})],close:[sample()]}})).level,"watch");
});
test("supported targets preserve old cap; estimates and own observed prices are labelled when evidence is incomplete",()=>{
  const c=card(),a=assess(c);
  const t=targetsFor(c,[grade(),grade({langue:"French",cardmarketId:999,estimatedByCondition:{NM:90,EX:80}})],a);
  assert.deepEqual(t.values,{NM:27.9,EX:24.3});
  assert.deepEqual(t.quality,{NM:"supported",EX:"supported"});
  assert.equal(t.language,"English");
  assert.equal(t.preference.grade,"NM");
  assert.equal(t.preference.source,"observed");
  const proxy=targetsFor(c,[grade({marketReferenceType:"same_card_different_printing_proxy",usesExternalReference:true,estimatedByCondition:{NM:9999,EX:8888}})],a);
  assert.deepEqual(proxy.estimates,{});
  assert.deepEqual(proxy.quality,{NM:"observed_only",EX:"observed_only"});
  assert.deepEqual(proxy.values,{NM:27.9,EX:24.3});
  assert.equal(proxy.identityVerified,false);
  const mismapped=targetsFor(c,[grade({cardmarketId:999,estimatedByCondition:{NM:9999,EX:8888}})],a);
  assert.deepEqual(mismapped.estimates,{});
  assert.equal(mismapped.identityVerified,false);
  assert.deepEqual(mismapped.values,{NM:27.9,EX:24.3});
  assert.equal(targetsFor(c,[grade({cardmarketId:999,lastObservedMinByCondition:{}})],a),null);
  const noObs=targetsFor(c,[grade({observationDaysCount:0,gradeModelConfidence:45,lastObservedMinByCondition:{}})],a);
  assert.deepEqual(noObs.values,{NM:31.5,EX:25.2});
  assert.deepEqual(noObs.quality,{NM:"estimated",EX:"estimated"});
  assert.deepEqual(noObs.estimates,{NM:35,EX:28});
  assert.equal(noObs.preference.grade,"EX"); // EX is exactly 20% cheaper than NM.
  assert.equal(noObs.preference.source,"estimated");
  const mixed=targetsFor(c,[grade({lastObservedMinByCondition:{NM:31}})],a);
  assert.deepEqual(mixed.values,{NM:27.9,EX:25.2});
  assert.deepEqual(mixed.quality,{NM:"supported",EX:"estimated"});
  assert.equal(mixed.preference.source,"estimated");
  assert.equal(targetsFor(c,[grade({edition:"Revised"})],a),null);
  assert.equal(targetsFor(c,[grade({nomCarte:"Treachery (V.2)"})],a),null);
  assert.equal(targetsFor(c,[grade()],{level:"watch"}),null);
  const weak={...a,level:"potential",closeMedian:1};
  assert.equal(targetsFor(c,[grade()],weak).values.NM,26.09);
  assert.equal(referenceIndex({generatedAt:"2026-12-19",watchlistCards:[grade()]},date).size,0);
});
test("NM/EX choice compares a complete homogeneous pair, thresholds and inversions explicit",()=>{
  const {gradePreference}=require("../analytics/radarPurchase");
  assert.equal(gradePreference({NM:100,EX:80},{}).grade,"EX");
  assert.equal(gradePreference({NM:100,EX:80.01},{}).grade,"NM");
  const pref=gradePreference({NM:100,EX:95},{NM:150,EX:85});
  assert.equal(pref.grade,"EX");assert.equal(pref.exSavingPct,43.3);assert.equal(pref.source,"observed");
  assert.equal(gradePreference({NM:100},{EX:70}).grade,null); // no mixed sources
  assert.equal(gradePreference({NM:70,EX:90},{}).grade,null); // inverted grades
  const c=card(),a=assess(c);
  const nm=grade({estimatedByCondition:{NM:100},lastObservedMinByCondition:{NM:90}}),ex=grade({langue:"French",estimatedByCondition:{EX:60},lastObservedMinByCondition:{EX:55}});
  const t=targetsFor(c,[nm,ex],a);
  assert.equal(t.language,"English");assert.deepEqual(t.values,{NM:81});
  assert.equal(t.preference.grade,null);
  const noId=targetsFor(card({cardmarketProductId:null}),[grade()],a);
  assert.equal(noId.identityVerified,false);assert.equal(noId.quality.EX,"estimated");
  const ambiguous=targetsFor(card({cardmarketProductId:null,gradeIdentityConflict:true}),[grade({lastObservedMinByCondition:{}})],a);
  assert.equal(ambiguous,null);
});
test("shared direct product between variants cannot supply model estimates; own observations remain separate",()=>{
  const r=grade(),other=grade({nomCarte:"Treachery (V.2)"});
  const refs=referenceIndex({generatedAt:date,watchlistCards:[r,{...r,langue:"French"},other]},date);
  const c=card(),a=assess(c),t=targetsFor(c,refs.get(stockKey(r)),a);
  assert.deepEqual(t.estimates,{});
  assert.deepEqual(t.quality,{NM:"observed_only",EX:"observed_only"});
  assert.equal(t.identityVerified,false);
  assert.equal(r.radarGradeIdAmbiguous,undefined);
  const unique=referenceIndex({generatedAt:date,watchlistCards:[r,{...r,langue:"French"}]},date);
  assert.equal(targetsFor(c,unique.get(stockKey(r)),a).identityVerified,true);
});
test("no five-card or other quota and no impression dedup across distinct editions",()=>{
  const cards={};
  for(let i=0;i<32;i++)cards["p"+i]=card({name:"Card "+(i%4),edition:"Edition "+i});
  const report=attachPurchase({asOf:date,cards,qualified:32},null);
  assert.equal(report.purchase.shortlist.length,32);
  assert.equal(report.purchase.priorityCount,32);
  assert.equal(purchaseRows(report,date).length,32);
  assert.equal(purchaseRows(report,"2026-12-23"),null);
  assert.match(purchaseSection(report,"2026-12-23"),/indisponible/);
  const html=purchaseSection(report,date);
  assert.match(html,/32 impression/);
  assert.match(html,/Plafond NM\/EX indisponible/);
});
test("one fresh published grade snapshot produces targets; stale reports do not send a stale purchase signal",()=>{
  const unsafe="<script>unsafe</script>",c=card({name:unsafe}),g=grade({nomCarte:unsafe}),report=attachPurchase({asOf:date,cards:{[stockKey(g)]:c},qualified:1},{generatedAt:date+"T09:00:00Z",watchlistCards:[g]});
  assert.ok(c.purchase.targets);
  assert.doesNotMatch(purchaseSection(report,date),/<script>/);
  assert.match(purchaseSection(report,date),/27,90/);
  assert.match(purchaseSection(report,date),/État privilégié : <strong>NM<\/strong>/);
  assert.equal(purchaseRows({...report,error:"test"},date),null);
});
test("unified list preserves urgent US, persistent and single-market alerts without FX; stale daily signal is excluded",()=>{
  const {compactPurchase}=require("../analytics/radarPurchase");
  const hz=(vs)=>Object.fromEntries([14,30,60,90].map((d,i)=>[d+"d",{available:true,trendPct:vs[i]}]));
  const fast={nomCarte:"Fast",edition:"Unlimited",langue:"English",marketRadar:{tcgOneDay:{eligible:true,date,currentEur:15,changePct:35},finalSignal:"🚀 Hausse TCGplayer 1J"}};
  const multi={nomCarte:"Persistent",edition:"Legends",langue:"English",marketRadar:{mapping:{cardmarketProductId:532},finalSignal:"🔥 Hausse confirmée",momentumSignal:"⚡ Accélération confirmée",tcg:{latestDate:date,horizons:hz([12,25,30,33]),currentPriceEur:20},cardmarket:{latestDate:date,horizons:hz([8,15,20,25]),cardmarketTrend:15}}};
  const single={nomCarte:"Single",edition:"Legends",langue:"English",marketRadar:{mapping:{cardmarketProductId:533},finalSignal:"🇺🇸 Hausse TCG",tcg:{latestDate:date,currentPriceEur:20,horizons:hz([7,20,15,15])},cardmarket:{latestDate:date,cardmarketTrend:15,horizons:hz([0,0,0,0])}}};
  const stale={...fast,nomCarte:"Stale",marketRadar:{...fast.marketRadar,tcgOneDay:{...fast.marketRadar.tcgOneDay,date:"2026-12-18"}}};
  const p=compactPurchase(attachPurchase({asOf:date,error:"FX unavailable",cards:{}},null,[fast,{...fast,langue:"French"},multi,single,stale]));
  assert.equal(p.catchupAvailable,false);
  assert.equal(p.purchase.shortlist.length,3);
  assert.equal(p.cards[stockKey(fast)].purchase.level,"fast");
  assert.equal(p.cards[stockKey(multi)].purchase.level,"market");
  assert.equal(p.cards[stockKey(single)].purchase.level,"market");
  assert.equal(p.cards[stockKey(stale)],undefined);
  assert.equal(purchaseRows(p,date).length,3);
  assert.match(purchaseSection(p,date),/US 1 j \+35/);
  assert.match(purchaseSection(p,date),/rattrapage indisponible/);
  assert.equal((purchaseSection(p,date).match(/<li /g)||[]).length,3);
});

test("stock-only candidate enters unified radar and email without FX, keeps existing levels and targets, deduplicates languages",()=>{
  const {compactPurchase}=require("../analytics/radarPurchase");
  const base={date:"2026-12-18",count:180,observations:2,previousDate:"2026-12-03",previousCount:200,
    intervalDays:15,changeCount:-20,changePct:-10,trendChangePct:8,trendPreviousDate:"2026-12-03",trendDate:"2026-12-18"};
  const row=(name,id,stock=base)=>({nomCarte:name,edition:"Unlimited",langue:"English",
    marketRadar:{mapping:{cardmarketProductId:id},cardmarket:{latestDate:date,cardmarketTrend:12},stock}});
  const standalone=row("Stock only",1),fall=row("Price falling",2,{...base,trendChangePct:-8}),
    cheap=row("Cheap",3),stale=row("Stale",4,{...base,date:"2026-11-10",previousDate:"2026-10-24"}),
    single=row("Single",5,{...base,observations:1,previousCount:null});
  cheap.marketRadar.cardmarket.cardmarketTrend=1;
  const stockOnlyRef=grade({nomCarte:"Stock only",edition:"Unlimited",cardmarketId:1});
  const all=[standalone,{...standalone,langue:"French"},fall,cheap,stale,single];
  const report=attachPurchase({asOf:date,error:"FX unavailable",stockStatus:"available",cards:{}},
    {generatedAt:date,watchlistCards:[stockOnlyRef]},all);
  const c=report.cards[stockKey(standalone)];
  assert.equal(c.purchase.level,"stock");
  assert.equal(c.purchase.stockSignal.priceState,"up");
  assert.match(c.purchase.triggers.join(" "),/Stock en baisse.*Trend en hausse/);
  assert.deepEqual(report.purchase.shortlist,[stockKey(standalone)]);
  assert.equal(report.purchase.stockCount,1);
  assert.equal(report.purchase.stockOnlyCount,1);
  assert.equal(report.purchase.stockRechecks[stockKey(stale)].date,"2026-11-10");
  assert.equal(report.purchase.shortlist.includes(stockKey(stale)),false);
  const compact=compactPurchase(report);
  assert.equal(compact.current,undefined);
  assert.equal(compact.cards[stockKey(standalone)].current.eu,12);
  assert.equal(compact.cards[stockKey(standalone)].purchase.targets.language,"English");
  assert.equal(purchaseRows(compact,date).length,1);
  assert.match(purchaseSection(compact,date),/Tension de stock/);
  assert.match(purchaseSection(compact,date),/200 → 180 ex\./);
  assert.match(purchaseSection(compact,date),/Trend sur la période \+8/);
  const existing=row("Treachery",10750);existing.edition="Urza's Destiny";
  const old=attachPurchase({asOf:date,cards:{[key]:card()}},{generatedAt:date,watchlistCards:[grade()]},[]);
  const newReport=attachPurchase({asOf:date,cards:{[key]:card()}},{generatedAt:date,watchlistCards:[grade()]},[existing]);
  assert.equal(newReport.cards[key].purchase.level,"priority");
  assert.deepEqual(newReport.cards[key].purchase.targets,old.cards[key].purchase.targets);
  assert.equal(newReport.cards[key].purchase.stockSignal.eligible,true);
  assert.equal(newReport.purchase.stockOnlyCount,0);
  assert.equal(attachPurchase({asOf:date,stockStatus:"unavailable",cards:{}},null,[standalone]).purchase.stockCount,0);
});

test("stock identity conflict cannot supply aligned price or model price from a sibling; manual own grade allows price-unknown tension",()=>{
  const stock={date:"2026-12-18",count:95,observations:2,previousDate:"2026-12-03",previousCount:100,
    trendChangePct:8,trendPreviousDate:"2026-12-03",trendDate:"2026-12-18"};
  const r={nomCarte:"Rukh Egg (V.1)",edition:"Arabian Nights",langue:"English",marketRadar:{
    mapping:{cardmarketProductId:7},cardmarket:{latestDate:date,cardmarketTrend:10},stock}};
  const other={...r,nomCarte:"Rukh Egg (V.2)",marketRadar:{...r.marketRadar,stock:null}};
  const g=grade({nomCarte:r.nomCarte,edition:r.edition,cardmarketId:7,lastObservedMinByCondition:{NM:10}});
  const exp={generatedAt:date,watchlistCards:[g]};
  const a=attachPurchase({asOf:date,cards:{}},exp,[r,other]);
  assert.equal(a.purchase.shortlist.length,1); // common 5% threshold; own manual price, trend unknown
  assert.equal(a.cards[stockKey(r)].purchase.stockSignal.priceState,"unknown");
  const b=attachPurchase({asOf:date,cards:{}},exp,[{...r,marketRadar:{...r.marketRadar,stock:{...stock,count:85}}},other]);
  assert.equal(b.purchase.shortlist.length,1);
  const c=b.cards[stockKey(r)];
  assert.equal(c.purchase.level,"stock");
  assert.equal(c.purchase.stockSignal.priceState,"unknown");
  assert.equal(c.purchase.stockSignal.trendPct,null);
  assert.equal(c.cardmarketProductId,null);
  assert.deepEqual(c.purchase.targets.observed,{NM:10});
  assert.deepEqual(c.purchase.targets.estimates,{});
  const conflicted={...r,langue:"French",marketRadar:{...r.marketRadar,stock:{...stock,count:50}}};
  assert.equal(attachPurchase({asOf:date,cards:{}},exp,[r,conflicted]).purchase.shortlist.length,0);
});

test("stock cohort contains unchanged/rising stocks and sorting favors more marked declines within the same horizon",()=>{
  const row=(name,id,count)=>({nomCarte:name,edition:"Unlimited",langue:"English",marketRadar:{
    mapping:{cardmarketProductId:id},cardmarket:{latestDate:date,cardmarketTrend:12},
    stock:{date:"2026-12-18",count,observations:2,previousDate:"2026-12-03",previousCount:100}}});
  const rows=[row("Large",1,70),row("Moderate",2,90),...Array.from({length:5},(_,i)=>row("Peer "+i,3+i,100+i))];
  const r=attachPurchase({asOf:date,cards:{}},null,rows);
  assert.deepEqual(r.purchase.shortlist,[stockKey(rows[0]),stockKey(rows[1])]);
  assert.equal(r.cards[stockKey(rows[0])].purchase.stockSignal.peerContext.count,6);
  assert.equal(r.cards[stockKey(rows[0])].purchase.stockSignal.peerContext.scope,"Même édition");
  assert.match(purchaseSection(require("../analytics/radarPurchase").compactPurchase(r),date),/Même édition, médiane/);
});

test("broad matched stock contraction is not a distinct standalone alert; unusually large decline remains",()=>{
  const row=(name,id,count)=>({nomCarte:name,edition:"Unlimited",langue:"English",marketRadar:{
    mapping:{cardmarketProductId:id},cardmarket:{latestDate:date,cardmarketTrend:12},
    stock:{date:"2026-12-18",count,observations:2,previousDate:"2026-12-03",previousCount:100}}});
  const rows=[row("Large",1,65),row("Common",2,90),...Array.from({length:5},(_,i)=>row("Peer "+i,3+i,90))];
  const r=attachPurchase({asOf:date,cards:{}},null,rows);
  assert.deepEqual(r.purchase.shortlist,[stockKey(rows[0])]);
  assert.equal(r.cards[stockKey(rows[1])].purchase.stockSignal.commonDecline,true);
});
