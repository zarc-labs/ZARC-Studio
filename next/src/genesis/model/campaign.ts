// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2026 ZARC Labs
import type { Contract } from "../types";
import { digest, runRegression, type Campaign } from "./compat";
import { DEFAULT_INSTALLED } from "./genesis";
import { SCENARIO_ID } from "./runtime";

type Config=Record<string,string>;
const canonicalConfig=(config:Config)=>JSON.stringify(Object.entries(config).sort(([a],[b])=>a.localeCompare(b)));
export const sameAllocation=(a:Config,b:Config)=>canonicalConfig(a)===canonicalConfig(b);
// Entire declaration snapshot, not version/count or a short fixture digest.
export const sameContracts=(a:Contract[],b:Contract[])=>JSON.stringify(a)===JSON.stringify(b);

export function createCampaign(installed:Config,contracts:Contract[],sequence:number,at=Date.now()):Campaign {
 return {id:"campaign-"+sequence,label:"Synthetic campaign "+sequence,at,digest:digest(installed),
  installed:structuredClone(installed),contracts:structuredClone(contracts),scenarioId:SCENARIO_ID,results:runRegression(installed,contracts)};
}
export function campaignPair(campaigns:Campaign[],installed:Config,contracts:Contract[]){
 const matching=campaigns.filter(c=>c.scenarioId===SCENARIO_ID&&sameContracts(c.contracts,contracts));
 return {baseline:matching.find(c=>sameAllocation(c.installed,DEFAULT_INSTALLED)),current:[...matching].reverse().find(c=>sameAllocation(c.installed,installed))};
}
export function compareCampaigns(before:Campaign,after:Campaign){
 if(before.scenarioId!==after.scenarioId||!sameContracts(before.contracts,after.contracts))throw Error("Campaign scenario or contract declarations differ");
 return after.results.map(r=>{
  const b=before.results.find(x=>x.id===r.id&&x.unit===r.unit&&x.limit===r.limit&&x.better===r.better);
  return {test:r.id,name:r.name,unit:r.unit,limit:r.limit,before:b?.value??null,after:r.value,delta:b?+(r.value-b.value).toFixed(2):null,pass:r.pass,beforePass:b?.pass??null};
 });
}
