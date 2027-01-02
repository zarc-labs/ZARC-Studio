// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2027 ZARC Labs
import type {Contract} from "../types";
import {contractErrorCount} from "../contracts";
import {SLOTS,DEFAULT_INSTALLED} from "./genesis";
import {checkCompatibility,type Campaign} from "./compat";
import {campaignPair,compareCampaigns,sameAllocation} from "./campaign";
import {buildEvidencePackage} from "./evidence-package";
import type {RuntimeEvent} from "./runtime";

type Config=Record<string,string>;
/** Fixture preflight/evaluation only: does not provide external interoperability or release evidence. */
export function evaluateFixture(installed:Config,contracts:Contract[],campaigns:Campaign[],visited:number[]){
 const declarationErrors=contracts.reduce((count,contract)=>count+contractErrorCount(contract)+(contract.signals.length===0?1:0),0);
 const slots=SLOTS.map(s=>{
  const result=checkCompatibility(s.nodeId,installed[s.nodeId],contracts);
  return {id:s.nodeId,name:s.label,component:installed[s.nodeId],compatible:result.ok,refusals:result.findings.filter(f=>f.level==="fail").map(f=>({area:f.area,title:f.title}))};
 });
 const matched=campaignPair(campaigns,installed,contracts);
 const replacement=!sameAllocation(installed,DEFAULT_INSTALLED);
 // A reference run paired with itself is not a replacement comparison.
 const comparable=Boolean(replacement&&matched.baseline&&matched.current);
 const comparison=comparable?compareCampaigns(matched.baseline!,matched.current!):[];
 const count=new Set(visited.filter(step=>Number.isInteger(step)&&step>=0&&step<20)).size;
 const guideComplete=Array.from({length:20},(_,step)=>step).every(step=>visited.includes(step));
 return {scope:"SYNTHETIC_FIXTURE_ONLY",acceptance:"NOT RUN",nativeExecution:"NOT RUN",physicalQualification:"NOT RUN",
  declarationErrors,slots,blocked:slots.filter(s=>!s.compatible).length,
  guide:{actionsVisited:count,actionsExpected:20,complete:guideComplete},replacement,
  campaigns:{reference:matched.baseline?.id??null,current:matched.current?.id??null,comparable,regressionPass:matched.current?.results.filter(r=>r.pass).length??null,regressionTotal:matched.current?.results.length??null},
  comparison,limitations:["Fictional suppliers and declared fixture contracts","Calculated campaign results are not measurements","Demonstration visit count is not requirements acceptance","Native execution and hardware qualification are not established"]};
}
export function customerFixtureReport(installed:Config,contracts:Contract[],campaigns:Campaign[],visited:number[],history:{label:string}[],trace:RuntimeEvent[]){
 return {schema:"zarc-studio.customer-fixture-evaluation/1",generatedAt:new Date().toISOString(),
  ...evaluateFixture(installed,contracts,campaigns,visited),evidence:buildEvidencePackage(installed,contracts,campaigns,history,trace)};
}
