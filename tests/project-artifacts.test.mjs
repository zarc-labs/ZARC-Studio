// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import test from 'node:test';
import assert from 'node:assert/strict';
import {newCollaborationMetadata,appendCollaborationEvent,serializeCollaborationMetadata} from '../services/collaboration-metadata.mjs';
import {browseProjectArtifacts} from '../cli/project-artifacts.mjs';
const head='a'.repeat(64),next='b'.repeat(64);
const members=[{subject:'admin',role:'administrator',team:null}];
function append(m,type,payload,operationId){
 return appendCollaborationEvent(m,{actor:'admin',at:10,expectedSequence:m.events.length,operationId,type,payload}).metadata;
}
function fixture(){
 let m=newCollaborationMetadata('alpha',members,head);
 for(const id of ['z','a'])m=append(m,'artifact-publish',{artifactId:id,kind:'source',revision:head,expectedSha256:null,text:'selected source fixture'},'publish-'+id);
 return m;
}
test('PRJ-018 lists sorted metadata without exposing artifact bodies and supports kind filter',()=>{
 const m=fixture(),text=serializeCollaborationMetadata(m),report=browseProjectArtifacts(text);
 assert.deepEqual(report,browseProjectArtifacts(text));
 assert.deepEqual(report.items.map(a=>a.id),['a','z']);
 assert.ok(report.items.every(a=>a.binding==='MATCHES LEDGER HEAD'));
 assert.equal(report.count,2);
 assert.equal(JSON.stringify(report).includes('selected source fixture'),false);
 assert.equal(browseProjectArtifacts(text,'requirements').count,0);
 assert.throws(()=>browseProjectArtifacts(text,'other'),/Unknown artifact kind/);
 assert.throws(()=>browseProjectArtifacts('{}'),/Invalid collaboration metadata/);
});
test('PRJ-018 pending project change and legacy metadata cannot claim reconciled head',()=>{
 const m=append(fixture(),'commit-intent',{previousSha256:head,targetSha256:next},'intent');
 const r=browseProjectArtifacts(serializeCollaborationMetadata(m));
 assert.equal(r.stableLedger,false);
 assert.ok(r.items.every(a=>a.binding==='NOT RECONCILED'));
 const legacy=browseProjectArtifacts(serializeCollaborationMetadata(newCollaborationMetadata('legacy',members)));
 assert.equal(legacy.stableLedger,false);
 assert.equal(legacy.count,0);
});
