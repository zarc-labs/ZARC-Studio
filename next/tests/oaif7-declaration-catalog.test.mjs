// SPDX-License-Identifier: Apache-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { SCHEMA_TEXT } from '../../core/oaif-schema-bundle.mjs';
import { declarationRelease, declarationFamilies, declarationFields, declarationDraft, declarationSchemaText } from '../src/oaif7-declaration-catalog.mjs';

test('catalog is driven by the frozen OAIF 7 contract and includes all ten families', () => {
  assert.equal(declarationRelease, '7.0.0');
  assert.equal(declarationFamilies.length, 10);
  assert.deepEqual(declarationFamilies.map(f => f.key), Object.keys(SCHEMA_TEXT));
  assert.equal(new Set(declarationFamilies.map(f=>f.format)).size, 10);
  for (const f of declarationFamilies) {
    const schema = JSON.parse(SCHEMA_TEXT[f.key]);
    assert.equal(f.format, schema.properties.format.const);
    assert.deepEqual(f.required, schema.required);
    assert.equal(declarationSchemaText(f.key), SCHEMA_TEXT[f.key]);
  }
});

test('drafts contain required fields without inventing identities, versions or values', () => {
  for (const family of declarationFamilies) {
    const draft = JSON.parse(declarationDraft(family.key));
    assert.deepEqual(Object.keys(draft),family.required);
    assert.equal(draft.format,family.format);
    for (const name of family.required.filter(name=>name!=='format')) assert.ok(draft[name]===null || Array.isArray(draft[name])&&draft[name].length===0);
  }
});

test('field listing distinguishes required fields and schema-owned format tokens', () => {
  const fields = declarationFields('composition');
  assert.deepEqual(fields.find(f=>f.name==='format'),{name:'format',required:true,kind:'constant',constant:'oaif.typed-composition/1'});
  assert.ok(fields.find(f=>f.name==='groups')?.required);
  for(const fn of [declarationFields,declarationDraft,declarationSchemaText])assert.throws(()=>fn('oaif/6.0.0'),/Unknown OAIF 7/);
});
