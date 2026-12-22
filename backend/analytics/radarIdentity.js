"use strict";
const {inspectVariant}=require("../pricingEngine/variantIdentity");
const isVariant=r=>/\(V\.?\s*\d+\)\s*$/i.test(r.nomCarte||"")||/^\(?V\.?\s*\d+\)?$/i.test(r.version||r.variant||"");
const same=(a,b)=>a!=null&&b!=null&&String(a)===String(b);
function exactVariant(row,candidates){
  if(!isVariant(row))return null;
  const match=inspectVariant(row);
  if(match.status!=="verified")return {card:null,productId:null,verified:false};
  const id=match.entry.cardmarketId;
  // Product identity, not alphabetical collector ordering or first illustration.
  const cards=candidates.filter(c=>same(c.identifiers?.mcmId,id));
  const card=cards.find(c=>same(c.identifiers?.scryfallId,match.printing.id))||
    cards.find(c=>String(c.language||"").toLowerCase()===String(row.langue||"").toLowerCase())||
    cards.find(c=>String(c.language||"").toLowerCase()==="english")||cards[0]||null;
  return {card,productId:String(id),verified:true,collectorNumber:match.entry.collectorNumber};
}
function reconcile(entry,mapping,date,row){
  const old=entry.mapping||{}, out={...mapping,radarIdentityVersion:2};
  for(const [source,fields] of [["tcg",["mtgjsonUuid","tcgplayerProductId"]],["cardmarket",["cardmarketProductId"]]]){
    const cutoff=source+"ValidFrom";
    const existed=(entry[source]||[]).length>0;
    const changed=fields.some(f=>!same(old[f],out[f]))||
      (isVariant(row)&&source==="cardmarket"&&old.mtgjsonUuid!=null&&out.mtgjsonUuid!=null&&!same(old.mtgjsonUuid,out.mtgjsonUuid));
    // On identity changes discard the unverified earlier points from radar use.
    // Turso retains old rows; only the mapping validity boundary is persisted.
    if(existed&&changed)out[cutoff]=date;
    else if(old[cutoff])out[cutoff]=old[cutoff];
    if(source==="cardmarket"&&(changed||!out.cardmarketProductId))entry.cardmarketCurrent=null;
  }
  entry.mapping=out;
  return safeEntry(row,entry);
}
function safeEntry(row,entry={}){
  const m=entry.mapping||{}, copy={...entry};
  const v=isVariant(row);
  const match=v?inspectVariant(row):null;
  const border=/^(foreign (white|black) border(ed)?|fwb|fbb)$/i.test(String(row.edition||"").trim());
  const borderProof=border&&m.variantProof==="exact-cm-catalogue"&&m.variantVerified===true;
  const verified=!v||(m.radarIdentityVersion===2&&(
    (match.status==="verified"&&same(match.entry.cardmarketId,m.cardmarketProductId))||borderProof));

  copy.tcg=verified&&!borderProof&&m.mtgjsonUuid&&m.tcgplayerProductId?(entry.tcg||[]).filter(p=>!m.tcgValidFrom||p.date>=m.tcgValidFrom):[];
  copy.cardmarket=verified&&m.cardmarketProductId?(entry.cardmarket||[]).filter(p=>!m.cardmarketValidFrom||p.date>=m.cardmarketValidFrom):[];
  if(!verified||!m.cardmarketProductId)copy.cardmarketCurrent=null;
  return copy;
}
module.exports={isVariant,exactVariant,reconcile,safeEntry};
