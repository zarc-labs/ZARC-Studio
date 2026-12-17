// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import test from 'node:test';
import assert from 'node:assert/strict';
import {Project,template,availability} from '../lab/domain.mjs';
import {replacementTypes,planEcuReplacement} from '../studio/ecu-replacement.mjs';
const packageFixture=(id='example.controller',cpu=40)=>({apiVersion:1,id,version:'1.0.0',permissions:[],dependencies:[],capabilities:['signal-definitions'],signals:[],ecuTypes:[{id:'controller',name:'Declared controller',cpu,cost:500}]});
test('replacement preserves logical identity, position, availability, services and links',()=>{
 const p=new Project();p.install(packageFixture());const before=p.snapshot();
 const type=replacementTypes(before)[1],plan=planEcuReplacement(before,'ecu-0',type.id);
 assert.deepEqual(p.snapshot(),before);assert.deepEqual(plan.candidate.services,before.services);assert.deepEqual(plan.candidate.links,before.links);
 assert.deepEqual(availability(plan.candidate),availability(before));
 const e=plan.candidate.ecus[0];assert.equal(e.id,before.ecus[0].id);assert.deepEqual(e.xyz,before.ecus[0].xyz);assert.equal(e.cpu,40);assert.equal(e.cost,500);assert.equal(e.name,'Declared controller');assert.equal(plan.summary.source,'example.controller @ 1.0.0 / controller');
 p.load(plan.candidate);assert.equal(p.snapshot().ecus[0].cpu,40);assert.equal(p.undo(),true);assert.deepEqual(p.snapshot(),before);assert.equal(p.redo(),true);assert.deepEqual(p.snapshot(),plan.candidate);
});
test('insufficient replacement capacity is refused without state mutation',()=>{
 const p=new Project();p.install(packageFixture('example.small',0));const before=p.snapshot();
 assert.throws(()=>planEcuReplacement(before,'ecu-0',replacementTypes(before)[1].id),/CPU budget exceeded/);
 assert.deepEqual(p.snapshot(),before);
});
test('type identities are namespaced and cannot outlive the installed declaration',()=>{
 const p=new Project();p.install(packageFixture('example.one'));p.install(packageFixture('example.two'));const before=p.snapshot(),types=replacementTypes(before);
 assert.equal(new Set(types.map(t=>t.id)).size,3);
 p.uninstall('example.one');assert.throws(()=>planEcuReplacement(p.snapshot(),'ecu-0',types[1].id),/Unknown or no longer installed/);
 assert.throws(()=>planEcuReplacement(before,'not-an-ecu','reference'),/Unknown logical ECU/);
 assert.throws(()=>planEcuReplacement(before,'ecu-0','invented'),/Unknown or no longer installed/);
});
test('replacing a disabled ECU does not restore it or invent capabilities',()=>{
 const p=new Project();p.remove('ecu-1');const before=p.snapshot(),plan=planEcuReplacement(before,'ecu-1','reference');
 assert.equal(plan.candidate.ecus[1].enabled,false);assert.deepEqual(plan.candidate.ecus[1].capabilities,before.ecus[1].capabilities);assert.deepEqual(availability(plan.candidate),availability(before));assert.equal(plan.summary.enabled,false);
});
test('candidate and type results are detached from source configuration',()=>{
 const before=template();const plan=planEcuReplacement(before,'ecu-0','reference');plan.candidate.ecus[0].xyz[0]=10;plan.candidate.services[0].requires.push('fixture');assert.notEqual(before.ecus[0].xyz[0],10);assert.deepEqual(before.services[0].requires,[]);
 const types=replacementTypes(before);types[0].cpu=0;assert.equal(replacementTypes(before)[0].cpu,20);
});
