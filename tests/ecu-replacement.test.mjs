// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {Project,template,availability} from '../lab/domain.mjs';
import {createGenesisProject} from '../lab/project.mjs';
import {replacementTypes,planEcuReplacement,DEMOS,FLAGSHIP,planDemoReplacement,demoTarget,runDemoReference,compareDemoRuns,demoReplacementEvidence,compareDemoContracts,demoConsumerContracts,demoSupplierContracts,genesisTraceReferences} from '../studio/ecu-replacement.mjs';
const packageFixture=(id='example.controller',cpu=40)=>({apiVersion:1,id,version:'1.0.0',permissions:[],dependencies:[],capabilities:['signal-definitions'],signals:[],ecuTypes:[{id:'controller',name:'Declared controller',cpu,cost:500}]});
test('replacement preserves logical identity, position, availability, services and links',()=>{
 const p=new Project();p.install(packageFixture());const before=p.snapshot();
 const type=replacementTypes(before)[1],plan=planEcuReplacement(before,'ecu-0',type.id);
 assert.deepEqual(p.snapshot(),before);assert.deepEqual(plan.candidate.services,before.services);assert.deepEqual(plan.candidate.links,before.links);
 assert.deepEqual(availability(plan.candidate),availability(before));
 const e=plan.candidate.ecus[0];assert.equal(e.id,before.ecus[0].id);assert.deepEqual(e.xyz,before.ecus[0].xyz);assert.equal(e.cpu,40);assert.equal(e.cost,500);assert.equal(e.name,'Declared controller');assert.equal(plan.summary.source,'example.controller @ 1.0.0 / controller');
 p.load(plan.candidate);assert.equal(p.snapshot().ecus[0].cpu,40);assert.equal(p.undo(),true);assert.deepEqual(p.snapshot(),before);assert.equal(p.redo(),true);assert.deepEqual(p.snapshot(),plan.candidate);
});
test('insufficient replacement capacity is refused without state mutation',()=>{
 const p=new Project();p.install(packageFixture('example.small',0));const before=p.snapshot();
 assert.throws(()=>planEcuReplacement(before,'ecu-0',replacementTypes(before)[1].id),/CPU budget exceeded/);
 assert.deepEqual(p.snapshot(),before);
});
test('type identities are namespaced and cannot outlive the installed declaration',()=>{
 const p=new Project();p.install(packageFixture('example.one'));p.install(packageFixture('example.two'));const before=p.snapshot(),types=replacementTypes(before);
 assert.equal(new Set(types.map(t=>t.id)).size,3);
 p.uninstall('example.one');assert.throws(()=>planEcuReplacement(p.snapshot(),'ecu-0',types[1].id),/Unknown or no longer installed/);
 assert.throws(()=>planEcuReplacement(before,'not-an-ecu','reference'),/Unknown logical ECU/);
 assert.throws(()=>planEcuReplacement(before,'ecu-0','invented'),/Unknown or no longer installed/);
});
test('replacing a disabled ECU does not restore it or invent capabilities',()=>{
 const p=new Project();p.remove('ecu-1');const before=p.snapshot(),plan=planEcuReplacement(before,'ecu-1','reference');
 assert.equal(plan.candidate.ecus[1].enabled,false);assert.deepEqual(plan.candidate.ecus[1].capabilities,before.ecus[1].capabilities);assert.deepEqual(availability(plan.candidate),availability(before));assert.equal(plan.summary.enabled,false);
});
test('candidate and type results are detached from source configuration',()=>{
 const before=template();const plan=planEcuReplacement(before,'ecu-0','reference');plan.candidate.ecus[0].xyz[0]=10;plan.candidate.services[0].requires.push('fixture');assert.notEqual(before.ecus[0].xyz[0],10);assert.deepEqual(before.services[0].requires,[]);
 const types=replacementTypes(before);types[0].cpu=0;assert.equal(replacementTypes(before)[0].cpu,20);
});

test('guided catalog covers 25 demonstrations and the flagship has 20 steps',()=>{
 assert.equal(DEMOS.length,25);
 assert.equal(new Set(DEMOS.map(d=>d.id)).size,25);
 assert.equal(FLAGSHIP.length,20);
 assert.equal(FLAGSHIP[16].page,'requirements');
 assert.equal(FLAGSHIP[16].control,'loadTrace');
 for(const d of DEMOS)if(d.id!=='05')assert.ok(d.routes.length>=3&&d.scope);
});
test('demonstration replacement rejects insufficient capacity and preserves the source',()=>{
 const p=template(),original=JSON.stringify(p);
 assert.throws(()=>planDemoReplacement(p,'insufficient'),/CPU budget exceeded/);
 const plan=planDemoReplacement(p,'alternate');
 assert.equal(plan.summary.newName,'Delta virtual controller');
 assert.equal(JSON.stringify(p),original);
});
test('demonstration reference runs are deterministic across the virtual replacement',()=>{
 const p=template(),plan=planDemoReplacement(p,'alternate');
 const before=runDemoReference(p),after=runDemoReference(plan.candidate);
 assert.equal(before.steps,50);
 assert.ok(before.validSamples>0);
 assert.equal(compareDemoRuns(before,after).match,true);
});

