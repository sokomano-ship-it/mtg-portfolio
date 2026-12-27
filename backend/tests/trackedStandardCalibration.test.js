"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),fs=require("fs"),path=require("path"),vm=require("vm"),{createRequire}=require("module");
const C=require("../pricingEngine/trackedStandardCalibration");
const {assignIdentity}=require("../pricingEngine/trackedPrintingIdentity");
const today=new Date().toISOString().slice(0,10);
const ago=n=>new Date(Date.parse(today)-n*86400000).toISOString().slice(0,10);
const print=(name="Volcanic Island",edition="Unlimited",product=5231,langue="English",set="2ed")=>assignIdentity({nomCarte:name,edition,langue,priceMode:"automatic",id:String(product)},{
  name,set,lang:"en",collectorNumber:"287",cardmarketId:product,scryfallId:"9dc7ab05-a5f5-4a02-87e7-3c47be35b5cb",proof:"exact_discovery_catalog"
});
const quote=(card=print(),price=1438.2,date=today)=>({...card,trendPrice:price,priceUpdatedAt:date,verifiedPriceProductId:card.cardmarketId});
const snap=(card=print(),price=1170,date=ago(40))=>({nomCarte:card.nomCarte,edition:card.edition,langue:card.langue,cardmarketId:card.cardmarketId,verifiedTrackedStandardProductId:card.cardmarketId,date,trendPrice:price});
const obs=(card,condition="NM",observedMinPrice=2150,date=ago(40))=>({nomCarte:card.nomCarte,edition:card.edition,langue:card.langue,condition,observedMinPrice,observationDate:date});
function loadMock(file,mocks){
  const absolute=path.resolve(__dirname,"..","pricingEngine",file);
  const native=createRequire(absolute),module={exports:{}};
  const source=fs.readFileSync(absolute,"utf8");
  vm.runInThisContext("(function(require,module,exports,__dirname,__filename){"+source+"\n})",{filename:absolute})(name=>Object.hasOwn(mocks,name)?mocks[name]:native(name),module,module.exports,path.dirname(absolute),absolute);
  return module.exports;
}
test("exact verified ordinary quote required; no manual, variants, Italian/FWB/FBB, Renaissance or proxy",()=>{
  const q=quote();
  assert.equal(C.verifiedTrackedStandardQuote(q).productId,5231);
  for(const bad of [{verifiedPriceProductId:123},{verifiedPriceProductId:undefined},{exactPrintingIdentity:undefined},
    {nomCarte:"Lightning Bolt"},{edition:"Revised"},{priceMode:"manual"},{pricingModel:"manual_only"},
    {pricingModel:"edition_ratio"},{nomCarte:"Volcanic Island (V.1)",version:"V.1"},
    {priceUpdatedAt:"not-a-date"},{trendPrice:0}]){
    assert.equal(C.verifiedTrackedStandardQuote({...q,...bad}),null);
  }
  for(const edition of ["Foreign White Bordered","Foreign Black Bordered","Legends Italian","The Dark Italian","Renaissance","Rinascimento"]){
    assert.equal(C.verifiedTrackedStandardQuote({...q,edition}),null);
  }
});
test("only exact per-quote product provenance, edition and language make dated anchors",()=>{
  const q=quote(),old=snap(),wrong={...old,cardmarketId:888,verifiedTrackedStandardProductId:888};
  const rows=[old,wrong,{...old,date:ago(2),verifiedTrackedStandardProductId:undefined},
    {...old,date:ago(1),edition:"Revised"},{...old,date:ago(1),langue:"French"},
    {...old,date:ago(3),trendPrice:.02},{...old,date:ago(4),trendPrice:10000},
    {...old,date:ago(5),trendPrice:100},{...old,date:ago(5),trendPrice:101},
    {...old,date:today,trendPrice:1420},{...old,date:ago(-1)}];
  assert.deepEqual(C.buildTrackedStandardAnchors([q],rows,today).get(C.key(q)),[
    {date:ago(40),anchor:1170},{date:ago(4),anchor:10000},{date:ago(3),anchor:.02},{date:today,anchor:1420}]);
  assert.equal(C.previousPublishedQuote(q,quote(q,1400,ago(1)),today).date,ago(1));
  assert.equal(C.previousPublishedQuote(q,quote(q,1400,ago(8)),today),null);
  assert.equal(C.previousPublishedQuote(q,quote(print("Volcanic Island","Unlimited",123),1400,ago(1)),today),null);
  assert.equal(C.buildTrackedStandardAnchors([q,quote(print("Volcanic Island","Unlimited",123))],rows,today).has(C.key(q)),false);
});
test("real trainer calibrates tracked-only standard prices, same-day fresh observations, no stale/future or untagged history",async()=>{
  const card=quote();
  const ordinary={nomCarte:"Meekstone",edition:"Unlimited",langue:"English",id:2,etat:"NM",trendPrice:10};
  const ownedDuplicate=quote(print("Meekstone","Unlimited",4321),10);
  const special={nomCarte:"Serendib Efreet",edition:"Foreign White Bordered",langue:"French",id:3,etat:"EX",trendPrice:25};
  const sibling=quote(print("Volcanic Island","Revised",432, "English","3ed"),400);
  const stale=quote(print("Lightning Bolt","Unlimited",5678),20);
  const fresh=quote(print("Shivan Dragon","Unlimited",5679),75);
  const manual={...quote(print("Pradesh Gypsies","Fourth Edition",234,"English","4ed"),1),priceMode:"manual"};
  const rows=[obs(card),obs(card,"EX",1549.95),obs(card,"NM",2150,today),obs(card,"GD",99999,ago(-2)),
    obs(ordinary,"NM",15),obs(special,"EX",80),obs(sibling,"NM",600,today),obs(stale,"NM",95,ago(20)),obs(fresh,"NM",140,ago(80)),obs(fresh,"NM",100,today),obs(manual,"NM",99,today)];
  const data={"trackedMarketCards.json":[card,ownedDuplicate,sibling,stale,fresh,manual],"price-history-snapshots.json":[snap(card),snap({...stale},1,ago(40)),{...snap(stale,20,ago(20)),verifiedTrackedStandardProductId:undefined}],"marketObservations.json":rows,"referenceCatalog.json":[],"pricingModels.json":{[C.key(stale)]:{byCondition:{NM:{ratioToMarketAnchor:99}}}}};
  let saved;const db={all(sql,params,cb){let answer=[];if(sql.includes("FROM cards c"))answer=[ordinary,special];else if(sql.includes("FROM card_price_history"))answer=[{...ordinary,date:ago(40),trendPrice:10},{...special,date:ago(40),trendPrice:25}];else if(sql.includes("FROM cardmarket_prices cp"))answer=[];else throw Error(sql);cb(null,answer);},close(){}};
  const trainer=loadMock("modelTrainer.js",{"../database":db,"../turso":{execute:async()=>({rows:[{...card,date:ago(40),trendPrice:1},{...stale,date:ago(20),trendPrice:1}]})},"./italianPricingState":{readItalianState:()=>({}),writeItalianState:()=>{}},
    fs:{existsSync:f=>Object.hasOwn(data,path.basename(f)),readFileSync:f=>JSON.stringify(data[path.basename(f)]),writeFileSync:(f,contents)=>{saved=JSON.parse(contents);}}});
  await trainer.main();
  const m=saved[C.key(card)];
  assert.equal(m.modelType,"standard_market_anchor");
  assert.equal(m.trackedStandardCalibration.productId,5231);
  assert.equal(m.byCondition.NM.historicalRatioCount,2);
  assert.equal(m.byCondition.EX.ratioToMarketAnchor,Number((1549.95/1170).toFixed(4)));
  assert.equal(m.byCondition.GD,undefined);
  assert.equal(m.byCondition.NM.ratioToMarketAnchor,Number(((.8*2150/1170+2150/1438.2)/1.8).toFixed(4)));
  assert.equal(saved[C.key(sibling)].byCondition.NM.ratioToMarketAnchor,1.5);
  assert.equal(saved[C.key(stale)],undefined);
  assert.equal(saved[C.key(fresh)].byCondition.NM.historicalRatioCount,1);
  assert.equal(saved[C.key(fresh)].byCondition.NM.ratioToMarketAnchor,1.3333);
  assert.equal(saved[C.key(manual)],undefined);
  assert.equal(saved[C.key(ordinary)].byCondition.NM.ratioToMarketAnchor,1.5);
  assert.equal(saved[C.key(ordinary)].trackedStandardCalibration,undefined);
  assert.equal(saved[C.key(special)].byCondition.EX.ratioToMarketAnchor,3.2);
  // Real Bayesian grade estimator: same raw observations, same current
  // Trend, but now a learned dated NM/Trend rather than today's ratio.
  const estimator=models=>loadMock("gradeEstimator.js",{fs:{existsSync:()=>true,readFileSync:f=>JSON.stringify(f.endsWith("pricingModels.json")?models:rows)}}).estimateCardByGrade;
  const before=estimator({})(card,{anchorPrice:1438.2});
  const after=estimator(saved)(card,{anchorPrice:1438.2});
  assert.ok(after.estimatedByCondition.NM>before.estimatedByCondition.NM);
  assert.ok(estimator(saved)(card,{anchorPrice:1600}).estimatedByCondition.NM>after.estimatedByCondition.NM);
  console.log("Volcanic Island fixture NM before/after:",before.estimatedByCondition.NM,after.estimatedByCondition.NM);
});
test("Bayesian estimator retrieves the new exact trainer key even with apostrophes in name and edition",()=>{
  const card=quote(print("Urza's Armor","Urza's Saga",7654,"English","usg"),10);
  const rows=[obs(card,"NM",20,today)];
  const model={modelType:"standard_market_anchor",byCondition:{NM:{ratioToMarketAnchor:3}},trackedStandardCalibration:{productId:7654}};
  const estimator=models=>loadMock("gradeEstimator.js",{fs:{existsSync:()=>true,readFileSync:f=>JSON.stringify(f.endsWith("pricingModels.json")?models:rows)}}).estimateCardByGrade;
  const before=estimator({})(card,{anchorPrice:10}),after=estimator({[C.key(card)]:model})(card,{anchorPrice:10});
  assert.ok(after.estimatedByCondition.NM>before.estimatedByCondition.NM);
});
test("snapshot writer stores actual dated product evidence, skips wrong ID, never rewrites legacy rows",async()=>{
  const q=quote(),old=quote(q,1400,ago(1)),unverified={...quote(print("Lightning Bolt","Unlimited",5678),20),verifiedPriceProductId:9999};
  const existing={...snap(q,10,ago(40)),verifiedTrackedStandardProductId:undefined};
  const data={"trackedMarketCards.json":[q,unverified],"watchlist.json":{watchlistCards:[old]},"price-history-snapshots.json":[existing]};
  let written,persisted=[];
  const script=loadMock("../savePriceHistorySnapshot.js",{
    "./database":{all(q,params,cb){cb(null,[]);},close(){}},
    "./turso":{batch:async(statements)=>persisted.push(...statements.map(x=>JSON.parse(x.args.at(-1))))},
    fs:{existsSync:f=>Object.hasOwn(data,path.basename(f)),readFileSync:f=>JSON.stringify(data[path.basename(f)]),mkdirSync(){},writeFileSync:(p,s)=>written=JSON.parse(s)}
  });
  await script.main();
  assert.deepEqual(written[0],JSON.parse(JSON.stringify(existing)));
  assert.deepEqual(persisted.map(r=>[r.date,r.cardmarketId,r.verifiedTrackedStandardProductId,r.trendPrice]),[[today,5231,5231,1438.2],[ago(1),5231,5231,1400]]);
});
