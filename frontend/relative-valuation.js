(function () {
  "use strict";
  const M=window.RelativeValuation, $=id=>document.getElementById("rv-"+id);
  const eur=n=>n===null||!Number.isFinite(n)?"—":n.toLocaleString("fr-FR",{minimumFractionDigits:2,maximumFractionDigits:2})+" €";
  const num=n=>n===null||!Number.isFinite(n)?"—":n.toLocaleString("fr-FR",{maximumFractionDigits:1});
  const pct=n=>n===null||!Number.isFinite(n)?"—":(n>0?"+":"")+n.toLocaleString("fr-FR",{maximumFractionDigits:1})+" %";
  const referenceRatio=n=>n===null||n===undefined||!Number.isFinite(n)||n<0?"—":"×"+n.toLocaleString("fr-FR",{minimumFractionDigits:2,maximumFractionDigits:2});
  const ratioText=p=>Number.isFinite(p.price)&&Number.isFinite(p.reference)&&p.reference>0?referenceRatio(p.price/p.reference):"—";
  const labels={under:"Prix faible relativement au stock",over:"Prix élevé relativement au stock",normal:"Dans la bande",unclassified:"Non classée"};
  const colors={under:"#41bdc0",over:"#ebb06a",normal:"#75a9e8",unclassified:"#8792a6"};
  const DEFAULT_API="https://mtg-portfolio-lac.vercel.app/api/market-data";
  let source=null, prepared=null, editions=[], selected=null, loaded=false, buildVersion=0;
  let discovery=null, discoveryPage=0, printCache=new Map();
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
    resetEvolution();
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
      const [checklist,catalogue,variantMap]=await Promise.allSettled([getJson("data/edition-checklist.json"),getJson("data/relative-discovery.json"),getJson("data/relative-variant-map.json")]);
      source.checklist=checklist.status==="fulfilled"?checklist.value:null;
      source.catalogue=catalogue.status==="fulfilled"?catalogue.value:null;
      source.variantMap=variantMap.status==="fulfilled"?variantMap.value:null;
      printCache=new Map();discovery=M.discoveries(source);discoveryPage=0;
      fillCatalogueControls();
      loaded=true;selected=null;
      initEvolution();
      await rebuild(true);
      renderDiscovery();renderPrintings();
      if(prepared)status(num(prepared.total)+" impressions relevées dans Turso · "+num(s.stocks.length)+" relevés de stock · export des prix : "+(String(w.generatedAt||"").slice(0,10)||"date inconnue")+". Données chargées en lecture seule.");
    }catch(err){
      ++buildVersion;source=null;prepared=null;editions=[];selected=null;loaded=false;historyStatus("");discovery=null;printCache.clear();renderDiscovery();renderPrintings();
      resetEvolution();
      $("edition").replaceChildren(option("","Données indisponibles"));
      render();status("Erreur : "+err.message,true);
    }finally{$("load").disabled=false;}
  }
  function historyStatus(message="",error=false){
    const node=$("history-status");node.hidden=!message;node.textContent=message;node.dataset.error=String(error);
  }
  function historyFile(data,name){
    if(!data.historyFiles)data.historyFiles=new Map();
    if(!data.historyFiles.has(name))data.historyFiles.set(name,getJson("data/"+name).then(value=>{if(!Array.isArray(value))throw Error("Historique invalide : "+name);return value;}));
    return data.historyFiles.get(name);
  }
  async function ensureHistory(data){
    if(data.historyPromise)return data.historyPromise;
    data.historyPromise=Promise.allSettled([historyFile(data,"estimated-price-history.json"),historyFile(data,"tracked-price-history.json")]).then(results=>{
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
      historyStatus("Lecture des historiques NM/EX publiés…");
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
    $("filter-edition").disabled=intraMode(comparison);
    $("filter-edition").value=!intraMode(comparison)&&filterNames.has(prevFilter)?prevFilter:"*";
    $("edition").replaceChildren();
    if(intraMode(comparison)||editions.length!==1)$("edition").append(option("*","Toutes références · classements"));
    for(const e of [...editions].sort((a,b)=>a.name.localeCompare(b.name,"fr"))){
      $("edition").append(option(e.key,e.name+" ("+e.points.length+")"));
    }
    $("edition").value=(!first&&((prev==="*"&&(intraMode(comparison)||editions.length!==1))||editions.some(e=>e.key===prev)))?prev:(editions[0]?.key||"*");
    selected=null;render();
  }
  const intraMode=m=>m==="intra"||m==="intraEdition";
  function priceBounds(){
    return {min:$("min").value===""?0:Number($("min").value),max:$("max").value===""?Infinity:Number($("max").value)};
  }
  function displayPoints(){
    const {min,max}=priceBounds();
    if(!Number.isFinite(min)||min<0||max<min||max<=0)return [];
    return editions.filter(e=>$("edition").value==="*"||e.key===$("edition").value).flatMap(e=>e.points)
            .filter(p=>p.price>=min&&p.price<=max&&(!$("owned").checked||p.owned)&&
        (intraMode($("comparison").value)||$("filter-edition").value==="*"||p.editionKey===$("filter-edition").value||$("filter-edition").value===""));
  }
  function render(){
    const points=displayPoints(),all=$("edition").value==="*",ed=editions.find(e=>e.key===$("edition").value),comparison=$("comparison").value;
    $("peer-note").textContent=comparison==="adjusted"?"Même édition et langue en priorité ; sinon comparaison globale à prix normalisé (si modèle ajusté disponible). Au moins 3 autres cartes, entre ⅔ et 1,5 fois le prix comparable.":comparison==="raw"?"Comparaison globale brute : au moins 3 autres cartes entre ⅔ et 1,5 fois le prix source. Les éditions ne sont pas corrigées.":comparison==="intraEdition"?"Même édition, langues regroupées : au moins 3 autres cartes à prix source comparable. Effet langue non corrigé.":"Même édition et langue : au moins 3 autres cartes entre ⅔ et 1,5 fois le prix source.";
    $("total").textContent=loaded?num(points.length):"—";
    $("under").textContent=loaded?num(points.filter(p=>p.signal==="under").length):"—";
    $("over").textContent=loaded?num(points.filter(p=>p.signal==="over").length):"—";
    $("unclassified").textContent=loaded?num(points.filter(p=>p.signal==="unclassified").length):"—";
    $("scope").textContent="Périmètre : cartes possédées ou suivies, Unlimited au bloc Urza, hors Alpha/Beta et Power 9. Stock total, toutes langues et tous états, hors foil. "+($("mode").value==="trend"?"Le Trend n'est pas spécifique à une langue ou un état.":"Prix "+$("mode").value.slice(0,2)+" par langue ; stock non filtré par grade/langue.")+" "+($("timing").value==="atStock"?"Comparaison historique par semestre, à la date du relevé.":"Prix actuel confronté au dernier stock connu ; décalage potentiellement jusqu'à un an.");
    const summary=prepared?prepared.skipped:null;
    $("sample").textContent=ed?"Échantillon de référence : "+ed.model.n+" stocks positifs":loaded?(intraMode(comparison)?"Comparaison intra-édition":"Comparaison globale par période"):"Aucun relevé chargé";
    $("coverage").textContent=summary?
      prepared.universe+" impressions possédées/suivies dans le périmètre · "+prepared.total+" impressions relevées · "+prepared.rows.length+" avec prix compatible · "+points.length+" affichées (filtres de courbe/prix/collection) · "+summary.stale+" trop anciennes / dates invalides · "+summary.missingPrice+" sans prix compatible ou récent · "+summary.outsideUniverse+" non suivies/non possédées · "+summary.excluded+" hors périmètre · "+summary.conflict+" conflits de stock · "+summary.weakExcluded+" prix peu étayés écartés.":"";
    if(!loaded)$("fit-note").textContent="Charge les observations pour calculer une référence.";
    else if(all)$("fit-note").textContent="Choisis une référence pour afficher sa courbe. Les classements restent séparés par référence.";
    else if(!ed)$("fit-note").textContent="Aucun prix compatible et récent pour cette édition et ce mode.";
    else $("fit-note").textContent=ed.model.ok?
      ed.model.n+" cartes de référence · "+(comparison==="adjusted"?ed.model.editionCount+" éditions · pente commune basée sur "+ed.model.withinN+" cartes · corrélation intra-groupes ":comparison==="raw"?"Diagnostic non ajusté · corrélation brute ":"Corrélation intra-édition ")+num(ed.model.rho)+" · bande robuste ×"+num(Math.exp(ed.model.band))+" · relevés âgés de "+Math.min(...ed.points.map(p=>p.stockAge))+" à "+Math.max(...ed.points.map(p=>p.stockAge))+" jours. "+(comparison==="intraEdition"?"Langues regroupées, prix source non corrigés. ": "")+(comparison==="adjusted"?"Axe prix normalisé ; prix source et référence réelle dans les résultats.":"Courbe indicative."):
      ed.model.reason+" Les points restent affichés au prix source ; la comparaison directe de stocks reste disponible si assez de pairs.";
    if(!points.some(p=>p.key===selected))selected=null;
    renderChart(ed,points,all);
    renderChartSearch(points,all);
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
    // Match the actual plot container, so the SVG uses the available width
    // instead of being letterboxed by a fixed max-height.
    const W=Math.max(790,Math.round(root.clientWidth||1440)),H=W>=1100?700:Math.max(460,Math.round(W*.58)),L=105,R=W-32,T=32,B=H-65;
    const logarithmic=$("log").checked;
    const minStock=Math.min(...points.map(p=>p.stock));
    const xMin=$("zero-origin").checked||minStock===0?0:minStock*.85;
    const xMax=Math.max(xMin+1,1,...points.map(p=>p.stock))*1.12;
    const adjusted=ed?.mode==="adjusted"&&ed.model.ok,plotPrice=p=>adjusted?p.chartPrice:p.price;
    const pMin=Math.min(...points.map(plotPrice)), pMax=Math.max(...points.map(plotPrice));
    const yMin=logarithmic?Math.max(0.001,pMin/1.35):0;
    const yMax=Math.max(yMin*1.5,pMax*(logarithmic?1.4:1.12));
    const xf=logarithmic?Math.log1p:v=>v, yf=logarithmic?Math.log:v=>v;
    const x=n=>L+(R-L)*(xf(n)-xf(xMin))/(xf(xMax)-xf(xMin));
    const y=n=>B-(B-T)*(yf(n)-yf(yMin))/(yf(yMax)-yf(yMin));
    const curveY=n=>Math.max(T-1000,Math.min(B+1000,y(n)));
    const svg=svgElement("svg",{viewBox:`0 0 ${W} ${H}`,role:"group","aria-label":"Nuage de points : stock Cardmarket et prix en euros"});
    const defs=svgElement("defs"),clip=svgElement("clipPath",{id:"rv-plot-clip"});clip.append(svgElement("rect",{x:L,y:T,width:R-L,height:B-T}));defs.append(clip);svg.append(defs);
    const grid=svgElement("g",{"font-size":12,fill:"#a6b8d0"});
    const xt=logarithmic?logTicks(xMin,xMax,xMin===0):linearTicks(xMin,xMax);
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
      const m=ed.model, start=Math.max(m.minStock,xMin),end=Math.min(m.maxStock,xMax);
      if(end>=start){
        const path=[];
        for(let i=0;i<=100;i++){const v=Math.exp(Math.log(start)+(Math.log(end)-Math.log(start))*i/100), p=m.predict(v);path.push({x:x(v),mid:curveY(p),upper:curveY(p*Math.exp(m.band)),lower:curveY(p/Math.exp(m.band))});}
        const curve=key=>path.map((p,i)=>(i?"L":"M")+p.x.toFixed(2)+" "+p[key].toFixed(2)).join(" ");
        const region=(upper,lower)=>path.map((p,i)=>(i?"L":"M")+p.x.toFixed(2)+" "+(upper==="top"?T:p[upper].toFixed(2))).join(" ")+" "+
          [...path].reverse().map(p=>"L"+p.x.toFixed(2)+" "+(lower==="bottom"?B:p[lower].toFixed(2))).join(" ")+" Z";
        plot.append(svgElement("path",{d:region("top","upper"),fill:"#ebb06a","fill-opacity":".06"}),svgElement("path",{d:region("lower","bottom"),fill:"#41bdc0","fill-opacity":".075"}),
          svgElement("path",{d:region("upper","lower"),fill:"#8eaae2","fill-opacity":".06"}));
        for(const k of ["upper","lower"])plot.append(svgElement("path",{d:curve(k),stroke:"#8194ab","stroke-opacity":".5","stroke-dasharray":"3 5",fill:"none"}));
        plot.append(svgElement("path",{d:curve("mid"),stroke:"#dce7f7","stroke-width":2,"stroke-dasharray":"7 5",fill:"none"}));
      }
    }
    svg.append(plot);
    const dots=svgElement("g");
    const query=M.baseName($("chart-search").value||"");
    const match=p=>query.length>=2&&M.baseName(p.name).includes(query);
    for(const p of [...points].sort((a,b)=>Number(match(a))-Number(match(b))||(a.signal==="unclassified"?-1:0)-(b.signal==="unclassified"?-1:0))){
      const node=svgElement("circle",{class:"rv-point"+(p.key===selected?" rv-selected":"")+(p.timing==="current"&&p.stockAge>180?" rv-stale":"")+(p.weakPrice?" rv-weak":"")+(query.length>=2?(match(p)?" rv-point-match":" rv-point-muted"):""),cx:x(p.stock),cy:y(plotPrice(p)),r:p.signal==="normal"||p.signal==="unclassified"?4.8:5.8,
        fill:colors[p.signal],stroke:"#101a29","stroke-width":1.2,tabindex:0,role:"button","aria-label":p.name+", "+eur(p.price)+", "+p.stock+" exemplaires, "+labels[p.signal]+", "+p.edition+" · "+p.langue});
      node.dataset.key=p.key;node.append(svgElement("title",{},p.name+" · "+p.edition+" · "+p.langue+" — "+eur(p.price)+(adjusted?" (normalisé "+eur(p.chartPrice)+")":"")+" — "+num(p.stock)+" ex. ("+p.stockAge+" j) — "+labels[p.signal]+(p.deviation!==null?" ("+ratioText(p)+" la référence)":"")));
      node.addEventListener("click",()=>choose(p.key,false));
      node.addEventListener("focus",()=>choose(p.key,false));
      node.addEventListener("keydown",e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();choose(p.key,false);}});
      dots.append(node);
    }
    svg.append(dots);root.append(svg);
  }
  const exclusionLabels={
    excluded:"Hors périmètre ou édition désactivée",outsideUniverse:"Stock présent mais impression non possédée / non suivie",
    stale:"Relevé trop ancien ou date future",missingPrice:"Pas de prix compatible avec le grade, la langue ou la date sélectionnés",
    conflict:"Plusieurs stocks contradictoires à la même date",weakExcluded:"Prix peu étayé exclu par le filtre",
    invalidStock:"Relevé invalide (date ou quantité)",noStock:"Aucun relevé de stock valide"
  };
  function renderChartSearch(visible,all){
    const node=$("chart-matches"),q=M.baseName($("chart-search").value||"");
    node.replaceChildren();node.hidden=!loaded||q.length<2;
    if(node.hidden||!prepared)return;
    const shown=new Set(visible.map(p=>p.key)),byKey=new Map(prepared.rows.map(p=>[p.key,p]));
    const results=(prepared.diagnostics||[]).filter(r=>M.baseName(r.name).includes(q))
      .sort((a,b)=>Number(M.baseName(b.name)===q)-Number(M.baseName(a.name)===q)||a.name.localeCompare(b.name)||a.edition.localeCompare(b.edition));
    if(!results.length){node.append(elem("p","Aucune impression correspondant à cette recherche dans les relevés ni le suivi."));return;}
    const {min,max}=priceBounds();
    for(const r of results.slice(0,20)){
      const row=elem("div",undefined,"rv-chart-match"),p=byKey.get(r.key);
      let description=exclusionLabels[r.reason]||"Non disponible";
      if(p){
        const reasons=[];
        if(p.price<min||p.price>max||max<min)reasons.push("hors limites de prix");
        if($("owned").checked&&!p.owned)reasons.push("hors collection");
        if(!shown.has(r.key)&&!reasons.length)reasons.push("autre édition / référence");
        if(all)reasons.push("choisir une courbe");
        description=eur(p.price)+" · "+num(p.stock)+" ex. · "+(reasons.length?reasons.join(" ; "):"Visible");
      }
      row.append(elem("span",r.name+" — "+r.edition+(p?" · "+p.langue:"")+" · "+description));
      if(p){
        const b=elem("button",shown.has(r.key)&&!all?"Localiser":"Afficher","rv-text-button");b.type="button";
        b.addEventListener("click",()=>{
          const group=editions.find(e=>e.points.some(v=>v.key===r.key));if(!group)return;
          $("edition").value=group.key;
          if(!intraMode($("comparison").value))$("filter-edition").value="*";
          const bounds=priceBounds();
          if(p.price<bounds.min||p.price>bounds.max||bounds.max<bounds.min){$("min").value="";$("max").value="";}
          if($("owned").checked&&!p.owned)$("owned").checked=false;
          render();choose(r.key,false);
        });row.append(b);
      }
      node.append(row);
    }
    if(results.length>20)node.append(elem("p",results.length+" impressions trouvées ; précise le nom pour voir les autres."));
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
        rhs.append(elem("strong",ratioText(p),kind==="under"?"rv-under":"rv-over"),elem("small","Réf. statistique "+eur(p.reference)+" · Échantillon : "+p.confidence));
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
      const signal=elem("td",labels[p.signal],p.signal==="under"?"rv-under":p.signal==="over"?"rv-over":"");signal.append(elem("small","Échantillon : "+p.confidence));
      if(p.intraSignal&&p.intraSignal!=="unclassified")signal.append(elem("small",p.intraSignal===p.signal&&(p.signal==="under"||p.signal==="over")?"Même positionnement en intra-édition":"Intra-édition : "+labels[p.intraSignal]));
      if(p.weakPrice)signal.append(elem("small","Prix peu étayé"));
      tr.append(name,elem("td",eur(p.price)),elem("td",num(p.stock)),elem("td",p.stockDate+" ("+p.stockAge+" j)"),elem("td",eur(p.reference)),elem("td",p.editionFactor===null?"—":"×"+p.adjustmentFactor.toLocaleString("fr-FR",{maximumFractionDigits:3})),elem("td",ratioText(p)),
        elem("td",p.peerStock===null?"—":num(p.peerStock)+" ("+p.peerCount+" · "+p.peerScope+")"),signal,elem("td",pct(p.reprintDeviation??null),p.reprintSignal==="under"?"rv-under":p.reprintSignal==="over"?"rv-over":""));root.append(tr);
    }
    if(!rows.length){const tr=elem("tr"),td=elem("td","Aucune carte correspondant aux filtres.");td.colSpan=10;tr.append(td);root.append(tr);}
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
      elem("p",labels[p.signal]+(p.reference!==null?" · référence statistique : "+eur(p.reference)+" · rapport prix/référence : "+ratioText(p)+" · Échantillon : "+p.confidence:" · pas de référence suffisamment étayée"),p.signal==="under"?"rv-under":p.signal==="over"?"rv-over":""),
      elem("p",p.peerStock===null?"Pas assez de cartes de prix comparable.":"Stock médian à prix comparable : "+num(p.peerStock)+" ex. ("+p.peerCount+" autres cartes ; ratio ×"+num(p.stockRatio)+" ; "+p.peerScope+")."));
    if(p.comparisonMode==="adjusted"&&p.editionFactor!==null)inner.append(elem("p","Prix normalisé (graphique) : "+eur(p.chartPrice)+" · facteur combiné édition/langue ×"+num(p.adjustmentFactor)+" · effet édition seul ×"+num(p.editionFactor)+" · "+p.editionN+" stocks positifs dans l’édition, "+p.cohortN+" dans l’édition/langue. La référence réelle et le prix source restent en euros non normalisés."));
    if(p.intraSignal)inner.append(elem("p","Comparaison intra-édition : "+labels[p.intraSignal]+(p.intraDeviation!==null?" ("+pct(p.intraDeviation)+")":"")));
    if(p.priceConfidence!==null)inner.append(elem("p","Confiance du moteur de prix existant : "+num(p.priceConfidence)+"/100 (distincte de la confiance statistique)."));
    if(p.weakPrice)inner.append(elem("p","Prix peu étayé : les preuves propres à ce prix sont limitées."));
    else if(p.priceQuality==="historical")inner.append(elem("p","Snapshot historique : qualité du modèle de prix à cette date non documentée ici."));
    if(p.reprintDeviation!==null&&p.reprintDeviation!==undefined)inner.append(elem("p","Même carte, autres éditions : "+eur(p.reprintReference)+" · écart "+pct(p.reprintDeviation)+" · "+p.reprintPeers+" autre(s) édition(s) · "+p.reprintQuality));
    const compare=elem("button","Comparer les éditions de cette carte","rv-text-button");compare.type="button";
    compare.addEventListener("click",()=>{$("print-name").value=p.name;renderPrintings();$("print-form").scrollIntoView();});inner.append(compare);
    const evo=elem("button","Voir l’historique prix et stock","rv-text-button");evo.type="button";
    evo.addEventListener("click",()=>openEvolution(M.evolutionKey({nomCarte:p.name,edition:p.edition}),p.langue));inner.append(evo);
    const link=elem("a","Ouvrir les observations de cette carte (puis charger)");const url=new URL("market-observations.html",location.href);
    url.searchParams.set("rvCard",p.name);url.searchParams.set("rvEdition",p.edition);url.searchParams.set("rvLanguage",p.langue==="Toutes"?p.stockLanguage:p.langue);
    link.href=url.href;inner.append(link);box.append(inner);
  }
  $("api").value=localGet("mtgApiUrl")||DEFAULT_API;
  $("password").value=localGet("mtgAdminPassword")||"";
  $("connect").addEventListener("submit",load);
  function emptyTable(node,message,cols){
    const tr=elem("tr"),td=elem("td",message);td.colSpan=cols;tr.append(td);node.replaceChildren(tr);
  }
  function editionLink(c){
    const a=elem("a","Suivre dans Administration"),url=new URL("admin.html",location.href);
    url.hash="trackNomCarte";a.title="Carte : "+c.name+" · "+c.edition+" · "+c.language;
    // Do not invent a Cardmarket version number for artwork variants.
    if(c.canPrefill===true||(c.variantCount===1&&c.status!=="ambiguous")){
      url.searchParams.set("rvTrackName",c.name);url.searchParams.set("rvTrackEdition",c.edition);url.searchParams.set("rvTrackLanguage",c.language);
      url.searchParams.set("rvTrackMode",c.priceType==="indicative"?"automatic":"manual");
    }
    a.href=url.href;return a;
  }
  function fillCatalogueControls(){
    const rows=M.catalogueRows(source),names=new Map();
    for(const c of [...rows,...source.watchlist,...source.trackedCards]){
      if(!M.excluded(c,true)&&c.nomCarte)names.set(M.baseName(c.nomBase||c.nomCarte),String(c.nomBase||c.nomCarte).replace(/\s*\(V\.\d+\)\s*$/i,""));
    }
    $("print-names").replaceChildren();
    for(const name of [...names.values()].sort((a,b)=>a.localeCompare(b)))$("print-names").append(option(name,name));
    const namesByEdition=new Map(rows.map(c=>[M.editionKey(c.edition),c.edition]));
    $("discovery-edition").replaceChildren(option("*","Toutes éditions"));
    for(const [key,name] of [...namesByEdition].sort((a,b)=>a[1].localeCompare(b[1])))$("discovery-edition").append(option(key,name));
    $("discovery-edition").value="*";
  }
  function renderPrintings(){
    const root=$("print-table"),query=$("print-name").value.trim(),grade=$("print-grade").value||"NM";
    if(!source||!query){emptyTable(root,"Choisis une carte.",6);$("print-note").textContent=source?"Choisis une carte pour comparer ses impressions.":"Charge d'abord les données.";return;}
    if(!printCache.has(grade))printCache.set(grade,M.analyze(M.prepare(source,{mode:grade+"Estimated",includeItalian:true}).rows,"adjusted").flatMap(e=>e.points));
    const rows=M.comparePrintings(source,query,grade,{adjustedPoints:printCache.get(grade)});
    if(!rows.length){emptyTable(root,"Aucune carte avec ce nom exact dans le périmètre.",6);$("print-note").textContent="Choisis un nom anglais dans les suggestions.";return;}
    root.replaceChildren();
    const favourable=rows.filter(r=>r.adjusted?.reprintSignal==="under"&&!r.adjusted.reprintQuality?.startsWith("Fragile")).sort((a,b)=>a.adjusted.reprintDeviation-b.adjusted.reprintDeviation)[0];
    const cheapest=rows.filter(r=>r.priceType==="estimated"&&r.price!==null&&!r.weak).sort((a,b)=>a.price-b.price)[0];
    $("print-note").textContent=rows.length+" impression(s) · "+(favourable?"Écart relatif le plus faible : "+favourable.edition+" ("+pct(favourable.adjusted.reprintDeviation)+", "+favourable.adjusted.reprintQuality+"). ":"Aucun écart entre éditions suffisamment documenté par les stocks comparables. ")+(cheapest?"Prix "+grade+" estimé le plus bas parmi les estimations étayées : "+cheapest.edition+" ("+eur(cheapest.price)+"). ":"")+"Les prix indicatifs/proxy ne sont pas comparés comme des prix "+grade+".";
    for(const r of rows){
      const tr=elem("tr"),identity=elem("td",r.edition),price=elem("td",eur(r.price)),stock=elem("td",num(r.stock)),relative=elem("td",pct(r.adjusted?.reprintDeviation??null),r.adjusted?.reprintSignal==="under"?"rv-under":r.adjusted?.reprintSignal==="over"?"rv-over":""),quality=elem("td");
      identity.append(elem("small",r.name+(!r.verifiedVersion&&r.collectorNumber?" · #"+r.collectorNumber:"")+" · "+r.language));
      const priceLabel=r.priceType==="estimated"?grade+" estimé":r.priceType==="proxy"?"Proxy "+r.sourceEdition+" · à vérifier":r.priceType==="indicative"?(r.priceSource||"Scryfall EUR")+" · sans grade":"Prix indisponible";
      price.append(elem("small",priceLabel+(r.priceDate?" · "+r.priceDate:""),r.priceType==="proxy"?"rv-caution":""));
      if(r.stockDate)stock.append(elem("small",r.stockDate+" · "+r.stockAge+" j",r.stockAge>180?"rv-caution":""));
      if(r.adjusted?.reprintPeers)relative.append(elem("small",r.adjusted.reprintPeers+" autre(s) édition(s) · "+r.adjusted.reprintQuality));
      quality.append(elem("small",r.owned?"En collection":r.tracked?"Suivie":r.status==="ambiguous"?"Variante à vérifier":"Non suivie"));
      if(r.priceType==="estimated"&&r.weak)quality.append(elem("small","Prix peu étayé","rv-caution"));
      if(!r.tracked)quality.append(editionLink(r));
      const key=M.evolutionKey({nomCarte:r.name,edition:r.edition});
      if(evoEntries.some(e=>e.key===key)){const b=elem("button","Historique","rv-text-button");b.type="button";b.addEventListener("click",()=>openEvolution(key,r.language));quality.append(b);}
      tr.append(identity,price,stock,elem("td",r.adjusted?ratioText(r.adjusted):"—"),relative,quality);root.append(tr);
    }
  }
  function renderDiscovery(){
    const root=$("discovery-table"),note=$("discovery-note");
    if(!discovery){note.textContent="Catalogue et suivi non chargés.";emptyTable(root,"Aucune donnée chargée.",5);$("discovery-page").textContent="—";$("discovery-next").disabled=true;$("discovery-prev").disabled=true;return;}
    const mode=$("discovery-mode").value||"above",edition=$("discovery-edition").value||"*";
    const rawQuery=$("discovery-search").value.trim(),versionQuery=rawQuery.match(/\(?\bv\.?\s*(\d+)\)?\s*$/i);
    const query=M.baseName(versionQuery?rawQuery.slice(0,versionQuery.index).trim():rawQuery);
    const direct=discovery.above.filter(c=>c.priceType!=="proxy"),proxy=discovery.above.filter(c=>c.priceType==="proxy"),crossed=direct.filter(c=>c.crossedAt);
    const nm=discovery.nm||[],near=discovery.near||[];
    note.textContent=discovery.covered+" impressions cataloguées · "+direct.length+" au seuil (prix indicatif propre) · "+nm.length+" candidates NM/EX à vérifier · "+near.length+" autres Trends de 3 à 5 € · "+crossed.length+" franchissements constatés · "+proxy.length+" candidates proxy à vérifier · "+discovery.missing.length+" sans prix récent ou proxy sous le seuil. Aucun suivi n'est ajouté ou retiré automatiquement.";
    if(!source.variantMap?.versionMatches&&!source.catalogue?.versionMatches)note.textContent+=" Correspondances V.x indisponibles : numéros du catalogue affichés à vérifier.";
    if(!source.catalogue?.rows?.length)note.textContent+=" Premier relevé ou export quotidien indisponible : le catalogue existant est utilisé ; pas de franchissement inventé.";
    const rows=(mode==="missing"?discovery.missing:mode==="proxy"?proxy:mode==="crossed"?crossed:mode==="nm"?nm:mode==="near"?near:[...direct,...nm,...proxy]).filter(c=>(edition==="*"||M.editionKey(c.edition)===edition)&&(!query||M.baseName(c.nomCarte).includes(query))&&(!versionQuery||c.verifiedVersion==="V."+Number(versionQuery[1])));
    const size=50,pages=Math.max(1,Math.ceil(rows.length/size));discoveryPage=Math.min(discoveryPage,pages-1);
    $("discovery-page").textContent=(discoveryPage+1)+" / "+pages+" · "+rows.length+" résultats";
    $("discovery-prev").disabled=discoveryPage===0;$("discovery-next").disabled=discoveryPage>=pages-1;
    if(!rows.length){emptyTable(root,"Aucune carte correspondant à cette sélection.",5);return;}
    root.replaceChildren();
    for(const c of rows.slice(discoveryPage*size,(discoveryPage+1)*size)){
      const tr=elem("tr"),identity=elem("td",c.trackName||c.nomCarte),action=elem("td");
      identity.append(elem("small",c.edition+" · "+c.language+(!c.verifiedVersion&&c.collectorNumber?" · #"+c.collectorNumber:"")));
      const compare=elem("button","Comparer","rv-text-button");compare.type="button";compare.addEventListener("click",()=>{$("print-name").value=c.trackName||c.nomCarte;renderPrintings();$("print-form").scrollIntoView();});identity.append(compare);
      const label=c.priceType==="proxy"?"Proxy "+c.sourceEdition:c.priceType==="indicative"?(c.priceSource||"Scryfall EUR")+" · sans grade":"Pas de prix propre";
      action.append(elem("small",c.status==="ambiguous"?"Variante / association à vérifier":"Non suivie"),editionLink({...c,name:c.trackName||c.nomCarte}));
      const price=elem("td",eur(positivePrice(c.price))),sourceCell=elem("td",label+(c.priceDate?" · "+c.priceDate:""),c.priceType==="proxy"?"rv-caution":"");
      let state=mode==="missing"?"À vérifier":c.crossedAt?"Franchi le "+c.crossedAt:c.priceType==="proxy"?"À vérifier manuellement":"Au seuil · date de franchissement inconnue";
      const check=c.nmCheck;
      if(check?.kind==="observed"){
        price.append(elem("small",check.grade+" observé : "+eur(check.price)));
        sourceCell.append(elem("small","Relevé de cette impression · "+check.date));
        state=check.grade+" relevé ≥ 5 € · à actualiser";
      }else if(check?.kind==="cohort"){
        price.append(elem("small","NM indicatif médian : "+eur(check.midpoint)),elem("small","Scénario haut (P75) : "+eur(check.high)));
        sourceCell.append(elem("small",check.count+" comparables NM / Trend · même édition et langue"));
        state=check.strong?"NM médian indicatif ≥ 5 € · à vérifier":"NM possible ≥ 5 € · à vérifier";
      }else if(check?.kind==="near"){
        state="NM non mesuré · à vérifier";
      }
      tr.append(identity,price,sourceCell,elem("td",state,check?"rv-caution":""),action);root.append(tr);
    }
  }
  // Historical comparison is separate from the cross-sectional regression.
  let evoEntries=[],evoToken=0,evoIndex=null,evoOverview=[],evoActiveGap=30,evoOverviewReady=false;
  const evoModeLabel={NMEstimated:"NM estimé",EXEstimated:"EX estimé",NMObserved:"NM observé",EXObserved:"EX observé",trend:"Trend Cardmarket (sans grade ni langue)"};
  function evoStatus(message,error=false){const n=$("evo-status");n.textContent=message;n.dataset.error=String(error);}
  function clearEvoResult(){
    ++evoToken;$("evo-load").disabled=false;$("evo-result").hidden=true;evoOverview=[];evoOverviewReady=false;
    $("evo-summary").replaceChildren();$("evo-chart").replaceChildren();$("evo-table").replaceChildren();
    renderEvoOverview();
  }
  function resetEvolution(){
    clearEvoResult();evoEntries=[];evoIndex=null;renderStockMovement(false);
    $("evo-print").replaceChildren(option("","Charge les données"));$("evo-print").value="";
    $("evo-language").replaceChildren(option("auto","Auto (fixe pour la série)"));$("evo-language").value="auto";
    $("evo-load").disabled=true;
    evoStatus("Charge les données puis choisis une impression. Les historiques volumineux ne sont chargés qu'à la demande.");
  }
  function initEvolution(){
    evoEntries=M.evolutionCatalogue(source);evoIndex=null;renderStockMovement(true);
    $("evo-search").value="";fillEvoPrints();
    $("evo-load").disabled=!evoEntries.length;
    evoStatus(evoEntries.length+" impressions possédées ou suivies · "+evoEntries.filter(e=>e.stocks.length>=2).length+" avec au moins deux dates de stock. Choisis une impression.");
  }
  function renderStockMovement(ready=true){
    const note=$("stock-movement-note"),body=$("stock-movement-table");
    if(!ready){note.textContent="Charge les données pour calculer le bilan.";emptyTable(body,"Aucune donnée chargée.",5);return;}
    const all=$("stock-movement-window").value==="all";
    const m=M.stockMovementOverview(evoEntries,all?1:10,all?Infinity:21);
    note.textContent=m.repeated+" impressions avec au moins deux dates · "+m.pairs+" paires valides "+(all?"(tous intervalles)":"(10–21 j)")+
      " · "+m.invalid+" paires contradictoires ou invalides. "+m.down+" baisses · "+m.up+" hausses · "+m.flat+" stables. "+
      (m.percentages?"Variation médiane : "+pct(m.medianPct)+" · "+m.down5+"/"+m.percentages+" en baisse d’au moins 5 % (dont "+m.down10+" d’au moins 10 %).":"Aucune variation relative calculable.")+
      (m.pairs>m.percentages?" "+(m.pairs-m.percentages)+" stock initial nul (pourcentage non calculable).":"");
    if(!m.drops.length){emptyTable(body,"Aucune baisse dans cet intervalle.",5);return;}
    body.replaceChildren();
    for(const d of m.drops.slice(0,20)){
      const tr=elem("tr"),identity=elem("td",d.name);
      identity.append(elem("small",d.edition));
      const period=elem("td",d.from.date+" → "+d.to.date);period.append(elem("small",d.days+" j"));
      tr.append(identity,period,elem("td",num(d.from.stock)+" → "+num(d.to.stock)),
        elem("td",num(d.absolute)),elem("td",pct(d.pct)));body.append(tr);
    }
  }
  function fillEvoPrints(preferred){
    const select=$("evo-print"),old=preferred||select.value,query=($("evo-search").value||"").trim().toLowerCase();
    const matches=evoEntries.filter(e=>(e.name+" "+e.edition).toLowerCase().includes(query));
    select.replaceChildren(option("","Choisir une impression ("+matches.length+")"));
    for(const entry of matches)select.append(option(entry.key,entry.name+" — "+entry.edition+" · "+entry.stocks.length+" relevé(s)"));
    select.value=matches.some(e=>e.key===old)?old:matches.length===1?matches[0].key:"";
    fillEvoLanguages();
  }
  function fillEvoLanguages(preferred){
    const select=$("evo-language"),old=preferred||select.value||"auto",entry=evoEntries.find(e=>e.key===$("evo-print").value);
    select.replaceChildren(option("auto","Auto"+(entry?.preferredLanguage?" : "+entry.preferredLanguage:"")+" (fixe)"));
    for(const lang of entry?.languages||[])select.append(option(lang,lang));
    select.value=entry?.languages.includes(old)?old:"auto";
    select.disabled=$("evo-mode").value==="trend";
  }
  async function getEvoIndex(data,mode){
    // Reuse the already loaded archives if the graph's historical mode read them.
    let incomplete=false;
    if(mode.endsWith("Estimated")){await ensureHistory(data);incomplete=data.historyIncomplete;}
    else if(mode==="trend"){
      if(!data.trendPromise)data.trendPromise=Promise.allSettled([historyFile(data,"price-history-snapshots.json"),historyFile(data,"tracked-price-history.json")]).then(r=>{
        data.trendHistory=r[0].status==="fulfilled"?r[0].value:[];
        data.trackedHistory=r[1].status==="fulfilled"?r[1].value:[];
        data.trendIncomplete=r.some(v=>v.status!=="fulfilled");
      });
      await data.trendPromise;incomplete=data.trendIncomplete;
    }
    const index=M.evolutionIndex(data,mode,M.parisToday(),evoEntries);return {index,incomplete};
  }
  function changeLabel(change,price=false){
    if(!change)return "—";
    const absolute=(change.absolute>0?"+":"")+(price?eur(change.absolute):num(change.absolute)+" ex.");
    return absolute+(change.pct===null?" (variation % non définie)": " ("+pct(change.pct)+")");
  }
  const arrows={up:"↑",down:"↓",flat:"="};
  function evoReading(interval){
    if(!interval)return "Premier relevé";
    if(interval.code==="incomplete")return interval.reason;
    return "Prix "+arrows[interval.price.direction]+" · stock "+arrows[interval.stock.direction];
  }
  function renderEvoChart(result){
    const root=$("evo-chart");root.replaceChildren();
    const {series,dates}=result;
    if(!series.length&&!dates.length){root.append(elem("p","Aucun prix historique ni relevé de stock disponible."));return;}
    const validPrices=series.filter(p=>p.price!==null),validStocks=dates.filter(p=>p.stock!==null);
    const all=[...series.map(p=>Date.parse(p.date)),...dates.map(p=>Date.parse(p.date))];
    const start=Math.min(...all),end=Math.max(...all),DAY=86400000;
    const min=start===end?start-DAY:start,max=start===end?end+DAY:end;
    const W=Math.max(850,Math.round(root.clientWidth||1100)),H=390,L=100,R=W-28,P1=32,P2=172,S1=213,S2=344;
    const x=date=>L+(R-L)*(Date.parse(date)-min)/(max-min);
    const priceMax=Math.max(1,...validPrices.map(p=>p.price))*1.08,stockMax=Math.max(1,...validStocks.map(p=>p.stock))*1.08;
    const py=p=>P2-(P2-P1)*p/priceMax,sy=s=>S2-(S2-S1)*s/stockMax;
    const svg=svgElement("svg",{viewBox:"0 0 "+W+" "+H,role:"img","aria-label":result.entry.name+" : prix historique au-dessus, stocks relevés en dessous, même axe de dates"});
    const grid=svgElement("g",{"font-size":12,fill:"#b8c9df"});
    grid.append(svgElement("text",{x:L,y:19,fill:"#75b9ff"},evoModeLabel[result.mode]+" (€)"),svgElement("text",{x:L,y:201,fill:"#f4bd75"},"Stock total (exemplaires)"));
    for(const [ticks,scale,suffix,top,bottom] of [[linearTicks(0,priceMax,4),py," €",P1,P2],[linearTicks(0,stockMax,4),sy,"",S1,S2]]){
      for(const tick of ticks){const y=scale(tick);grid.append(svgElement("line",{x1:L,x2:R,y1:y,y2:y,stroke:"#28394f"}),svgElement("text",{x:L-9,y:y+4,"text-anchor":"end"},num(tick)+suffix));}
      grid.append(svgElement("path",{d:"M"+L+" "+top+" V"+bottom+" H"+R,stroke:"#657a96",fill:"none"}));
    }
    const tickCount=Math.min(6,Math.max(1,Math.round((max-min)/DAY))),tickDates=new Set();
    for(let i=0;i<=tickCount;i++)tickDates.add(new Date(Math.round((min+(max-min)*i/tickCount)/DAY)*DAY).toISOString().slice(0,10));
    for(const d of tickDates){const xx=x(d);if(xx<L-1||xx>R+1)continue;grid.append(svgElement("line",{x1:xx,x2:xx,y1:P1,y2:S2,stroke:"#34445a","stroke-opacity":".65"}),svgElement("text",{x:xx,y:S2+20,"text-anchor":"middle"},d.slice(8,10)+"/"+d.slice(5,7)+"/"+d.slice(0,4)));}
    svg.append(grid);
    // Daily snapshots may be joined only across short gaps; observed offers
    // are points, never a fabricated continuous price curve.
    if(!result.mode.endsWith("Observed")){
      let previous=null,d="";
      for(const p of series){if(p.price===null){previous=null;continue;}const connect=previous&&(Date.parse(p.date)-Date.parse(previous.date))/DAY<=7;d+=(connect?"L":"M")+x(p.date).toFixed(2)+" "+py(p.price).toFixed(2)+" ";previous=p;}
      if(d)svg.append(svgElement("path",{d,stroke:"#75b9ff","stroke-width":1.5,fill:"none"}));
    }
    for(const p of validPrices){
      const dot=svgElement("circle",{cx:x(p.date),cy:py(p.price),r:series.length>100?2:3.5,fill:"#75b9ff"});
      dot.append(svgElement("title",{},p.date+" · "+eur(p.price)));svg.append(dot);
    }
    for(const s of validStocks){
      const dot=svgElement("circle",{cx:x(s.date),cy:sy(s.stock),r:5.5,fill:"#f4bd75",stroke:"#0e1725","stroke-width":1.3});
      dot.append(svgElement("title",{},s.date+" · "+num(s.stock)+" exemplaires"));svg.append(dot);
    }
    if(!validPrices.length)svg.append(svgElement("text",{x:(L+R)/2,y:(P1+P2)/2,"text-anchor":"middle",fill:"#a6b8d0"},"Aucun prix historique compatible"));
    if(!validStocks.length)svg.append(svgElement("text",{x:(L+R)/2,y:(S1+S2)/2,"text-anchor":"middle",fill:"#a6b8d0"},"Aucun stock exploitable"));
    root.append(svg);
  }
  function renderEvo(result){
    const {entry,dates,series,latest}=result;
    $("evo-result").hidden=false;
    const summary=$("evo-summary");summary.replaceChildren();
    const kpi=(title,value,detail)=>{const box=elem("div");box.append(elem("small",title),elem("strong",value),elem("small",detail));return box;};
    const last=dates.at(-1);
    summary.append(kpi("Dernier stock relevé",last?.stock===null?"Contradictoire":last?num(last.stock)+" ex.":"—",last?last.date+" · "+dates.length+" date(s) de stock":"Aucun stock saisi"),
      kpi("Variation entre les deux derniers stocks",latest?changeLabel(latest.stock):"—",latest?latest.from.date+" → "+latest.to.date+" · "+latest.days+" j":"Deux dates de stock nécessaires"),
      kpi("Variation du prix rapproché",latest?changeLabel(latest.price):"—",latest?evoReading(latest):"Deux stocks et deux dates de prix compatibles nécessaires"));
    $("evo-note").textContent=entry.name+" — "+entry.edition+" · "+evoModeLabel[result.mode]+(result.mode==="trend"?(result.trendId?" · produit Cardmarket "+result.trendId:" · aucun produit propre vérifié"):" · "+(result.language||"langue indisponible"))+" · "+series.filter(p=>p.price!==null).length+" dates de prix exploitables · "+dates.length+" dates de stock."+(!latest?" Pas encore de tendance de stock mesurable.":"")+(entry.variant||/italian|rinascimento/i.test(entry.edition)?" Les anciens prix archivés peuvent précéder les corrections d’association de l’impression.":"")+" Les prix archivés ne sont ni corrigés ni lissés.";
    renderEvoChart(result);
    const table=$("evo-table");table.replaceChildren();
    if(!dates.length)emptyTable(table,"Aucun relevé de stock pour cette impression.",8);
    else for(let i=dates.length-1;i>=0;i--){
      const d=dates[i],interval=result.intervals[i-1],tr=elem("tr");
      tr.append(elem("td",d.date),elem("td",d.conflict?"Contradictoire":num(d.stock)),elem("td",d.priceStatus==="conflict"?"Contradictoire":eur(d.price)),elem("td",d.priceDate||"—"),elem("td",d.priceGap===null?"—":num(d.priceGap)+" j"),elem("td",changeLabel(interval?.stock)),elem("td",changeLabel(interval?.price,true)),elem("td",evoReading(interval)));table.append(tr);
    }
  }
  function renderEvoOverview(){
    const body=$("evo-overview-table"),filter=$("evo-filter").value||"all";
    if(!evoOverview.length){$("evo-overview-note").textContent=evoOverviewReady?"Aucune impression avec au moins deux dates de stock dans le périmètre.":"Affiche d’abord un historique pour charger la source de prix choisie.";emptyTable(body,"Aucune comparaison disponible.",6);return;}
    const rows=evoOverview.filter(r=>filter==="all"||filter===r.latest.code||filter==="flat"&&r.latest.code.includes("flat"));
    $("evo-overview-note").textContent=rows.length+" / "+evoOverview.length+" impressions avec au moins deux dates de stock · "+evoOverview.filter(r=>r.latest.code!=="incomplete").length+" comparaisons complètes · "+evoModeLabel[evoIndex.mode]+" · langue auto fixe par impression · maximum "+evoActiveGap+" j avant le stock. Deux derniers relevés uniquement. Aucune recommandation d’achat.";
    body.replaceChildren();
    if(!rows.length){emptyTable(body,"Aucune impression dans cette catégorie.",6);return;}
    for(const r of rows){
      const tr=elem("tr"),identity=elem("td"),button=elem("button",r.entry.name,"rv-text-button");button.type="button";button.addEventListener("click",()=>openEvolution(r.key,r.language));
      identity.append(button,elem("small",r.entry.edition+" · "+(r.language||"—")));
      const i=r.latest,period=elem("td",i.from.date+" → "+i.to.date);period.append(elem("small",i.days+" j"));
      const price=elem("td",changeLabel(i.price,true));if(i.from.priceDate&&i.to.priceDate)price.append(elem("small",i.from.priceDate+" → "+i.to.priceDate));
      tr.append(identity,period,elem("td",num(i.from.stock)+" → "+num(i.to.stock)),elem("td",changeLabel(i.stock)),price,elem("td",evoReading(i)));body.append(tr);
    }
  }
  async function runEvolution(event){
    event?.preventDefault();
    if(!source||!loaded)return;
    const key=$("evo-print").value,mode=$("evo-mode").value||"NMEstimated",lang=$("evo-language").value||"auto",gap=Number($("evo-gap").value||"30");
    const entry=evoEntries.find(e=>e.key===key);
    if(!entry){evoStatus("Choisis une impression précise.",true);return;}
    clearEvoResult();const token=++evoToken,data=source;$("evo-load").disabled=true;
    evoStatus("Chargement de l’historique "+evoModeLabel[mode]+"…");
    try{
      const cached=evoIndex?.mode===mode?{index:evoIndex,incomplete:evoIndex.incomplete}:await getEvoIndex(data,mode);
      if(token!==evoToken||data!==source)return;
      evoIndex=cached.index;evoIndex.incomplete=cached.incomplete;evoActiveGap=gap;
      const result=M.analyzeEvolution(evoIndex,key,lang,gap);renderEvo(result);
      evoOverview=evoEntries.filter(e=>e.stocks.length>=2).map(e=>M.analyzeEvolution(evoIndex,e.key,"auto",gap));
      evoOverviewReady=true;renderEvoOverview();
      evoStatus(cached.incomplete?"Historique partiellement indisponible : aucune donnée de remplacement n’est utilisée.":"Historique chargé · données existantes, en lecture seule.",cached.incomplete);
    }catch(error){if(token===evoToken&&data===source)evoStatus("Historique indisponible : "+error.message,true);}
    finally{if(token===evoToken&&data===source)$("evo-load").disabled=false;}
  }
  function openEvolution(key,language){
    if(!evoEntries.some(e=>e.key===key))return;
    $("evo-search").value="";fillEvoPrints(key);fillEvoLanguages(language);
    $("evo-form").scrollIntoView({block:"start",behavior:"smooth"});return runEvolution();
  }
  $("evo-search").addEventListener("input",()=>{clearEvoResult();fillEvoPrints();evoStatus("Choisis une impression puis affiche son historique.");});
  $("evo-print").addEventListener("change",()=>{clearEvoResult();fillEvoLanguages();evoStatus("Affiche l’historique de cette impression.");});
  for(const id of ["evo-mode","evo-language","evo-gap"])$(id).addEventListener("change",()=>{clearEvoResult();fillEvoLanguages();evoStatus("Affiche l’historique avec les nouveaux paramètres.");});
  $("evo-filter").addEventListener("change",renderEvoOverview);
  $("stock-movement-window").addEventListener("change",()=>renderStockMovement(!!source&&loaded));
  $("evo-form").addEventListener("submit",runEvolution);
  const positivePrice=v=>Number(v)>0&&Number.isFinite(Number(v))?Number(v):null;
  $("print-form").addEventListener("submit",e=>{e.preventDefault();renderPrintings();});
  $("print-grade").addEventListener("change",renderPrintings);
  for(const id of ["discovery-mode","discovery-edition","discovery-search"])$(id).addEventListener(id==="discovery-search"?"input":"change",()=>{discoveryPage=0;renderDiscovery();});
  $("discovery-prev").addEventListener("click",()=>{if(discoveryPage>0)discoveryPage--;renderDiscovery();});
  $("discovery-next").addEventListener("click",()=>{discoveryPage++;renderDiscovery();});
  for(const id of ["mode","language","age","italian","timing","comparison","weak"])$(id).addEventListener("change",()=>rebuild());
  for(const id of ["edition","filter-edition","min","max","owned","log","zero-origin"])$(id).addEventListener("change",()=>render());
  $("chart-search").addEventListener("input",()=>{
    const points=displayPoints(),all=$("edition").value==="*",ed=editions.find(e=>e.key===$("edition").value);
    renderChart(ed,points,all);renderChartSearch(points,all);
  });
  $("search").addEventListener("input",()=>renderTable(displayPoints()));
})();
