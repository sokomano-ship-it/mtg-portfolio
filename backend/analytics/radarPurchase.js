"use strict";
// Read-only shortlist. A raw cross-market gap is not by itself a buying signal.
const { stockKey }=require("../marketStockStore");
const {getExternalRadarAssessment}=require("./radarMarketAssessment");
const norm=s=>String(s||"").trim().toLowerCase();
const positive=x=>typeof x==="number"&&Number.isFinite(x)&&x>0;
const finite=x=>typeof x==="number"&&Number.isFinite(x);
const cohort=(c,k,h)=>c.cohorts?.[k]?.find(x=>x.horizon===h);
const observedPositive=x=>x&&finite(x.signalMedian)&&x.signalMedian>0&&finite(x.medianExcess)&&x.medianExcess>0;
const supported=x=>observedPositive(x)&&!x.insufficient&&x.names>=10&&x.anchors>=3&&x.clusterInterval?.[0]>0&&finite(x.pairedSigns?.p)&&x.pairedSigns.p<.05;
function assess(c){
  const m=c.current,close=cohort(c,"close",30),long=cohort(c,"close",60),general=cohort(c,"global",30);
  const out=(level,reason)=>({level,reason,closeCases:close?.events??null,closeNames:close?.names??null,closeExcess:close?.medianExcess??null,closeMedian:close?.signalMedian??null});
  if(!m)return out("unavailable","Historique US/EU propre indisponible.");
  if(!m.eligible)return out("none","Les conditions du signal US/EU ne sont pas réunies.");
  if(!finite(m.ownPercentile)||m.ownPercentile<90||!finite(m.scenarioPct)||m.scenarioPct<10||!finite(m.us30)||!finite(m.eu30)||m.us30-m.eu30<10)
    return out("watch","Écart insuffisamment inhabituel, rattrapage théorique < 10 % ou avance US trop faible.");
  if(!supported(general))return out("watch","Effet général à 30 jours non suffisamment étayé.");
  if(long&&!long.insufficient&&finite(long.medianExcess)&&long.medianExcess<0)return out("watch","Comparables proches défavorables à 60 jours.");
  if(!observedPositive(close))return out("watch","Comparables proches à 30 jours non favorables : pas de priorité d'achat.");
  if(close.names<3||close.anchors<3)return out("watch","Moins de trois noms ou trois dates proches : données trop limitées.");
  if(supported(close))return out("priority","Comparables proches favorables à 30 jours ; validation encore exploratoire.");
  return out("potential","Comparables proches positifs à 30 jours, mais échantillon ou preuve statistique insuffisants.");
}
function referenceIndex(exportData,asOf){
  const date=String(exportData?.generatedAt||"").slice(0,10);
  const age=(Date.parse(asOf)-Date.parse(date))/86400000;
  const map=new Map();
  if(!Number.isFinite(age)||age<0||age>2||!Array.isArray(exportData.watchlistCards))return map;
  for(const row of exportData.watchlistCards){
    if(!row.nomCarte||!row.edition||!row.langue||row.isActive===0)continue;
    const k=stockKey(row);
    if(!map.has(k))map.set(k,[]);
    map.get(k).push(row);
  }
  return map;
}
// Ceilings deliberately never exceed current estimates, even with a huge US premium.
// Each quoted grade must have a direct observed minimum in this exact language/printing.
function targetsFor(c,rows,assessment){
  if(!["priority","potential","fast","market"].includes(assessment.level))return null;
  if(!c.cardmarketProductId)return null;
  const eligible=(rows||[]).filter(r=>String(r.cardmarketId||"")===String(c.cardmarketProductId)&&
    r.marketReferenceType==="same_printing_market"&&r.usesExternalReference!==true&&Number(r.gradeModelConfidence)>=55&&Number(r.observationDaysCount)>0);
  const grades=["NM","EX"],margin=assessment.level==="priority"?.10:assessment.level==="fast"||assessment.market?.eu30>=15?.20:.15;
  const upside=finite(c.current?.scenarioPct)&&finite(assessment.closeMedian)&&assessment.closeMedian>0&&["priority","potential"].includes(assessment.level)?Math.min(c.current.scenarioPct,assessment.closeMedian):null;
  const multiplier=upside===null?1-margin:Math.min(1-margin,(1+upside/100)/1.20);
  // One language per ceiling, no substitution or mixing NM and EX across languages.
  const groups=new Map();
  for(const r of eligible){
    const l=norm(r.langue);
    if(!groups.has(l))groups.set(l,[]);
    groups.get(l).push(r);
  }
  const options=[];
  for(const group of groups.values()){
    const values={};
    for(const g of grades){
      const refs=group.filter(r=>positive(r.estimatedByCondition?.[g])&&positive(r.lastObservedMinByCondition?.[g]))
        .map(r=>Math.min(r.estimatedByCondition[g],r.lastObservedMinByCondition[g]));
      // Conflicting duplicate copies are conservatively reconciled to their lowest valid level.
      if(refs.length)values[g]=Math.floor((Math.min(...refs)*multiplier+1e-9)*100)/100;
      if(!positive(values[g]))delete values[g];
    }
    if(Object.keys(values).length)options.push({language:group[0].langue,values});
  }
  options.sort((a,b)=>Object.keys(b.values).length-Object.keys(a.values).length||
    Number(norm(b.language)===norm(c.language))-Number(norm(a.language)===norm(c.language))||a.language.localeCompare(b.language));
  return options.length?{...options[0],marginPct:100*margin,scenarioUsedPct:upside===null?null:Math.round(upside*10)/10}:null;
}
const retained=new Set(["priority","potential","fast","market"]);
const levelRank={priority:4,fast:3,potential:2,market:1};
function marketCandidates(rows,asOf){
  const out=new Map(),cmOwners=new Map();
  for(const r of rows||[]){
    if(!r.nomCarte||!r.edition)continue;
    const k=stockKey(r),id=String(r.marketRadar?.mapping?.cardmarketProductId||"");
    if(id){if(!cmOwners.has(id))cmOwners.set(id,new Set());cmOwners.get(id).add(k);}
  }
  for(const r of rows||[]){
    const m=r.marketRadar;if(!m||!r.nomCarte||!r.edition)continue;
    const key=stockKey(r);
    const id=String(m.mapping?.cardmarketProductId||"");
    const fresh=d=>{const age=(Date.parse(asOf)-Date.parse(d))/86400000;return Number.isFinite(age)&&age>=0&&age<=2;};
    const fast=m.tcgOneDay?.eligible===true&&fresh(m.tcgOneDay.date)&&Number(m.tcgOneDay.currentEur)>=5&&Number(m.tcgOneDay.changePct)>=15;
    // A stale daily spike must not be reclassified as a current persistent trend.
    const a=getExternalRadarAssessment(fast?m:{...m,tcgOneDay:null,finalSignal:m.underlyingTrendSignal||m.finalSignal});
    const single=a.type==="🌍 Hausse marché"&&((a.tcg30>=15&&a.tcg60>=10&&a.tcg14>=5)||(a.cm30>=15&&a.cm60>=10&&a.cm14>=5));
    const confirmedMomentum=["🚀 Rupture confirmée","⚡ Accélération confirmée"].includes(a.momentum)&&a.eligible&&Math.max(a.tcg14??-Infinity,a.cm14??-Infinity)>=10;
    const exact=id&&cmOwners.get(id)?.size===1;
    // Keep urgent US alerts even if EU is unavailable; shared EU products are not a purchase price source.
    if(!fast&&(!a.eligible||!exact||!fresh(m.cardmarket?.latestDate)||!fresh(m.tcg?.latestDate)||!(a.score>=75||single||confirmedMomentum)))continue;
    const candidate={name:r.nomCarte,edition:r.edition,language:r.langue,cardmarketProductId:exact?id:null,stock:m.stock||null,
      eu:positive(a.cardmarketTrend)&&exact?a.cardmarketTrend:null,us:fast?a.tcgOneDayPriceEur:positive(m.tcg?.currentPriceEur)?m.tcg.currentPriceEur:null,
      us30:a.tcg30,eu30:a.cm30,us14:a.tcg14,eu14:a.cm14,us60:a.tcg60,eu60:a.cm60,us1:fast?a.tcgOneDayPct:null,
      us1Date:fast?a.tcgOneDayDate:null,score:a.score,type:a.type,momentum:m.momentumSignal||"—",fast};
    const previous=out.get(key);
    if(!previous||Number(fast)>Number(previous.fast)||fast===previous.fast&&(a.score>previous.score||a.score===previous.score&&norm(r.langue)<norm(previous.language)))out.set(key,candidate);
  }
  return out;
}
function attachPurchase(report,exportData,radarRows=[]){
  report.cards||={};
  const refs=referenceIndex(exportData,report.asOf),candidates=[],market=marketCandidates(radarRows,report.asOf);
  for(const [key,m] of market)if(!report.cards[key])report.cards[key]={name:m.name,edition:m.edition,language:m.language,stock:m.stock,reason:"Diagnostic de rattrapage indisponible pour cette impression."};
  for(const [key,c] of Object.entries(report.cards)){
    const catchup=assess(c),m=market.get(key);
    const a={...catchup,reason:catchup.reason,market:m||null,triggers:[]};
    if(retained.has(catchup.level))a.triggers.push("Rattrapage US/EU");
    if(m){
      a.triggers.push(m.type||"Alerte de marché");
      if(m.momentum&&m.momentum!=="—"&&m.momentum!==m.type)a.triggers.push(m.momentum);
      if(!c.cardmarketProductId&&m.cardmarketProductId)c.cardmarketProductId=m.cardmarketProductId;
      // Do not trust a conflicting grade product if the two histories disagree.
      if(!m.cardmarketProductId||c.cardmarketProductId!==m.cardmarketProductId)c.cardmarketProductId=null;
      c.stock??=m.stock;
      if(!retained.has(catchup.level)){
        a.level=m.fast?"fast":"market";
        a.reason=m.fast?"Forte variation US sur un jour : vérifier rapidement les offres, sans preuve de poursuite.":
          m.eu30>=15?"Hausse européenne déjà marquée : attention au prix d'entrée, pas de rattrapage démontré.":
          "Tendance ou momentum de marché notable ; ce score historique n'est pas une probabilité de hausse.";
      }
    }
    a.targets=targetsFor(c,refs.get(key),a);
    c.purchase=a;
    if(retained.has(a.level))candidates.push({key,c,a});
  }
  const strength=x=>(x.a.closeExcess||0)*(x.a.closeNames/(x.a.closeNames+10));
  candidates.sort((a,b)=>levelRank[b.a.level]-levelRank[a.a.level]||strength(b)-strength(a)||
    (b.a.market?.score||0)-(a.a.market?.score||0)||a.key.localeCompare(b.key));
  const shortlist=candidates.map(x=>x.key);
  report.purchase={version:2,shortlist,rawSignals:report.qualified??null,eligible:candidates.length,marketCount:market.size,
    priorityCount:shortlist.filter(k=>report.cards[k].purchase.level==="priority").length,
    method:"Une seule ligne par impression, tous types confondus : alerte US 1j existante, hausse persistante/momentum/hausse de marché (score Radar existant ≥ 75), rupture/accélération confirmée avec hausse 14 j ≥ 10 %, ou forte hausse d’un marché sur 14/30/60 j (≥ 5/15/10 %). Rattrapage : écart inhabituel (≥ 90e percentile), scénario ≥ 10 %, avance US ≥ 10 points, cohorte générale favorable et ≥ 3 noms/3 dates proches avec effet positif à 30 j. Priorité renforcée seulement si comparables proches ≥ 10 noms et IC/p favorables. Pas de quota ; seuils heuristiques/exploratoires. Une hausse déjà constatée n'est pas une preuve d'achat.",
    targetMethod:"Plafond indicatif par état = plus bas de l’estimation actuelle et du dernier minimum observé de la même impression/langue, avec décote de 10 % (priorité renforcée), 15 % (signal potentiel ou marché), 20 % (alerte rapide ou hausse EU ≥ 15 %). Pour le rattrapage uniquement, second plafond : scénario limité par la médiane des comparables proches à 30 j et le rattrapage théorique, divisé par 1,20. Arrondi inférieur au centime ; hypothèses prudentes non validées, hors frais. Pas de prix si le grade n’a pas d’observation propre ou si la confiance est < 55. Vérifier les offres réelles."};
  return report;
}
function compactPurchase(report){
  // One small independent artifact, so a failed FX diagnostic never suppresses market alerts.
  const cards={};
  for(const key of report.purchase.shortlist){
    const c=report.cards[key],m=c.purchase.market;
    cards[key]={name:c.name,edition:c.edition,language:c.language,cardmarketProductId:c.cardmarketProductId,stock:c.stock,purchase:c.purchase,
      current:c.current?{eu:c.current.eu,us:c.current.us,us30:c.current.us30,eu30:c.current.eu30,scenarioPct:c.current.scenarioPct}:m?{eu:m.eu,us:m.us,us30:m.us30,eu30:m.eu30,scenarioPct:null}:null};
  }
  return {version:2,asOf:report.asOf,catchupAvailable:!report.error,stockStatus:report.stockStatus,purchase:report.purchase,cards};
}
module.exports={attachPurchase,assess,targetsFor,referenceIndex,marketCandidates,compactPurchase};
