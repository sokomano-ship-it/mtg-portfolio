"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const {scan,input,key}=require("../../frontend/observation-audit");
const c={nomCarte:"Hurloon Minotaur",edition:"Foreign Black Bordered",langue:"French"};
const day="2026-12-08",snapshot={trendPrice:.21,avg30:.26,avg7:.29};
const row=(grade,p,more={})=>({...c,observationDate:day,condition:grade,observedMinPrice:p,marketSnapshot:snapshot,source:"Cardmarket",...more});
test("Hurloon typo flagged, correct .15 not flagged; no changes to input rows",()=>{
  const rows=[row("NM",15),row("EX",.07),row("GD",.04),row("LP",.02),row("PL",.03),row("PO",.02)];
  const before=JSON.stringify(rows),bad=scan(rows);
  assert.equal(bad.length,1);assert.equal(bad[0].condition,"NM");assert.equal(bad[0].price,15);
  assert.equal(JSON.stringify(rows),before);
  assert.equal(scan(rows.map(r=>r.condition==="NM"?{...r,observedMinPrice:.15}:r)).length,0);
  assert.equal(input(c,rows.map(r=>({condition:r.condition,observedMinPrice:r.observedMinPrice})),[],snapshot,day)[0].condition,"NM");
});
test("legitimate Demonic Tutor FBB spread and synthetic 2-cent rows are not mistaken for typos",()=>{
  const d={nomCarte:"Demonic Tutor",marketSnapshot:{trendPrice:45,avg30:55}};
  assert.equal(scan([row("NM",99,d),row("EX",62,d),row("GD",44,d),row("PO",34,d)]).length,0);
  assert.equal(scan([row("NM",15),row("EX",.02,{source:"Forfait initialisation 0.02 EUR"}),row("GD",.02,{source:"Forfait initialisation 0.02 EUR"})]).length,0);
});
test("strict identities and dates; no borrowed cheap price between variants, languages and editions",()=>{
  assert.notEqual(key({...c,version:"V.1"}),key({...c,version:"V.2"}));
  assert.equal(scan([row("NM",15),row("EX",.07,{langue:"Italian"}),row("GD",.04,{edition:"Revised"})]).length,0);
  assert.equal(scan([row("NM",15),row("EX",.07,{observationDate:"2026-12-07"}),row("GD",.04,{observationDate:"2026-12-06"})]).length,0);
});
test("same-grade history needs two independent earlier dates, detects a possible decimal change without removing it",()=>{
  const a=row("NM",10,{observationDate:"2026-11-01"}),b=row("NM",11,{observationDate:"2026-11-02"}),newRow=row("NM",1100);
  assert.equal(scan([a,{...a,id:"duplicate"},newRow]).length,0);
  const flagged=scan([newRow,b,a]);assert.equal(flagged.length,1);assert.equal(flagged[0].price,1100);
  assert.match(flagged[0].reasons[0],/2 relevés antérieurs/);
});
test("scan 18k observations without quadratic full-history filtering",()=>{
  const rows=Array.from({length:3000},(_,i)=>["NM","EX","GD","LP","PL","PO"].map((g,j)=>row(g,6-j,{nomCarte:"Card "+i}))).flat();
  const t=Date.now();
  assert.equal(scan(rows).length,0);
  assert.ok(Date.now()-t<5000);
});
