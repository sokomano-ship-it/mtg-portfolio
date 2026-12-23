"use strict";
(function(root,factory){
  const api=factory();
  if(typeof module==="object"&&module.exports)module.exports=api;
  else root.MTGObservationAudit=api;
})(typeof globalThis!=="undefined"?globalThis:this,function(){
  const grades=["PO","PL","LP","GD","EX","NM"],FORFAIT="Forfait initialisation 0.02 EUR";
  const norm=s=>String(s||"").trim().toLowerCase().normalize("NFC").replace(/[’‘`]/g,"'").replace(/\s+/g," ");
  const ed=s=>({fbb:"foreign black bordered","foreign black border":"foreign black bordered",fwb:"foreign white bordered","foreign white border":"foreign white bordered"})[norm(s)]||norm(s);
  function key(r){
    let name=norm(r.nomCarte);
    const v=norm(r.version).match(/^v\.?\s*(\d+)$/);
    if(v&&!/\(v\.?\s*\d+\)\s*$/.test(name))name+=" (v."+v[1]+")";
    name=name.replace(/\(v\.?\s*(\d+)\)\s*$/,"(v.$1)");
    return JSON.stringify([name,ed(r.edition),norm(r.langue)]);
  }
  function date(r){return String(r.observationDate||r.date||r.createdAt||"").slice(0,10);}
  const valid=n=>typeof n==="number"&&Number.isFinite(n)&&n>0;
  const price=r=>{const n=Number(r.observedMinPrice);return valid(n)?n:null;};
  const euros=n=>Number(n).toFixed(2).replace(".",",")+" €";
  function median(v){const a=[...v].sort((a,b)=>a-b);return a.length?(a[Math.floor((a.length-1)/2)]+a[Math.floor(a.length/2)])/2:null;}
  function ratio(a,b){return valid(a)&&valid(b)?Math.max(a/b,b/a):0;}
  const severe=(a,b,factor)=>ratio(a,b)>=factor&&Math.abs(a-b)>=2;
  const market=r=>{let s=r.marketSnapshot||{};if(typeof s==="string"){try{s=JSON.parse(s);}catch{s={};}}
    // Use only the reference recorded at this observation, never today's trend for old rows.
    return median([s?.trendPrice,s?.avg30,s?.avg7].map(Number).filter(valid));};
  function scan(rows){
    const cards=new Map(),output=[];
    for(const r of rows||[]){
      if(!r||r.source===FORFAIT||!r.nomCarte||!r.edition||!r.langue||!valid(price(r))||!grades.includes(r.condition)||!/^\d{4}-\d{2}-\d{2}$/.test(date(r)))continue;
      const k=key(r),d=date(r);
      if(!cards.has(k))cards.set(k,new Map());
      const days=cards.get(k);if(!days.has(d))days.set(d,[]);days.get(d).push(r);
    }
    for(const days of cards.values()){
      const prior=new Map(grades.map(g=>[g,[]]));
      for(const [d,group] of [...days.entries()].sort((a,b)=>a[0].localeCompare(b[0]))){
        const byGrade=new Map();
        for(const r of group){if(!byGrade.has(r.condition))byGrade.set(r.condition,[]);byGrade.get(r.condition).push(price(r));}
        // One price per state/date for comparisons; conflicting duplicate values do not act as reference.
        const usable=[...byGrade].filter(([,v])=>new Set(v).size===1).map(([g,v])=>({g,p:v[0]}));
        for(const r of group){
          const p=price(r),other=usable.filter(x=>x.g!==r.condition),ref=market(r),reasons=[];
          let strength=0;
          const add=(msg,s)=>{reasons.push(msg);strength=Math.max(strength,s);};
          if(other.length>=2){
            const hi=Math.max(...other.map(x=>x.p)),lo=Math.min(...other.map(x=>x.p));
            // Isolation from ALL other grades that day, supported by a dated market snapshot,
            // or an exceptionally extreme cross-grade ratio when the snapshot is missing.
            const comp=p>hi?hi:p<lo?lo:null;
            if(comp!==null&&severe(p,comp,10)){
              const marketAgrees=!valid(ref)||((p>hi&&p>ref)||(p<lo&&p<ref))&&severe(p,ref,5);
              if((valid(ref)&&marketAgrees)||ratio(p,comp)>=30){
                const times=ratio(p,comp);
                add("Isolé des autres états du même relevé (×"+times.toFixed(1)+", autre état le plus proche "+euros(comp)+")"+(valid(ref)?" ; référence marché "+euros(ref):""),times);
              }
            }
          }
          // Severe same-condition change against at least two distinct earlier dates.
          // A real price movement may be flagged; this is a manual review only.
          const prev=prior.get(r.condition),recent=prev.slice(-5),baseline=median(recent);
          if(recent.length>=2&&severe(p,baseline,10)){
            add("Même état : ×"+ratio(p,baseline).toFixed(1)+" par rapport à la médiane des "+recent.length+" relevés antérieurs ("+euros(baseline)+")",ratio(p,baseline));
          }
          if(reasons.length)output.push({id:r.id??null,nomCarte:r.nomCarte,edition:r.edition,langue:r.langue,condition:r.condition,date:d,price:p,reasons,strength,draft:r._auditDraft===true});
        }
        for(const {g,p} of usable)prior.get(g).push(p);
      }
    }
    return output.sort((a,b)=>b.strength-a.strength||b.date.localeCompare(a.date)||a.nomCarte.localeCompare(b.nomCarte));
  }
  function input(card,entries,history=[],snapshot={},asOf){
    const d=asOf||new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Paris"}).format(new Date());
    const draft=(entries||[]).map(r=>({...card,...r,observationDate:d,source:"Cardmarket",marketSnapshot:snapshot,_auditDraft:true}));
    return scan([...history.filter(r=>key(r)===key(card)),...draft]).filter(r=>r.draft);
  }
  return {scan,input,key};
});
