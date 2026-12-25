"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const M=require("../../frontend/relative-valuation-model");
const today="2026-12-15";
const card=(name,edition,langue,id,extra={})=>({nomCarte:name,edition,langue,id,owned:true,cardmarketId:id,marketReferenceType:"same_printing_market",trendPrice:10,...extra});
const stock=(c,date,n)=>({nomCarte:c.nomCarte,edition:c.edition,langue:c.langue,observationDate:date,availableCount:n});
const estimate=(c,date,NM,EX)=>({cardId:c.id,date,estimatedByCondition:{NM,EX}});
const lookup=(input,c,mode="NMEstimated",lang="auto",gap=30)=>M.analyzeEvolution(M.evolutionIndex(input,mode,today),M.evolutionKey(c),lang,gap);
const cradle=card("Gaea's Cradle","Urza's Saga","French",1);
test("same printing, real stock counts and exact historical grade; no future or current price",()=>{
  const input={watchlist:[cradle],stocks:[stock(cradle,"2026-06-10",435),stock(cradle,"2026-12-10",300)],estimatedHistory:[estimate(cradle,"2026-06-09",1000,800),estimate(cradle,"2026-12-08",1200,900),estimate(cradle,"2026-12-11",1800,1500)]};
  const r=lookup(input,cradle);
  assert.deepEqual(r.dates.map(d=>[d.date,d.stock,d.price,d.priceDate,d.priceGap]),[["2026-06-10",435,1000,"2026-06-09",1],["2026-12-10",300,1200,"2026-12-08",2]]);
  assert.equal(r.latest.code,"price_up_stock_down");assert.equal(r.latest.stock.absolute,-135);assert.equal(r.latest.price.absolute,200);assert.ok(Math.abs(r.latest.price.pct-20)<1e-8);
  assert.equal(lookup(input,cradle,"EXEstimated").latest.price.absolute,100);
  assert.equal(lookup(input,cradle,"NMEstimated","auto",0).latest.price,null);
  assert.equal(r.series.at(-1).price,1800); // Full historical chart, but no post-stock matching.
});
test("single stock, missing stock, zero stock and repeated same-day prices remain distinct",()=>{
  const input={watchlist:[cradle],stocks:[stock(cradle,"2026-12-10",0)],estimatedHistory:[estimate(cradle,"2026-12-10",10,8)]};
  let r=lookup(input,cradle);assert.equal(r.latest,null);assert.equal(r.dates[0].stock,0);
  input.stocks.push(stock(cradle,"2026-12-11",100));
  r=lookup(input,cradle);assert.equal(r.latest.stock.absolute,100);assert.equal(r.latest.stock.pct,null);assert.equal(r.latest.price,null);assert.match(r.latest.reason,/Même date/);
  input.stocks=[];r=lookup(input,cradle);assert.equal(r.dates.length,0);assert.equal(r.latest,null);assert.equal(r.series.length,1);
});
test("Italian, English, FWB and exact V.1/V.2 are never interchanged",()=>{
  const it=card("Vaevictis Asmadi","Legends Italian","Italian",2),en=card("Vaevictis Asmadi","Legends","English",3);
  const a=card("Rukh Egg (V.1)","Arabian Nights","English",4),b=card("Rukh Egg (V.2)","Arabian Nights","English",5);
  const fwb=card("Serendib Efreet","Foreign White Bordered","French",6),rev=card("Serendib Efreet","Revised","English",7);
  const cards=[it,en,a,b,fwb,rev],d="2026-12-10";
  const input={watchlist:cards,stocks:cards.map((c,i)=>stock(c,d,100+i)),estimatedHistory:cards.map((c,i)=>estimate(c,d,i+1,0.5+i))};
  for(let i=0;i<cards.length;i++){const r=lookup(input,cards[i]);assert.equal(r.dates[0].price,i+1);assert.equal(r.dates[0].stock,100+i);}
  assert.notEqual(M.evolutionKey(a),M.evolutionKey(b));assert.equal(M.evolutionKey({...b,nomCarte:"Rukh Egg",version:"V.2"}),M.evolutionKey(b));assert.equal(M.evolutionKey({...b,version:"V.1"}),null);
});
test("auto language remains fixed throughout series; no daily language or grade fallback",()=>{
  const fr=cradle,en=card(cradle.nomCarte,cradle.edition,"English",20);
  const input={watchlist:[fr,en],stocks:[stock(en,"2026-06-10",450),stock(fr,"2026-12-10",435)],
    estimatedHistory:[estimate(en,"2026-06-10",1100,900),estimate(fr,"2026-12-10",1200,1000),{cardId:fr.id,date:"2026-06-10",estimatedPrice:800,estimatedByCondition:{EX:700}}]};
  let r=lookup(input,fr);assert.equal(r.language,"French");assert.equal(r.dates[0].price,null);assert.equal(r.dates[1].price,1200);assert.equal(r.latest.price,null);
  r=lookup(input,fr,"EXEstimated");assert.equal(r.latest.price.absolute,300);
  r=lookup(input,fr,"NMEstimated","English");assert.equal(r.dates[0].price,1100);assert.equal(r.dates[1].price,null);
});
test("observed minimum uses exact grade/day; no outlier protection, preserves real extreme price",()=>{
  const date="2026-12-10",o=(condition,observedMinPrice)=>({...cradle,condition,observedMinPrice,observationDate:date});
  const input={watchlist:[cradle],stocks:[stock(cradle,date,435)],observations:[o("NM",2100),o("NM",0.02),o("EX",900)]};
  assert.equal(lookup(input,cradle,"NMObserved").dates[0].price,0.02);
  assert.equal(lookup(input,cradle,"EXObserved").dates[0].price,900);
});
test("contradictory snapshots and stocks are explicit, not averaged or replaced with older data",()=>{
  const first="2026-06-10",last="2026-12-10",input={watchlist:[cradle],stocks:[stock(cradle,first,435),stock(cradle,last,300),stock(cradle,last,301)],
    estimatedHistory:[estimate(cradle,first,900,800),estimate(cradle,"2026-12-09",1100,900),estimate(cradle,last,1000,900),estimate(cradle,last,1200,900)]};
  const r=lookup(input,cradle);assert.equal(r.dates[1].stock,null);assert.equal(r.dates[1].price,null);assert.equal(r.dates[1].priceStatus,"conflict");assert.equal(r.latest.code,"incomplete");
});
test("Trend requires the exact direct market product ID and no proxy, even if name matches",()=>{
  const a=card("Mishra's Factory (V.1)","Antiquities","English",11),b=card("Mishra's Factory (V.4)","Antiquities","English",12);
  const proxy=card("Serendib Efreet","Foreign White Bordered","French",13,{usesExternalReference:true,marketReferenceType:"other_printing_market"});
  const d="2026-12-10",h=(c,id,trendPrice)=>({nomCarte:c.nomCarte,edition:c.edition,cardmarketId:id,date:d,trendPrice});
  const input={watchlist:[a,b,proxy],stocks:[a,b,proxy].map(c=>stock(c,d,38)),trendHistory:[h(a,11,45),h(b,11,45),h(b,12,460),h(proxy,13,35)],trackedHistory:[h(b,undefined,12)]};
  assert.equal(lookup(input,a,"trend").dates[0].price,45);assert.equal(lookup(input,b,"trend").dates[0].price,460);assert.equal(lookup(input,proxy,"trend").dates[0].price,null);
  input.watchlist=[a,{...b,cardmarketId:11}];assert.equal(lookup(input,a,"trend").dates[0].price,null);
});
test("owned and tracked archive rows handled; no untracked/excluded or conflicting ID",()=>{
  const tracked=card("Stasis","Revised","English",61,{owned:false});
  const other=card("Black Lotus","Unlimited","English",62),removed=card("Removed","Legends","English",63,{owned:false}),duplicate=card("Stasis","Unlimited","English",cradle.id);
  const date="2026-12-10",input={watchlist:[cradle,tracked,other,removed,duplicate],trackedCards:[tracked],stocks:[cradle,tracked,other,removed,duplicate].map(c=>stock(c,date,100)),
    estimatedHistory:[estimate(cradle,date,1000,800)],trackedHistory:[{...tracked,date,estimatedByCondition:{NM:10}}]};
  assert.equal(M.evolutionCatalogue(input,today).length,3);assert.equal(lookup(input,cradle).dates[0].price,null);assert.equal(lookup(input,tracked).dates[0].price,10);
});

test("stock-only overview counts latest exact pairs and separates intervals, zero and conflicts",()=>{
  const cards=[0,1,2,3,4,5,6].map(i=>card("Card "+i,"Legends","English",100+i));
  const first="2026-11-25",last="2026-12-10";
  const values=[[100,95],[100,90],[20,25],[30,30],[0,2],[100,80],[40,20]];
  const stocks=cards.flatMap((c,i)=>[stock(c,i===5?"2026-10-10":first,values[i][0]),stock(c,last,values[i][1])]);
  stocks.push(stock(cards[6],last,21)); // conflicting latest reading
  stocks.push(stock(cards[0],"2026-11-01",180)); // old reading not compared
  const entries=M.evolutionCatalogue({watchlist:cards,stocks},today);
  const o=M.stockMovementOverview(entries);
  assert.deepEqual([o.repeated,o.invalid,o.pairs,o.percentages,o.down,o.up,o.flat,o.down5,o.down10],[7,1,5,4,2,2,1,2,1]);
  assert.equal(o.medianPct,-2.5);
  assert.deepEqual(o.drops.map(d=>d.name),["Card 1","Card 0"]);
  assert.equal(M.stockMovementOverview(entries,1,Infinity).pairs,6);
});
