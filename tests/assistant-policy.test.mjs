// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import test from 'node:test';
import assert from 'node:assert/strict';
import {createAssistant,createMockProvider,redact,validateOutput} from '../core/assistant-policy.mjs';
const item={id:'notes',kind:'notes',label:'Scratch notes',revision:'current',text:'review'};
const config={enabled:true,provider:'deterministic-mock',allowNotes:false,limit:2};
test('disabled default; selected context and single-use approval; quota',async()=>{
 const a=createAssistant({scope:()=>1});
 assert.throws(()=>a.prepare('documentation','review',[item]));
 a.configure(config);const p=a.prepare('documentation','review',[item]);
 await assert.rejects(a.submit(p.id+1));const r=await a.submit(p.id);
 assert.equal(r.classification,'UNVERIFIED_ASSISTANCE');assert.equal(r.citations[0].id,'notes');
 await assert.rejects(a.submit(p.id));assert.throws(()=>a.applyNotes(r.id));
 await a.submit(a.prepare('document-search','review',[item]).id);
 await assert.rejects(a.submit(a.prepare('document-search','review',[item]).id));
});
test('redaction, secret questions and invalid citation',async()=>{
 assert.match(redact('password=secret'),/REDACTED/);
 const provider={id:'bad',local:true,respond:async()=>({answer:'x',citations:['other-project'],uncertainty:'unknown',proposal:null})};
 const a=createAssistant({scope:()=>1,providers:[provider]});a.configure({...config,provider:'bad'});
 assert.throws(()=>a.prepare('document-search','api_key=abc',[item]));
 const p=a.prepare('document-search','review',[{...item,text:'password=secret'}]);assert.match(p.request.context[0].text,/REDACTED/);
 await assert.rejects(a.submit(p.id));
});
test('scope change invalidates pending result, provider failure, cancellation',async()=>{
 let scope=1,resolve;const provider={id:'late',local:true,respond:()=>new Promise(r=>resolve=r)};
 const a=createAssistant({scope:()=>scope,providers:[provider]});a.configure({...config,provider:'late'});
 const run=a.submit(a.prepare('document-search','review',[item]).id);scope=2;a.sync();resolve({answer:'old',citations:[],uncertainty:'unknown',proposal:null});await assert.rejects(run);assert.equal(a.state().enabled,false);
 a.configure({...config,provider:'late'});const next=a.submit(a.prepare('document-search','review',[item]).id);a.cancel();resolve({answer:'old',citations:[],uncertainty:'unknown',proposal:null});await assert.rejects(next);
 const b=createAssistant({scope:()=>1,providers:[{id:'fail',local:true,respond:async()=>{throw Error('private payload')}}]});b.configure({...config,provider:'fail'});await assert.rejects(b.submit(b.prepare('document-search','review',[item]).id),/Provider failed/);
});
test('explicit scratch-only approval, undo and stale-write rejection',async()=>{
 let text=item.text;const a=createAssistant({scope:()=>1,notes:{read:()=>text,write:v=>{text=v}}});a.configure({...config,allowNotes:true});
 let r=await a.submit(a.prepare('documentation','review',[item]).id);assert.equal(text,'review');a.applyNotes(r.id);assert.match(text,/Engineering review/);a.rollback();assert.equal(text,'review');
 r=await a.submit(a.prepare('documentation','review',[item]).id);text='human edit';assert.throws(()=>a.applyNotes(r.id));assert.equal(text,'human edit');
});
test('reject invalid proposal and external provider',async()=>{
 assert.throws(()=>createAssistant({scope:()=>1,providers:[{id:'cloud',local:false,respond(){}}]}));
 const provider={id:'invalid',local:true,respond:async()=>({answer:'x',citations:[],uncertainty:'unknown',proposal:{kind:'source',target:'notes',before:'review',after:'changed',rationale:'wrong type'}})};
 const a=createAssistant({scope:()=>1,providers:[provider]});a.configure({...config,provider:'invalid'});await assert.rejects(a.submit(a.prepare('documentation','review',[item]).id));
});

