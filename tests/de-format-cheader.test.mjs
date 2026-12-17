/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// Bounded C-header ingestion (closure wave W7, item S29-15): recognises
// exactly the shape emitted by exportMeasurementsCHeader; unknown directives
// are counted, never interpreted. Simulated basis only.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseMeasurementsCHeader} from '../lab/comm-compatibility.mjs';
import {exportMeasurementsCHeader} from '../lab/comm-exporters.mjs';

const measurements=[
  {name:'Speed',dataType:'uint32_t',address:0x1A0},
  {name:'RPM',dataType:'float'},
];

test('C-header ingestion round-trips the exported measurement definitions',()=>{
  const header=exportMeasurementsCHeader({measurements}).content;
  const result=parseMeasurementsCHeader(header);
  assert.equal(result.schema,'zarc-studio.format-cheader-ingest/1');
  assert.equal(result.guard,'ZARC_MEASUREMENTS_H');
  assert.deepEqual(result.measurements,[
    {name:'Speed',dataType:'uint32_t',address:416},
    {name:'RPM',dataType:'float',address:null},
  ]);
  assert.equal(result.snapshotType,'measurement_snapshot_t');
  assert.equal(result.basis,'simulated');
  // Custom guards round-trip too.
  const custom=exportMeasurementsCHeader({measurements,headerGuard:'MY_GUARD_H'}).content;
  assert.equal(parseMeasurementsCHeader(custom).guard,'MY_GUARD_H');
});

test('C-header ingestion refuses documents outside the declared shape',()=>{
  assert.throws(()=>parseMeasurementsCHeader(''),/string|budget/i);
  assert.throws(()=>parseMeasurementsCHeader('int main(void){return 0;}\n'),/guard/i);
  // Snapshot structure that disagrees with the extern declarations is refused.
  const header=exportMeasurementsCHeader({measurements}).content;
  const mismatched=header.replace('uint32_t Speed;','uint32_t Other;');
  assert.throws(()=>parseMeasurementsCHeader(mismatched),/order|match|snapshot/i);
  // A missing extern declaration breaks the pairing.
  const missing=header.replace('extern uint32_t Speed;\n','');
  assert.throws(()=>parseMeasurementsCHeader(missing),/match|snapshot/i);
});