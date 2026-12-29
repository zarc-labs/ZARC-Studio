// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import test from 'node:test';
import assert from 'node:assert/strict';
import {AndroidCentral} from '../studio/android-central-model.mjs';
const {designArchitecture,createDemo,runRegression}=AndroidCentral;
test('central architecture supports mixed firmware and excludes physical authority',()=>{const a=designArchitecture(['lighting','braking'],{lighting:'external'});assert.equal(a.central.controlAuthority,false);assert.equal(a.controllers[0].provider,'external');assert.equal(a.controllers[1].provider,'zarc');assert.throws(()=>designArchitecture(['bad']));assert.throws(()=>designArchitecture(['lighting','lighting']));});
test('boot drive park wake fault recovery replacement and replay',()=>{const d=createDemo();assert.throws(()=>d.drive(1,20));d.bootStep();d.bootStep();d.bootStep();d.drive(60,30);d.park();d.doorOpen();d.fault('speed');assert.equal(d.snapshot().signals.speed,null);d.recover('speed');const before=d.snapshot();assert.throws(()=>d.replace('media','external','wrong'));assert.deepEqual(d.snapshot(),before);d.replace('media','external','media/1');const report=d.report();assert.ok(report.regression.every(r=>r.pass));assert.equal(report.events.at(-1).type,'ecu-replaced');report.events.length=0;assert.ok(d.snapshot().events.length>0);});
test('reference regression cases pass',()=>assert.ok(runRegression().every(r=>r.pass)));
