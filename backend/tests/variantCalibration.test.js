"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),fs=require("fs"),path=require("path"),vm=require("vm"),{createRequire}=require("module");
const C=require("../pricingEngine/variantCalibration");
const {inspectVariant}=require("../pricingEngine/variantIdentity");
const GUIDE="https://downloads.s3.cardmarket.com/productCatalog/priceGuide/price_guide_1.json#idProduct=";
const day="2026-12-16",before="2026-09-10",after="2026-12-17";
const wolf={nomCarte:"Wyluli Wolf (V.2)",edition:"Arabian Nights",langue:"English",etat:"EX",version:"V.2",cardmarketId:6819};
const v1={...wolf,nomCarte:"Wyluli Wolf (V.1)",version:"V.1",cardmarketId:6820};
const current=(c=wolf,p=21.76,date=day)=>({...c,trendPrice:p,marketPriceDate:date,priceSourceUrl:GUIDE+c.cardmarketId});
const quote=(c=wolf,p=21.76,date=day)=>C.verifiedCurrentQuote(current(c,p,date));
const snap=(c=wolf,p=21.76,date=day)=>({...c,trendPrice:p,date});
const obs=(c,condition,observedMinPrice,date=before)=>({nomCarte:c.nomCarte,edition:c.edition,langue:c.langue,condition,observedMinPrice,observationDate:date});
const average=rows=>rows.length?rows.reduce((n,r)=>n+r.value,0)/rows.length:null;
const own=[obs(wolf,"NM",30.46),obs(wolf,"EX",21.26),obs(wolf,"GD",10.57),obs(wolf,"LP",7.24),obs(wolf,"PL",6.8),obs(wolf,"PO",6.08)];
function train(card=wolf,rows=own,series=[],q=quote(card),today=day){
  return C.trainVariantCalibration(card,{observations:rows,series,currentQuote:q,weightedAverage:average,today});
}
function ratio(model,c){return model.byCondition[c].ratioToMarketAnchor;}
function loadMock(file,mocks){
  const absolute=path.resolve(__dirname,"..","pricingEngine",file);
  const native=createRequire(absolute),module={exports:{}};
  const source=fs.readFileSync(absolute,"utf8");
  vm.runInThisContext("(function(require,module,exports,__dirname,__filename){"+source+"\n})",{filename:absolute})(name=>Object.hasOwn(mocks,name)?mocks[name]:native(name),module,module.exports,path.dirname(absolute),absolute);
  return module.exports;
}
test("wrong V.1 price cannot train V.2; verified snapshots and tagged records are exact",()=>{
  const rows=[snap(v1,8,before),snap({...wolf,cardmarketId:6820},8,before),snap(wolf,22,"2026-12-14"),snap({...wolf,version:"V.1"},9,before),snap({...wolf,langue:"French"},15,before)];
  const index=C.buildVariantAnchors({snapshots:rows,directQuotes:[{...wolf,sourceUrl:GUIDE+6820,date:before,trendPrice:9},{...wolf,sourceUrl:GUIDE+6819,date:"2026-12-14",trendPrice:21}],today:day});
  const points=index.get(C.key(wolf));assert.deepEqual(points.map(p=>[p.date,p.anchor]),[["2026-12-14",21]]);
  assert.equal(index.get(C.key(v1))[0].anchor,8);
  assert.equal(index.get(C.key({...wolf,langue:"French"}))[0].anchor,15);
});
test("Wyluli Wolf calibration avoids the old 3.4062 and follows new raw trend without rebasing",()=>{
  const initial=train();
  assert.equal(initial.variantCalibration.mode,"bootstrap");
  assert.equal(initial.byCondition.NM.historicalRatioCount,0);
  assert.equal(initial.byCondition.NM.ratioSource,"verified_variant_bootstrap");
  assert.equal(ratio(initial,"NM"),1.3998);
  const next=train(wolf,own,[quote()],quote(wolf,30,after),after);
  assert.equal(next.variantCalibration.bootstrap.date,day);
  assert.equal(next.variantCalibration.bootstrap.anchor,21.76);
  assert.equal(ratio(next,"NM"),ratio(initial,"NM"));
  assert.equal(next.marketAnchorPrice,30);
});
test("real matching dates use true historical ratios, not a quoted price after a manual observation",()=>{
  const previous="2026-09-08",future="2026-09-12";
  const m=train(wolf,own,[quote(wolf,20,previous),quote(wolf,50,future)],quote());
  assert.equal(ratio(m,"NM"),1.523);
  assert.equal(m.byCondition.NM.historicalRatioCount,1);
  assert.equal(m.variantCalibration.mode,"historical");
  const noPast=train(wolf,own,[quote(wolf,22,future)],quote());
  assert.equal(noPast.byCondition.NM.historicalRatioCount,0);
  assert.equal(noPast.variantCalibration.mode,"bootstrap");
});
test("source attribution is based on per-price ID, not on current metadata or another edition",()=>{
  assert.equal(C.verifiedCurrentQuote({...current(),priceSourceUrl:GUIDE+6820}),null);
  assert.equal(C.verifiedCurrentQuote({...current(),priceSourceUrl:undefined}),null);
  assert.equal(C.verifiedCurrentQuote({...current(),cardmarketId:6820}),null);
  assert.equal(C.verifiedCurrentQuote({...wolf,trendPrice:22,priceUpdatedAt:day},{tracked:true}),null);
  assert.equal(C.verifiedCurrentQuote({...wolf,trendPrice:22,priceUpdatedAt:day,verifiedPriceProductId:6819},{tracked:true}).anchor,22);
  assert.equal(C.verifiedCurrentQuote({...wolf,trendPrice:22,priceUpdatedAt:day,verifiedPriceProductId:6820},{tracked:true}),null);
  const m=train(wolf,own,[],null);assert.equal(m.modelType,"manual_only");assert.equal(m.variantCalibration.mode,"observation_only");assert.equal(m.byCondition.EX.observedPrice,21.26);assert.equal(m.marketAnchorPrice,null);
});
test("Giant Tortoise V.2 extreme 0.02 and same-product price 10000 both pass; no anomaly protection",()=>{
  const card={nomCarte:"Giant Tortoise (V.2)",edition:"Arabian Nights",langue:"English",cardmarketId:6799};
  const points=C.buildVariantAnchors({snapshots:[snap(card,.02,before),snap(card,10000,day)],today:day}).get(C.key(card));
  assert.deepEqual(points.map(p=>p.anchor),[.02,10000]);
  assert.equal(train(card,[obs(card,"NM",20)],points,quote(card,.02)).byCondition.NM.ratioToMarketAnchor,1000);
});
test("exact version field works without suffix, conflicting name/version cannot relabel a quote",()=>{
  assert.equal(C.key({...wolf,nomCarte:"Wyluli Wolf",version:"V.2"}),C.key(wolf));
  assert.equal(C.key({...wolf,version:"V.1"}),null);
  assert.equal(C.verifiedSnapshotQuote({...snap(wolf),version:"V.1"}),null);
  assert.notEqual(C.key(wolf),C.key(v1));
  assert.equal(train(wolf,[obs(v1,"NM",99),obs({...wolf,langue:"Italian"},"NM",999)],[],quote()).byCondition.NM,undefined);
});
test("unverified Stone-Throwing Devils never uses wrong Trend; FWB FBB Italy ordinary remain untouched",()=>{
  const stone={...wolf,nomCarte:"Stone-Throwing Devils (V.2)",cardmarketId:6794,version:"V.2"};
  assert.equal(train(stone,[obs(stone,"EX",79)],[],null).modelType,"manual_only");
  for(const edition of ["Foreign White Bordered","Foreign Black Bordered","Legends Italian","The Dark Italian","Rinascimento"]){
    const c={...wolf,edition};
    assert.equal(train(c,own,[],null),null);
  }
  assert.equal(train({...wolf,nomCarte:"Meekstone",version:null,edition:"Unlimited"},own,[],null),null);
});
test("real grade estimator uses calibrated variant model, including apostrophes, and retains daily trend sensitivity",()=>{
  // Five observations per grade, using the existing archived weighted
  // grade levels as a controlled fixture (not the live Turso observations).
  const dates=["2026-07-01","2026-08-01","2026-09-01","2026-10-01","2026-11-01"];
  const rows=own.flatMap(o=>dates.map(date=>({...o,observationDate:date,date})));
  const old={modelType:"standard_market_anchor",byCondition:{NM:{ratioToMarketAnchor:3.4062},EX:{ratioToMarketAnchor:2.408}}};
  const model=train(wolf,rows);
  const mishra={nomCarte:"Mishra's Factory (V.4)",edition:"Antiquities",langue:"English",etat:"EX",version:"V.4",cardmarketId:6940};
  assert.equal(inspectVariant(mishra).entry.cardmarketId,6940);
  const mRows=[obs(mishra,"NM",648.63),obs(mishra,"EX",545.98)];
  const mModel=train(mishra,mRows,[],quote(mishra,460));
  function estimator(models,observations){
    return loadMock("gradeEstimator.js",{fs:{existsSync:()=>true,readFileSync:p=>JSON.stringify(p.endsWith("pricingModels.json")?models:observations)}}).estimateCardByGrade;
  }
  const oldEstimate=estimator({[C.key(wolf)]:old},rows)(wolf,{anchorPrice:21.76});
  const estimate=estimator({[C.key(wolf)]:model,[C.key(mishra)]:mModel},[...rows,...mRows]);
  const corrected=estimate(wolf,{anchorPrice:21.76}),later=estimate(wolf,{anchorPrice:30});
  assert.equal(oldEstimate.estimatedByCondition.NM,60.04);
  assert.ok(corrected.estimatedByCondition.EX<30&&corrected.estimatedByCondition.EX>17);
  assert.ok(later.estimatedByCondition.EX>corrected.estimatedByCondition.EX);
  assert.ok(estimate(mishra,{anchorPrice:460}).nmLevelRatio>1);
  console.log("Wyluli Wolf controlled fixture: old NM/EX",oldEstimate.estimatedByCondition.NM,oldEstimate.estimatedByCondition.EX,"new",corrected.estimatedByCondition.NM,corrected.estimatedByCondition.EX);
});
test("daily trainer actually uses the exact variant index, skips poisoned previous ratios and leaves ordinary model path unchanged",async()=>{
  const a={...current(),id:1};
  const ordinary={nomCarte:"Meekstone",edition:"Unlimited",langue:"English",etat:"NM",trendPrice:10,id:2};
  const special={nomCarte:"Serendib Efreet",edition:"Foreign White Bordered",langue:"French",etat:"EX",trendPrice:25,id:3};
  const rows=[...own,obs(ordinary,"NM",15),obs(special,"EX",80)];
  const snapshots=[snap({...wolf,cardmarketId:6820},8,before)];
  const previous={[C.key(wolf)]:{byCondition:{NM:{ratioToMarketAnchor:3.4062}}}};
  const data={"trackedMarketCards.json":[],"price-history-snapshots.json":snapshots,"marketObservations.json":rows,"referenceCatalog.json":[],"pricingModels.json":previous};
  let saved;const db={all(sql,params,cb){let answer=[];if(sql.includes("FROM cards c"))answer=[a,ordinary,special];else if(sql.includes("FROM card_price_history"))answer=[{...wolf,date:before,trendPrice:8},{...ordinary,date:before,trendPrice:10},{...special,date:before,trendPrice:25}];else if(sql.includes("FROM cardmarket_prices cp"))answer=[{...a,date:day,sourceUrl:a.priceSourceUrl}];else throw Error(sql);cb(null,answer);},close(){}};
  const trainer=loadMock("modelTrainer.js",{"../database":db,"../turso":{execute:async()=>({rows:[{...wolf,date:before,trendPrice:8}]})},"./italianPricingState":{readItalianState:()=>({}),writeItalianState:()=>{}},
    fs:{existsSync:f=>Object.hasOwn(data,path.basename(f)),readFileSync:f=>JSON.stringify(data[path.basename(f)]),writeFileSync:(f,contents)=>{saved=JSON.parse(contents);}}});
  await trainer.main();
  assert.equal(saved[C.key(wolf)].variantCalibration.mode,"bootstrap");
  assert.equal(saved[C.key(wolf)].byCondition.NM.historicalRatioCount,0);
  assert.equal(saved[C.key(ordinary)].byCondition.NM.ratioToMarketAnchor,1.5);
  assert.equal(saved[C.key(special)].byCondition.EX.ratioToMarketAnchor,3.2);
  assert.equal(saved[C.key(special)].variantCalibration,undefined);
  assert.equal(saved[C.key(ordinary)].variantCalibration,undefined);
});
test("drawer shows current Bayesian keys and backwards-compatible legacy weights",()=>{
  const js=fs.readFileSync(path.resolve(__dirname,"../../frontend/script.js"),"utf8");
  const start=js.indexOf("function renderBayesianWeights(weights)"),end=js.indexOf("function renderObservationTable",start);
  const render=vm.runInNewContext(js.slice(start,end)+"\nrenderBayesianWeights");
  const html=render({card:.625,sameEditionValue:.2935,sameLanguageValue:.0769,valuePeer:.0041,global:.0005});
  assert.match(html,/29,4 %/);assert.match(html,/7,7 %/);assert.match(html,/0,4 %/);
  assert.match(render({card:.5,edition:.3,language:.1,global:.1}),/30 %/);
});

