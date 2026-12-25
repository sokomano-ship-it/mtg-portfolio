"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),vm=require("node:vm");
const M=require("../../frontend/relative-valuation-model");
const frontend=path.resolve(__dirname,"../../frontend");
const date=M.parisToday();
function setup(authError=false,multi=false,special=false,variants=false,evolution=false,nmDiscovery=false){
  const html=fs.readFileSync(path.join(frontend,"relative-valuation.html"),"utf8");
  const script=fs.readFileSync(path.join(frontend,"relative-valuation.js"),"utf8");
  class El {
    constructor(tag){this.tagName=tag;this.children=[];this.textContent="";this.value="";this.checked=false;this.disabled=false;this.hidden=false;this.dataset={};this.attrs={};this.events={};this.className="";this.classList={toggle(){}};}
    append(...nodes){this.children.push(...nodes);}
    replaceChildren(...nodes){this.children=[...nodes];}
    addEventListener(name,cb){this.events[name]=cb;}
    setAttribute(k,v){this.attrs[k]=v;}
    querySelectorAll(selector){return this.children.flatMap(c=>[...(selector===".rv-point"&&String(c.attrs.class||"").includes("rv-point")?[c]:[]),...c.querySelectorAll(selector)]);}
    scrollIntoView(){}
    all(tag){return this.children.flatMap(c=>[...(c.tagName===tag?[c]:[]),...c.all(tag)]);}
  }
  const nodes=new Map([...html.matchAll(/id="(rv-[^"]+)"/g)].map(m=>[m[1],new El("element")]));
  const element=id=>{assert.ok(nodes.has(id),"Missing element "+id);return nodes.get(id);};
  const f=id=>element("rv-"+id);
  Object.assign(f("mode"),{value:"NMEstimated"});f("language").value="auto";f("timing").value="current";f("age").value="365";f("min").value="5";f("max").value="500";f("log").checked=true;f("comparison").value="adjusted";f("filter-edition").value="*";f("weak").checked=true;f("italian").checked=true;f("print-grade").value="NM";f("discovery-mode").value="above";
  const examples=Array.from({length:21},(_,i)=>["Sample "+i,20+i*5,12000/(20+i*5)]).concat([["Under",55,65],["Over",80,450],["Zero",0,180]]);
  if(multi){
    for(let i=0;i<15;i++)examples.push(["Visions "+i,30+i*5,4000/(30+i*5)]);
    examples.push(["Chronicles 1",40,70],["Chronicles 2",90,18],["Chronicles 3",80,50]);
  }
  if(special)examples.push(["Volcanic Island",30,1854.61],["FBB other",90,55],["Cheap card",150,3]);
  const languageOf=n=>n==="Volcanic Island"?"French":n==="FBB other"?"Italian":"English";
  const editionOf=n=>n==="Volcanic Island"||n==="FBB other"?"Foreign Black Bordered":n.startsWith("Visions")?"Visions":n.startsWith("Chronicles")?"Chronicles":"Legends";
  const stocks=examples.map(([nomCarte,availableCount])=>({nomCarte,edition:editionOf(nomCarte),langue:languageOf(nomCarte),availableCount,observationDate:date}));
  const watchlistCards=examples.map(([nomCarte,s,price],i)=>({nomCarte,edition:editionOf(nomCarte),langue:languageOf(nomCarte),id:i+1,cardmarketId:i+1,trendPrice:price,marketReferenceType:"same_printing_market",referenceName:nomCarte,referenceEdition:editionOf(nomCarte),estimatedByCondition:{NM:price,EX:price*.8},observationDaysCount:1,owned:i%2===0}));
  const observations=examples.map(([nomCarte,s,observedMinPrice])=>({nomCarte,edition:editionOf(nomCarte),langue:languageOf(nomCarte),condition:"NM",observationDate:date,observedMinPrice}));
  if(nmDiscovery)observations.push({nomCarte:"Observed NM",edition:"Legends",langue:"English",condition:"NM",source:"Cardmarket",observedMinPrice:9,observationDate:date});
  if(special)watchlistCards.push({nomCarte:"Missing stock",edition:"Foreign Black Bordered",langue:"French",id:998,owned:true,estimatedByCondition:{NM:120}});
  if(variants){
    for(const [id,vers] of [[801,1],[803,3]])watchlistCards.push({nomCarte:"Mishra's Factory (V."+vers+")",edition:"Antiquities",langue:"English",id,owned:false,scryfallId:"80a",estimatedByCondition:{NM:50}});
  }
  const oldDate=new Date(Date.parse(date)-180*864e5).toISOString().slice(0,10);
  if(evolution)stocks.push({...stocks[0],observationDate:oldDate,availableCount:40});
  const requests=[];
  const ctx=vm.createContext({window:{RelativeValuation:M},document:{getElementById:element,createElement:tag=>new El(tag),createElementNS:(ns,tag)=>new El(tag)},
    location:{href:"https://sokomano-ship-it.github.io/mtg-portfolio2/relative-valuation.html"},
    localStorage:{getItem:()=>null},URL,console,
    fetch:async(url,opts)=>{
      requests.push([String(url),opts]);assert.equal(opts.method,"GET");assert.equal(opts.redirect,"error");
      let data;
      if(String(url).endsWith("watchlist.json"))data={generatedAt:date,watchlistCards};
      else if(String(url).endsWith("edition-checklist.json"))data={generatedAt:date,editions:[{name:"Legends",cards:[{key:"Legends|untracked",name:"New card",collectorNumber:"1",scryfallId:"new",indicativePriceEur:6}]},{name:"Revised",cards:[{key:"Revised|under",name:"Under",collectorNumber:"1",scryfallId:"under",indicativePriceEur:8}]},...(variants?[{name:"Antiquities",cards:["80a","80b","80c","80d"].map((n,i)=>({name:"Mishra's Factory",collectorNumber:n,scryfallId:n,key:"Antiquities|"+n,indicativePriceEur:100+i*10}))}]:[])]};
      else if(String(url).endsWith("relative-variant-map.json"))data=variants?{versionMatches:{"Antiquities|Mishra's Factory|V.1":"80c","Antiquities|Mishra's Factory|V.2":"80a","Antiquities|Mishra's Factory|V.3":"80b","Antiquities|Mishra's Factory|V.4":"80d"}}:{versionMatches:{}};
      else if(String(url).endsWith("relative-discovery.json")){
        if(!nmDiscovery)return {ok:false,status:404};
        data={generatedAt:date,rows:[["Observed NM",3],["Near threshold",4.2]].map(([nomCarte,price],i)=>({nomCarte,edition:"Legends",language:"English",key:"test"+i,collectorNumber:String(i+1),price,priceType:"indicative",priceSource:"Cardmarket Trend",priceDate:date}))};
      }
      else if(String(url).endsWith("estimated-price-history.json"))data=watchlistCards.map(c=>({cardId:c.id,date,estimatedByCondition:c.estimatedByCondition})).concat(evolution?[{cardId:1,date:oldDate,estimatedByCondition:{NM:300,EX:240}}]:[]);
      else if(String(url).endsWith("price-history-snapshots.json"))data=evolution?[{...watchlistCards[0],date:oldDate,trendPrice:200},{...watchlistCards[0],date,trendPrice:500}]:[];
      else if(String(url).endsWith("tracked-price-history.json"))data=[];
      else if(authError)return {ok:false,status:401};
      else if(String(url).includes("stock=1"))data={ok:true,stocks};
      else data={ok:true,observations,trackedCards:watchlistCards.filter(c=>!c.owned)};
      return {ok:true,status:200,json:async()=>data};
    }});
  vm.runInContext(script,ctx);
  f("password").value="test";
  return {f,requests,load:()=>f("connect").events.submit({preventDefault(){}})};
}
test("page loads only GET, renders actual computed points, filters, rank and card link",async()=>{
  const p=setup();await p.load();const f=p.f;
  assert.equal(p.requests.length,6);
  assert.equal(p.requests.filter(([u])=>u.includes("stock=1")).length,1);
  assert.equal(p.requests.find(([u])=>u.endsWith("watchlist.json"))[1].headers,undefined);
  assert.equal(f("edition").value,JSON.stringify(["global","adjusted","current"]));
  assert.equal(f("under").textContent,"1");assert.equal(f("over").textContent,"1");
  const circles=f("chart").all("circle");assert.equal(circles.length,23);
  assert.ok(f("chart").all("path").length>4);
  circles.find(c=>c.attrs["aria-label"].startsWith("Under,")).events.click();
  assert.equal(f("detail").hidden,false);
  assert.match(f("under-list").all("strong")[0].textContent,/^×/);
  assert.match(f("over-list").all("strong")[0].textContent,/^×/);
  assert.ok(f("detail").all("p").some(el=>el.textContent.includes("rapport prix/référence : ×")));

  assert.match(f("detail").all("a")[0].href,/rvCard=Under/);
  f("mode").value="NMObserved";await f("mode").events.change();assert.equal(f("language").disabled,false);
  assert.equal(f("chart").all("circle").length,23);
  f("language").value="French";await f("language").events.change();assert.equal(f("total").textContent,"0");
  f("mode").value="trend";await f("mode").events.change();f("comparison").value="intra";await f("comparison").events.change();f("edition").value="*";f("edition").events.change();
  assert.equal(f("chart").all("circle").length,0);assert.equal(f("under-list").all("button").length,1);
  assert.equal(p.requests.length,6);
  f("owned").checked=true;f("owned").events.change();assert.ok(Number(f("total").textContent)<23);
});
test("401 fails clearly and does not display fake or stale data",async()=>{
  const p=setup(true);await p.load();assert.match(p.f("status").textContent,/401/);assert.equal(p.f("chart").all("circle").length,0);
});
test("navigation additions and Vercel rewrites present for all module assets",()=>{
  for(const file of ["index.html","admin.html","edition-checklist.html","market-observations.html"])assert.match(fs.readFileSync(path.join(frontend,file),"utf8"),/relative-valuation\.html/);
  const config=JSON.parse(fs.readFileSync(path.resolve(frontend,"../vercel.json"),"utf8"));
  for(const asset of ["relative-valuation.html","relative-valuation.css","relative-valuation-model.js","relative-valuation.js"]){
    assert.ok(config.rewrites.some(r=>r.source==="/"+asset&&r.destination==="/frontend/"+asset));
    assert.ok(fs.existsSync(path.join(frontend,asset)));
  }
});

test("historical only loads on request, NM/EX snapshots remain separate and no POST",async()=>{
  const p=setup();await p.load();const f=p.f;
  assert.equal(p.requests.length,6);
  f("timing").value="atStock";await f("timing").events.change();
  assert.equal(p.requests.length,8);
  assert.match(f("history-status").textContent,/Historique chargé/);
  assert.equal(f("edition").value,JSON.stringify(["global","adjusted",date.substring(0,4)+" S"+(Number(date.substring(5,7))<=6?1:2)]));
  assert.equal(f("under").textContent,"1");
  f("mode").value="EXEstimated";await f("mode").events.change();
  assert.equal(p.requests.length,8);
  assert.ok(f("chart").all("circle").length>0);
  f("mode").value="trend";await f("mode").events.change();assert.equal(f("timing").value,"current");assert.equal(f("timing").disabled,true);
});

test("global adjusted view allows filtering a sparse edition without refitting; raw and intra modes retain separate charts",async()=>{
  const p=setup(false,true);await p.load();const f=p.f;
  assert.equal(f("edition").value,JSON.stringify(["global","adjusted","current"]));
  assert.match(f("fit-note").textContent,/3 éditions/);
  const reference=f("fit-note").textContent;
  f("filter-edition").value="chronicles";f("filter-edition").events.change();
  assert.equal(f("total").textContent,"3");
  assert.equal(f("chart").all("circle").length,3);
  assert.equal(f("fit-note").textContent,reference);
  const names=f("chart").all("circle").map(c=>c.attrs["aria-label"]);
  assert.ok(names.every(n=>n.startsWith("Chronicles")));
  f("chart").all("circle")[0].events.click();
  assert.ok(f("detail").all("p").some(p=>p.textContent.includes("facteur combiné")));
  f("comparison").value="raw";await f("comparison").events.change();
  assert.match(f("fit-note").textContent,/non ajusté/);
  assert.equal(f("total").textContent,"3");
  f("comparison").value="intra";await f("comparison").events.change();
  assert.equal(f("filter-edition").disabled,true);
  f("edition").value=JSON.stringify(["chronicles","english","current"]);f("edition").events.change();
  assert.match(f("fit-note").textContent,/Au moins 10/);
  assert.equal(p.requests.length,6);
});

test("new discovery and printing comparator keep catalogue prices separate from estimates and prefill links only",async()=>{
  const p=setup();await p.load();const f=p.f;
  assert.match(f("discovery-note").textContent,/2 au seuil/);
  assert.match(f("discovery-note").textContent,/pas de franchissement inventé/);
  assert.ok(f("discovery-table").all("a").every(a=>a.href.includes("admin.html")));
  const link=f("discovery-table").all("a").find(a=>a.href.includes("rvTrackName=New+card"));
  assert.ok(link);
  f("print-name").value="Under";f("print-form").events.submit({preventDefault(){}});
  assert.match(f("print-note").textContent,/2 impression/);
  assert.match(f("print-note").textContent,/Aucun écart entre éditions/);
  assert.ok(f("print-table").all("small").some(el=>el.textContent.includes("NM estimé")));
  assert.ok(f("print-table").all("small").some(el=>el.textContent.includes("sans grade")));
  f("print-grade").value="EX";f("print-grade").events.change();
  assert.ok(f("print-table").all("small").some(el=>el.textContent.includes("EX estimé")));
  f("discovery-mode").value="crossed";f("discovery-mode").events.change();
  assert.match(f("discovery-table").all("td")[0].textContent,/Aucune carte/);
  assert.equal(p.requests.length,6);
});

test("chart comes before lists, is enlarged and does not impose default price bounds",()=>{
  const html=fs.readFileSync(path.join(frontend,"relative-valuation.html"),"utf8");
  const css=fs.readFileSync(path.join(frontend,"relative-valuation.css"),"utf8");
  assert.ok(html.indexOf('id="rv-chart"')<html.indexOf('id="rv-print-form"'));
  assert.ok(html.indexOf('id="rv-chart"')<html.indexOf('id="rv-discovery-table"'));
  assert.match(html,/<option value="intraEdition">/);
  assert.doesNotMatch(html.match(/<input id="rv-max"[^>]+>/)[0],/value=/);
  assert.doesNotMatch(html.match(/<input id="rv-min"[^>]+>/)[0],/value=/);
  assert.match(css,/\.rv-chart svg\{[^}]*max-height:none/);
});
test("Volcanic Island FBB priced above 500 is displayed without cap; search explains exclusion and reveals it",async()=>{
  const p=setup(false,false,true),f=p.f;f("min").value="";f("max").value="";
  await p.load();
  const svg=f("chart").all("svg")[0];
  assert.match(svg.attrs.viewBox,/0 0 1440 700/);
  assert.ok(f("chart").all("circle").some(c=>c.attrs["aria-label"].startsWith("Volcanic Island,")));
  assert.ok(f("chart").all("circle").some(c=>c.attrs["aria-label"].startsWith("Cheap card,")));
  f("max").value="500";f("max").events.change();
  assert.ok(!f("chart").all("circle").some(c=>c.attrs["aria-label"].startsWith("Volcanic Island,")));
  f("chart-search").value="Volcanic Island";f("chart-search").events.input();
  assert.ok(f("chart-matches").all("span").some(el=>el.textContent.includes("hors limites de prix")));
  f("chart-matches").all("button")[0].events.click();
  assert.equal(f("max").value,"");
  const dot=f("chart").all("circle").find(c=>c.attrs["aria-label"].startsWith("Volcanic Island,"));
  assert.ok(dot.attrs.class.includes("rv-point-match"));
  f("chart-search").value="Missing stock";f("chart-search").events.input();
  assert.ok(f("chart-matches").all("span").some(el=>el.textContent.includes("Aucun relevé de stock")));
  f("comparison").value="intraEdition";await f("comparison").events.change();
  f("edition").value=JSON.stringify(["edition","foreign black bordered","current"]);f("edition").events.change();
  assert.equal(f("total").textContent,"2");
  assert.equal(f("chart").all("circle").length,2);
  assert.ok(f("filter-edition").disabled);
  assert.match(f("peer-note").textContent,/langues regroupées/);
  assert.equal(p.requests.length,6);
});

test("verified V.x variant is shown in discovery and Administration link, already followed variants are omitted",async()=>{
  const p=setup(false,false,false,true);await p.load();const f=p.f;
  f("discovery-search").value="Mishra's Factory";f("discovery-search").events.input();
  const rows=f("discovery-table").all("tr");
  assert.equal(rows.length,2);
  const names=rows.map(r=>r.all("td")[0].textContent);
  assert.deepEqual(names,["Mishra's Factory (V.4)","Mishra's Factory (V.2)"]);
  const links=rows.map(r=>new URL(r.all("a")[0].href).searchParams.get("rvTrackName"));
  assert.deepEqual(links,names);
  f("discovery-search").value="Mishra's Factory (V.4)";f("discovery-search").events.input();
  assert.equal(f("discovery-table").all("tr").length,1);
  assert.equal(f("discovery-table").all("td")[0].textContent,"Mishra's Factory (V.4)");
  f("print-name").value="Mishra's Factory";f("print-form").events.submit({preventDefault(){}});
  assert.match(f("print-note").textContent,/4 impression/);
  for(const v of [1,2,3,4])assert.ok(f("print-table").all("small").some(el=>el.textContent.includes("Mishra's Factory (V."+v+")")));
  assert.equal(p.requests.length,6);
});

test("V7 evolution lazily loads the archive, shows actual prices and two stocks and reuses history",async()=>{
  const p=setup(false,false,false,false,true);await p.load();const f=p.f;
  assert.equal(p.requests.length,6);
  f("evo-search").value="Sample 0";f("evo-search").events.input();
  assert.equal(f("evo-print").value,M.stockKey({nomCarte:"Sample 0",edition:"Legends"}));
  f("evo-mode").value="NMEstimated";f("evo-gap").value="30";
  await f("evo-form").events.submit({preventDefault(){}});
  assert.equal(p.requests.length,8);assert.equal(f("evo-result").hidden,false);
  assert.match(f("evo-status").textContent,/lecture seule/);
  assert.match(f("evo-note").textContent,/2 dates de prix exploitables · 2 dates de stock/);
  assert.equal(f("evo-chart").all("circle").length,4);
  assert.match(f("evo-summary").all("small").map(n=>n.textContent).join(" "),/Prix ↑ · stock ↓/);
  assert.equal(f("evo-table").all("tr").length,2);
  assert.equal(f("evo-overview-table").all("button").length,1);
  f("evo-mode").value="EXEstimated";f("evo-mode").events.change();
  await f("evo-form").events.submit({preventDefault(){}});
  assert.equal(p.requests.length,8);assert.match(f("evo-note").textContent,/EX estimé/);
  f("evo-mode").value="trend";f("evo-mode").events.change();await f("evo-form").events.submit({preventDefault(){}});
  assert.equal(p.requests.length,9);assert.match(f("evo-note").textContent,/produit Cardmarket 1/);
  assert.equal(f("evo-chart").all("circle").length,4);
  assert.ok(p.requests.every(([u,o])=>o.method==="GET"&&(!u.startsWith("data/")||o.headers===undefined)));
});
test("V7 relative terminology is descriptive without buy/sell signals",()=>{
  const html=fs.readFileSync(path.join(frontend,"relative-valuation.html"),"utf8");
  assert.match(html,/Prix faibles relativement au stock/);assert.match(html,/Prix élevés relativement au stock/);
  assert.match(html,/Référence descriptive, pas un juste prix/);assert.doesNotMatch(html,/Sous-cotations potentielles|Surcotations potentielles/);
  assert.ok(html.indexOf('id="rv-chart"')<html.indexOf('id="rv-evolution"'));assert.ok(html.indexOf('id="rv-evolution"')<html.indexOf('id="rv-under-list"'));
});

test("stock-only movement overview uses the already loaded actual counts without historical price requests",async()=>{
  const p=setup(false,false,false,false,true);await p.load();const f=p.f;
  assert.equal(p.requests.length,6);
  assert.match(f("stock-movement-note").textContent,/1 impressions avec au moins deux dates · 0 paires valides/);
  f("stock-movement-window").value="all";f("stock-movement-window").events.change();
  assert.match(f("stock-movement-note").textContent,/1 paires valides/);
  assert.match(f("stock-movement-note").textContent,/1 baisses · 0 hausses/);
  assert.equal(f("stock-movement-table").all("tr").length,1);
  assert.equal(p.requests.length,6);
});

test("discovery exposes real NM evidence separately from raw Trend and near-threshold fallback",async()=>{
  const p=setup(false,false,false,false,false,true);await p.load();const f=p.f;
  assert.match(f("discovery-note").textContent,/1 candidates NM\/EX à vérifier · 1 autres Trends/);
  const row=f("discovery-table").all("tr").find(r=>r.all("td")[0].textContent==="Observed NM");
  assert.ok(row);
  assert.match(row.all("td")[1].textContent,/3/);
  assert.match(row.all("small").map(n=>n.textContent).join(" "),/NM observé : 9/);
  assert.match(row.all("td")[3].textContent,/NM relevé/);
  f("discovery-mode").value="near";f("discovery-mode").events.change();
  assert.equal(f("discovery-table").all("td")[0].textContent,"Near threshold");
  assert.match(f("discovery-table").all("td")[3].textContent,/NM non mesuré/);
  f("discovery-mode").value="crossed";f("discovery-mode").events.change();
  assert.match(f("discovery-table").all("td")[0].textContent,/Aucune carte/);
  assert.equal(p.requests.length,6);
});
