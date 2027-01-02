// SPDX-License-Identifier: Apache-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { OAIF_RELEASE } from '../../core/oaif-values.mjs';
import { SCHEMA_TEXT } from '../../core/oaif-schema-bundle.mjs';
import { OAIF7_RELEASE, OAIF7_SCHEMA_TEXT, OAIF7_SCHEMAS } from '../src/oaif7-contract.mjs';
import { declarationRelease, declarationFamilies } from '../src/oaif7-declaration-catalog.mjs';
import { measurementRelease } from '../src/oaif7-measurements.mjs';

test('React workspaces share one native release and frozen source schema bundle', () => {
  assert.equal(OAIF7_RELEASE, OAIF_RELEASE.version);
  assert.equal(declarationRelease, OAIF7_RELEASE);
  assert.equal(measurementRelease, OAIF7_RELEASE);
  assert.equal(OAIF7_SCHEMA_TEXT, SCHEMA_TEXT);
  assert.equal(declarationFamilies.length, Object.keys(OAIF7_SCHEMAS).length);
  for (const name of Object.keys(SCHEMA_TEXT)) assert.deepEqual(OAIF7_SCHEMAS[name], JSON.parse(SCHEMA_TEXT[name]));
});

test('shared schema objects remain read-only across both workspaces', () => {
  assert.ok(Object.isFrozen(OAIF7_SCHEMAS));
  const schema=OAIF7_SCHEMAS['measurement-document'];
  assert.ok(Object.isFrozen(schema.properties.format));
  assert.throws(()=>{schema.properties.format.const='other';},TypeError);
  assert.throws(()=>{schema.required.push('other');},TypeError);
  assert.equal(schema.properties.format.const,'oaif.measurement-document/1');
});
