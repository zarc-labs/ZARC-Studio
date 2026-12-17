// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import test from 'node:test';
import assert from 'node:assert/strict';
import {inspectScenarioInput,validateScenarioAssertions,expandScenario} from '../studio/analysis.mjs';
test('scenario editor rejects malformed JSON without calling the domain validator',()=>{let calls=0;const r=inspectScenarioInput('{',()=>{calls++;});assert.equal(r.valid,false);assert.equal(calls,0);assert.match(r.message,/valid JSON/);});
test('scenario editor preserves accepted data and authoritative domain validation',()=>{const value=[{testId:'test-1',field:'speed',min:0,max:10}];assert.deepEqual(inspectScenarioInput(JSON.stringify(value),validateScenarioAssertions),{valid:true,value,message:''});assert.equal(inspectScenarioInput('[{"testId":"test-1","field":"speed","min":10,"max":0}]',validateScenarioAssertions).valid,false);assert.equal(inspectScenarioInput('[]',expandScenario).valid,false);});
