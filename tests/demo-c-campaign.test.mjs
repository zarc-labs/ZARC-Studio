/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// Demo C campaign tests (mission §53). The campaign runs headless over the
// documented loopback FIXTURE transport: these tests prove the campaign
// protocol and its honesty tags, never real ZARC interop (mission §25).
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {runDemoCCampaign,CAMPAIGN_SCHEMA,NATIVE_BUILD_COMMAND,DEMO_C_ARCHITECTURE} from '../services/demo-c-campaign.mjs';
import {createLoopbackTransport} from '../services/runtime-loopback-transport.mjs';

test('the full SDV development lifecycle campaign runs headless on the fixture transport',async()=>{
 const report=await runDemoCCampaign({transport:createLoopbackTransport()});
 assert.equal(report.schema,CAMPAIGN_SCHEMA);
 assert.equal(report.campaign,'Reference demonstration C — SDV development lifecycle (mission §53)');
 assert.equal(report.evidence_class,'FIXTURE');
 assert.equal(report.real_interop,false);
 assert.equal(report.acceptance,'NOT RUN');
 assert.match(report.native_upstream_execution,/NOT RUN/);
 assert.match(report.native_upstream_execution,new RegExp(NATIVE_BUILD_COMMAND.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')));
 assert.equal(report.stages.length,13);
 assert.ok(report.stages.every(stage=>stage.status==='PASS'));
 assert.match(report.bundle_sha256,/^[a-f0-9]{64}$/);
});

test('every §53 inventory item is traced and fixture evidence stays tagged',async()=>{
 const report=await runDemoCCampaign({transport:createLoopbackTransport()});
 const traced=new Set(report.trace.map(row=>row.requirement));
 const expected=Array.from({length:13},(_,index)=>'S53-'+String(index+1).padStart(2,'0'));
 assert.deepEqual([...traced].sort(),expected);
 for(const row of report.trace){
  assert.equal(row.status,'PASS');
  assert.ok(['STUDIO_MODEL','FIXTURE','REAL-UPSTREAM','SIMULATED'].includes(row.evidence_class));
 }
 const deploy=report.stages.find(stage=>stage.id==='deploy');
 assert.equal(deploy.evidence_class,'FIXTURE');
 assert.match(deploy.detail,/NOT evidence of real runtime integration/);
 const measure=report.stages.find(stage=>stage.id==='measure-runtime-behavior');
 assert.equal(measure.evidence_class,'STUDIO_MODEL');
 assert.match(measure.detail,/not measured physical runtime behavior/);
 const build=report.stages.find(stage=>stage.id==='build');
 assert.equal(build.linux_only.command,NATIVE_BUILD_COMMAND);
 assert.ok(build.linux_only.reason.length>0);
});

test('the campaign evidence includes admitted frames, deliveries and refusals',async()=>{
 const report=await runDemoCCampaign({transport:createLoopbackTransport()});
 const communication=report.stages.find(stage=>stage.id==='service-start-and-communication');
 assert.equal(communication.evidence.frames.length,3);
 assert.deepEqual(communication.evidence.frames.map(frame=>frame.guest_epoch),[1,2,2]);
 assert.equal(communication.evidence.publications,3);
 assert.equal(communication.evidence.body_received,3);
 assert.equal(communication.evidence.response.status,'OK');
 assert.equal(communication.evidence.discovery_refusal,'UNKNOWN_SERVICE');
 assert.equal(communication.evidence.alerts,1);
 const debug=report.stages.find(stage=>stage.id==='debug');
 assert.equal(debug.evidence.unavailable,'UNAVAILABLE');
 assert.equal(debug.evidence.unknown_method,'UNKNOWN_METHOD');
 const tests=report.stages.find(stage=>stage.id==='integration-tests').evidence.tests;
 assert.ok(tests.length>=6&&tests.every(entry=>entry.pass));
 assert.equal(report.session.state,'STOPPED');
 assert.match(report.session.ledger_digest,/^[a-f0-9]{64}$/);
});

test('a synthetic transport double cannot promote local model stages to native evidence',async()=>{
 const fixture=createLoopbackTransport();
 const sourceRevision='a'.repeat(40),providerSha256='b'.repeat(64);
 const report=await runDemoCCampaign({transport:{
  ...fixture,evidence_class:'REAL-UPSTREAM',real_interop:true,
  async execute(...args){
   return {...await fixture.execute(...args),evidence_class:'REAL-UPSTREAM',real_interop:true,
    source_revision:sourceRevision,provider_sha256:providerSha256};
  },
 }});
 const start=report.stages.find(stage=>stage.id==='service-start');
 assert.ok(start,'native service start must be separate from local model communication');
 assert.deepEqual(start.mission,['S53-08']);
 assert.equal(start.real_interop,true);
 assert.equal(report.runtime.source_revision,sourceRevision);
 assert.equal(report.runtime.provider_sha256,providerSha256);
 for(const id of ['build','deploy','service-start-and-communication','debug','measure-runtime-behavior','integration-tests']){
  const stage=report.stages.find(entry=>entry.id===id);
  assert.notEqual(stage.evidence_class,'REAL-UPSTREAM',id+' is not native application evidence');
  assert.notEqual(stage.real_interop,true,id);
 }
 assert.match(report.stages.find(stage=>stage.id==='build').detail,/not compiled or deployed/);
 assert.deepEqual(report.stages.find(stage=>stage.id==='service-start-and-communication').mission,['S53-09']);
});

test('an explicit non-native terminal result overrides the transport capability declaration',async()=>{
 const fixture=createLoopbackTransport();
 const report=await runDemoCCampaign({transport:{...fixture,evidence_class:'REAL-UPSTREAM',real_interop:true}});
 assert.equal(report.real_interop,false);
 assert.match(report.native_upstream_execution,/NOT RUN/);
 assert.notEqual(report.stages.find(stage=>stage.id==='service-start').real_interop,true);
});

test('the campaign refuses a transport that is not a session transport',async()=>{
 await assert.rejects(()=>runDemoCCampaign({transport:{}}),/session transport is required/);
 await assert.rejects(()=>runDemoCCampaign(),/session transport is required/);
});

test('the reference architecture is a closed, validated model',()=>{
 assert.equal(DEMO_C_ARCHITECTURE.schema,'zarc-studio.demo-c-architecture/1');
 assert.equal(DEMO_C_ARCHITECTURE.ecus.length,3);
 assert.equal(DEMO_C_ARCHITECTURE.services.length,3);
});