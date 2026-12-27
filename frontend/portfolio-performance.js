/* One valuation basis for portfolio performance and card contributions.
 * No interpolation of historic prices, no changes to the pricing model. */
(function(root,factory){
    if(typeof module==="object"&&module.exports)module.exports=factory();
    else root.PortfolioPerformance=factory();
})(typeof globalThis!=="undefined"?globalThis:this,function(){
    "use strict";
    const day=value=>String(value||"").slice(0,10);
    const id=card=>String(card?.id??card?.cardId??"");
    const text=value=>String(value||"").trim().toUpperCase();
    const category=card=>String(card?.categorie||"Non classé").trim();
    const cents=value=>Math.round(value*100)/100;
    const valid=value=>value!==null&&value!==undefined&&value!==""&&Number.isFinite(Number(value))&&Number(value)>=0?Number(value):null;
    function byCondition(row){
        let by=row?.estimatedByCondition;
        if(typeof by==="string"){try{by=JSON.parse(by);}catch{by=null;}}
        return by&&typeof by==="object"?by:null;
    }
    function price(row,condition,historical=false){
        if(!row)return null;
        const by=byCondition(row);
        // A published valuation is authoritative only for the grade actually held.
        const published=historical?row.publishedValuation:null;
        if(published&&published.condition===text(condition))return valid(published.price);
        if(published){
            const raw=published.rawByCondition;
            return valid(raw?.[text(condition)]??raw?.NM??published.rawScalar);
        }
        return valid(by?.[text(condition)]??by?.NM??
            (historical?row.estimatedConditionPrice??row.estimatedPrice:row.estimatedPrice??row.prixEtat));
    }
    function applyPublishedPrices(rows,overrides){
        if(!overrides||overrides.version!==1||!Array.isArray(overrides.entries))return rows;
        const changes=new Map();
        for(const entry of overrides.entries){
            if(!Array.isArray(entry)||entry.length!==4)throw Error("Invalid published price override");
            const [date,cardId,condition,value]=entry,grade=text(condition);
            if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!cardId||!["NM","EX","GD","LP","PL","PO"].includes(grade)||(value!==null&&(typeof value!=="number"||valid(value)===null)))throw Error("Invalid published price override");
            const k=date+"|"+String(cardId);
            if(changes.has(k))throw Error("Duplicate published price override: "+k);
            changes.set(k,{date,cardId,grade,value});
        }
        if(!changes.size)return rows;
        const output=[...rows];
        function overlay(raw,x){
            const by=byCondition(raw);
            return {...raw,date:x.date,cardId:raw?.cardId??x.cardId,
                estimatedPrice:x.value,estimatedByCondition:{...by,[x.grade]:x.value},
                publishedValuation:{condition:x.grade,price:x.value,rawByCondition:by,
                    rawScalar:valid(raw?.estimatedConditionPrice??raw?.estimatedPrice)}};
        }
        // Match the existing date/id index rule: last source row wins.
        for(let i=output.length-1;i>=0&&changes.size;i--){
            const row=output[i],k=day(row?.date)+"|"+String(row?.cardId??"");
            if(changes.has(k)){output[i]=overlay(row,changes.get(k));changes.delete(k);}
        }
        // The official owned-card value is still known if a simulation row is missing.
        for(const x of changes.values())output.push(overlay(null,x));
        return output;
    }
    function buildIndex(rows,modelStart="2026-09-13"){
        const dates=new Map();
        for(const row of rows||[]){
            const date=day(row?.date),key=id({id:row?.cardId});
            if(!key||!date||date<modelStart)continue;
            if(!dates.has(date))dates.set(date,new Map());
            dates.get(date).set(key,row);
        }
        return dates;
    }
    function inventoryAt(current,history,startDate,endDate){
        const inventory=new Map(current.filter(c=>id(c)).map(c=>[id(c),{...c}]));
        const changes=history.filter(r=>day(r.date)>startDate&&day(r.date)<=endDate)
            .sort((a,b)=>day(b.date).localeCompare(day(a.date)));
        for(const row of changes){
            const c=row.collectionChanges||{};
            for(const card of c.added||[])inventory.delete(id(card));
            for(const card of c.removed||[])if(id(card))inventory.set(id(card),{...card});
            for(const card of c.moved||[]){
                const old=inventory.get(id(card));
                if(old)inventory.set(id(card),{...old,categorie:card.fromCategory??old.categorie});
            }
        }
        return inventory;
    }
    function sameIdentity(a,b){
        return ["nomCarte","edition","langue","etat","version"].every(field=>
            !a?.[field]||!b?.[field]||text(a[field])===text(b[field]));
    }
    function calculate({cards,history,index,startDate,endDate,select=()=>true,totalBefore=null,totalAfter=null,modelStart="2026-09-13"}){
        const noResult=(reason)=>({performance:null,change:null,previousValue:null,currentValue:null,
            comparableCards:0,startDate,endDate,reason,contributions:[],gains:0,losses:0});
        if(!startDate||!endDate||startDate<modelStart||startDate>=endDate||
            !history.some(r=>day(r.date)===startDate)||!history.some(r=>day(r.date)===endDate))
            return noResult("date_missing");
        const historic=index.get(startDate);
        if(!historic)return noResult("price_snapshot_missing");
        const start=inventoryAt(cards,history,startDate,endDate);
        const startSelected=new Map([...start].filter(([,c])=>select(c)));
        const currentSelected=new Map(cards.filter(c=>id(c)&&select(c)).map(c=>[id(c),c]));
        let previous=0,current=0,gains=0,losses=0,missing=0,entered=0,exited=0;
        const contributions=[];
        for(const [key,card] of currentSelected){
            const old=startSelected.get(key);
            if(!old||!sameIdentity(old,card)){entered++;continue;}
            const before=price(historic.get(key),old.etat||card.etat,true);
            const after=price(card,card.etat);
            // Zero in the archive may mean no quote. Do not treat it as a
            // free card or a -100% loss without a positive valuation.
            if(!(before>0)||!(after>0)){missing++;continue;}
            const delta=after-before;
            previous+=before;current+=after;
            if(delta>0)gains+=delta;else losses+=delta;
            contributions.push({card,before,after,delta});
        }
        for(const [key,card] of startSelected){
            const now=currentSelected.get(key);
            if(!now||!sameIdentity(card,now))exited++;
        }
        const sameUniverse=entered===0&&exited===0;
        const oldTotal=valid(totalBefore),newTotal=valid(totalAfter);
        const totalChange=oldTotal!==null&&newTotal!==null?cents(newTotal-oldTotal):null;
        const net=cents(current-previous);
        const residual=sameUniverse&&totalChange!==null?cents(totalChange-net):null;
        // Never force equality by copying the overall return. With no
        // changes in holdings a non-zero residual must be surfaced, not
        // presented as a verified market loss.
        const baselineResidual=sameUniverse&&oldTotal!==null?cents(oldTotal-previous):null;
        const endResidual=sameUniverse&&newTotal!==null?cents(newTotal-current):null;
        const mismatch=[residual,baselineResidual,endResidual].some(v=>v!==null&&Math.abs(v)>0.05);
        const result={startDate,endDate,comparableCards:contributions.length,
            currentCards:currentSelected.size,previousCards:startSelected.size,
            missingCards:missing,entered,exited,sameUniverse,totalChange,residual,baselineResidual,endResidual,
            gains:cents(gains),losses:cents(losses),net,contributions,
            previousValue:cents(previous),currentValue:cents(current),
            reason:mismatch?"unreconciled":missing?"partial":null};
        if(!(previous>0)||!contributions.length||mismatch)
            return {...result,performance:null,change:null};
        return {...result,performance:cents(net/previous*100),change:net};
    }
    const horizons = [
        [1,"1j"],[7,"7j"],[14,"14j"],[30,"1M"],[60,"2M"],[90,"3M"],
        [120,"4M"],[150,"5M"],[180,"6M"],[270,"9M"],[365,"1A"],
        [548,"1,5A"],[730,"2A"],[1095,"3A"],[1460,"4A"],[1825,"5A"]
    ].map(([days,label])=>({days,label,period:days+"d"}));
    function lotKey(card){
        return JSON.stringify(["nomCarte","edition","langue","etat","version"].map(field=>text(card[field])));
    }
    function investmentLots(cards,history,index,modelStart){
        const groups=new Map();
        for(const card of cards){
            const key=lotKey(card);
            if(!groups.has(key))groups.set(key,{card,quantity:0,lotValue:0});
            const group=groups.get(key);
            group.quantity++;
            group.lotValue+=price(card,card.etat)??0;
        }
        const endDate=day(history.at(-1)?.date);
        for(const group of groups.values()){
            group.lotValue=cents(group.lotValue);
            group.asOf=endDate;
            group.periods={};
        }
        for(const {days,period} of horizons){
            if(!endDate)continue;
            const startDate=new Date(Date.parse(endDate)-days*86400000).toISOString().slice(0,10);
            const result=calculate({cards,history,index,startDate,endDate,modelStart});
            const aggregate=new Map();
            for(const item of result.contributions){
                const key=lotKey(item.card);
                if(!aggregate.has(key))aggregate.set(key,{previous:0,current:0,count:0});
                const a=aggregate.get(key);
                a.previous+=item.before;a.current+=item.after;a.count++;
            }
            for(const [key,group] of groups){
                const a=aggregate.get(key);
                group.periods[period]=a?{
                    price:a.previous/a.count,performance:cents((a.current-a.previous)/a.previous*100),
                    change:cents(a.current-a.previous),previousValue:cents(a.previous),currentValue:cents(a.current),
                    comparableCards:a.count,referenceDate:startDate
                }:null;
            }
        }
        return [...groups.values()];
    }
    function forExport(result){const {contributions,...rest}=result;return rest;}
    return {day,category,price,applyPublishedPrices,buildIndex,inventoryAt,calculate,forExport,horizons,investmentLots};
});
