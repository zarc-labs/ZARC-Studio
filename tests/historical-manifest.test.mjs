// SPDX-License-Identifier: Apache-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

test('foundation manifest explicitly declares historical unsigned scope',async()=>{
 const manifest=JSON.parse(await readFile(new URL('../manifest.json',import.meta.url),'utf8'));
 assert.equal(manifest.scope,'HISTORICAL_SNAPSHOT');
 assert.equal(manifest.status,'DRAFT_UNSIGNED');
 assert.equal(manifest.version,'0.1.0-draft');
 assert.equal(manifest.source_commit,'a37c20c57446fa177de152713be2302915f6259a');
 assert.equal(manifest.source_manifest_blob,'0ae569f61e466af0dc06d3c2501b91705438c5b3');
 assert.equal(Object.keys(manifest.files).length,34);
 for(const digest of Object.values(manifest.files))assert.match(digest,/^[0-9a-f]{64}$/);
});
