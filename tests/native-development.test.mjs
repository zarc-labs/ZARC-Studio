// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import {createHash} from 'node:crypto';
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm,mkdir,writeFile,symlink} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createProjectWorkspace,createProject,serializeProject} from '../lab/project.mjs';
import {createDevelopmentService,admitSemanticQuery,admitDebugAction,storedProjectContext,admitProjectBuild,inspectRetainedProjectBuilds} from '../desktop/development.mjs';
test('development actions require trusted fixed configuration and separate debugger opt-in',async()=>{
 assert.throws(()=>createDevelopmentService({source:'relative',commit:'a'.repeat(40)}));
 assert.throws(()=>createDevelopmentService({source:'/trusted/source',commit:'main'}));
 const service=createDevelopmentService({source:'/trusted/source',commit:'a'.repeat(40)});
 assert.deepEqual(service.actions,['symbols','compile','documents','completion','definition','hover','references','diagnostics','rename-preview']);
 assert.throws(()=>service.run('debug'));
 assert.throws(()=>service.run('arbitrary command'));
 await service.close();
 assert.throws(()=>service.run('compile'));
 const debug=createDevelopmentService({source:'/trusted/source',commit:'a'.repeat(40),authorizeDebug:true});
 assert.deepEqual(debug.actions,['symbols','compile','documents','completion','definition','hover','references','diagnostics','rename-preview','debug']);
 await debug.close();
});

test('semantic query is limited to exact pinned portable source and cursor',()=>{
 const q={document:'src/runtime/core/src/core.c',sourceSha256:'a'.repeat(64),line:10,character:2};
 assert.deepEqual(admitSemanticQuery('definition',q),q);
 for(const bad of [{...q,document:'../../other.c'},{...q,document:'src/runtime/core/src/other.js'},{...q,line:-1},{...q,sourceSha256:'bad'},{...q,extra:true}])assert.throws(()=>admitSemanticQuery('completion',bad));
 assert.throws(()=>admitSemanticQuery('compile',q));
});

test('interactive debugger actions are bounded and explicitly authorized',async()=>{
 assert.deepEqual(admitDebugAction('break',10),{line:10});
 assert.deepEqual(admitDebugAction('delete',1),{number:1});
 assert.deepEqual(admitDebugAction('step'),{});
 for(const [action,value] of [['break',0],['delete',1.5],['attach',undefined],['variables','expression']])assert.throws(()=>admitDebugAction(action,value));
 const service=createDevelopmentService({source:'/trusted/source',commit:'a'.repeat(40)});
 await assert.rejects(service.interactive('start'));await service.close();
});

test('saved project build binds exact selected project and refuses stale revision',()=>{
 const ws=createProjectWorkspace();ws.add(serializeProject(createProject({name:'one'})));ws.add(serializeProject(createProject({name:'two'})));
 const record={state:'VALID',sha256:'a'.repeat(64),workspace:JSON.parse(ws.exportText())};
 const selected=storedProjectContext(record,'b'.repeat(40));
 const {workspaceSha256,projectSha256,projectIndex}=selected.context;
 assert.equal(projectIndex,1);assert.equal(selected.project.name,'two');
 const expected={workspaceSha256,projectSha256,projectIndex};
 const input=admitProjectBuild(record,'b'.repeat(40),expected);
 assert.equal(JSON.parse(input.topology).source_commit,'b'.repeat(40));
 assert.equal(input.topologySha256.length,64);
 assert.throws(()=>admitProjectBuild(record,'b'.repeat(40),{...expected,projectIndex:0}));
 assert.throws(()=>admitProjectBuild({...record,sha256:'c'.repeat(64)},'b'.repeat(40),expected));
 assert.throws(()=>admitProjectBuild(record,'b'.repeat(40),{...expected,path:'/other'}));
});

