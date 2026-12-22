"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const vm=require("node:vm");
const {stockKey}=require("../marketStockStore");
const {fxMap,fxBefore,marketAt,qualifies,buildUniverse,buildEvents,matchedEvents,signTest,buildCatchupReport,fetchFxHistory,ownEpisodes}=require("../analytics/radarCatchup");
const d=s=>Date.parse(s)/86400000;
const iso=d=>new Date(d*86400000).toISOString().slice(0,10);
const start=d("2026-01-01"),end=start+149;
const mk=(id,signal=false,changes={})=>({
  nomCarte:"Card "+id,edition:"Unlimited",langue:"English",
  mapping:{mtgjsonUuid:"uuid"+id,cardmarketProductId:String(1000+id),tcgplayerProductId:String(2000+id)},
  tcg:Array.from({length:150},(_,i)=>({date:iso(start+i),price:signal?20*(1+.015*i):12})),
  cardmarket:Array.from({length:150},(_,i)=>({date:iso(start+i),price:signal?12*(1+.001*i):12})),
  ...changes
});
const fx={base:"USD",rates:Object.fromEntries(Array.from({length:150},(_,i)=>[iso(start+i),{EUR:.9}]))};
test("dated FX uses past fixing only, refuses missing and stale rates",()=>{
  const map=fxMap({base:"USD",rates:{"2026-01-02":{EUR:.85},"2026-01-05":{EUR:.9}}});
  assert.equal(fxBefore(map,d("2026-01-01")),null);
  assert.equal(fxBefore(map,d("2026-01-04")).rate,.85);
  assert.equal(fxBefore(map,d("2026-01-05")).rate,.9);
  assert.equal(fxBefore(map,d("2026-01-10")),null);
  assert.throws(()=>fxMap({base:"EUR",rates:{}}));
  assert.throws(()=>fxMap({base:"USD",rates:{"2026-01-01":{EUR:null}}}));
  const c={eu:new Map([[start,10],[start+1,999]]),us:new Map([[start,20],[start+1,999]])};
  assert.equal(marketAt(c,start,fxMap(fx)).premium,80);
});
test("missing trends do not become zero and fail the signal",()=>{
  const x={eu:20,premium:59,us30:20,us14:0,eu30:4};
  assert.equal(qualifies(x),true);
  assert.equal(qualifies({...x,us14:null}),false);
  assert.equal(qualifies({...x,eu30:null}),false);
  assert.equal(qualifies({...x,premium:39.99}),false);
  assert.equal(qualifies({...x,eu:4.99}),false);
});
test("language collapsed; conflicting or shared CM and TCG market identity never tested",()=>{
  const a=mk(0,true),fr={...a,langue:"French"};
  assert.equal(buildUniverse({cards:{a,fr}}).exact.length,1);
  const b=mk(1,true,{mapping:{...a.mapping,cardmarketProductId:"98765"}});
  const r=buildUniverse({cards:{a,fr,b}});
  assert.equal(r.exact.length,0);assert.equal(r.unavailable.size,2);
  const c=mk(0,true,{langue:"French",mapping:{...a.mapping,tcgplayerProductId:"999"}});
  assert.equal(buildUniverse({cards:{a,c}}).exact.length,0);
});
test("backtest excludes selected name including witnesses; sign p-value is two-sided",()=>{
  const e={name:"signal",key:"k",date:start,premium:50,ret:15,futureGap:20,
    witnesses:[{name:"target",key:"target",ret:100},{name:"A",key:"a",ret:0},{name:"B",key:"b",ret:2},{name:"C",key:"c",ret:4}]};
  const r=matchedEvents([e,{...e,name:"target"}],"target");
  assert.equal(r.length,1);assert.equal(r[0].control,2);assert.equal(r[0].excess,13);
  assert.equal(matchedEvents([{...e,witnesses:e.witnesses.slice(0,3)}],"target").length,0);
  assert.equal(signTest(Array(10).fill(1)).p,2/2**10);
  assert.equal(signTest([1,-1,0]).p,1);
  assert.equal(signTest([0,0]).p,null);
});
test("report uses only mature historical signals, selects a card without modifying inputs or pricing, exposes sparse stock correctly",()=>{
  const cards={};
  for(let i=0;i<30;i++)cards[i]=mk(i,i<13);
  const h={cardmarketMetric:"TREND",updatedAt:iso(end),cards},member=cards[0],key=stockKey(member);
  const histories=buildUniverse(h).exact,events=buildEvents(histories,fxMap(fx),start,end);
  for(const [horizon,list] of events)for(const e of list){assert.ok(e.date+horizon+2<=end);assert.ok(e.witnesses.length>=3);}
  const stocks=new Map([[key,{count:832,date:iso(end-10),observations:1,previousDate:null,changeCount:null}]]);
  const r=buildCatchupReport(h,fx,{asOf:iso(end),stockSummaries:stocks,printings:[{nomCarte:"Missing",edition:"Unlimited",langue:"English"}]});
  const c=r.cards[key];
  assert.equal(r.printings,30);assert.equal(r.qualified,13);
  assert.equal(c.current.eligible,true);assert.equal(c.stock.count,832);assert.equal(c.stock.observations,1);
  assert.ok(c.current.ownMedian>0);assert.ok(c.current.scenarioPrice>0);
  assert.ok(c.cohorts.global[1].events>0);assert.ok(c.ownEpisodes[1].events>0);
  assert.equal(c.current.raw,undefined);assert.equal(c.current.ownDays,149);
  assert.equal(r.cards[stockKey(cards[29])].cohorts,undefined);
  assert.equal(r.cards[stockKey({nomCarte:"Missing",edition:"Unlimited"})].current,undefined);
  assert.equal(member.tcg.length,150);assert.equal(member.mapping.radarIdentityVersion,undefined);
  assert.throws(()=>buildCatchupReport({...h,cardmarketMetric:"AVG1"},fx,{asOf:iso(end)}));
  assert.throws(()=>buildCatchupReport(h,fx,{asOf:iso(end+6)}));
});
test("fetch dated FX range, errors do not fake a result",async()=>{
  let url;
  await fetchFxHistory(iso(end),async(u,opts)=>{url=u;assert.ok(opts.signal);return {ok:true,json:async()=>fx};});
  assert.match(url,/\.\.2026-05-30\?base=USD&symbols=EUR$/);
  await assert.rejects(fetchFxHistory(iso(end),async()=>({ok:false,status:503})));
});
test("frontend lazily opens a specific printing, identifies insufficiency and no stock interpolation",async()=>{
  class Elem{
    constructor(tag){this.tag=tag;this.children=[];this._text="";this.listeners={};this.value="";this.open=false;this.dataset={};}
    set textContent(value){this._text=String(value);this.children=[];}
    get textContent(){return this._text+this.children.map(c=>c.textContent).join(" ");}
    append(...items){this.children.push(...items);}
    replaceChildren(...items){this.children=items;this._text="";}
    get firstChild(){return this.children[0];}
    addEventListener(name,fn){this.listeners[name]=fn;}
    scrollIntoView(){}
  }
  const ids=new Map(),get=id=>{if(!ids.has(id))ids.set(id,new Elem("div"));return ids.get(id);};
  const key=stockKey({nomCarte:"Treachery",edition:"Urza's Destiny"});
  const sample=h=>({horizon:h,events:6,names:6,anchors:3,signalMedian:-1,controlMedian:0,medianExcess:-1,insufficient:true,clusterInterval:null,pairedSigns:{p:null},closureN:6,positiveClosureCount:2,gain10Pct:20,controlGain10Pct:20});
  const report={version:1,asOf:"2026-12-22",start:"2026-06-01",end:"2026-12-22",printings:2419,qualified:16,stockStatus:"available",cards:{[key]:{
    name:"Treachery",edition:"Urza's Destiny",reading:"insufficient",stock:{date:"2026-12-11",count:832,observations:1,changeCount:null},
    current:{eu:31.49,us:50.1,usd:53.64,euDate:"2026-12-22",usDate:"2026-12-21",fxDate:"2026-12-21",usdEur:.93397,premium:59.1,
      ownDays:206,ownMedian:33,ownPercentile:94.7,scenarioPrice:37.66,scenarioPct:19.6,eligible:true,conditions:[["test",true]],us30:20.9,us14:3.2,eu30:3.1},
    cohorts:{close:[14,30,60].map(sample),global:[14,30,60].map(sample)},ownEpisodes:[{horizon:14,events:1,median:-3.4,last:{date:"2026-12-05",returnPct:-3.4}}]
  }}};
  let requests=0;
  const code=fs.readFileSync(path.join(__dirname,"../../frontend/radar-catchup.js"),"utf8");
  vm.runInNewContext(code,{document:{getElementById:get,createElement:t=>new Elem(t)},fetch:async()=>{requests++;return {ok:true,json:async()=>report};}});
  assert.equal(requests,0);
  const button={dataset:{catchupName:"Treachery",catchupEdition:"Urza's Destiny"}};
  await get("radar-body").listeners.click({target:{closest:()=>button}});
  assert.equal(requests,1);
  const text=get("radar-catchup-result").textContent;
  assert.match(text,/Treachery/);assert.match(text,/comparables proches insuffisants/);assert.match(text,/832 ex/);assert.match(text,/évolution non mesurable/);assert.match(text,/37,66/);assert.match(text,/2026-12-05/);
  await get("radar-body").listeners.click({target:{closest:()=>button}});
  assert.equal(requests,1);
});
