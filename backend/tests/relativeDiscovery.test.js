"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const {build,transition}=require("../buildRelativeDiscovery");
const day="2026-12-13T10:00:00.000Z";
test("threshold crossing requires comparable direct sources and retains date only while above threshold",()=>{
 const a={priceType:"indicative",price:4,priceSource:"Cardmarket Trend",sourceEdition:"Revised",priceDate:"2026-12-12"};
 const above={...a,price:5};
 assert.equal(transition(above,a,day).crossedAt,"2026-12-13");
 assert.equal(transition({...above,priceType:"proxy"},a,day).crossedAt,null);
 assert.equal(transition({...above,priceSource:"Scryfall EUR"},a,day).crossedAt,null);
 assert.equal(transition(above,null,day).crossedAt,null);
 assert.equal(transition(above,{...a,price:null},day).crossedAt,null);
 const crossed=transition(above,a,day);
 assert.equal(transition({...above,price:6},crossed,"2026-12-14").crossedAt,"2026-12-13");
 assert.equal(transition({...above,price:4},crossed,"2026-12-14").crossedAt,null);
});
test("daily catalog uses unique Italian product only, proxies FWB/shared IT and includes Rinascimento",async()=>{
 const c=(name,id,num)=>({name,key:id,scryfallId:id,collectorNumber:num});
 const checklist={generatedAt:"2026-12-12",editions:[
   {name:"Legends",code:"leg",cards:[c("One","l1","1"),c("Two","l2","2")]},
   {name:"Legends Italian",code:"leg",cards:[c("One","l1","1"),c("Two","l2","2")]},
   {name:"Revised",code:"3ed",cards:[c("Meekstone","r","1")]},
   {name:"Foreign White Bordered",code:"3ed",cards:[c("Meekstone","r","1")]}
 ]};
 const mk=(name,id,num,lang,product,eur)=>({name,id,collector_number:num,lang,cardmarket_id:product,prices:{eur},nonfoil:true});
 const english=[mk("One","l1","1","en",11,10),mk("Two","l2","2","en",12,12)];
 const tracked=await build(checklist,{rows:[]},async(code,lang)=>{
   if(code==="rin")return [mk("Dandân","rin","1","it",30,7)];
   if(code==="leg")return lang==="it"?[mk("One","i1","1","it",11,20),mk("Two","i2","2","it",22,8)]:english;
   return [mk("Meekstone","r","1","en",1,5)];
 },day,new Map([[11,15],[12,10],[22,9],[1,6],[30,8]]));
 const row=(edition,name)=>tracked.rows.find(c=>c.edition===edition&&c.nomCarte===name);
 assert.equal(row("Legends Italian","One").priceType,"proxy");
 assert.equal(row("Legends Italian","One").price,15);
 assert.equal(row("Legends Italian","Two").priceType,"indicative");
 assert.equal(row("Legends Italian","Two").price,9);
 assert.equal(row("Foreign White Bordered","Meekstone").priceType,"proxy");
 assert.equal(row("Rinascimento","Dandân").price,8);
 assert.equal(row("Revised","Meekstone").priceSource,"Cardmarket Trend");
 assert.ok(tracked.rows.every(r=>r.crossedAt===null));
});

test("daily discovery ignores stamped and numeric promo issues and refuses mismatched printing numbers",async()=>{
 const c=(name,id,num,category="normal")=>({name,key:id,scryfallId:id,collectorNumber:num,category});
 const checklist={generatedAt:day,editions:[{name:"Urza's Saga",code:"usg",cards:[
   c("Fire Ants","fire","187"),c("Fire Ants","stamp","187s","special"),c("Promo","promo","20"),
   c("Mismatched","wrong","23")]},
   {name:"Antiquities",code:"atq",cards:[c("Mishra's Factory","a","80a"),c("Mishra's Factory","b","80b")]}]};
 const mk=(name,id,num,eur,extra={})=>({name,id,collector_number:num,lang:"en",nonfoil:true,prices:{eur},...extra});
 const result=await build(checklist,{rows:[]},async code=>{
   if(code==="rin")return [mk("Normal Italian","italian","1",9,{lang:"it"}),mk("Promo Italian","p","2",50,{lang:"it",promo:true}),mk("Stamped Italian","s","3s",90,{lang:"it"})];
   if(code==="atq")return [mk("Mishra's Factory","a","80a",99,{cardmarket_id:999}),mk("Mishra's Factory","b","80b",99,{cardmarket_id:999})];
   return [mk("Fire Ants","fire","187",.43),mk("Fire Ants","stamp","187s",68.62),mk("Promo","promo","20",99,{promo:true}),mk("Mismatched","wrong","24",100)];
 },day);
 assert.deepEqual(result.rows.filter(r=>r.nomCarte==="Fire Ants").map(r=>r.price),[.43]);
 assert.ok(!result.rows.some(r=>r.nomCarte==="Stamped Italian"||r.nomCarte==="Promo Italian"));
 assert.ok(result.rows.filter(r=>["Promo","Mismatched","Mishra's Factory"].includes(r.nomCarte)).every(r=>r.price===null&&r.priceType==="missing"));
 assert.equal(result.rows.find(r=>r.nomCarte==="Normal Italian").price,9);
});
