// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2026 ZARC Labs
import {runScenarioBatch,runScenarioParameterSweep} from "../../lab/scenario-batch.mjs";
import {validateScenarioDocument} from "../../lab/scenario-document.mjs";
type Request={id:number;kind:"batch";documents:unknown[]}|{id:number;kind:"sweep";document:unknown;parameter:string;values:number[]};
self.addEventListener("message",(event:MessageEvent<Request>)=>{
 const request=event.data;
 try{
  const result=request.kind==="batch"?runScenarioBatch({documents:request.documents.map(d=>validateScenarioDocument(d)),seeds:undefined}):runScenarioParameterSweep({document:validateScenarioDocument(request.document),parameter:request.parameter,values:request.values});
  self.postMessage({id:request.id,kind:request.kind,result});
 }catch(e){self.postMessage({id:request.id,error:e instanceof Error?e.message:String(e)})}
});
