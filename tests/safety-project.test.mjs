// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {createSafetyProject,validateSafetyProject,parseSafetyProject,serializeSafetyProject,addSafetyRecord,safetyProjectReport,editSafetyRecords,parseSafetyEdits,haraReviewReport,safetyChangeImpact,MAX_SAFETY_EDITS,MAX_SAFETY_BYTES} from '../lab/safety-project.mjs';
const config={projectId:'SAF-DEMO',title:'Synthetic project',scope:'Offline example only',vehicleProjectSha256:'a'.repeat(64)};
const item={id:'ITEM-1',name:'Example',function:'Display state',boundary:'Virtual model',assumptions:'Synthetic input'};
const hazard={id:'HAZ-1',itemId:item.id,description:'Incorrect state',operatingSituation:'Simulated operation',consequence:'Misleading indication',assessment:null};
const goal={id:'GOAL-1',statement:'Show state correctly',hazardIds:[hazard.id],requirementIds:['PRQ-STATE'],architectureRefs:['component:demo'],evidenceRefs:[]};
const fresh=()=>createSafetyProject(config);
const add=(p,k,r)=>addSafetyRecord(p,k,r,p.revision);
test('SAF-001 configuration is exact, detached and round trips',()=>{
 const p=fresh();assert.deepEqual(parseSafetyProject(serializeSafetyProject(p)),p);
 assert.equal(p.revision,0);assert.equal(p.items.length,0);
 assert.throws(()=>validateSafetyProject({...p,approved:true}),/invalid configuration/);
 assert.throws(()=>createSafetyProject({...config,vehicleProjectSha256:'invalid'}),/invalid configuration/);
 assert.throws(()=>validateSafetyProject({...p,schema:'future'}),/unsupported schema/);
 const n=add(p,'items',item);assert.equal(n.revision,1);assert.equal(p.items.length,0);
 n.items[0].name='Changed';assert.equal(item.name,'Example');
});
test('SAF-002/003/006 candidate records, references and advisory gaps',()=>{
 let p=add(fresh(),'items',item);p=add(p,'hazards',hazard);
 assert.deepEqual(safetyProjectReport(p).hazardsWithoutGoal,['HAZ-1']);
 p=add(p,'goals',goal);
 const report=safetyProjectReport(p);
 assert.deepEqual(report.unassessedHazards,['HAZ-1']);assert.deepEqual(report.hazardsWithoutGoal,[]);
 assert.deepEqual(report.goalsWithoutEvidence,['GOAL-1']);
 assert.equal(report.acceptance,'NOT RUN');assert.equal(report.review,'INDEPENDENT REVIEW REQUIRED');
 assert.equal(report.classification,'USER-PROPOSED ONLY');
 assert.deepEqual(safetyProjectReport(p),report);
 assert.equal(safetyProjectReport(p,{vehicleProjectSha256:config.vehicleProjectSha256}).vehicleIdentityCheck,'DIGEST MATCH');
 assert.equal(safetyProjectReport(p,{vehicleProjectSha256:'b'.repeat(64)}).vehicleIdentityCheck,'DIGEST MISMATCH');
});
test('negative and boundary cases cannot insert invalid, duplicate, stale or official records',()=>{
 const p=add(fresh(),'items',item);
 assert.throws(()=>add(p,'items',item),/duplicate/);
 assert.throws(()=>addSafetyRecord(p,'hazards',hazard,0),/stale/);
 assert.throws(()=>add(fresh(),'hazards',hazard),/item reference/);
 assert.throws(()=>add(p,'goals',goal),/unresolved hazard/);
 assert.throws(()=>add(p,'hazards',{...hazard,assessment:{severity:'S4'}}),/assessment/);
 const q=add(p,'hazards',hazard);
 assert.throws(()=>add(q,'goals',{...goal,requirementIds:['ZARC-TEST']}),/project requirement/);
 assert.throws(()=>add(q,'goals',{...goal,approved:true}),/invalid safety goal/);
 assert.throws(()=>parseSafetyProject(' '.repeat(MAX_SAFETY_BYTES+1)),/byte limit/);
 assert.throws(()=>parseSafetyProject('é'.repeat(MAX_SAFETY_BYTES/2+1)),/byte limit/);
 assert.throws(()=>validateSafetyProject({...p,title:'x'.repeat(129)}),/invalid configuration/);
 assert.throws(()=>addSafetyRecord({...p,revision:Number.MAX_SAFE_INTEGER},'hazards',hazard,Number.MAX_SAFE_INTEGER),/exhausted/);
});
test('CLI validates fixture and reports real vehicle digest mismatch without approval',()=>{
 const run=(...args)=>spawnSync(process.execPath,['tools/safety-project.mjs',...args],{encoding:'utf8'});
 const good=run('examples/safety-project.json');assert.equal(good.status,0,good.stderr);
 const report=JSON.parse(good.stdout);assert.equal(report.vehicleIdentityCheck,'NOT CHECKED');
 const checked=run('examples/safety-project.json','examples/lab-project.json');
 const expected=createHash('sha256').update(readFileSync('examples/lab-project.json')).digest('hex');
 assert.equal(JSON.parse(checked.stdout).vehicleIdentityCheck,expected===report.vehicleProjectSha256?'DIGEST MATCH':'DIGEST MISMATCH');
 assert.equal(checked.status,expected===report.vehicleProjectSha256?0:2);
 const bad=run('examples/lab-project.json');assert.equal(bad.status,1);
});

