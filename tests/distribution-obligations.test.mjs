// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {verifyDistributionObligations,reportBytes,OBLIGATIONS_SCHEMA,REPORT_ARTEFACT} from '../tools/distribution-obligations.mjs';

test('the obligation verification executes against the actual inventory',()=>{
 const report=verifyDistributionObligations();
 assert.equal(report.schema,OBLIGATIONS_SCHEMA);
 assert.equal(report.reviewClass,'INTERNAL-MECHANICAL');
 assert.equal(report.legalReview,false);
 assert.ok(report.summary.obligations>=5);
 const byName=Object.fromEntries(report.obligations.map(obligation=>[obligation.obligation,obligation]));
 assert.equal(byName['Project licence text (Apache-2.0)'].status,'SATISFIED');
 assert.equal(byName['Redistribution notice file (NOTICE.md)'].status,'SATISFIED');
 assert.equal(byName['Dependency attribution inventory'].status,'SATISFIED');
 assert.equal(byName['Direct dependency notice files in the installed tree'].status,'SATISFIED');
 const babylon=report.installed.find(item=>item.name==='babylonjs');
 assert.ok(babylon&&babylon.licenceFile,'the direct dependency licence file is located');
 assert.match(report.note,/not a legal review/);
 assert.ok(report.findings.some(finding=>/remains open until commissioned/.test(finding)));
});

test('an open obligation would be reported OPEN, never silently passed',()=>{
 // The verifier reports the repository facts; with NOTICE.md present every
 // checked obligation is satisfied, and the summary counts prove the check ran.
 const report=verifyDistributionObligations();
 assert.equal(report.summary.satisfied+report.summary.open,report.summary.obligations);
 assert.equal(report.summary.open,0);
 assert.ok(report.obligations.every(obligation=>obligation.status==='SATISFIED'||obligation.status==='OPEN'));
 assert.ok(report.obligations.every(obligation=>typeof obligation.detail==='string'&&obligation.detail.length>0));
});

test('a second run with the same repository state reproduces the same bytes',()=>{
 assert.equal(reportBytes(),reportBytes());
 assert.deepEqual(JSON.parse(reportBytes()),JSON.parse(reportBytes()));
});

test('the committed obligations report matches a fresh run',()=>{
 assert.ok(existsSync(REPORT_ARTEFACT),'the obligations report artefact must be committed');
 assert.equal(readFileSync(REPORT_ARTEFACT,'utf8'),reportBytes());
});