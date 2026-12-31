// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {runLicensingReview,reviewBytes,REVIEW_SCHEMA,REVIEW_ARTEFACT} from '../tools/licence-review.mjs';

test('the licensing review executes the lockfile scan and records honest findings',()=>{
 const review=runLicensingReview();
 assert.equal(review.schema,REVIEW_SCHEMA);
 assert.equal(review.reviewClass,'INTERNAL-MECHANICAL');
 assert.equal(review.legalDetermination,false);
 assert.equal(review.legalOwnerEngaged,false);
 assert.ok(review.summary.packages>=1);
 const babylon=review.entries.find(entry=>entry.name==='babylonjs');
 assert.ok(babylon,'the admitted dependency is inventoried');
 assert.equal(babylon.licence,'Apache-2.0');
 assert.equal(babylon.verdict,'permitted');
 assert.equal(review.summary.publishedDocumentCurrent,true,'docs/licences.md must be current for the review to pass');
 // The published document enumerates the application's pnpm graph; the artefact must not let the npm
 // scan count read as coverage of it.
 assert.equal(review.summary.pnpmLicencesMeasured,false,'no licence verdict is reached on the pnpm surface');
 assert.ok(review.summary.pnpmEnumerated>=300,'the artefact states the enumerated pnpm count, measured: '+review.summary.pnpmEnumerated);
 assert.ok(review.summary.packages<review.summary.pnpmEnumerated,
  'the scanned npm set must not silently absorb the pnpm inventory');
 assert.ok(review.findings.some(finding=>/reaches no verdict on them|was NOT MEASURED/.test(finding)),
  'a finding must name the unmeasured surface, not merely omit it');
 assert.ok(review.findings.some(finding=>/not a legal determination/.test(finding)));
 assert.ok(review.findings.some(finding=>/no legal owner/.test(finding)));
});

test('a second run with the same inputs reproduces the same bytes',()=>{
 assert.equal(reviewBytes(),reviewBytes());
 const first=JSON.parse(reviewBytes());
 const second=JSON.parse(reviewBytes());
 assert.deepEqual(first,second);
});

test('the committed review artefact matches a fresh run',()=>{
 assert.ok(existsSync(REVIEW_ARTEFACT),'the review artefact must be committed');
 assert.equal(readFileSync(REVIEW_ARTEFACT,'utf8'),reviewBytes());
});