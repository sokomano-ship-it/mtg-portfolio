"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const vm=require("node:vm");
const model=require("../../frontend/portfolio-performance");
const card=(id,price,more={})=>({id,nomCarte:"Volcanic Island",edition:"Revised",langue:"English",etat:"NM",categorie:"A",estimatedPrice:price,...more});
const snapshot=(id,date,amount)=>({cardId:id,date,estimatedByCondition:{NM:amount}});
const older="2026-12-26",today="2026-12-27";
function fixture({cards,rows,changes,oldTotal,newTotal}){
    const history=[{date:older,totalValue:oldTotal},{date:today,totalValue:newTotal,collectionChanges:changes}];
    const index=model.buildIndex(rows);
    return {cards,index,history,startDate:older,endDate:today,totalBefore:oldTotal,totalAfter:newTotal};
}
test("exact same portfolio: change, percent and contribution net are reconciled",()=>{
    const result=model.calculate(fixture({cards:[card(1,80),card(2,120)],rows:[snapshot(1,older,100),snapshot(2,older,110)],oldTotal:210,newTotal:200}));
    assert.equal(result.change,-10);assert.equal(result.performance,-4.76);
    assert.equal(result.gains,10);assert.equal(result.losses,-20);
    assert.equal(result.residual,0);assert.equal(result.comparableCards,2);
});
test("when published total differs from contribution sum, do not report an unexplained loss as constant performance",()=>{
    const result=model.calculate(fixture({cards:[card(1,100)],rows:[snapshot(1,older,120)],oldTotal:110,newTotal:100}));
    assert.equal(result.reason,"unreconciled");assert.equal(result.residual,10);assert.equal(result.change,null);assert.equal(result.performance,null);
    assert.equal(result.net,-20);
});
test("no older price substitution for exact comparison",()=>{
    const result=model.calculate(fixture({cards:[card(1,100),card(2,50)],rows:[snapshot(1,"2026-12-25",120),snapshot(2,older,55)],oldTotal:175,newTotal:150}));
    assert.equal(result.comparableCards,1);assert.equal(result.missingCards,1);assert.equal(result.performance,null);
});
test("portfolio entries and exits excluded; moving a card between categories treated as entry",()=>{
    const added=card(2,50);
    const removed=card(3,60);
    const moved=card(4,40,{categorie:"A",fromCategory:"B"});
    const options=fixture({cards:[card(1,100),added,moved],rows:[snapshot(1,older,110),snapshot(4,older,30)],changes:{added:[added],removed:[removed],moved:[moved]},oldTotal:200,newTotal:190});
    const result=model.calculate(options);
    assert.equal(result.change,0);assert.equal(result.entered,1);assert.equal(result.exited,1);
    const category=model.calculate({...options,select:c=>c.categorie==="A",totalBefore:170,totalAfter:190});
    assert.equal(category.entered,2);assert.equal(category.change,-10);
});
test("all 16 periods; same lot contains only exact comparable copies, added cards not counted",()=>{
    const cards=[card(1,30),card(2,30),card(3,30),card(4,25,{version:"V.2"})];
    const options=fixture({cards,rows:[snapshot(1,older,20),snapshot(2,older,10),snapshot(4,older,40)],changes:{added:[cards[2]]},oldTotal:70,newTotal:115});
    const lots=model.investmentLots(cards,options.history,options.index,"2026-09-13");
    assert.equal(lots.length,2);
    const main=lots[0];assert.equal(main.quantity,3);assert.equal(main.lotValue,90);
    assert.equal(main.periods["1d"].comparableCards,2);
    assert.equal(main.periods["1d"].change,30);
    assert.equal(main.periods["1d"].performance,100);
    assert.equal(main.periods["7d"],null);assert.equal(main.periods["1825d"],null);
    assert.equal(model.horizons.length,16);
});
const source=fs.readFileSync(path.join(__dirname,"../../frontend/script.js"),"utf8");
test("investment rankings use lot euros, percentage uses matched historical value, old export is not silently multiplied",()=>{
    const snippet=source.slice(source.indexOf("function getInvestmentPeriodChange("),source.indexOf("function setInvestmentSummaryValue("));
    const ctx=vm.createContext({hasInvestmentPerformanceValue:v=>v!==null&&v!==undefined&&Number.isFinite(Number(v)),investmentVariationSortMode:"eur"});
    vm.runInContext(snippet,ctx);
    const rows=[
        {id:1,quantity:3,lotValue:120,change7d:30,previousValue7d:90,currentValue7d:120,comparableCards7d:3},
        {id:2,quantity:1,lotValue:100,change7d:20,previousValue7d:80,currentValue7d:100,comparableCards7d:1},
        {id:3,quantity:3,lotValue:150,price7d:30,perf7d:66.7}
    ];
    ctx.rows=rows;
    const summary=vm.runInContext('calculateInvestmentSummary(rows,"7d")',ctx);
    assert.equal(summary.periodChange,50);assert.equal(summary.comparableCards,4);assert.equal(summary.totalCards,7);
    assert.equal(summary.topContributions[0].card.id,1);
    assert.equal(summary.rowsWithHistoryCount,2);
});
test("table contains all selectable periods and no link/confidence columns",()=>{
    const html=fs.readFileSync(path.join(__dirname,"../../frontend/index.html"),"utf8");
    const table=html.slice(html.indexOf("id=\"investment-display-controls\""),html.indexOf("id=\"investment-analysis-body\""));
    for(const {period,label} of model.horizons){
        assert.ok(table.includes('data-investment-choice="'+period+'"'));
        assert.ok(table.includes('data-investment-period="perf'+period+'">'+label));
    }
    assert.ok(!table.includes('data-sort="confidence"'));assert.ok(!table.includes("<th>Lien</th>"));
    assert.ok(source.includes('tbody.innerHTML = displayedRows.map(card =>'));
});
test("push deployment never reruns price valuation on the stale simulation",()=>{
    const workflow=fs.readFileSync(path.join(__dirname,"../../.github/workflows/daily-pages-update.yml"),"utf8");
    assert.match(workflow,/if: github.event_name == 'push'\s+run: node backend\/exportPortfolioJson.js --published-details-only/);
});
