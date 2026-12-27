"use strict";
// One-time deterministic selection from a frozen watchlist snapshot; never run from daily workflow.
const crypto=require("node:crypto");
const {stockKey}=require("../marketStockStore");
const bands=[{id:"5–20 €",lo:5,hi:20},{id:"20–50 €",lo:20,hi:50},{id:"50–100 €",lo:50,hi:100},{id:"100–250 €",lo:100,hi:250},{id:"250 € et plus",lo:250,hi:Infinity}];
const norm=s=>String(s||"").trim().toLowerCase();
const allowed=new Set(["unlimited","arabian nights","antiquities","revised","legends","the dark","foreign black bordered","foreign white bordered","fallen empires","fourth edition","ice age","chronicles","homelands","renaissance","alliances","mirage","visions","fifth edition","weatherlight","tempest","stronghold","exodus","unglued","urza's saga","urza's legacy","urza's destiny","sixth edition","legends italian","the dark italian","renaissance italian"]);
const power=new Set(["black lotus","ancestral recall","time walk","timetwister","mox pearl","mox sapphire","mox jet","mox ruby","mox emerald"]);
function buildPanel(watchlist,startDate){
  const valid=(watchlist.watchlistCards||[]).filter(r=>r.isActive!==0&&r.nomCarte&&r.edition&&r.langue&&allowed.has(norm(r.edition))&&
    !power.has(norm(r.nomCarte))&&r.marketReferenceType==="same_printing_market"&&r.usesExternalReference!==true&&r.cardmarketId&&Number(r.trendPrice)>=5&&
    !/\(v\.?\s*\d+\)\s*$/i.test(r.nomCarte)); // avoid variant identity changes in the anchor panel
  const byProduct=new Map(),byPrinting=new Map();
  for(const r of watchlist.watchlistCards||[]){
    if(r.isActive===0||!r.cardmarketId||!r.nomCarte||!r.edition||r.marketReferenceType!=="same_printing_market"||r.usesExternalReference===true)continue;
    const k=stockKey(r),id=String(r.cardmarketId);
    if(!byProduct.has(id))byProduct.set(id,new Set());byProduct.get(id).add(k);
  }
  for(const r of valid){const k=stockKey(r);if(!byPrinting.has(k))byPrinting.set(k,[]);byPrinting.get(k).push(r);}
  const rows=[];
  for(const [key,g] of byPrinting){
    if(new Set(g.map(r=>String(r.cardmarketId))).size!==1||byProduct.get(String(g[0].cardmarketId)).size!==1)continue;
    const r=[...g].sort((a,b)=>Number(norm(b.langue)==="english")-Number(norm(a.langue)==="english")||norm(a.langue).localeCompare(norm(b.langue)))[0];
    const hash=crypto.createHash("sha256").update("stock-panel-v1:"+key).digest("hex");
    rows.push({nomCarte:r.nomCarte,edition:r.edition,langue:r.langue,price:Number(r.trendPrice),hash});
  }
  const cards=[],names=new Set(),counts=new Map();
  for(const band of bands){
    const pool=rows.filter(r=>r.price>=band.lo&&r.price<band.hi);
    for(let i=0;i<6;i++){
      const options=pool.filter(r=>!names.has(norm(r.nomCarte)));
      options.sort((a,b)=>(counts.get(norm(a.edition))||0)-(counts.get(norm(b.edition))||0)||a.hash.localeCompare(b.hash));
      const r=options[0];if(!r)break;
      names.add(norm(r.nomCarte));counts.set(norm(r.edition),(counts.get(norm(r.edition))||0)+1);
      cards.push({nomCarte:r.nomCarte,edition:r.edition,langue:r.langue,band:band.id});
    }
  }
  return {version:1,startDate,snapshotDate:watchlist.generatedAt?.slice(0,10)||null,method:"Échantillon fixe, tirage déterministe stratifié par prix Trend du dernier export, diversification des éditions, un nom par carte. Non représentatif du marché entier.",cards};
}
module.exports={buildPanel};
if(require.main===module){
  const fs=require("node:fs"),[input,output,date]=process.argv.slice(2);
  if(!input||!output||!date)throw Error("Usage : node buildStockReferencePanel.js watchlist.json panel.json YYYY-MM-DD");
  if(fs.existsSync(output))throw Error("Panel existant : ne pas le renouveler automatiquement.");
  fs.writeFileSync(output,JSON.stringify(buildPanel(JSON.parse(fs.readFileSync(input,"utf8")),date),null,2)+"\n");
}