test("snapshot writer keeps old archive intact and archives only actually fetched variant product/date",async()=>{
  const today=new Date().toISOString().slice(0,10);
  const old=snap({...wolf,cardmarketId:6820},8,"2026-09-10");
  const tracked={...v1,trendPrice:.02,priceUpdatedAt:today,verifiedPriceProductId:6820};
  const owned=[current(wolf,21.76,today),{...current(v1,10,today),priceSourceUrl:GUIDE+6819},
    {...current(wolf,8,"2026-09-10"),nomCarte:wolf.nomCarte},
    {nomCarte:"Meekstone",edition:"Unlimited",langue:"English",cardmarketId:6000,trendPrice:12}];
  let written=[],persisted=[];
  const script=loadMock("../savePriceHistorySnapshot.js",{
    "./database":{all(q,params,cb){cb(null,owned);},close(){}},
    "./turso":{batch:async(statements)=>persisted.push(...statements.map(x=>JSON.parse(x.args.at(-1))))},
    fs:{existsSync:()=>true,readFileSync:p=>JSON.stringify(p.endsWith("trackedMarketCards.json")?[tracked,{...tracked,nomCarte:wolf.nomCarte,version:"V.2"}]:[old]),mkdirSync(){},writeFileSync:(p,s)=>written=JSON.parse(s)}
  });
  await script.main();
  assert.deepEqual(written[0],old);
  assert.deepEqual(persisted.map(r=>[r.nomCarte,r.cardmarketId,r.trendPrice]),[["Wyluli Wolf (V.2)",6819,21.76],["Meekstone",6000,12],["Wyluli Wolf (V.1)",6820,.02]]);
  assert.ok(persisted.every(r=>r.date===today));
});
