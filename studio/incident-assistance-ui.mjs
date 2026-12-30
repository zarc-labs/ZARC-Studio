// SPDX-License-Identifier: Apache-2.0
import {createIncidentAssistant} from '../core/incident-assistance.mjs';
export function mountIncidentAssistance(host,mission,refresh){
 const assistant=createIncidentAssistant();
 const el=(tag,text='')=>{const n=document.createElement(tag);n.textContent=text;return n;};
 const panel=el('details'),status=el('p'),output=el('pre'),approval=el('input'),label=el('label','Approve modeled bus restoration ');
 status.setAttribute('role','status');output.tabIndex=0;approval.type='checkbox';label.append(approval);
 const button=(name,fn)=>{const b=el('button',name);b.type='button';b.onclick=async()=>{try{await fn();}catch(e){status.textContent=e.message;}};return b;};
 let plan=null;
 const inspect=button('Inspect modeled incidents',async()=>{
  plan=null;approval.checked=false;apply.disabled=true;propose.disabled=true;
  const report=await assistant.inspect(mission);output.textContent=JSON.stringify(report,null,2);
  buses.replaceChildren();
  for(const finding of report.findings){const o=el('option',finding.bus);o.value=finding.bus;buses.append(o);}
  propose.disabled=!report.findings.length;status.textContent='Review observations and hypotheses before proposing a change.';
 });
 const buses=el('select');buses.setAttribute('aria-label','Modeled faulty bus');
 const propose=button('Draft restoration',()=>{
  plan=assistant.propose(mission,buses.value);approval.checked=false;apply.disabled=true;
  status.textContent='Proposed '+plan.action+' for '+plan.bus+' based on '+plan.evidence+'.';
 });
 const apply=button('Apply approved modeled restoration',()=>{
  assistant.approve(mission,plan,approval.checked);plan=null;approval.checked=false;apply.disabled=true;
  status.textContent='Modeled restoration applied. Inspect fresh traffic to verify recovery.';
  output.textContent=JSON.stringify(assistant.audit(),null,2);refresh();
 });
 approval.onchange=()=>{apply.disabled=!approval.checked||!plan;};
 buses.onchange=()=>{plan=null;approval.checked=false;apply.disabled=true;};
 propose.disabled=apply.disabled=true;
 panel.append(el('summary','Engineering incident assistant'),el('p','Local deterministic advice for the behavioral vehicle only. All hypotheses require review.'),inspect,buses,propose,label,apply,status,output);
 host.append(panel);return panel;
}