test('all demonstration routes point to real native workspaces and controls',()=>{
 const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
 assert.ok(html.includes('id="demoCenterOpen"'));
 for(const r of [...DEMOS.flatMap(d=>d.routes),...FLAGSHIP]){
  assert.ok(html.includes('data-page="'+r.page+'"'),r.page);
  assert.ok(html.includes('id="'+r.control+'"'),r.control);
 }
 assert.ok(DEMOS.every(d=>d.expected&&d.initial&&d.providers));
});

test('synthetic contract comparison rejects missing fields, changed semantics and narrowed ranges',()=>{
 const p=template(),target=demoTarget(p),required=demoConsumerContracts(p,target);
 const provided=demoSupplierContracts('alternate');
 assert.equal(compareDemoContracts(required,provided).compatible,true);
 const bad=structuredClone(provided);
 const field=bad.find(x=>x.signal===required[0].signal);
 field.unit='km/h';field.meaning='different';field.max=required[0].max-1;
 const result=compareDemoContracts(required,bad);
 assert.equal(result.compatible,false);
 assert.deepEqual(result.findings.map(x=>x.field),['meaning','unit','range']);
 assert.equal(compareDemoContracts(required,[]).compatible,false);
 const impact=demoReplacementEvidence(p,'alternate');
 assert.ok(impact.affectedServices.length>=required.length);
 assert.ok(impact.links.length>0);
});
test('reference comparison detects changed signal samples and refuses different inputs',()=>{
 const before=runDemoReference(template()),after=structuredClone(before);
 after.observations[0][0].quality='unavailable';
 assert.equal(compareDemoRuns(before,after).match,false);
 after.inputSequence[0].throttle=0;
 assert.throws(()=>compareDemoRuns(before,after),/Matching completed/);
});

