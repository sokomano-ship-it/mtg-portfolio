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
function page(file, options={}) {
  const cards=options.cards||[whale,sol];
  const priceRows=options.prices||prices;
  let storedStocks=(options.stocks||samples).map(s=>({...s}));
  const html=fs.readFileSync(path.join(__dirname,"../../frontend",file),"utf8");
  const script=html.match(/<script>([\s\S]*?)<\/script>/)[1];
  const elements=new Map(),posts=[];
  function element(id) {
    if(!elements.has(id))elements.set(id,{value:"",textContent:"",innerHTML:"",checked:true,disabled:false,
      appendChild(){},focus(){},style:{}});
    return elements.get(id);
  }
  const ctx=vm.createContext({PriceObservationPriority:require("../../frontend/price-observation-priority"),console:{log(){}},URL,Intl,Date,Map,Set,
    document:{getElementById:element,createElement:()=>({appendChild(){},setAttribute(){},addEventListener(){}})},
    localStorage:{getItem:()=>null,setItem(){}},confirm:()=>true,
    fetch:async (url,opts)=>{
      let data;
      if(String(url).endsWith("cards.json"))data={cards};
      else if(String(url).endsWith("watchlist.json"))data={watchlistCards:options.watchlist||cards};
      else if(String(url).endsWith("radar-stock-priorities.json"))data=options.radarPriorities||{};
      else if(String(url).endsWith("radar-purchase.json"))data=options.radarPurchase||{};
      else if(String(url).endsWith("stock-reference-panel.json"))data=options.panel||{version:1,cards:[]};
      else if(String(url).includes("stock=1")){
        if(opts.method==="GET")data={ok:true,stocks:storedStocks.map(s=>({...s}))};
        else{
          const b=JSON.parse(opts.body);posts.push(b);
          if(b.type==="save"){
            storedStocks=storedStocks.filter(s=>s.nomCarte!==b.nomCarte||s.edition!==b.edition||s.observationDate!==b.observationDate);
            storedStocks.push({...b});
            data={ok:true,stock:b};
          }
          if(b.type==="delete")data={ok:true};
          if(b.type==="trend")data={ok:true,trend:[{date:"2026-06-01",price:13},{date:"2026-10-03",price:25}]};
        }
      } else {
        if(opts.method!=="GET")throw new Error("Unexpected price write");
        data={ok:true,observations:priceRows,trackedCards:options.trackedCards||[]};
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
  p.element("stockCardSearch").value="Great Whale — Urza's Saga";
  p.run("handleStockSearchInput()");
  p.element("stockCount").value="0";
  await p.run("saveSelectedStock()");
  assert.equal(p.posts[0].availableCount,0);
  assert.equal(p.posts[0].type,"save");
  assert.equal(p.run("stockRows(currentStockCard())[0].availableCount"),0);
  await p.run("loadStockPriority()");
  assert.equal(p.run("stockCards.length"),1);
  assert.equal(p.run("stockCards[0].nomCarte"),"Sol Ring");
  p.element("stock-quantity-0").value="30";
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
  assert.match(p.element("chartBox").innerHTML,/class="stock-cross"/);
  assert.match(p.element("chartBox").innerHTML,/>× Stock<\/text>/);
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

test("price queue stays independent, all prices including <=5 and five slots",async()=>{
  const low={...whale,nomCarte:"Low reobserved",cardmarketId:999,trendPrice:2};
  const cheap={...whale,nomCarte:"Cheap new",cardmarketId:998,trendPrice:0.5};
  const manual={...whale,nomCarte:"No trend",cardmarketId:null,trendPrice:0};
  const p=page("admin.html",{cards:[whale,sol,low,cheap,manual],prices:[...prices,{...sol,observationDate:"2026-06-01",observedMinPrice:100,condition:"NM"},{...low,observationDate:"2026-06-01",observedMinPrice:2,condition:"NM"}]});
  await p.run("loadPortfolio()");
  await p.run("loadData()");
  p.run("loadRandomCards()");
  assert.equal(p.run("randomCards.length"),5);
  assert.equal(p.run("randomCards[0].nomCarte"),"Cheap new");
  assert.equal(p.run("randomCards[1].nomCarte"),"No trend");
  // Only the low-price observed card remains eligible.
  p.run("allSelectableCards=allSelectableCards.filter(c=>c.nomCarte==='Low reobserved');loadRandomCards()");
  assert.equal(p.run("randomCards[0].nomCarte"),"Low reobserved");
  assert.equal(p.run("randomCards.length"),1);
  assert.doesNotMatch(p.element("randomCardsBody").innerHTML,/stock-/);
});
test("stock queue selects five, independent of price queue and price drafts",async()=>{
  const more=Array.from({length:7},(_,i)=>({...whale,nomCarte:"Extra "+i,cardmarketId:300+i,trendPrice:20+i}));
  const cheap={...whale,nomCarte:"Exactly five",cardmarketId:400,trendPrice:5};
  const external={...whale,nomCarte:"External",cardmarketId:401,trendPrice:1000,usesExternalReference:true};
  const variant={...more[6],langue:"French"};
  const p=page("admin.html",{cards:[whale,sol,...more,cheap,external,variant],stocks:[
    {...more[5],observationDate:"2026-01-01",availableCount:100},
    {...more[4],observationDate:new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Paris"}).format(new Date()),availableCount:3}
  ]});
  await p.run("loadPortfolio()");
  await p.run("loadData()");
  p.run("loadRandomCards()");
  const before=p.run("JSON.stringify(randomCards)");
  p.element("random-0-NM").value="12.34";
  await p.run("loadStockPriority()");
  assert.equal(p.run("stockCards.length"),5);
  assert.equal(p.run("JSON.stringify(randomCards)"),before);
  assert.equal(p.element("random-0-NM").value,"12.34");
  const selected=JSON.parse(p.run("JSON.stringify(stockCards.map(c=>c.nomCarte))"));
  assert.deepEqual(selected,["Sol Ring","Extra 6","Extra 3","Extra 2","Extra 1"]);
  p.element("stock-quantity-0").value="0";
  p.element("stock-quantity-1").value="400";
  const stockBefore=p.run("JSON.stringify(stockCards)");
  p.run("loadRandomCards()");
  assert.equal(p.run("JSON.stringify(stockCards)"),stockBefore);
  assert.equal(p.element("stock-quantity-0").value,"0");
  await p.run("saveAllQuickStocks()");
  assert.deepEqual(p.posts.map(b=>[b.nomCarte,b.availableCount]),[["Sol Ring",0],["Extra 6",400]]);
  assert.equal(p.element("random-0-NM").value,"12.34");
  assert.match(p.element("stockStatus").textContent,/2 stock/);
});
test("stock priority completes the census before any repeat",async()=>{
  const older={...whale,nomCarte:"Older",cardmarketId:202,trendPrice:8};
  const newer={...whale,nomCarte:"Newer",cardmarketId:203,trendPrice:1000};
  const p=page("admin.html",{cards:[whale,sol,older,newer],stocks:[
    {...whale,observationDate:"2026-08-01",availableCount:10},
    {...older,observationDate:"2026-06-01",availableCount:20},
    {...newer,observationDate:"2026-07-01",availableCount:30}
  ]});
  await p.run("loadPortfolio()");
  await p.run("loadData()");
  await p.run("loadStockPriority()");
  assert.deepEqual(JSON.parse(p.run("JSON.stringify(stockCards.map(c=>c.nomCarte))")),["Sol Ring"]);
});

test("FWB uses Revised proxy only for eligibility, higher own estimate wins, and Crusade qualifies without product ID",async()=>{
  const fwb={nomCarte:"Serendib Efreet",edition:"Foreign White Bordered",langue:"French",cardmarketId:101,
    trendPrice:3.5,usesExternalReference:true,referenceEdition:"Revised",referenceName:"Serendib Efreet",
    referenceMarketAnchorPrice:3.5,estimatedByCondition:{NM:39.08,EX:28},observationDaysCount:3};
  const rev={nomCarte:"Serendib Efreet",edition:"Revised",langue:"English",cardmarketId:101,trendPrice:3.5};
  const fallback={...fwb,nomCarte:"Proxy card",estimatedByCondition:{NM:1},observationDaysCount:0,
    referenceName:"Proxy card",referenceMarketAnchorPrice:9,trendPrice:9};
  const fallbackRow={...rev,nomCarte:"Proxy card",trendPrice:11};
  const special={nomCarte:"Crusade",edition:"Foreign White Bordered",langue:"French",cardmarketId:null,
    trendPrice:null,estimatedByCondition:{NM:8.5,EX:7.98},observationDaysCount:1};
  const direct={...fwb,nomCarte:"Direct FWB",usesExternalReference:false,trendPrice:22};
  const noEvidence={...special,nomCarte:"No evidence",estimatedByCondition:{NM:100},observationDaysCount:0};
  const p=page("admin.html",{cards:[fwb,rev,fallback,special,direct,noEvidence],watchlist:[fwb,rev,fallback,fallbackRow,special,direct,noEvidence],stocks:[],prices:[]});
  await p.run("loadPortfolio()"); await p.run("loadData()"); await p.run("loadStockPriority()");
  const got=JSON.parse(p.run("JSON.stringify(stockCards.map(c=>[c.nomCarte,c.edition,c.marketValue,c.stockPriceSource]))"));
  assert.deepEqual(got,[
    ["Serendib Efreet","Foreign White Bordered",39.08,"Estimation NM (édition propre)"],
    ["Direct FWB","Foreign White Bordered",22,"Trend Cardmarket (édition propre)"],
    ["Proxy card","Foreign White Bordered",11,"Trend Revised (référence FWB)"],
    ["Crusade","Foreign White Bordered",8.5,"Estimation NM (édition propre)"]
  ]);
  p.element("stock-quantity-0").value="123";
  await p.run("saveQuickStock(0)");
  assert.equal(p.posts[0].edition,"Foreign White Bordered");
  assert.equal(p.posts[0].nomCarte,"Serendib Efreet");
  assert.equal(p.posts[0].availableCount,123);
  assert.equal(p.posts[0].type,"save");
  assert.equal(p.posts[0].marketValue,undefined);
});
test("manual special cards newly tracked outside daily export qualify on latest same-print observations",async()=>{
  const special={nomCarte:"Crusade",edition:"Unlimited",langue:"English",priceMode:"manual"};
  const p=page("admin.html",{cards:[],watchlist:[],trackedCards:[special],stocks:[],prices:[
    {...special,condition:"NM",observationDate:"2026-07-01",observedMinPrice:130},
    {...special,condition:"NM",observationDate:"2026-08-01",observedMinPrice:120},
    {...special,condition:"NM",observationDate:"2026-08-01",observedMinPrice:125},
    {...special,edition:"Revised",condition:"NM",observationDate:"2026-08-02",observedMinPrice:500},
  ]});
  await p.run("loadPortfolio()"); await p.run("loadData()"); await p.run("loadStockPriority()");
  assert.equal(p.run("stockCards.length"),1);
  assert.equal(p.run("stockCards[0].marketValue"),120);
  assert.equal(p.run("stockCards[0].stockPriceSource"),"Observation NM (édition propre)");
});
test("FWB can use its published Revised reference if Revised is absent from watchlist",async()=>{
  const fwb={nomCarte:"Only FWB",edition:"FWB",langue:"French",cardmarketId:55,
    trendPrice:7,referenceMarketAnchorPrice:7,referenceEdition:"Revised",referenceName:"Only FWB",usesExternalReference:true};
  const p=page("admin.html",{cards:[fwb],stocks:[],prices:[]});
  await p.run("loadPortfolio()"); await p.run("loadData()"); await p.run("loadStockPriority()");
  assert.equal(p.run("stockCards.length"),1);
  assert.equal(p.run("stockCards[0].marketValue"),7);
  assert.equal(p.run("stockCards[0].stockPriceSource"),"Trend Revised (référence FWB)");
});

test("first pass includes explicitly tracked below 5 or without price, not untracked bulk; no repeat fills unused slots",async()=>{
  const cheap={...whale,nomCarte:"Cheap tracked",trendPrice:.12};
  const missing={...whale,nomCarte:"Unknown tracked",cardmarketId:null,trendPrice:null};
  const bulk={...whale,nomCarte:"Ordinary bulk",trendPrice:.03};
  const p=page("admin.html",{cards:[whale,sol,cheap,bulk],trackedCards:[cheap,missing],stocks:[
    {...whale,observationDate:"2020-01-01",availableCount:300},
    {...sol,observationDate:"2020-01-01",availableCount:20}
  ]});
  await p.run("loadPortfolio()");await p.run("loadData()");await p.run("loadStockPriority()");
  assert.deepEqual(JSON.parse(p.run("JSON.stringify(stockCards.map(c=>c.nomCarte))")),["Cheap tracked","Unknown tracked"]);
  assert.equal(p.run("stockCards[1].marketValue"),0);
});
test("after complete coverage, every repeat rule works with a single stock observation",async()=>{
  const date=new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Paris"}).format(new Date());
  const ago=n=>new Date(Date.parse(date)-n*86400000).toISOString().slice(0,10);
  const a={...whale,nomCarte:"US lead",trendPrice:25}, b={...whale,nomCarte:"Scarce",trendPrice:15},
    c={...whale,nomCarte:"Ordinary",trendPrice:15}, d={...sol,nomCarte:"Big",trendPrice:100},
    e={...whale,nomCarte:"Too recent",trendPrice:40}, f={...b,nomCarte:"Stock drop only",trendPrice:15},
    g={...b,nomCarte:"Zero stock",trendPrice:6};
  const key=c=>JSON.stringify([c.nomCarte.toLowerCase(),c.edition.toLowerCase()]);
  const stock=(c,n,count)=>({...c,observationDate:ago(n),availableCount:count});
  const p=page("admin.html",{cards:[a,b,c,d,e,f,g],stocks:[stock(a,15,50),stock(b,30,49),
    stock(c,365,80),stock(d,60,50),stock(e,14,50),stock(f,90,60),stock(f,100,100),stock(g,30,0)],
    radarPurchase:{version:2,asOf:date,purchase:{version:2,shortlist:[key(a),key(e)]},cards:{
      [key(a)]:{name:a.nomCarte,edition:a.edition,purchase:{level:"potential"}},
      [key(e)]:{name:e.nomCarte,edition:e.edition,purchase:{level:"market"}}
    }}});
  await p.run("loadPortfolio()");await p.run("loadData()");await p.run("loadStockPriority()");
  assert.deepEqual(JSON.parse(p.run("JSON.stringify(stockCards.map(c=>c.nomCarte))")),["US lead","Scarce","Zero stock","Big","Ordinary"]);
  assert.match(p.element("stockPriorityHint").textContent,/7 \/ 7 impressions.*5 relectures prioritaires.*5 proposée/);
  assert.match(p.run("stockCards[0].selectionReason"),/Signal potentiel/);
  assert.equal(p.run("stockCards[4].selectionReason"),"Relevé annuel");
  // A second observation resets the interval; the historic initial date is irrelevant.
  p.element("stock-quantity-0").value="45";
  await p.run("saveQuickStock(0)");await p.run("loadStockPriority()");
  assert.equal(p.run("stockCards.some(c=>c.nomCarte==='US lead')"),false);
  assert.equal(p.posts.length,1);
});
test("repeat intervals are inclusive, price >5 and count <50 are strict; no declination requirement",()=>{
  const p=page("admin.html");
  const rule=(age,value,count,signal=null)=>p.run("stockRepeatRule("+JSON.stringify({stockDays:age,marketValue:value,history:[{availableCount:count}]})+","+JSON.stringify(signal)+")?.rank||0");
  assert.equal(rule(14,20,60,{score:1,reason:"Radar"}),0);
  assert.equal(rule(15,20,60,{score:1,reason:"Radar"}),11);
  assert.equal(rule(29,20,49),0);
  assert.equal(rule(30,20,49),3);
  assert.equal(rule(30,20,0),3);
  assert.equal(rule(30,20,50),0);
  assert.equal(rule(30,5,49),0);
  assert.equal(rule(59,100,100),0);
  assert.equal(rule(60,100,100),2);
  assert.equal(rule(60,99.99,100),0);
  assert.equal(rule(30,100,49),3);
  assert.equal(rule(60,100,49,{score:4}),14);
  assert.equal(rule(364,0,100),0);
  assert.equal(rule(365,0,100),1);
  assert.equal(rule(30,50,null),0);
});
test("valid empty unified radar does not fall back to rejected old price signals",async()=>{
  const date=new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Paris"}).format(new Date());
  const key=JSON.stringify([whale.nomCarte.toLowerCase(),whale.edition.toLowerCase()]);
  const p=page("admin.html",{radarPurchase:{version:2,asOf:date,purchase:{version:2,shortlist:[]},cards:{}},
    radarPriorities:{asOf:date,signals:{[key]:{score:4,reason:"Legacy"}}}});
  const r=await p.run("loadStockRadarSignals(Date.parse(stockToday()))");
  assert.equal(r.signals.size,0);assert.equal(r.status,"");
});
test("stock signal source uses exact printing, excludes watch levels and falls back only if unavailable",async()=>{
  const date=new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Paris"}).format(new Date());
  const key=JSON.stringify([whale.nomCarte.toLowerCase(),whale.edition.toLowerCase()]);
  const other=JSON.stringify([whale.nomCarte.toLowerCase()+" (v.2)",whale.edition.toLowerCase()]);
  const ignored=JSON.stringify([sol.nomCarte.toLowerCase(),sol.edition.toLowerCase()]);
  const p=page("admin.html",{radarPurchase:{version:2,asOf:date,purchase:{version:2,shortlist:[key,other,ignored]},cards:{
    [key]:{name:whale.nomCarte,edition:whale.edition,purchase:{level:"fast"}},
    [other]:{name:whale.nomCarte,edition:whale.edition,purchase:{level:"market"}},
    [ignored]:{name:sol.nomCarte,edition:sol.edition,purchase:{level:"watch"}}
  }}});
  const r=await p.run("loadStockRadarSignals(Date.parse(stockToday()))");
  assert.equal(r.signals.size,1);assert.equal(r.signals.get(key).score,3);
  const fallback=page("admin.html",{radarPurchase:{version:2,asOf:"2020-01-01",purchase:{version:2,shortlist:[]},cards:{}},
    radarPriorities:{asOf:date,signals:{[key]:{score:4,reason:"Legacy"}}}});
  const f=await fallback.run("loadStockRadarSignals(Date.parse(stockToday()))");
  assert.equal(f.signals.size,1);assert.match(f.status,/secours/);
  const none=page("admin.html");
  const n=await none.run("loadStockRadarSignals(Date.parse(stockToday()))");
  assert.equal(n.signals.size,0);assert.match(n.status,/indisponibles/);
});

test("owned Fourth Edition Wrath of God qualifies for its first stock despite sub-five Trend; own NM/EX only",async()=>{
  const wrath={nomCarte:"Wrath of God",edition:"Fourth Edition",langue:"French",cardmarketId:6142,
    trendPrice:4.4,estimatedByCondition:{NM:5.68,EX:4.05},observationDaysCount:2};
  const shivan={...wrath,nomCarte:"Shivan Dragon",cardmarketId:1,trendPrice:3.14,estimatedByCondition:{NM:4.69}};
  const noEvidence={...wrath,nomCarte:"No grade evidence",cardmarketId:2,observationDaysCount:0,estimatedByCondition:{NM:15}};
  const oldOnly={...wrath,nomCarte:"Old observation",cardmarketId:3,observationDaysCount:0,estimatedByCondition:{NM:3}};
  const wrongLang={...wrath,nomCarte:"Wrong language",cardmarketId:4,observationDaysCount:0,estimatedByCondition:{NM:3}};
  const cheap={...wrath,nomCarte:"Still inexpensive",cardmarketId:5,estimatedByCondition:{NM:.8},trendPrice:.3};
  const today=new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Paris"}).format(new Date());
  const ago=n=>new Date(Date.parse(today)-n*86400000).toISOString().slice(0,10);
  const rec=(c,v,n,grade="NM")=>({...c,condition:grade,observedMinPrice:v,observationDate:ago(n),source:"Cardmarket"});
  const p=page("admin.html",{cards:[wrath,shivan,noEvidence,oldOnly,wrongLang,cheap],stocks:[],prices:[
    rec(shivan,9,10),rec(oldOnly,50,181),rec({...wrongLang,langue:"Italian"},100,2),rec({...cheap,edition:"Unlimited"},100,2)
  ]});
  await p.run("loadPortfolio()");await p.run("loadData()");await p.run("loadStockPriority()");
  assert.deepEqual(JSON.parse(p.run("JSON.stringify(stockCards.map(c=>[c.nomCarte,c.marketValue,c.stockPriceSource]))")),[
    ["Shivan Dragon",9,"Observation NM (édition propre)"],["Wrath of God",5.68,"Estimation NM (édition propre)"]
  ]);
  assert.equal(p.posts.length,0);
});

test("stock click loads missing prerequisites itself and shows next deadline when nothing is due",async()=>{
  const date=new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Paris"}).format(new Date());
  const ago=n=>new Date(Date.parse(date)-n*86400000).toISOString().slice(0,10);
  const c={...sol,trendPrice:120};
  const p=page("admin.html",{cards:[c],stocks:[{...c,observationDate:ago(10),availableCount:200}],prices:[]});
  // No manual loadData / loadPortfolio actions before the stock button.
  await p.run("loadStockPriority()");
  assert.equal(p.run("observationDataLoaded"),true);
  assert.equal(p.run("portfolioDataLoaded"),true);
  assert.equal(p.run("stockCards.length"),0);
  assert.match(p.element("stockPriorityHint").textContent,/1 \/ 1 impressions.*0 relectures prioritaires.*Prochaine échéance dans 50 j/);
  assert.equal(p.posts.length,0);
});
test("an isolated stock tension becomes eligible for re-observation after 30 days without bypassing initial coverage",async()=>{
  const date=new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Paris"}).format(new Date());
  const ago=n=>new Date(Date.parse(date)-n*86400000).toISOString().slice(0,10);
  const a={...whale,nomCarte:"Stock tension"},key=JSON.stringify([a.nomCarte.toLowerCase(),a.edition.toLowerCase()]);
  const report={version:2,asOf:date,purchase:{version:2,shortlist:[key]},cards:{[key]:{name:a.nomCarte,edition:a.edition,purchase:{level:"stock"}}}};
  const early=page("admin.html",{cards:[a],stocks:[{...a,observationDate:ago(15),availableCount:200}],prices:[],radarPurchase:report});
  await early.run("loadStockPriority()");
  assert.equal(early.run("stockCards.length"),0);
  assert.match(early.element("stockPriorityHint").textContent,/Prochaine échéance dans 15 j/);
  const p=page("admin.html",{cards:[a],stocks:[{...a,observationDate:ago(30),availableCount:200}],prices:[],radarPurchase:report});
  await p.run("loadStockPriority()");
  assert.equal(p.run("stockCards.length"),1);
  assert.match(p.run("stockCards[0].selectionReason"),/Tension de stock/);
  assert.equal(p.posts.length,0);
});

test("an older decline requests a new stock without creating a purchase alert or repeating superseded observations",async()=>{
  const date=new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Paris"}).format(new Date());
  const ago=n=>new Date(Date.parse(date)-n*86400000).toISOString().slice(0,10);
  const a={...whale,nomCarte:"Older decline"},key=JSON.stringify([a.nomCarte.toLowerCase(),a.edition.toLowerCase()]);
  const report={version:2,asOf:date,purchase:{version:2,shortlist:[],stockRechecks:{[key]:{name:a.nomCarte,edition:a.edition,date:ago(45)}}},cards:{}};
  const p=page("admin.html",{cards:[a],stocks:[{...a,observationDate:ago(45),availableCount:200}],prices:[],radarPurchase:report});
  await p.run("loadStockPriority()");
  assert.equal(p.run("stockCards.length"),1);
  assert.match(p.run("stockCards[0].selectionReason"),/Ancienne baisse/);
  const latest=page("admin.html",{cards:[a],stocks:[{...a,observationDate:ago(30),availableCount:200}],prices:[],radarPurchase:report});
  await latest.run("loadStockPriority()");
  assert.equal(latest.run("stockCards.length"),0);
});

test("reference panel is eligible even when price falls, respects first-read priority and reserves a slot after 60 days",async()=>{
  const today=new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Paris"}).format(new Date());
  const ago=n=>new Date(Date.parse(today)-n*86400000).toISOString().slice(0,10);
  const ref={...whale,nomCarte:"Fixed panel",trendPrice:2};
  const cards=[...Array.from({length:6},(_,i)=>({...whale,nomCarte:"Radar "+i,cardmarketId:100+i})),ref];
  const k=c=>JSON.stringify([c.nomCarte.toLowerCase(),c.edition.toLowerCase()]);
  const report={version:2,asOf:today,purchase:{version:2,shortlist:cards.slice(0,6).map(k)},cards:Object.fromEntries(cards.slice(0,6).map(c=>[k(c),{name:c.nomCarte,edition:c.edition,purchase:{level:"market"}}]))};
  const panel={version:1,cards:[ref]};
  const base={cards,prices:[],radarPurchase:report,panel};
  const makeStocks=days=>cards.map(c=>({...c,observationDate:ago(c===ref?days:20),availableCount:200}));
  const early=page("admin.html",{...base,stocks:makeStocks(59)});await early.run("loadStockPriority()");
  assert.equal(early.run("stockCards.some(c=>c.referencePanel)"),false);
  const due=page("admin.html",{...base,stocks:makeStocks(60)});await due.run("loadStockPriority()");
  assert.equal(due.run("stockCards.length"),5);
  assert.equal(due.run("stockCards.some(c=>c.referencePanel)"),true);
  assert.match(due.run("stockCards.find(c=>c.referencePanel).selectionReason"),/Échantillon de référence/);
  const missing=page("admin.html",{...base,stocks:makeStocks(60).slice(1)});await missing.run("loadStockPriority()");
  assert.equal(missing.run("stockCards.length"),1);assert.equal(missing.run("stockCards[0].nomCarte"),cards[0].nomCarte);
  assert.equal(due.posts.length,0);
});
