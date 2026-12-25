"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path");
const vm=require("node:vm"),{createRequire}=require("node:module");
const {inspectVariant,metadata,trackedIdentity,exactPrice,registry}=require("../pricingEngine/variantIdentity");
const {findPriceForCard,buildIndexes,extractPrice}=require("../pricingEngine/cardmarketLookup");
const {auditRows}=require("../auditVariantIdentities");

const card=(name,edition="Arabian Nights",extra={})=>({nomCarte:name,edition,langue:"English",...extra});
const match=(name,edition,extra)=>inspectVariant(card(name,edition,extra));
const official=[
  {idProduct:6832,trend:17.22,low:9.99,avg:17.21,avg1:17,avg7:18.05,avg30:18.9},
  {idProduct:6831,trend:39.06,low:14,avg:27.5,avg1:27,avg7:39.7,avg30:28.47},
  {idProduct:6799,trend:.02,low:2.49,avg:7.06,avg1:6.39,avg7:7.02,avg30:14.39},
  {idProduct:15461,trend:.9}, {idProduct:6000,trend:320}
];

test("Rukh Egg: exact versions have independent ID, Scryfall UUID and prices",()=>{
  const a=match("Rukh Egg (V.1)"),b=match("Rukh Egg (V.2)");
  assert.equal(a.entry.cardmarketId,6832);assert.equal(b.entry.cardmarketId,6831);
  assert.equal(a.printing.collectorNumber,"43");assert.equal(b.printing.collectorNumber,"43†");
  assert.notEqual(a.printing.id,b.printing.id);assert.notEqual(a.printing.imageUrl,b.printing.imageUrl);
  const indexes=buildIndexes(official);
  const wrong=card("Rukh Egg (V.2)",undefined,{cardmarketId:6832});
  assert.equal(findPriceForCard(wrong,indexes).trend,39.06);
  assert.equal(findPriceForCard(wrong,buildIndexes([official[0]])),null);
});
test("B.F.M. halves use distinct official product IDs and exact Unglued collector numbers",()=>{
  const a=match("B.F.M. (Big Furry Monster) (V.1)","Unglued"),b=match("B.F.M. (Big Furry Monster) (V.2)","Unglued");
  assert.equal(a.status,"verified");assert.equal(b.status,"verified");
  assert.equal(a.printing.collectorNumber,"28");assert.equal(b.printing.collectorNumber,"29");
  assert.equal(a.entry.cardmarketId,11868);assert.equal(b.entry.cardmarketId,11869);
  const indexes=buildIndexes([{idProduct:11868,trend:8.43},{idProduct:11869,trend:9.4}]);
  assert.equal(findPriceForCard(card("B.F.M. (Big Furry Monster) (V.2)","Unglued",{cardmarketId:11868}),indexes).trend,9.4);
});
test("Antiquities version numbering follows established checklist, not collector alphabet",()=>{
  for(const [n,ids,collectors] of [
    ["Mishra's Factory",[6937,6938,6939,6940],["80c","80a","80b","80d"]],
    ["Strip Mine",[6942,6943,6944,6945],["82d","82b","82a","82c"]]
  ]) for(let i=0;i<4;i++){
    const m=match(n+" (V."+(i+1)+")","Antiquities");
    assert.equal(m.entry.cardmarketId,ids[i]);assert.equal(m.printing.collectorNumber,collectors[i]);
  }
});
test("all 515 validated identities are unique per named group; Stone-Throwing Devils are deliberately unresolved",()=>{
  const ids=new Set();
  for(const [key,e] of Object.entries(registry.entries)){
    if(!e.cardmarketId)continue;
    assert.ok(!ids.has(e.cardmarketId),"duplicate "+key);ids.add(e.cardmarketId);
    assert.equal(e.collectorNumber,e.printings.en.collectorNumber);
  }
  assert.equal(ids.size,515);
  for(const v of [1,2]){
    const s=card("Stone-Throwing Devils (V."+v+")",undefined,{cardmarketId:6794});
    assert.equal(inspectVariant(s).status,"unverified");
    assert.equal(findPriceForCard(s,buildIndexes([{idProduct:6794,trend:30}])),null);
  }
});
test("Revised basic land references remain exactly those already used by FBB history",()=>{
  const expected={Forest:5812,Island:5815,Mountain:5818,Plains:5821,Swamp:5827};
  for(const [name,id] of Object.entries(expected))for(let i=0;i<3;i++)
    assert.equal(match(name+" (V."+(i+1)+")","Revised").entry.cardmarketId,id+i);
});
test("French display is the correct localized variant; name/version conflict and new unmapped variants are not guessed",()=>{
  let m=match("Forest (V.2)","Mirage",{langue:"French"});
  assert.equal(m.printing.lang,"fr");assert.equal(m.printing.collectorNumber,"348");
  assert.equal(match("Rukh Egg (V.2)",undefined,{version:"V.1"}).status,"unverified");
  assert.equal(match("Rukh Egg (V.19)").status,"unverified");
  assert.equal(match("Rukh Egg",undefined,{version:"V.2"}).entry.cardmarketId,6831);
});
test("all special FWB, FBB and Italian paths remain excluded; ordinary cards retain existing lookup",()=>{
  for(const e of ["Foreign White Bordered","FWB","Foreign Black Bordered","FBB","Legends Italian","The Dark Italian","Rinascimento","Renaissance Italian"]){
    const c=card("Serendib Efreet (V.1)",e,{cardmarketId:6000,langue:"French"});
    assert.equal(inspectVariant(c).status,"excluded");
    assert.equal(findPriceForCard(c,buildIndexes(official)).trend,320);
  }
  for(const e of ["Legends","The Dark"])assert.equal(match("Example (V.2)",e,{langue:"Italian"}).status,"excluded");
  assert.equal(match("Rukh Egg (V.2)",undefined,{priceMode:"manual"}).status,"excluded");
  assert.equal(findPriceForCard(card("Meekstone","Unlimited",{cardmarketId:6000}),buildIndexes(official)).trend,320);
});
test("Giant Tortoise V.2 raw 0.02 and every supplied average pass unchanged, no anomaly filter",()=>{
  const p=exactPrice(card("Giant Tortoise (V.2)",undefined,{cardmarketId:6800}),new Map(official.map(p=>[p.idProduct,p]))).price;
  assert.deepEqual(extractPrice(p),{trend:.02,low:2.49,avg:7.06,avg1:6.39,avg7:7.02,avg30:14.39});
});
test("tracked correction clears stale quote only when product changes and keeps observations, stock and identity keys",()=>{
  const c=card("Rukh Egg (V.2)",undefined,{id:"xyz",cardmarketId:6832,trendPrice:17.22,priceUpdatedAt:"old",stock:98,observations:[39]});
  const n=trackedIdentity(c,inspectVariant(c));
  assert.equal(n.cardmarketId,6831);assert.equal(n.id,"xyz");assert.equal(n.stock,98);assert.deepEqual(n.observations,[39]);
  assert.equal(n.trendPrice,undefined);assert.equal(n.priceUpdatedAt,undefined);
  assert.equal(trackedIdentity({...n,trendPrice:39.06},inspectVariant(n)).trendPrice,39.06);
});
test("daily collision audit detects distinct variant sharing, not multiple copies of same version",()=>{
  const one=card("Rukh Egg (V.1)",undefined,{...metadata(match("Rukh Egg (V.1)")),id:1});
  const two={...one,id:2,nomCarte:"Rukh Egg (V.2)"};
  const r=auditRows([one,{...one,id:3},two]);assert.equal(r.collisions.length,1);assert.equal(r.summary.mismatch,1);
  const fixed={...two,...metadata(inspectVariant(two))};
  const good=auditRows([one,{...one,id:3},fixed]);assert.equal(good.collisions.length,0);assert.equal(good.summary.mismatch,0);
});

