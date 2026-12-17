/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {captureBuildLog,indexBuildLog,filterBySeverity,jumpToError,windowAround} from '../tools/build-log-navigation.mjs';

const sample=[
 {severity:'info',unit:'core',message:'compiling core'},
 {severity:'warning',unit:'core',message:'unused variable'},
 {severity:'error',unit:'bridge',message:'undefined reference',file:'bridge.c',line:12},
 {severity:'note',unit:'bridge',message:'see documentation'},
 {severity:'error',unit:'app',message:'link failure'},
];

test('captureBuildLog indexes events with counts and a capture digest',()=>{
 const log=captureBuildLog(sample);
 assert.equal(log.schema,1);
 assert.equal(log.eventCount,5);
 assert.deepEqual(log.counts,{info:1,warning:1,error:2,note:1});
 assert.equal(log.events[2].index,2);
 assert.equal(log.events[2].file,'bridge.c');
 assert.equal(log.events[2].line,12);
 assert.match(log.captureSha256,/^[a-f0-9]{64}$/);
 assert.equal(log.acceptance,'NOT RUN');
 const again=captureBuildLog(sample);
 assert.equal(again.captureSha256,log.captureSha256);
});

test('captureBuildLog refuses malformed events with stated reasons',()=>{
 assert.throws(()=>captureBuildLog([{severity:'fatal',message:'x'}]),/unknown severity/);
 assert.throws(()=>captureBuildLog([{severity:'info'}]),/message is outside/);
 assert.throws(()=>captureBuildLog([]),/1\.\.10000 events/);
 assert.throws(()=>captureBuildLog([{severity:'info',message:'x',unit:'BAD UNIT!'}]),/unit is not a valid identifier/);
 assert.throws(()=>captureBuildLog([{severity:'info',message:'x',line:-1}]),/line is not a non-negative integer/);
});

test('indexBuildLog parses JSONL and refuses malformed lines fail-closed',()=>{
 const text=sample.map(e=>JSON.stringify(e)).join('\n');
 const log=indexBuildLog(text);
 assert.equal(log.eventCount,5);
 assert.throws(()=>indexBuildLog(text+'\n{"severity":'),/malformed JSON line/);
 assert.throws(()=>indexBuildLog('x'.repeat(9*1024*1024)),/bounded byte budget/);
 const custom=indexBuildLog(text,{maxBytes:1024});
 assert.equal(custom.eventCount,5);
 assert.throws(()=>indexBuildLog(text,{maxBytes:16}),/bounded byte budget/);
});

test('filterBySeverity returns admitted event indices',()=>{
 const log=captureBuildLog(sample);
 assert.deepEqual(filterBySeverity(log,['error']),[2,4]);
 assert.deepEqual(filterBySeverity(log,['warning','note']),[1,3]);
 assert.throws(()=>filterBySeverity(log,['trace']),/Unknown severity/);
 assert.throws(()=>filterBySeverity(log,[]),/At least one severity/);
});

test('jumpToError navigates to the first error at or after a position',()=>{
 const log=captureBuildLog(sample);
 assert.equal(jumpToError(log).index,2);
 assert.equal(jumpToError(log,0).index,2);
 assert.equal(jumpToError(log,3).index,4);
 assert.equal(jumpToError(log,5),null);
 assert.throws(()=>jumpToError(log,-1),/outside the retained log/);
 const clean=captureBuildLog([sample[0]]);
 assert.equal(jumpToError(clean),null);
});

test('windowAround returns a bounded window around an index',()=>{
 const log=captureBuildLog(sample);
 const window=windowAround(log,2,1);
 assert.equal(window.start,1);
 assert.equal(window.end,3);
 assert.equal(window.events.length,3);
 assert.throws(()=>windowAround(log,99),/outside the retained log/);
 assert.throws(()=>windowAround(log,2,0),/integer in 1\.\.200/);
});