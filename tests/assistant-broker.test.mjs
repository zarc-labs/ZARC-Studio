import test from 'node:test';
import assert from 'node:assert/strict';
import {createAssistantBroker,configuredAssistant,openAssistantAudit} from '../services/assistant-broker.mjs';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
const request={task:'document-search',question:'review',context:[{id:'notes',kind:'notes',label:'Notes',revision:'current',text:'review'}]};
const output={answer:'Review draft',citations:['notes'],uncertainty:'Not verified',proposal:null};
const response=(message=output)=>new Response(JSON.stringify({choices:[{finish_reason:'stop',message:{content:JSON.stringify(message)}}]}));
test('broker opt-in, endpoint restrictions and exact single-use approval',async()=>{
 assert.equal(configuredAssistant({},false,false),null);
 assert.throws(()=>createAssistantBroker({mode:'local',endpoint:'http://example.org/v1/chat/completions',model:'test'}));
 assert.throws(()=>createAssistantBroker({mode:'cloud',endpoint:'http://example.org/v1/chat/completions',model:'test',credential:'token'}));
 let calls=0;
 const broker=createAssistantBroker({mode:'local',endpoint:'http://127.0.0.1:11434/v1/chat/completions',model:'test',maxRequests:1,fetcher:async(url,options)=>{calls++;assert.equal(options.redirect,'error');assert.equal(JSON.parse(options.body).messages.length,2);assert.equal(Object.hasOwn(JSON.parse(options.body),'tools'),false);return response();}});
 const p=broker.prepare({scope:'project:1',request});assert.equal(calls,0);
 await assert.rejects(broker.run({id:p.id,fingerprint:p.fingerprint,scope:'project:2',approved:true}));assert.equal(calls,0);
 await assert.rejects(broker.run({id:p.id,fingerprint:p.fingerprint,scope:'project:1',approved:false}));assert.equal(calls,0);
 assert.deepEqual(await broker.run({id:p.id,fingerprint:p.fingerprint,scope:'project:1',approved:true}),output);
 await assert.rejects(broker.run({id:p.id,fingerprint:p.fingerprint,scope:'project:1',approved:true}));assert.equal(calls,1);
 assert.throws(()=>broker.prepare({scope:'project:1',request}));assert.equal(broker.state().used,1);
});
test('cloud credential stays in transport header; invalid output and redaction denied',async()=>{
 let received;
 const b=createAssistantBroker({mode:'cloud',endpoint:'https://example.org/v1/chat/completions',model:'test',credential:'private-transport-value',fetcher:async(url,options)=>{received=options;return response({...output,citations:['foreign']});}});
 assert.throws(()=>b.prepare({scope:'p',request:{...request,context:[{...request.context[0],text:'password=123'}]}}));
 const p=b.prepare({scope:'p',request});
 await assert.rejects(b.run({id:p.id,fingerprint:p.fingerprint,scope:'p',approved:true}));
 assert.equal(received.headers.authorization,'Bearer private-transport-value');assert.equal(received.body.includes('private-transport-value'),false);
 assert.equal(JSON.stringify(b.state()).includes('private-transport-value'),false);
});
test('expired and cancelled previews never invoke provider',async()=>{
 let clock=0,calls=0;
 const b=createAssistantBroker({mode:'local',endpoint:'http://127.0.0.1:11434/v1/chat/completions',model:'test',now:()=>clock,fetcher:async()=>{calls++;return response();}});
 let p=b.prepare({scope:'p',request});clock=120001;await assert.rejects(b.run({id:p.id,fingerprint:p.fingerprint,scope:'p',approved:true}));
 p=b.prepare({scope:'p',request});b.cancel({id:p.id,scope:'p'});await assert.rejects(b.run({id:p.id,fingerprint:p.fingerprint,scope:'p',approved:true}));assert.equal(calls,0);
});

test('reservation budget limits requests; durable audit holds metadata only',async()=>{
 const events=[];let calls=0,closed=false;
 const b=createAssistantBroker({mode:'local',endpoint:'http://127.0.0.1:11434/v1/chat/completions',model:'test',budgetMicros:100,reservationMicros:60,currency:'EUR',auditSink:{append:r=>events.push(r),close:()=>{closed=true;}},fetcher:async()=>{calls++;return response();}});
 const p=b.prepare({scope:'p',request});await b.run({id:p.id,fingerprint:p.fingerprint,scope:'p',approved:true});
 assert.equal(calls,1);assert.equal(b.state().reservedMicros,60);assert.equal(b.state().budgetExhausted,true);assert.throws(()=>b.prepare({scope:'p',request}));
 assert.equal(JSON.stringify(events).includes('Review draft'),false);assert.equal(JSON.stringify(events).includes('"question"'),false);
 b.close();assert.equal(closed,true);
});
test('audit failure refuses external request before dispatch',async()=>{
 let calls=0,appends=0;
 const b=createAssistantBroker({mode:'local',endpoint:'http://127.0.0.1:11434/v1/chat/completions',model:'test',auditSink:{append:()=>{if(++appends===2)throw Error('disk');},close(){}},fetcher:async()=>{calls++;return response();}});
 const p=b.prepare({scope:'p',request});await assert.rejects(b.run({id:p.id,fingerprint:p.fingerprint,scope:'p',approved:true}));assert.equal(calls,0);assert.equal(b.state().auditPersistence,'failed');assert.throws(()=>b.prepare({scope:'p',request}));
});

test('operator-selected audit file survives broker closure',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'zarc-ai-audit-'));const path=join(dir,'audit.jsonl');
 let b;
 try{
 b=createAssistantBroker({mode:'local',endpoint:'http://127.0.0.1:11434/v1/chat/completions',model:'test',auditSink:openAssistantAudit(path),fetcher:async()=>response()});
 const p=b.prepare({scope:'p',request});await b.run({id:p.id,fingerprint:p.fingerprint,scope:'p',approved:true});b.close();
 const events=readFileSync(path,'utf8').trim().split('\n').map(JSON.parse);
 assert.deepEqual(events.map(e=>e.event),['preview-prepared','request-approved','response-admitted','host-closed']);
 assert.equal(JSON.stringify(events).includes('"question"'),false);
 }finally{b?.close();rmSync(dir,{recursive:true,force:true});}
});
