// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2026 ZARC Labs
import test from "node:test";
import assert from "node:assert/strict";
import {Workbench} from "../src/domain.ts";
import {PROJECT_TEMPLATES,createProjectManifest,createProjectArchive,parseProjectArchive} from "../../lab/w3-project-lifecycle.mjs";
test("workbench creates and duplicates canonical projects, retaining independent state",()=>{
 const w=new Workbench();
 w.createFromTemplate(PROJECT_TEMPLATES[0].id,"Curated");
 assert.equal(w.snapshot().name,"Curated");
 w.duplicateActive("Duplicate");
 assert.equal(w.snapshot().name,"Duplicate");
 assert.equal(w.projectList().length,3);
 w.setEnvironment("urban",7);
 const environment=w.snapshot().environment;
 assert.ok(environment.roads.length);
 w.clearEnvironment();
 assert.equal(w.snapshot().environment,null);
 w.setEnvironmentDocument(environment);
 assert.deepEqual(w.snapshot().environment,environment);
 assert.throws(()=>w.setEnvironmentDocument({schema:"invalid"}));
 assert.deepEqual(w.snapshot().environment,environment);
 const archive=createProjectArchive(createProjectManifest(w.snapshot(),[]),{note:"test",archivedSeq:0});
 assert.equal(parseProjectArchive(archive).manifest.project.name,"Duplicate");
 w.switchProject(1);
 assert.equal(w.snapshot().name,"Curated");
 assert.equal(w.snapshot().environment,null);
 w.switchProject(2);
 assert.deepEqual(w.snapshot().environment,environment);
});

import {createWorkbenchRecovery} from "../src/workspace-recovery.mjs";
import {WORKSPACE_RECOVERY_KEY,serializeProject} from "../../lab/project.mjs";
function memoryStorage(){
 const data=new Map();
 return {getItem:key=>data.get(key)??null,setItem:(key,value)=>data.set(key,value),removeItem:key=>data.delete(key)};
}
test("explicit recovery retains validated configurations and selection across workbench restart",()=>{
 const storage=memoryStorage(),first=new Workbench(),recovery=createWorkbenchRecovery(storage);
 assert.equal(recovery.enabled(),false);
 assert.equal(storage.getItem(WORKSPACE_RECOVERY_KEY),null);
 first.createFromTemplate(PROJECT_TEMPLATES[0].id,"One");
 recovery.enable(first.exportWorkspace());
 first.duplicateActive("Two");
 first.setEnvironment("urban",23);
 recovery.save(first.exportWorkspace());
 recovery.stop();
 const restarted=new Workbench(),next=createWorkbenchRecovery(storage),review=next.review();
 assert.equal(next.enabled(),false);
 assert.deepEqual(review.projects.map(p=>p.name),first.projectList().map(p=>p.name));
 assert.equal(review.active,2);
 restarted.importWorkspace(next.restore(review));
 assert.deepEqual(restarted.snapshot(),first.snapshot());
 assert.equal(restarted.exportWorkspace(),first.exportWorkspace());
 assert.throws(()=>next.enable(restarted.exportWorkspace()),/handled first/);
});
test("stale recovery review and external writes fail closed without losing retained bytes",()=>{
 const storage=memoryStorage(),w=new Workbench(),first=createWorkbenchRecovery(storage),second=createWorkbenchRecovery(storage);
 first.enable(w.exportWorkspace());
 const review=second.review();
 w.rename("Edited");
 first.save(w.exportWorkspace());
 const updated=storage.getItem(WORKSPACE_RECOVERY_KEY);
 assert.throws(()=>second.restore(review),/changed/);
 assert.throws(()=>second.discard(review),/changed/);
 assert.equal(storage.getItem(WORKSPACE_RECOVERY_KEY),updated);
 storage.setItem(WORKSPACE_RECOVERY_KEY,"corrupted");
 assert.throws(()=>first.save(w.exportWorkspace()),/changed/);
 assert.equal(first.enabled(),false);
 const invalid=second.review();
 assert.ok(invalid.error);
 assert.throws(()=>second.restore(invalid),/valid recovery/);
 assert.equal(storage.getItem(WORKSPACE_RECOVERY_KEY),"corrupted");
 second.discard(invalid);
 assert.equal(storage.getItem(WORKSPACE_RECOVERY_KEY),null);
});
test("unconfirmed and quota-failed recovery saves stop retention without reporting success",()=>{
 const w=new Workbench();
 const ignored={getItem:()=>null,setItem:()=>{},removeItem:()=>{}};
 const a=createWorkbenchRecovery(ignored);
 assert.throws(()=>a.enable(w.exportWorkspace()),/could not be confirmed/);
 assert.equal(a.enabled(),false);
 const full={...ignored,setItem:()=>{throw Error("Quota exceeded")}};
 const b=createWorkbenchRecovery(full);
 assert.throws(()=>b.enable(w.exportWorkspace()),/Quota exceeded/);
 assert.equal(b.enabled(),false);
});

