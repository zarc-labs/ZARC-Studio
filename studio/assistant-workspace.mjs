/* Modern workspace only. The mock adapter never calls a network endpoint. */
import {createAssistant,TASKS} from './assistant-policy.mjs';
export function mountAssistant(root,{scope,getContext,notes}){
 const controller=createAssistant({scope,notes});
 const node=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n;};
 const label=(title,input)=>{const n=node('label',title+' ');n.append(input);return n;};
 const action=(title,fn)=>{const b=node('button',title);b.type='button';b.addEventListener('click',()=>{try{fn();}catch(e){status.textContent=e.message;}refresh();});return b;};
 const enabled=node('input');enabled.type='checkbox';
 const provider=node('select');provider.append(new Option('Deterministic offline mock (not a language model)','deterministic-mock'));
 const writable=node('input');writable.type='checkbox';
 const limit=node('input');limit.type='number';limit.min='1';limit.max='50';limit.value='10';
 const task=node('select');for(const t of TASKS)task.append(new Option(t.replaceAll('-',' '),t));
 const question=node('textarea');question.maxLength=1000;question.rows=3;
 const status=node('p','Disabled by default.');status.setAttribute('role','status');
 const preview=node('pre'),answer=node('pre'),audit=node('pre'),selection=node('fieldset');
 selection.append(node('legend','Select exactly the context to include'));
 const kinds=['configuration','requirement','source','diagnostic','measurement','simulation','notes'];
 const choices=kinds.map(k=>{const c=node('input');c.type='checkbox';selection.append(label(k,c));return c;});
 const config=node('fieldset');config.append(node('legend','Explicit session configuration'),label('Enable optional assistant',enabled),label('Provider',provider),label('Allow approved edits to scratch notes only',writable),label('Maximum requests per project session',limit));
 let pendingPreview=null,output=null,identity=scope(),epoch=0;
 function clear(){pendingPreview=null;output=null;preview.textContent='';answer.textContent='';}
 function scopeRefresh(){const next=scope();if(next!==identity){identity=next;epoch++;controller.sync();clear();question.value='';choices.forEach(c=>c.checked=false);enabled.checked=false;writable.checked=false;status.textContent='Project session changed. Assistant disabled; previous context cleared.';}refresh();}
 function refresh(){const s=controller.state();prepare.disabled=!s.enabled||s.busy;send.disabled=!s.enabled||s.busy||!pendingPreview||s.used>=s.limit;cancel.disabled=!s.busy&&!pendingPreview&&!output;apply.disabled=!s.enabled||!s.allowNotes||output?.proposal?.kind!=='notes';rollback.disabled=!s.enabled||!s.allowNotes||!s.canRollback;usage.textContent='Requests: '+s.used+' / '+s.limit+' · external cost: none (offline mock)';audit.textContent=JSON.stringify(s.audit,null,2);}
 const save=action('Apply session configuration',()=>{scopeRefresh();epoch++;controller.configure({enabled:enabled.checked,provider:provider.value,allowNotes:writable.checked,limit:Number(limit.value)});clear();status.textContent=enabled.checked?'Mock enabled. Read-only unless scratch-note permission was explicitly selected.':'Disabled.';});
 const prepare=action('Preview selected context',()=>{scopeRefresh();clear();pendingPreview=controller.prepare(task.value,question.value,getContext(kinds.filter((_,i)=>choices[i].checked)));preview.textContent=JSON.stringify(pendingPreview.request,null,2);status.textContent='Review this exact redacted payload before approving. No transmission has occurred.';});
 const send=action('Approve preview and run mock',()=>{scopeRefresh();if(!pendingPreview)return;const id=pendingPreview.id,runEpoch=++epoch;pendingPreview=null;status.textContent='Running deterministic local mock.';controller.submit(id).then(r=>{if(epoch!==runEpoch||scope()!==identity)return;output=r;answer.textContent=JSON.stringify(r,null,2);status.textContent='Unverified assistance only. No verification executed.';}).catch(e=>{if(epoch===runEpoch)status.textContent=e.message;}).finally(()=>{if(epoch===runEpoch)refresh();});});
 const cancel=action('Cancel / clear request',()=>{epoch++;controller.cancel();clear();status.textContent='Request cancelled or cleared.';});
 const apply=action('Approve change to scratch notes',()=>{scopeRefresh();if(!output)return;controller.applyNotes(output.id);clear();status.textContent='Scratch notes modified locally; not exported or committed.';});
 const rollback=action('Rollback last scratch-note edit',()=>{scopeRefresh();controller.rollback();clear();status.textContent='Previous scratch notes restored.';});
 const usage=node('p');config.append(save);
 root.append(node('p','Optional, offline and disabled by default. Only the deterministic mock is available. Do not enter credentials or secrets. Context is untrusted data; results are suggestions, never executed evidence. No source/configuration writes, physical control, shell, deployment or external transmission.'),config,selection,label('Engineering task',task),label('Question',question),prepare,send,cancel,status,usage,node('h2','Exact context preview'),preview,node('h2','Unverified response / proposed before and after'),answer,apply,rollback,node('h2','Session audit (metadata only)'),audit);
 for(const input of [task,question,...choices])input.addEventListener('input',()=>{if(pendingPreview){controller.cancel();clear();status.textContent='Context selection changed. Prepare a new preview.';refresh();}});
 refresh();return Object.freeze({refreshScope:scopeRefresh,close(){epoch++;controller.close();clear();question.value='';}});
}
