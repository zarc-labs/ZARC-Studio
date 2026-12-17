// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import test from 'node:test';
import assert from 'node:assert/strict';
import {Project,template,ecu,architectures,availability} from '../lab/domain.mjs';
test('reference coordinator preview includes all direct and dependent services and signals without changing state',()=>{
 const p=new Project(),before=p.snapshot();
 const impact=p.preview('ecu-0');
 assert.deepEqual(impact,{ecu:'ecu-0',services:['motion','drive','steer','brake','energy','pose'],signals:['speed','acceleration','steering','brake','energy','position']});
 assert.deepEqual(p.snapshot(),before);assert.equal(p.undo(),false);
});
test('non-coordinator preview is selective and returns independent arrays',()=>{
 const p=new Project(),before=p.snapshot();
 const impact=p.preview('ecu-1');assert.deepEqual(impact,{ecu:'ecu-1',services:['drive'],signals:['acceleration']});
 impact.services.push('unrelated');impact.signals.length=0;
 assert.deepEqual(p.preview('ecu-1'),{ecu:'ecu-1',services:['drive'],signals:['acceleration']});
 assert.deepEqual(p.snapshot(),before);
});
test('preview reports newly unavailable signals only and handles empty unmapped ECU',()=>{
 const p=new Project();p.remove('ecu-1');
 const before=p.snapshot(),impact=p.preview('ecu-0');
 assert.deepEqual(impact.services,['motion','steer','brake','energy','pose']);assert.deepEqual(impact.signals,['speed','steering','brake','energy','position']);
 assert.deepEqual(p.snapshot(),before);assert.throws(()=>p.preview('ecu-1'),/ECU absent/);assert.throws(()=>p.preview('missing'),/ECU absent/);
 p.add(ecu('unused','Unused controller',0,0));assert.deepEqual(p.preview('unused'),{ecu:'unused',services:[],signals:[]});
});
test('preview matches actual removal across all five reference architectures',()=>{
 for(const arch of architectures)for(const e of template('EV',arch).ecus){
  const p=new Project(template('EV',arch)),before=p.snapshot(),old=availability(before),impact=p.preview(e.id);
  assert.deepEqual(p.snapshot(),before);assert.equal(p.undo(),false);
  assert.deepEqual(p.remove(e.id),impact);const next=availability(p.snapshot());
  const affected=before.services.filter(s=>old[s.id]&&!next[s.id]);
  assert.deepEqual(impact.services,affected.map(s=>s.id));assert.deepEqual(impact.signals,affected.map(s=>s.signal));
  assert.equal(p.undo(),true);assert.deepEqual(p.snapshot(),before);
 }
});
