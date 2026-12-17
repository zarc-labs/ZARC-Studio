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