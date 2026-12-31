"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { buildDetailObservationIndex } = require("../cardDetailObservations");
const { calculateBayesianConfidence } = require("../pricingEngine/bayesianEngine");
const card = {nomCarte:"Rukh Egg (V.2)",edition:"Arabian Nights",langue:"English"};
const p = (date,price,condition="NM",other={})=>({...card,observationDate:date,observedMinPrice:price,condition,...other});
const s = (date,count,other={})=>({...card,observationDate:date,availableCount:count,...other});
test("real price dates belong to the same printing and language; exclude automatic forfait",()=>{
    const index = buildDetailObservationIndex([
        p("2026-09-02",44.5),p("2026-10-02",39),p("2026-10-02",40),
        p("2026-10-02",29.9,"EX"),p("2026-12-01",50,"NM",{langue:"French"}),
        p("2026-12-02",50,"NM",{nomCarte:"Rukh Egg (V.1)"}),
        p("2026-12-03",50,"NM",{edition:"Chronicles"}),
        p("2026-12-04",.02,"NM",{source:"Forfait initialisation 0.02 EUR"}),
        p("2026-11-31",50),p("2026-12-05",0)
    ],[]);
    assert.deepEqual(index.forCard(card).priceObservations,{
        days:2,lastDate:"2026-10-02",
        latestByCondition:{NM:{date:"2026-10-02",price:39},EX:{date:"2026-10-02",price:29.9}}
    });
});
test("actual stock uses printing identity across languages, preserves zero and refuses conflicts",()=>{
    const index=buildDetailObservationIndex([],[
        s("2026-12-08",98),s("2026-12-23",0,{langue:"French"}),
        s("2026-12-25",261,{nomCarte:"Rukh Egg (V.1)"}),
        s("2026-12-24",1),s("2026-12-24",2),
        s("2026-12-25",null)
    ]);
    assert.deepEqual(index.forCard(card).stockHistory,[{date:"2026-12-08",availableCount:98},{date:"2026-12-23",availableCount:0}]);
    assert.deepEqual(index.forCard({...card,langue:"Italian"}).stockHistory,index.forCard(card).stockHistory);
    assert.deepEqual(index.forCard({...card,edition:"Chronicles"}).stockHistory,[]);
    const a={nomCarte:"Serendib Efreet",edition:"FWB",langue:"French"};
    const b={...a,edition:"Revised",langue:"English"};
    assert.deepEqual(buildDetailObservationIndex([],[
        {...a,availableCount:10,observationDate:"2026-12-08"},{...b,availableCount:100,observationDate:"2026-12-08"}
    ]).forCard({...a,edition:"Foreign White Bordered"}).stockHistory,[{date:"2026-12-08",availableCount:10}]);
});
test("unavailable source differs from no actual observations",()=>{
    assert.deepEqual(buildDetailObservationIndex(null,null).forCard(card),{priceObservations:null,stockHistory:null});
    assert.deepEqual(buildDetailObservationIndex([],[]).forCard(card),{priceObservations:{days:0,lastDate:null,latestByCondition:{}},stockHistory:[]});
});
test("confidence caps are not statistical probabilities, six days are necessary but not sufficient",()=>{
    const saturated={hasAnchor:true,cardObservationRows:100,editionObservationRows:100,languageObservationRows:100,globalObservationRows:1000,usesExternalReference:true,referenceFound:true};
    assert.deepEqual([0,1,2,3,4,5,6].map(cardObservationDays=>calculateBayesianConfidence({...saturated,cardObservationDays})),[45,60,70,80,80,80,95]);
    assert.equal(calculateBayesianConfidence({...saturated,cardObservationDays:6,usesExternalReference:false}),93);
    assert.ok(calculateBayesianConfidence({cardObservationDays:6,cardObservationRows:6})<95);
});
const source=fs.readFileSync(path.join(__dirname,"../../frontend/script.js"),"utf8");
const html=fs.readFileSync(path.join(__dirname,"../../frontend/index.html"),"utf8");
const css=fs.readFileSync(path.join(__dirname,"../../frontend/style.css"),"utf8");
const chartCode=source.slice(source.indexOf("function getInvestmentChartPeriodStartDate("),source.indexOf("function renderTopMovers("));
function fixture(detail,period="all"){
    const note={}, ctx=vm.createContext({
        activeInvestmentDetail:detail,selectedInvestmentCardId:1,investmentChart:null,investmentChartPeriod:period,
        MODEL_START_DATE:"2026-09-13",console,
        shiftIsoDate:(date,delta)=>new Date(Date.parse(date)+delta*86400000).toISOString().slice(0,10),
        formatEuro:v=>v+" €",
        document:{getElementById:id=>id==="investment-chart-note"?note:{}},
        Chart:function(ctx,config){this.config=config;this.destroy=()=>{}}
    });
    vm.runInContext(chartCode,ctx);
    return {note,ctx,run:code=>vm.runInContext(code,ctx)};
}
test("chart has stock crosses at the exact dates, on a separate scale, even with zero and no price that day",()=>{
    const detail={card:{etat:"EX",buyTargetByCondition:{NM:100}},history:[
        {date:"2026-12-01",trendPrice:80},{date:"2026-12-31",trendPrice:90}
    ],stockHistory:[{date:"2026-12-08",availableCount:78},{date:"2026-12-23",availableCount:0}]};
    const f=fixture(detail,"1m");
    f.run("renderInvestmentChart(1)");
    const config=f.run("investmentChart.config");
    const stock=config.data.datasets.find(x=>x.yAxisID==="yStock");
    assert.equal(stock.pointStyle,"crossRot");assert.equal(stock.showLine,false);
    assert.equal(stock.data.length,2);
    assert.equal(stock.data[0].x,Date.parse("2026-12-08"));assert.equal(stock.data[1].y,0);
    assert.equal(config.options.scales.yStock.position,"right");
    assert.equal(config.options.scales.yStock.beginAtZero,true);
    assert.ok(!config.data.datasets.some(d=>d.label.startsWith("Cible actuelle"))); // no NM target labelled EX
    assert.match(config.options.plugins.tooltip.callbacks.label({dataset:stock,parsed:{y:0}}),/0 ex\./);
    assert.match(f.note.textContent,/× orange/);
});
test("long price history downsampling never discards real stock points",()=>{
    const detail={card:{},history:Array.from({length:400},(_,i)=>({date:new Date(Date.parse("2026-09-13")+i*86400000).toISOString().slice(0,10),trendPrice:1})),
        stockHistory:[{date:"2026-09-15",availableCount:2},{date:"2026-09-16",availableCount:3}]};
    const f=fixture(detail);
    const data=f.run('investmentChartData(activeInvestmentDetail,"all")');
    assert.ok(data.rows.length<400);
    assert.equal(data.stocks.length,2);
    assert.ok(data.dates.includes("2026-09-15"));
    const shorter=f.run('investmentChartData(activeInvestmentDetail,"1m")');
    assert.equal(shorter.stocks.length,0);
});
test("sticky close in shared tabs, independent period buttons, and old investment score removed",()=>{
    assert.match(html,/<button[^>]+class="investment-drawer-close"[^>]+>× Fermer<\/button>/);
    assert.match(css,/#investment-panel-chart \.portfolio-period-top\s*\{\s*position: static/);
    assert.doesNotMatch(source,/function calculateInvestmentScore\(/);
    assert.match(source,/Dernière saisie prix/);
});
