"use strict";

// Official owned-card valuations, separate from raw simulation/Turso history.
// The per-day files are committed together with the corresponding portfolio export.
const fs=require("node:fs");
const path=require("node:path");
const {execFileSync}=require("node:child_process");
const P=require("../frontend/portfolio-performance");
const ROOT=path.resolve(__dirname,"..");
const SNAPSHOT_DIR=path.join(__dirname,"data","published-portfolio-valuations");
const DATA_DIR=path.join(ROOT,"frontend","data");
const TOLERANCE=0.05;
const GRADES=new Set(["NM","EX","GD","LP","PL","PO"]);
const cents=n=>Math.round(n*100)/100;
const near=(a,b)=>a!==null&&b!==null&&Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<=TOLERANCE+1e-8;
const number=v=>v===null||v===undefined||v===""||!Number.isFinite(Number(v))?null:Number(v);
const json=file=>JSON.parse(fs.readFileSync(file,"utf8"));
function historyRows(doc){
    const rows=Array.isArray(doc)?doc:doc?.portfolioHistory;
    if(!Array.isArray(rows))throw Error("Historique publié invalide");
    return [...rows].sort((a,b)=>P.day(a.date).localeCompare(P.day(b.date)));
}
function date(value){
    const s=String(value||"");
    if(!/^\d{4}-\d{2}-\d{2}$/.test(s)||!Number.isFinite(Date.parse(s))||new Date(s).toISOString().slice(0,10)!==s)throw Error("Date de valorisation invalide : "+s);
    return s;
}
function validateSnapshot(s){
    if(s?.version!==1||!Array.isArray(s.entries)||!s.entries.length)throw Error("Snapshot publié invalide");
    date(s.date);
    if(P.day(s.generatedAt)!==s.date||!Number.isFinite(Date.parse(s.generatedAt)))throw Error("Date de génération incohérente : "+s.date);
    const ids=new Set();
    let sum=0;
    for(const entry of s.entries){
        if(!Array.isArray(entry)||entry.length!==3)throw Error("Ligne de valorisation invalide");
        const [id,grade,value]=entry;
        if(typeof id!=="string"||!id||ids.has(id)||!GRADES.has(grade)||(value!==null&&(typeof value!=="number"||!Number.isFinite(value)||value<0)))throw Error("ID/grade/prix invalide ou dupliqué : "+id);
        ids.add(id);sum+=value??0;
    }
    if(!near(cents(sum),number(s.totalValue)))throw Error("Le détail publié ne se réconcilie pas avec son total : "+s.date);
    return s;
}
function createSnapshot(cardsDoc,historyDoc,source="published-export"){
    if(!Array.isArray(cardsDoc?.cards)||!cardsDoc.cards.length||typeof cardsDoc.generatedAt!=="string"||cardsDoc.generatedAt!==historyDoc?.generatedAt)throw Error("Exports cartes/historique non synchronisés");
    const last=historyRows(historyDoc).at(-1);
    const d=date(P.day(last?.date));
    if(P.day(cardsDoc.generatedAt)!==d)throw Error("La date du détail ne correspond pas à la date du total");
    const entries=cardsDoc.cards.map(card=>{
        const id=String(card.id??"");
        const grade=String(card.etat||"").trim().toUpperCase();
        const value=P.price(card,grade);
        // Preserve unpriced cards as null, never convert them into a free card.
        return [id,grade,value];
    }).sort((a,b)=>a[0].localeCompare(b[0],"en",{numeric:true}));
    return validateSnapshot({version:1,date:d,generatedAt:cardsDoc.generatedAt,totalValue:number(last.totalValue),source,entries});
}
function captureFiles(dataDir=DATA_DIR,source="published-export"){
    const cardsFile=path.join(dataDir,"cards.json"),historyFile=path.join(dataDir,"portfolio-history.json");
    if(!fs.existsSync(cardsFile)||!fs.existsSync(historyFile))return null;
    return createSnapshot(json(cardsFile),json(historyFile),source);
}
function writeSnapshot(snapshot,dir=SNAPSHOT_DIR,{allowNewer=false}={}){
    validateSnapshot(snapshot);
    fs.mkdirSync(dir,{recursive:true});
    const file=path.join(dir,snapshot.date+".json");
    if(fs.existsSync(file)){
        const old=validateSnapshot(json(file));
        if(old.generatedAt===snapshot.generatedAt&&old.totalValue===snapshot.totalValue&&JSON.stringify(old.entries)===JSON.stringify(snapshot.entries))return false;
        // A later successful publication of the same day is legitimate.
        // Never retroactively replace an existing verified file through recovery.
        if(!allowNewer||Date.parse(snapshot.generatedAt)<=Date.parse(old.generatedAt))throw Error("Snapshot déjà présent et différent : "+snapshot.date);
    }
    const tmp=file+".tmp-"+process.pid;
    fs.writeFileSync(tmp,JSON.stringify(snapshot)+"\n","utf8");
    try{fs.renameSync(tmp,file);}finally{if(fs.existsSync(tmp))fs.rmSync(tmp);}
    console.log("Valorisation publiée archivée : "+snapshot.date+" ; "+snapshot.entries.length+" ex. ; "+snapshot.totalValue+" EUR");
    return true;
}
function loadSnapshots(dir=SNAPSHOT_DIR){
    if(!fs.existsSync(dir))return [];
    return fs.readdirSync(dir).filter(f=>/^\d{4}-\d{2}-\d{2}\.json$/.test(f)).sort().map(f=>{
        const snapshot=validateSnapshot(json(path.join(dir,f)));
        if(f!==snapshot.date+".json")throw Error("Nom de fichier de valorisation incohérent : "+f);
        return snapshot;
    });
}
function confirmedSnapshots(snapshots,historyDoc){
    const totals=new Map(historyRows(historyDoc).map(r=>[P.day(r.date),number(r.totalValue)]));
    return snapshots.filter(s=>{
        if(!near(s.totalValue,totals.get(s.date)??null)){
            console.warn("Snapshot publié non appliqué (total différent/absent) : "+s.date);
            return false;
        }
        return true;
    });
}
function buildOverrides(rawRows,snapshots,historyDoc){
    const confirmed=confirmedSnapshots(snapshots,historyDoc);
    const dates=new Set(confirmed.map(s=>s.date));
    const index=P.buildIndex(rawRows.filter(r=>dates.has(P.day(r?.date))),"");
    const entries=[];
    for(const s of confirmed){
        const byId=index.get(s.date)||new Map();
        for(const [id,grade,value] of s.entries){
            const raw=byId.get(id);
            // Also compare the scalar used by older chart code.
            if(!raw||P.price(raw,grade,true)!==value||number(raw.estimatedPrice)!==value)
                entries.push([s.date,id,grade,value]);
        }
    }
    return {version:1,dates:confirmed.map(s=>s.date),entries};
}
function generateOverrides(rawRows,historyDoc,{dir=SNAPSHOT_DIR,currentSnapshot=null,outputDir=DATA_DIR,write=true}={}){
    const byDate=new Map(loadSnapshots(dir).map(s=>[s.date,s]));
    if(currentSnapshot){
        validateSnapshot(currentSnapshot);
        const old=byDate.get(currentSnapshot.date);
        if(old&&Date.parse(old.generatedAt)>Date.parse(currentSnapshot.generatedAt))throw Error("La valorisation courante est antérieure au snapshot publié pour cette date");
        byDate.set(currentSnapshot.date,currentSnapshot);
    }
    const result=buildOverrides(rawRows,[...byDate.values()].sort((a,b)=>a.date.localeCompare(b.date)),historyDoc);
    if(write){
        fs.mkdirSync(outputDir,{recursive:true});
        fs.writeFileSync(path.join(outputDir,"published-portfolio-overrides.json"),JSON.stringify(result),"utf8");
    }
    console.log("Valorisations publiées retenues : "+result.dates.length+" date(s), "+result.entries.length+" prix à réconcilier dans le cache portefeuille.");
    return result;
}
const git=(args,root=ROOT)=>execFileSync("git",args,{cwd:root,encoding:"utf8",maxBuffer:128*1024*1024,timeout:90000,windowsHide:true}).trim();
function gitSnapshot(commit,root=ROOT){
    if(!/^[a-f0-9]{40,64}$/.test(commit))throw Error("Commit Git complet attendu");
    const get=file=>JSON.parse(git(["show",commit+":frontend/data/"+file],root));
    return createSnapshot(get("cards.json"),get("portfolio-history.json"),"git:"+commit);
}
function verifyAgainstHistory(snapshot,doc){
    const target=historyRows(doc).find(r=>P.day(r.date)===snapshot.date);
    if(!near(snapshot.totalValue,number(target?.totalValue)))throw Error("Le total du commit ne correspond plus au total officiel de "+snapshot.date);
}
function main(){
    const args=process.argv.slice(2);
    const official=JSON.parse(git(["show","origin/main:frontend/data/portfolio-history.json"]));
    let snapshot;
    if(args[0]==="recover"&&args.length===3){
        const [_,expectedDate,commit]=args;
        date(expectedDate);
        // Verify that the exact source belongs to the user's remote branch.
        try{git(["merge-base","--is-ancestor",commit,"origin/main"]);}catch{throw Error("Le commit n'est pas un ancêtre vérifié de origin/main");}
        snapshot=gitSnapshot(commit);
        if(snapshot.date!==expectedDate)throw Error("La date du commit ne correspond pas à la date demandée");
        verifyAgainstHistory(snapshot,official);
        writeSnapshot(snapshot);
    }else if(args[0]==="capture-current"&&args.length===1){
        const sha=git(["rev-parse","origin/main"]);
        snapshot=gitSnapshot(sha);
        verifyAgainstHistory(snapshot,official);
        writeSnapshot(snapshot,SNAPSHOT_DIR,{allowNewer:true});
    }else throw Error("Utilisation : recover AAAA-MM-JJ <commit complet> | capture-current");
    console.log("Contrôle OK : "+snapshot.date+" — "+snapshot.totalValue+" EUR, "+snapshot.entries.length+" exemplaires. Turso intact.");
}
if(require.main===module)try{main();}catch(e){console.error("Erreur : "+e.message);process.exitCode=1;}
module.exports={SNAPSHOT_DIR,createSnapshot,validateSnapshot,captureFiles,writeSnapshot,loadSnapshots,buildOverrides,generateOverrides,gitSnapshot,verifyAgainstHistory};
