"use strict";
(() => {
  const panel=document.getElementById("radar-backtest");
  const content=document.getElementById("radar-backtest-content");
  if(!panel||!content)return;
  let loaded=false;
  const elem=(tag,text)=>{const e=document.createElement(tag);e.textContent=text;return e;};
  const fmt=(n,suffix="")=>n===null||n===undefined||!Number.isFinite(n)?"—":n.toLocaleString("fr-FR",{maximumFractionDigits:1})+suffix;
  panel.addEventListener("toggle",async()=>{
    if(!panel.open||loaded)return;
    loaded=true;content.textContent="Chargement du diagnostic…";
    try{
      const response=await fetch("data/radar-backtest.json",{cache:"no-store"});
      if(!response.ok)throw Error("Non publié");
      const data=await response.json();
      if(data.error)throw Error(data.error);
      content.replaceChildren();
      content.append(elem("p",data.start+" → "+data.end+" · "+data.printings+" impressions avec historique exploitable. "+data.method));
      const stock=data.stockCoverage;
      content.append(elem("p",stock?("Dans les relevés de stock : "+stock.oneOrMore+" impressions avec un relevé ou plus, "+stock.twoOrMore+" avec au moins deux exploitables. Le stock n'est pas encore testé comme prédicteur et ne change aucun score."):"Relevés de stock indisponibles pour ce diagnostic."));
      const wrapper=elem("div","");wrapper.style.overflowX="auto";
      const table=elem("table",""), head=elem("thead",""),tr=elem("tr","");
      const headers=["Signal","Horizon","Cas évalués / éligibles","Noms / dates","Hausse médiane","Témoins","Excès médian¹","IC exploratoire¹","Cas +10 % / témoins","Lecture"];
      headers.forEach(h=>tr.append(elem("th",h)));head.append(tr);table.append(head);
      const body=elem("tbody","");
      for(const row of data.results||[]){
        const tr=elem("tr","");
        [row.signal,row.horizon+" j",row.events+" / "+row.eligible,row.names+" / "+row.anchors,fmt(row.signalMedian," %"),fmt(row.controlMedian," %"),
         fmt(row.medianExcess," pts"),row.clusterInterval?row.clusterInterval.map(n=>fmt(n)).join(" à ")+" pts":"—",
         fmt(row.gain10Pct," %")+" / "+fmt(row.controlGain10Pct," %"),row.insufficient?"Échantillon insuffisant":"Exploratoire"].forEach(v=>tr.append(elem("td",v)));
        body.append(tr);
      }
      table.append(body);wrapper.append(table);content.append(wrapper);
      content.append(elem("p","¹ Médiane des écarts aux témoins, regroupés par nom de carte. L'intervalle est descriptif, non une validation prédictive."));
      const list=elem("ul","");for(const text of data.limitations||[])list.append(elem("li",text));content.append(list);
    }catch(error){loaded=false;content.textContent="Diagnostic indisponible. Il sera recalculé au prochain déploiement.";}
  });
})();
