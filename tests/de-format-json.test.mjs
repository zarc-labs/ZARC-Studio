/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// Bounded JSON ingestion (closure wave W7, item S29-11): single document,
// depth/node budgets, no coercion. Simulated basis only.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseJsonText,INGEST_LIMITS} from '../lab/comm-compatibility.mjs';

test('JSON ingestion admits one document and counts nodes',()=>{
  const text='{"signals":[{"name":"speed","unit":"km/h"}],"meta":{"basis":"simulated"}}';
  const result=parseJsonText(text);
  assert.equal(result.schema,'zarc-studio.format-json-ingest/1');
  assert.deepEqual(result.document.meta,{basis:'simulated'});
  assert.equal(result.document.signals[0].name,'speed');
  // Node count: root + signals + item + name + unit + meta + basis = 7.
  assert.equal(result.nodeCount,7);
  assert.equal(result.basis,'simulated');
  // The document is detached from later mutation of the source string.
  result.document.signals.push('injected');
  assert.equal(parseJsonText(text).document.signals.length,1);
});

test('JSON ingestion refuses invalid documents and depth budget breaches',()=>{
  assert.throws(()=>parseJsonText(''),/string|budget/i);
  assert.throws(()=>parseJsonText('{"a":}'),/valid JSON/i);
  assert.throws(()=>parseJsonText('{a:1}'),/valid JSON/i);
  const deep='['.repeat(INGEST_LIMITS.jsonDepth+1)+'1'+']'.repeat(INGEST_LIMITS.jsonDepth+1);
  assert.throws(()=>parseJsonText(deep),/depth/i);
  const wide='['.repeat(INGEST_LIMITS.jsonDepth-1)+'1'+']'.repeat(INGEST_LIMITS.jsonDepth-1);
  assert.equal(parseJsonText(wide).schema,'zarc-studio.format-json-ingest/1');
});