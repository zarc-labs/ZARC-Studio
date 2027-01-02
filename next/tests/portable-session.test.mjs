// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2027 ZARC Labs
import test from "node:test";
import assert from "node:assert/strict";
import {Workbench} from "../src/domain.ts";
import {exportPortableSession,stagePortableSession,applyPortableSession} from "../src/portable-session.mjs";
const layout={schema:"zarc.studio.next.layout/1",view:"Vehicle",secondary:"Measurement",direction:"vertical",split:65,explorer:false,inspector:true,metrics:false,role:"engineer",preset:"",textScale:100,reduced:true,contrast:false};
const asset={id:"body-mesh",kind:"model",label:"Model",expectedSha256:null,required:true};
test("portable session preserves each project's distinct asset declarations, layout and controller identity",()=>{
 const w=new Workbench();w.setAssetReferences([asset]);w.duplicateActive("Second");w.setAssetReferences([]);
 const picked=w.snapshot().ecus[0].id;
 const staged=stagePortableSession(exportPortableSession(w,layout,picked));
 const restored=new Workbench();const state=applyPortableSession(restored,staged);
 assert.deepEqual(restored.exportWorkspaceWithAssets(),w.exportWorkspaceWithAssets());
 assert.deepEqual(state,{layout,selectedController:picked});
 assert.deepEqual(restored.assetReferences(),[]);restored.switchProject(0);assert.deepEqual(restored.assetReferences(),[asset]);
});
test("invalid session or a changed staged asset list never replaces live configuration",()=>{
 const w=new Workbench();const original=w.exportWorkspaceWithAssets();
 const staged=stagePortableSession(exportPortableSession(w,layout,w.snapshot().ecus[0].id));
 staged.data.assets[0]=[asset,asset];
 assert.throws(()=>applyPortableSession(w,staged));assert.deepEqual(w.exportWorkspaceWithAssets(),original);
 const raw=JSON.parse(exportPortableSession(w,layout,w.snapshot().ecus[0].id));
 raw.selectedController="foreign";assert.throws(()=>stagePortableSession(JSON.stringify(raw)),/Selected controller/);
 raw.selectedController="";raw.extra="unsupported";assert.throws(()=>stagePortableSession(JSON.stringify(raw)),/schema|Unsupported/);
});
