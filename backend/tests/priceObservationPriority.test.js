"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const P=require("../../frontend/price-observation-priority");
const fs=require("node:fs"),path=require("node:path"),vm=require("node:vm");
test("confidence ageing is a separate display index; 90-day boundary and cap",()=>{
  const now="2026-12-31", past=d=>new Date(Date.parse(now)-d*86400000).toISOString().slice(0,10);
  assert.deepEqual([0,89,90,119,120,150,180,210,365].map(d=>P.confidence(93,20,past(d),now).adjusted),[93,93,88,88,83,78,73,68,68]);
  assert.equal(P.confidence(80,19.99,past(200),now).adjusted,80);
  assert.equal(P.confidence(80,20,past(200),now).raw,80);
  assert.equal(P.confidence(80,20,null,now).elapsed,null);
  assert.equal(P.confidence(null,20,past(90),now).adjusted,null);
  assert.equal(P.confidence(2,20,past(90),now).adjusted,0);
});
test("owned state unit price only, six days, seven-day initial interval and 90-day renewal",()=>{
  const now="2026-12-31", past=d=>new Date(Date.parse(now)-d*86400000).toISOString().slice(0,10);
  assert.equal(P.unitPrice({estimatedPrice:19,quantity:100,lotValue:1900,trendPrice:100}),19);
  assert.equal(P.unitPrice({quantity:50,lotValue:2000,trendPrice:50,estimatedByCondition:{NM:150}}),0);
  assert.equal(P.target(20,5,past(6),now).due,false);
  assert.equal(P.target(20,5,past(7),now).due,true);
  assert.equal(P.target(20,6,past(89),now).due,false);
  assert.equal(P.target(20,6,past(90),now).due,true);
  assert.equal(P.target(19.99,0,null,now).due,false);
  assert.equal(P.target(20,0,null,now).due,true);
});
test("score ranges from zero to 100 and increases with age when no other changes occur",()=>{
  const s=(elapsed,movement,unit,days)=>P.score({elapsed,movement,unit,days});
  assert.equal(s(0,0,0,6),0);assert.equal(s(365,20,250,0),100);
  assert.ok(s(365,0,5,6)>s(30,0,5,6));
  assert.ok(s(60,0,5,1)>s(60,0,5,6));
});
test("batch has strict zero precedence, redistributes vacant slots and deduplicates overlaps",()=>{
  const c=i=>({nomCarte:"C"+i,edition:"Unlimited",langue:"English"});
  const names=a=>a.map(x=>x.nomCarte);
  assert.deepEqual(names(P.selectBatch([0,1,2,3,4,5].map(c),[c(7)],[c(8)],[c(9)])),names([0,1,2,3,4].map(c)));
  assert.deepEqual(names(P.selectBatch([],[c(0),c(1),c(2)],[c(0),c(3),c(4)],[c(5),c(6)])),names([0,1,3,4,5].map(c)));
  assert.deepEqual(names(P.selectBatch([],[],[],[0,1,2,3,4,5].map(c))),names([0,1,2,3,4].map(c)));
});
test("card detail uses the maximum owned single-card price per exact identity, never the lot",()=>{
  const source=fs.readFileSync(path.join(__dirname,"../../frontend/script.js"),"utf8");
  const snippet=source.slice(source.indexOf("function investmentPriorityUnit("),source.indexOf("function renderInvestmentDetails("));
  const card={nomCarte:"X (V.2)",edition:"Unlimited",langue:"English",currentEstimatedPrice:10,lotValue:500,confidence:80};
  const elements=new Map(), node=id=>{if(!elements.has(id))elements.set(id,{});return elements.get(id)};
  const ctx=vm.createContext({PriceObservationPriority:P,allInvestmentAnalysis:[card,{...card,currentEstimatedPrice:20},{...card,nomCarte:"X (V.1)",currentEstimatedPrice:100}],card,
    document:{getElementById:node},detail:{priceObservations:{lastDate:"2020-01-01"}}});
  vm.runInContext(snippet,ctx);
  assert.equal(vm.runInContext("investmentPriorityUnit(card)",ctx),20);
  vm.runInContext("updateInvestmentDrawerHeader(card,detail)",ctx);
  assert.match(node("investment-drawer-score").innerHTML,/55\/100/);
  assert.match(node("investment-drawer-score").innerHTML,/80\/100/);
  assert.equal(card.confidence,80);
});