// Run the real CLI import against an isolated in-memory SQLite database
// using the Node 24 standard library, without network or the production DB.
function loadScript(relative,mocks) {
  const file=path.resolve(__dirname,"..",relative),native=createRequire(file);
  const mod={exports:{}};
  const run=vm.runInThisContext("(function(require,module,exports,__dirname,__filename){"+fs.readFileSync(file,"utf8")+"\n})",{filename:file});
  const req=name=>Object.hasOwn(mocks,name)?mocks[name]:native(name);
  run(req,mod,mod.exports,path.dirname(file),file);
  return mod.exports;
}
test("real owned-card importer repairs metadata and saves raw daily quote; old rows, stocks and FBB path untouched",async()=>{
  const {DatabaseSync}=require("node:sqlite"),sql=new DatabaseSync(":memory:");
  sql.exec("CREATE TABLE cards(id INTEGER PRIMARY KEY, nomCarte TEXT, nomBase TEXT, version TEXT, edition TEXT, langue TEXT, scryfallId TEXT, imageUrl TEXT, cardmarketId INTEGER, priceUsd REAL, priceEur REAL);CREATE TABLE cardmarket_prices(id INTEGER PRIMARY KEY,cardId INTEGER,date TEXT,trendPrice REAL,lowPrice REAL,avgPrice REAL,avg1 REAL,avg7 REAL,avg30 REAL,sourceUrl TEXT);CREATE TABLE market_stock(id INTEGER, stock INTEGER);INSERT INTO market_stock VALUES(2,98)");
  const ins=sql.prepare("INSERT INTO cards(id,nomCarte,edition,langue,cardmarketId,scryfallId) VALUES(?,?,?,?,?,?)");
  ins.run(1,"Rukh Egg (V.1)","Arabian Nights","English",6832,match("Rukh Egg (V.1)").printing.id);
  ins.run(2,"Rukh Egg (V.2)","Arabian Nights","English",6832,match("Rukh Egg (V.1)").printing.id);
  ins.run(3,"Giant Tortoise (V.2)","Arabian Nights","English",6800,null);
  ins.run(4,"Forest (V.1)","Foreign Black Bordered","French",5812,"fbb-existing");
  ins.run(5,"Serendib Efreet","Foreign White Bordered","French",6000,"fwb-existing");
  ins.run(6,"Stone-Throwing Devils (V.2)","Arabian Nights","English",6794,"old");
  sql.exec("INSERT INTO cardmarket_prices(cardId,date,trendPrice) VALUES(2,'2026-01-01',17.22)");
  const db={
    all(q,args,cb){try{cb(null,sql.prepare(q).all(...args));}catch(e){cb(e);}},
    run(q,args,cb){try{sql.prepare(q).run(...args);cb(null);}catch(e){cb(e);}},
    serialize(fn){fn();},close(){}
  };
  const guide=official.concat([{idProduct:6794,trend:29.48}]);
  await loadScript("updateCardmarketFromPriceGuide.js",{"./database":db,axios:{get:async()=>({data:{priceGuides:guide}})}}).main();
  const updated=sql.prepare("SELECT * FROM cards WHERE id=2").get();
  assert.equal(updated.cardmarketId,6831);assert.equal(updated.scryfallId,match("Rukh Egg (V.2)").printing.id);
  const rows=sql.prepare("SELECT * FROM cardmarket_prices WHERE cardId=2 ORDER BY date").all();
  assert.equal(rows.length,2);assert.equal(rows[0].trendPrice,17.22);assert.equal(rows[1].trendPrice,39.06);assert.match(rows[1].sourceUrl,/idProduct=6831$/);
  assert.equal(sql.prepare("SELECT trendPrice FROM cardmarket_prices WHERE cardId=3").get().trendPrice,.02);
  assert.equal(sql.prepare("SELECT cardmarketId FROM cards WHERE id=4").get().cardmarketId,15461);
  assert.equal(sql.prepare("SELECT scryfallId FROM cards WHERE id=4").get().scryfallId,"fbb-existing");
  assert.equal(sql.prepare("SELECT cardmarketId,scryfallId FROM cards WHERE id=5").get().cardmarketId,6000);
  assert.equal(sql.prepare("SELECT count(*) n FROM cardmarket_prices WHERE cardId=6").get().n,0);
  assert.equal(sql.prepare("SELECT stock FROM market_stock WHERE id=2").get().stock,98);
  sql.close();
});
test("tracked daily updater fixes even a previously resolved wrong id, preserves manual record, no fallback when verified price absent",async()=>{
  const source=[
    card("Rukh Egg (V.2)",undefined,{id:"a",cardmarketId:6832,scryfallId:"old",trendPrice:17.22}),
    card("Rukh Egg (V.1)",undefined,{id:"b",priceMode:"manual",trendPrice:8}),
    card("Giant Tortoise (V.2)",undefined,{id:"c",cardmarketId:6800,scryfallId:"old"}),
    card("Stone-Throwing Devils (V.2)",undefined,{id:"d",cardmarketId:6794,trendPrice:50})
  ];
  let result=null;
  const fakeFs={existsSync:()=>true,readFileSync:()=>JSON.stringify(source),writeFileSync:(f,s)=>{result=JSON.parse(s);}};
  await loadScript("updateTrackedMarketCardsPrices.js",{fs:fakeFs,axios:{get:async()=>({data:{priceGuides:official.concat([{idProduct:6794,trend:29.48}])}})}}).main();
  assert.equal(result[0].cardmarketId,6831);assert.equal(result[0].trendPrice,39.06);
  assert.deepEqual(result[1],source[1]);assert.equal(result[2].trendPrice,.02);assert.deepEqual(result[3],source[3]);
});
