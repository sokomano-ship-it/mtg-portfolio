"use strict";

// The English product is a price *index*, not the price of the Italian card.
// This module is intentionally independent from FWB/Revised and every other
// pricing model. No constant English-to-Italian discount is assumed.
const { CONDITIONS, DEFAULT_GLOBAL_RATIOS } = require("./bayesianEngine");

const norm = value => String(value ?? "").trim().toLowerCase()
  .normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[’‘]/g, "'").replace(/\s+/g, " ");
const italian = language => ["italian", "italien", "it", "italiano"].includes(norm(language));
const english = language => ["english", "anglais", "en"].includes(norm(language));
const num = value => Number.isFinite(Number(value)) && Number(value) > 0 ? Number(value) : null;
const round = (value, places=2) => Number(value.toFixed(places));
const dateOnly = value => {
  const d = String(value || "").slice(0,10);
  return /^\d{4}-\d{2}-\d{2}$/.test(d) && Number.isFinite(Date.parse(d)) && new Date(d).toISOString().slice(0,10) === d ? d : null;
};
const days = (later, earlier) => (Date.parse(later)-Date.parse(earlier))/86400000;
const nameOf = c => norm(c.nomCarte || c.nomBase || c.name);
const versionOf = c => norm(c.version || /\(v\.?\s*(\d+)\)\s*$/i.exec(c.nomCarte || "")?.[0] || "")
  .replace(/[().\s]/g, "");
const sameName = (a,b) => nameOf(a).replace(/\s*\(v\.?\s*\d+\)$/i,"") === nameOf(b).replace(/\s*\(v\.?\s*\d+\)$/i,"") && versionOf(a) === versionOf(b);

function italianParent(card) {
  const edition = norm(card.edition);
  if (edition === "legends italian" || (edition === "legends" && italian(card.langue))) return "Legends";
  if (edition === "the dark italian" || (edition === "the dark" && italian(card.langue))) return "The Dark";
  return null;
}

function italianReferenceRule(card) {
  const parent = italianParent(card);
  if (!parent) return null;
  return {
    nomCarte: card.nomBase || card.nomCarte, displayEdition: card.edition, displayLanguage: card.langue,
    referenceName: card.nomBase || card.nomCarte, referenceEdition: parent, referenceLanguage: "English",
    referenceVersion: card.version || null, pricingModel: "edition_ratio",
    marketReferenceType: "same_card_different_printing_proxy", marketReferenceRole: "evolution_only",
    automaticRule: "italian_to_english_evolution_only"
  };
}

function referenceIdentity(card) {
  return JSON.stringify([nameOf(card).replace(/\s*\(v\.?\s*\d+\)$/i,""), norm(italianParent(card)), versionOf(card)]);
}

function isExactReference(card, row) {
  return row && norm(row.edition) === norm(italianParent(card)) && english(row.langue) && sameName(card,row);
}

function anchor(row) {
  if (!row || ["not_found", "error", "ambiguous"].includes(norm(row.resolveStatus))) return null;
  return num(row.trendPrice) || num(row.avg30) || num(row.avg7) || num(row.avg1);
}

function median(values) {
  const ordered = [...values].sort((a,b)=>a-b);
  const n = ordered.length;
  return n ? (ordered[Math.floor((n-1)/2)] + ordered[Math.ceil((n-1)/2)])/2 : null;
}

function weight(today,date) {
  const age = days(today,date);
  return age <= 30 ? 1 : age <= 90 ? .8 : age <= 180 ? .6 : age <= 365 ? .4 : .2;
}

function average(rows, today, field) {
  const total = rows.reduce((sum,r)=>sum+weight(today,r.date)*r[field],0);
  const w = rows.reduce((sum,r)=>sum+weight(today,r.date),0);
  return w ? total/w : null;
}