test('SAF-002/003/006 atomic record lifecycle and detached results',()=>{
 const p=fresh(),ops=[
  {action:'add',collection:'goals',id:goal.id,record:goal},
  {action:'add',collection:'hazards',id:hazard.id,record:hazard},
  {action:'add',collection:'items',id:item.id,record:item}
 ];
 const n=editSafetyRecords(p,0,ops);assert.equal(n.revision,1);assert.equal(p.items.length,0);
 const assessment={severity:'S2',exposure:'E3',controllability:'C2',rationale:'Synthetic advisory example',proposedClassification:'ASIL-B'};
 const edited=editSafetyRecords(n,1,[
  {action:'replace',collection:'items',id:item.id,record:{...item,name:'Revised item'}},
  {action:'replace',collection:'hazards',id:hazard.id,record:{...hazard,assessment}},
  {action:'replace',collection:'goals',id:goal.id,record:{...goal,evidenceRefs:['synthetic:reference']}}
 ]);
 assert.equal(edited.items[0].name,'Revised item');assert.equal(n.items[0].name,item.name);
 assert.deepEqual(safetyProjectReport(edited).unassessedHazards,[]);
 assert.equal(safetyProjectReport(edited).acceptance,'NOT RUN');
 assert.deepEqual(safetyProjectReport(edited).goalsWithoutEvidence,[]);
 const cleared=editSafetyRecords(edited,2,ops.map(({collection,id})=>({action:'remove',collection,id})));
 assert.deepEqual([cleared.items.length,cleared.hazards.length,cleared.goals.length,cleared.revision],[0,0,0,3]);
});
test('SAF-002/003/006 reject stale, dangling, invalid and over-budget edits atomically',()=>{
 let p=add(fresh(),'items',item);p=add(p,'hazards',hazard);p=add(p,'goals',goal);
 const before=serializeSafetyProject(p),rm={action:'remove',collection:'items',id:item.id};
 assert.throws(()=>editSafetyRecords(p,2,[rm]),/stale/);
 assert.throws(()=>editSafetyRecords(p,3,[rm]),/item reference/);
 assert.throws(()=>editSafetyRecords(p,3,[{action:'remove',collection:'hazards',id:hazard.id}]),/unresolved hazard/);
 const rep={action:'replace',collection:'items',id:item.id,record:item};
 assert.throws(()=>editSafetyRecords(p,3,[rep,rep]),/duplicate edit target/);
 assert.throws(()=>editSafetyRecords(p,3,[{...rep,record:{...item,id:'ITEM-2'}}]),/ID mismatch/);
 assert.throws(()=>editSafetyRecords(p,3,[{...rep,approval:true}]),/edit fields/);
 assert.throws(()=>editSafetyRecords(p,3,[{...rep,record:{...item,name:'x'.repeat(129)}}]),/item definition/);
 assert.throws(()=>editSafetyRecords(p,3,[{...rep,action:'add'}]),/already exists/);
 assert.throws(()=>editSafetyRecords(p,3,[{...rm,id:'MISSING'}]),/not found/);
 assert.throws(()=>editSafetyRecords(p,3,[]),/edit count/);
 assert.throws(()=>editSafetyRecords(p,3,Array(MAX_SAFETY_EDITS+1).fill(rep)),/edit count/);
 assert.throws(()=>editSafetyRecords({...p,revision:Number.MAX_SAFE_INTEGER},Number.MAX_SAFE_INTEGER,[rep]),/exhausted/);
 assert.equal(serializeSafetyProject(p),before);
 const full=Array.from({length:MAX_SAFETY_EDITS},(_,i)=>({action:'add',collection:'items',id:'ITEM-'+i,record:{...item,id:'ITEM-'+i}}));
 assert.equal(editSafetyRecords(fresh(),0,full).items.length,MAX_SAFETY_EDITS);
 assert.throws(()=>parseSafetyEdits(JSON.stringify({schema:'zarc-studio.safety-edits/1',expectedRevision:0,operations:[],approved:true})),/edit document/);
 assert.throws(()=>parseSafetyEdits(' '.repeat(MAX_SAFETY_BYTES+1)),/byte limit/);
});
test('offline edit CLI produces new configuration on stdout, never writes input',()=>{
 const input='examples/safety-project.json',original=readFileSync(input,'utf8'),p=parseSafetyProject(original);
 const run=spawnSync(process.execPath,['tools/safety-project.mjs','edit',input,'examples/safety-edits.json'],{encoding:'utf8'});
 assert.equal(run.status,0,run.stderr);
 const n=parseSafetyProject(run.stdout);assert.equal(n.revision,p.revision+1);
 assert.equal(n.items.find(x=>x.id==='ITEM-EDIT').name,'Synthetic added item');
 assert.equal(readFileSync(input,'utf8'),original);
 const bad=spawnSync(process.execPath,['tools/safety-project.mjs','edit',input,input],{encoding:'utf8'});
 assert.equal(bad.status,1);assert.equal(bad.stdout,'');
});

