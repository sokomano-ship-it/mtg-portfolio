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