function trainItalianModel(card, { observations=[], references=[], history=[], previousModel=null, today }={}) {
  const parent = italianParent(card);
  if (!parent) return null;
  today = dateOnly(today) || new Date().toISOString().slice(0,10);
  const identity = referenceIdentity(card);

  // A stored reference is accepted only if this exact Italian card created it
  // with this model. Never adopt an anchor from the previous generic model.
  const points = new Map();
  for (const row of history) {
    const date = dateOnly(row.date), value = num(row.anchor);
    if (date && date <= today && value && isExactReference(card,row)) {
      if (!points.has(date)) points.set(date,[]);
      points.get(date).push(value);
    }
  }
  const daily = new Map([...points].map(([date,values])=>[date,median(values)]));
  const previous = previousModel?.modelType === "italian_observation_proxy" && previousModel.referenceIdentity === identity
    ? previousModel.lastVerifiedReference : null;
  if (dateOnly(previous?.date) && previous.date <= today && num(previous.anchor)) {
    daily.set(previous.date,Number(previous.anchor));
  }

  const liveValues = [...new Set(references.filter(row=>isExactReference(card,row)).map(anchor).filter(Boolean))];
  // Disagreement between currently resolved English references does not justify
  // guessing which price is right. Retain a last verified historic value.
  const live = liveValues.length === 1 ? liveValues[0] : null;
  if (live) daily.set(today,live);
  const ordered = [...daily].sort((a,b)=>a[0].localeCompare(b[0]));
  const last = ordered.at(-1);
  const lastVerifiedReference = last ? {date:last[0],anchor:last[1]} : null;
  const calibrationAnchors = {};
  const priorCalibration = previousModel?.modelType === "italian_observation_proxy" && previousModel.referenceIdentity === identity
    ? previousModel.calibrationAnchors || {} : {};
  const atObservation = date => {
    const saved=priorCalibration[date];
    const match = [...ordered].reverse().find(([day])=>day<=date && days(date,day)<=7);
    // Preserve a previously verified observation-day anchor if history is
    // missing or was truncated. Never use a later quotation for calibration.
    if(dateOnly(saved?.date)&&saved.date<=date&&days(date,saved.date)<=7&&num(saved.anchor)
       && (!match || saved.date>=match[0])) {
      calibrationAnchors[date]={date:saved.date,anchor:Number(saved.anchor)};
    } else if(match) calibrationAnchors[date]={date:match[0],anchor:match[1]};
    return calibrationAnchors[date]?.anchor ?? null;
  };

  // Own Italian observations only. Do not use the raw Cardmarket trend of
  // the displayed card (enrichment intentionally associates the English ID).
  const groups = new Map();
  if (italian(card.langue)) for (const row of observations) {
    const date = dateOnly(row.observationDate || row.date || row.createdAt);
    const condition = String(row.condition || "").toUpperCase(), price = num(row.observedMinPrice);
    if (!date || date > today || !price || !CONDITIONS.includes(condition) ||
        !italian(row.langue) || italianParent(row) !== parent || !sameName(card,row)) continue;
    const key = condition+"|"+date;
    if(!groups.has(key)) groups.set(key,{date,condition,prices:[]});
    groups.get(key).prices.push(price);
  }
  const own = [...groups.values()].map(({date,condition,prices})=>{
    const observed=median(prices), historical=atObservation(date);
    const calibrated=Boolean(historical && lastVerifiedReference && lastVerifiedReference.date >= date);
    return {date,condition,observed,projected:calibrated ? observed*lastVerifiedReference.anchor/historical : observed, calibrated};
  });
  const byCondition = {};
  for(const condition of CONDITIONS) {
    const rows=own.filter(r=>r.condition===condition);
    if(!rows.length) continue;
    byCondition[condition]={
      observedPrice:round(average(rows,today,"observed"),4),
      observedMinPrice:[...rows].sort((a,b)=>a.observed-b.observed)[Math.min(rows.length-1,Math.floor(.25*rows.length))].observed,
      projectedPrice:round(average(rows,today,"projected"),4),
      observationCount:rows.length,
      historicalRatioCount:rows.filter(r=>r.calibrated).length,
      lastObservedPrice:rows.sort((a,b)=>b.date.localeCompare(a.date))[0].observed,
      lastObservationDate:rows[0].date
    };
  }
  return {
    modelType:"italian_observation_proxy",referenceIdentity:identity,
    referenceFound:Boolean(live),lastVerifiedReference,calibrationAnchors,
    referenceMarketAnchorPrice:lastVerifiedReference?.anchor ?? null,
    expectedReference:{nomCarte:card.nomBase || card.nomCarte,edition:parent,langue:"English",version:card.version||null},
    observationDaysCount:new Set(own.map(r=>r.date)).size,
    observationRowsCount:own.length,byCondition
  };
}

// Fit a non-increasing grade curve to the actual observed grade levels.
// If two observed conditions contradict each other, pool their adjacent
// levels (weighted by observation days); do not import an English level.
function monotonicDirect(direct) {
  const blocks=[];
  for (const d of direct) {
    blocks.push({rows:[d],weight:d.weight,value:d.price});
    while (blocks.length>1 && blocks.at(-2).value < blocks.at(-1).value) {
      const b=blocks.pop(),a=blocks.pop();
      blocks.push({rows:[...a.rows,...b.rows],weight:a.weight+b.weight,value:(a.value*a.weight+b.value*b.weight)/(a.weight+b.weight)});
    }
  }
  return blocks.flatMap(b=>b.rows.map(row=>({...row,price:b.value})));
}

