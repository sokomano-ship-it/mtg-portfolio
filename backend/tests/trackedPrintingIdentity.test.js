"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path"),vm=require("node:vm"),{createRequire}=require("node:module");
const I=require("../pricingEngine/trackedPrintingIdentity");
const correctId="ff1b8fc5-604a-4449-a73d-861e53642a70";
const wrongId="55d798a0-5123-412f-9ada-d44f5df5a120";
const bolt={nomCarte:"Lightning Bolt",edition:"Unlimited",langue:"English",priceMode:"automatic",id:"track-1"};
const wrong={...bolt,cardmarketId:882058,scryfallId:wrongId,resolvedName:"Emeritus of Conflict // Lightning Bolt",resolvedSet:"sos",trendPrice:1.55,avg30:1.67,stock:255,observations:[24.99]};
const row={nomCarte:"Lightning Bolt",edition:"Unlimited",sourceEdition:"Unlimited",category:"normal",collectorNumber:"162",scryfallId:correctId,language:"English",variant:"",priceType:"indicative",productId:4951,price:21.78};
const current={id:correctId,name:"Lightning Bolt",set:"2ed",lang:"en",nonfoil:true,collector_number:"162",cardmarket_id:4951};
const unrelated={id:wrongId,name:"Emeritus of Conflict // Lightning Bolt",set:"sos",lang:"en",nonfoil:true,collector_number:"113",cardmarket_id:882058};
const index=rows=>I.catalogueIndex({rows}, {editions:[]});

