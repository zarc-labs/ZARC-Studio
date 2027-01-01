// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2026 ZARC Labs
import test from "node:test";
import assert from "node:assert/strict";
import {Project,template,Recorder} from "../../lab/domain.mjs";
import {createReferenceSimulation} from "../../lab/simulation-reference.mjs";
import {addEntity,deleteEntities,setEntityTransform} from "../../lab/scene-model.mjs";
import {createProjectWorkspace,createProject,serializeProject} from "../../lab/project.mjs";
test("fixed logical step records samples and retains stop state",()=>{
 const project=new Project(template()),session=createReferenceSimulation(project),recorder=new Recorder(1200);
 assert.equal(session.snapshot().status,"ready");
 session.start();
 const sample=session.step({throttle:.5,brake:0,steering:0,friction:1});
 assert.equal(sample.clock.elapsedMs,100);assert.equal(sample.clock.ticks,1);
 recorder.add(sample.model.projectSamples);assert.equal(recorder.export().frames.length,1);
 session.pause();assert.equal(session.snapshot().status,"paused");session.stop();assert.equal(session.snapshot().status,"stopped");session.close();
});
test("scene edit, transform and removal are transactions",()=>{
 const p=new Project(template());p.editScene(s=>addEntity(s,{kind:"box",name:"Reference box"}).scene);
 const entity=p.sceneState().entities.at(-1);assert.ok(entity);
 p.editScene(s=>setEntityTransform(s,entity.id,{position:[1,2,3]}));assert.deepEqual(p.sceneState().entities.at(-1).position,[1,2,3]);
 p.editScene(s=>deleteEntities(s,[entity.id]).scene);assert.ok(!p.sceneState().entities.some(e=>e.id===entity.id));assert.equal(p.undo(),true);
 assert.deepEqual(p.sceneState().entities.at(-1).position,[1,2,3]);
});
test("portable workspace selects, exports, restores and closes projects",()=>{
 const w=createProjectWorkspace(),p=new Project(template());
 w.add(serializeProject(p.snapshot()));w.add(serializeProject(createProject({name:"Other",kind:"EV",architecture:"zonal"})));
 assert.equal(w.list().length,2);assert.equal(w.selected(),1);
 const restored=createProjectWorkspace();restored.restore(w.exportText());assert.deepEqual(restored.list(),w.list());
 assert.equal(restored.select(0).name,p.snapshot().name);restored.select(1);assert.equal(restored.close().name,p.snapshot().name);assert.equal(restored.list().length,1);
});

import {Workbench} from "../src/domain.ts";
import {admitViewportTransform,commitViewportTransform,transformOf} from "../src/scene-transform.ts";
import {setEntityLocked,setEntityParent} from "../../lab/scene-model.mjs";
test("staged viewport transforms validate exact project basis, local nested coordinates, and locks",()=>{
 const model=new Workbench();
 model.addSceneEntity("box","Test object");
 const scene=model.scene(),entity=scene.entities[0];
 const transform={...transformOf(entity),position:[2,3,4]};
 const candidate=admitViewportTransform(scene,entity.id,transform);
 assert.deepEqual(candidate.entities[0].position,[2,3,4]);
 assert.notDeepEqual(model.scene().entities[0].position,[2,3,4]);
 const draft={id:entity.id,basis:model.export(),transform};
 commitViewportTransform(model,draft);
 assert.deepEqual(model.scene().entities[0].position,[2,3,4]);
 model.undo();assert.deepEqual(model.scene().entities[0],entity);
 model.redo();assert.deepEqual(model.scene().entities[0].position,[2,3,4]);
 assert.throws(()=>commitViewportTransform(model,draft),/Project changed/);
 assert.throws(()=>admitViewportTransform(model.scene(),entity.id,{...transform,scaling:[-1,1,1]}));
 model.editScene(s=>setEntityLocked(s,entity.id,true));
 assert.throws(()=>admitViewportTransform(model.scene(),entity.id,transform),/locked/);
 model.editScene(s=>setEntityLocked(s,entity.id,false));
 model.addSceneEntity("group","Test group");
 const parent=model.scene().entities[1];
 model.editScene(s=>setEntityParent(s,entity.id,parent.id));
 assert.deepEqual(admitViewportTransform(model.scene(),entity.id,transform).entities[0].position,transform.position);
 model.editScene(s=>setEntityLocked(s,parent.id,true));
 assert.throws(()=>admitViewportTransform(model.scene(),entity.id,transform),/locked or hidden ancestor/);
 model.editScene(s=>setEntityLocked(s,parent.id,false));
 model.editScene(s=>setEntityLocked(s,entity.id,true));
 assert.throws(()=>admitViewportTransform(model.scene(),parent.id,transformOf(parent)),/locked descendant/);
});

import {validateLayout,createLayoutStore,parseLayout,exportLayout} from "../src/workspace-layout.ts";
import {validateSourceDocuments,stageSourceReplacement,commitSourceReplacement,findInSourceWorkspace} from "../src/source-workspace.ts";
test("named workspace layouts persist only admitted display state; malformed and duplicate names fail closed",()=>{
 const data=new Map(),storage={getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v)};
 const layout={schema:"zarc.studio.next.layout/1",view:"Measurement",secondary:"Software",direction:"vertical",split:65,explorer:true,inspector:false,metrics:false,role:"engineer",preset:"",textScale:150,reduced:true,contrast:true};
 const store=createLayoutStore(storage);assert.deepEqual(store.save("Inspection",layout),[{name:"Inspection",layout}]);
 assert.deepEqual(createLayoutStore(storage).list(),[{name:"Inspection",layout}]);assert.deepEqual(parseLayout(exportLayout(layout)),layout);
 assert.throws(()=>store.save(" inspection ",layout),/already exists/);
 for(const invalid of [{...layout,secondary:"Measurement"},{...layout,direction:["vertical"]},{...layout,direction:null},{...layout,split:71},{...layout,role:"unknown"},{...layout,project:"private"},{...layout,textScale:999}])assert.throws(()=>validateLayout(invalid));
 assert.deepEqual(store.remove("Inspection"),[]);
 const unavailable=createLayoutStore({getItem:()=>null,setItem:()=>{throw Error("storage denied")}});
 assert.throws(()=>unavailable.save("Unavailable",layout),/denied/);
 const ignored=createLayoutStore({getItem:()=>null,setItem:()=>{}});assert.throws(()=>ignored.save("Ignored",layout),/read-back differs/);
});
test("multi-document source replacement is bounded, exact and refuses stale previews",()=>{
 const original=[{name:"a.c",text:"int foo; foo"},{name:"b.h",text:"int foo;"}];
 const result=findInSourceWorkspace(original,"foo");assert.equal(result.length,2);
 const preview=stageSourceReplacement(original,"foo","bar");
 assert.deepEqual(commitSourceReplacement(original,preview),[{name:"a.c",text:"int bar; bar"},{name:"b.h",text:"int bar;"}]);
 assert.throws(()=>commitSourceReplacement([{...original[0],text:"changed"},original[1]],preview),/Stale/);
 assert.equal(original[0].text,"int foo; foo");
 for(const bad of [[{name:"../a",text:""}],[{name:"a.c",text:""},{name:"A.C",text:""}],[{name:"a",text:"x".repeat(2_000_001)}]])assert.throws(()=>validateSourceDocuments(bad));
});