test('cancellation settles even if adapter ignores its abort signal',async()=>{
 const provider={id:'stalled',local:true,respond:()=>new Promise(()=>{})};
 const a=createAssistant({scope:()=>1,providers:[provider]});a.configure({...config,provider:'stalled'});
 const run=a.submit(a.prepare('document-search','review',[item]).id);a.cancel();
 await assert.rejects(run);assert.equal(a.state().busy,false);
});
test('unrequested write proposal cannot be admitted',async()=>{
 const provider={id:'unsolicited',local:true,respond:async()=>({answer:'x',citations:[],uncertainty:'unknown',proposal:{kind:'notes',target:'notes',before:'review',after:'changed',rationale:'unsolicited'}})};
 const a=createAssistant({scope:()=>1,providers:[provider]});a.configure({...config,provider:'unsolicited',allowNotes:true});
 await assert.rejects(a.submit(a.prepare('document-search','review',[item]).id));
});

test('scratch source proposal requires separate write permission and exact before image',async()=>{
 const src={id:'source:1',kind:'source',label:'Scratch source',revision:'current',text:'int a;'};let content=src.text;
 const p={id:'source-example',local:true,respond:async()=>({answer:'Draft only',citations:['source:1'],uncertainty:'Not compiled',proposal:{kind:'source',target:'source:1',before:src.text,after:'int b;',rationale:'Example rename'}})};
 const a=createAssistant({scope:()=>1,providers:[p],source:{read:id=>id===src.id?content:null,write:(id,v)=>{assert.equal(id,src.id);content=v;}}});
 a.configure({...config,provider:p.id});let r=await a.submit(a.prepare('source-proposal','rename',[src]).id);assert.throws(()=>a.applySource(r.id));
 a.configure({...config,provider:p.id,allowSource:true});r=await a.submit(a.prepare('source-proposal','rename',[src]).id);a.applySource(r.id);assert.equal(content,'int b;');a.rollback();assert.equal(content,'int a;');
});

test('configuration proposal requires explicit domain validator and exact context',async()=>{
 const cfg={id:'config',kind:'configuration',label:'Configuration',revision:'current',text:'{"version":1,"name":"A"}'};
 const provider={id:'config-example',local:true,respond:async()=>({answer:'Draft',citations:['config'],uncertainty:'Not verified',proposal:{kind:'configuration',target:'config',before:cfg.text,after:'{"version":1,"name":"B"}',rationale:'Example name'}})};
 const deny=createAssistant({scope:()=>1,providers:[provider]});deny.configure({...config,provider:provider.id});await assert.rejects(deny.submit(deny.prepare('configuration-proposal','rename',[cfg]).id));
 const a=createAssistant({scope:()=>1,providers:[provider],configuration:{validate:p=>JSON.parse(p.after).version===1}});a.configure({...config,provider:provider.id});const r=await a.submit(a.prepare('configuration-proposal','rename',[cfg]).id);assert.equal(r.proposal.kind,'configuration');
});

test('configuration write requires distinct grant and fresh eligible proposal',async()=>{
 const cfg={id:'config',kind:'configuration',label:'Project',revision:'current',text:'{"name":"A"}'};
 const after='{"name":"B"}';let current=cfg.text,writes=0;
 const provider={id:'config-example',local:true,respond:async()=>({answer:'Draft',citations:['config'],uncertainty:'Not verified',proposal:{kind:'configuration',target:'config',before:cfg.text,after,rationale:'Name only'}})};
 const a=createAssistant({scope:()=>1,providers:[provider],configuration:{validate:()=>true,canApply:p=>p.before===current,apply:p=>{current=p.after;writes++;}}});
 a.configure({...config,provider:provider.id});let r=await a.submit(a.prepare('configuration-proposal','rename',[cfg]).id);assert.throws(()=>a.applyConfiguration(r.id));assert.equal(writes,0);
 a.configure({...config,provider:provider.id,allowSource:false,allowConfiguration:true,limit:4});
 r=await a.submit(a.prepare('configuration-proposal','rename',[cfg]).id);current='{"name":"Human edit"}';assert.throws(()=>a.applyConfiguration(r.id));assert.equal(writes,0);
 current=cfg.text;a.applyConfiguration(r.id);assert.equal(current,after);assert.equal(writes,1);assert.throws(()=>a.applyConfiguration(r.id));
});

