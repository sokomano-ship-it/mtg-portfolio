"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs"),os=require("node:os"),path=require("node:path");
const P=require("../../frontend/portfolio-performance"),H=require("../publishedPortfolioHistory");
const start="2026-12-26",end="2026-12-27";
const stamp=d=>d+"T13:00:00Z";
const card=(id,grade,value,other={})=>({id,nomCarte:"Card "+id,edition:"Unlimited",langue:"English",etat:grade,categorie:"A",estimatedPrice:value,estimatedByCondition:{[grade]:value,...other}});
const snap=(cards,d,total)=>H.createSnapshot({generatedAt:stamp(d),cards},{generatedAt:stamp(d),portfolioHistory:[{date:d,totalValue:total}]});
const row=(id,d,grade,value,other={})=>({cardId:id,date:d,estimatedPrice:value,estimatedByCondition:{[grade]:value,...other}});

test("reconcile the observed 274.86 EUR discrepancy using verified published values, not the current simulation",()=>{
    const previous=[card(1,"GD",1510.56),card(2,"GD",1267.46),card(3,"EX",1039.81),card(4,"NM",3.48),card(5,"NM",28814.66)];
    const current=[...previous.slice(0,4),card(5,"NM",29077.02)];
    const raw=[row(1,start,"GD",1679.34),row(2,start,"GD",1369.20),row(3,start,"EX",1047.63),row(4,start,"NM",0),row(5,start,"NM",28814.66)];
    const history=[{date:start,totalValue:32635.97},{date:end,totalValue:32898.33}];
    const calculate=rows=>P.calculate({cards:current,history,index:P.buildIndex(rows),startDate:start,endDate:end,totalBefore:32635.97,totalAfter:32898.33});
    const old=calculate(raw);
    // A zero in the raw archive is not a comparable price; the ledger restores it.
    assert.equal(old.comparableCards,4);assert.equal(old.reason,"unreconciled");
    const official=snap(previous,start,32635.97);
    const overrides=H.buildOverrides(raw,[official],history);
    assert.equal(overrides.entries.length,4);
    const corrected=P.applyPublishedPrices(raw,overrides);
    const fixed=calculate(corrected);
    assert.equal(fixed.comparableCards,5);assert.equal(fixed.change,262.36);
    assert.equal(fixed.performance,0.8);assert.equal(fixed.residual,0);assert.equal(fixed.baselineResidual,0);
    assert.equal(raw[0].estimatedPrice,1679.34); // source immutable
    assert.equal(corrected[0].estimatedPrice,1510.56);
});
test("all 3613 positive archived prices: reproduce the exact observed net before and after repair",()=>{
    const rest=Array.from({length:3611},(_,i)=>card(i+3,"NM",0.02));
    const previous=[card(1,"NM",100),card(2,"NM",225.14),...rest];
    const current=[card(1,"NM",313.34),card(2,"NM",274.16),...rest];
    const raw=[row(1,start,"NM",100),row(2,start,"NM",500),...rest.map(c=>row(c.id,start,"NM",0.02))];
    const history=[{date:start,totalValue:397.36},{date:end,totalValue:659.72}];
    const calculate=rows=>P.calculate({cards:current,history,index:P.buildIndex(rows),startDate:start,endDate:end,totalBefore:397.36,totalAfter:659.72});
    const old=calculate(raw);assert.equal(old.net,-12.5);assert.equal(old.residual,274.86);
    const fixed=calculate(P.applyPublishedPrices(raw,H.buildOverrides(raw,[snap(previous,start,397.36)],history)));
    assert.equal(fixed.net,262.36);assert.equal(fixed.change,262.36);assert.equal(fixed.comparableCards,3613);assert.equal(fixed.residual,0);
});
test("only the owned grade is replaced and raw quote/other grades/tracked rows stay intact",()=>{
    const raw=[row(1,start,"GD",200,{NM:450,EX:300}),row("tracked-1",start,"NM",9)];
    const result=P.applyPublishedPrices(raw,H.buildOverrides(raw,[snap([card(1,"GD",150)],start,150)],[{date:start,totalValue:150}]));
    assert.equal(P.price(result[0],"GD",true),150);
    assert.equal(P.price(result[0],"EX",true),300);
    assert.equal(P.price(result[0],"NM",true),450);
    assert.equal(result[1],raw[1]);assert.equal(raw[0].estimatedByCondition.GD,200);
    assert.equal(result[0].estimatedPrice,150);
});
test("when a raw row is missing, published grade is known but other grades are not fabricated",()=>{
    const o=H.buildOverrides([],[snap([card(1,"EX",25)],start,25)],[{date:start,totalValue:25}]);
    const fixed=P.applyPublishedPrices([],o);
    assert.equal(P.price(fixed[0],"EX",true),25);
    assert.equal(P.price(fixed[0],"NM",true),null);
});
test("archived grade and scalar same-day differences are both corrected for charts",()=>{
    const raw=[{...row(1,start,"NM",100),estimatedPrice:80}];
    const o=H.buildOverrides(raw,[snap([card(1,"NM",100)],start,100)],[{date:start,totalValue:100}]);
    assert.equal(o.entries.length,1);
    assert.equal(P.applyPublishedPrices(raw,o)[0].estimatedPrice,100);
});
test("mismatching total, duplicate identity and inconsistent generation are rejected",()=>{
    assert.throws(()=>snap([card(1,"NM",10)],start,11),/réconcilie/);
    assert.throws(()=>snap([card(1,"NM",10),card(1,"NM",10)],start,20),/dupliqué/);
    assert.throws(()=>H.createSnapshot({generatedAt:stamp(start),cards:[card(1,"NM",10)]},{generatedAt:stamp(end),portfolioHistory:[{date:start,totalValue:10}]}),/synchronisés/);
    assert.equal(H.buildOverrides([],[snap([card(1,"NM",10)],start,10)],[{date:start,totalValue:11}]).entries.length,0);
});
test("previous published snapshots protected; only a newer successful same-day publication may replace its file",()=>{
    const dir=fs.mkdtempSync(path.join(os.tmpdir(),"mtg-published-"));
    try{
        const old=snap([card(1,"NM",10)],start,10);
        assert.equal(H.writeSnapshot(old,dir),true);
        assert.equal(H.writeSnapshot({...old,source:"different provenance"},dir),false);
        const newer={...old,generatedAt:start+"T15:00:00Z",totalValue:12,entries:[["1","NM",12]]};
        assert.throws(()=>H.writeSnapshot(newer,dir),/présent et différent/);
        H.writeSnapshot(newer,dir,{allowNewer:true});
        assert.throws(()=>H.writeSnapshot(old,dir,{allowNewer:true}),/présent et différent/);
        assert.equal(H.loadSnapshots(dir)[0].totalValue,12);
        // Later raw simulation no longer controls the published value.
        const raw=[row(1,start,"NM",50)];
        const o=H.generateOverrides(raw,[{date:start,totalValue:12}],{dir,write:false});
        assert.equal(P.price(P.applyPublishedPrices(raw,o)[0],"NM",true),12);
    }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
test("both publisher workflows commit immutable daily records; push only rebuilds derived outputs",()=>{
    const root=path.resolve(__dirname,"../..");
    for(const f of ["daily-pages-update.yml","sync-collection.yml"])assert.match(fs.readFileSync(path.join(root,".github/workflows",f),"utf8"),/git add backend\/data\/published-portfolio-valuations\//);
    const exporter=fs.readFileSync(path.join(root,"backend/exportPortfolioJson.js"),"utf8");
    const block=exporter.slice(exporter.indexOf("async function publishDetailsOnly"),exporter.indexOf("async function main()"));
    assert.match(block,/generateOverrides/);
    assert.match(block,/buildInvestmentAnalysis/);
    assert.doesNotMatch(block,/writeJson\(splitOutputFiles\.(cards|portfolioHistory),/);
    assert.doesNotMatch(block,/readPricingSimulation\(/);
});
test("unpriced published card remains null, and is not filled from a failed newer simulation",()=>{
    const missing=card(2,"NM",null);
    const official=snap([card(1,"NM",10),missing],start,10);
    assert.equal(official.entries.find(x=>x[0]==="2")[2],null);
    const raw=[row(1,start,"NM",10),row(2,start,"NM",99)];
    const fixed=P.applyPublishedPrices(raw,H.buildOverrides(raw,[official],[{date:start,totalValue:10}]));
    assert.equal(P.price(fixed[1],"NM",true),null);
    assert.equal(raw[1].estimatedPrice,99);
});
