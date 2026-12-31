"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const {performance} = require("node:perf_hooks");
const script = fs.readFileSync(path.join(__dirname,"../../frontend/admin.html"),"utf8").match(/<script>([\s\S]*?)<\/script>/)[1];
const grades=["PO","PL","LP","GD","EX","NM"];
const card=i=>({nomCarte:"Card "+i,edition:"Fifth Edition",langue:"French",cardmarketId:i+1,trendPrice:i+1});
const defaultSource="Forfait initialisation 0.02 EUR";
const row=(c,i,more={})=>({...c,id:"row-"+c.nomCarte+"-"+i,observationDate:"2026-01-01",condition:grades[i%6],observedMinPrice:1,...more});
function page(cards,observations,options={}) {
  const elements=new Map(),posts=[],gets=[],storage=options.storage||new Map();
  const element=id=>{
    if(!elements.has(id))elements.set(id,{value:"",innerHTML:"",textContent:"",style:{},appendChild(){},focus(){}});
    return elements.get(id);
  };
  const ctx=vm.createContext({PriceObservationPriority:require("../../frontend/price-observation-priority"),console:{log(){}},URL,Intl,Date,Map,Set,document:{
    getElementById:element,createElement:()=>({}),createDocumentFragment:()=>({appendChild(){}})},
    localStorage:{getItem:key=>storage.get(key)||null,setItem:(key,value)=>storage.set(key,value)},confirm:options.confirm||(()=>true),
    fetch:async(url,opts={})=>{
      let data;
      if(String(url).endsWith("cards.json"))data={cards};
      else if(String(url).endsWith("watchlist.json"))data={watchlistCards:options.watchlist||[]};
      else if(opts.method==="GET"){
        gets.push(String(url));
        data=String(url).includes("stock=1")?{ok:true,stocks:[]}:{ok:true,observations,trackedCards:options.trackedCards||[]};
      }else{
        const body=JSON.parse(opts.body);posts.push(body);
        const saved=(body.cards||[body]).flatMap(c=>c.entries.map((entry,i)=>({...c,...entry,id:"saved:"+c.nomCarte+i,observationDate:new Date().toISOString().slice(0,10),source:"Cardmarket"})));
        data={ok:true,observations:saved,count:saved.length};
      }
      return {ok:true,status:200,json:async()=>data,text:async()=>JSON.stringify(data)};
    }
  });
  vm.runInContext(script,ctx);
  return {element,posts,gets,run:s=>vm.runInContext(s,ctx)};
}
test("3427 cards / 17094 observations: index builds once and quick selection stays linear",async()=>{
  const cards=Array.from({length:3427},(_,i)=>card(i));
  const observations=cards.slice(0,2849).flatMap(c=>grades.map((_,i)=>row(c,i)));
  const p=page(cards,observations);
  await p.run("loadPortfolio()");
  await p.run("loadData()");
  p.run("let calls=0; const oldKey=cardKey; cardKey=function(c){calls++;return oldKey(c)};");
  const start=performance.now();
  p.run("loadRandomCards()");
  const ms=performance.now()-start;
  assert.equal(p.run("randomCards[0].nomCarte"),"Card 3426");
  assert.equal(p.run("randomCards[4].nomCarte"),"Card 3422");
  assert.equal(p.run("observationCountForCard(allSelectableCards.find(c=>c.nomCarte==='Card 0'))"),1);
  assert.ok(p.run("calls")<cards.length*3);
  assert.equal(p.element("statCardsWithoutObservations").textContent,"578");
  console.log("Indexed selection:",ms.toFixed(1),"ms,",p.run("calls"),"key calculations; old full scans would require",cards.length*observations.length);
});
test("batch save writes all five cards in one request, updates coverage without reload; no duplicate replay",async()=>{
  const cards=Array.from({length:5},(_,i)=>card(i));
  const p=page(cards,[]);
  await p.run("loadPortfolio()");
  await p.run("loadData()");
  p.run("loadRandomCards()");
  const before=p.gets.length;
  for(let i=0;i<5;i++)for(const g of grades)p.element("random-"+i+"-"+g).value="2";
  await p.run("saveAllRandomObservations()");
  assert.equal(p.posts.length,1);
  assert.equal(p.posts[0].type,"addConditionObservationBatch");
  assert.equal(p.posts[0].cards.length,5);
  assert.equal(p.gets.length,before);
  assert.equal(p.run("observations.length"),30);
  assert.equal(p.element("statCardsWithoutObservations").textContent,"0");
  assert.equal(p.element("random-0-NM").value,"");
  p.element("random-0-NM").value="2";
  await p.run("saveRandomObservation(0)");
  assert.equal(p.posts.length,1);
});
test("forfeit-only cheap references complete coverage but do not return in quick manual queue",async()=>{
  const c={...card(0),trendPrice:.14}, real=card(1);
  const p=page([c,real],[row(c,0,{source:defaultSource,observedMinPrice:.02}),row(real,0)]);
  await p.run("loadPortfolio()");
  await p.run("loadData()");
  p.run("loadRandomCards()");
  assert.equal(p.run("randomCards.length"),1);
  assert.equal(p.run("randomCards[0].nomCarte"),real.nomCarte);
  assert.equal(p.element("statCardsWithoutObservations").textContent,"0");
});
test("low own Trend with cheap observations is removed from repeats even on a large percentage anomaly",async()=>{
  const cheap=(i,trendPrice)=>({...card(i),trendPrice,avg30:.10,avg1:.49,avg7:.14,
    usesExternalReference:false,marketReferenceType:"same_printing_market"});
  const cloak=cheap(0,.23),shaman=cheap(1,.16),boundary=cheap(2,1.00),above=cheap(3,1.01);
  const missing=cheap(4,.05),valuable={...cheap(5,.08),nomCarte:"War Elephant (V.2)"};
  const cards=[cloak,shaman,boundary,above,missing,valuable];
  const observations=[cloak,shaman,boundary,above].flatMap(c=>grades.map((_,i)=>row(c,i,{observedMinPrice:.02})));
  observations.push(row(valuable,5,{observedMinPrice:20}),row(valuable,4,{observedMinPrice:9.94}));
  const p=page(cards,observations);
  await p.run("loadPortfolio()");await p.run("loadData()");p.run("loadRandomCards()");
  const selected=JSON.parse(p.run("JSON.stringify(randomCards.map(c=>c.nomCarte))"));
  assert.equal(selected[0],missing.nomCarte);
  assert.deepEqual(new Set(selected.slice(1)),new Set([above.nomCarte,valuable.nomCarte]));
  assert.equal(p.element("statCardsWithoutObservations").textContent,"1");
  assert.match(p.element("log").textContent,/3 référence.s. de faible valeur/);
  assert.equal(p.posts.length,0);
});
test("cheap FWB proxy and missing Trend are skipped only with own good-grade evidence; valuable grades remain",async()=>{
  const make=(i,extra={})=>({...card(i),trendPrice:.10,avg30:.05,avg1:.40,usesExternalReference:false,...extra});
  const proxy=make(0,{nomCarte:"Ironroot Treefolk",edition:"Foreign White Bordered",trendPrice:.18,avg30:.12,avg1:.35,avg7:.13,usesExternalReference:true,marketReferenceRole:"evolution_only",marketReferenceType:"same_card_different_printing_proxy"});
  const missing=make(1,{trendPrice:0,nmPrice:.10});
  const corrected=make(2),stillValuable=make(3);
  const valuableProxy={...proxy,nomCarte:"Valuable FWB"};
  const poOnly=make(4,{trendPrice:0,nmPrice:.02});
  const risingProxy={...proxy,nomCarte:"Rising FWB",trendPrice:1.01};
  const observations=[...grades.map((_,i)=>row(proxy,i,{observedMinPrice:.02})),row(missing,5,{observedMinPrice:.02}),
    row(corrected,5,{observedMinPrice:10,observationDate:"2025-01-01"}),
    row(corrected,5,{id:"new-corrected",observedMinPrice:.02,observationDate:"2026-01-01"}),
    row(stillValuable,5,{observedMinPrice:10,observationDate:"2025-01-01"}),
    row(stillValuable,4,{observedMinPrice:.02,observationDate:"2026-01-01"}),
    row(valuableProxy,5,{observedMinPrice:15}),
    row(poOnly,0,{observedMinPrice:.02}),
    row(risingProxy,5,{observedMinPrice:.02})];
  const p=page([proxy,missing,corrected,stillValuable,valuableProxy,poOnly,risingProxy],observations);
  await p.run("loadPortfolio()");await p.run("loadData()");
  const skipped=JSON.parse(p.run("JSON.stringify(allSelectableCards.filter(lowValuePriceRepeat).map(c=>c.nomCarte))"));
  assert.deepEqual(new Set(skipped),new Set([proxy.nomCarte,missing.nomCarte,corrected.nomCarte]));
  p.run("loadRandomCards()");
  assert.ok(!JSON.parse(p.run("JSON.stringify(randomCards.map(c=>c.nomCarte))")).includes(proxy.nomCarte));
  assert.equal(p.element("statCardsWithoutObservations").textContent,"0");
  assert.equal(p.posts.length,0);
});
test("tracked-only cheap card can return to the queue when its own published Trend rises",async()=>{
  const low={...card(0),trendPrice:.18},rise={...card(1),trendPrice:1.01},unknown={...card(2),trendPrice:0};
  const p=page([], [row(low,5,{observedMinPrice:.02,source:defaultSource}),
    row(rise,5,{observedMinPrice:.02,source:defaultSource}),row(unknown,4,{observedMinPrice:.02})],
    {trackedCards:[low,rise,unknown],watchlist:[low,rise]});
  await p.run("loadPortfolio()");await p.run("loadData()");p.run("loadRandomCards()");
  assert.deepEqual(JSON.parse(p.run("JSON.stringify(randomCards.map(c=>c.nomCarte))")),[rise.nomCarte]);
  assert.equal(p.element("statCardsWithoutObservations").textContent,"0");
  assert.equal(p.posts.length,0);
});
test("the 1.00 EUR threshold is inclusive for both latest grades and market Trend",async()=>{
  const at={...card(0),trendPrice:1.00},aboveGrade={...card(1),trendPrice:.30},
    aboveTrend={...card(2),trendPrice:1.01},cheapWithoutObservation={...card(3),trendPrice:.10};
  const p=page([at,aboveGrade,aboveTrend,cheapWithoutObservation],[
    row(at,5,{observedMinPrice:1.00}),row(at,4,{observedMinPrice:.80}),
    row(aboveGrade,5,{observedMinPrice:1.01}),row(aboveTrend,5,{observedMinPrice:.02})]);
  await p.run("loadPortfolio()");await p.run("loadData()");p.run("loadRandomCards()");
  assert.deepEqual(new Set(JSON.parse(p.run("JSON.stringify(randomCards.map(c=>c.nomCarte))"))),
    new Set([aboveGrade.nomCarte,aboveTrend.nomCarte,cheapWithoutObservation.nomCarte]));
  assert.equal(p.run("randomCards[0].nomCarte"),cheapWithoutObservation.nomCarte);
  assert.equal(p.posts.length,0);
});
test("when every card has an inexpensive own Trend and cheap recorded prices, no repeat is forced",async()=>{
  const cards=[0,1,2].map(i=>({...card(i),trendPrice:.2,avg30:.1,avg1:.6}));
  const p=page(cards,cards.map(c=>row(c,5,{observedMinPrice:.02})));
  await p.run("loadPortfolio()");await p.run("loadData()");p.run("loadRandomCards()");
  assert.equal(p.run("randomCards.length"),0);
  assert.match(p.element("log").textContent,/Aucune carte prioritaire/);
  assert.equal(p.posts.length,0);
});
test("sustained anomalies cannot be proposed until 14 days since the last price observation",async()=>{
  const past=days=>new Date(Date.now()-days*86400000).toISOString().slice(0,10);
  const c=[0,1,2,3].map(i=>({...card(i),trendPrice:100,avg30:10,avg1:100,avg7:100}));
  const p=page(c,[row(c[0],5,{observationDate:past(1)}),row(c[1],5,{observationDate:past(13)}),
    row(c[2],5,{observationDate:past(14)})]);
  await p.run("loadPortfolio()");await p.run("loadData()");p.run("loadRandomCards()");
  assert.deepEqual(JSON.parse(p.run("JSON.stringify(randomCards.map(c=>c.nomCarte))")),[c[3].nomCarte,c[2].nomCarte]);
});
test("next five skips current printing/language identities for the day, across reload; never auto-wraps",async()=>{
  const cards=Array.from({length:12},(_,i)=>card(i)),storage=new Map();
  const result=p=>JSON.parse(p.run("JSON.stringify(randomCards.map(c=>c.nomCarte))"));
  const p=page(cards,[],{storage});
  await p.run("loadPortfolio()");await p.run("loadData()");p.run("loadRandomCards()");
  const first=result(p);assert.equal(first.length,5);
  p.run("loadRandomCards(true)");const second=result(p);assert.equal(second.length,5);
  assert.equal(first.filter(c=>second.includes(c)).length,0);
  const reloaded=page(cards,[],{storage});
  await reloaded.run("loadPortfolio()");await reloaded.run("loadData()");reloaded.run("loadRandomCards()");
  assert.deepEqual(result(reloaded),second);
  reloaded.run("loadRandomCards(true)");assert.equal(result(reloaded).length,2);
  reloaded.run("loadRandomCards(true)");assert.deepEqual(result(reloaded),[]);
  assert.equal(reloaded.posts.length,0);
  // Simulate yesterday's saved rotation then reopen.
  reloaded.run('quickRotation.day="2020-01-01";localStorage.setItem(QUICK_PRICE_ROTATION_KEY,JSON.stringify({day:"2020-01-01",skipped:["anything"]}));loadRandomCards()');
  assert.deepEqual(result(reloaded),first);
});
test("next five preserves unsaved input when the user cancels",async()=>{
  const p=page(Array.from({length:10},(_,i)=>card(i)),[],{confirm:()=>false});
  await p.run("loadPortfolio()");await p.run("loadData()");p.run("loadRandomCards()");
  const first=p.run("randomCards[0].nomCarte");p.element("random-0-NM").value="5";
  p.run("loadRandomCards(true)");
  assert.equal(p.run("randomCards[0].nomCarte"),first);
  assert.equal(p.element("random-0-NM").value,"5");
  assert.equal(p.run("quickRotation.skipped.size"),0);
});
function apiFixture(){
  const source=fs.readFileSync(path.join(__dirname,"../../api/market-data.js"),"utf8");
  const calls=[];
  const store={loadMarketObservations:async()=>[{id:"full",ratios:{}}],
    loadAdminObservations:async()=>[{id:"compact"}],loadTrackedMarketCards:async()=>[],
    addMarketObservations:async rows=>calls.push(rows)};
  const mod={exports:{}};
  vm.runInNewContext(source,{module:mod,require:()=>store,URL,Date,Math,Number,Array,Set,JSON,
    process:{env:{ADMIN_PASSWORD:"test",TURSO_DATABASE_URL:"test",TURSO_AUTH_TOKEN:"test"}}});
  async function invoke(method,body,url="/api/market-data"){
    let data,status;
    await mod.exports({method,body,url,headers:{"x-admin-password":"test"}},{
      setHeader(){},status:s=>{status=s;return {json:v=>{data=v;}}}
    });
    return {status,data};
  }
  return {invoke,calls};
}
test("API keeps the full GET contract for other pages; compact GET is opt-in",async()=>{
  const {invoke}=apiFixture();
  assert.equal((await invoke("GET")).data.observations[0].id,"full");
  assert.equal((await invoke("GET",null,"/api/market-data?admin=1")).data.observations[0].id,"compact");
});
test("API validates entire batch before atomic write, returns actual saved observations and original ratios",async()=>{
  const {invoke,calls}=apiFixture();
  const c={...card(0),marketSnapshot:{trendPrice:4,avg30:5},entries:grades.map(condition=>({condition,observedMinPrice:2}))};
  const result=await invoke("POST",{type:"addConditionObservationBatch",cards:[c,{...c,nomCarte:"Other"}]});
  assert.equal(result.status,200);
  assert.equal(calls.length,1);
  assert.equal(calls[0].length,12);
  assert.equal(result.data.observations[0].ratios.vsTrendPrice,.5);
  assert.equal(result.data.observations[0].source,"Cardmarket");
  assert.equal(new Set(calls[0].map(x=>x.id)).size,12);
  assert.equal((await invoke("POST",{type:"addConditionObservationBatch",cards:[c,{...c,nomCarte:"Bad",entries:[{condition:"NM",observedMinPrice:-1}]}]})).status,400);
  assert.equal(calls.length,1);
  assert.equal((await invoke("POST",{type:"addConditionObservations",...c})).data.count,6);
  assert.equal(calls.length,2);
});

