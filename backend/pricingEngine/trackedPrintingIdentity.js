"use strict";

// Resolve ordinary followed printings independently of their current/stale
// market metadata. The verified variant registry and special foreign pricing
// models retain their existing handling.
const norm = v => String(v ?? "").normalize("NFC").trim().toLowerCase()
  .replace(/’/g, "'").replace(/\s+/g, " ");
const aliases = {
  "unlimited edition":"unlimited", "revised edition":"revised",
  "third edition":"revised", "3rd edition":"revised",
  "4th edition":"fourth edition", "5th edition":"fifth edition",
  "6th edition":"sixth edition", "classic sixth edition":"sixth edition",
  "fallen empire":"fallen empires", "legend":"legends",
  "urzas saga":"urza's saga", "urzas legacy":"urza's legacy", "urzas destiny":"urza's destiny",
  "renaissance italian":"rinascimento", "renaissance italienne":"rinascimento",
  "portal second age":"portal second age",
};
const editionKey = v => aliases[norm(v)] || norm(v);
const codes = {
  "unlimited":"2ed", "arabian nights":"arn", "antiquities":"atq",
  "revised":"3ed","legends":"leg","the dark":"drk","fallen empires":"fem",
  "fourth edition":"4ed","chronicles":"chr","renaissance":"ren","rinascimento":"rin",
  "ice age":"ice","homelands":"hml","alliances":"all","mirage":"mir","visions":"vis",
  "fifth edition":"5ed","weatherlight":"wth","tempest":"tmp","stronghold":"sth",
  "exodus":"exo","portal second age":"p02","portal":"por","unglued":"ugl",
  "urza's saga":"usg","urza's legacy":"ulg","sixth edition":"6ed","urza's destiny":"uds"
};
const languages = {english:"en",french:"fr",german:"de",italian:"it",spanish:"es",
  portuguese:"pt",japanese:"ja",korean:"ko",russian:"ru",chinese:"zhs"};
