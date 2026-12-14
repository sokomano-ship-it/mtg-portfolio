"use strict";

// A tiny dedicated persisted state is committed daily. Do not commit the
// entire pricingModels.json in the daily job: that would also change legacy
// FWB/global model persistence and substantially enlarge generated commits.
const fs=require("node:fs"),path=require("node:path");
const {italianParent,trainItalianModel,estimateItalianCard}=require("./italianPricing");
const stateFile=path.join(__dirname,"..","data","italianPricingState.json");
const observationsFile=path.join(__dirname,"..","data","marketObservations.json");
const normalize=v=>String(v||"").trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"");
const italianModelKey=card=>[normalize(card.nomCarte||card.nomBase),normalize(card.edition),normalize(card.langue)].join("|");

function readItalianState(){
  if(!fs.existsSync(stateFile))return {};
  const parsed=JSON.parse(fs.readFileSync(stateFile,"utf8"));
  if(parsed.version!==1||!parsed.models||typeof parsed.models!=="object")throw Error("Invalid Italian pricing state");
  return parsed.models;
}
function writeItalianState(models){
  const own=Object.fromEntries(Object.entries(models).filter(([,m])=>m?.modelType==="italian_observation_proxy"));
  const tmp=stateFile+".tmp";
  fs.writeFileSync(tmp,JSON.stringify({version:1,models:own},null,2));
  fs.renameSync(tmp,stateFile);
}
let cache=null,obsCache=null;
// Push deployments reuse pricingSimulation.json from Git, which can be stale
// because daily workflow does not commit that large file. Only the Italian
// rows must be rebuilt from their dedicated state, never from stale English
// proxies. Explicit manual models remain untouched.
function protectItalianExport(card,simulation){
  if(!italianParent(card)||String(simulation?.pricingModel||"").startsWith("manual_"))return simulation;
  cache ??= readItalianState();
  let model=cache[italianModelKey(card)];
  if(!model){
    obsCache ??= fs.existsSync(observationsFile)?JSON.parse(fs.readFileSync(observationsFile,"utf8")):[];
    model=trainItalianModel(card,{observations:obsCache});
  }
  return {...simulation,...estimateItalianCard(card,model)};
}

module.exports={readItalianState,writeItalianState,protectItalianExport,italianModelKey};
