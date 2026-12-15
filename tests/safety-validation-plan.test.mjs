// SPDX-License-Identifier: Apache-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createSafetyProject,addSafetyRecord,serializeSafetyProject,MAX_SAFETY_BYTES} from '../lab/safety-project.mjs';
import {buildSafetyValidationPlan} from '../tools/safety-validation-plan.mjs';

function fixture(){
 let p=createSafetyProject({projectId:'SAF-DEMO',title:'Offline planning',scope:'Synthetic only',vehicleProjectSha256:'a'.repeat(64)});
 p=addSafetyRecord(p,'items',{id:'ITEM-1',name:'Fixture',function:'Display',boundary:'Virtual',assumptions:'Synthetic'},p.revision);
 p=addSafetyRecord(p,'hazards',{id:'HAZ-1',itemId:'ITEM-1',description:'Incorrect display',operatingSituation:'Simulation',consequence:'Misleading indication',assessment:null},p.revision);
 for(const id of ['GOAL-B','GOAL-A'])p=addSafetyRecord(p,'goals',{id,statement:'Inspect display',hazardIds:['HAZ-1'],requirementIds:[],architectureRefs:[],evidenceRefs:[]},p.revision);
 const source=serializeSafetyProject(p);
 const plan={schema:'zarc-studio.safety-validation-plan/1',projectId:p.projectId,safetyRevision:p.revision,safetyProjectSha256:createHash('sha256').update(source).digest('hex'),entries:[{id:'PLAN-1',goalId:'GOAL-A',method:'SYNTHETIC_TEST',objective:'Inspect declared offline fixture',expectedObservation:'Record observed result for review',plannedEvidenceRef:'planned:fixture'}]};
 return {source,plan};
}
const run=(source,plan)=>buildSafetyValidationPlan(source,JSON.stringify(plan));
test('SAF-017 exact project binding, deterministic coverage and planned-only state',()=>{
 const {source,plan}=fixture(),before=JSON.stringify(plan),out=run(source,plan);
 assert.deepEqual(out,run(source,plan));
 assert.deepEqual(out.goalsWithoutPlan,['GOAL-B']);
 assert.equal(out.entries[0].execution,'NOT RUN');
 assert.equal(out.acceptance,'NOT RUN');
 assert.equal(out.review,'INDEPENDENT REVIEW REQUIRED');
 assert.equal(JSON.stringify(plan),before);
 assert.deepEqual(run(source,{...plan,entries:[]}).goalsWithoutPlan,['GOAL-A','GOAL-B']);
});
test('SAF-017 refuses stale bytes, mismatched revision, invalid links, duplicate IDs and verdict injection',()=>{
 const {source,plan}=fixture(),e=plan.entries[0];
 for(const p of [{...plan,safetyRevision:0},{...plan,safetyProjectSha256:'b'.repeat(64)},{...plan,entries:[e,e]},{...plan,entries:[{...e,goalId:'MISSING'}]},{...plan,entries:[{...e,execution:'PASSED'}]},{...plan,entries:[{...e,method:'PHYSICAL'}]}])assert.throws(()=>run(source,p),/Safety validation plan/);
 assert.throws(()=>run(source+' ',plan),/stale or mismatched/);
 assert.throws(()=>buildSafetyValidationPlan(source,' '.repeat(MAX_SAFETY_BYTES+1)),/oversized input/);
});
