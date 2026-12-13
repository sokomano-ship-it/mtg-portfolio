(function () {
  "use strict";
  const M=window.RelativeValuation, $=id=>document.getElementById("rv-"+id);
  const eur=n=>n===null||!Number.isFinite(n)?"—":n.toLocaleString("fr-FR",{minimumFractionDigits:2,maximumFractionDigits:2})+" €";
  const num=n=>n===null||!Number.isFinite(n)?"—":n.toLocaleString("fr-FR",{maximumFractionDigits:1});
  const pct=n=>n===null||!Number.isFinite(n)?"—":(n>0?"+":"")+n.toLocaleString("fr-FR",{maximumFractionDigits:1})+" %";
  const labels={under:"Sous-cotation potentielle",over:"Surcotation potentielle",normal:"Dans la bande",unclassified:"Non classée"};
  const colors={under:"#55cd95",over:"#f98084",normal:"#75a9e8",unclassified:"#8792a6"};
  const DEFAULT_API="https://mtg-portfolio-lac.vercel.app/api/market-data";
  let source=null, prepared=null, editions=[], selected=null, loaded=false, buildVersion=0;
  const elem=(tag,text,cls)=>{const x=document.createElement(tag);if(text!==undefined)x.textContent=text;if(cls)x.className=cls;return x;};
  function status(message,error=false){$("status").textContent=message;$("status").dataset.error=String(error);}
  function option(value,label){const x=elem("option",label);x.value=value;return x;}
  function localGet(key){try{return localStorage.getItem(key);}catch{return null;}}
  function apiUrl(){
    const u=new URL($("api").value.trim());
    if(u.username||u.password||u.hash||!(u.protocol==="https:"||u.protocol==="http:"&&["localhost","127.0.0.1"].includes(u.hostname)))
      throw Error("Utilise un endpoint HTTPS (ou localhost).");
    u.searchParams.delete("stock");return u;
  }
  async function getJson(url,headers){
    const res=await fetch(url,{method:"GET",headers,cache:"no-store",credentials:"omit",redirect:"error"});
    if(!res.ok)throw Error(res.status===401?"Mot de passe administration incorrect (401).":"Chargement impossible : HTTP "+res.status);
    return await res.json();
  }
  async function load(e){
    e?.preventDefault();
    if($("load").disabled)return;
    $("load").disabled=true;
    status("Lecture des relevés Turso et de la watchlist publiée…");
    try{
      const base=apiUrl(), stock=new URL(base); stock.searchParams.set("stock","1");
      const password=$("password").value;
      if(!password)throw Error("Saisis le mot de passe administration.");
      const headers={"X-Admin-Password":password};
      const [s,o,w]=await Promise.all([getJson(stock,headers),getJson(base,headers),getJson("data/watchlist.json")]);
      if(!s.ok||!Array.isArray(s.stocks)||!o.ok||!Array.isArray(o.observations)||!Array.isArray(o.trackedCards)||!Array.isArray(w.watchlistCards))
        throw Error("Réponse incomplète : vérifie le déploiement de l'API stock et l'export de la watchlist.");
      source={stocks:s.stocks,observations:o.observations,trackedCards:Array.isArray(o.trackedCards)?o.trackedCards:undefined,watchlist:w.watchlistCards,generatedAt:w.generatedAt};
      loaded=true;selected=null;
      await rebuild(true);
      if(prepared)status(num(prepared.total)+" impressions relevées dans Turso · "+num(s.stocks.length)+" relevés de stock · export des prix : "+(String(w.generatedAt||"").slice(0,10)||"date inconnue")+". Données chargées en lecture seule.");
    }catch(err){
      ++buildVersion;source=null;prepared=null;editions=[];selected=null;loaded=false;historyStatus("");
      $("edition").replaceChildren(option("","Données indisponibles"));
      render();status("Erreur : "+err.message,true);
    }finally{$("load").disabled=false;}
  }
  function historyStatus(message="",error=false){
    const node=$("history-status");node.hidden=!message;node.textContent=message;node.dataset.error=String(error);
  }
  async function ensureHistory(data){
    if(data.historyPromise)return data.historyPromise;
    historyStatus("Lecture des historiques NM/EX publiés (uniquement pour le mode à la date du relevé)…");
    data.historyPromise=Promise.allSettled([getJson("data/estimated-price-history.json"),getJson("data/tracked-price-history.json")]).then(results=>{
      const [owned,tracked]=results;
      data.estimatedHistory=owned.status==="fulfilled"&&Array.isArray(owned.value)?owned.value:[];
      data.trackedHistory=tracked.status==="fulfilled"&&Array.isArray(tracked.value)?tracked.value:[];
      data.historyIncomplete=results.some(r=>r.status!=="fulfilled"||!Array.isArray(r.value));
    });
    return data.historyPromise;
  }
  async function rebuild(first=false){
    const token=++buildVersion;
    const mode=$("mode").value;
    $("language").disabled=mode==="trend";
    if(mode==="trend")$("timing").value="current";
    $("timing").disabled=mode==="trend";
    if(!source)return;
    const data=source, prev=$("edition").value,prevFilter=$("filter-edition").value,comparison=$("comparison").value;
    const opts={mode,language:$("language").value,timing:$("timing").value,maxAge:Number($("age").value),includeItalian:$("italian").checked,includeWeak:$("weak").checked};
    if(opts.timing==="atStock"&&mode.endsWith("Estimated")){
      prepared=null;editions=[];selected=null;render();
      await ensureHistory(data);
      if(token!==buildVersion||data!==source)return;
      historyStatus(data.historyIncomplete?
        "Historique partiellement indisponible : les dates sans prix NM/EX restent exclues.":
        "Historique chargé. Aucun prix postérieur au relevé n'est utilisé.", data.historyIncomplete);
    }else historyStatus("");
    prepared=M.prepare(data,opts);editions=M.analyze(prepared.rows,comparison);
    const filterNames=new Map();
    for(const p of prepared.rows)if(!filterNames.has(p.editionKey))filterNames.set(p.editionKey,p.edition);
    $("filter-edition").replaceChildren(option("*","Toutes éditions"));
    for(const [key,name] of [...filterNames].sort((a,b)=>a[1].localeCompare(b[1],"fr")))$("filter-edition").append(option(key,name));
    $("filter-edition").disabled=comparison==="intra";
    $("filter-edition").value=comparison!=="intra"&&filterNames.has(prevFilter)?prevFilter:"*";
    $("edition").replaceChildren();
    if(comparison==="intra"||editions.length!==1)$("edition").append(option("*","Toutes références · classements"));
    for(const e of [...editions].sort((a,b)=>a.name.localeCompare(b.name,"fr"))){
      $("edition").append(option(e.key,e.name+" ("+e.points.length+")"));
    }
    $("edition").value=(!first&&((prev==="*"&&(comparison==="intra"||editions.length!==1))||editions.some(e=>e.key===prev)))?prev:(editions[0]?.key||"*");
    selected=null;render();
  }
  function displayPoints(){
    const min=$("min").value===""?0:Number($("min").value),max=$("max").value===""?Infinity:Number($("max").value);
    if(!Number.isFinite(min)||min<0||max<min||max<=0)return [];
    return editions.filter(e=>$("edition").value==="*"||e.key===$("edition").value).flatMap(e=>e.points)
            .filter(p=>p.price>=min&&p.price<=max&&(!$("owned").checked||p.owned)&&
        ($("comparison").value==="intra"||$("filter-edition").value==="*"||p.editionKey===$("filter-edition").value||$("filter-edition").value===""));
  }
  function render(){
    const points=displayPoints(),all=$("edition").value==="*",ed=editions.find(e=>e.key===$("edition").value),comparison=$("comparison").value;
    $("peer-note").textContent=comparison==="adjusted"?"Même édition et langue en priorité ; sinon comparaison globale à prix normalisé (si modèle ajusté disponible). Au moins 3 autres cartes, entre ⅔ et 1,5 fois le prix comparable.":comparison==="raw"?"Comparaison globale brute : au moins 3 autres cartes entre ⅔ et 1,5 fois le prix source. Les éditions ne sont pas corrigées.":"Même édition et langue : au moins 3 autres cartes entre ⅔ et 1,5 fois le prix source.";
    $("total").textContent=loaded?num(points.length):"—";
    $("under").textContent=loaded?num(points.filter(p=>p.signal==="under").length):"—";
    $("over").textContent=loaded?num(points.filter(p=>p.signal==="over").length):"—";
    $("unclassified").textContent=loaded?num(points.filter(p=>p.signal==="unclassified").length):"—";
    $("scope").textContent="Périmètre : cartes possédées ou suivies, Unlimited au bloc Urza, hors Alpha/Beta et Power 9. Stock total, toutes langues et tous états, hors foil. "+($("mode").value==="trend"?"Le Trend n'est pas spécifique à une langue ou un état.":"Prix "+$("mode").value.slice(0,2)+" par langue ; stock non filtré par grade/langue.")+" "+($("timing").value==="atStock"?"Comparaison historique par semestre, à la date du relevé.":"Prix actuel confronté au dernier stock connu ; décalage potentiellement jusqu'à un an.");
    const summary=prepared?prepared.skipped:null;
    $("sample").textContent=ed?"Échantillon de référence : "+ed.model.n+" stocks positifs":loaded?(comparison==="intra"?"Comparaison intra-édition":"Comparaison globale par période"):"Aucun relevé chargé";
    $("coverage").textContent=summary?
      prepared.universe+" impressions possédées/suivies dans le périmètre · "+prepared.total+" impressions relevées · "+prepared.rows.length+" avec prix compatible · "+summary.stale+" trop anciennes / dates invalides · "+summary.missingPrice+" sans prix compatible ou récent · "+summary.outsideUniverse+" non suivies/non possédées · "+summary.excluded+" hors périmètre · "+summary.conflict+" conflits de stock · "+summary.weakExcluded+" prix peu étayés écartés.":"";
    if(!loaded)$("fit-note").textContent="Charge les observations pour calculer une référence.";
    else if(all)$("fit-note").textContent="Choisis une référence pour afficher sa courbe. Les classements restent séparés par référence.";
    else if(!ed)$("fit-note").textContent="Aucun prix compatible et récent pour cette édition et ce mode.";
    else $("fit-note").textContent=ed.model.ok?
      ed.model.n+" cartes de référence · "+(comparison==="adjusted"?ed.model.editionCount+" éditions · pente commune basée sur "+ed.model.withinN+" cartes · corrélation intra-groupes ":comparison==="raw"?"Diagnostic non ajusté · corrélation brute ":"Corrélation intra-édition ")+num(ed.model.rho)+" · bande robuste ×"+num(Math.exp(ed.model.band))+" · relevés âgés de "+Math.min(...ed.points.map(p=>p.stockAge))+" à "+Math.max(...ed.points.map(p=>p.stockAge))+" jours. "+(comparison==="adjusted"?"Axe prix normalisé ; prix source et référence réelle dans les résultats.":"Courbe indicative."):
      ed.model.reason+" Les points restent affichés au prix source ; la comparaison directe de stocks reste disponible si assez de pairs.";
    if(!points.some(p=>p.key===selected))selected=null;
    renderChart(ed,points,all);
    renderRanks(points);
    renderTable(points);
    renderDetail(points.find(p=>p.key===selected));
  }
  const svgNS="http://www.w3.org/2000/svg";
  function svgElement(tag,attrs={},value){
    const node=document.createElementNS(svgNS,tag);
    for(const [k,v] of Object.entries(attrs))node.setAttribute(k,String(v));
    if(value!==undefined)node.textContent=value;
    return node;
  }
  function linearTicks(min,max,count=6){
    const delta=(max-min)/count;
    const p=Math.pow(10,Math.floor(Math.log10(delta||1)));
    const step=([1,2,2.5,5,10].find(v=>v>=delta/p)||10)*p;
    const ticks=[];
    for(let v=Math.ceil(min/step)*step;v<=max+step*0.0001;v+=step)ticks.push(Number(v.toPrecision(12)));
    return ticks;
  }
  function logTicks(min,max,zero=false){
    const a=[];
    if(zero&&min<=0)a.push(0);
    const low=Math.floor(Math.log10(Math.max(min,zero?1:0.000001)));
    const high=Math.ceil(Math.log10(max||1));
    for(let e=low;e<=high;e++)for(const m of [1,2,5]){
      const v=m*Math.pow(10,e);if(v>=Math.max(min,zero?1:0)&&v<=max)a.push(v);
    }
    if(a.length>15)return a.filter((_,i)=>i%2===0);
    return a;
  }
  function renderChart(ed,points,all){
    const root=$("chart");root.replaceChildren();
    if(!loaded||all||!points.length){
      root.append(elem("div",!loaded?"Charge tes données pour afficher le nuage de points.":all?"Sélectionne une période ou une référence pour afficher sa courbe.":"Aucune carte correspondant à ces filtres.","rv-empty"));return;
    }
    const W=1050,H=475,L=88,R=1015,T=25,B=410;
    const logarithmic=$("log").checked;
    const xMax=Math.max(1,...points.map(p=>p.stock))*1.08;
    const adjusted=ed?.mode==="adjusted"&&ed.model.ok,plotPrice=p=>adjusted?p.chartPrice:p.price;
    const pMin=Math.min(...points.map(plotPrice)), pMax=Math.max(...points.map(plotPrice));
    const yMin=logarithmic?Math.max(0.001,pMin/1.35):0;
    const yMax=Math.max(yMin*1.5,pMax*(logarithmic?1.4:1.12));
    const xf=logarithmic?Math.log1p:v=>v, yf=logarithmic?Math.log:v=>v;
    const x=n=>L+(R-L)*xf(n)/xf(xMax);
    const y=n=>B-(B-T)*(yf(n)-yf(yMin))/(yf(yMax)-yf(yMin));
    const curveY=n=>Math.max(T-1000,Math.min(B+1000,y(n)));
    const svg=svgElement("svg",{viewBox:`0 0 ${W} ${H}`,role:"group","aria-label":"Nuage de points : stock Cardmarket et prix en euros"});
    const defs=svgElement("defs"),clip=svgElement("clipPath",{id:"rv-plot-clip"});clip.append(svgElement("rect",{x:L,y:T,width:R-L,height:B-T}));defs.append(clip);svg.append(defs);
    const grid=svgElement("g",{"font-size":12,fill:"#a6b8d0"});
    const xt=logarithmic?logTicks(0,xMax,true):linearTicks(0,xMax);
    // On log1p axis, ticks 1 and 2 can collide only at huge scales; thin close labels.
    let priorX=-Infinity;
    for(const v of xt){const xx=x(v);if(xx-priorX<39)continue;priorX=xx;
      grid.append(svgElement("line",{x1:xx,x2:xx,y1:T,y2:B,stroke:"#26374e"}),svgElement("text",{x:xx,y:B+20,"text-anchor":"middle"},num(v)));}
    const yt=logarithmic?logTicks(yMin,yMax):linearTicks(yMin,yMax);
    let priorY=Infinity;
    for(const v of yt){const yy=y(v);if(priorY-yy<21)continue;priorY=yy;
      grid.append(svgElement("line",{x1:L,x2:R,y1:yy,y2:yy,stroke:"#26374e"}),svgElement("text",{x:L-11,y:yy+4,"text-anchor":"end"},num(v)+" €"));}
    grid.append(svgElement("path",{d:`M${L} ${T} V${B} H${R}`,stroke:"#71849d",fill:"none"}),
      svgElement("text",{x:(L+R)/2,y:H-13,"text-anchor":"middle",fill:"#b7c9e0","font-size":13},"Stock total Cardmarket (exemplaires)"+(logarithmic?" · échelle log(1 + stock)":"")),
      svgElement("text",{transform:`translate(18 ${(T+B)/2}) rotate(-90)`,"text-anchor":"middle",fill:"#b7c9e0","font-size":13},(adjusted?"Prix normalisé (€)":"Prix source (€)")+(logarithmic?" · logarithmique":"")));
    svg.append(grid);
    const plot=svgElement("g",{"clip-path":"url(#rv-plot-clip)"});
    if(ed?.model.ok){
      const m=ed.model, start=m.minStock,end=Math.min(m.maxStock,xMax);
      if(end>=start){
        const path=[];
        for(let i=0;i<=100;i++){const v=Math.exp(Math.log(start)+(Math.log(end)-Math.log(start))*i/100), p=m.predict(v);path.push({x:x(v),mid:curveY(p),upper:curveY(p*Math.exp(m.band)),lower:curveY(p/Math.exp(m.band))});}
        const curve=key=>path.map((p,i)=>(i?"L":"M")+p.x.toFixed(2)+" "+p[key].toFixed(2)).join(" ");
        const region=(upper,lower)=>path.map((p,i)=>(i?"L":"M")+p.x.toFixed(2)+" "+(upper==="top"?T:p[upper].toFixed(2))).join(" ")+" "+
          [...path].reverse().map(p=>"L"+p.x.toFixed(2)+" "+(lower==="bottom"?B:p[lower].toFixed(2))).join(" ")+" Z";
        plot.append(svgElement("path",{d:region("top","upper"),fill:"#f98084","fill-opacity":".06"}),svgElement("path",{d:region("lower","bottom"),fill:"#55cd95","fill-opacity":".075"}),
          svgElement("path",{d:region("upper","lower"),fill:"#8eaae2","fill-opacity":".06"}));
        for(const k of ["upper","lower"])plot.append(svgElement("path",{d:curve(k),stroke:"#8194ab","stroke-opacity":".5","stroke-dasharray":"3 5",fill:"none"}));
        plot.append(svgElement("path",{d:curve("mid"),stroke:"#dce7f7","stroke-width":2,"stroke-dasharray":"7 5",fill:"none"}));
      }
    }
    svg.append(plot);
    const dots=svgElement("g");
    for(const p of [...points].sort((a,b)=>(a.signal==="unclassified"?-1:0)-(b.signal==="unclassified"?-1:0))){
      const node=svgElement("circle",{class:"rv-point"+(p.key===selected?" rv-selected":"")+(p.timing==="current"&&p.stockAge>180?" rv-stale":"")+(p.weakPrice?" rv-weak":""),cx:x(p.stock),cy:y(plotPrice(p)),r:p.signal==="normal"||p.signal==="unclassified"?4.8:5.8,
        fill:colors[p.signal],stroke:"#101a29","stroke-width":1.2,tabindex:0,role:"button","aria-label":p.name+", "+eur(p.price)+", "+p.stock+" exemplaires, "+labels[p.signal]});
      node.dataset.key=p.key;node.append(svgElement("title",{},p.name+" — "+eur(p.price)+(adjusted?" (normalisé "+eur(p.chartPrice)+")":"")+" — "+num(p.stock)+" ex. ("+p.stockAge+" j) — "+labels[p.signal]+(p.deviation!==null?" ("+pct(p.deviation)+")":"")));
      node.addEventListener("click",()=>choose(p.key,false));
      node.addEventListener("focus",()=>choose(p.key,false));
      node.addEventListener("keydown",e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();choose(p.key,false);}});
      dots.append(node);
    }
    svg.append(dots);root.append(svg);
  }
  function choose(key,scroll=true){
    selected=key;
    const p=displayPoints().find(r=>r.key===key);
    if(!p)return;
    renderDetail(p);
    for(const n of $("chart").querySelectorAll(".rv-point"))n.classList.toggle("rv-selected",n.dataset.key===key);
    if(scroll)$("detail").scrollIntoView({block:"nearest",behavior:"smooth"});
  }
  function rankButton(p){
    const b=elem("button",p.name,"rv-text-button");b.type="button";b.addEventListener("click",()=>choose(p.key));return b;
  }
  function fillRank(id,points,kind){
    const dest=$(id);dest.replaceChildren();
    if(!points.length){dest.append(elem("p","Aucun signal correspondant aux filtres.","rv-muted"));return;}
    for(const p of points.slice(0,20)){
      const row=elem("div",undefined,"rv-list-row");
      const lhs=elem("div",undefined);lhs.append(rankButton(p),elem("small",p.edition+" · "+p.langue+" · "+eur(p.price)+" · "+num(p.stock)+" ex. · "+p.stockAge+" j"+(p.timing==="atStock"?" (historique)":"")+(p.weakPrice?" · prix peu étayé":"")));
      const rhs=elem("div",undefined,"rv-side");
      if(kind==="peer"){
        rhs.append(elem("strong",num(p.stockRatio*100)+" % du stock médian","rv-under"),elem("small","Médiane "+num(p.peerStock)+" ex. · "+p.peerCount+" comparables · "+p.peerScope));
      }else{
        rhs.append(elem("strong",pct(p.deviation),kind==="under"?"rv-under":"rv-over"),elem("small","Réf. "+eur(p.reference)+" · "+p.confidence));
      }
      row.append(lhs,rhs);dest.append(row);
    }
  }
  function renderRanks(points){
    fillRank("under-list",points.filter(p=>p.signal==="under").sort((a,b)=>a.deviation-b.deviation),"under");
    fillRank("over-list",points.filter(p=>p.signal==="over").sort((a,b)=>b.deviation-a.deviation),"over");
    fillRank("peer-list",points.filter(p=>p.stock>0&&p.stockRatio!==null&&p.stockRatio<=0.67).sort((a,b)=>a.stockRatio-b.stockRatio),"peer");
  }
  function renderTable(points){
    const root=$("table");root.replaceChildren();
    const search=$("search").value.trim().toLocaleLowerCase("fr");
    const rows=points.filter(p=>!search||p.name.toLocaleLowerCase("fr").includes(search)).sort((a,b)=>a.name.localeCompare(b.name,"fr")||a.edition.localeCompare(b.edition));
    for(const p of rows){
      const tr=elem("tr"),name=elem("td");name.append(rankButton(p),elem("small",p.edition+" · "+p.langue+(p.owned?" · En collection":" · Suivie")));
      const signal=elem("td",labels[p.signal],p.signal==="under"?"rv-under":p.signal==="over"?"rv-over":"");signal.append(elem("small",p.confidence));
      if(p.intraSignal&&p.intraSignal!=="unclassified")signal.append(elem("small",p.intraSignal===p.signal&&(p.signal==="under"||p.signal==="over")?"Confirmé en intra-édition (signal statistique)":"Intra-édition : "+labels[p.intraSignal]));
      if(p.weakPrice)signal.append(elem("small","Prix peu étayé"));
      tr.append(name,elem("td",eur(p.price)),elem("td",num(p.stock)),elem("td",p.stockDate+" ("+p.stockAge+" j)"),elem("td",eur(p.reference)),elem("td",p.editionFactor===null?"—":"×"+p.adjustmentFactor.toLocaleString("fr-FR",{maximumFractionDigits:3})),elem("td",pct(p.deviation)),
        elem("td",p.peerStock===null?"—":num(p.peerStock)+" ("+p.peerCount+" · "+p.peerScope+")"),signal);root.append(tr);
    }
    if(!rows.length){const tr=elem("tr"),td=elem("td","Aucune carte correspondant aux filtres.");td.colSpan=9;tr.append(td);root.append(tr);}
  }
  function renderDetail(p){
    const box=$("detail");box.replaceChildren();box.hidden=!p;
    if(!p)return;
    if(p.imageUrl){const img=elem("img");img.src=p.imageUrl;img.alt=p.name;img.loading="lazy";box.append(img);}
    const inner=elem("div",undefined,"rv-detail-body");
    inner.append(elem("h3",p.name+" — "+p.edition+" · "+p.langue),elem("p",p.priceLabel+" : "+eur(p.price)+" · date "+p.priceDate+" · écart prix/stock "+p.priceGap+" j"+(p.evidenceDate&&p.evidenceDate!==p.priceDate?" · observation "+p.evidenceDate:"")),
      elem("p","Stock total : "+num(p.stock)+" ex. · relevé du "+p.stockDate+" ("+p.stockAge+" j)"+
        (p.previousDate?" · précédent : "+num(p.previousStock)+" ex. le "+p.previousDate+(p.stockChange!==null?" ("+pct(p.stockChange)+")":""):" · aucun relevé précédent")),
      elem("p",p.timing==="current"?"Fraîcheur du stock : "+p.freshness.label+" · coefficient indicatif "+Math.round(p.freshness.factor*100)+" % (pas une probabilité).":"Analyse historique : ni le prix ni le stock ne sont présentés comme actuels."),
      elem("p",labels[p.signal]+(p.reference!==null?" · référence : "+eur(p.reference)+" · écart : "+pct(p.deviation)+" · "+p.confidence:" · pas de référence suffisamment étayée"),p.signal==="under"?"rv-under":p.signal==="over"?"rv-over":""),
      elem("p",p.peerStock===null?"Pas assez de cartes de prix comparable.":"Stock médian à prix comparable : "+num(p.peerStock)+" ex. ("+p.peerCount+" autres cartes ; ratio ×"+num(p.stockRatio)+" ; "+p.peerScope+")."));
    if(p.comparisonMode==="adjusted"&&p.editionFactor!==null)inner.append(elem("p","Prix normalisé (graphique) : "+eur(p.chartPrice)+" · facteur combiné édition/langue ×"+num(p.adjustmentFactor)+" · effet édition seul ×"+num(p.editionFactor)+" · "+p.editionN+" stocks positifs dans l’édition, "+p.cohortN+" dans l’édition/langue. La référence réelle et le prix source restent en euros non normalisés."));
    if(p.intraSignal)inner.append(elem("p","Comparaison intra-édition : "+labels[p.intraSignal]+(p.intraDeviation!==null?" ("+pct(p.intraDeviation)+")":"")));
    if(p.priceConfidence!==null)inner.append(elem("p","Confiance du moteur de prix existant : "+num(p.priceConfidence)+"/100 (distincte de la confiance statistique)."));
    if(p.weakPrice)inner.append(elem("p","Prix peu étayé : signal à confirmer avant toute décision."));
    else if(p.priceQuality==="historical")inner.append(elem("p","Snapshot historique : qualité du modèle de prix à cette date non documentée ici."));
    const link=elem("a","Ouvrir les observations de cette carte (puis charger)");const url=new URL("market-observations.html",location.href);
    url.searchParams.set("rvCard",p.name);url.searchParams.set("rvEdition",p.edition);url.searchParams.set("rvLanguage",p.langue==="Toutes"?p.stockLanguage:p.langue);
    link.href=url.href;inner.append(link);box.append(inner);
  }
  $("api").value=localGet("mtgApiUrl")||DEFAULT_API;
  $("password").value=localGet("mtgAdminPassword")||"";
  $("connect").addEventListener("submit",load);
  for(const id of ["mode","language","age","italian","timing","comparison","weak"])$(id).addEventListener("change",()=>rebuild());
  for(const id of ["edition","filter-edition","min","max","owned","log"])$(id).addEventListener("change",()=>render());
  $("search").addEventListener("input",()=>renderTable(displayPoints()));
})();
