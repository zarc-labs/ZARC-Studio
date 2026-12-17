// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {validateCompatibility,reportBytes,COMPATIBILITY_SCHEMA,REPORT_ARTEFACT,PROJECT_LICENCE} from '../tools/licence-compatibility.mjs';
import {evaluateLicenceExpression} from '../tools/licence-policy.mjs';

test('the compatibility validation runs across the committed dependency set',()=>{
 const report=validateCompatibility();
 assert.equal(report.schema,COMPATIBILITY_SCHEMA);
 assert.equal(report.reviewClass,'INTERNAL-MECHANICAL');
 assert.equal(report.legalDetermination,false);
 assert.equal(report.legalOwnerEngaged,false);
 assert.equal(report.projectLicence,PROJECT_LICENCE);
 assert.ok(report.summary.packages>=1);
 const babylon=report.results.find(result=>result.name==='babylonjs');
 assert.ok(babylon,'the admitted dependency is validated');
 assert.equal(babylon.licence,'Apache-2.0');
 assert.equal(babylon.compatibilityClass,'compatible');
 assert.equal(report.summary.incompatiblePendingReview,0);
 assert.match(report.note,/not a legal determination/);
 assert.ok(report.findings.some(finding=>/remains open until a legal owner/.test(finding)));
});

test('copyleft and unknown expressions are reported incompatible-pending-review',()=>{
 // The policy layer decides; the report layer only classifies its verdicts.
 assert.equal(evaluateLicenceExpression('GPL-3.0-only').verdict,'review');
 assert.equal(evaluateLicenceExpression(undefined).verdict,'review');
 assert.equal(evaluateLicenceExpression('MIT').verdict,'permitted');
});

test('a second run with the same lockfile reproduces the same bytes',()=>{
 assert.equal(reportBytes(),reportBytes());
 assert.deepEqual(JSON.parse(reportBytes()),JSON.parse(reportBytes()));
});

test('the committed compatibility report matches a fresh run',()=>{
 assert.ok(existsSync(REPORT_ARTEFACT),'the compatibility report artefact must be committed');
 assert.equal(readFileSync(REPORT_ARTEFACT,'utf8'),reportBytes());
});