test("five price entries reserve slots for anomalies, expensive owned references and ordinary cards",async()=>{
  const past=d=>new Date(Date.parse(require("../../frontend/price-observation-priority").today())-d*86400000).toISOString().slice(0,10);
  const a=[0,1,2].map(i=>({...card(i),trendPrice:10,avg30:2,estimatedPrice:10}));
  const expensive=[3,4,5].map(i=>({...card(i),trendPrice:10,estimatedPrice:i===3?20:25}));
  const normal=[6,7].map(i=>({...card(i),trendPrice:5,estimatedPrice:5,quantity:500}));
  const duplicate={...expensive[0],estimatedPrice:4,etat:"PO"};
  const all=[...a,duplicate,...expensive,...normal];
  const observations=[...a.map(c=>row(c,5,{observationDate:past(15),observedMinPrice:5})),
    ...expensive.map((c,i)=>row(c,5,{observationDate:past(i===0?90:i===1?7:6),observedMinPrice:10})),
    ...normal.map((c,i)=>row(c,5,{observationDate:past(150+i),observedMinPrice:5}))];
  const p=page(all,observations);
  await p.run("loadPortfolio()");await p.run("loadData()");p.run("loadRandomCards()");
  const output=JSON.parse(p.run("JSON.stringify(randomCards)"));
  assert.equal(output.length,5);
  assert.equal(output.filter(c=>c.marketAnomaly).length,2);
  assert.deepEqual(output.slice(2,4).map(c=>c.nomCarte),[expensive[0].nomCarte,expensive[1].nomCarte]);
  assert.ok(normal.some(c=>c.nomCarte===output[4].nomCarte));
  assert.equal(p.run("allSelectableCards.find(c=>c.nomCarte==='Card 3').ownedUnitPrice"),20);
  assert.equal(p.run("allSelectableCards.find(c=>c.nomCarte==='Card 6').ownedUnitPrice"),5);
});
test("date objective counts real distinct days, excludes default, resumes at 90 days",async()=>{
  const P=require("../../frontend/price-observation-priority");
  const past=d=>new Date(Date.parse(P.today())-d*86400000).toISOString().slice(0,10);
  const c=[0,1,2].map(i=>({...card(i),estimatedPrice:35,trendPrice:2}));
  const obs=(card,days)=>days.map((d,i)=>row(card,i,{observationDate:past(d),observedMinPrice:12}));
  const observations=[...obs(c[0],[7,14,21,28,35]),row(c[0],5,{observationDate:past(7),observedMinPrice:15}),
    row(c[0],6,{observationDate:past(100),source:defaultSource,observedMinPrice:.02}),
    ...obs(c[1],[7,14,21,28,35,42]),...obs(c[2],[90,100,110,120,130,140])];
  const p=page(c,observations);await p.run("loadPortfolio()");await p.run("loadData()");p.run("loadRandomCards()");
  const output=JSON.parse(p.run("JSON.stringify(randomCards)"));
  assert.deepEqual(output.map(x=>x.nomCarte),[c[2].nomCarte,c[0].nomCarte]);
  assert.equal(output[1].realObservationDays,5);
  assert.equal(output[0].realObservationDays,6);
});
test("tracked-only published anomalies remain eligible, but a proxy is not represented as a direct quote",async()=>{
  const a={...card(0),estimatedPrice:50,trendPrice:10,avg30:2,usesExternalReference:false};
  const b={...card(1),edition:"Foreign White Bordered",trendPrice:10,avg30:2,usesExternalReference:true};
  const p=page([], [row(a,5,{observedMinPrice:10}),row(b,5,{observedMinPrice:10})],{trackedCards:[a,b],watchlist:[a,b]});
  await p.run("loadPortfolio()");await p.run("loadData()");p.run("loadRandomCards()");
  const output=JSON.parse(p.run("JSON.stringify(randomCards)"));
  assert.equal(output[0].nomCarte,a.nomCarte);
  assert.equal(output[0].marketAnomaly,true);
  assert.equal(output[0].ownedUnitPrice,undefined);
  assert.equal(output[1].marketAnomaly,false);
});
