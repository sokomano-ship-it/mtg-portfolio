const test = require("node:test");
const assert = require("node:assert/strict");
const {DatabaseSync} = require("node:sqlite");
const {stockKey, radarKey, cleanStock, saveStock, loadStocks, deleteStock, loadTrend, createStockHandler} = require("../marketStockStore");
const card = {nomCarte:"Great Whale",edition:"Urza's Saga",langue:"English"};
const date = "2026-06-01";
function database() {
  const sqlite=new DatabaseSync(":memory:");
  const db={execute:async q=>{
    const sql=typeof q==="string"?q:q.sql;
    const args=typeof q==="string"?[]:q.args;
    const stmt=sqlite.prepare(sql);
    return /^\s*SELECT/i.test(sql)?{rows:stmt.all(...args)}:stmt.run(...args);
  }};
  return {db,sqlite};
}
test("stock storage is separate, 0 valid, same day corrected, language neutral, variants distinct",async()=>{
  const {db,sqlite}=database();
  sqlite.exec("CREATE TABLE market_observations (price REAL); INSERT INTO market_observations VALUES(12.5)");
  await saveStock(db,{...card,availableCount:40,observationDate:date});
  await saveStock(db,{...card,langue:"French",availableCount:0,observationDate:date});
  await saveStock(db,{...card,availableCount:25,observationDate:"2026-07-15"});
  await saveStock(db,{...card,nomCarte:"Great Whale (V.2)",availableCount:52,observationDate:date});
  const rows=await loadStocks(db);
  assert.equal(rows.length,3);
  assert.equal(rows.find(r=>r.observationDate===date&&r.nomCarte===card.nomCarte).availableCount,0);
  assert.equal(stockKey(card),stockKey({...card,langue:"French"}));
  assert.notEqual(stockKey(card),stockKey({...card,nomCarte:"Great Whale (V.2)"}));
  await deleteStock(db,{...card,langue:"French",observationDate:date});
  assert.equal((await loadStocks(db)).length,2);
  assert.equal(sqlite.prepare("select price from market_observations").get().price,12.5);
});
test("reject missing, fractional, negatives, strings, invalid dates",()=>{
  for(const val of [null,undefined,"0",1.5,-1,Infinity]) assert.throws(()=>cleanStock({...card,availableCount:val,observationDate:date}));
  assert.throws(()=>cleanStock({...card,availableCount:2,observationDate:"2026-02-30"}));
  assert.throws(()=>cleanStock({...card,availableCount:2,observationDate:"2999-01-01"}));
});
test("only exact Cardmarket Trend series, no TCG, no wrong edition, no writes",async()=>{
  const {db,sqlite}=database();
  sqlite.exec("CREATE TABLE storage_metadata(key TEXT,value TEXT); CREATE TABLE external_market_history(card_key TEXT,source TEXT,date TEXT,price REAL);");
  sqlite.prepare("INSERT INTO storage_metadata VALUES (?,?)").run("external_market.cardmarketMetric",'"TREND"');
  const insert=sqlite.prepare("INSERT INTO external_market_history VALUES(?,?,?,?)");
  insert.run(radarKey(card),"cardmarket",date,18.5);
  insert.run(radarKey(card),"tcg",date,19.5);
  insert.run(radarKey({...card,edition:"Unlimited"}),"cardmarket",date,20);
  assert.deepEqual(await loadTrend(db,card),[{date,price:18.5}]);
  sqlite.exec("UPDATE storage_metadata SET value='AVG1'");
  assert.deepEqual(await loadTrend(db,card),[]);
});
test("endpoint enforces auth before opening DB and rejects malformed writes",async()=>{
  const {db}=database();
  let calls=0;
  const handler=createStockHandler(()=>{calls++;return db;},{ADMIN_PASSWORD:"test",TURSO_DATABASE_URL:"local",TURSO_AUTH_TOKEN:"test"});
  function res(){return {code:0,body:null,setHeader(){},status(c){this.code=c;return this;},json(b){this.body=b;return this;},end(){return this;}}}
  const unauthorized=res();
  await handler({method:"GET",headers:{}},unauthorized);assert.equal(unauthorized.code,401);assert.equal(calls,0);
  const invalid=res();
  await handler({method:"POST",headers:{"x-admin-password":"test"},body:{type:"save",...card,availableCount:null}},invalid);
  assert.equal(invalid.code,400);assert.equal(calls,0);
  const valid=res();
  await handler({method:"POST",headers:{"x-admin-password":"test"},body:{type:"save",...card,availableCount:0,observationDate:date}},valid);
  assert.equal(valid.code,200);assert.equal(valid.body.stock.availableCount,0);
});
