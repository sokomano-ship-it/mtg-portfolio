"use strict";

// The user's existing checklist maps Cardmarket V.n to Scryfall collector
// numbers (letter order is NOT necessarily version order). Registry entries
// are exact Scryfall printings, checked against the official CM catalogue.
// Nothing here changes the price or the pricing model.
const registry = require("../data/verifiedVariantIdentities.json");
const norm = value => String(value || "").trim().normalize("NFC").toLowerCase().replace(/’/g, "'");
const strip = name => String(name || "").replace(/\s*\(V\.?\s*\d+\)\s*$/i, "").trim();
const version = value => {
  const m = String(value || "").trim().match(/^\(?V\.?\s*(\d+)\)?$/i);
  return m ? "V." + Number(m[1]) : null;
};
const aliases = {
  "unlimited edition":"unlimited", "revised edition":"revised", "3rd edition":"revised",
  "4th edition":"fourth edition", "5th edition":"fifth edition", "6th edition":"sixth edition",
  "classic sixth edition":"sixth edition", "fallen empire":"fallen empires",
  "urzas saga":"urza's saga", "urzas legacy":"urza's legacy", "urzas destiny":"urza's destiny"
};
const editionKey = value => aliases[norm(value)] || norm(value);
const langMap={english:"en",french:"fr",german:"de",italian:"it",spanish:"es",portuguese:"pt",japanese:"ja"};
const protectedEdition = card => {
  const e = norm(card.edition);
  return /^(foreign (white|black) border(ed)?|fwb|fbb)$/.test(e) ||
    /italian|rinascimento|renaissance/.test(e) ||
    (["legends","the dark","legend"].includes(e) && ["italian","it"].includes(norm(card.langue || card.language))) ||
    card.priceMode === "manual" || String(card.pricingModel || "").includes("fwb");
};
const key = (edition, name, v) => [editionKey(edition),norm(strip(name)),norm(v)].join("|");
const rows = new Map(Object.entries(registry.entries).map(([k,v]) => {
  const [edition,name,ver] = k.split("|"); return [key(edition,name,ver),v];
}));
const inScope = new Set(registry.scope.map(editionKey));

function inspectVariant(card) {
  if (!card || protectedEdition(card)) return {status:"excluded"};
  const e = editionKey(card.edition);
  const name = strip(card.nomBase || card.nomCarte);
  const namedVersion = version(String(card.nomCarte || "").match(/\((V\.?\s*\d+)\)\s*$/i)?.[1]);
  const explicitVersion = version(card.version || card.variant);
  const v = explicitVersion || namedVersion;
  if (!v) return {status:"ordinary"};
  const k = key(e,name,v);
  if (!inScope.has(e)) return {status:"outside_scope",key:k};
  if (namedVersion && explicitVersion && namedVersion !== explicitVersion)
    return {status:"unverified",key:k,reason:"version_name_conflict"};
  const entry = rows.get(k);
  if (!entry || !entry.cardmarketId || !entry.printings?.en)
    return {status:"unverified",key:k,reason:entry?.reason || "missing_verified_mapping"};
  const requested = langMap[norm(card.langue || card.language)] || norm(card.langue || card.language || "English");
  // Prefer the exact localized printing; English is an explicit image-only
  // fallback for variants lacking a verified localized Scryfall object.
  const printing = entry.printings[requested] || entry.printings.en;
  return {status:"verified",key:k,entry,printing,requestedLanguage:requested,
    displayLanguage:printing.lang, imageLanguageFallback:printing.lang!==requested};
}

function metadata(match) {
  const p=match.printing;
  return {scryfallId:p.id, imageUrl:p.imageUrl || null,
    priceUsd:p.priceUsd ?? null, priceEur:p.priceEur ?? null,
    cardmarketId:match.entry.cardmarketId};
}
function identityChanged(card, match) {
  if(match.status!=="verified")return false;
  const m=metadata(match);
  return Number(card.cardmarketId || card.idProduct || 0)!==m.cardmarketId ||
    card.scryfallId!==m.scryfallId || card.imageUrl!==m.imageUrl;
}
function trackedIdentity(card, match) {
  if(match.status!=="verified")return card;
  const m=metadata(match), p=match.printing;
  const previousId=Number(card.cardmarketId || card.idProduct || 0);
  const changed=previousId!==m.cardmarketId;
  const {priceUsd, priceEur, ...identity}=m;
  const out={...card,...identity,scryfallUri:p.uri, resolvedName:p.name,
    resolvedSet:p.set,resolvedLang:p.lang,resolveStatus:"resolved",
    resolvedCollectorNumber:p.collectorNumber};
  // Don't relabel a cached price from another product with the new identity.
  // The daily updater will populate the unmodified official quote.
  if(changed) for(const f of ["trendPrice","lowPrice","avgPrice","avg1","avg7","avg30","priceUpdatedAt","verifiedPriceProductId","priceEur","priceUsd"]) delete out[f];
  return out;
}
function exactPrice(card, byId) {
  const match=inspectVariant(card);
  if(match.status==="verified")return {handled:true,match,price:byId.get(match.entry.cardmarketId)||null};
  if(match.status==="unverified")return {handled:true,match,price:null};
  return {handled:false,match,price:null};
}
function describe(card, match) {
  return [card.nomCarte,card.edition,card.langue,match.key||""].filter(Boolean).join(" | ");
}

module.exports={inspectVariant,metadata,trackedIdentity,identityChanged,exactPrice,describe,protectedEdition,registry};
