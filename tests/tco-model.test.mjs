// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {annuityFactor,validateTcoOption,optionTco,compareTco,TCO_SCHEMA,TCO_LIMITS} from '../lab/tco-model.mjs';

const option=overrides=>({optionId:'option-a',currency:'USD',categories:[{category:'hardware',upfront:1000,annual:100,oneOffLicense:0}],...overrides});
const horizon={horizonYears:3,discountRate:0.1};

test('the annuity factor matches the published formula',()=>{
 assert.equal(annuityFactor(0,5),5);
 const expected=1/1.1+1/1.21+1/1.331;
 assert.ok(Math.abs(annuityFactor(0.1,3)-expected)<1e-12);
 assert.equal(annuityFactor(0.1,1),1/1.1);
});

test('the option NPV is upfront plus one-off licence plus the discounted annual stream',()=>{
 const result=optionTco(option(),horizon);
 const expected=1000+0+100*annuityFactor(0.1,3);
 assert.ok(Math.abs(result.npv-expected)<1e-9);
 assert.equal(result.optionId,'option-a');
 assert.equal(result.currency,'USD');
 assert.ok(Math.abs(result.annualized-result.npv/3)<1e-12);
});

test('the comparison ranks deterministically and refuses mixed currency',()=>{
 const cheap=option({optionId:'b-cheap',categories:[{category:'hardware',upfront:500,annual:50,oneOffLicense:0}]});
 const dear=option({optionId:'a-dear',categories:[{category:'hardware',upfront:2000,annual:200,oneOffLicense:0}]});
 const first=compareTco([dear,cheap],horizon);
 const second=compareTco([cheap,dear],horizon);
 assert.deepEqual(first,second,'a second run with the same inputs reproduces the result');
 assert.equal(first.schema,TCO_SCHEMA);
 assert.deepEqual(first.ranked.map(row=>row.optionId),['b-cheap','a-dear']);
 assert.deepEqual(first.ranked.map(row=>row.rank),[1,2]);
 assert.match(first.estimateClass,/not a quotation/);
 const mixed=[option(),option({optionId:'option-b',currency:'EUR'})];
 assert.throws(()=>compareTco(mixed,horizon),/same currency/);
 assert.throws(()=>compareTco([option(),option()],horizon),/must not repeat/);
});

test('out-of-domain inputs are refused, never clamped',()=>{
 assert.throws(()=>validateTcoOption(option({optionId:'x'.repeat(65)})),/bounded/);
 assert.throws(()=>validateTcoOption(option({currency:'usd'})),/three-letter/);
 assert.throws(()=>validateTcoOption(option({categories:[]})),/between 1 and 16/);
 assert.throws(()=>validateTcoOption(option({categories:[{category:'hardware',upfront:-1,annual:0,oneOffLicense:0}]})),/finite amounts/);
 assert.throws(()=>validateTcoOption(option({categories:[{category:'hardware',upfront:0,annual:0,oneOffLicense:0},{category:'hardware',upfront:0,annual:0,oneOffLicense:0}]})),/must not repeat/);
 assert.throws(()=>optionTco(option(),{horizonYears:0,discountRate:0.1}),/horizonYears/);
 assert.throws(()=>optionTco(option(),{horizonYears:11,discountRate:0.1}),/horizonYears/);
 assert.throws(()=>optionTco(option(),{horizonYears:3,discountRate:0.6}),/discountRate/);
 assert.equal(TCO_LIMITS.horizonYears.max,10);
});