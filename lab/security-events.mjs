// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* STU-SAFE-004: security and configuration event recording with mandatory
   redaction. Pure in-memory model: no storage, transfer or execution
   authority. Identity fields refuse secrets; free-form detail is limited to
   short reference strings so proprietary payloads (for example algorithm
   bodies or key material) are never recorded, only redacted references. */
import {isStrictPlainObject} from '../core/contracts.mjs';
import {redact} from '../core/assistant-policy.mjs';

function createSecurityEventLog(){
 const fail=m=>{throw new Error(m)};
 const plain = isStrictPlainObject;
 const bounded=(v,n)=>typeof v==='string'&&v.trim().length>0&&v.length<=n;
 const KINDS=['security','configuration'];
 const OUTCOMES=['permitted','refused','failure'];
 const DETAIL_KEYS=['reason','reference'];
 const MAX_DETAIL_VALUE=512,MAX_CAPACITY=4096;
 const secretFree=v=>typeof v==='string'&&redact(v)===v;
 const copy=v=>JSON.parse(JSON.stringify(v));

 function createEventLog({limit=256}={}){
  if(!Number.isSafeInteger(limit)||limit<1||limit>MAX_CAPACITY)fail('Invalid event capacity');
  const events=[];let dropped=0,seq=0;

  function record(event){
   if(!plain(event)||!['at','kind','actor','subject','outcome'].every(k=>Object.hasOwn(event,k))||Object.keys(event).length<5||Object.keys(event).length>6||Object.keys(event).some(k=>!['at','kind','actor','subject','outcome','detail'].includes(k)))fail('Invalid security event');
   if(!Number.isSafeInteger(event.at)||event.at<0)fail('Invalid event time');
   if(!KINDS.includes(event.kind))fail('Invalid event kind');
   if(!OUTCOMES.includes(event.outcome))fail('Invalid event outcome');
   if(!bounded(event.actor,100)||!secretFree(event.actor))fail('Invalid or sensitive event actor');
   if(!bounded(event.subject,200)||!secretFree(event.subject))fail('Invalid or sensitive event subject');
   let detail={};
   if(Object.hasOwn(event,'detail')){
    const d=event.detail;
    if(!plain(d)||Object.keys(d).length>DETAIL_KEYS.length||Object.keys(d).some(k=>!DETAIL_KEYS.includes(k)))fail('Invalid event detail');
    for(const [k,v] of Object.entries(d)){
     if(typeof v!=='string'||v.length>MAX_DETAIL_VALUE)fail('Oversized or invalid event detail');
     // Redaction, not refusal, inside detail: references may leak a secret
     // fragment but the exported record must never contain it.
     detail[k]=redact(v);
    }
   }
   const entry={sequence:++seq,at:event.at,kind:event.kind,actor:event.actor,subject:event.subject,outcome:event.outcome,detail};
   if(events.length===limit){events.shift();dropped++;}
   events.push(entry);
   return copy(entry);
  }

  function snapshot(){
   return {version:1,events:copy(events),dropped,secrecy:'identity fields refused; detail values redacted by pattern'};
  }

  return Object.freeze({record,snapshot,latest:()=>events.length?copy(events.at(-1)):null});
 }

 return Object.freeze({createEventLog});
}

export const {createEventLog}=createSecurityEventLog();