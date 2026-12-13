"use strict";
// Independent catalogue price snapshot. Neither portfolio prices nor Turso are
// read/written. The current Pages workflow can treat failures as non-blocking.
const fs=require("node:fs"),path=require("node:path");
const M=require("../frontend/relative-valuation-model");
const root=path.join(__dirname,"..");
const out=path.join(root,"frontend/data/relative-discovery.json");
const positive=v=>Number.isFinite(Number(v))&&Number(v)>0?Number(v):null;
const delay=ms=>new Promise(r=>setTimeout(r,ms));
const day=v=>String(v||"").slice(0,10);
const proxyMap={"foreign white bordered":"Revised","legends italian":"Legends","the dark italian":"The Dark"};
async function getJson(url){
  await delay(500);
  const u=new URL(url);
  if(u.origin!=="https://api.scryfall.com")throw Error("URL Scryfall inattendue");
  const r=await fetch(u,{headers:{"User-Agent":"MTGPortfolioRelativeDiscovery/1.0","Accept":"application/json"},signal:AbortSignal.timeout(30000)});
  if(!r.ok)throw Error("Scryfall HTTP "+r.status+" pour "+u.pathname);
  return r.json();
}
async function fetchSet(code,language,fetchJson=getJson){
  let url="https://api.scryfall.com/cards/search?q="+encodeURIComponent("e:"+code+(language?" lang:"+language:""))+"&unique=prints&include_variations=true"+(language?"&include_multilingual=true":"")+"&order=set";
  const rows=[];
  while(url){
    const data=await fetchJson(url);
    if(!Array.isArray(data.data))throw Error("Réponse Scryfall invalide : "+code);
    rows.push(...data.data);
    url=data.has_more?data.next_page:null;
    if(data.has_more&&!url)throw Error("Pagination incomplète");
  }
  if(!rows.length)throw Error("Catalogue Scryfall vide : "+code);
  return rows;
}
function transition(row,previous,date){
  const p=previous&&previous.priceType==="indicative"&&row.priceType==="indicative"&&
    previous.sourceEdition===row.sourceEdition&&(previous.priceSource||"Scryfall EUR")===(row.priceSource||"Scryfall EUR")&&day(previous.priceDate)<day(date)?previous:null;
  let crossedAt=null;
  if(row.priceType==="indicative"&&row.price>=5){
    if(p&&positive(p.price)&&p.price<5)crossedAt=day(date);
    else if(p&&p.price>=5)crossedAt=p.crossedAt||null;
    else if(previous&&day(previous.priceDate)===day(date)&&previous.priceType===row.priceType&&previous.sourceEdition===row.sourceEdition&&(previous.priceSource||"Scryfall EUR")===(row.priceSource||"Scryfall EUR"))crossedAt=previous.crossedAt||null;
  }
  return {...row,priceDate:day(date),crossedAt};
}
const PRICE_GUIDE="https://downloads.s3.cardmarket.com/productCatalog/priceGuide/price_guide_1.json";
async function marketTrend(){
  const response=await fetch(PRICE_GUIDE,{signal:AbortSignal.timeout(60000)});
  if(!response.ok)throw Error("Price Guide HTTP "+response.status);
  const data=await response.json();
  if(!Array.isArray(data.priceGuides))throw Error("Price Guide incomplet");
  const {getProductId,extractPrice}=require("./pricingEngine/cardmarketLookup");
  const map=new Map(),conflict=new Set();
  for(const p of data.priceGuides){
    const id=getProductId(p),price=positive(extractPrice(p).trend);
    if(!id||!price)continue;
    if(map.has(id)&&map.get(id)!==price)conflict.add(id);
    map.set(id,price);
  }
  for(const id of conflict)map.delete(id);
  return map;
}
function quote(card,trend){
  if(!card||card.nonfoil===false)return {price:null,priceSource:null};
  const market=trend.get(Number(card.cardmarket_id));
  return market?{price:market,priceSource:"Cardmarket Trend"}:{price:positive(card.prices?.eur),priceSource:"Scryfall EUR"};
}
async function build(checklist,previous={rows:[]},getSet=fetchSet,date=new Date().toISOString(),trend=new Map()){
  const base=M.catalogueFallback(checklist), prev=new Map((previous.rows||[]).map(r=>[r.key,r]));
  // The catalogue establishes printing identity (including physical variants).
  // Query each distinct set once; foreign proxies are never relabelled as prices.
  const cache=new Map();
  async function fetch(code,lang){
    const key=code+"|"+(lang||"");
    if(!cache.has(key))cache.set(key,await getSet(code,lang));
    return cache.get(key);
  }
  let result=[]; const warnings=[];
  const existing=new Map((checklist.editions||[]).map(e=>[M.editionKey(e.name),e]));
  const additional=[{name:"Rinascimento",code:"rin",cards:[]}].filter(e=>!existing.has(M.editionKey(e.name))&&!existing.has("renaissance italian"));
  for(const e of [...(checklist.editions||[]),...additional]){
    const edition=e.name,k=M.editionKey(edition);
    if(M.excluded({edition,nomCarte:"x"},true))continue;
    const proxy=proxyMap[k];
    const italian=k==="legends italian"||k==="the dark italian";
    const rin=k==="rinascimento"||k==="renaissance italian";
    // Language-specific fetch for distinct Italian issues. Shared product IDs
    // are not a usable language-specific market price.
    const cards=(base.filter(r=>M.editionKey(r.edition)===k));
    let generic;
    try{generic=proxy||italian?await fetch(e.code,"en"):await fetch(e.code,rin?"it":undefined);}
    catch(err){
      if(!existing.has(k)&&rin&&/HTTP 404/.test(err.message)){
        warnings.push(edition+": aucun catalogue italien distinct retourné ("+err.message+")");continue;
      }
      throw err;
    }
    // Filter the live response too: a Scryfall set query includes special
    // nonfoil printings and may contain explicitly flagged numeric promos.
    const eligible=c=>M.catalogueEligible({...c,edition,nomCarte:c.name});
    generic=generic.filter(eligible);
    const byId=new Map(generic.map(c=>[c.id,c]));
    const englishByNumber=new Map(generic.filter(c=>c.lang==="en").map(c=>[String(c.collector_number),c]));
    let itByNumber=new Map();
    if(italian){
      try{itByNumber=new Map((await fetch(e.code,"it")).filter(c=>c.lang==="it"&&eligible(c)).map(c=>[String(c.collector_number),c]));}
      catch(err){if(!/HTTP 404/.test(err.message))throw err;warnings.push(edition+": prix italien distinct indisponible ; candidats proxy seulement ("+err.message+")");}
    }
    const sourceRows=cards.length?cards:generic.map(c=>({
      key:edition+"|"+c.id,edition,nomCarte:c.name,category:"normal",collectorNumber:String(c.collector_number||""),scryfallId:c.id,language:M.languageHint(edition),variant:"",owned:false
    }));
    if(!sourceRows.length)throw Error("Aucune carte pour "+edition);
    for(const row of sourceRows){
      // Existing custom variants with no verified printing ID stay unpriced.
      const byExactId=byId.get(row.scryfallId);
      const exact=byExactId&&String(byExactId.collector_number)===String(row.collectorNumber)&&M.baseName(byExactId.name)===M.baseName(row.nomCarte)?byExactId:null;
      const english=exact||englishByNumber.get(row.collectorNumber);
      const it=italian?itByNumber.get(row.collectorNumber):null;
      let price=null,priceType="missing",sourceEdition=edition,priceSource=null,productId=null;
      const custom=String(row.key||"").includes("|custom:");
      const itQuote=quote(it,trend);
      if(!custom&&italian&&it&&english&&M.baseName(english.name)===M.baseName(row.nomCarte)&&M.baseName(it.name)===M.baseName(row.nomCarte)&&it.cardmarket_id&&english.cardmarket_id&&it.cardmarket_id!==english.cardmarket_id&&itQuote.price){
        ({price,priceSource}=itQuote);priceType="indicative";productId=Number(it.cardmarket_id)||null;
      }else if(!custom&&proxy){
        // Use only the exact proxy product, never present it as the actual edition.
        const q=quote(english,trend);
        if(exact&&english&&M.baseName(english.name)===M.baseName(row.nomCarte)&&q.price){
          ({price,priceSource}=q);priceType="proxy";sourceEdition=proxy;
        }
      }else if(!custom&&exact&&M.baseName(exact.name)===M.baseName(row.nomCarte)){
        ({price,priceSource}=quote(exact,trend));if(price){priceType="indicative";productId=Number(exact.cardmarket_id)||null;}
      }
      result.push(transition({...row,price,priceType,sourceEdition,priceSource,productId},prev.get(row.key),date));
    }
  }
  if(!result.length)throw Error("Catalogue de découverte vide");
  result=M.rejectSharedVariantPrices(result);
  const products=new Map();
  for(const r of result)if(r.priceType==="indicative"&&r.productId){
    if(!products.has(r.productId))products.set(r.productId,new Set());
    products.get(r.productId).add(M.editionKey(r.edition));
  }
  for(const r of result)if(r.priceType==="indicative"&&r.productId&&products.get(r.productId).size>1){
    r.priceType="proxy";r.sourceEdition="produit partagé entre éditions";r.crossedAt=null;
  }
  return {generatedAt:date,priceSource:"Cardmarket Trend ou Scryfall EUR non-foil (indicatif, sans grade)",rows:result,warnings};
}
async function main(){
  const checklist=JSON.parse(fs.readFileSync(path.join(root,"frontend/data/edition-checklist.json"),"utf8"));
  if(!Array.isArray(checklist.editions)||!checklist.editions.length)throw Error("Catalogue des éditions absent");
  const previous=fs.existsSync(out)?JSON.parse(fs.readFileSync(out,"utf8")):{rows:M.catalogueFallback(checklist)};
  let trend=new Map(),warning=null;
  try{trend=await marketTrend();}catch(err){warning="Price Guide indisponible, fallback EUR Scryfall : "+err.message;}
  const snapshot=await build(checklist,previous,fetchSet,new Date().toISOString(),trend);
  if(warning)snapshot.warnings.push(warning);
  // Static supplement (including verified Mishra's Factory variants), with
  // the project's current manually maintained versionMatches taking precedence.
  const readVersionMatches=file=>{
    if(!fs.existsSync(file))return {};
    const data=JSON.parse(fs.readFileSync(file,"utf8"));
    return data.versionMatches||{};
  };
  snapshot.versionMatches={
    ...readVersionMatches(path.join(root,"frontend/data/relative-variant-map.json")),
    ...readVersionMatches(path.join(root,"backend/edition-checklist-overrides.json"))
  };
  const tmp=out+".tmp";
  fs.writeFileSync(tmp,JSON.stringify(snapshot));
  fs.renameSync(tmp,out);
  console.log(snapshot.rows.length+" impressions de catalogue, "+snapshot.rows.filter(r=>r.crossedAt).length+" franchissements constatés.");
  for(const w of snapshot.warnings)console.warn(w);
}
if(require.main===module)main().catch(err=>{console.error(err.message);process.exitCode=1;});
module.exports={build,transition,fetchSet};
