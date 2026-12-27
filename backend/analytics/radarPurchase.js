"use strict";
// Read-only shortlist. A raw cross-market gap is not by itself a buying signal.
const { stockKey }=require("../marketStockStore");
const {getExternalRadarAssessment}=require("./radarMarketAssessment");
const {stockSignal,stockPair,stockContext}=require("./radarStock");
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
  const owners=new Map();
  for(const row of exportData.watchlistCards){
    if(!row.nomCarte||!row.edition||!row.langue||row.isActive===0)continue;
    const k=stockKey(row);
    if(!map.has(k))map.set(k,[]);
    map.get(k).push(row);
    if(row.cardmarketId&&row.marketReferenceType==="same_printing_market"&&row.usesExternalReference!==true){
      const id=String(row.cardmarketId);
      if(!owners.has(id))owners.set(id,new Set());
      owners.get(id).add(k);
    }
  }
  for(const [k,rows] of map){
    map.set(k,rows.map(r=>owners.get(String(r.cardmarketId||""))?.size>1?{...r,radarGradeIdAmbiguous:true}:r));
  }
  return map;
}
// Grade guidance is separate from the market signal. Prices are not live offers.
const gradeNames=["NM","EX"], exSavingThreshold=20;
const minimum=values=>values.length?Math.min(...values):null;
const cents=x=>Math.floor(x*100+1e-9)/100;
function gradePreference(estimates,observed){
  // Use matching-language manual observations for both grades when available;
  // otherwise use the complete estimated pair. Never mix the two sources.
  const complete=x=>gradeNames.every(g=>positive(x?.[g]));
  const source=complete(observed)?"observed":complete(estimates)?"estimated":null;
  if(!source)return {grade:null,reason:"Deux prix comparables NM/EX nécessaires."};
  const pair=source==="observed"?observed:estimates;
  if(pair.NM<pair.EX)return {grade:null,source,reason:"Prix NM inférieur au prix EX : vérifier les deux prix."};
  const exSavingPct=100*(1-pair.EX/pair.NM),nmPremiumPct=100*(pair.NM/pair.EX-1);
  // Heuristic, not a forecast of the relative resale returns of the grades.
  const grade=exSavingPct+1e-9>=exSavingThreshold?"EX":"NM";
  return {grade,source,exSavingPct:Math.round(exSavingPct*10)/10,nmPremiumPct:Math.round(nmPremiumPct*10)/10,
    thresholdPct:exSavingThreshold,reason:grade==="EX"?"Économie EX d’au moins 20 % du prix NM.":"Surcoût NM jugé acceptable pour privilégier l’état."};
}
function targetsFor(c,rows,assessment){
  if(!["priority","potential","fast","market","stock"].includes(assessment.level))return null;
  const key=stockKey({nomCarte:c.name,edition:c.edition});
  const exactRows=(rows||[]).filter(r=>r.langue&&stockKey(r)===key&&r.isActive!==0);
  const ownMarket=r=>r.marketReferenceType==="same_printing_market"&&r.usesExternalReference!==true;
  const id=String(c.cardmarketProductId||"");
  const directIds=new Set(exactRows.filter(ownMarket).map(r=>String(r.cardmarketId||"")).filter(Boolean));
  const usableModel=r=>!c.gradeIdentityConflict&&!r.radarGradeIdAmbiguous&&ownMarket(r)&&Boolean(r.cardmarketId)&&
    (id?String(r.cardmarketId)===id:directIds.size===1);
  // An own-grade manual observation may still be shown even when the automatic
  // market mapping is unavailable. Never borrow the estimates of a proxy print.
  const verified=r=>usableModel(r)&&Boolean(id)&&String(r.cardmarketId)===id;
  const margin=assessment.level==="priority"?.10:assessment.level==="fast"||assessment.market?.eu30>=15?.20:.15;
  const upside=finite(c.current?.scenarioPct)&&finite(assessment.closeMedian)&&assessment.closeMedian>0&&["priority","potential"].includes(assessment.level)?Math.min(c.current.scenarioPct,assessment.closeMedian):null;
  const multiplier=upside===null?1-margin:Math.min(1-margin,(1+upside/100)/1.20);
  const groups=new Map();
  for(const r of exactRows){
    const l=norm(r.langue);
    if(!groups.has(l))groups.set(l,[]);
    groups.get(l).push(r);
  }
  const options=[];
  for(const group of groups.values()){
    const values={},estimates={},observed={},quality={};
    const identityVerified=group.some(verified);
    for(const g of gradeNames){
      const models=group.filter(r=>usableModel(r)&&positive(r.estimatedByCondition?.[g]));
      const est=minimum(models.map(r=>r.estimatedByCondition[g]));
      const obs=minimum(group.filter(r=>positive(r.lastObservedMinByCondition?.[g])).map(r=>r.lastObservedMinByCondition[g]));
      if(est!==null)estimates[g]=est;
      if(obs!==null)observed[g]=obs;
      const base=minimum([est,obs].filter(positive));
      if(base===null)continue;
      const ceiling=cents(base*multiplier);
      if(!positive(ceiling))continue;
      values[g]=ceiling;
      const supported=models.some(r=>verified(r)&&Number(r.gradeModelConfidence)>=55&&Number(r.observationDaysCount)>0&&positive(r.lastObservedMinByCondition?.[g]));
      quality[g]=supported?"supported":est!==null?"estimated":"observed_only";
    }
    if(!Object.keys(values).length)continue;
    const preference=gradePreference(estimates,observed);
    const confidences=group.filter(usableModel).map(r=>Number(r.gradeModelConfidence)).filter(Number.isFinite);
    options.push({language:group[0].langue,values,estimates,observed,quality,identityVerified,preference,
      modelConfidence:confidences.length?Math.min(...confidences):null,
      supportedGrades:gradeNames.filter(g=>quality[g]==="supported").length});
  }
  options.sort((a,b)=>Object.keys(b.values).length-Object.keys(a.values).length||b.supportedGrades-a.supportedGrades||
    Number(norm(b.language)===norm(c.language))-Number(norm(a.language)===norm(c.language))||a.language.localeCompare(b.language));
  if(!options.length)return null;
  return {...options[0],marginPct:100*margin,scenarioUsedPct:upside===null?null:Math.round(upside*10)/10};
}
const retained=new Set(["priority","potential","fast","market","stock"]);
const levelRank={priority:4,fast:3,potential:2,market:1,stock:0};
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
// Same-printing stock and price evidence. Do not mix artwork, editions,
// shared Cardmarket products or (when conflicting) language-specific mappings.
function stockCandidates(rows,refs,asOf){
  const groups=new Map(),owners=new Map(),out=new Map(),pairs=[];
  for(const r of rows||[]){
    if(!r.nomCarte||!r.edition)continue;
    const key=stockKey(r),id=String(r.marketRadar?.mapping?.cardmarketProductId||"");
    if(!groups.has(key))groups.set(key,[]);
    groups.get(key).push(r);
    if(id){if(!owners.has(id))owners.set(id,new Set());owners.get(id).add(key);}
  }
  const fresh=d=>{const age=(Date.parse(asOf)-Date.parse(d))/86400000;return Number.isFinite(age)&&age>=0&&age<=7;};
  for(const [key,group] of groups){
    const snapshots=group.map(r=>r.marketRadar?.stock).filter(Boolean);
    if(!snapshots.length)continue;
    const base=snapshots[0],pair=s=>JSON.stringify([s.previousDate,s.previousCount,s.date,s.count,s.observations]);
    if(snapshots.some(s=>pair(s)!==pair(base)))continue;
    // Use aligned Trend only from one unshared product ID, not a proxy.
    const ids=new Set(group.map(r=>String(r.marketRadar?.mapping?.cardmarketProductId||"")).filter(Boolean));
    const id=ids.size===1?[...ids][0]:null;
    const exactId=id&&owners.get(id)?.size===1?id:null;
    const identityConflict=ids.size>1||Boolean(id&&!exactId);
    const exact=exactId?group.filter(r=>String(r.marketRadar?.mapping?.cardmarketProductId||"")===exactId):[];
    const stock={...base};
    delete stock.trendChangePct;delete stock.trendDate;delete stock.trendPreviousDate;
    const aligned=exact.map(r=>r.marketRadar?.stock).filter(s=>s&&finite(s.trendChangePct)&&s.trendDate&&s.trendPreviousDate);
    const signature=s=>JSON.stringify([s.trendChangePct,s.trendDate,s.trendPreviousDate]);
    if(aligned.length&&new Set(aligned.map(signature)).size===1){
      const a=aligned[0];
      Object.assign(stock,{trendChangePct:a.trendChangePct,trendDate:a.trendDate,trendPreviousDate:a.trendPreviousDate});
    }
    const quotes=exact.filter(r=>fresh(r.marketRadar?.cardmarket?.latestDate)).map(r=>r.marketRadar.cardmarket.cardmarketTrend).filter(positive);
    const eu=quotes.length&&new Set(quotes).size===1?quotes[0]:null;
    const gradePrices=[];
    for(const r of refs.get(key)||[]){
      for(const grade of gradeNames){
        const observed=r.lastObservedMinByCondition?.[grade];
        if(positive(observed))gradePrices.push(observed);
        if(!identityConflict&&!r.radarGradeIdAmbiguous&&r.marketReferenceType==="same_printing_market"&&r.usesExternalReference!==true&&
          r.cardmarketId&&(!exactId||String(r.cardmarketId)===exactId)&&
          (Number(r.observationDaysCount)>0||Number(r.pricingObservationCount)>0)&&positive(r.estimatedByCondition?.[grade]))
          gradePrices.push(r.estimatedByCondition[grade]);
      }
    }
    const value=Math.max(eu||0,...gradePrices,0);
    const r=group.find(r=>norm(r.langue)==="english")||group[0];
    const pairData=stockPair(stock,asOf);
    if(pairData&&value>=5)pairs.push({...pairData,name:r.nomCarte,edition:r.edition});
    const signal=stockSignal(stock,value,asOf);
    if(!signal)continue;
    out.set(key,{name:r.nomCarte,edition:r.edition,language:r.langue,cardmarketProductId:exactId,identityConflict,stock,signal,eu});
  }
  for(const s of out.values()){
    const st=s.signal;
    st.peerContext=stockContext({...stockPair(s.stock,asOf),name:s.name,edition:s.edition},pairs);
    // A broad contraction in the matched sample is not a distinct stock-only alert.
    // Preserve this descriptive context on other existing market signals.
    if(st.peerContext&&st.peerContext.excessDropPts<=0){
      st.eligible=false;st.reobserve=false;st.commonDecline=true;
      st.label+=" · baisse comparable au groupe";
    }
  }
  return out;
}
function attachPurchase(report,exportData,radarRows=[]){
  report.cards||={};
  const refs=referenceIndex(exportData,report.asOf),candidates=[],market=marketCandidates(radarRows,report.asOf);
  const stocks=report.stockStatus==="unavailable"?new Map():stockCandidates(radarRows,refs,report.asOf);
  for(const [key,m] of market)if(!report.cards[key])report.cards[key]={name:m.name,edition:m.edition,language:m.language,stock:m.stock,reason:"Diagnostic de rattrapage indisponible pour cette impression."};
  for(const [key,s] of stocks)if(!report.cards[key])report.cards[key]={name:s.name,edition:s.edition,language:s.language,stock:s.stock,reason:"Diagnostic de rattrapage indisponible pour cette impression."};
  for(const [key,c] of Object.entries(report.cards)){
    const catchup=assess(c),m=market.get(key),s=stocks.get(key);
    const a={...catchup,reason:catchup.reason,market:m||null,triggers:[]};
    if(retained.has(catchup.level))a.triggers.push("Rattrapage US/EU");
    if(m){
      a.triggers.push(m.type||"Alerte de marché");
      if(m.momentum&&m.momentum!=="—"&&m.momentum!==m.type)a.triggers.push(m.momentum);
      if(c.cardmarketProductId&&m.cardmarketProductId&&String(c.cardmarketProductId)!==String(m.cardmarketProductId))c.gradeIdentityConflict=true;
      if(!c.cardmarketProductId&&m.cardmarketProductId)c.cardmarketProductId=m.cardmarketProductId;
      // A shared, unknown or conflicting radar product is not an independently verified grade price.
      if(!m.cardmarketProductId||c.gradeIdentityConflict)c.cardmarketProductId=null;
      c.stock??=m.stock;
      if(!retained.has(catchup.level)){
        a.level=m.fast?"fast":"market";
        a.reason=m.fast?"Forte variation US sur un jour : vérifier rapidement les offres, sans preuve de poursuite.":
          m.eu30>=15?"Hausse européenne déjà marquée : attention au prix d'entrée, pas de rattrapage démontré.":
          "Tendance ou momentum de marché notable ; ce score historique n'est pas une probabilité de hausse.";
      }
    }
    if(s){
      c.stock=s.stock;
      a.stockSignal={...s.signal,eu:s.eu};
      // An existing market signal keeps its level, price target and score.
      if(s.signal.eligible){
        a.triggers.push(s.signal.label);
        if(!retained.has(a.level)){
          a.level="stock";
          a.reason="Tension de disponibilité à examiner : "+s.signal.label+". "+s.signal.reason;
          if(c.cardmarketProductId&&s.cardmarketProductId&&String(c.cardmarketProductId)!==String(s.cardmarketProductId)){
            c.gradeIdentityConflict=true;c.cardmarketProductId=null;
          }else if(!c.cardmarketProductId&&s.cardmarketProductId)c.cardmarketProductId=s.cardmarketProductId;
          if(!s.cardmarketProductId)c.cardmarketProductId=null;
          if(s.identityConflict)c.gradeIdentityConflict=true;
        }
      }
    }
    a.targets=targetsFor(c,refs.get(key),a);
    if(retained.has(a.level)&&!a.targets){
      const own=refs.get(key);
      const age=(Date.parse(report.asOf)-Date.parse(String(exportData?.generatedAt||"").slice(0,10)))/86400000;
      a.targetUnavailableReason=!Number.isFinite(age)||age<0||age>2?"Export des estimations absent ou non récent.":
        !own?.length?"Aucune référence NM/EX de cette impression dans la watchlist.":
        "Aucun prix NM/EX propre exploitable : association ou données à vérifier.";
    }
    c.purchase=a;
    if(retained.has(a.level))candidates.push({key,c,a});
  }
  const strength=x=>(x.a.closeExcess||0)*(x.a.closeNames/(x.a.closeNames+10));
  // Within stock-only alerts, favor price confirmation, then the shorter
  // measurement horizon, then a clearly greater drop than the matched cohort.
  // Never suppress a signal just because the non-random peer sample is small.
  const horizonRank=s=>s.intervalDays<=30?0:s.intervalDays<=90?1:2;
  const peerRank=s=>!s.peerContext?1:s.peerContext.excessDropPts>=5?2:0;
  const stockOrder=(a,b)=>a.a.level==="stock"&&b.a.level==="stock"?
    Number(b.a.stockSignal.priceState==="up")-Number(a.a.stockSignal.priceState==="up")||
    horizonRank(a.a.stockSignal)-horizonRank(b.a.stockSignal)||
    peerRank(b.a.stockSignal)-peerRank(a.a.stockSignal)||
    b.a.stockSignal.dropPct-a.a.stockSignal.dropPct||b.a.stockSignal.dropCount-a.a.stockSignal.dropCount:0;
  candidates.sort((a,b)=>levelRank[b.a.level]-levelRank[a.a.level]||stockOrder(a,b)||strength(b)-strength(a)||
    (b.a.market?.score||0)-(a.a.market?.score||0)||a.key.localeCompare(b.key));
  const shortlist=candidates.map(x=>x.key);
  report.purchase={version:2,shortlist,rawSignals:report.qualified??null,eligible:candidates.length,marketCount:market.size,
    priorityCount:shortlist.filter(k=>report.cards[k].purchase.level==="priority").length,
    stockCount:shortlist.filter(k=>report.cards[k].purchase.stockSignal?.eligible).length,
    stockOnlyCount:shortlist.filter(k=>report.cards[k].purchase.level==="stock").length,
    stockRechecks:Object.fromEntries([...stocks].filter(([key,s])=>s.signal.reobserve&&!shortlist.includes(key)).map(([key,s])=>[key,{name:s.name,edition:s.edition,date:s.signal.date,dropPct:s.signal.dropPct,intervalDays:s.signal.intervalDays}])),
    method:"Une seule ligne par impression, tous types confondus : alerte US 1j existante, hausse persistante/momentum/hausse de marché (score Radar existant ≥ 75), rupture/accélération confirmée avec hausse 14 j ≥ 10 %, ou forte hausse d’un marché sur 14/30/60 j (≥ 5/15/10 %). Rattrapage : écart inhabituel (≥ 90e percentile), scénario ≥ 10 %, avance US ≥ 10 points, cohorte générale favorable et ≥ 3 noms/3 dates proches avec effet positif à 30 j. Priorité renforcée seulement si comparables proches ≥ 10 noms et IC/p favorables. Pas de quota ; seuils heuristiques/exploratoires. Une hausse déjà constatée n'est pas une preuve d'achat. Stock : prix propre indicatif ≥ 5 €, deux relevés réels espacés de 7 à 180 j, dernier relevé ≤ 30 j. Seuils communs : baisse ≥ 5 % et ≥ 2 ex. (5–10 % modérée, 10–20 % importante, ≥ 20 % forte). Si la baisse n’est pas supérieure à celle du groupe comparable, aucun signal stock autonome. Aucun poids prédictif attribué aux stocks. Trend en baisse ≥ 5 % : pas de signal stock autonome. Ancienne baisse (dernier relevé entre 31 et 180 j) : contrôle de stock seulement. Comparables descriptifs si ≥ 5 autres noms de même édition ou ≥ 10 globalement, dates, durée et stock initial proches ; aucun test de significativité ni extrapolation. Pas d’effet sur le score existant ; hypothèses exploratoires non validées.",
    targetMethod:"Plafond indicatif par état = plus bas de l’estimation actuelle et du dernier minimum observé de la même impression/langue, avec décote de 10 % (priorité renforcée), 15 % (signal potentiel, marché ou tension stock exploratoire), 20 % (alerte rapide ou hausse EU ≥ 15 %). Pour le rattrapage uniquement, second plafond : scénario limité par la médiane des comparables proches à 30 j et le rattrapage théorique, divisé par 1,20. Arrondi inférieur au centime ; hypothèses prudentes non validées, hors frais. Si un grade n’a pas de relevé propre, l’estimation de la même impression/langue donne un plafond seulement indicatif ; si le modèle n’est pas utilisable, seul le relevé propre est utilisé. Aucun prix proxy d’une autre impression. Un plafond est étayé lorsque le produit est vérifié, le grade observé et la confiance du modèle ≥ 55. Préférence d’état : comparer les deux derniers prix observés de la même langue, sinon les deux estimations ; EX si son prix est au moins 20 % inférieur au NM, NM sinon. Ce seuil est une préférence de coût/état, pas une preuve de rentabilité. Vérifier les offres réelles."};
  return report;
}
function compactPurchase(report){
  // One small independent artifact, so a failed FX diagnostic never suppresses market alerts.
  const cards={};
  for(const key of report.purchase.shortlist){
    const c=report.cards[key],m=c.purchase.market;
    cards[key]={name:c.name,edition:c.edition,language:c.language,cardmarketProductId:c.cardmarketProductId,stock:c.stock,purchase:c.purchase,
      current:c.current?{eu:c.current.eu,us:c.current.us,us30:c.current.us30,eu30:c.current.eu30,scenarioPct:c.current.scenarioPct}:m?{eu:m.eu,us:m.us,us30:m.us30,eu30:m.eu30,scenarioPct:null}:c.purchase.stockSignal?{eu:c.purchase.stockSignal.eu}:null};
  }
  return {version:2,asOf:report.asOf,catchupAvailable:!report.error,stockStatus:report.stockStatus,purchase:report.purchase,cards};
}
module.exports={attachPurchase,assess,targetsFor,gradePreference,referenceIndex,marketCandidates,stockCandidates,compactPurchase};