test("manifest declarations survive switches and duplicates but never enter configuration-only recovery",()=>{
 const w=new Workbench();
 const asset={id:"vehicle-model",kind:"model",label:"Model",expectedSha256:null,required:true};
 w.setAssetReferences([asset]);
 w.duplicateActive("With assets");
 assert.deepEqual(w.assetReferences(),[asset]);
 w.setAssetReferences([]);
 w.switchProject(0);
 assert.deepEqual(w.assetReferences(),[asset]);
 const portable=serializeProject({ ...w.snapshot(),name:"Imported assets" });
 w.addPortable(portable,[asset]);
 assert.deepEqual(w.assetReferences(),[asset]);
 w.closeProject();
 assert.deepEqual(w.assetReferences(),[]);
 w.switchProject(0);
 assert.throws(()=>w.setAssetReferences([asset,asset]),/Duplicate/);
 assert.deepEqual(w.assetReferences(),[asset]);
 w.replacePortable(w.export(),[]);
 assert.deepEqual(w.assetReferences(),[]);
 w.setAssetReferences([asset]);
 const restarted=new Workbench();
 restarted.importWorkspace(w.exportWorkspace());
 assert.deepEqual(restarted.assetReferences(),[]);
});
test("equivalent Unicode project names are refused before changing the active configuration",()=>{
 const w=new Workbench();
 w.rename("Café");
 w.duplicateActive("Other");
 const before=w.export();
 assert.throws(()=>w.rename("Cafe\u0301"),/Duplicate/);
 assert.equal(w.export(),before);
});

import {createHash} from "node:crypto";
import {createNativeWorkspaceReview} from "../src/native-workspace.ts";
test("native workspace review uses explicit revision CAS and verifies exact read-back",async()=>{
 const model=new Workbench();let stored=null,sha=null,saves=0,ambiguous=false;
 const revision=()=>({version:1,state:stored?"VALID":"MISSING",sha256:sha});
 const result=(changed=null,durability=null)=>({...revision(),workspace:stored,changed,durability});
 const put=text=>{stored=JSON.parse(text);sha=createHash("sha256").update(text).digest("hex")};
 const bridge={read:async()=>result(),revision:async()=>revision(),save:async(expected,text)=>{saves++;if(expected!==sha)throw Error("CAS refused");put(text);const response=result(true,"FILE_AND_DIRECTORY_SYNCED");if(ambiguous)put(new Workbench().exportWorkspace());return response},restore:async()=>{throw Error("Not invoked")},selectionRead:async()=>({version:1,selection:null}),selectionPublish:async()=>{throw Error("Not invoked")}};
 const client=createNativeWorkspaceReview(bridge);
 const missing=await client.read();assert.equal(missing.state,"MISSING");assert.equal(saves,0);
 model.rename("Stored project");
 const saved=await client.save(missing,model.exportWorkspace());assert.equal(saved.durability,"FILE_AND_DIRECTORY_SYNCED");assert.equal(saved.review.projects[0].name,"Stored project");assert.equal(saved.review.text,model.exportWorkspace());
 const reviewed=await client.read();assert.equal((await client.check(reviewed)).sha256,reviewed.sha256);
 model.rename("Local edit");put(model.exportWorkspace());
 await assert.rejects(()=>client.check(reviewed),/revision changed/);
 await assert.rejects(()=>client.save(reviewed,model.exportWorkspace()),/Read a valid/);
 assert.equal(saves,1);
 const current=await client.read();
 model.rename("Attempted save");ambiguous=true;
 await assert.rejects(()=>client.save(current,model.exportWorkspace()),/not confirmed/);
 assert.equal(saves,2);
 await assert.rejects(()=>client.save(current,model.exportWorkspace()),/Read a valid/);
 client.close();await assert.rejects(()=>client.read(),/disconnected/);
});

