// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import test from 'node:test';
import assert from 'node:assert/strict';
import {Project,template,ecu} from '../lab/domain.mjs';
import {planServiceAllocation} from '../studio/service-allocation.mjs';
test('valid allocation preserves configuration before approval and supports undo',()=>{
 const p=new Project(),before=p.snapshot(),plan=planServiceAllocation(before,'drive','ecu-2');
 assert.deepEqual(p.snapshot(),before);assert.equal(plan.candidate.services.find(s=>s.id==='drive').ecu,'ecu-2');
 assert.equal(plan.summary.allocatedCpu,7);assert.equal(plan.summary.remainingCpu,13);assert.deepEqual(plan.summary.dependencies,[{from:'motion',to:'drive',path:'declared-path'}]);assert.deepEqual(plan.candidate.links,before.links);
 p.load(plan.candidate);assert.equal(p.undo(),true);assert.deepEqual(p.snapshot(),before);
});
test('unavailable target, unknown identity and no-op are refused',()=>{
 const p=new Project();p.remove('ecu-2');const before=p.snapshot();
 assert.throws(()=>planServiceAllocation(before,'drive','ecu-2'),/Unavailable target/);
 assert.throws(()=>planServiceAllocation(before,'drive','missing'),/Unknown service or target/);
 assert.throws(()=>planServiceAllocation(before,'missing','ecu-1'),/Unknown service or target/);
 assert.throws(()=>planServiceAllocation(before,'drive','ecu-1'),/already allocated/);assert.deepEqual(p.snapshot(),before);
});
test('capacity and capability are validated by the domain',()=>{
 const p=new Project();p.add(ecu('small','Small',0,0,1));const before=p.snapshot();
 assert.throws(()=>planServiceAllocation(before,'drive','small'),/CPU budget exceeded/);
 const q=new Project();q.add({...ecu('other','Other',0,0),capabilities:[]});
 assert.throws(()=>planServiceAllocation(q.snapshot(),'drive','other'),/Incompatible service host/);
});
test('disabled prerequisites and disconnected target are refused',()=>{
 const p=new Project();p.remove('ecu-0');assert.throws(()=>planServiceAllocation(p.snapshot(),'drive','ecu-2'),/prerequisites are unavailable/);
 const q=new Project();q.add(ecu('isolated','Isolated',0,0,20));const before=q.snapshot();
 assert.throws(()=>planServiceAllocation(before,'drive','isolated'),/Unavailable declared dependency path/);assert.deepEqual(q.snapshot(),before);
});
test('moving a coordinator checks downstream paths as well',()=>{
 const p=new Project();p.add(ecu('isolated','Isolated',0,0,20));assert.throws(()=>planServiceAllocation(p.snapshot(),'motion','isolated'),/Unavailable declared dependency path/);
});
test('linked advisory safety goals block allocation without claiming qualification',()=>{
 const before=template(),safetyReview={goals:[{architectureRefs:['declared-link']}]};
 assert.throws(()=>planServiceAllocation(before,'drive','ecu-2',{safetyReview}),/separate allocation review/);
 const plan=planServiceAllocation(before,'drive','ecu-2',{safetyReview:{goals:[]}});assert.match(plan.summary.classification,/NOT RUN/);
});
test('repair allocation can restore previously unavailable services',()=>{
 const p=new Project();p.remove('ecu-1');const before=p.snapshot(),plan=planServiceAllocation(before,'drive','ecu-2');
 assert.deepEqual(plan.summary.newlyAvailable,['drive']);assert.equal(before.ecus[1].enabled,false);
});