test("edition mappings cover the missing core sets, Homelands, Portal and Renaissance Italian",()=>{
  for(const [e,code] of Object.entries({
    "Unlimited":"2ed","Unlimited Edition":"2ed","Fifth Edition":"5ed","Sixth Edition":"6ed",
    "Classic Sixth Edition":"6ed","Homelands":"hml","Chronicles":"chr","Rinascimento":"rin",
    "Renaissance Italian":"rin","Renaissance":"ren","Portal Second Age":"p02","Unglued":"ugl",
    "Urzas Saga":"usg","Legends":"leg","Revised Edition":"3ed"
  }))assert.equal(I.setCode({...bolt,edition:e}),code);
  assert.equal(I.setCode({...bolt,edition:"Unrecognized"}),null);
});
test("Lightning Bolt Unlimited corrected by verified exact catalogue, retaining its identity, stock and observations",()=>{
  const proof=I.fromCatalogue(wrong,index([row]));
  assert.equal(proof.cardmarketId,4951);
  const c=I.assignIdentity(wrong,proof);
  assert.equal(c.cardmarketId,4951);assert.equal(c.resolvedSet,"2ed");
  assert.equal(c.trendPrice,undefined);assert.equal(c.avg30,undefined);
  assert.equal(c.id,"track-1");assert.equal(c.stock,255);assert.deepEqual(c.observations,[24.99]);
  assert.equal(I.validProof(c),true);
  assert.equal(I.validProof({...c,edition:"Revised"}),false);
  assert.equal(I.validProof({...c,cardmarketId:882058}),false);
});
test("strict catalogue refuses proxy, shared product, ambiguous art, wrong edition and wrong name",()=>{
  assert.equal(I.fromCatalogue(bolt,index([{...row,priceType:"proxy"}])),null);
  assert.equal(I.fromCatalogue(bolt,index([{...row,sourceEdition:"Revised"}])),null);
  assert.equal(I.fromCatalogue(bolt,index([{...row,variant:"V.1"}])),null);
  assert.equal(I.fromCatalogue(bolt,index([row,{...row,edition:"Revised",sourceEdition:"Revised"}])),null);
  assert.equal(I.fromCatalogue(bolt,index([row,{...row,collectorNumber:"162b",scryfallId:wrongId,productId:4444}])),null);
  assert.equal(I.fromCatalogue(bolt,index([{...row,nomCarte:"Emeritus of Conflict // Lightning Bolt"}])),null);
  assert.equal(I.fromCatalogue(bolt,index([{...row,edition:"Revised",sourceEdition:"Revised"}])),null);
});
test("Scryfall only returns unique exact name and set, rejects a double-face false match, no alternate edition fallback",()=>{
  assert.equal(I.fromScryfall(bolt,[unrelated,current]).cardmarketId,4951);
  assert.equal(I.fromScryfall(bolt,[unrelated]),null);
  assert.equal(I.fromScryfall(bolt,[{...current,name:"Emeritus of Conflict // Lightning Bolt"}]),null);
  assert.equal(I.fromScryfall(bolt,[{...current,set:"3ed"}]),null);
  assert.equal(I.fromScryfall(bolt,[current,{...current,id:wrongId,collector_number:"162b",cardmarket_id:4444}]),null);
  assert.equal(I.fromScryfall(bolt,[{...current,cardmarket_id:null}]),null);
  assert.equal(I.fromScryfall({...bolt,nomCarte:"Lightning Bolt (V.2)"},[current]),null);
});
test("special FWB, FBB, Legends/Dark Italian and manual pricing are not modified",()=>{
  for(const e of ["Foreign White  Bordered","FWB","Foreign Black Bordered","FBB","Legends Italian","The Dark Italian"])
    assert.equal(I.strictApplies({...bolt,edition:e}),false);
  assert.equal(I.strictApplies({...bolt,edition:"Legends",langue:"Italian"}),false);
  assert.equal(I.strictApplies({...bolt,edition:"The Dark",langue:"Italian"}),false);
  assert.equal(I.strictApplies({...bolt,priceMode:"manual"}),false);
  assert.equal(I.strictApplies({...bolt,edition:"Rinascimento",langue:"Italian"}),true);
});
function cli(filename,mocks={}){
  const file=path.join(__dirname,"..",filename);
  const req=createRequire(file);
  const mod={exports:{}};
  const context={module:mod,exports:mod.exports,require:n=>Object.hasOwn(mocks,n)?mocks[n]:req(n),
    __dirname:path.dirname(file),console:{log(){},warn(){},error(){}},setTimeout:f=>f(),Date};
  vm.runInNewContext(fs.readFileSync(file,"utf8"),context,{filename:file});
  return mod.exports;
}
test("real tracked resolver uses catalogue then exact query, never asks for unqualified card name",async()=>{
  let calls=[];
  const request=async(url,params)=>{calls.push(params.params.q);return {data:{data:[unrelated,current]}};};
  const run=cli("resolveTrackedMarketCards.js",{axios:{get:request}});
  assert.equal((await run.resolveOrdinaryPrinting(wrong,index([row]),request)).cardmarketId,4951);
  assert.equal(calls.length,0);
  const c=await run.resolveOrdinaryPrinting(wrong,index([]),request);
  assert.equal(c.cardmarketId,4951);
  assert.deepEqual(calls,['!"Lightning Bolt" set:2ed']);
  const missing=await run.resolveOrdinaryPrinting(wrong,index([]),async()=>({data:{data:[unrelated]}}));
  assert.equal(missing.cardmarketId,undefined);assert.equal(missing.trendPrice,undefined);
});
test("real updater uses fresh correct product without clipping, and refuses stale unverified ID",async()=>{
  const valid=I.assignIdentity(wrong,I.fromCatalogue(wrong,index([row])));
  const fwb={...bolt,id:"fwb",edition:"Foreign White Bordered",cardmarketId:5689};
  const manual={...wrong,id:"manual",priceMode:"manual"};
  const source=[valid,wrong,fwb,manual];
  let result;
  const guide=[{idProduct:4951,trend:21.78,low:12.5,avg:20.9,avg1:19,avg7:20,avg30:21.1},
    {idProduct:882058,trend:1.52}, {idProduct:5689,trend:2.24}];
  const run=cli("updateTrackedMarketCardsPrices.js",{
    fs:{existsSync:()=>true,readFileSync:()=>JSON.stringify(source),writeFileSync:(p,s)=>result=JSON.parse(s)},
    axios:{get:async()=>({data:{priceGuides:guide}})}
  });
  await run.main();
  assert.equal(result[0].trendPrice,21.78);assert.equal(result[0].avg30,21.1);
  assert.equal(result[0].verifiedPriceProductId,4951);
  assert.equal(result[1].cardmarketId,undefined);assert.equal(result[1].trendPrice,undefined);
  assert.equal(result[2].cardmarketId,5689);assert.equal(result[2].trendPrice,2.24);
  assert.deepEqual(result[3],manual);
});
test("HTTP 429 stops further ordinary Scryfall requests; exact catalogue remains usable",async()=>{
  const run=cli("resolveTrackedMarketCards.js",{axios:{get:async()=>{throw Error("unexpected");}}});
  const session={};let calls=0;
  const limited=async()=>{calls++;throw {response:{status:429}};};
  const first=await run.resolveOrdinaryPrinting(wrong,index([]),limited,session);
  const second=await run.resolveOrdinaryPrinting(wrong,index([]),limited,session);
  assert.equal(first.cardmarketId,undefined);assert.equal(second.cardmarketId,undefined);assert.equal(calls,1);
  const third=await run.resolveOrdinaryPrinting(wrong,index([row]),limited,session);
  assert.equal(third.cardmarketId,4951);assert.equal(calls,1);
});