import {createNativeExecution} from "../src/native-runtime.ts";
import {createRuntimeClient} from "../../ui/runtime-client.mjs";
import {IPC,okResult} from "../../core/contracts.mjs";
// Explicit protocol fixture, not a native execution or credential.
function runtimeFixture(){
 const scope={workspaceId:"workspace-test",projectId:"host-project",sessionGeneration:1};
 const profile={id:"native-service",mode:"native-host",origin:"test-only-protocol-fixture"};
 const report={version:1,profile:profile.id,mode:profile.mode,origin:profile.origin,sourceRevision:"b".repeat(40),studioRevision:"c".repeat(40),providerSha256:"d".repeat(64),acceptance:"NOT RUN",frames:[{sequence:0,controller_epoch:1,guest_epoch:1,session:true,snapshot:true,availability_mask:3,service_available:true,restarts:0,service_expiries:0}],omissionReason:null};
 let status="running",present=false,runCalls=0,unsubscribed=0,failObserve=false,failStart=false,deny=false;
 const operation=()=>({id:"operation-1",...scope,sequence:1,status,progress:null,cancellable:status==="running",diagnostics:[]});
 const json=(value,code=200)=>new Response(JSON.stringify(value),{status:code,headers:{"content-type":"application/json"}});
 const client=createRuntimeClient({requestId:()=>"request-1",fetchImpl:async(path,options)=>{
  if(path==="/api/v1/session")return json({version:1,scope,profiles:[profile]});
  const body=JSON.parse(options.body);
  if(path==="/api/v1/runtime-recovery/list")return json({version:1,operations:present?[{operationId:"operation-1",profileId:profile.id,status,cleanupPending:status==="running",reportAvailable:status==="succeeded"}]:[]});
  if(path==="/api/v1/runtime-recovery/attach")return json({version:1,operationId:"operation-1",profileId:profile.id,subscription:"subscription-1"});
  if(path==="/api/v1/observe"){
   if(failObserve){failObserve=false;return json({},503)}
   return json({operation:operation(),cleanupPending:status==="running",cancelRequested:status==="cancelled",report:status==="succeeded"?report:null});
  }
  assert.equal(path,"/api/v1/invoke");
  const {method,request}=body;
  switch(method){
   case IPC.PROVIDER_CAPABILITIES:return json(okResult(method,request,{provider:{id:profile.id,version:"1.0.0",health:"ok",authorization:deny?{state:"denied",grantId:null}:{state:"granted",grantId:"fixture-grant"},capabilities:["run-batch","observe","cancel"],unsupported:[]}}));
   case IPC.START_OPERATION:runCalls++;present=true;status="running";if(failStart){failStart=false;return json({},503)}return json(okResult(method,request,{operation:operation()}));
   case IPC.SUBSCRIBE_OPERATION:return json(okResult(method,request,{subscription:"subscription-1"}));
   case IPC.CANCEL_OPERATION:status="cancelled";return json(okResult(method,request,{operation:operation(),outcome:{cancelled:true,reason:"cancellation-requested",status}}));
   case IPC.UNSUBSCRIBE_OPERATION:unsubscribed++;return json(okResult(method,request,{removed:true}));
   default:throw Error("Unexpected test method "+method);
  }
 }});
 return {controller:createNativeExecution(client),report,complete:()=>{status="succeeded"},interrupt:()=>{failObserve=true},ambiguous:()=>{failStart=true},denied:()=>{deny=true},metrics:()=>({runCalls,unsubscribed})};
}
test("native execution uses retained typed transport, explicit observation recovery and terminal export without synthetic fallback",async()=>{
 const f=runtimeFixture(),c=f.controller;assert.equal(c.controls().run.enabled,false);
 await c.connect("a".repeat(64));assert.equal(c.controls().run.enabled,true);assert.equal(c.getState().report,null);
 await c.start(50);assert.equal(c.getState().active.id,"operation-1");assert.equal(c.controls().run.enabled,false);
 f.interrupt();await c.observe();assert.equal(c.getState().interrupted,true);assert.equal(c.getState().report,null);
 f.complete();await c.observe();assert.equal(c.getState().active,null);assert.deepEqual(c.getState().report,f.report);assert.equal(c.getState().view.acceptance,"NOT RUN");assert.equal(c.getState().measurements.length,0);assert.equal(f.metrics().unsubscribed,1);
 c.disconnect();assert.equal(c.getState().report,null);assert.equal(c.controls().run.enabled,false);
 await c.connect("a".repeat(64));assert.equal(c.getState().recoveries.length,1);await c.reattach("operation-1");await c.observe();assert.deepEqual(c.getState().report,f.report);assert.equal(f.metrics().runCalls,1);c.close();
});
test("native execution refuses unauthorized providers and duplicate start after uncertain outcome, permits explicit recovery and cancellation",async()=>{
 const denied=runtimeFixture();denied.denied();await denied.controller.connect("a".repeat(64));assert.equal(denied.controller.controls().run.enabled,false);await denied.controller.start(50);assert.equal(denied.metrics().runCalls,0);denied.controller.close();
 const f=runtimeFixture(),c=f.controller;await c.connect("a".repeat(64));f.ambiguous();await c.start(50);assert.equal(c.getState().reviewRequired,true);
 await c.start(50);assert.equal(f.metrics().runCalls,1);await c.reviewRecoveries();assert.equal(c.controls().run.enabled,false);
 await c.reattach("operation-1");await c.observe();assert.equal(c.controls().stop.enabled,true);await c.cancel();await c.observe();assert.equal(c.getState().observation.operation.status,"cancelled");assert.equal(c.getState().report,null);assert.equal(c.getState().active,null);c.close();
});

