"use strict";
(() => {
  const panel=document.getElementById("radar-catchup"),search=document.getElementById("radar-catchup-search"),
    select=document.getElementById("radar-catchup-select"),status=document.getElementById("radar-catchup-status"),
    result=document.getElementById("radar-catchup-result"),body=document.getElementById("radar-body");
  if(!panel||!search||!select||!status||!result)return;
  let data=null,pending=null,activeKey=null,cards=[],purchaseData=null,purchasePending=null;
  const purchaseStatus=document.getElementById("radar-purchase-status"),
    purchaseList=document.getElementById("radar-purchase-list"),purchaseMethod=document.getElementById("radar-purchase-method");
  const levels={priority:["Priorité renforcée (exploratoire)","catchup-purchase-priority"],potential:["Signal potentiel","catchup-purchase-potential"],fast:["Alerte rapide US","catchup-purchase-fast"],market:["Signal de marché — à vérifier","catchup-purchase-market"],stock:["Tension de stock — à vérifier","catchup-purchase-stock"],watch:["À surveiller — non retenu","catchup-purchase-watch"],none:["Pas de signal d'achat","catchup-purchase-none"],unavailable:["Données insuffisantes","catchup-purchase-none"]};
  const norm=s=>String(s||"").trim().toLowerCase().normalize("NFC").replace(/[’‘`]/g,"'").replace(/\s+/g," ");
  const keyOf=(name,ed)=>JSON.stringify([norm(name),({fwb:"foreign white bordered","foreign white border":"foreign white bordered",fbb:"foreign black bordered","foreign black border":"foreign black bordered"})[norm(ed)]||norm(ed)]);
  const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
  const num=(v,d=1)=>Number.isFinite(v)?v.toLocaleString("fr-FR",{maximumFractionDigits:d}):"—";
  const fmt=(v,suffix="",d=1)=>Number.isFinite(v)?num(v,d)+suffix:"—";
  const signed=(v,suffix=" %")=>Number.isFinite(v)?(v>0?"+":"")+num(v)+suffix:"—";
  const money=v=>Number.isFinite(v)?v.toLocaleString("fr-FR",{minimumFractionDigits:2,maximumFractionDigits:2})+" €":"—";
  const pFormat=v=>Number.isFinite(v)?(v<.001?"< 0,001":v.toLocaleString("fr-FR",{minimumFractionDigits:3,maximumFractionDigits:3})):"—";
  const signClass=v=>Number.isFinite(v)?(v>0?"catchup-positive":v<0?"catchup-negative":""):"";
  const label={global:"Signal général",close:"Proches : prix et écart",price:"Prix comparable",gap:"Écart comparable",edition:"Même édition",block:"Même bloc"};
  // One lazy load, only when the user expands or clicks a name.
  async function load(){
    if(data)return data;
    if(pending)return pending;
    status.textContent="Chargement du diagnostic individuel…";
    pending=(async()=>{
      try{
        const res=await fetch("data/radar-catchup.json",{cache:"no-store"});
        if(!res.ok)throw Error("Fichier non publié");
        const json=await res.json();
        if(json.error)throw Error(json.error);
        if(json.version!==1||!json.cards)throw Error("Format indisponible");
        data=json;
        cards=Object.entries(data.cards).sort((a,b)=>a[1].name.localeCompare(b[1].name,"fr")||a[1].edition.localeCompare(b[1].edition,"fr"));
        status.textContent=data.asOf+" · "+num(data.printings,0)+" impressions avec historiques US/EU propres · "+num(data.qualified,0)+" répondent au signal aujourd’hui.";
        updateOptions(activeKey,Boolean(activeKey));
        return data;
      }catch(error){status.textContent="Diagnostic individuel indisponible. "+(error.message||"Réessayer au prochain déploiement.");return null;}
      finally{pending=null;}
    })();
    return pending;
  }
  function purchaseBadge(p){
    const l=levels[p?.level]||levels.unavailable;
    return el("span",l[0],"catchup-purchase-badge "+l[1]);
  }
  function cardmarketLink(c){
    if(!c.name)return null;
    const a=el("a","Voir Cardmarket","catchup-market-link");
    // Search by exact card name; the user selects the displayed edition/language.
    a.href="https://www.cardmarket.com/fr/Magic/Products/Search?searchString="+encodeURIComponent(c.name.replace(/\s*\(v\.?\s*\d+\)\s*$/i,""));
    a.textContent="Rechercher sur Cardmarket";
    a.target="_blank";a.rel="noopener noreferrer";return a;
  }
  function targetQuality(t){
    if(!t?.quality)return "indication";
    const qualities=["NM","EX"].filter(g=>Number.isFinite(t.values?.[g])).map(g=>t.quality[g]);
    return qualities.length&&qualities.every(q=>q==="supported")?"étayés":qualities.every(q=>q==="estimated")?"indicatifs · estimations":qualities.every(q=>q==="observed_only")?"indicatifs · relevés seuls":"partiellement étayés · à vérifier";
  }
  function preferenceText(t){
    const p=t?.preference;
    if(!p?.grade)return p?.reason||"État à comparer sur les offres";
    const source=p.source==="observed"?"derniers relevés":"estimations";
    return p.grade+" privilégié · EX −"+num(p.exSavingPct)+" % vs NM ("+source+")";
  }
  function pricePair(t,field){
    const v=t?.[field]||{};
    return ["NM","EX"].some(g=>Number.isFinite(v[g]))?"NM "+money(v.NM)+" / EX "+money(v.EX):null;
  }
  function targetText(p){
    if(!p?.targets)return "Prix cible indisponible — "+(p?.targetUnavailableReason||"source propre ou identité à vérifier.");
    const t=p.targets;
    return t.language+" · Plafonds "+targetQuality(t)+" · "+pricePair(t,"values");
  }
  async function openCard(key){
    const c=purchaseData?.cards[key]||data?.cards[key];if(!c)return;
    panel.open=true;search.value=c.name;activeKey=key;
    await load();
    if(activeKey!==key)return;
    if(data?.cards[key]){updateOptions(key);render(key);}
    else {
      result.replaceChildren(el("h3",c.name+" — "+c.edition,"catchup-title"));
      if(c.purchase)result.append(purchaseDetails(c));
      result.append(el("p","Diagnostic statistique individuel indisponible.","section-help"));
    }
    panel.scrollIntoView({block:"start",behavior:"smooth"});
  }
  function signalText(c){
    const a=c.purchase,m=a.market||c.current||{};
    const bits=["Europe "+money(m.eu),"US "+money(m.us)];
    if(Number.isFinite(m.us1))bits.push("US 1 j "+signed(m.us1));
    if(Number.isFinite(m.us30))bits.push("US 30 j "+signed(m.us30));
    if(Number.isFinite(m.eu30))bits.push("Europe 30 j "+signed(m.eu30));
    return bits.join(" · ");
  }
  function purchaseDetails(c){
    const a=c.purchase,quick=el("div",undefined,"catchup-buy-card");
    quick.append(purchaseBadge(a),el("p",(a.triggers||[]).join(" · ")),el("p",a.reason),el("p",signalText(c)));
    if(["priority","potential"].includes(a.level))quick.append(el("p","Rattrapage théorique "+signed(c.current?.scenarioPct)+" · "+(a.closeCases??"—")+" cas proches à 30 j, excès médian "+signed(a.closeExcess," pts")+".","section-help"));
    if(["priority","potential","fast","market","stock"].includes(a.level)){
      quick.append(el("strong",targetText(a),"catchup-buy-target"));
      const t=a.targets;
      if(t){
        for(const [field,label] of [["estimates","Estimations du modèle"],["observed","Derniers relevés manuels"]]){
          const pair=pricePair(t,field);if(pair)quick.append(el("p",label+" : "+pair,"section-help"));
        }
        quick.append(el("p",preferenceText(t),"catchup-grade-choice"));
        if(Number.isFinite(t.modelConfidence))quick.append(el("p","Score de confiance du modèle : "+num(t.modelConfidence,0)+"/100 (indicateur, pas une probabilité).","section-help"));
        if(t.preference?.grade)quick.append(el("p",t.preference.reason+" Préférence indicative sur le coût et l’état ; comparer les offres réelles. La baisse de prix EX ne garantit pas une meilleure revente.","section-help"));
        if(t.identityVerified===false)quick.append(el("p","Identité de marché non confirmée pour le prix : vérifier l’impression avant d’utiliser ces indications.","section-help"));
      }
    }
    quick.append(el("p","Stock : "+stockText(c),"section-help"));
    if(a.stockSignal)quick.append(el("p",stockSignalText(a.stockSignal)+" · "+a.stockSignal.reason,"section-help"));
    const link=cardmarketLink(c);if(link)quick.append(link);
    return quick;
  }
  function renderShortlist(){
    if(!purchaseStatus||!purchaseList||!purchaseData)return;
    purchaseList.replaceChildren();
    const p=purchaseData.purchase;
    const entries=p.shortlist.map(key=>[key,purchaseData.cards[key]]).filter(([,c])=>c?.purchase);
    purchaseStatus.textContent=purchaseData.asOf+" · "+entries.length+" impression(s) · "+p.priorityCount+" priorité(s) renforcée(s)."+(Number.isFinite(p.stockCount)?" "+p.stockCount+" signal(s) stock, dont "+p.stockOnlyCount+" stock seul.":"")+(Object.keys(p.stockRechecks||{}).length?" "+Object.keys(p.stockRechecks).length+" ancienne(s) baisse(s) à actualiser dans Administration.":"")+(purchaseData.catchupAvailable===false?" Rattrapage indisponible.":"")+(purchaseData.stockStatus==="unavailable"?" Données stock indisponibles.":"");
    if(purchaseMethod)purchaseMethod.textContent=p.method+" "+p.targetMethod+" Les signaux stock sont exploratoires ; aucun changement du score ni du moteur de prix.";
    if(!entries.length){
      purchaseList.append(el("p","Aucun signal retenu aujourd’hui.","section-help"));return;
    }
    const wrap=el("div",undefined,"radar-purchase-table-wrap");
    wrap.tabIndex=0;
    wrap.setAttribute("role","region");
    wrap.setAttribute("aria-label","Sélection complète des signaux du jour, défilement vertical et horizontal");
    const table=el("table",undefined,"radar-purchase-table");
    const head=el("thead"),header=el("tr");
    for(const text of ["Carte / édition","Signal","EU (€)","US (€)","US 1 j","US 30 j","EU 30 j","Cibles NM / EX","État privilégié","Stock","Offres"]){
      const th=el("th",text);th.scope="col";header.append(th);
    }
    head.append(header);table.append(head);
    const tbody=el("tbody");
    for(const [key,c] of entries){
      const a=c.purchase,m=a.market||c.current||{},tr=el("tr");
      const nameCell=el("td"),name=el("button",c.name,"radar-catchup-link");
      name.type="button";name.title="Ouvrir le diagnostic individuel";name.addEventListener("click",()=>openCard(key));
      nameCell.append(name,el("small",c.edition,"radar-purchase-subline"));tr.append(nameCell);
      const signal=el("td");signal.append(purchaseBadge(a));
      const triggers=(a.triggers||[]).join(" · ");
      if(triggers)signal.append(el("small",triggers,"radar-purchase-subline"));
      signal.title=a.reason||"";tr.append(signal);
      tr.append(el("td",money(m.eu),"radar-purchase-number"),el("td",money(m.us),"radar-purchase-number"));
      for(const value of [m.us1,m.us30,m.eu30])tr.append(el("td",signed(value),"radar-purchase-number "+signClass(value)));
      const target=el("td",undefined,"radar-purchase-number");
      if(a.targets){
        const t=a.targets;
        target.append(el("strong",money(t.values?.NM)+" / "+money(t.values?.EX)));
        const source=t.preference?.source==="observed"?"observed":"estimates",ref=pricePair(t,source);
        if(ref)target.append(el("small",(source==="observed"?"Relevés : ":"Estim. : ")+money(t[source].NM)+" / "+money(t[source].EX),"radar-purchase-subline"));
        target.append(el("small",t.language+" · "+targetQuality(t)+(t.identityVerified===false?" · identité à vérifier":""),"radar-purchase-subline"));
        target.title=[targetText(a),pricePair(t,"estimates")?"Estimations : "+pricePair(t,"estimates"):null,pricePair(t,"observed")?"Derniers relevés : "+pricePair(t,"observed"):null,t.identityVerified===false?"Identité de marché non confirmée.":null].filter(Boolean).join(" · ");
      }else{target.textContent="Indisponible";target.title=targetText(a);}
      tr.append(target);
      const choice=el("td",undefined,"radar-grade-cell"),pref=a.targets?.preference;
      if(pref?.grade){
        choice.append(el("strong",pref.grade,"catchup-grade-choice"),el("small","EX −"+num(pref.exSavingPct)+" % · "+(pref.source==="observed"?"relevés":"estim."),"radar-purchase-subline"));
        choice.title=preferenceText(a.targets)+". "+pref.reason+" Vérifier les offres.";
      }else{choice.textContent="À vérifier";choice.title=preferenceText(a.targets);}
      tr.append(choice);
      const stock=el("td",undefined,"radar-purchase-number");
      stock.append(el("strong",Number.isFinite(c.stock?.count)?fmt(c.stock.count," ex.",0):"—"));
      if(Number.isFinite(c.stock?.changePct)) stock.append(el("small",signed(c.stock.changePct)+(Number.isFinite(c.stock.intervalDays)?" · "+c.stock.intervalDays+" j":""),"radar-purchase-subline"));
      if(a.stockSignal){
        const s=a.stockSignal;
        stock.append(el("small",(s.fresh===false?"Historique · ":"")+(Number.isFinite(s.trendPct)?"Trend "+signed(s.trendPct):"Trend non comparable"),"radar-purchase-subline"));
        if(s.peerContext)stock.append(el("small","Médiane comparable "+signed(s.peerContext.medianPct)+" ("+s.peerContext.count+")","radar-purchase-subline"));
      }
      stock.title=stockText(c)+(a.stockSignal?" · "+stockSignalText(a.stockSignal):"");tr.append(stock);
      const offers=el("td"),link=cardmarketLink(c);
      if(link){link.textContent="CM ↗";link.title="Rechercher sur Cardmarket";offers.append(link);}
      tr.append(offers);tbody.append(tr);
    }
    table.append(tbody);wrap.append(table);purchaseList.append(wrap);
  }
  async function loadPurchase(){
    if(!purchaseStatus)return;
    if(purchaseData)return purchaseData;
    if(purchasePending)return purchasePending;
    purchaseStatus.textContent="Chargement des signaux du radar…";
    purchasePending=(async()=>{
      try{
        const res=await fetch("data/radar-purchase.json",{cache:"no-store"});
        if(!res.ok)throw Error("Fichier non publié");
        const json=await res.json();
        if(json.version!==2||json.purchase?.version!==2||!Array.isArray(json.purchase.shortlist)||!json.cards)throw Error("Format indisponible");
        purchaseData=json;renderShortlist();return json;
      }catch(e){purchaseStatus.textContent="Sélection unifiée indisponible. Le radar détaillé reste accessible ci-dessous.";return null;}
      finally{purchasePending=null;}
    })();
    return purchasePending;
  }
  if(typeof window!=="undefined")window.loadRadarPurchase=loadPurchase;
  function updateOptions(preferred=null,suppressAuto=false){
    if(!data)return;
    const q=norm(search.value), matches=q?cards.filter(([,c])=>norm(c.name+" "+c.edition).includes(q)):cards.filter(([,c])=>c.current?.eligible);
    const limited=matches.slice(0,60);
    select.replaceChildren(el("option","Choisir une impression"));
    select.firstChild.value="";
    for(const [key,c] of limited){
      const o=el("option",c.name+" — "+c.edition+(c.purchase?(" • "+(levels[c.purchase.level]?.[0]||"")):c.current?.eligible?" • signal brut":""));o.value=key;select.append(o);
    }
    if(preferred&&data.cards[preferred]&&!limited.some(([k])=>k===preferred)){
      const c=data.cards[preferred],o=el("option",c.name+" — "+c.edition);o.value=preferred;select.append(o);
    }
    if(preferred&&data.cards[preferred])select.value=preferred;
    else if(matches.length===1&&!suppressAuto){select.value=matches[0][0];render(matches[0][0]);}
    else if(q){result.replaceChildren(el("p",matches.length?matches.length+" impression(s) correspondent. Choisis l'édition dans la liste.":"Aucune impression trouvée.","section-help"));}
    else result.replaceChildren(el("p","Choisis une impression. Les signaux actifs sont proposés par défaut ; saisis un nom pour chercher toutes les cartes suivies.","section-help"));
    if(matches.length>60&&!preferred)status.textContent=matches.length+" résultats · affine la recherche pour sélectionner une impression.";
  }
  function metric(grid,title,value,sub){
    const box=el("div",undefined,"catchup-metric");
    box.append(el("span",title,"catchup-metric-label"),el("strong",value,"catchup-metric-value"));
    if(sub)box.append(el("small",sub,"section-help"));
    grid.append(box);
  }
  function stockSignalText(s){
    const severity={notable:"Baisse modérée",important:"Baisse importante",strong:"Baisse forte"}[s.severity]||"Baisse observée";
    return (s.fresh===false?"Historique · ":"")+severity+" : "+fmt(s.previousCount," ex.",0)+" → "+fmt(s.count," ex.",0)+" ("+signed(-s.dropPct)+", −"+num(s.dropCount,0)+" ex.) · "+s.intervalDays+" j ("+s.previousDate+" → "+s.date+") · "+(Number.isFinite(s.trendPct)?"Trend sur la période "+signed(s.trendPct):"Trend non comparable")+
      (s.peerContext?" · "+s.peerContext.scope+" : médiane "+signed(s.peerContext.medianPct)+" ("+s.peerContext.count+" autres noms), écart de baisse "+signed(s.peerContext.excessDropPts," pts")+" (descriptif)":" · Comparables insuffisants")+
      (s.commonDecline?" · Baisse comparable au groupe, sans signal stock distinct":s.reobserve?" · À actualiser":s.fresh===false?" · Pas d’alerte stock actuelle":"");
  }
  function stockText(c){
    const s=c.stock;
    if(!s)return (purchaseData?.stockStatus||data?.stockStatus)==="available"?"Aucun relevé de stock":"Stock indisponible";
    if(s.count===null)return "Relevé de stock contradictoire";
    const text=fmt(s.count," ex.",0)+" · "+(s.date||"")+" · "+fmt(s.observations," relevé(s)",0);
    if(!s.previousDate||s.changeCount==null)return text+" · évolution non mesurable";
    return text+" · "+(s.changePct==null?signed(s.changeCount," ex."):signed(s.changePct))+" depuis "+s.previousDate;
  }
  function createTable(headers,rows){
    const wrap=el("div",undefined,"catchup-table-wrap"),table=el("table"),thead=el("thead"),tr=el("tr");
    headers.forEach(h=>tr.append(el("th",h)));thead.append(tr);table.append(thead);
    const tbody=el("tbody");
    for(const row of rows){
      const tr=el("tr");
      row.forEach(value=>{
        const td=typeof value==="object"&&value!==null?el("td",value.text,value.cls):el("td",value);
        tr.append(td);
      });
      tbody.append(tr);
    }
    table.append(tbody);wrap.append(table);return wrap;
  }
  function cohortRows(cohorts,keys){
    const rows=[];
    for(const k of keys)for(const x of cohorts[k]||[]){
      const ci=x.clusterInterval;
      rows.push([label[k],x.horizon+" j",x.events+" / "+x.names+" / "+x.anchors,signed(x.signalMedian),signed(x.controlMedian),
        {text:signed(x.medianExcess," pts"),cls:signClass(x.medianExcess)},
        ci?signed(ci[0],"")+" à "+signed(ci[1],"")+" pts":"—",pFormat(x.pairedSigns?.p),
        fmt(x.gain10Pct," %")+" / "+fmt(x.controlGain10Pct," %"),
        x.closureN?x.positiveClosureCount+" / "+x.closureN+" ("+fmt(100*x.positiveClosureCount/x.closureN," %")+")":"—",
        x.insufficient?"Insuffisant":"Exploratoire"]);
    }
    return rows;
  }
  const headers=["Cohorte historique","Horizon","Cas / noms / dates","Europe","Témoins","Excès médian","IC 95 % indicatif","p signes¹","≥ +10 % / témoins","Rattrapage²","Lecture"];
  function render(key){
    const c=data?.cards[key];if(!c)return;
    activeKey=key;result.replaceChildren();
    const m=c.current;
    result.append(el("h3",c.name+" — "+c.edition,"catchup-title"));
    if(c.purchase)result.append(purchaseDetails(c));
    if(!m||!Array.isArray(m.conditions)){result.append(el("p",c.reason||"Diagnostic de rattrapage indisponible.","section-help"));return;}
    const statsSection=el("details",undefined,"catchup-more");
    statsSection.append(el("summary","Données et tests statistiques détaillés"));
    result.append(statsSection);
    const grid=el("div",undefined,"catchup-grid");
    metric(grid,"TCGplayer",money(m.us),fmt(m.usd," $",2)+" · "+m.usDate);
    metric(grid,"Cardmarket Trend",money(m.eu),m.euDate);
    metric(grid,"Écart US/EU actuel",signed(m.premium),"Taux USD/EUR : "+num(m.usdEur,5)+" · "+m.fxDate);
    metric(grid,"Écart historique médian",signed(m.ownMedian),m.ownDays+" jours comparables avant aujourd'hui");
    metric(grid,"Percentile historique",fmt(m.ownPercentile,"e"),"Pourcentage des jours historiques où l’écart était inférieur ou égal; pas une probabilité de hausse");
    metric(grid,"Scénario au retour à la médiane",money(m.scenarioPrice),m.scenarioPrice==null?"Au moins 30 jours comparables nécessaires":signed(m.scenarioPct)+" si le prix US reste constant");
    statsSection.append(grid,el("p","Disponibilité : "+stockText(c),"catchup-stock"));
    const rules=el("div",undefined,"catchup-conditions");
    for(const [i,[text,pass]] of m.conditions.entries()){
      const values=[money(m.eu),signed(m.premium),signed(m.us30),signed(m.us14),signed(m.eu30)];
      const badge=el("span",(pass===true?"✓ ":pass===false?"✗ ":"— ")+text+" : "+values[i],pass===true?"catchup-condition pass":pass===false?"catchup-condition fail":"catchup-condition");
      rules.append(badge);
    }
    statsSection.append(rules);
    if(!m.eligible){statsSection.append(el("p","Le signal de rattrapage défini n'est pas réuni aujourd'hui. Les résultats des cohortes signalées ne s'appliquent pas à cette impression.","catchup-reading"));return;}
    const close30=c.cohorts?.close?.find(x=>x.horizon===30),close60=c.cohorts?.close?.find(x=>x.horizon===60);
    const reading={
      insufficient:"Signal présent — comparables proches insuffisants pour établir un potentiel individuel.",
      positive_exploratory:"Signal présent — effet positif exploratoire parmi les comparables proches, à confirmer.",
      negative_exploratory:"Signal présent — effet négatif exploratoire parmi les comparables proches.",
      not_demonstrated:"Signal présent — potentiel de rattrapage non démontré parmi les comparables proches."
    }[c.reading]||"Signal présent — diagnostic exploratoire.";
    statsSection.append(el("p",reading,"catchup-reading"));
    statsSection.append(el("p","Comparables proches : prix européen entre "+money(m.eu/2)+" et "+money(m.eu*2)+", écart US/EU à ±20 points de celui de la carte. "+(close30?close30.events+" cas proches à 30 j, "+(close60?.events??0)+" à 60 j.":""),"section-help"));
    statsSection.append(createTable(headers,cohortRows(c.cohorts,["close","global"])));
    statsSection.append(el("p","¹ Test des signes par nom ; p indicatif, non confirmatoire. ² Europe en hausse ET réduction de l'écart US/EU. Moins de 10 noms ou de 3 dates = échantillon insuffisant.","section-help"));
    const more=el("details",undefined,"catchup-more");
    more.append(el("summary","Comparaisons complémentaires : prix, écart, édition et bloc"));
    more.append(createTable(headers,cohortRows(c.cohorts,["price","gap","edition","block"])));
    statsSection.append(more);
    if(c.closest30?.length){
      const examples=el("details",undefined,"catchup-more");
      examples.append(el("summary","Voir les situations historiques les plus proches à 30 jours"));
      examples.append(el("p","Jusqu'à huit cas, sélectionnés seulement par proximité du prix et de l'écart avant de connaître le résultat.","section-help"));
      examples.append(createTable(["Carte / édition","Date du signal","Trend initial","Écart US/EU","Europe après 30 j","Témoins"],c.closest30.map(e=>[
        e.name+" — "+e.edition,e.date,money(e.price),signed(e.premium),signed(e.returnPct),signed(e.controlPct)
      ])));statsSection.append(examples);
    }
    if(c.ownEpisodes?.length){
      statsSection.append(el("h4","Historique de cette impression uniquement"));
      statsSection.append(createTable(["Horizon","Épisodes passés terminés","Hausse médiane","Dernier épisode évalué"],c.ownEpisodes.map(x=>[
        x.horizon+" j",String(x.events),signed(x.median),x.last?x.last.date+" : "+signed(x.last.returnPct):"—"
      ])));
      statsSection.append(el("p","Les épisodes sur la seule carte sont descriptifs, séparés du test sur les autres cartes.","section-help"));
    }
    const methodology=el("details",undefined,"catchup-more");
    methodology.append(el("summary","Méthode et limites"));
    methodology.append(el("p","Période : "+data.start+" → "+data.end+" · "+num(data.printings,0)+" impressions comparables.","section-help"));
    const ul=el("ul");for(const line of data.limitations||[])ul.append(el("li",line));methodology.append(ul);statsSection.append(methodology);
  }
  panel.addEventListener("toggle",()=>{if(panel.open)load();});
  search.addEventListener("input",()=>{activeKey=null;updateOptions();});
  select.addEventListener("change",()=>{if(select.value)render(select.value);else result.replaceChildren();});
  if(body)body.addEventListener("click",async ev=>{
    const button=ev.target.closest?.("[data-catchup-name]");
    if(!button)return;
    const key=keyOf(button.dataset.catchupName,button.dataset.catchupEdition);
    panel.open=true;search.value=button.dataset.catchupName;
    activeKey=key;
    const loaded=await load();
    // Latest clicked card wins if multiple requests share the same in-flight fetch.
    if(!loaded||activeKey!==key)return;
    if(!data.cards[key]){result.replaceChildren(el("p","Impression absente du diagnostic publié.","section-help"));return;}
    updateOptions(key);render(key);panel.scrollIntoView({block:"start",behavior:"smooth"});
  });
})();
