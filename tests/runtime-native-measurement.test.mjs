/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {IPC,createRequest} from '../core/contracts.mjs';
import {createRuntimeRouter} from '../desktop/ipc.mjs';
import {importNativeQueueMeasurement,exportMeasurementJSON,importMeasurementJSON,exportMeasurementCSV,importMeasurementCSV,signalKey,signalSeries} from '../lab/measurement.mjs';

test('actual native queue measurement preserves logical timestamp and evidence identity',{
 skip:!process.env.ZARC_SOURCE||!process.env.ZARC_COMMIT||process.platform!=='linux',timeout:300000
},async()=>{
 const root=await mkdtemp(join(process.env.ZARC_RUNTIME_EVIDENCE??tmpdir(),'zarc-native-measurement-'));
 const scope={workspaceId:'workspace-measurement',projectId:'project-measurement',sessionGeneration:1};
 const providerId='native-core-scenario';
 let router;
 try{
  router=await createRuntimeRouter({configuration:{source:process.env.ZARC_SOURCE,commit:process.env.ZARC_COMMIT,timeout:120},profiles:[{id:providerId}],outputRoot:root,activeSession:()=>scope,authorize:()=>'host-grant-01'});
  let n=0;
  const invoke=(method,payload)=>{
   const response=router.invoke({method,request:createRequest(method,{requestId:'req-'+(++n),...scope,payload})});
   assert.equal(response.ok,true,JSON.stringify(response));return response.data;
  };
  const {provider}=invoke(IPC.PROVIDER_CAPABILITIES,{providerId});
  assert.equal(provider.id,providerId);assert.ok(provider.capabilities.includes('batch-stimulus'));
  const {operation}=invoke(IPC.START_OPERATION,{kind:'runtime.run',input:{providerId,value:83}});
  const {subscription}=invoke(IPC.SUBSCRIBE_OPERATION,{operationId:operation.id});
  let snapshot=router.observe({...scope,subscription});
  while(snapshot.cleanupPending){await new Promise(resolve=>setTimeout(resolve,100));snapshot=router.observe({...scope,subscription})}
  assert.equal(snapshot.operation.status,'succeeded',JSON.stringify(snapshot.operation));
  const report=snapshot.report;
  assert.equal(report.sourceRevision,process.env.ZARC_COMMIT);
  assert.equal(report.frames[2].value,83);
  const event=report.frames.find(f=>f.event==='queue-delivery');
  assert.deepEqual(event,{event:'queue-delivery',code:42,sequence:1,epoch:1,timestamp_ms:12});
  const run=join(root,operation.id);
  const bytes=await readFile(join(run,'provider.json'));
  const retained=JSON.parse(await readFile(join(run,'session.json'),'utf8'));
  assert.equal(createHash('sha256').update(bytes).digest('hex'),report.providerSha256);
  assert.equal(retained.provider_sha256,report.providerSha256);
  assert.deepEqual(retained.observations.frames,report.frames);
  const identity={version:1,...scope,sessionId:operation.id,providerId,mode:'native-host'};
  const recording=importNativeQueueMeasurement(identity,report,provider.version);
  assert.deepEqual(recording.identity,identity);
  assert.equal(recording.provenance.sourceRevision,report.sourceRevision);
  assert.equal(recording.provenance.artifactSha256,report.providerSha256);
  assert.equal(recording.provenance.providerVersion,provider.version);
  assert.equal(recording.events.length,4);
  assert.ok(recording.events.every(e=>e.timestamp.clockDomain==='native-core.logical-event'&&e.timestamp.timeMs===event.timestamp_ms));
  for(const name of ['code','sequence','epoch']){
   const definition=recording.catalog.find(d=>d.localId===name);
   assert.equal(signalSeries(recording,signalKey(definition)).points[0].value,event[name]);
  }
  assert.equal(recording.events[3].payload.sender,null);
  assert.equal(recording.events[3].payload.receiver,null);
  const json=exportMeasurementJSON(recording),csv=exportMeasurementCSV(recording);
  assert.deepEqual(importMeasurementJSON(json),recording);
  assert.deepEqual(importMeasurementCSV(csv),recording);
  await writeFile(join(root,'measurement.json'),json);
  await writeFile(join(root,'measurement.csv'),csv);
  invoke(IPC.UNSUBSCRIBE_OPERATION,{subscription});
 }finally{
  router?.close();
  while(router?.hasPending())await new Promise(resolve=>setTimeout(resolve,100));
  if(!process.env.ZARC_RUNTIME_EVIDENCE)await rm(root,{recursive:true,force:true});
 }
});
