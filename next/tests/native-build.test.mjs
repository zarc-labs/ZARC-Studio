// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2026 ZARC Labs
import test from "node:test";
import assert from "node:assert/strict";
import {createNativeBuild} from "../src/native-build.ts";
const identity={version:1,scope:"STORED_CONFIGURATION",acceptance:"NOT RUN",projectBuild:true,projectBuildMode:"HOST_COMPOSITION",workspaceSha256:"a".repeat(64),projectSha256:"b".repeat(64),sourceRevision:"c".repeat(40),projectIndex:0,name:"Fixture",architecture:"zonal",kind:"EV"};
function fixture(){
 let context={...identity},job=null,failStart=false,failStatus=false,starts=0,cancels=0;
 const client={connect:async()=>({}),disconnect(){},projectContext:async()=>({...context}),projectBuildHistory:async()=>[{retained:"project-build-abcdef",state:"REPORT_DIGEST_MATCHED",acceptance:"NOT RUN"}],async projectBuild(action,value){
  if(action==="status"){if(failStatus)throw Error("status interrupted");return job&&structuredClone(job)}
  if(action==="start"){starts++;assert.deepEqual(value,{workspaceSha256:context.workspaceSha256,projectSha256:context.projectSha256,projectIndex:context.projectIndex});job={version:1,id:"build-1",state:"RUNNING",context:{...context},acceptance:"NOT RUN"};if(failStart)throw Error("connection interrupted");return structuredClone(job)}
  if(action==="cancel"){cancels++;assert.equal(value.id,job.id);job={...job,state:"CANCELLED"};return structuredClone(job)}
  throw Error("Unexpected action");
 }};
 return {client,setContext:v=>{context={...context,...v}},setJob:v=>{job=v},failStart:()=>{failStart=true},failStatus:v=>{failStatus=v},counts:()=>[starts,cancels]};
}
test("native build starts exact reviewed stored revision and cancels only the same active job",async()=>{
 const f=fixture(),c=createNativeBuild(f.client);assert.equal(c.canStart(),false);
 await c.connect("fixture");assert.ok(c.canStart());await c.start();assert.deepEqual(f.counts(),[1,0]);assert.ok(c.canCancel());assert.equal(c.canStart(),false);
 await c.history();assert.equal(c.getState().history[0].acceptance,"NOT RUN");
 await c.cancel();assert.deepEqual(f.counts(),[1,1]);assert.equal(c.getState().job.state,"CANCELLED");assert.ok(c.canStart());
 c.disconnect();assert.equal(c.canStart(),false);assert.equal(c.getState().context,null);
});
test("stale revision, missing grant, uncertain start or status prevent repeat execution",async()=>{
 const f=fixture(),c=createNativeBuild(f.client);await c.connect("fixture");
 f.setContext({workspaceSha256:"d".repeat(64)});await c.start();assert.deepEqual(f.counts(),[0,0]);assert.equal(c.canStart(),false);
 await c.refresh();f.setContext({projectBuild:false});await c.start();assert.deepEqual(f.counts(),[0,0]);
 f.setContext({projectBuild:true});await c.refresh();f.failStart();await c.start();assert.deepEqual(f.counts(),[1,0]);assert.equal(c.canStart(),false);await c.start();assert.deepEqual(f.counts(),[1,0]);await c.refresh();assert.ok(c.canCancel());
 f.failStatus(true);await c.cancel();assert.deepEqual(f.counts(),[1,0]);assert.equal(c.canCancel(),false);f.failStatus(false);await c.refresh();await c.cancel();assert.deepEqual(f.counts(),[1,1]);
});
test("cancellation refuses a replaced build",async()=>{
 const f=fixture(),c=createNativeBuild(f.client);await c.connect("fixture");await c.start();
 f.setJob({...c.getState().job,id:"other-build"});await c.cancel();assert.deepEqual(f.counts(),[1,0]);assert.equal(c.canCancel(),false);assert.match(c.getState().error,/changed/);
});
