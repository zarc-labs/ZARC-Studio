// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Project,ReferenceProvider,samples,availability} from '../lab/domain.mjs';
import {importVendorCapture} from '../lab/vendor.mjs';
const fixture=()=>JSON.parse(readFileSync(new URL('../examples/lab-vendor.json',import.meta.url)));
test('current engineering graph namespaces vendor records and removes only selected package',()=>{const p=new Project(),a=fixture(),b={...fixture(),id:'fictional.secondary'};p.install(a);p.install(b);const input={version:1,packageId:b.id,packageVersion:b.version,clockDomain:'fixture.clock',frames:[{timestampMs:0,values:{[b.signals[0].id]:1}}]};assert.match(importVendorCapture(p.snapshot().packages,input).at(0)[0].id,/^fictional\.secondary\//);p.uninstall(a.id);assert.deepEqual(p.snapshot().packages.map(m=>m.id),[b.id]);});
test('current package admission is transactional',()=>{const p=new Project(),a=fixture();assert.throws(()=>p.install({...a,permissions:['network']}));assert.throws(()=>p.install({...a,signals:[...a.signals,a.signals[0]]}));assert.equal(p.snapshot().packages.length,0);});
test('reference dynamics reset and reject invalid input without advancing time',()=>{const p=new Project(),r=new ReferenceProvider(),run=()=>Array.from({length:50},()=>r.step(p.snapshot(),{throttle:.6,brake:0,steering:.2}));const first=run();r.reset();assert.deepEqual(run(),first);r.reset();assert.throws(()=>r.step(p.snapshot(),{throttle:2,brake:0,steering:0}));assert.equal(r.state.timeMs,0);});
test('ECU removal preview does not mutate and restore recovers availability',()=>{const p=new Project(),before=p.snapshot();assert.ok(p.preview('ecu-1').signals.includes('acceleration'));assert.deepEqual(p.snapshot(),before);p.remove('ecu-1');const a=samples(p.snapshot(),new ReferenceProvider().state).find(s=>s.id==='acceleration');assert.equal(a.quality,'unavailable');assert.equal(a.value,null);p.restore('ecu-1');assert.equal(availability(p.snapshot()).drive,true);});