const langCode = v => languages[norm(v)] || norm(v) || "en";
const setCode = c => codes[editionKey(c.edition)] || null;
const name = c => norm(c.nomCarte || c.nomBase);
const id = v => Number.isSafeInteger(Number(v)) && Number(v)>0 ? Number(v) : null;
const uuid = v => typeof v==="string" && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(v);
function strictApplies(c) {
  const e=editionKey(c.edition);
  return c.priceMode!=="manual" && !String(c.pricingModel||"").includes("fwb") &&
    !/^(?:fwb|fbb|foreign (?:white|black) border(?:ed)?)$/.test(e) &&
    !/^(?:legends|the dark) italian$/.test(e) &&
    !((e==="legends"||e==="the dark")&&langCode(c.langue)==="it");
}
function hasVariant(c) {
  return /\(v\.?\s*\d+\)\s*$/i.test(c.nomCarte||"") || Boolean(c.version || c.variant);
}
function rowIdentity(row, card, images) {
  return {name:row.nomCarte,set:setCode(card),lang:langCode(row.language),
    collectorNumber:String(row.collectorNumber),cardmarketId:id(row.productId),
    scryfallId:row.scryfallId,imageUrl:images.get(row.scryfallId)||null,uri:null,
    proof:"exact_discovery_catalog"};
}
function catalogueIndex(discovery={}, checklist={}) {
  const entries=new Map(), images=new Map(), products=new Map();
  for(const e of checklist.editions||[])for(const c of e.cards||[]){
    if(uuid(c.scryfallId)&&c.imageUrl)images.set(c.scryfallId,c.imageUrl);
  }
  for(const r of discovery.rows||[]){
    if(!r||r.category!=="normal" || !uuid(r.scryfallId) || !r.collectorNumber)continue;
    const k=editionKey(r.edition)+"|"+norm(r.nomCarte);
    if(!entries.has(k))entries.set(k,[]);
    entries.get(k).push(r);
    const p=id(r.productId);
    if(p){if(!products.has(p))products.set(p,new Set());products.get(p).add(k);}
  }
  return {entries,images,products};
}
function fromCatalogue(c, index) {
  if(!setCode(c)||hasVariant(c))return null;
  const k=editionKey(c.edition)+"|"+name(c);
  const rows=index.entries.get(k)||[];
  // A name alone is not enough to distinguish a multi-art printing.
  if(new Set(rows.map(r=>String(r.collectorNumber))).size!==1)return null;
  const valid=rows.filter(r=>r.priceType==="indicative" && editionKey(r.sourceEdition)===editionKey(c.edition) &&
    id(r.productId) && index.products.get(id(r.productId))?.size===1 &&
    !r.variant && !String(r.key||"").includes("|custom:"));
  if(new Set(valid.map(r=>id(r.productId))).size!==1)return null;
  const chosen=valid.find(r=>langCode(r.language)===langCode(c.langue))||valid.find(r=>langCode(r.language)==="en")||valid[0];
  // Rinascimento is the distinct Italian printing, not Renaissance/French.
  if(setCode(c)==="rin"&&langCode(chosen.language)!=="it")return null;
  return rowIdentity(chosen,c,index.images);
}
function fromScryfall(c, results) {
  const code=setCode(c);
  if(!code||hasVariant(c)||!Array.isArray(results))return null;
  const exact=results.filter(r=>r.set===code && norm(r.name)===name(c) &&
    r.nonfoil!==false && r.promo!==true && uuid(r.id) && r.collector_number &&
    (code!=="rin" || r.lang==="it"));
  if(new Set(exact.map(r=>String(r.collector_number))).size!==1)return null;
  const priced=exact.filter(r=>id(r.cardmarket_id));
  if(new Set(priced.map(r=>id(r.cardmarket_id))).size!==1)return null;
  const market=priced.find(r=>r.lang===langCode(c.langue))||priced.find(r=>r.lang==="en")||priced[0];
  const display=exact.find(r=>r.lang===langCode(c.langue))||market;
  return {name:display.name,set:code,lang:display.lang,collectorNumber:String(display.collector_number),
    cardmarketId:id(market.cardmarket_id),scryfallId:display.id,
    imageUrl:display.image_uris?.normal||display.image_uris?.large||null,
    uri:display.scryfall_uri||null,proof:"exact_scryfall_set_name"};
}
function validProof(c) {
  const p=c.exactPrintingIdentity;
  return Boolean(strictApplies(c)&&setCode(c)&&!hasVariant(c)&&p&&
    ["exact_discovery_catalog","exact_scryfall_set_name"].includes(p.proof)&&
    p.set===setCode(c)&&norm(p.name)===name(c)&&id(p.cardmarketId)&&
    id(c.cardmarketId)===id(p.cardmarketId)&&uuid(p.scryfallId)&&p.scryfallId===c.scryfallId&&
    c.resolvedSet===p.set && norm(c.resolvedName)===name(c) && String(p.collectorNumber||"") &&
    (p.set!=="rin"||p.lang==="it"));
}
const quoteFields=["trendPrice","lowPrice","avgPrice","avg1","avg7","avg30","priceUpdatedAt",
  "verifiedPriceProductId","priceUsd","priceEur","prixEtat","marketAnchorPrice"];
function clearQuote(c) {
  const n={...c};for(const f of quoteFields)delete n[f];return n;
}
function clearIdentity(c, reason="exact_printing_not_found") {
  const n=clearQuote(c);
  for(const f of ["cardmarketId","idProduct","scryfallId","scryfallUri","imageUrl",
    "resolvedName","resolvedSet","resolvedLang","resolvedCollectorNumber","exactPrintingIdentity"]) delete n[f];
  return {...n,resolveStatus:reason,resolvedAt:new Date().toISOString()};
}
function assignIdentity(c,p) {
  // A cache without a verified proof is not allowed to supply a market quote.
  const n=validProof(c)&&Number(c.cardmarketId)===p.cardmarketId?{...c}:clearQuote(c);
  // Remove a stale legacy alternate ID as well.
  delete n.idProduct;
  return {...n,cardmarketId:p.cardmarketId,scryfallId:p.scryfallId,
    scryfallUri:p.uri||null,imageUrl:p.imageUrl||null,resolvedName:p.name,resolvedSet:p.set,
    resolvedLang:p.lang,resolvedCollectorNumber:p.collectorNumber,resolveStatus:"resolved_exact",
    resolvedAt:new Date().toISOString(),exactPrintingIdentity:{...p}};
}
module.exports={strictApplies,setCode,editionKey,hasVariant,langCode,catalogueIndex,
  fromCatalogue,fromScryfall,validProof,assignIdentity,clearIdentity};