function estimateItalianCard(card,model) {
  if (!italianParent(card)) return null;
  const valid=model?.modelType==="italian_observation_proxy" && model.referenceIdentity===referenceIdentity(card);
  const trained=valid ? model : {};
  const direct=monotonicDirect(CONDITIONS.flatMap((condition,index)=>{
    const row=trained.byCondition?.[condition],price=num(row?.projectedPrice);
    return price ? [{index,condition,price,weight:Math.max(1,Number(row.observationCount)||1)}] : [];
  }));
  const estimatedByCondition=Object.fromEntries(CONDITIONS.map((condition,index)=>{
    const observed=direct.find(r=>r.index===index);
    if(observed) return [condition,round(observed.price)];
    if(!direct.length) return [condition,null];
    const before=direct.filter(r=>r.index<index).at(-1),after=direct.find(r=>r.index>index);
    const neighbor=before||after;
    let price=neighbor.price*DEFAULT_GLOBAL_RATIOS[condition]/DEFAULT_GLOBAL_RATIOS[neighbor.condition];
    if(before) price=Math.min(price,before.price);
    if(after) price=Math.max(price,after.price);
    return [condition,round(price)];
  }));
  // Rounding can make cents equal, but never reverse the grade order.
  const nm=estimatedByCondition.NM;
  const condition=String(card.etat||"NM").toUpperCase();
  const estimatedPrice=estimatedByCondition[condition] ?? 0;
  const calibrated=Object.values(trained.byCondition||{}).some(r=>r.historicalRatioCount>0);
  const observationDaysCount=trained.observationDaysCount||0;
  const pricingModel=!direct.length?"italian_missing_observation":calibrated?"italian_observed_proxy_evolution":"italian_observed_only";
  // Missing remains null by grade; 0 in legacy scalar prevents fallback to
  // prixEtat (itself calculated from the English reference).
  const confidence=direct.length ? Math.min(80,45+10*observationDaysCount)-(calibrated&&!trained.referenceFound?10:0) : 0;
  const observedMinByCondition=Object.fromEntries(CONDITIONS.map(c=>[c,trained.byCondition?.[c]?.observedMinPrice??null]));
  const lastObservedMinByCondition=Object.fromEntries(CONDITIONS.map(c=>[c,trained.byCondition?.[c]?.lastObservedPrice??null]));
  return {
    marketReferenceType:"same_card_different_printing_proxy",marketReferenceRole:"evolution_only",usesExternalReference:true,
    referenceName:card.nomBase||card.nomCarte,referenceEdition:italianParent(card),referenceLanguage:"English",
    referenceVersion:card.version||null,referenceCardFound:Boolean(trained.referenceFound),
    marketAnchorPrice:null,referenceMarketAnchorPrice:trained.referenceMarketAnchorPrice??null,
    referenceAnchorDate:trained.lastVerifiedReference?.date??null,
    pricingModel,estimatedPrice,baseEstimatedPrice:estimatedPrice,estimatedByCondition,
    buyTargetByCondition:{NM:nm?round(nm*.90):null,EX:estimatedByCondition.EX?round(estimatedByCondition.EX*.88):null},
    ratioByCondition:Object.fromEntries(CONDITIONS.map(c=>[c,nm?round(estimatedByCondition[c]/nm,4):null])),
    nmAnchorPrice:nm,nmLevelRatio:null,nmBayesianWeights:null,bayesianWeights:null,
    observationDaysCount,observationRowsCount:trained.observationRowsCount||0,
    observationCount:trained.byCondition?.[condition]?.observationCount||0,
    lastObservedMinByCondition,observedMinByCondition,reliableObservedByCondition:Object.fromEntries(CONDITIONS.map(c=>[c,trained.byCondition?.[c]?.observedPrice??null])),
    observationReliabilityByCondition:null,averageObservationReliability:null,
    confidence,gradeModelConfidence:confidence,
    gradeModelSource:!direct.length?"no Italian observation":calibrated
      ? "Italian observations + calibrated English evolution"+(trained.referenceFound?"":" (last verified reference)")
      : "Italian observations only; no verified proxy calibration"
  };
}

module.exports={italianParent,italianReferenceRule,trainItalianModel,estimateItalianCard,isExactReference};
