// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2026 ZARC Labs
import test from "node:test";
import assert from "node:assert/strict";
import {Project,template,validate} from "../../lab/domain.mjs";
test("validated placement commits and reverses without changing service identity",()=>{
 const project=new Project(template("EV","zonal"));const before=project.snapshot();
 const service=before.services[0],target=before.ecus.find(e=>e.id!==service.ecu);
 project.assign(service.id,target.id);const after=project.snapshot();
 assert.equal(after.services.find(s=>s.id===service.id).ecu,target.id);
 assert.equal(validate(after),true);assert.equal(project.undo(),true);
 assert.deepEqual(project.snapshot(),before);assert.equal(project.redo(),true);assert.deepEqual(project.snapshot(),after);
});
test("invalid graph transaction leaves the committed snapshot unchanged",()=>{
 const project=new Project(template());const before=project.snapshot();
 assert.throws(()=>project.edit(p=>{p.services[0].requires=[p.services[0].id]}));
 assert.deepEqual(project.snapshot(),before);assert.equal(project.undo(),false);
});
test("reference placements and resource comparisons are derived for each template",()=>{
 for(const a of ["distributed","domain","zonal","centralized","hybrid"]){
  const project=new Project(template("EV",a));const p=project.snapshot();const m=project.compare();
  assert.equal(validate(p),true);assert.equal(m.configuredECUs,p.ecus.length);
  assert.equal(m.declaredCpu,p.ecus.filter(e=>e.enabled).reduce((sum,e)=>sum+e.cpu,0));
  assert.equal(m.unavailableServices,0);
 }
});