import {createBindingSet} from "../../lab/sdv-bindings.mjs";
import {signalKey} from "../../lab/measurement.mjs";
import {rebuildBindings,exportCockpit,importCockpit,cockpitObservations} from "../src/sdv-cockpit.ts";
test("cockpit layout round trip binds full definitions, preserves unknown quality and supports validated edit/remove",()=>{
 const d={namespace:"fixture",schemaVersion:1,localId:"speed",sourceId:"controller",clockDomain:"domain-a",type:"number",unit:"m/s",min:0,max:100,staleAfterMs:null};
 const catalog=[d],set=createBindingSet(catalog);
 const binding={id:"speed",kind:"cockpit-widget",label:"Speed",signal:{namespace:d.namespace,schemaVersion:d.schemaVersion,localId:d.localId,sourceId:d.sourceId,clockDomain:d.clockDomain},widget:{type:"gauge",label:"Speed"}};
 set.bind(binding);
 const text=exportCockpit(catalog,set),loaded=importCockpit(text,catalog);
 assert.deepEqual(loaded.bindings(),set.bindings());
 assert.throws(()=>importCockpit(text,[{...d,unit:"km/h"}]),/definitions differ/);
 const corrupted=JSON.parse(text);corrupted.bindings[0].signalKey="wrong";assert.throws(()=>importCockpit(JSON.stringify(corrupted),catalog),/identity mismatch/);
 const foreign={type:"signal",timestamp:{clockDomain:"foreign",timeMs:1},payload:{signalKey:signalKey(d),quality:"valid",value:88}};
 const sample={type:"signal",timestamp:{clockDomain:d.clockDomain,timeMs:2},payload:{signalKey:signalKey(d),quality:"valid",value:40}};
 const invalid={...sample,timestamp:{clockDomain:d.clockDomain,timeMs:3},payload:{signalKey:signalKey(d),quality:"missing",value:null}};
 let observation=cockpitObservations(catalog,loaded,[foreign,sample])[0];assert.deepEqual(observation.gauge,{min:0,max:100,value:40});assert.equal(observation.timeMs,2);
 observation=cockpitObservations(catalog,loaded,[sample,invalid])[0];assert.equal(observation.result.state,"unknown");assert.equal(observation.gauge,null);assert.equal(observation.quality,"missing");
 const updated=rebuildBindings(catalog,loaded.bindings(),{replace:{...binding,label:"Vehicle speed",widget:{type:"readout",label:"Vehicle speed"}}});
 assert.equal(updated.binding("speed").label,"Vehicle speed");
 assert.equal(rebuildBindings(catalog,updated.bindings(),{remove:"speed"}).bindings().length,0);
});
