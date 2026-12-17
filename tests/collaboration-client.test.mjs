// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createCollaborationClient,createCollaborationOutbox} from '../collaboration/client.mjs';

const token='a'.repeat(64),scope={projectId:'alpha',subject:'author'};
const entry={request:{operationId:'op-1',expectedSequence:0,type:'comment',payload:{target:{kind:'project',id:'alpha',revision:'b'.repeat(64)},text:'offline'}}};
test('client transport never puts credentials in request body or exports',async()=>{
 const calls=[];
 const client=createCollaborationClient({projectId:'alpha',token,fetcher:async(url,options)=>{
  calls.push({url,options});return {ok:true,json:async()=>({version:1,sequence:1})};
 }});
 await client.call('workflow');
 assert.equal(calls[0].url,'/api/v1/collaboration/workflow');
 assert.equal(calls[0].options.headers.Authorization,'Bearer '+token);
 assert.deepEqual(JSON.parse(calls[0].options.body),{projectId:'alpha'});
 assert.equal(calls[0].options.credentials,'omit');
 await assert.rejects(client.call('event',{projectId:'beta'}),/Invalid/);
 client.close();await assert.rejects(client.call('workflow'),/Invalid/);
});
test('offline outbox is explicit, scope-bound and stops at conflict without rebasing',async()=>{
 const outbox=createCollaborationOutbox(scope);
 outbox.enqueue('event',entry);
 outbox.enqueue('commit-audited',{operationId:'op-2',expectedSequence:1,expectedSha256:'b'.repeat(64),text:'{}'});
 const exported=outbox.exportText();
 assert.equal(exported.includes(token),false);
 assert.throws(()=>createCollaborationOutbox({projectId:'beta',subject:'author'}).importText(exported),/another project/);
 assert.throws(()=>createCollaborationOutbox({projectId:'alpha',subject:'reviewer'}).importText(exported),/another project/);
 const restored=createCollaborationOutbox(scope);restored.importText(exported);
 const calls=[];
 await assert.rejects(restored.submit({async call(action,body){calls.push({action,body});throw Object.assign(Error('conflict'),{status:409});}}),/conflict/);
 assert.equal(calls.length,1);assert.deepEqual(restored.list(),outbox.list());
 const confirmed=await restored.submit({async call(action,body){
  calls.push({action,body});return action==='event'?{repeated:true}:{receipt:{state:'COMMITTED'}};
 }});
 assert.equal(confirmed.length,2);assert.equal(restored.list().length,0);
 assert.deepEqual(calls[0],calls[1]);
});
test('unconfirmed commit stays queued for operator resolution',async()=>{
 const outbox=createCollaborationOutbox(scope);
 outbox.enqueue('commit-audited',{operationId:'op',expectedSequence:0,expectedSha256:'b'.repeat(64),text:'{}'});
 await assert.rejects(outbox.submit({async call(){return {receipt:{state:'NOT_COMMITTED'}};}}),/not confirmed/);
 assert.equal(outbox.list().length,1);
});
