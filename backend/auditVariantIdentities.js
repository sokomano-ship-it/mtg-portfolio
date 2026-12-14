"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { inspectVariant, identityChanged, registry } = require("./pricingEngine/variantIdentity");

function auditRows(cards, tracked = []) {
  const summary = {verified:0, correct:0, mismatch:0, unverified:0, languageFallback:0, excluded:0};
  const issues=[], groups=new Map();
  for (const [source, items] of [["collection",cards], ["suivi",tracked]]) for (const card of items) {
    const result = inspectVariant(card);
    if (result.status==="excluded") { summary.excluded++; continue; }
    if (result.status==="ordinary" || result.status==="outside_scope") continue;
    const info={source,id:card.id,key:result.key,language:card.langue || card.language,currentCardmarketId:card.cardmarketId || card.idProduct || null};
    if(result.status==="unverified"){
      summary.unverified++;
      issues.push({...info,reason:result.reason});
    } else {
      summary.verified++;
      if(identityChanged(card,result)) {
        summary.mismatch++;
        issues.push({...info,reason:"identity_mismatch",expectedCardmarketId:result.entry.cardmarketId,expectedScryfallId:result.printing.id,collector:result.printing.collectorNumber});
      } else summary.correct++;
      if(result.imageLanguageFallback)summary.languageFallback++;
    }
    if(info.currentCardmarketId) {
      const groupKey=result.key.split("|").slice(0,2).join("|")+"|"+info.currentCardmarketId;
      if(!groups.has(groupKey))groups.set(groupKey,new Set());
      groups.get(groupKey).add(result.key.split("|").at(-1));
    }
  }
  const collisions=[...groups].filter(([,versions])=>versions.size>1).map(([key,versions])=>({key,versions:[...versions].sort()}));
  return {registry:{catalogueDate:registry.catalogueDate,priceGuideDate:registry.priceGuideDate,mapped:Object.values(registry.entries).filter(e=>e.cardmarketId).length},summary,collisions,issues};
}
function main() {
  const root=path.join(__dirname,"..");
  const read=file=>JSON.parse(fs.readFileSync(file,"utf8"));
  let cards,tracked;
  if(process.argv.includes("--watchlist")){
    cards=read(path.join(root,"frontend/data/watchlist.json")).watchlistCards;
    tracked=[];
  } else {
    // No write access to SQLite. Uses the same DB_PATH as database.js.
    const { DatabaseSync } = require("node:sqlite");
    const db=new DatabaseSync(process.env.DB_PATH || path.join(root,"database/portfolio.db"),{readOnly:true});
    try {cards=db.prepare("SELECT * FROM cards").all();} finally {db.close();}
    const file=path.join(root,"backend/data/trackedMarketCards.json");
    tracked=fs.existsSync(file)?read(file):[];
  }
  const report=auditRows(cards,tracked);
  console.log(JSON.stringify(report,null,2));
  if(report.collisions.length || report.issues.length) {
    console.warn("AUDIT VARIANTES : "+report.issues.length+" ligne(s) à vérifier, "+report.collisions.length+" groupe(s) avec un ID partagé. Aucune substitution automatique.");
  }
}
if(require.main===module)main();
module.exports={auditRows};
