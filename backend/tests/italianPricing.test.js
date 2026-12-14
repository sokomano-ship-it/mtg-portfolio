"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const {italianParent,italianReferenceRule,trainItalianModel,estimateItalianCard}=require("../pricingEngine/italianPricing");

const card={nomCarte:"Vaevictis Asmadi",edition:"Legends Italian",langue:"Italian",etat:"EX",trendPrice:31.72,priceEur:31.72,estimatedPrice:9.58};
const en={nomCarte:card.nomCarte,edition:"Legends",langue:"English"};
const obs=(c,condition,observedMinPrice,observationDate="2026-12-01")=>({...c,condition,observedMinPrice,observationDate});
const own=[obs(card,"NM",3.6),obs(card,"EX",3.01)];
const history=[{...en,date:"2026-12-01",anchor:29.4}];
const model=trainItalianModel(card,{observations:own,references:[{...en,trendPrice:31.72}],history,today:"2026-12-12"});

test("Vaevictis: calibrated evolution uses the Italian level, not 31.72 EUR English",()=>{
  const p=estimateItalianCard(card,model);
  assert.equal(p.estimatedPrice,3.25);
  assert.equal(p.estimatedByCondition.NM,3.88);
  assert.equal(p.estimatedPrice,p.estimatedByCondition.EX);
  assert.equal(p.marketAnchorPrice,null);
  assert.equal(p.referenceMarketAnchorPrice,31.72);
  assert.equal(p.marketReferenceRole,"evolution_only");
  assert.equal(p.referenceCardFound,true);
});

test("temporary missing reference retains the full previous calibration, including missing history",()=>{
  const absent=trainItalianModel(card,{observations:own,previousModel:model,today:"2026-12-13"});
  const p=estimateItalianCard(card,absent);
  assert.deepEqual(p.estimatedByCondition,estimateItalianCard(card,model).estimatedByCondition);
  assert.equal(p.referenceCardFound,false);
  assert.equal(p.referenceAnchorDate,"2026-12-12");
  const returned=trainItalianModel(card,{observations:own,references:[{...en,trendPrice:31.72}],previousModel:absent,today:"2026-12-14"});
  assert.deepEqual(estimateItalianCard(card,returned).estimatedByCondition,p.estimatedByCondition);
});

test("no paired historical English anchor: own Italian observations alone determine level",()=>{
  for(const price of [0,31.72,900]){
    const m=trainItalianModel({...card,trendPrice:price},{
      observations:[...own,obs(en,"NM",99),obs({...card,edition:"Chronicles"},"EX",98)],
      references:[{...en,trendPrice:price}],today:"2026-12-12"
    });
    const p=estimateItalianCard(card,m);
    assert.equal(p.estimatedPrice,3.01);
    assert.equal(p.estimatedByCondition.NM,3.6);
    assert.equal(p.pricingModel,"italian_observed_only");
  }
});

test("a wrong printing, English observations, future history, and stale history cannot calibrate Italy",()=>{
  const d={nomCarte:"Fire Drake",edition:"The Dark Italian",langue:"Italian",etat:"EX",trendPrice:150};
  const dEn={...d,edition:"The Dark",langue:"English"};
  const m=trainItalianModel(d,{
    observations:[obs(d,"EX",.1),obs(dEn,"EX",12),obs({...d,edition:"Legends Italian"},"EX",100)],
    references:[{...dEn,edition:"Legends",trendPrice:100},{...dEn,nomCarte:"Other",trendPrice:50}],
    history:[{...dEn,date:"2026-11-01",anchor:1},{...dEn,date:"2026-12-02",anchor:50}],
    today:"2026-12-12"
  });
  assert.equal(estimateItalianCard(d,m).estimatedPrice,.1);
  assert.equal(m.referenceFound,false);
  assert.equal(m.byCondition.EX.historicalRatioCount,0);
  assert.equal(italianReferenceRule(d).referenceEdition,"The Dark");
});

test("new Italian tracked card with no own observations never falls back to English or old model",()=>{
  const m=trainItalianModel(card,{observations:[obs(en,"EX",35)],references:[{...en,trendPrice:35}],today:"2026-12-12"});
  for(const input of [m,{modelType:"edition_ratio",referenceMarketAnchorPrice:35,byCondition:{EX:{ratioToReferenceMarketAnchor:1}}},null]){
    const p=estimateItalianCard(card,input);
    assert.equal(p.estimatedPrice,0);
    assert.ok(Object.values(p.estimatedByCondition).every(v=>v===null));
    assert.equal(p.confidence,0);
    assert.equal(p.pricingModel,"italian_missing_observation");
  }
});

