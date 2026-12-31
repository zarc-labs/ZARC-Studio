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