test('actual saved-project native build retains exact evidence and refuses concurrent execution',{
 skip:!process.env.ZARC_PROJECT_BUILD_SOURCE||!process.env.ZARC_PROJECT_BUILD_COMMIT,timeout:180000
},async()=>{
 const root=await mkdtemp(join(tmpdir(),'studio-project-build-test-'));
 const commit=process.env.ZARC_PROJECT_BUILD_COMMIT;
 const service=createDevelopmentService({source:process.env.ZARC_PROJECT_BUILD_SOURCE,commit,projectOutputRoot:root});
 try{
  const ws=createProjectWorkspace();ws.add(serializeProject(createProject({name:'Pinned build',architecture:'distributed'})));
  const record={state:'VALID',sha256:'a'.repeat(64),workspace:JSON.parse(ws.exportText())};
  const {workspaceSha256,projectSha256,projectIndex}=storedProjectContext(record,commit).context;
  const expected={workspaceSha256,projectSha256,projectIndex},start=service.startProjectBuild(record,expected);
  assert.throws(()=>service.startProjectBuild(record,expected));
  assert.throws(()=>service.run('compile'));
  for(let i=0;i<1200&&service.hasPending();i++)await new Promise(r=>setTimeout(r,100));
  const result=service.projectBuildStatus();
  assert.equal(result.state,'COMPLETED',JSON.stringify(result));
  assert.equal(result.id,start.id);assert.equal(result.context.projectSha256,projectSha256);
  if(process.env.ZARC_REQUIRE_BUILD_CHECKPOINT==='1')assert.match(result.result.progressSha256,/^[a-f0-9]{64}$/);
  if(result.result.progressSha256){assert.equal(result.progress.phase,'VERIFYING');assert.equal(result.progress.completed.length,6);assert.equal(createHash('sha256').update(await readFile(join(root,result.retained,'build/build-progress.json'))).digest('hex'),result.result.progressSha256)}
  assert.equal(result.result.nodeCount,6);assert.equal(result.result.nativeHostExecution,'PASS_SCOPED');
  assert.equal(result.result.deployment,'NOT RUN');assert.equal(result.result.networkExecution,'NOT RUN');assert.equal(result.result.targetEmulation,'NOT RUN');
  const retained=JSON.parse(await readFile(join(root,result.retained,'context.json'),'utf8'));
  assert.deepEqual(retained,result.context);
 }finally{await service.close();await rm(root,{recursive:true,force:true})}
});

test('rename preview and stack frame requests are explicitly bounded',()=>{
 const q={document:'src/runtime/core/src/core.c',sourceSha256:'a'.repeat(64),line:10,character:2,newName:'renamed_symbol'};
 assert.deepEqual(admitSemanticQuery('rename-preview',q),q);
 for(const name of ['','not valid','a.b','a'.repeat(65)])assert.throws(()=>admitSemanticQuery('rename-preview',{...q,newName:name}));
 assert.throws(()=>admitSemanticQuery('references',q));
 assert.deepEqual(admitDebugAction('stack'),{});
 assert.deepEqual(admitDebugAction('frame',0),{frame:0});
 assert.throws(()=>admitDebugAction('frame',16));
});

test('project target emulation must be configured by the trusted host',async()=>{
 const config={source:'/trusted/source',commit:'a'.repeat(40),projectOutputRoot:'/trusted/output'};
 for(const targetBuild of [{},{workspace:'/trusted/zephyr',sdk:'/trusted/sdk',renodeSha256:'bad'},{workspace:'relative',sdk:'/trusted/sdk',renodeSha256:'a'.repeat(64)}])assert.throws(()=>createDevelopmentService({...config,targetBuild}));
 const service=createDevelopmentService({...config,targetBuild:{workspace:'/trusted/zephyr',sdk:'/trusted/sdk',renodeSha256:'a'.repeat(64)}});
 assert.equal(service.projectBuildMode,'PER_ECU_RENODE');await service.close();
});