test('SAF-004/005/009/010/026 deterministic HARA review queue resolves supplied requirements without claiming approval',()=>{
 let p=add(fresh(),'items',item);p=add(p,'items',{...item,id:'ITEM-EMPTY'});p=add(p,'hazards',hazard);
 p=add(p,'hazards',{...hazard,id:'HAZ-2',assessment:{severity:'S2',exposure:'E3',controllability:'C2',rationale:'Synthetic',proposedClassification:null}});
 p=add(p,'goals',{...goal,requirementIds:['PRQ-STATE','PRQ-MISSING']});
 const draft=JSON.stringify({schema:'studio.project-requirements/1',revision:0,state:'DRAFT',records:[{id:'PRQ-STATE',kind:'software',statement:'Synthetic indication',acceptance:'Synthetic check',parent:null,links:[{kind:'allocation',target:'component:demo'}]}],comments:[],history:[],review:null});
 const report=haraReviewReport(p,draft);
 assert.deepEqual(report, haraReviewReport(p,draft));
 assert.deepEqual(report.items.find(x=>x.id==='ITEM-EMPTY').gaps,['HAZARD_IDENTIFICATION_MISSING']);
 assert.deepEqual(report.hazards[0].gaps,['ASSESSMENT_MISSING']);
 assert.deepEqual(report.hazards[1].gaps,['CLASSIFICATION_NOT_PROPOSED','GOAL_MISSING']);
 assert.deepEqual(report.goals[0].requirementLinks,[{id:'PRQ-MISSING',state:'MISSING_IN_SUPPLIED_DRAFT',allocations:[]},{id:'PRQ-STATE',state:'PRESENT_IN_SUPPLIED_DRAFT',allocations:['component:demo']}]);
 assert.ok(report.goals[0].gaps.includes('REQUIREMENT_REFERENCE_UNRESOLVED'));
 assert.equal(report.openRecords,4);
 assert.equal(report.acceptance,'NOT RUN');assert.equal(report.review,'INDEPENDENT REVIEW REQUIRED');
 assert.equal(haraReviewReport(p).goals[0].requirementLinks[0].state,'NOT_CHECKED');
 assert.equal(haraReviewReport(fresh()).openRecords,0);
 assert.equal(haraReviewReport(fresh()).acceptance,'NOT RUN');
});
test('HARA review refuses invalid, excessive and forged input and preserves original project',()=>{
 const p=add(fresh(),'items',item),before=serializeSafetyProject(p);
 assert.throws(()=>haraReviewReport(p,'{}'),/Invalid project draft/);
 assert.throws(()=>haraReviewReport(p,'é'.repeat(500001)),/byte limit/);
 assert.throws(()=>haraReviewReport({...p,approved:true}),/invalid configuration/);
 assert.equal(serializeSafetyProject(p),before);
});
test('HARA CLI reports offline review and refuses directories and malformed requirements',()=>{
 const run=(...args)=>spawnSync(process.execPath,['tools/safety-project.mjs',...args],{encoding:'utf8'});
 const good=run('hara','examples/safety-project.json');assert.equal(good.status,0,good.stderr);
 assert.equal(JSON.parse(good.stdout).schema,'zarc-studio.hara-review/1');
 assert.equal(JSON.parse(good.stdout).acceptance,'NOT RUN');
 assert.equal(run('hara','examples/safety-project.json','examples/safety-project.json').status,1);
 assert.equal(run('hara','examples').status,1);
});

