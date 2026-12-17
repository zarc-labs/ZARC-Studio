// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import test from 'node:test';
import assert from 'node:assert/strict';
import {createAssistant,createMockProvider,validateRequest,validateOutput} from '../core/assistant-policy.mjs';
import {createEngineeringProvider} from '../core/assistant-engineering.mjs';

const item={id:'fixture-doc',kind:'document',label:'Fixture review',revision:'fixture-1',text:'review configuration'};
const request=validateRequest({task:'document-search',question:'review',context:[item]});
const providers=()=>[createMockProvider(),createEngineeringProvider()];
const config=id=>({enabled:true,provider:id,allowNotes:false,limit:4});

test('AI-001 two offline adapters implement the same request and response contract reproducibly',async()=>{
 for(const provider of providers()){
  const first=await provider.respond(structuredClone(request),new AbortController().signal);
  const second=await provider.respond(structuredClone(request),new AbortController().signal);
  assert.deepEqual(first,second);
  const result=validateOutput(first,request);
  assert.equal(result.classification,'UNVERIFIED_ASSISTANCE');
  assert.equal(result.proposal,null);
  assert.ok(result.citations.every(c=>c.id===item.id));
  assert.equal(provider.local,true);
 }
});

test('AI-001 switching providers requires a fresh context approval without replacing the session controller',async()=>{
 const assistant=createAssistant({scope:()=>1,providers:providers(),now:()=>1000});
 try{
  assistant.configure(config('deterministic-mock'));
  const old=assistant.prepare(request.task,request.question,request.context);
  assistant.configure(config('local-engineering'));
  await assert.rejects(assistant.submit(old.id));
  const preview=assistant.prepare(request.task,request.question,request.context);
  const result=await assistant.submit(preview.id);
  assert.equal(result.providerId,'local-engineering');
  assert.equal(result.classification,'UNVERIFIED_ASSISTANCE');
  assistant.configure(config('deterministic-mock'));
  assert.equal(assistant.state().canApproveResult,false);
  const next=await assistant.submit(assistant.prepare(request.task,request.question,request.context).id);
  assert.equal(next.providerId,'deterministic-mock');
 }finally{assistant.close();}
});

test('AI-001 provider inventory refuses duplicate or non-admitted adapters',()=>{
 const [one]=providers();
 assert.throws(()=>createAssistant({scope:()=>1,providers:[one,one]}),/admitted provider/);
 assert.throws(()=>createAssistant({scope:()=>1,providers:[{id:'unadmitted',respond:async()=>({})}]}),/admitted provider/);
 const assistant=createAssistant({scope:()=>1,providers:providers()});
 try{assert.throws(()=>assistant.configure(config('missing-provider')),/Invalid configuration/);}
 finally{assistant.close();}
});
