// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {createAssessmentRegister,internalAssessmentRecord,recordBytes,ASSESSMENT_SCHEMA,ASSESSMENT_ARTEFACT,OWNER_DECISION} from '../tools/internal-assessment.mjs';

const REQUESTER={subject:'qa-requester',role:'requester'};
const ADMIN={subject:'qa-administrator',role:'administrator'};
const ASSESSOR={subject:'internal-assessor-wave',role:'internal-assessor'};
const VIEWER={subject:'qa-viewer',role:'viewer'};

test('the framework is internal: no external assessor and the owner decision is recorded',()=>{
 const register=createAssessmentRegister();
 assert.equal(register.externalAssessorEngaged,false);
 assert.deepEqual([...register.classifications],['INTERNAL']);
 assert.equal(OWNER_DECISION.decision,5);
 assert.match(OWNER_DECISION.source,/owner-decisions-2026-12-17/);
 assert.match(OWNER_DECISION.statement,/NOT engaged/);
});

test('the request, intake and record lifecycle runs with role gates',()=>{
 const register=createAssessmentRegister();
 assert.equal(register.request(VIEWER,{assessmentId:'a-1',subject:'surface review',requestedAt:'2026-12-17T00:00:00.000Z'}).ok,false);
 assert.equal(register.request(REQUESTER,{assessmentId:'a-1',subject:'surface review',requestedAt:'2026-12-17T00:00:00.000Z'}).ok,true);
 assert.equal(register.request(REQUESTER,{assessmentId:'a-1',subject:'again',requestedAt:'2026-12-17T00:00:00.000Z'}).code,'REQUEST_REFUSED');
 assert.equal(register.record(ASSESSOR,{assessmentId:'a-1',result:'x',recordedAt:'2026-12-17T00:00:01.000Z',verdict:'PASS'}).code,'RECORD_REFUSED');
 assert.equal(register.intake(ADMIN,{assessmentId:'a-1',intakeAt:'2026-12-17T00:00:01.000Z',assignedTo:'internal-assessor-wave'}).ok,true);
 const recorded=register.record(ASSESSOR,{assessmentId:'a-1',result:'all wave surfaces executed',recordedAt:'2026-12-17T00:00:02.000Z',verdict:'PASS'});
 assert.equal(recorded.ok,true);
 assert.equal(recorded.classification,'INTERNAL');
 const assessment=register.get('a-1');
 assert.equal(assessment.state,'RECORDED');
 assert.equal(assessment.classification,'INTERNAL');
 assert.equal(assessment.ownerDecision,OWNER_DECISION);
});

test('negative results are recorded verbatim like any other result',()=>{
 const register=createAssessmentRegister();
 register.request(REQUESTER,{assessmentId:'a-2',subject:'negative check',requestedAt:'2026-12-17T00:00:00.000Z'});
 register.intake(ADMIN,{assessmentId:'a-2',intakeAt:'2026-12-17T00:00:00.500Z',assignedTo:'internal-assessor-wave'});
 const recorded=register.record(ASSESSOR,{assessmentId:'a-2',result:'the check failed: no qualification is claimed',recordedAt:'2026-12-17T00:00:01.000Z',verdict:'FAIL'});
 assert.equal(recorded.ok,true);
 assert.equal(register.get('a-2').result.result,'the check failed: no qualification is claimed');
 // Blank results and illegal verdicts are refused.
 assert.equal(register.record(ASSESSOR,{assessmentId:'a-2',result:'  ',recordedAt:'2026-12-17T00:00:01.000Z',verdict:'PASS'}).code,'RECORD_REFUSED');
});

test('the recorded artefact is deterministic and carries the INTERNAL label',()=>{
 const record=internalAssessmentRecord();
 assert.equal(record.classification,'INTERNAL');
 assert.equal(record.externalAssessorEngaged,false);
 assert.equal(record.assessment.state,'RECORDED');
 assert.equal(recordBytes(),recordBytes());
 assert.deepEqual(JSON.parse(recordBytes()),JSON.parse(recordBytes()));
 assert.equal(record.refusalLog.length,0);
});

test('the committed internal assessment record matches a fresh run',()=>{
 assert.ok(existsSync(ASSESSMENT_ARTEFACT),'the assessment record artefact must be committed');
 assert.equal(readFileSync(ASSESSMENT_ARTEFACT,'utf8'),recordBytes());
 assert.match(JSON.parse(readFileSync(ASSESSMENT_ARTEFACT,'utf8')).schema??ASSESSMENT_SCHEMA,/internal-assessment/);
});