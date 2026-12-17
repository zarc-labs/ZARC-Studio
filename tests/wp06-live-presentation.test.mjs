// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import test from 'node:test';
import assert from 'node:assert/strict';
import {createPresentationLatch} from '../studio/analysis.mjs';
test('presentation pause isolates display without changing producer or retained samples',()=>{const latch=createPresentationLatch(),latest={time:1,rows:[{value:3}]};assert.equal(latch.read(latest),latest);const held=latch.pause(latest);latest.time=2;latest.rows[0].value=9;assert.deepEqual(latch.read(latest),{time:1,rows:[{value:3}]});assert.equal(latch.pause(latest),held);latch.resume();assert.equal(latch.read(latest),latest);assert.equal(latch.paused(),false);});
test('scope invalidation discards old frozen observations',()=>{const latch=createPresentationLatch();latch.pause({project:'old'});latch.invalidate();assert.equal(latch.paused(),false);assert.deepEqual(latch.read({project:'new'}),{project:'new'});});
