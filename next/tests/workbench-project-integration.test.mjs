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