test('guided controller exercises every route and the complete replacement journey',()=>{
 const source=readFileSync(new URL('../studio/app.mjs',import.meta.url),'utf8');
 const start=source.lastIndexOf("const root=document.getElementById('demoCenterOpen')");
 const end=source.indexOf('\n}\n// End guided demonstration center.',start);
 assert.ok(start>=0&&end>start);
 class Element{
  constructor(tag){this.tag=tag;this.children=[];this.listeners={};this.textContent='';this.value='';}
  append(...nodes){this.children.push(...nodes);}
  replaceChildren(...nodes){this.children=nodes;}
  setAttribute(){}
  addEventListener(k,f){this.listeners[k]=f;}
  showModal(){this.open=true;}
  close(){this.open=false;this.listeners.close?.();}
  focus(){}
  click(){this.onclick?.();}
 }
 const root=new Element('button'),body=new Element('body'),visits=[],reports=[];
 const document={body,activeElement:root,createElement:t=>new Element(t),getElementById:id=>id==='demoCenterOpen'?root:null,
  querySelector:selector=>selector.includes('measurement')?{getAttribute:()=> 'RECORDED'}:null};
 let project=new Project(template()),original=project.snapshot();
 const state=()=>({projectId:'demo',project:project.snapshot(),selected:null,status:'stopped'});
 const context={document,DEMOS,FLAGSHIP,planDemoReplacement,demoTarget,
  runDemoReference,compareDemoRuns,demoReplacementEvidence,genesisTraceReferences,confirm:()=>true,
  Blob:class {constructor(parts){this.text=parts.join('');}},URL:{createObjectURL:blob=>{reports.push(JSON.parse(blob.text));return '';},revokeObjectURL:()=>{}},
  setTimeout:()=>0,demoWorkspaceState:state,
  demoOpenWorkspace:(page,control)=>visits.push({page,control}),
  demoCreateGenesis:()=>{project=new Project(createGenesisProject({name:'Genesis demonstration'}));original=project.snapshot();return state();},
  demoSelectTarget:()=>{},demoStopReference:()=>{},
  demoApplyReplacement:kind=>{const plan=planDemoReplacement(project.snapshot(),kind);project.load(plan.candidate);return plan.summary;},
  demoRestoreConfiguration:(_,p)=>project.load(p)};
 runInNewContext(source.slice(start,end),context);
 root.listeners.click();const dialog=body.children[0];
 const find=(node,p)=>p(node)?node:node.children.map(n=>find(n,p)).find(Boolean);
 const button=label=>{const b=find(dialog,n=>n.tag==='button'&&n.textContent===label);assert.ok(b,label);return b;};
 button('Start demonstration').click();button('Export report').click();
 assert.equal(reports.at(-1).traceReferences,null);
 assert.equal(reports.at(-1).stepsRecorded,0);
 for(let i=0;i<20;i++){
  button('Execute step').click();
  assert.ok(!find(dialog,n=>n.className==='dc-error'),'flagship step '+i);
  if(i<19)button('Next step').click();
 }
 assert.deepEqual(project.snapshot(),original);
 const beforeRestore=reports.at(-1);
 assert.equal(beforeRestore.stepsRecorded,19);
 assert.equal(beforeRestore.totalSteps,20);
 button('Export report').click();
 const full=reports.at(-1);
 assert.equal(full.classification,'Synthetic demonstration candidate');
 assert.equal(full.acceptance,'NOT RUN');
 assert.equal(full.stepsRecorded,20);
 assert.equal(full.records.at(-1).outcome.restored,true);
 assert.deepEqual(full.traceReferences,genesisTraceReferences());
 assert.equal(full.records[16].recordType,'REFERENCE_POINTER_REVIEW');
 assert.equal(full.records[14].workspaceProvenance,'RECORDED');
 assert.equal(full.records[14].recordType,'OPERATOR_INSPECTION');
 assert.equal(full.records[0].workspaceProvenance,'NOT DECLARED');
 for(const d of DEMOS.filter(d=>d.id!=='05')){
  button(d.id+'  '+d.title).click();button('Start demonstration').click();
  for(let i=0;i<d.routes.length;i++){
   button('Record inspection').click();
   if(i<d.routes.length-1)button('Next step').click();
  }
  button('Export report').click();
  const inspection=reports.at(-1);
  assert.equal(inspection.classification,'Operator inspection candidate',d.id);
  assert.equal(inspection.acceptance,'NOT RUN');
  assert.equal(inspection.traceReferences,null);
  assert.equal(inspection.stepsRecorded,d.routes.length);
  assert.equal(inspection.records.length,d.routes.length);
  assert.ok(inspection.records.every(rec=>rec.recordType==='OPERATOR_INSPECTION'));
  assert.equal(inspection.before,null);assert.equal(inspection.after,null);
 }
 assert.ok(visits.length>=70);
});

test('Genesis-specific sensor and lighting contracts admit the actual flagship replacement',()=>{
 const genesis=createGenesisProject({name:'Genesis demonstration'});
 const evidence=demoReplacementEvidence(genesis,'alternate');
 assert.equal(evidence.target,'front-left');
 assert.ok(evidence.required.some(s=>s.signal==='obstacle_front_left'));
 assert.ok(evidence.required.some(s=>s.signal==='headlight_left'));
 assert.equal(evidence.contracts.compatible,true);
 assert.equal(evidence.resources.sufficient,true);
 assert.equal(demoReplacementEvidence(genesis,'insufficient').resources.sufficient,false);
 assert.throws(()=>planDemoReplacement(genesis,'insufficient'),/CPU budget exceeded/);
 const plan=planDemoReplacement(genesis,'alternate');
 assert.equal(compareDemoRuns(runDemoReference(genesis),runDemoReference(plan.candidate)).match,true);
});

test('Genesis trace review keeps candidate identities and nonacceptance distinct',()=>{
 const trace=genesisTraceReferences();
 assert.equal(trace.acceptance,'NOT RUN');
 assert.ok(trace.master.related.every(row=>row.evidence==='NOT RUN'&&row.requirementStatus==='DRAFT'));
 assert.equal(trace.master.related.find(row=>row.id==='ZRS-ADO-019').scope,'hardware-dependent');
 assert.equal(trace.master.related.find(row=>row.id==='ZRS-SIM-004').scope,'external-qualification-dependent');
 assert.notEqual(trace.oaif.format,trace.oaif.studioConsumerFormat);
 assert.equal(trace.oaif.normativeCutover,'NOT AUTHORIZED');
 assert.equal(trace.verifier.execution,'NOT RUN in this synthetic guide');
 assert.equal(trace.zarc.execution,'NOT RUN in this synthetic guide');
 trace.master.related[0].evidence='PASS';
 assert.equal(genesisTraceReferences().master.related[0].evidence,'NOT RUN');
});
