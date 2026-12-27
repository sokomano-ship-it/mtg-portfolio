"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),vm=require("node:vm"),fs=require("node:fs"),path=require("node:path");
const root=path.join(__dirname,"../../frontend");
class E {
  constructor(){this.textContent="";this.children=[];this.handlers={};this.value="";}
  append(...c){this.children.push(...c);}
  replaceChildren(...c){this.children=c;}
  addEventListener(event,handler){this.handlers[event]=handler;}
}
function setup(data){
  const html=fs.readFileSync(path.join(root,"relative-valuation.html"),"utf8");
  const nodes=Object.fromEntries([...html.matchAll(/id="(rv-validation-[^"]+)"/g)].map(m=>[m[1],new E()]));
  const get=id=>nodes["rv-validation-"+id];
  get("sample").value="all";get("window").value="short";
  vm.runInNewContext(fs.readFileSync(path.join(root,"stock-validation.js"),"utf8"),{
    document:{getElementById:id=>nodes[id],createElement:()=>new E()},
    fetch:async()=>({ok:true,json:async()=>data})
  });
  return {get};
}
test("validation table distinguishes immature outcomes and fixed panel, uses no chart or authenticated API",async()=>{
  const c={pairs:5,names:5,weeks:1,rho:-.6,interval:null,insufficient:true};
  const b={id:"short",concurrent:c,future:[{...c,pairs:0,names:0,rho:null,horizon:30,pending:5}],matched:[{horizon:30,pairs:0,names:0,eligible:0,controlNames:0,insufficient:true}],groups:[],monthly:[{month:"2026-12",names:5,pairs:5,stockMedian:-10,priceMedian:5}]};
  const empty={...b,concurrent:{...c,pairs:0,names:0,rho:null},monthly:[]};
  const {get}=setup({version:1,status:"ok",asOf:"2026-12-27",coverage:{oneOrMore:30,twoOrMore:5,alignedPairs:5,alignedNames:5},panel:{active:30,size:30,startDate:"2026-12-27",oneOrMore:0,twoOrMore:0},populations:[{id:"all",buckets:[b]},{id:"panel",buckets:[empty]}]});
  await new Promise(resolve=>setImmediate(resolve));
  assert.match(get("status").textContent,/5 paires prix\/stock/);
  assert.match(get("panel").textContent,/30\/30/);
  assert.equal(get("correlations").children[0].children[4].textContent,"-0,6");
  assert.match(get("correlations").children[1].children[0].textContent,/5 paire\(s\) non échue/);
  assert.equal(get("monthly").children[0].children[0].textContent,"2026-12");
  get("sample").value="panel";get("sample").handlers.change();
  assert.equal(get("correlations").children[0].children[4].textContent,"—");assert.equal(get("monthly").children.length,0);
});
test("validation unavailable never blocks the existing module",async()=>{
  const {get}=setup({version:1,status:"stocks-unavailable"});
  await new Promise(resolve=>setImmediate(resolve));
  assert.match(get("status").textContent,/stocks indisponibles/);
  assert.equal(get("correlations").children[0].children[0].textContent,"Pas de résultat publié.");
});
