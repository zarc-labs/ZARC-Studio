/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// Bounded CSV ingestion (closure wave W7, item S29-10): RFC 4180 quoting
// subset, header + uniform records, admitted budgets. Simulated basis only.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseCsvText,INGEST_LIMITS} from '../lab/comm-compatibility.mjs';

test('CSV ingestion decodes headers, quoted fields and CRLF input',()=>{
  const result=parseCsvText('name,speed,rpm\r\nEngine,"2,500",4200\r\nCoolantTemp,80,900\r\n');
  assert.equal(result.schema,'zarc-studio.format-csv-ingest/1');
  assert.deepEqual(result.columns,['name','speed','rpm']);
  assert.equal(result.rowCount,2);
  assert.deepEqual(result.records.map(r=>[r[0],r[1],r[2]]),[['Engine','2,500','4200'],['CoolantTemp','80','900']]);
  assert.equal(result.basis,'simulated');
  assert.equal(result.isolation,'VIRTUAL-ONLY');
  // Values are never coerced: everything is ingested as text.
  assert.equal(typeof result.records[0][1],'string');
});

test('CSV ingestion handles escaped quotes, tabs and trailing records',()=>{
  const result=parseCsvText('a,b\n"say ""hi""",x\ntab\tsep,y\nlast,row');
  assert.deepEqual(result.records,[['say "hi"','x'],['tab\tsep','y'],['last','row']]);
});

test('CSV ingestion refuses malformed documents and budget breaches',()=>{
  assert.throws(()=>parseCsvText(''),/string|budget/i);
  assert.throws(()=>parseCsvText(42),/string/i);
  assert.throws(()=>parseCsvText('a,b\n1,2,3\n'),/width/i);
  assert.throws(()=>parseCsvText('a,b\n"unterminated,2\n'),/quoted field/i);
  assert.throws(()=>parseCsvText('a,b"c,2\n'),/unquoted field/i);
  assert.throws(()=>parseCsvText(',b\n1,2\n'),/empty column/i);
  assert.throws(()=>parseCsvText('a\u0007,b\n1,2\n'),/control character/i);
  assert.throws(()=>parseCsvText('a,b\n1,2\n',{maxRows:1}),/budget/i);
  assert.throws(()=>parseCsvText('a,b\n1,2\n',{maxColumns:1}),/budget/i);
  assert.ok(INGEST_LIMITS.csvRows>0&&INGEST_LIMITS.csvColumns>0);
});