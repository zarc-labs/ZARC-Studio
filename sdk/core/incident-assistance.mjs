// SPDX-License-Identifier: Apache-2.0
// Bounded, local advice for the behavioral Mission only.
import {validateRequest,validateOutput} from './assistant-policy.mjs';
import {createEngineeringProvider} from './assistant-engineering.mjs';
const buses=['UART','CAN','ETHERNET','SOMEIP'];
const assert=(ok,message)=>{if(!ok)throw Error(message);};
const copy=x=>JSON.parse(JSON.stringify(x));
export function createIncidentAssistant(){
 const plans=new WeakMap(),audit=[];
 function record(event,data){audit.push({event,...data});if(audit.length>100)audit.shift();}
 async function inspect(mission,signal=new AbortController().signal){
  assert(mission?.lab?.faults instanceof Set&&Array.isArray(mission.lab.log),'Behavioral mission required');
  const lab=mission.lab, rows=lab.log.slice(-1000).filter(r=>r.kind==='fault'||r.kind==='frame'&&r.action==='DROP').slice(-16);
  const evidence=rows.map(r=>({id:'event:'+r.seq,sequence:r.seq,timeMs:r.timeMs,kind:r.kind,bus:r.bus??null,action:r.action??null,enabled:r.enabled??null}));
  const context=evidence.map(e=>({id:e.id,kind:'diagnostic',label:'Modeled '+e.kind,revision:'mission-event:'+e.sequence,text:JSON.stringify(e)}));
  const request=validateRequest({task:'review-summary',question:'Review modeled communication faults and dropped frames',context});
  const response=validateOutput(await createEngineeringProvider().respond(request,signal),request);
  assert(!signal.aborted,'Cancelled');
  const findings=buses.filter(bus=>lab.faults.has(bus)).map(bus=>{
   const refs=evidence.filter(e=>e.bus===bus).map(e=>e.id);
   return {bus,observations:refs,hypothesis:'A modeled bus fault may explain dropped frames on '+bus+'.',uncertainty:'Other causes may contribute; inspect the referenced events.'};
  });
  const report={schema:'zarc.studio.incident-advice/1',origin:'SYNTHETIC_BEHAVIOURAL',classification:'UNVERIFIED_ASSISTANCE',evidence,findings,
   assistant:response,limitations:'Local deterministic advice. No native execution, verification or safety verdict.'};
  record('inspected',{references:evidence.map(e=>e.id)});return copy(report);
 }
 function propose(mission,bus){
  assert(buses.includes(bus)&&mission.lab.faults.has(bus),'No active modeled fault for bus');
  const last=mission.lab.log.findLast(r=>r.kind==='fault'&&r.bus===bus);
  assert(last?.enabled===true,'Fault evidence unavailable');
  const plan=Object.freeze({action:'restore-modeled-bus',bus,evidence:'event:'+last.seq});
  plans.set(plan,{mission,last});record('proposed',{bus,evidence:plan.evidence});return plan;
 }
 function approve(mission,plan,approved){
  const bound=plans.get(plan);
  assert(approved===true&&bound?.mission===mission,'Explicit approval required');
  const last=mission.lab.log.findLast(r=>r.kind==='fault'&&r.bus===plan.bus);
  assert(mission.lab.faults.has(plan.bus)&&last===bound.last&&last.enabled===true,'Proposal is stale');
  plans.delete(plan);
  mission.command('bus',{bus:plan.bus,enabled:false});
  record('approved-modeled-restore',{bus:plan.bus,evidence:plan.evidence});
 }
 return Object.freeze({inspect,propose,approve,audit:()=>copy(audit)});
}
