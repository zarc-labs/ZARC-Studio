// SPDX-License-Identifier: Apache-2.0
import {missionProvenance} from './provenance-policy.mjs';

export function mountProvenancePanel(host){
  const el=(tag,text='')=>{const n=document.createElement(tag);n.textContent=text;return n;};
  const panel=el('details'),title=el('summary','Execution provenance'),status=el('p'),rows=el('pre');
  status.setAttribute('role','status');
  panel.append(title,el('p','Model, replay and provisional host reports have separate evidence scopes. A browser event cannot certify native execution.'),status,rows);
  host.append(panel);
  const makeId=()=> 'mission-'+crypto.randomUUID();
  let sessionId=makeId(),current=null;
  return {
    reset(){sessionId=makeId();current=null;},
    update(view,replay=false){
      current=missionProvenance(view,{sessionId,replay});
      if(panel.open){
        status.textContent=current.scope+' · '+current.sources.map(s=>s.quality).join(' · ');
        rows.textContent=JSON.stringify(current,null,2);
      }
    },
    exportEvidence(evidence){return {...evidence,provenance:current??null};}
  };
}