test("projection of different dates uses own price times the change of the same English printing; duplicate days not overweighted",()=>{
  const rows=[obs(card,"EX",3,"2026-12-01"),obs(card,"EX",3,"2026-12-01"),obs(card,"EX",4,"2026-12-05")];
  const m=trainItalianModel(card,{observations:rows,references:[{...en,trendPrice:40}],history:[{...en,date:"2026-12-01",anchor:30},{...en,date:"2026-12-05",anchor:40}],today:"2026-12-12"});
  assert.equal(estimateItalianCard(card,m).estimatedPrice,4);
  assert.equal(m.byCondition.EX.observationCount,2);
});

test("grade pool remains monotonic and missing grades are inferred using only relative grades",()=>{
  const m=trainItalianModel(card,{observations:[obs(card,"NM",3),obs(card,"EX",3.1),obs(card,"LP",2)],today:"2026-12-12"});
  const p=estimateItalianCard(card,m);
  const grades=Object.values(p.estimatedByCondition);
  assert.ok(grades.every((p,i)=>i===0||p<=grades[i-1]));
  assert.equal(p.estimatedByCondition.NM,3.05);
  assert.equal(p.estimatedPrice,3.05);
  assert.equal(p.estimatedByCondition.LP,2);
});

test("both Italian aliases are included; FWB (incl. Serendib Efreet Italian), FBB and English parent editions are untouched",()=>{
  assert.equal(italianParent({...card,edition:"Legends"}),"Legends");
  assert.equal(italianParent({...card,edition:"The Dark"}),"The Dark");
  for(const edition of ["Foreign White Bordered","FWB","Foreign Black Bordered","Revised","Unlimited","Rinascimento"]){
    const c={nomCarte:"Serendib Efreet",edition,langue:"Italian"};
    assert.equal(italianParent(c),null);
    assert.equal(italianReferenceRule(c),null);
    assert.equal(estimateItalianCard(c,model),null);
  }
  assert.equal(italianParent(en),null);
  assert.equal(italianParent({...en,edition:"The Dark"}),null);
});

test("previous calibration cannot cross editions or names; unresolved English records with stale quote are ignored",()=>{
  const other={...card,nomCarte:"Other"};
  const m=trainItalianModel(other,{observations:[obs(other,"EX",2)],previousModel:model,today:"2026-12-13",references:[{...en,nomCarte:"Other",trendPrice:80,resolveStatus:"not_found"}]});
  assert.equal(m.lastVerifiedReference,null);
  assert.equal(estimateItalianCard(other,m).estimatedPrice,2);
});

test("conflicting current reference quotes preserve previously verified anchor",()=>{
  const m=trainItalianModel(card,{observations:own,previousModel:model,references:[{...en,trendPrice:40},{...en,trendPrice:70}],today:"2026-12-13"});
  assert.equal(m.referenceFound,false);
  assert.equal(m.lastVerifiedReference.anchor,31.72);
  assert.equal(estimateItalianCard(card,m).estimatedPrice,3.25);
});

test("production simulation dispatch protects Italian owned/followed cards and leaves Serendib FWB on legacy path",async()=>{
  const fs=require("node:fs"),path=require("node:path"),vm=require("node:vm"),{createRequire}=require("node:module");
  const filename=path.resolve(__dirname,"../pricingEngine/simulatePricing.js");
  const req=createRequire(filename);
  const fwb={id:50,nomCarte:"Serendib Efreet",edition:"Foreign White Bordered",langue:"French",etat:"EX",trendPrice:5.64};
  const dark={id:"followed-dark",nomCarte:"Fire Drake",edition:"The Dark Italian",langue:"Italian",etat:"EX",trendPrice:100};
  const owned={...card,id:51};
  const fwbModel={modelType:"edition_ratio",referenceFound:true,referenceMarketAnchorPrice:5.64,byCondition:{EX:{ratioToReferenceMarketAnchor:5.289,observationCount:3}}};
  const catalog=[{cardId:50,marketReferenceType:"same_card_different_printing_proxy",marketReferenceRole:"evolution_only",usesExternalReference:true,referenceName:"Serendib Efreet",referenceEdition:"Revised",referenceLanguage:"English",referenceFound:true}];
  let gradeCalls=[];
  const models={"serendib efreet|foreign white bordered|french":fwbModel,"vaevictis asmadi|legends italian|italian":model};
  const out=await new Promise((resolve,reject)=>{
    const mockFs={...fs,existsSync:()=>true,readFileSync(file){
      if(String(file).endsWith("pricingModels.json"))return JSON.stringify(models);
      if(String(file).endsWith("referenceCatalog.json"))return JSON.stringify(catalog);
      if(String(file).endsWith("trackedMarketCards.json"))return JSON.stringify([dark]);
      if(String(file).endsWith("marketObservations.json"))return JSON.stringify([obs(dark,"EX",.1)]);
      throw Error("Unexpected read "+file);
    },writeFileSync(file,data){resolve(JSON.parse(data));}};
    const customRequire=name=>{
      if(name==="fs")return mockFs;
      if(name==="../database")return {all(sql,params,cb){cb(null,[fwb,owned]);},close(){}};
      if(name==="../turso")return {execute:async()=>({rows:[]})};
      if(name==="./italianPricingState")return {readItalianState:()=>({}),italianModelKey:c=>[c.nomCarte,c.edition,c.langue].join("|").toLowerCase()};
      if(name==="./gradeEstimator")return {estimateCardByGrade(c,options){
        gradeCalls.push([c.nomCarte,options.anchorPrice]);
        return {estimatedByCondition:{NM:35,EX:29.83,GD:24.57,LP:20,PL:15,PO:10},ratioByCondition:{},confidence:74};
      }};
      return req(name);
    };
    vm.runInNewContext(fs.readFileSync(filename,"utf8"),{require:customRequire,__dirname:path.dirname(filename),console:{log(){},error:reject}});
  });
  assert.deepEqual(gradeCalls,[["Serendib Efreet",5.64]]);
  const s=out.find(r=>r.id===50);
  assert.equal(s.referenceEdition,"Revised");
  assert.equal(s.estimatedPrice,29.83);
  assert.equal(s.estimatedByCondition.EX,29.83);
  assert.equal(s.pricingModel,"edition_observed_condition_ratio");
  assert.equal(out.find(r=>r.id===51).estimatedPrice,3.25);
  const tracked=out.find(r=>r.nomCarte==="Fire Drake");
  assert.equal(tracked.estimatedPrice,.1);
  assert.equal(tracked.referenceEdition,"The Dark");
  assert.equal(tracked.owned,false);
});

