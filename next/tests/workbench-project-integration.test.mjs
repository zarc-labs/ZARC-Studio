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
