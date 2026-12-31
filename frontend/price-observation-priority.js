/* Shared, read-only policy for the price-observation queue and card details. */
(function(root,factory){
    if(typeof module==="object" && module.exports) module.exports=factory();
    else root.PriceObservationPriority=factory();
})(typeof globalThis!=="undefined"?globalThis:this,function(){
    "use strict";
    const TARGET_PRICE=20, TARGET_DAYS=6, FRESH_DAYS=90, BUILD_INTERVAL=7, REPEAT_INTERVAL=14;
    const DAY=86400000;
    const grades=new Set(["NM","EX","GD","LP","PL","PO"]);
    function day(value){
        const date=String(value||"").slice(0,10), t=Date.parse(date);
        return /^\d{4}-\d{2}-\d{2}$/.test(date)&&Number.isFinite(t)&&new Date(t).toISOString().slice(0,10)===date?date:null;
    }
    function today(){return new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Paris"}).format(new Date());}
    function age(date,now=today()){
        const a=day(date), b=day(now);
        if(!a||!b||a>b)return null;
        return (Date.parse(b)-Date.parse(a))/DAY;
    }
    function realDay(row){
        if(!row||row.source==="Forfait initialisation 0.02 EUR")return null;
        const price=Number(row.observedMinPrice);
        if(!Number.isFinite(price)||price<=0||!grades.has(String(row.condition||row.etat||"").toUpperCase()))return null;
        return day(row.observationDate||row.date);
    }
    function unitPrice(card){
        // No Trend, NM proxy, lot value, quantity or stock as substitutes.
        const v=card.currentEstimatedPrice??card.estimatedPrice??card.prixEtat;
        return Number.isFinite(Number(v))&&Number(v)>0?Number(v):0;
    }
    function key(card){
        const norm=v=>String(v||"").trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[’']/g,"").replace(/\s+/g," ");
        const ed=norm(card.edition||card.setName);
        const aliases={"fwb":"foreign white bordered","foreign white border":"foreign white bordered","fbb":"foreign black bordered","foreign black border":"foreign black bordered"};
        return [norm(card.nomCarte||card.name),aliases[ed]||ed,norm(card.langue||card.language)].join("|");
    }
    function target(unit,days,last,now=today()){
        const eligible=unit>=TARGET_PRICE, elapsed=age(last,now);
        const overdue=eligible&&(elapsed===null||elapsed>=FRESH_DAYS);
        const building=eligible&&days<TARGET_DAYS;
        return {eligible,elapsed,overdue,building,due:eligible&&(overdue||(building&&elapsed>=BUILD_INTERVAL))};
    }
    function confidence(raw,unit,last,now=today()){
        const valid=raw!==null&&raw!==undefined&&raw!==""&&Number.isFinite(Number(raw));
        const elapsed=age(last,now);
        const penalty=unit>=TARGET_PRICE&&elapsed!==null&&elapsed>=FRESH_DAYS?Math.min(25,5*(1+Math.floor((elapsed-FRESH_DAYS)/30))):0;
        return {raw:valid?Number(raw):null,adjusted:valid?Math.max(0,Number(raw)-penalty):null,penalty,elapsed};
    }
    function score({elapsed,movement,unit,days}){
        const a=elapsed===null||!Number.isFinite(elapsed)?365:Math.max(0,elapsed);
        const m=Math.max(0,Number(movement)||0),v=Math.max(0,Number(unit)||0),d=Math.max(0,Number(days)||0);
        return Math.min(40,a/365*40)+Math.min(30,m/20*30)+Math.min(20,20*Math.log1p(v)/Math.log1p(250))+Math.max(0,TARGET_DAYS-d)/TARGET_DAYS*10;
    }
    // Candidates already sorted within their categories. A reference occupies only one place.
    function selectBatch(zero,anomaly,priority,regular,size=5){
        const out=zero.slice(0,size), used=new Set(out.map(key));
        function take(list,limit){
            let n=0;
            for(const card of list){
                if(out.length>=size||n>=limit)break;
                const id=key(card);
                if(used.has(id))continue;
                used.add(id);out.push(card);n++;
            }
        }
        // When first observations use some slots, leave a general slot if possible.
        const remaining=size-out.length;
        if(remaining>=3){
            take(anomaly,Math.min(2,remaining-2));
            take(priority,Math.min(2,size-out.length-1));
            take(regular,1);
        }else if(remaining===2){take(anomaly,1);take(priority,1);}
        else if(remaining===1){take(anomaly,1);}
        // Empty categories never leave a quota vacant.
        take(priority,size);take(anomaly,size);take(regular,size);
        return out;
    }
    return {TARGET_PRICE,TARGET_DAYS,FRESH_DAYS,BUILD_INTERVAL,REPEAT_INTERVAL,day,today,age,realDay,unitPrice,key,target,confidence,score,selectBatch};
});
