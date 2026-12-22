"use strict";
(() => {
  const panel=document.getElementById("radar-catchup"),search=document.getElementById("radar-catchup-search"),
    select=document.getElementById("radar-catchup-select"),status=document.getElementById("radar-catchup-status"),
    result=document.getElementById("radar-catchup-result"),body=document.getElementById("radar-body");
  if(!panel||!search||!select||!status||!result)return;
  let data=null,pending=null,activeKey=null,cards=[];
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
  function updateOptions(preferred=null,suppressAuto=false){
    if(!data)return;
    const q=norm(search.value), matches=q?cards.filter(([,c])=>norm(c.name+" "+c.edition).includes(q)):cards.filter(([,c])=>c.current?.eligible);
    const limited=matches.slice(0,60);
    select.replaceChildren(el("option","Choisir une impression"));
    select.firstChild.value="";
    for(const [key,c] of limited){
      const o=el("option",c.name+" — "+c.edition+(c.current?.eligible?" • signal":""));o.value=key;select.append(o);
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
  function stockText(c){
    const s=c.stock;
    if(!s)return data.stockStatus==="available"?"Aucun relevé de stock":"Stock indisponible";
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
    if(!m){
      result.append(el("p",c.reason,"section-help"),el("p",stockText(c),"section-help"));
      return;
    }
    const grid=el("div",undefined,"catchup-grid");
    metric(grid,"TCGplayer",money(m.us),fmt(m.usd," $",2)+" · "+m.usDate);
    metric(grid,"Cardmarket Trend",money(m.eu),m.euDate);
    metric(grid,"Écart US/EU actuel",signed(m.premium),"Taux USD/EUR : "+num(m.usdEur,5)+" · "+m.fxDate);
    metric(grid,"Écart historique médian",signed(m.ownMedian),m.ownDays+" jours comparables avant aujourd'hui");
    metric(grid,"Percentile historique",fmt(m.ownPercentile,"e"),"Rang de l'écart actuel dans son propre historique");
    metric(grid,"Scénario au retour à la médiane",money(m.scenarioPrice),m.scenarioPrice==null?"Au moins 30 jours comparables nécessaires":signed(m.scenarioPct)+" si le prix US reste constant");
    result.append(grid,el("p","Disponibilité : "+stockText(c),"catchup-stock"));
    const rules=el("div",undefined,"catchup-conditions");
    for(const [i,[text,pass]] of m.conditions.entries()){
      const values=[money(m.eu),signed(m.premium),signed(m.us30),signed(m.us14),signed(m.eu30)];
      const badge=el("span",(pass===true?"✓ ":pass===false?"✗ ":"— ")+text+" : "+values[i],pass===true?"catchup-condition pass":pass===false?"catchup-condition fail":"catchup-condition");
      rules.append(badge);
    }
    result.append(rules);
    if(!m.eligible){result.append(el("p","Le signal de rattrapage défini n'est pas réuni aujourd'hui. Les résultats des cohortes signalées ne s'appliquent pas à cette impression.","catchup-reading"));return;}
    const close30=c.cohorts?.close?.find(x=>x.horizon===30),close60=c.cohorts?.close?.find(x=>x.horizon===60);
    const reading={
      insufficient:"Signal présent — comparables proches insuffisants pour établir un potentiel individuel.",
      positive_exploratory:"Signal présent — effet positif exploratoire parmi les comparables proches, à confirmer.",
      negative_exploratory:"Signal présent — effet négatif exploratoire parmi les comparables proches.",
      not_demonstrated:"Signal présent — potentiel de rattrapage non démontré parmi les comparables proches."
    }[c.reading]||"Signal présent — diagnostic exploratoire.";
    result.append(el("p",reading,"catchup-reading"));
    result.append(el("p","Comparables proches : prix européen entre "+money(m.eu/2)+" et "+money(m.eu*2)+", écart US/EU à ±20 points de celui de la carte. "+(close30?close30.events+" cas proches à 30 j, "+close60.events+" à 60 j.":""),"section-help"));
    result.append(createTable(headers,cohortRows(c.cohorts,["close","global"])));
    result.append(el("p","¹ Test des signes par nom ; p indicatif, non confirmatoire. ² Europe en hausse ET réduction de l'écart US/EU. Moins de 10 noms ou de 3 dates = échantillon insuffisant.","section-help"));
    const more=el("details",undefined,"catchup-more");
    more.append(el("summary","Comparaisons complémentaires : prix, écart, édition et bloc"));
    more.append(createTable(headers,cohortRows(c.cohorts,["price","gap","edition","block"])));
    result.append(more);
    if(c.closest30?.length){
      const examples=el("details",undefined,"catchup-more");
      examples.append(el("summary","Voir les situations historiques les plus proches à 30 jours"));
      examples.append(el("p","Jusqu'à huit cas, sélectionnés seulement par proximité du prix et de l'écart avant de connaître le résultat.","section-help"));
      examples.append(createTable(["Carte / édition","Date du signal","Trend initial","Écart US/EU","Europe après 30 j","Témoins"],c.closest30.map(e=>[
        e.name+" — "+e.edition,e.date,money(e.price),signed(e.premium),signed(e.returnPct),signed(e.controlPct)
      ])));result.append(examples);
    }
    if(c.ownEpisodes?.length){
      result.append(el("h4","Historique de cette impression uniquement"));
      result.append(createTable(["Horizon","Épisodes passés terminés","Hausse médiane","Dernier épisode évalué"],c.ownEpisodes.map(x=>[
        x.horizon+" j",String(x.events),signed(x.median),x.last?x.last.date+" : "+signed(x.last.returnPct):"—"
      ])));
      result.append(el("p","Les épisodes sur la seule carte sont descriptifs, séparés du test sur les autres cartes.","section-help"));
    }
    const methodology=el("details",undefined,"catchup-more");
    methodology.append(el("summary","Méthode et limites"));
    methodology.append(el("p","Période : "+data.start+" → "+data.end+" · "+num(data.printings,0)+" impressions comparables.","section-help"));
    const ul=el("ul");for(const line of data.limitations||[])ul.append(el("li",line));methodology.append(ul);result.append(methodology);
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
