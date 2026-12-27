"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const vm=require("node:vm");
const frontend=file=>fs.readFileSync(path.join(__dirname,"../../frontend",file),"utf8");

class Elem {
  constructor(tag){ this.tag=tag;this.children=[];this._text="";this.listeners={};this.value="";this.open=false;this.dataset={}; }
  set textContent(value){this._text=String(value);this.children=[];}
  get textContent(){return this._text+this.children.map(c=>c.textContent).join(" ");}
  append(...items){this.children.push(...items);}
  replaceChildren(...items){this.children=items;this._text="";}
  get firstChild(){return this.children[0];}
  addEventListener(name,fn){this.listeners[name]=fn;}
  setAttribute(name,value){this[name]=value;}
  scrollIntoView(){}
  find(tag){return this.tag===tag?this:this.children.map(c=>c.find(tag)).find(Boolean);}
}

test("unified list displays all 38 signals in a scrollable table, not full-width cards; details on click",async()=>{
  const ids=new Map(),get=id=>{if(!ids.has(id))ids.set(id,new Elem("div"));return ids.get(id);};
  const cards={};
  for(let i=0;i<38;i++)cards["p"+i]={
    name:"Card "+i,edition:"Unlimited",
    stock:{date:"2026-12-19",count:167,observations:1},
    current:{scenarioPct:61.8},
    purchase:{level:i<2?"potential":"market",reason:"Comparables insuffisants",triggers:["Rattrapage US/EU"],
      market:{eu:9.91,us:16.85,us30:15.4,eu30:-16.6},
      closeCases:9,closeExcess:7.1,targets:i%2?{language:"English",values:{NM:20,EX:15},estimates:{NM:25,EX:18.75},observed:{},quality:{NM:"estimated",EX:"estimated"},preference:{grade:"EX",source:"estimated",exSavingPct:25,reason:"Économie EX"}}:null}
  };
  const report={version:2,asOf:"2026-12-23",purchase:{version:2,shortlist:Object.keys(cards),priorityCount:0,method:"Méthode",targetMethod:"Cible"},cards};
  const window={};let requests=0;
  vm.runInNewContext(frontend("radar-catchup.js"),{window,document:{getElementById:get,createElement:t=>new Elem(t)},fetch:async url=>{
    requests++;return url.includes("radar-purchase")?{ok:true,json:async()=>report}:{ok:false};
  }});
  await Promise.all([window.loadRadarPurchase(),window.loadRadarPurchase()]);
  assert.equal(requests,1);
  const wrap=get("radar-purchase-list").firstChild;
  assert.equal(wrap.className,"radar-purchase-table-wrap");
  const table=wrap.firstChild,rows=table.find("tbody").children;
  assert.equal(rows.length,38);
  assert.match(rows[37].textContent,/Card 37/);
  assert.match(rows[1].textContent,/20,00 € \/ 15,00 €/);
  assert.match(rows[1].textContent,/indicatifs · estimations/);
  assert.match(rows[1].textContent,/EX −25 % · estim\./);
  assert.match(get("radar-purchase-status").textContent,/38 impression/);
  await rows[0].find("button").listeners.click();
  const result=get("radar-catchup-result").textContent;
  assert.equal(get("radar-catchup").open,true);
  assert.match(result,/Card 0/);
  assert.match(result,/Comparables insuffisants/);
  assert.match(result,/évolution non mesurable/);
  assert.match(result,/Prix cible indisponible/);
  assert.match(result,/61,8/);
  assert.equal(requests,2);
});

test("original radar table starts open above optional diagnostics, with bounded scrolling",()=>{
  const html=frontend("index.html"),css=frontend("style.css");
  assert.match(html,/<details id="radar-purchase"[^>]*\bopen>/);
  assert.match(html,/<details id="radar-full-details"[^>]*\bopen>/);
  assert.ok(html.indexOf('id="radar-body"')>html.indexOf('id="radar-full-details"'));
  assert.ok(html.indexOf('id="radar-body"')<html.indexOf('id="radar-catchup"'));
  assert.ok(html.indexOf('id="radar-catchup"')<html.indexOf('id="radar-backtest"'));
  assert.match(css,/\.radar-purchase-table-wrap\s*\{[^}]*max-height:[^}]*overflow:\s*auto/);
  assert.match(css,/#radar-table-wrapper\s*\{[^}]*max-height:\s*65vh;\s*overflow:\s*auto/);
});

test("detailed radar loads automatically and once, allows retry after a load failure",async()=>{
  const js=frontend("script.js");
  const code=js.slice(js.indexOf("let radarDetailsLoading="),js.indexOf("async function loadRadarDetails()"));
  const details=new Elem("details");details.open=true;
  let loads=0,short=0;
  const ctx=vm.createContext({document:{getElementById:()=>details},window:{loadRadarPurchase:()=>short++},loadRadarDetails:async()=>++loads>1});
  vm.runInContext(code,ctx);
  await Promise.all([vm.runInContext("loadOpportunities()",ctx),vm.runInContext("loadOpportunities()",ctx)]);
  assert.equal(loads,1);
  await vm.runInContext("loadOpportunities()",ctx);
  assert.equal(loads,2);
  details.listeners.toggle();await vm.runInContext("loadOpportunities()",ctx);
  assert.equal(loads,2);
  assert.equal(short,4);
});

test("stock tension is visible in the compact table and individual detail with no extra graph",async()=>{
  const ids=new Map(),get=id=>{if(!ids.has(id))ids.set(id,new Elem("div"));return ids.get(id);};
  const s={severity:"important",eligible:true,label:"Stock en baisse · Trend en hausse",previousCount:200,count:180,dropPct:10,dropCount:20,
    date:"2026-12-18",previousDate:"2026-12-03",intervalDays:15,trendPct:8,peerContext:{scope:"Global",count:10,medianPct:-5,excessDropPts:5},reason:"Pas un volume de ventes."};
  const card={name:"Stock signal",edition:"Unlimited",current:{eu:12},
    stock:{date:s.date,count:s.count,observations:2,previousDate:s.previousDate,previousCount:s.previousCount,changeCount:-20,changePct:-10,intervalDays:15},
    purchase:{level:"stock",reason:"Exploratoire",triggers:[s.label],stockSignal:s}};
  const report={version:2,asOf:"2026-12-22",purchase:{version:2,shortlist:["a"],priorityCount:0,stockCount:1,stockOnlyCount:1,method:"M",targetMethod:"T"},cards:{a:card}};
  const window={};
  vm.runInNewContext(frontend("radar-catchup.js"),{window,document:{getElementById:get,createElement:t=>new Elem(t)},fetch:async url=>
    url.includes("radar-purchase")?{ok:true,json:async()=>report}:{ok:false}});
  await window.loadRadarPurchase();
  const row=get("radar-purchase-list").firstChild.firstChild.find("tbody").firstChild;
  assert.match(row.textContent,/Tension de stock — à vérifier/);
  assert.match(row.textContent,/180 ex\./);
  assert.match(row.textContent,/-10 % · 15 j/);
  assert.match(row.textContent,/Trend \+8 %/);
  assert.match(row.textContent,/Médiane comparable -5 %/);
  assert.match(get("radar-purchase-status").textContent,/1 signal\(s\) stock, dont 1 stock seul/);
  await row.find("button").listeners.click();
  const detail=get("radar-catchup-result").textContent;
  assert.match(detail,/200 ex\. → 180 ex\./);
  assert.match(detail,/Global : médiane -5 %/);
  assert.match(detail,/Pas un volume de ventes/);
});
