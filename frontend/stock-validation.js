(function(){
  "use strict";
  const $=id=>document.getElementById("rv-validation-"+id);
  if(!$("status"))return;
  let report=null;
  const number=(v,d=1)=>Number.isFinite(v)?v.toLocaleString("fr-FR",{maximumFractionDigits:d}):"—";
  const pct=v=>Number.isFinite(v)?(v>0?"+":"")+number(v)+" %":"—";
  const ci=(v,d=3,suffix="")=>Array.isArray(v)&&v.every(Number.isFinite)?"["+number(v[0],d)+" ; "+number(v[1],d)+"]"+suffix:"—";
  function tr(values){
    const row=document.createElement("tr");
    for(const text of values){const td=document.createElement("td");td.textContent=String(text);row.append(td);}
    return row;
  }
  function message(el,text,n){
    const row=tr([text]);row.children[0].colSpan=n;el.replaceChildren(row);
  }
  function render(){
    const pop=report?.populations?.find(p=>p.id===$("sample").value),b=pop?.buckets?.find(x=>x.id===$("window").value);
    if(!b)return;
    const corr=[["Même période",b.concurrent],...b.future.map(r=>["Prix futur "+r.horizon+" j"+(r.pending?" · "+r.pending+" paire(s) non échue(s)":""),r])];
    $("correlations").replaceChildren(...corr.map(([text,r])=>tr([text,r.pairs,r.names,r.weeks,number(r.rho,3),ci(r.interval),r.insufficient?"Échantillon insuffisant":"Exploratoire"])));
    $("matched").replaceChildren(...b.matched.map(r=>tr([(r.kind==="stable"?"Prix stable · ":"Prix ↑ · ")+r.horizon+" j",r.pairs+" / "+r.names+" ("+r.eligible+" éligibles)",r.controlNames,pct(r.signalMedian),pct(r.controlMedian),Number.isFinite(r.excess)?number(r.excess)+" pts":"—",ci(r.interval,2," pts"),r.insufficient?"Échantillon insuffisant":"Exploratoire"])));
    $("groups").replaceChildren(...b.groups.map(r=>tr([r.label,r.d30.names,pct(r.d30.median),r.d60.names,pct(r.d60.median)])));
    $("monthly").replaceChildren(...(b.monthly||[]).map(r=>tr([r.month,r.names,r.pairs,pct(r.stockMedian),pct(r.priceMedian)])));
  }
  async function load(){
    try{
      const res=await fetch("data/stock-validation.json",{cache:"no-store"});
      if(!res.ok)throw Error("fichier non publié");
      const data=await res.json();
      if(data.version!==1||data.status!=="ok"||!Array.isArray(data.populations))throw Error(data.status==="stocks-unavailable"?"stocks indisponibles":data.status==="trend-unavailable"?"historique Trend non confirmé":"validation non disponible");
      report=data;
      const c=data.coverage,p=data.panel;
      $("status").textContent=data.asOf+" · "+c.oneOrMore+" impressions avec stock · "+c.twoOrMore+" avec au moins deux dates · "+c.alignedPairs+" paires prix/stock alignées ("+c.alignedNames+" noms).";
      $("panel").textContent="Référence fixe depuis le "+p.startDate+" : "+p.active+"/"+p.size+" impressions actives · "+p.oneOrMore+" avec un relevé depuis le début · "+p.twoOrMore+" avec au moins deux. Les observations antérieures ne sont pas utilisées pour valider prospectivement ce panel.";
      render();
    }catch(error){
      $("status").textContent="Validation indisponible : "+error.message+". Le reste du module fonctionne indépendamment.";
      message($("correlations"),"Pas de résultat publié.",7);message($("matched"),"Pas de résultat publié.",8);
    }
  }
  $("sample").addEventListener("change",render);$("window").addEventListener("change",render);
  load();
})();
