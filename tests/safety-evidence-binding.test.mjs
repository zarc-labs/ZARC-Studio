// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* Safety goal evidence-reference binding against project-retained evidence
   metadata under one project identity. Synthetic declarations only; no
   artifact, execution or safety verdict is asserted anywhere. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createSafetyProject,addSafetyRecord,safetyEvidenceBinding,validateSafetyProject} from '../lab/safety-project.mjs';

const sha=v=>v.repeat(64);
const identity={projectId:'SAF-PRJ',projectSha256:sha('a')};
const config={projectId:'SAF-DEMO',title:'Synthetic project',scope:'Offline example only',vehicleProjectSha256:sha('a')};
const item={id:'ITEM-1',name:'Example',function:'Display state',boundary:'Virtual model',assumptions:'Synthetic input'};
const hazard={id:'HAZ-1',itemId:'ITEM-1',description:'Incorrect state',operatingSituation:'Simulated operation',consequence:'Misleading indication',assessment:null};
const goal=over=>({id:'GOAL-1',statement:'Show state correctly',hazardIds:['HAZ-1'],requirementIds:['PRQ-STATE'],architectureRefs:['component:demo'],evidenceRefs:[],...over});
const reference=over=>({id:'ref-1',kind:'LOCAL_SYNTHETIC_RUN',sha256:sha('b'),bytes:64,configurationSha256:sha('a'),...over});

const withGoal=refs=>{
 let p=addSafetyRecord(createSafetyProject(config),'items',item,0);
 p=addSafetyRecord(p,'hazards',hazard,p.revision);
 return addSafetyRecord(p,'goals',goal({evidenceRefs:refs}),p.revision);
};

test('declared evidence references resolve against retained metadata under one identity',()=>{
 const p=withGoal([sha('b'),'ref-1','missing-ref']);
 const report=safetyEvidenceBinding(p,[reference()],identity);
 assert.equal(report.schema,'zarc-studio.safety-evidence-binding/1');
 assert.equal(report.projectId,'SAF-DEMO');
 assert.equal(report.projectRevision,p.revision);
 const [g]=report.goals;
 assert.deepEqual(g.evidenceLinks,[
  {ref:sha('b'),state:'RESOLVED_IDENTITY_BOUND'},
  {ref:'ref-1',state:'RESOLVED_IDENTITY_BOUND'},
  {ref:'missing-ref',state:'UNRESOLVED'}
 ]);
 assert.ok(g.gaps.includes('EVIDENCE_REFERENCE_UNRESOLVED'));
 assert.deepEqual(report.counts,{goals:1,goalsWithoutEvidence:0,resolvedIdentityBound:2,resolvedForeignIdentity:0,unresolved:1});
 assert.equal(report.review,'INDEPENDENT REVIEW REQUIRED');
 assert.equal(report.acceptance,'NOT RUN');
 assert.equal(report.classification,'USER-DECLARED LINKS ONLY');
});
test('foreign identity, empty links and duplicate references stay explicit',()=>{
 const foreign=safetyEvidenceBinding(withGoal([sha('b')]),[reference({configurationSha256:sha('c')})],identity);
 assert.deepEqual(foreign.goals[0].evidenceLinks,[{ref:sha('b'),state:'RESOLVED_FOREIGN_IDENTITY'}]);
 assert.ok(foreign.goals[0].gaps.includes('EVIDENCE_REFERENCE_FOREIGN_IDENTITY'));
 assert.equal(foreign.counts.resolvedForeignIdentity,1);
 const empty=safetyEvidenceBinding(withGoal([]),[],identity);
 assert.ok(empty.goals[0].gaps.includes('EVIDENCE_LINK_MISSING'));
 assert.equal(empty.counts.goalsWithoutEvidence,1);
 assert.throws(()=>safetyEvidenceBinding(withGoal([sha('b')]),[reference(),reference({sha256:sha('d')})],identity),/duplicate retained evidence reference/);
 assert.throws(()=>safetyEvidenceBinding(withGoal([sha('b')]),[reference({id:'ref-1'}),reference({id:'ref-1',sha256:sha('d')})],identity),/duplicate retained evidence reference identity/);
});
test('invalid identity and malformed references are rejected without mutation',()=>{
 const p=withGoal([sha('b')]),before=JSON.stringify(p);
 assert.throws(()=>safetyEvidenceBinding(p,[],{projectId:'',projectSha256:sha('a')}),/invalid project identity/);
 assert.throws(()=>safetyEvidenceBinding(p,[],{projectId:'SAF-PRJ'}),/invalid project identity/);
 assert.throws(()=>safetyEvidenceBinding(p,[reference()],{projectId:'SAF-PRJ',projectSha256:sha('e')}),/project identity differs/);
 assert.throws(()=>safetyEvidenceBinding(p,[{sha256:sha('b')}],identity),/invalid retained evidence reference/);
 assert.throws(()=>safetyEvidenceBinding(p,[reference({configurationSha256:'nope'})],identity),/invalid retained evidence reference/);
 assert.throws(()=>safetyEvidenceBinding(p,[],identity)&&safetyEvidenceBinding({...p,revision:-1},[],identity),/invalid configuration/);
 assert.equal(JSON.stringify(p),before);
 assert.equal(validateSafetyProject(p).revision,p.revision);
});
test('binding is deterministic, ordered and does not accept evidence',()=>{
 const refs=[sha('b'),sha('c')];
 let p=createSafetyProject(config);
 p=addSafetyRecord(p,'items',item,p.revision);
 p=addSafetyRecord(p,'hazards',hazard,p.revision);
 p=addSafetyRecord(p,'goals',goal({id:'GOAL-2',statement:'Second goal',evidenceRefs:refs}),p.revision);
 p=addSafetyRecord(p,'goals',goal({id:'GOAL-1',statement:'First goal',evidenceRefs:[refs[1]]}),p.revision);
 const report=safetyEvidenceBinding(p,[reference({id:'ref-b',sha256:sha('b')}),reference({id:'ref-c',sha256:sha('c'),kind:'INSPECTED_REGRESSION_REVIEW'})],identity);
 assert.deepEqual(report.goals.map(g=>g.id),['GOAL-1','GOAL-2']);
 assert.deepEqual(report, safetyEvidenceBinding(p,[reference({id:'ref-b',sha256:sha('b')}),reference({id:'ref-c',sha256:sha('c'),kind:'INSPECTED_REGRESSION_REVIEW'})],identity));
 assert.ok(report.goals.every(g=>g.evidenceLinks.every(l=>l.state!=='ACCEPTED')));
 assert.ok(!JSON.stringify(report).includes('ACCEPTED'));
});