test('HARA report bounds repeated allocation expansion before producing a report',()=>{
 let p=add(fresh(),'items',item);p=add(p,'hazards',hazard);p=add(p,'goals',goal);p=add(p,'goals',{...goal,id:'GOAL-2'});
 const links=Array.from({length:1000},(_,i)=>({kind:'allocation',target:String(i).padStart(4,'0')+'x'.repeat(508)}));
 const draft=JSON.stringify({schema:'studio.project-requirements/1',revision:0,state:'DRAFT',records:[{id:'PRQ-STATE',kind:'software',statement:'Synthetic',acceptance:'Synthetic check',parent:null,links}],comments:[],history:[],review:null});
 assert.ok(Buffer.byteLength(draft)<MAX_SAFETY_BYTES);
 assert.throws(()=>haraReviewReport(p,draft),/review output byte limit/);
});


test('SAF-021 offline declared impact follows old and new item, hazard and goal links',()=>{
 let p=add(fresh(),'items',item);p=add(p,'items',{...item,id:'ITEM-2'});
 p=add(p,'hazards',hazard);p=add(p,'goals',goal);
 const q=editSafetyRecords(p,p.revision,[
  {action:'replace',collection:'items',id:item.id,record:{...item,name:'Revised item'}},
  {action:'replace',collection:'hazards',id:hazard.id,record:{...hazard,itemId:'ITEM-2'}},
  {action:'replace',collection:'goals',id:goal.id,record:{...goal,requirementIds:['PRQ-NEW']}}
 ]);
 const snapshot=serializeSafetyProject(p),report=safetyChangeImpact(p,q);
 assert.deepEqual(report.changes.items.modified,['ITEM-1']);
 assert.deepEqual(report.affected,{items:['ITEM-1'],hazards:['HAZ-1'],goals:['GOAL-1']});
 assert.deepEqual(report.declaredLinks.requirementIds,['PRQ-NEW','PRQ-STATE']);
 assert.deepEqual(safetyChangeImpact(p,q),report);
 assert.equal(serializeSafetyProject(p),snapshot);
 assert.equal(report.acceptance,'NOT RUN');
 const r=editSafetyRecords(p,p.revision,[{action:'remove',collection:'goals',id:goal.id}]);
 assert.deepEqual(safetyChangeImpact(p,r).changes.goals.removed,['GOAL-1']);
 assert.deepEqual(safetyChangeImpact(p,r).declaredLinks.requirementIds,['PRQ-STATE']);
});
test('SAF-021 unchanged declarations, changed binding and refused comparisons',()=>{
 let p=add(fresh(),'items',item);p=add(p,'hazards',hazard);p=add(p,'goals',goal);
 const next={...p,revision:p.revision+1};
 assert.deepEqual(safetyChangeImpact(p,next).affected,{items:[],hazards:[],goals:[]});
 assert.deepEqual(safetyChangeImpact(p,{...next,vehicleProjectSha256:'b'.repeat(64)}).affected,{items:['ITEM-1'],hazards:['HAZ-1'],goals:['GOAL-1']});
 assert.throws(()=>safetyChangeImpact(p,p),/newer revision/);
 assert.throws(()=>safetyChangeImpact(p,{...next,projectId:'OTHER'}),/same project/);
 assert.throws(()=>safetyChangeImpact(p,{...next,approved:true}),/invalid configuration/);
});
