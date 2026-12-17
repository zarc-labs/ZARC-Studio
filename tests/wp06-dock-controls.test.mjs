// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import test from 'node:test';
import assert from 'node:assert/strict';
import {dockRatio,dockPhysicalSide} from '../studio/nested-docking.mjs';
test('single-pointer split increments are bounded and exact',()=>{assert.equal(dockRatio(50,5),55);assert.equal(dockRatio(12,-5),10);assert.equal(dockRatio(88,5),90);assert.equal(dockRatio(33.7),34);assert.throws(()=>dockRatio(NaN));});
test('physical left and right split controls retain their labels in RTL',()=>{assert.equal(dockPhysicalSide('horizontal','first',false),'first');assert.equal(dockPhysicalSide('horizontal','first',true),'second');assert.equal(dockPhysicalSide('horizontal','second',true),'first');assert.equal(dockPhysicalSide('vertical','first',true),'first');assert.throws(()=>dockPhysicalSide('invalid','first',false));});