test("daily persisted Italian state prevents a push export from restoring archived English-derived estimates; FWB passthrough",()=>{
  const fs=require("node:fs"),path=require("node:path"),vm=require("node:vm"),{createRequire}=require("node:module");
  const filename=path.resolve(__dirname,"../pricingEngine/italianPricingState.js");
  const req=createRequire(filename),state={"version":1,"models":{"vaevictis asmadi|legends italian|italian":model}};
  const module={exports:{}}, writes=[];
  const mockFs={...fs,existsSync:()=>true,readFileSync(file){if(String(file).endsWith("italianPricingState.json"))return JSON.stringify(state);if(String(file).endsWith("marketObservations.json"))return JSON.stringify(own);throw Error(String(file));},
    writeFileSync(file,data){writes.push(JSON.parse(data));},renameSync(){}};
  vm.runInNewContext(fs.readFileSync(filename,"utf8"),{require:name=>name==="node:fs"?mockFs:req(name),module,__dirname:path.dirname(filename)});
  const P=module.exports;
  const legacy={pricingModel:"edition_fallback_condition_ratio",estimatedPrice:9.58,estimatedByCondition:{EX:9.58},marketAnchorPrice:31.72};
  assert.equal(P.protectItalianExport(card,legacy).estimatedPrice,3.25);
  const serendib={nomCarte:"Serendib Efreet",edition:"Foreign White Bordered",langue:"French",etat:"EX"};
  const fwbSim={pricingModel:"edition_observed_condition_ratio",estimatedPrice:29.83,referenceMarketAnchorPrice:5.64,estimatedByCondition:{EX:29.83}};
  assert.equal(P.protectItalianExport(serendib,fwbSim),fwbSim);
  P.writeItalianState({"vaevictis asmadi|legends italian|italian":model,"serendib efreet|foreign white bordered|french":{modelType:"edition_ratio"}});
  assert.deepEqual(Object.keys(writes[0].models),["vaevictis asmadi|legends italian|italian"]);
});

test("Italian references in catalogue are evolution-only and FWB explicit Serendib rule remains unchanged",async()=>{
  const fs=require("node:fs"),path=require("node:path"),vm=require("node:vm"),{createRequire}=require("node:module");
  const filename=path.resolve(__dirname,"../referenceCatalog/buildScryfallReferenceCatalog.js"),req=createRequire(filename);
  const fw={id:70,nomCarte:"Serendib Efreet",edition:"Foreign White Bordered",langue:"French",etat:"EX"};
  const dark={id:71,nomCarte:"Fire Drake",edition:"The Dark Italian",langue:"Italian",etat:"EX"};
  const outcome=await new Promise((resolve,reject)=>{
    const mockFs={...fs,writeFileSync(file,data){if(String(file).endsWith("referenceCatalog.json"))resolve(JSON.parse(data));}};
    vm.runInNewContext(fs.readFileSync(filename,"utf8"),{require:name=>name==="fs"?mockFs:name==="../database"?{all(sql,params,cb){cb(null,[fw,dark]);},close(){}}:req(name),__dirname:path.dirname(filename),console:{log(){},error:reject},process});
  });
  assert.equal(outcome[0].referenceEdition,"Revised");
  assert.equal(outcome[0].referenceLanguage,"English");
  assert.equal(outcome[0].model,"edition_ratio");
  assert.equal(outcome[1].referenceEdition,"The Dark");
  assert.equal(outcome[1].marketReferenceRole,"evolution_only");
  assert.equal(outcome[1].usesExternalReference,true);
});
