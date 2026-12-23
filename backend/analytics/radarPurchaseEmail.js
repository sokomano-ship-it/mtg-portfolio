"use strict";
const esc=s=>String(s??"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#39;");
const money=n=>typeof n==="number"&&Number.isFinite(n)?n.toLocaleString("fr-FR",{style:"currency",currency:"EUR"}):"—";
const pct=n=>typeof n==="number"&&Number.isFinite(n)?(n>0?"+":"")+n.toLocaleString("fr-FR",{maximumFractionDigits:1})+" %":"—";
const labels={priority:"Priorité renforcée (exploratoire)",potential:"Signal potentiel",fast:"Alerte rapide US",market:"Signal de marché — à vérifier"};
function purchaseRows(report,asOf){
  if(report?.asOf!==asOf||report?.error||report?.purchase?.version!==2||!Array.isArray(report.purchase.shortlist))return null;
  return report.purchase.shortlist.map(k=>report.cards?.[k]).filter(c=>c&&labels[c.purchase?.level]);
}
function purchaseSection(report,asOf){
  const title="<h2>Radar unifié — cartes à examiner</h2>";
  const rows=purchaseRows(report,asOf);
  if(!rows)return title+"<p>Sélection unifiée du jour indisponible. Alertes historiques de secours ci-dessous, si disponibles.</p>";
  const partial=report.catchupAvailable===false?"<p>Diagnostic de rattrapage indisponible aujourd’hui ; les autres signaux sont conservés.</p>":"";
  if(!rows.length)return title+partial+"<p>Aucun signal retenu parmi les sources disponibles aujourd’hui.</p>";
  const items=rows.map(c=>{
    const a=c.purchase,m=a.market||c.current||{},t=a.targets;
    const quality=t?.quality&&Object.values(t.quality).every(q=>q==="supported")?"étayés":"indicatifs";
    const target=t?"Plafonds "+quality+" "+esc(t.language)+" : NM "+money(t.values.NM)+" · EX "+money(t.values.EX):"Plafond NM/EX indisponible : "+esc(a.targetUnavailableReason||"source propre ou identité à vérifier.");
    const p=t?.preference;
    const choice=p?.grade?"<br>État privilégié : <strong>"+esc(p.grade)+"</strong> · EX "+pct(-p.exSavingPct)+" vs NM ("+(p.source==="observed"?"derniers relevés":"estimations")+")":"";
    const references=t?[[t.estimates,"Estimations"],[t.observed,"Derniers relevés"]].filter(([v])=>v&&Object.values(v).some(Number.isFinite)).map(([v,label])=>"<br>"+label+" : NM "+money(v.NM)+" · EX "+money(v.EX)).join(""):"";
    const identity=t?.identityVerified===false?"<br>Identité du produit non confirmée : vérifier l’impression.":"";
    const catchup=["priority","potential"].includes(a.level)?"<br>Rattrapage théorique "+pct(c.current?.scenarioPct)+" · "+esc(a.closeCases)+" cas proches à 30 j":"";
    const stock=c.stock?.count!=null?"<br>Stock : "+esc(c.stock.count)+" ex. ("+esc(c.stock.date)+")"+(c.stock.changePct!=null?" · "+pct(c.stock.changePct)+" depuis "+esc(c.stock.previousDate):""):"";
    const url="https://www.cardmarket.com/fr/Magic/Products/Search?searchString="+encodeURIComponent(c.name.replace(/\s*\(v\.?\s*\d+\)\s*$/i,""));
    return '<li style="margin:0 0 14px"><strong>'+esc(c.name)+" — "+esc(c.edition)+"</strong> · "+labels[a.level]+
      "<br>"+esc((a.triggers||[]).join(" · "))+"<br>"+esc(a.reason)+
      "<br>Europe "+money(m.eu)+" · US "+money(m.us)+(Number.isFinite(m.us1)?" · US 1 j "+pct(m.us1):"")+" · US 30 j "+pct(m.us30)+" · Europe 30 j "+pct(m.eu30)+catchup+
      "<br><strong>"+target+"</strong>"+references+choice+identity+stock+'<br><a href="'+esc(url)+'">Rechercher sur Cardmarket (vérifier l’édition)</a></li>';
  }).join("");
  return title+partial+"<p>"+rows.length+" impression(s) retenue(s), sans quota. Les hausses de marché ne prouvent pas un potentiel futur. Vérifier l’édition, la langue, l’état et les offres réelles ; prix cibles indicatifs hors frais. La préférence NM/EX ne prédit pas le rendement à la revente.</p><ul>"+items+"</ul>";
}
module.exports={purchaseRows,purchaseSection};
