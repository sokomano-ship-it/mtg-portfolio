"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const vm=require("node:vm");
const PortfolioPerformance=require("../../frontend/portfolio-performance");
const code=fs.readFileSync(path.join(__dirname,"../../frontend/script.js"),"utf8");
const snippet=code.slice(code.indexOf("function calculateSummaryPerformance("),code.indexOf("async function loadCategorySummary("));
function fixture(dates){
  const cachedPortfolioHistory=dates.map(([date,value])=>({date,categoryValues:{A:value},editionValues:{Unlimited:value}}));
  const cachedEstimatedPriceHistory=dates.map(([date,value])=>({date,cardId:1,estimatedConditionPrice:value}));
  const ctx=vm.createContext({PortfolioPerformance,cachedPortfolioPerformanceIndex:PortfolioPerformance.buildIndex(cachedEstimatedPriceHistory),cachedPortfolioHistory,cachedEstimatedPriceHistory,MODEL_START_DATE:"2026-09-13",allCards:[{id:1,categorie:"A",edition:"Unlimited",etat:"NM",estimatedPrice:110}],
    getEstimatedConditionPrice:c=>c.estimatedPrice,shiftIsoDate:(date,delta)=>new Date(Date.parse(date)+delta*86400000).toISOString().slice(0,10)});
  vm.runInContext(snippet,ctx);
  return (days,type="category",name="A")=>vm.runInContext(`calculateSummaryPerformance(${days},${JSON.stringify(type)},${JSON.stringify(name)})`,ctx);
}
test("exact J-7 remains exact, including category and edition",()=>{
  const perf=fixture([["2026-12-14",90],["2026-12-15",100],["2026-12-22",110]]);
  for(const [type,name] of [["category","A"],["edition","Unlimited"]]){
    const x=perf(7,type,name);assert.equal(x.referenceDate,"2026-12-15");assert.equal(x.actualDays,7);assert.equal(x.constantChange,10);assert.equal(x.valueChange,10);
  }
});
test("missing 15 Dec: real 14 Dec snapshot, explicitly 8 days, never use 16 Dec",()=>{
  const perf=fixture([["2026-12-14",100],["2026-12-16",105],["2026-12-22",110]]);
  const x=perf(7);assert.equal(x.referenceDate,"2026-12-14");assert.equal(x.requestedDays,7);assert.equal(x.actualDays,8);assert.equal(x.valueChange,10);assert.equal(x.constantChange,10);
});
test("does not invent missing data older than two days, does not alter other horizons or cross model start",()=>{
  assert.equal(fixture([["2026-12-12",100],["2026-12-16",105],["2026-12-22",110]])(7).valueChange,null);
  assert.equal(fixture([["2026-11-21",100],["2026-11-23",105],["2026-12-22",110]])(30).valueChange,null);
  assert.equal(fixture([["2026-09-12",100],["2026-09-20",110]])(7).valueChange,null);
});
test("actual duration and real reference shown in both summary tables",()=>{
  const matches=code.match(/Réf\. \$\{escapeHtml\(performance\.referenceDate/g)||[];
  assert.equal(matches.length,2);
});
