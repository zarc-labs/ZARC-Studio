// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorkspaceSelection,validateSelectionRequest,validateSelectionResponse,sameSelectionBinding} from '../core/workspace-selection.mjs';
const sha='a'.repeat(64),next='b'.repeat(64),record=(sha256=sha,active=0)=>({state:'VALID',sha256,workspace:{active,projects:[{ecus:[{id:'ecu-front'},{id:'ecu-rear'}]},{ecus:[{id:'ecu-other'}]}]}});
const request=(expectedSha256=sha,index=0,entityId='ecu-front')=>({expectedSha256,index,entityId});
test('two views share the current saved ECU selection, not engineering data',async()=>{const service=createWorkspaceSelection(async()=>record());assert.deepEqual(service.observe(),{version:1,selection:null});const a=await service.publish(request()),b=service.observe();assert.deepEqual(a,b);assert.equal(sameSelectionBinding(b.selection,{sha256:sha,index:0}),true);assert.equal(sameSelectionBinding(b.selection,{sha256:next,index:0}),false);assert.equal(sameSelectionBinding(b.selection,{sha256:sha,index:1}),false);b.selection.entityId='tampered';assert.equal(service.observe().selection.entityId,'ecu-front');assert.equal((await service.publish(request(sha,0,'ecu-rear'))).selection.sequence,2);});
test('unknown ECU, stale revision, inactive project, malformed requests and responses refused',async()=>{const service=createWorkspaceSelection(async()=>record());for(const value of [request(next),request(sha,1,'ecu-other'),request(sha,0,'unknown'),{...request(),path:'/tmp/file'},request(sha,0,'../../file')])await assert.rejects(service.publish(value));assert.equal(service.observe().selection,null);assert.throws(()=>validateSelectionRequest({...request(),token:'secret'}));assert.throws(()=>validateSelectionResponse({version:1,selection:{sha256:sha,index:0,entityId:'ecu-front',sequence:-1}}));});
test('revision changes clear stale selections and reject pending responses',async()=>{let finish;const service=createWorkspaceSelection(()=>new Promise(r=>finish=r));const pending=service.publish(request());service.revision(next);finish(record());await assert.rejects(pending,/current saved/);assert.equal(service.observe().selection,null);const p=service.publish(request(next));finish(record(next));await p;service.revision(next);assert.equal(service.observe().selection.sha256,next);service.revision(sha);assert.equal(service.observe().selection,null);});

test('a publication that discovers a newer revision invalidates older pending reads',async()=>{
 const pendingReads=[];
 const service=createWorkspaceSelection(()=>new Promise(resolve=>pendingReads.push(resolve)));
 service.revision(sha);
 const first=service.publish(request());
 const second=service.publish(request(next,0,'ecu-rear'));
 pendingReads[1](record(next));
 const newer=await second;
 assert.equal(newer.selection.sha256,next);
 pendingReads[0](record());
 await assert.rejects(first,/current saved/);
 assert.deepEqual(service.observe(),newer);
 // A fresh publication in the same revision still works and advances sequence.
 const third=service.publish(request(next));
 pendingReads[2](record(next));
 assert.equal((await third).selection.sequence,2);
});
