"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const {DatabaseSync} = require("node:sqlite");
const {
  DEFAULT_SOURCE, GRADES, cardKey, realObservations, affordable, freshExport,
  makePlan, applyPlan
} = require("../initializeCheapCards");

const now = new Date("2026-12-19T13:00:00.000Z");
const base = {
  nomCarte: "Squire", edition: "Fourth Edition", langue: "English",
  cardmarketId: 123, trendPrice: .05, avg7: .09, avg30: .11,
  avg1: .08, avgPrice: .10, lowPrice: .02,
  estimatedByCondition: {NM: .13}, marketReferenceType: "same_printing_market",
  referenceCardFound: true, usesExternalReference: false
};
const card = (name, more={}) => ({...base, nomCarte:name, ...more});
const plan = args => makePlan({cards:[], watchlist:[], tracked:[], observations:[], ...args});
const obs = (c, more={}) => ({...c, id:"row", source:"Cardmarket", condition:"EX", observedMinPrice:1, ...more});

test("inclusive Trend threshold; exact reference only, materially higher price rejected", () => {
  assert.equal(affordable(base), true);
  for (const bad of [
    {trendPrice:0},{trendPrice:null},{trendPrice:.16},{avg1:6},
    {lowPrice:3.98},{estimatedByCondition:{NM:1}},
    {marketReferenceType:"same_card_different_printing_proxy"},
    {usesExternalReference:true},{referenceCardFound:false},
    {cardmarketId:null},{priceMode:"manual"},{resolvedSet:"sos"}
  ]) assert.equal(affordable({...base,...bad}), false, JSON.stringify(bad));
  for (const harmless of [{avg7:0},{trendPrice:.15},{avg30:.16},{avg7:.25},{estimatedByCondition:{NM:.23}}]) {
    assert.equal(affordable({...base,...harmless}),true,JSON.stringify(harmless));
  }
  const war = card("War Elephant (V.2)", {edition:"Arabian Nights",
    trendPrice:.08, avg7:12.09, avg30:27.43, lowPrice:3.98});
  assert.equal(affordable(war), false);
});

test("only unobserved, distinct exact card/edition/language; aliases deduplicated", () => {
  const v1 = card("Example (V.1)"), v2 = card("Example (V.2)");
  const french = {...v1, langue:"French"};
  const previous = card("Old", {observationDaysCount:1});
  const partial = card("Partial");
  const duplicate = {...base, langue:"english"};
  const fwb = {...base, edition:"FWB", langue:"French"};
  const fwbAlias = {...fwb, edition:"Foreign White Bordered"};
  const manual = card("Manual");
  const trackedOnly = card("Tracked");
  const deleted = card("Removed", {isActive:0});
  const p = plan({
    cards:[base,duplicate,v1,v2,french,previous,partial,fwb,fwbAlias,manual,deleted],
    watchlist:[trackedOnly,card("Not tracked")],
    tracked:[{...manual,priceMode:"manual"},{...trackedOnly,priceMode:"automatic"}],
    observations:[obs(v1),obs(partial)]
  });
  assert.deepEqual(new Set(p.insert.map(cardKey)),
    new Set([base,v2,french,fwb,trackedOnly].map(cardKey)));
});

test("forfaits are removable only on genuine observation or threshold; real observations retained", () => {
  const cheap=card("Cheap"), expensive=card("Expensive",{trendPrice:.16});
  const measured=card("Measured"), noQuote=card("No quote",{trendPrice:0,avg7:0,avg30:0});
  const defaults = [cheap,expensive,measured,noQuote].map((c,i)=>obs(c,{id:"d"+i,source:DEFAULT_SOURCE}));
  const genuine = obs(measured,{id:"real"});
  const p = plan({cards:[cheap,expensive,measured,noQuote],observations:[...defaults,genuine]});
  assert.deepEqual(p.remove.map(r=>r.id).sort(), ["d1","d2"]);
  assert.equal(p.insert.length,0);
  assert.deepEqual(realObservations([...defaults,genuine]),[genuine]);
});

