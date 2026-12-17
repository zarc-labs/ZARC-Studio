// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createAssistantBroker,openAssistantAudit} from '../services/assistant-broker.mjs';
import {createAssistant} from '../core/assistant-policy.mjs';
import {createEngineeringProvider} from '../core/assistant-engineering.mjs';
const request={task:'document-search',question:'temperature',context:[{id:'doc:fixture',kind:'document',label:'Synthetic fixture',revision:'fixture',text:'temperature report'}]};
const output={answer:'Fixture response',citations:['doc:fixture'],uncertainty:'Synthetic fixture only',proposal:null};
const envelope=(value=output)=>JSON.stringify({choices:[{finish_reason:'stop',message:{content:JSON.stringify(value)}}],usage:{prompt_tokens:100,completion_tokens:20}});
async function fixture(handler,fn){
 const server=createServer(handler);await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
 try{return await fn('http://127.0.0.1:'+server.address().port+'/v1/chat/completions');}
 finally{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
}
const run=(broker,p)=>broker.run({scope:'fixture:1',id:p.id,fingerprint:p.fingerprint,approved:true});
test('native HTTP transport: immutable approval, exact payload, bounded metadata audit',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'zarc-ai-http-')),path=join(dir,'audit.jsonl');let calls=0,received;
 try{await fixture(async(req,res)=>{calls++;let data='';for await(const chunk of req)data+=chunk;received={url:req.url,headers:req.headers,body:JSON.parse(data)};res.setHeader('content-type','application/json');res.end(envelope());},async endpoint=>{
  const b=createAssistantBroker({mode:'local',endpoint,model:'fixture-model',auditSink:openAssistantAudit(path),maxRequests:2});
  try{const p=b.prepare({scope:'fixture:1',request});assert.equal(calls,0);
   p.request.question='changed after approval';p.request.context[0].text='mutated';
   await assert.rejects(b.run({scope:'fixture:1',id:p.id,fingerprint:'wrong',approved:true}));assert.equal(calls,0);
   assert.deepEqual(await run(b,p),output);assert.equal(calls,1);
   assert.equal(received.url,'/v1/chat/completions');assert.equal(received.headers.authorization,undefined);assert.equal(Object.hasOwn(received.body,'tools'),false);
   assert.deepEqual(JSON.parse(received.body.messages[1].content),request);
   assert.equal(b.state().reportedUsage.outputTokens,20);await assert.rejects(run(b,p));assert.equal(calls,1);
  }finally{b.close();}
 });const events=readFileSync(path,'utf8').trim().split('\n').map(JSON.parse);
 assert.deepEqual(events.map(x=>x.event),['preview-prepared','request-approved','response-admitted','host-closed']);
 assert.equal(JSON.stringify(events).includes('temperature'),false);
 }finally{rmSync(dir,{recursive:true,force:true});}
});
test('native HTTP transport rejects malformed response, foreign citation and oversize output',async()=>{
 let variant=0;
 await fixture((req,res)=>{req.resume();res.setHeader('content-type','application/json');res.end(++variant===1?'not json':variant===2?envelope({...output,citations:['foreign']}):'x'.repeat(100001));},async endpoint=>{
  const b=createAssistantBroker({mode:'local',endpoint,model:'fixture-model',maxRequests:3});
  try{for(let i=0;i<3;i++){const p=b.prepare({scope:'fixture:1',request});await assert.rejects(run(b,p));assert.equal(b.state().busy,false);}assert.equal(b.state().used,3);}finally{b.close();}
 });
});
test('native HTTP transport timeout releases the active request',async()=>{
 await fixture((req,res)=>{req.resume();},async endpoint=>{
  const b=createAssistantBroker({mode:'local',endpoint,model:'fixture-model',timeoutMs:100});
  try{const p=b.prepare({scope:'fixture:1',request});await assert.rejects(run(b,p));assert.equal(b.state().busy,false);assert.equal(b.state().used,1);}finally{b.close();}
 });
});
test('local engineering provider uses controller consent, separate grant and exact rollback',async()=>{
 let current='int value=1;';const src={id:'source:1',kind:'source',label:'Scratch fixture',revision:'fixture',text:current};
 const a=createAssistant({scope:()=>1,providers:[createEngineeringProvider()],source:{read:()=>current,write:(id,value)=>{assert.equal(id,src.id);current=value;}}});
 const config={enabled:true,provider:'local-engineering',allowNotes:false,allowSource:true,limit:4};
 a.configure(config);let p=a.prepare('source-proposal',JSON.stringify({find:'value=1',replace:'value=2'}),[src]);
 assert.equal(current,src.text);a.configure({...config,enabled:false});await assert.rejects(a.submit(p.id));assert.equal(current,src.text);
 a.configure(config);p=a.prepare('source-proposal',JSON.stringify({find:'value=1',replace:'value=2'}),[src]);const r=await a.submit(p.id);
 assert.equal(r.classification,'UNVERIFIED_ASSISTANCE');assert.equal(current,src.text);a.applySource(r.id);assert.equal(current,'int value=2;');a.rollback();assert.equal(current,src.text);
});
