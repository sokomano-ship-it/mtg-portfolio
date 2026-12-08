const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const whale={nomCarte:"Great Whale",edition:"Urza's Saga",langue:"English",cardmarketId:123,trendPrice:20,usesExternalReference:false};
const sol={nomCarte:"Sol Ring",edition:"Unlimited",langue:"English",cardmarketId:124,trendPrice:110,usesExternalReference:false};
const samples=[
  {...whale,observationDate:"2026-06-03",availableCount:450},
  {...whale,observationDate:"2026-10-03",availableCount:200}
];
const prices=[
  {...whale,id:"p1",condition:"NM",observationDate:"2026-06-01",observedMinPrice:12.5},
  {...whale,id:"p2",condition:"EX",observationDate:"2026-07-01",observedMinPrice:10}
];
function page(file) {
  const html=fs.readFileSync(path.join(__dirname,"../../frontend",file),"utf8");
  const script=html.match(/<script>([\s\S]*?)<\/script>/)[1];
  const elements=new Map(),posts=[];
  function element(id) {
    if(!elements.has(id))elements.set(id,{value:"",textContent:"",innerHTML:"",checked:true,disabled:false,
      appendChild(){},focus(){},style:{}});
    return elements.get(id);
  }
  const ctx=vm.createContext({console:{log(){}},URL,Intl,Date,Map,Set,
    document:{getElementById:element,createElement:()=>({})},
    localStorage:{getItem:()=>null,setItem(){}},confirm:()=>true,
    fetch:async (url,opts)=>{
      let data;
      if(String(url).endsWith("cards.json"))data={cards:[whale,sol]};
      else if(String(url).endsWith("watchlist.json"))data={watchlistCards:[whale,sol]};
      else if(String(url).includes("stock=1")){
        if(opts.method==="GET")data={ok:true,stocks:samples.map(s=>({...s}))};
        else{
          const b=JSON.parse(opts.body);posts.push(b);
          if(b.type==="save")data={ok:true,stock:b};
          if(b.type==="delete")data={ok:true};
          if(b.type==="trend")data={ok:true,trend:[{date:"2026-06-01",price:13},{date:"2026-10-03",price:25}]};
        }
      } else {
        if(opts.method!=="GET")throw new Error("Unexpected price write");
        data={ok:true,observations:prices,trackedCards:[]};
      }
      return {ok:true,status:200,json:async()=>data,text:async()=>JSON.stringify(data)};
    }
  });
  vm.runInContext(script,ctx);
  return {element,posts,run:code=>vm.runInContext(code,ctx),html};
}
test("admin stock only accepts zero, prioritized >=30 days, no pricing write",async()=>{
  const p=page("admin.html");
  await p.run("loadPortfolio()");
  await p.run("loadData()");
  p.run("fillCardFields(allSelectableCards.find(c=>c.nomCarte==='Great Whale'))");
  p.element("stockCount").value="0";
  await p.run("saveSelectedStock()");
  assert.equal(p.posts[0].availableCount,0);
  assert.equal(p.posts[0].type,"save");
  assert.equal(p.run("stockRows(currentStockCard())[0].availableCount"),0);
  await p.run("loadStockPriority()");
  assert.equal(p.run("randomCards.length"),1);
  assert.equal(p.run("randomCards[0].nomCarte"),"Sol Ring");
  p.element("random-stock-0").value="30";
  await p.run("saveQuickStock(0)");
  assert.equal(p.posts[1].availableCount,30);
  assert.equal(p.posts[1].nomCarte,"Sol Ring");
});
test("observation chart and table combine actual dates; stock is independent of condition filter and deletion",async()=>{
  const p=page("market-observations.html");
  p.element("conditionFilter").value="all";
  await p.run("loadData()");
  await p.run("selectObservationCard(observations[0])");
  assert.equal(p.element("summaryStock").textContent,"200");
  assert.equal(p.element("summaryStockCount").textContent,2);
  assert.equal(p.element("summaryStockChange").textContent,"-55.6 %");
  assert.equal(p.run("selectedRows.length"),4);
  assert.match(p.element("chartBox").innerHTML,/Stock — 2026-06-03 — 450 exemplaires/);
  assert.match(p.element("chartBox").innerHTML,/NM — 2026-06-01 — 12.50 €/);
  assert.match(p.element("chartBox").innerHTML,/Trend — 2026-10-03 — 25.00 €/);
  p.element("conditionFilter").value="NM";
  p.run("renderSelectedCard()");
  assert.equal(p.element("summaryCount").textContent,1);
  assert.equal(p.element("summaryStockCount").textContent,2);
  await p.run("deleteStockDate('2026-10-03')");
  assert.equal(p.element("summaryStock").textContent,"450");
  assert.equal(p.run("observations.length"),2);
  assert.equal(p.posts.at(-1).type,"delete");
});
test("stock-only card and zero baseline are supported, never invent missing observations",async()=>{
  const p=page("market-observations.html");
  p.element("conditionFilter").value="all";
  await p.run("loadData()");
  p.run("stockObservations.push({nomCarte:'Stock only',edition:'Unlimited',langue:'English',observationDate:'2026-06-01',availableCount:0},{nomCarte:'Stock only',edition:'Unlimited',langue:'English',observationDate:'2026-07-01',availableCount:10}); buildCardSelect()");
  await p.run("selectObservationCard(stockObservations.at(-1))");
  assert.equal(p.element("summaryCount").textContent,0);
  assert.equal(p.element("summaryStock").textContent,"10");
  assert.equal(p.element("summaryStockChange").textContent,"+10 ex.");
  assert.match(p.element("obsBody").innerHTML,/0<\/strong>/);
  assert.match(p.element("chartBox").innerHTML,/0 exemplaires/);
});