test('isolated candidate creation has explicit action and cannot reuse approval',async()=>{
 const cfg={id:'config',kind:'configuration',label:'Project',revision:'current',text:'{"name":"Original"}'};
 const provider={id:'draft-model',local:true,respond:async()=>({answer:'Draft candidate',citations:['config'],uncertainty:'No safety approval',proposal:{kind:'configuration',target:'config',before:cfg.text,after:'{"name":"Candidate"}',rationale:'Separate candidate'}})};
 let created=0;const a=createAssistant({scope:()=>1,providers:[provider],configuration:{validate:()=>true,canApply:(p,mode)=>mode==='candidate',apply:(p,mode)=>{assert.equal(mode,'candidate');created++;}}});
 a.configure({...config,provider:provider.id,allowSource:false,allowConfiguration:true});
 const r=await a.submit(a.prepare('configuration-proposal','draft candidate',[cfg]).id);
 assert.throws(()=>a.applyConfiguration(r.id));assert.equal(created,0);
 a.applyConfiguration(r.id,'candidate');assert.equal(created,1);assert.throws(()=>a.applyConfiguration(r.id,'candidate'));
});

test('preview and proposal expiry, provider provenance, scope IDs never reused',async()=>{
 let time=1000,scope=1,text=item.text;
 const a=createAssistant({scope:()=>scope,now:()=>time,notes:{read:()=>text,write:v=>{text=v;}}});
 a.configure({...config,allowNotes:true});const expired=a.prepare('documentation','review',[item]);
 time+=120000;await assert.rejects(a.submit(expired.id));
 const valid=a.prepare('documentation','review',[item]);const r=await a.submit(valid.id);
 assert.equal(r.providerId,'deterministic-mock');assert.equal(r.createdAt,time);assert.equal(r.expiresAt,time+300000);
 time=r.expiresAt;assert.equal(a.state().canApproveResult,false);assert.throws(()=>a.applyNotes(r.id));assert.equal(text,item.text);
 scope=2;a.sync();a.configure(config);const later=a.prepare('document-search','review',[item]);assert.ok(later.id>r.id);await assert.rejects(a.submit(valid.id));
});
test('operator provider admission expiry rejects late response',async()=>{
 let time=1000,resolve;
 const p={id:'expiring',authorized:true,validUntil:()=>2000,respond:()=>new Promise(r=>resolve=r)};
 const a=createAssistant({scope:()=>1,now:()=>time,providers:[p]});a.configure({...config,provider:p.id});
 const job=a.submit(a.prepare('document-search','review',[item]).id);time=2000;resolve({answer:'late',citations:['notes'],uncertainty:'unknown',proposal:null});
 await assert.rejects(job);assert.equal(a.state().providerAvailable,false);assert.throws(()=>a.prepare('document-search','review',[item]));
});

test('approved change and rollback retain metadata provenance without scratch content',async()=>{
 let value=item.text;
 const a=createAssistant({scope:()=>1,notes:{read:()=>value,write:v=>{value=v;}}});
 a.configure({...config,allowNotes:true});const r=await a.submit(a.prepare('documentation','review',[item]).id);
 a.applyNotes(r.id);a.rollback();
 const events=a.state().audit.filter(e=>e.event==='scratch-notes-applied'||e.event==='scratch-edit-rolled-back');
 assert.equal(events.length,2);
 for(const e of events){assert.equal(e.responseId,r.id);assert.equal(e.providerId,r.providerId);assert.equal(e.classification,'UNVERIFIED_ASSISTANCE');assert.equal(e.proposalKind,'notes');assert.equal(Object.hasOwn(e,'before'),false);assert.equal(Object.hasOwn(e,'after'),false);}
});

test('offline providers stamp the record-level classification and a forged classification is refused',async()=>{
 const mock=await createMockProvider().respond({task:'document-search',question:'review',context:[item]},new AbortController().signal);
 assert.equal(mock.classification,'UNVERIFIED_ASSISTANCE');
 const base={answer:'x',citations:[],uncertainty:'unknown',proposal:null};
 const request={task:'document-search',question:'review',context:[item]};
 assert.equal(validateOutput({...base,classification:'UNVERIFIED_ASSISTANCE'},request).classification,'UNVERIFIED_ASSISTANCE');
 const provider={id:'forge',local:true,respond:async()=>({...base,classification:'PASSING EVIDENCE'})};
 const a=createAssistant({scope:()=>1,providers:[provider]});a.configure({...config,provider:provider.id});
 await assert.rejects(a.submit(a.prepare('document-search','review',[item]).id));
});
