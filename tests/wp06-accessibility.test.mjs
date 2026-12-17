// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import test from 'node:test';
import assert from 'node:assert/strict';
import {accessibleSamplePage,accessibleCamera} from '../studio/analysis.mjs';
test('accessible sample pages reach every retained item without mutation or duplicates',()=>{const points=Array.from({length:431},(_,i)=>({sequence:i}));const result=[0,1,2].map(i=>accessibleSamplePage(points,i));assert.deepEqual(result.flatMap(p=>p.rows),points);assert.equal(result[0].hasPrevious,false);assert.equal(result[2].hasNext,false);assert.equal(result[2].start,400);assert.equal(result[2].end,431);assert.equal(accessibleSamplePage(points,99).page,2);assert.equal(accessibleSamplePage(points,-9).page,0);assert.deepEqual(accessibleSamplePage([],0).rows,[]);assert.throws(()=>accessibleSamplePage(points,0,201));assert.throws(()=>accessibleSamplePage(points,NaN));});
test('camera inputs preserve scene coordinates and reject nonfinite or out-of-range values',()=>{assert.deepEqual(accessibleCamera([0,1,8,2,3,4],'orthographic'),{alpha:0,beta:1,radius:8,target:[2,3,4],projection:'orthographic'});for(const v of [[0,0,8,0,0,0],[0,Math.PI,8,0,0,0],[0,1,25,0,0,0],[0,1,8,101,0,0],[0,1,8,0,NaN,0],[0,1,8,0,0],[0,1,8,'0',0,0]])assert.throws(()=>accessibleCamera(v,'perspective'));assert.throws(()=>accessibleCamera([0,1,8,0,0,0],'invalid'));});