test('retained build recovery never promotes missing or changed reports',async()=>{
 const root=await mkdtemp(join(tmpdir(),'studio-build-history-'));
 try{
  const commit='a'.repeat(40),path=join(root,'project-build-Ab1234'),sha=x=>createHash('sha256').update(x).digest('hex');
  await mkdir(join(path,'build'),{recursive:true});
  const project='{"name":"fixture"}',topology=JSON.stringify({nodes:[{id:'one'}]});
  const context={version:1,scope:'STORED_CONFIGURATION',acceptance:'NOT RUN',sourceRevision:commit,workspaceSha256:'b'.repeat(64),projectSha256:sha(project)};
  for(const [name,value] of [['project.json',project],['topology.json',topology],['context.json',JSON.stringify(context)]])await writeFile(join(path,name),value);
  let [row]=await inspectRetainedProjectBuilds(root,commit);
  assert.equal(row.state,'UNSEALED_OR_INTERRUPTED');
  const checkpoint=JSON.stringify({schema:'zarc.distributed-build-progress/1',source_commit:commit,topology_sha256:sha(topology),sequence:5,mode:'HOST_COMPOSITION',total_nodes:1,phase:'VERIFYING',current_node:null,completed:[{id:'one',firmware:'GENERATED_NOT_BUILT',start:'READY'}],acceptance:'NOT RUN'});
  await writeFile(join(path,'build/build-progress.json'),checkpoint);
  const native={schema:'zarc.distributed-topology-build/1',source_commit:commit,topology_sha256:sha(topology),native_host_execution:'PASS_SCOPED',deployment:'NOT RUN',network_execution:'NOT RUN',acceptance:'NOT RUN',progress_sha256:sha(checkpoint),nodes:[{id:'one',firmware:'GENERATED_NOT_BUILT',observed:{start:'READY'}}]};
  const raw=JSON.stringify(native);
  await writeFile(join(path,'build/report.json'),raw);
  const summary={version:1,sourceRevision:commit,projectSha256:sha(project),topologySha256:sha(topology),reportSha256:sha(raw),progressSha256:sha(checkpoint),nodeCount:1,
   nativeHostExecution:'PASS_SCOPED',deployment:'NOT RUN',networkExecution:'NOT RUN',acceptance:'NOT RUN',firmware:'GENERATED_NOT_BUILT',targetEmulation:'NOT RUN',ready:1,unavailable:0,empty:0};
  await writeFile(join(path,'studio-build.json'),JSON.stringify(summary));
  [row]=await inspectRetainedProjectBuilds(root,commit);assert.equal(row.state,'REPORT_DIGEST_MATCHED');assert.equal(row.reportSha256,sha(raw));assert.equal(row.artifactVerification,'NOT_AVAILABLE');
  await writeFile(join(path,'studio-build.json'),JSON.stringify({...summary,ready:0,empty:1}));
  [row]=await inspectRetainedProjectBuilds(root,commit);assert.equal(row.state,'REVIEW_REQUIRED');
  await writeFile(join(path,'studio-build.json'),JSON.stringify(summary));
  [row]=await inspectRetainedProjectBuilds(root,'c'.repeat(40));assert.equal(row.state,'OTHER_SOURCE_REVISION');
  [row]=await inspectRetainedProjectBuilds(root,commit,{active:'project-build-Ab1234'});assert.equal(row.state,'ACTIVE_IN_THIS_HOST');
  await writeFile(join(path,'build/build-progress.json'),checkpoint+' ');[row]=await inspectRetainedProjectBuilds(root,commit);assert.equal(row.state,'REVIEW_REQUIRED');
  await writeFile(join(path,'build/build-progress.json'),checkpoint);
  await rm(join(path,'build/build-progress.json'));[row]=await inspectRetainedProjectBuilds(root,commit);assert.equal(row.state,'REVIEW_REQUIRED');
  await writeFile(join(path,'build/build-progress.json'),checkpoint);
  await writeFile(join(path,'build/report.json'),raw+' ');[row]=await inspectRetainedProjectBuilds(root,commit);assert.equal(row.state,'REVIEW_REQUIRED');
  // A report with the current artifact inventory must also match the actual retained files.
  const artifacts=['composition.c','composition','observed.json','zephyr-app/main.c','zephyr-app/prj.conf','zephyr-app/CMakeLists.txt'];
  const ecu=join(path,'build','ecu-000');await mkdir(join(ecu,'zephyr-app'),{recursive:true});
  for(const name of artifacts)await writeFile(join(ecu,name),name);
  const extended={...native,nodes:[{...native.nodes[0],directory:'ecu-000',artifacts:Object.fromEntries(artifacts.map(name=>[name,sha(name)]))}]};
  const extendedRaw=JSON.stringify(extended);
  await writeFile(join(path,'build/report.json'),extendedRaw);
  await writeFile(join(path,'studio-build.json'),JSON.stringify({...summary,reportSha256:sha(extendedRaw)}));
  [row]=await inspectRetainedProjectBuilds(root,commit);assert.equal(row.state,'REPORT_DIGEST_MATCHED');assert.equal(row.artifactVerification,'MATCHED');assert.equal(row.artifactCount,6);
  await rm(join(ecu,'composition'));[row]=await inspectRetainedProjectBuilds(root,commit);assert.equal(row.state,'REVIEW_REQUIRED');assert.equal(row.artifactVerification,'REVIEW_REQUIRED');
  // Creating a symlink needs a privilege Windows withholds from an unelevated
  // process, so the linked retained-directory case runs where the platform allows
  // it; every other assertion in this sequence is unaffected.
  if(process.platform!=='win32'){
   await symlink(path,join(root,'project-build-Xy1234'));const rows=await inspectRetainedProjectBuilds(root,commit);assert.equal(rows.find(r=>r.retained==='project-build-Xy1234').state,'REVIEW_REQUIRED');
  }
 }finally{await rm(root,{recursive:true,force:true})}
});

test('project build checkpoints are revision-bound ordered prefixes',async()=>{
 const {validateProjectBuildProgress:validate}=await import('../core/contracts.mjs');
 const revision='a'.repeat(40),pin='b'.repeat(64),mode='HOST_COMPOSITION',ids=['ecu-1','ecu-2'];
 const p={schema:'zarc.distributed-build-progress/1',source_commit:revision,topology_sha256:pin,sequence:5,mode,total_nodes:2,phase:'GENERATING',current_node:'ecu-2',completed:[{id:'ecu-1',firmware:'GENERATED_NOT_BUILT',start:'READY'}],acceptance:'NOT RUN'};
 assert.equal(validate(p,revision,pin,mode,ids),p);
 for(const bad of [{...p,sequence:6},{...p,current_node:'ecu-1'},{...p,topology_sha256:'c'.repeat(64)},{...p,acceptance:'PASS'},{...p,completed:[{...p.completed[0],firmware:'EMULATED_PASS_SCOPED'}]}])assert.throws(()=>validate(bad,revision,pin,mode,ids));
});
