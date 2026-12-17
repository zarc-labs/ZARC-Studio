// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// Acceptance tests for the unified asset catalog and test-evidence admission
// (mission §43 asset metadata / test evidence).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createDataStore, restoreDataStore, createAssetCatalog, admitTestEvidence } from '../lab/w3-data-platform.mjs';

const DIGEST_A = 'a'.repeat(64);
const DIGEST_B = 'b'.repeat(64);

test('the asset catalog binds identities to metadata records and groups duplicate content', () => {
 const store = createDataStore();
 const catalog = createAssetCatalog(store);
 catalog.register({ assetId: 'mesh-cube', format: 'glb', bytes: 1024, sha256: DIGEST_A, recordedAtMs: 100, source: 'test' });
 catalog.register({ assetId: 'mesh-cube-copy', format: 'glb', bytes: 1024, sha256: DIGEST_A, recordedAtMs: 101, source: 'test' });
 catalog.register({ assetId: 'tex-brick', format: 'png', bytes: 2048, sha256: DIGEST_B, recordedAtMs: 102, source: 'test' });
 assert.equal(catalog.count(), 3);
 // The record really lives in the store and re-validates.
 const record = store.get('asset.mesh-cube');
 assert.equal(record.kind, 'asset-metadata');
 assert.equal(record.data.assetId, 'mesh-cube');
 assert.equal(record.data.sha256, DIGEST_A);
 // Duplicate content across identities is visible as one group.
 const duplicates = catalog.duplicates();
 assert.equal(duplicates.length, 1);
 assert.equal(duplicates[0].sha256, DIGEST_A);
 assert.deepEqual(duplicates[0].assetIds, ['mesh-cube', 'mesh-cube-copy']);
 // Identity uniqueness and digest validation fail closed.
 assert.throws(() => catalog.register({ assetId: 'mesh-cube', format: 'glb', bytes: 1, recordedAtMs: 103, source: 'test' }), /Duplicate asset identity/);
 assert.throws(() => catalog.register({ assetId: 'x', format: 'glb', bytes: 1, sha256: 'nope', recordedAtMs: 104, source: 'test' }), /Invalid asset digest/);
 assert.throws(() => catalog.get('missing'), /Unknown asset/);
 assert.equal(catalog.list().length, 3);
 // The catalog survives export/re-import of the underlying store.
 const restored = restoreDataStore(store.exportText());
 assert.equal(restored.get('asset.tex-brick').data.assetId, 'tex-brick');
 assert.equal(store.checkIntegrity().byKind['asset-metadata'], 3);
});

test('test-evidence admission stores real outcomes and refuses invented ones', () => {
 const store = createDataStore();
 const passed = admitTestEvidence(store, { id: 'ev-pass', testId: 'sample-test', result: 'pass', evidence: 'node --test: 1 ok', recordedAtMs: 10, source: 'w3-evidence-collect' });
 assert.equal(passed.kind, 'test-evidence');
 assert.deepEqual(passed.tags, ['test-evidence']);
 assert.equal(passed.data.result, 'pass');
 assert.throws(() => admitTestEvidence(store, { id: 'ev-bad', testId: 'sample-test', result: 'passed', evidence: 'x', recordedAtMs: 11, source: 'w3-evidence-collect' }), /Invalid test result/);
 assert.throws(() => admitTestEvidence(store, { id: 'ev-bad2', testId: 'sample-test', result: 'pass', evidence: 'x'.repeat(2001), recordedAtMs: 12, source: 'w3-evidence-collect' }), /Invalid evidence text/);
 // Evidence is never a disposal candidate in retention review.
 const plan = store.retentionPlan({ nowMs: 40 * 86400000, rules: [] });
 assert.equal(plan.find(row => row.id === 'ev-pass').decision, 'RETAIN');
 assert.equal(plan.find(row => row.id === 'ev-pass').reason, 'REQUIRED_EVIDENCE');
 assert.equal(store.checkIntegrity().byKind['test-evidence'], 1);
});