test("exports must have a plausible recent timestamp", () => {
  assert.equal(freshExport({generatedAt:now.toISOString()}, now),true);
  assert.equal(freshExport({generatedAt:"2026-12-15T00:00:00Z"}, now),false);
  assert.equal(freshExport({generatedAt:"2026-12-20T00:00:00Z"}, now),false);
  assert.equal(freshExport({}, now),false);
});

function database() {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(`CREATE TABLE market_observations (
    id TEXT PRIMARY KEY, observation_date TEXT NOT NULL, card_name TEXT NOT NULL,
    edition TEXT NOT NULL, language TEXT NOT NULL, condition TEXT NOT NULL,
    observed_min_price REAL NOT NULL, trend_price REAL, avg_30 REAL, avg_7 REAL, avg_1 REAL,
    ratio_vs_trend REAL, ratio_vs_avg_30 REAL, ratio_vs_avg_7 REAL, ratio_vs_avg_1 REAL,
    source TEXT, created_at TEXT, updated_at TEXT
  );`);
  const db = {batch:async statements => {
    sqlite.exec("BEGIN");
    try {
      const result = statements.map(({sql,args})=>({rowsAffected:Number(sqlite.prepare(sql).run(...args).changes)}));
      sqlite.exec("COMMIT"); return result;
    } catch (e) { sqlite.exec("ROLLBACK"); throw e; }
  }};
  return {sqlite,db};
}
test("six rows atomic, null ratios, idempotent and existing real data never touched", async() => {
  const {db,sqlite} = database();
  const c = card("Cheap"), real=card("Already manually handled");
  sqlite.prepare(`INSERT INTO market_observations (id,observation_date,card_name,edition,language,condition,observed_min_price,source)
    VALUES ('real','2026-12-19',?,?,?,?,?,?)`).run(real.nomCarte,real.edition,real.langue,"EX",.12,"Cardmarket");
  // Simulate a manual observation entered between planning and writing.
  const p=plan({cards:[c,real]});
  const first=await applyPlan(db,p,now);
  assert.equal(first.insertedRows,6);
  assert.equal((await applyPlan(db,p,now)).insertedRows,0);
  const rows=sqlite.prepare("SELECT * FROM market_observations WHERE card_name=?").all(c.nomCarte);
  assert.deepEqual(rows.map(r=>r.condition).sort(),[...GRADES].sort());
  assert.ok(rows.every(r=>r.observed_min_price===.02 && r.ratio_vs_trend===null && r.source===DEFAULT_SOURCE));
  const genuine={id:"real",source:"Cardmarket"};
  const removal={insert:[],remove:[...rows,genuine]};
  assert.equal((await applyPlan(db,removal,now)).removedRows,6);
  assert.equal(sqlite.prepare("SELECT observed_min_price FROM market_observations WHERE id='real'").get().observed_min_price,.12);
});

test("Turso synchronization exports genuine observations only (existing pricing engine unchanged)", async () => {
  const fs = require("node:fs"), vm = require("node:vm"), path = require("node:path");
  const source = fs.readFileSync(path.join(__dirname, "../syncMarketDataFromTurso.js"), "utf8");
  const real = {id:"r", source:"Cardmarket"};
  const fake = {id:"d", source:DEFAULT_SOURCE};
  const writes = new Map(), logs = [];
  let exit = null;
  const mockFs = {mkdirSync(){}, writeFileSync(file, value){writes.set(path.basename(file),JSON.parse(value));}};
  vm.runInNewContext(source, {
    require(name){
      if (name==="fs") return mockFs;
      if (name==="path") return path;
      if (name==="./initializeCheapCards") return {realObservations};
      if (name==="./tursoMarketDataStore") return {
        loadMarketObservations:async()=>[real,fake],
        loadTrackedMarketCards:async()=>[{id:"t"}]
      };
      throw Error(name);
    },
    __dirname:path.join(__dirname,".."),
    console:{log:s=>logs.push(s),error:s=>logs.push(s)},
    process:{exit:code=>{exit=code;}}
  });
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(exit,null);
  assert.deepEqual(writes.get("marketObservations.json"),[real]);
  assert.deepEqual(writes.get("trackedMarketCards.json"),[{id:"t"}]);
});
