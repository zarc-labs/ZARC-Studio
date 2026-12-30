// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {isStudioError} from '../core/errors.mjs';
import {
 PROTOCOL_VERSION,CONTRACT_VERSION,DOCUMENT_VERSION,PERSPECTIVE_VERSION,LIMITS,OPERATION_STATUS,
 FINAL_OPERATION_STATUS,SEVERITIES,PROVIDER_HEALTH,
 AUTHORIZATION_STATES,PANEL_REGIONS,ENTITY_TYPES,RESOURCE_TYPES,WORKSPACE_ROLES,
 EXPORT_FORMATS,ERROR_CODES,CANCELLATION_REASONS,IPC,IPC_METHODS,PAYLOAD_SCHEMAS,SAVE_POLICY,
 isPlainObject,validateBoundedJson,validateGrant,validateCommand,validateResource,
 validateDiagnostic,validateOperation,validateProvider,validatePanel,validateSelection,
 validateDocument,validatePerspective,validateSessionRestore,assertSaveable,encodedBytes,
 validateRequest,validatePayload,validateInvocation,validateResult,validateResponse,assertEcho,
 advanceOperation,cancellationOutcome,createCommand,createResource,createOperation,
 createProvider,createPanel,createSelection,createDiagnostic,createPerspective,restoreSession,
 createRequest,okResponse,okResult,errorResponse,errorFromCaught,rolePresentation,
 EXECUTION_VERSION,EXECUTION_MODES,EXECUTION_STATES,EXECUTION_ACTIONS,EXECUTION_EVENT_TYPES,createExecutionIdentity,createExecutionProvider,selectExecutionProvider,executionAvailability,createExecutionRequest,createExecutionEvent,createExecutionCursor,
 validateSustainedHostUsage,validateGrantHostTiming,MAX_OPERATION_TIMEOUT_MS,createOperationRunner,createPerspectiveCatalog,
 isStrictPlainObject,
} from '../core/contracts.mjs';
import {CODES,StudioError} from '../core/errors.mjs';
import {readdirSync} from 'node:fs';
import {join,relative} from 'node:path';
import {fileURLToPath} from 'node:url';

const code=(operation,value)=>{
 try{operation();throw new Error('expected a failure')}
 catch(error){if(!isStudioError(error))throw error;assert.equal(error.code,value);return error}
};

const grant='grant-00000001';

/* The smallest portable document this contract admits. The deep domain rules
   belong to the portable document validator; this shape is the transport set. */
const document=(overrides={})=>Object.assign({
 version:1,name:'Fleet reference vehicle',kind:'EV',architecture:'zonal',
 parameters:{mass:1850,drag:0.29},ecus:[{id:'ecu-0'}],services:[],links:[],packages:[],
},overrides);

const perspective=(overrides={})=>Object.assign({
 id:'perspective.debug',name:'Debug',schemaVersion:1,
 panels:[{id:'panel.explorer',version:1,layout:{region:'left',order:0,visible:true}}],
 activePanelId:'panel.explorer',
},overrides);

const command=(overrides={})=>Object.assign({
 id:'project.new',label:'New project',availability:{enabled:true,reason:null},checked:false,shortcut:'Ctrl+N',
},overrides);

const operation=(overrides={})=>Object.assign({
 id:'op-1',workspaceId:'ws-1',projectId:'prj-1',sessionGeneration:3,sequence:0,
 status:'running',progress:{completed:1,total:4},cancellable:true,diagnostics:[],
},overrides);

const request=(method,payload,overrides={})=>Object.assign({
 requestId:'req-1',workspaceId:'ws-1',projectId:'prj-1',sessionGeneration:3,protocolVersion:PROTOCOL_VERSION,payload,
},overrides);


test('operation runner reports progress, completion and isolated subscriber failures',async()=>{
 const initial=operation({status:'queued',progress:{completed:0,total:2}});
 const runner=createOperationRunner(initial,{run:({reportProgress})=>{
  assert.equal(reportProgress({completed:1,total:2}),true);
  assert.equal(reportProgress({completed:2,total:2}),true);
  return {status:'succeeded'};
 },cancel:()=>false});
 const seen=[];
 runner.subscribe(()=>{throw Error('observer')});
 const off=runner.subscribe(snapshot=>seen.push(snapshot.operation.status));
 const final=await runner.start();
 assert.equal(final.operation.status,'succeeded');
 assert.equal(final.operation.progress.completed,2);
 assert.equal(final.cleanupPending,false);
 assert.equal(seen.at(-1),'succeeded');
 assert.equal(off(),true);assert.equal(off(),false);
 code(()=>runner.start(),CODES.CONFLICT);
 assert.equal(runner.requestCancel().reason,'operation-finished');
});

test('operation cancellation is an adapter request until terminal confirmation',async()=>{
 let finish,cancelCalls=0;
 const runner=createOperationRunner(operation({status:'queued',progress:null}),{
  run:()=>new Promise(resolve=>{finish=resolve}),
  cancel:()=>{cancelCalls++;return true}
 });
 const pending=runner.start();
 assert.deepEqual(runner.requestCancel(),{cancelled:false,reason:'cancellation-requested',status:'running'});
 assert.equal(runner.observe().cancelRequested,true);
 assert.equal(runner.requestCancel().cancelled,false);
 assert.equal(cancelCalls,1);
 finish({status:'cancelled'});
 const result=await pending;
 assert.equal(result.operation.status,'cancelled');
 assert.equal(result.cleanupPending,false);
 assert.equal(runner.requestCancel().cancelled,true);
});

test('operation deadline reports failure without pretending unfinished cleanup is complete',async()=>{
 let finish,progress,cancelCalls=0;
 const runner=createOperationRunner(operation({status:'queued',progress:null,cancellable:false}),{
  run:({reportProgress})=>{progress=reportProgress;return new Promise(resolve=>{finish=resolve})},
  cancel:()=>{cancelCalls++;return true}
 },{timeoutMs:5});
 const pending=runner.start();
 assert.equal(runner.requestCancel().reason,'not-cancellable');
 const result=await pending;
 assert.equal(result.operation.status,'failed');
 assert.equal(result.operation.diagnostics.at(-1).code,'operation.timeout');
 assert.equal(result.cleanupPending,true);
 assert.equal(cancelCalls,1);
 assert.equal(progress({completed:1,total:1}),false);
 finish({status:'succeeded'});await Promise.resolve();
 assert.equal(runner.observe().cleanupPending,false);
 assert.equal(runner.observe().operation.status,'failed');
});

test('operation runner refuses cancellation and invalid or regressing adapter results',async()=>{
 let finish,progress;
 const runner=createOperationRunner(operation({status:'queued',progress:{completed:0,total:2}}),{
  run:({reportProgress})=>{progress=reportProgress;return new Promise(resolve=>{finish=resolve})},cancel:()=>false
 },{maxSubscribers:1});
 runner.subscribe(()=>{});
 code(()=>runner.subscribe(()=>{}),CODES.LIMIT_EXCEEDED);
 const pending=runner.start();
 code(()=>runner.requestCancel(),CODES.CONFLICT);
 assert.equal(runner.observe().cancelRequested,false);
 progress({completed:1,total:2});
 code(()=>progress({completed:0,total:2}),CODES.CONFLICT);
 finish({status:'succeeded'});
 const result=await pending;
 assert.equal(result.operation.status,'failed');
 assert.equal(result.operation.diagnostics.at(-1).code,'operation.invalid-result');
 const failed=createOperationRunner(operation({status:'queued',progress:null}),{run:()=>{throw Error('local failure')},cancel:()=>false});
 assert.equal((await failed.start()).operation.diagnostics.at(-1).code,'operation.adapter-failed');
 const queued=createOperationRunner(operation({status:'queued',progress:null}),{run:()=>{throw Error('must not run')},cancel:()=>false});
 assert.equal(queued.requestCancel().cancelled,true);
 code(()=>queued.start(),CODES.CONFLICT);
});

test('perspective composition is bounded, immutable and explicitly capability-gated',()=>{
 const first={perspective:perspective(),owner:'agent-01',requires:[]};
 const second={perspective:perspective({id:'perspective.native'}),owner:'agent-02',requires:['run-batch','observe']};
 const catalog=createPerspectiveCatalog([first,second]);
 assert.equal(catalog.list([])[0].availability.enabled,true);
 assert.equal(catalog.list([])[1].availability.enabled,false);
 code(()=>catalog.select('perspective.native',['observe']),CODES.CONFLICT);
 const selected=catalog.select('perspective.native',['run-batch','observe']);
 assert.equal(selected.id,'perspective.native');
 assert.ok(Object.isFrozen(selected.panels));
 code(()=>catalog.select('perspective.unknown',[]),CODES.UNKNOWN_IDENTIFIER);
 code(()=>createPerspectiveCatalog([first,first]),CODES.CONFLICT);
 code(()=>catalog.list(['observe','observe']),CODES.CONFLICT);
});
test('the published vocabulary is frozen and complete',()=>{
 assert.equal(PROTOCOL_VERSION,1);
 assert.equal(CONTRACT_VERSION,1);
 assert.equal(DOCUMENT_VERSION,1);
 assert.equal(PERSPECTIVE_VERSION,1);
 assert.ok(Object.isFrozen(LIMITS));
 assert.equal(LIMITS.PAYLOAD_BYTES,2000000);
 assert.equal(LIMITS.HISTORY,32);
 assert.deepEqual([...IPC_METHODS],['chooseProject','chooseWorkspace','readGrantedProject',
  'saveProject','exportProject','listResources','readResource','providerCapabilities',
  'startOperation','cancelOperation','subscribeOperation','unsubscribeOperation']);
 assert.deepEqual(Object.keys(PAYLOAD_SCHEMAS).sort(),[...IPC_METHODS].sort());
 assert.ok(Object.isFrozen(IPC_METHODS));
 for(const method of IPC_METHODS){
  assert.ok(Object.isFrozen(PAYLOAD_SCHEMAS[method]),method+' schema must be frozen');
  assert.ok(PAYLOAD_SCHEMAS[method].summary.trim(),method+' must describe its payload');
  assert.ok(Object.isFrozen(PAYLOAD_SCHEMAS[method].result),method+' result schema must be frozen');
  assert.ok(PAYLOAD_SCHEMAS[method].result.summary.trim(),method+' must describe its result');
 }
 assert.equal(IPC.CHOOSE_PROJECT,'chooseProject');
 assert.deepEqual([...OPERATION_STATUS],['queued','running','succeeded','failed','cancelled']);
 assert.deepEqual([...FINAL_OPERATION_STATUS],['succeeded','failed','cancelled']);
 assert.deepEqual([...SEVERITIES],['error','warning','info','hint']);
 assert.deepEqual([...PROVIDER_HEALTH],['ok','degraded','unavailable','unknown']);
 assert.deepEqual([...AUTHORIZATION_STATES],['not-requested','granted','denied']);
 assert.deepEqual([...PANEL_REGIONS],['left','center','right','bottom','floating']);
 assert.ok(ENTITY_TYPES.includes('none'));
 assert.ok(RESOURCE_TYPES.includes('evidence'));
 assert.deepEqual([...WORKSPACE_ROLES],['explorer','student','engineer','developer','oem','executive']);
 assert.deepEqual([...EXPORT_FORMATS],['portable-v1']);
 assert.ok(ERROR_CODES.includes(CODES.CANCELLED));
 assert.deepEqual([...CANCELLATION_REASONS],['cancellation-requested','operation-finished','not-cancellable']);
 assert.ok(Object.isFrozen(ERROR_CODES));
 assert.ok(Object.isFrozen(SAVE_POLICY));
 assert.deepEqual(Object.keys(SAVE_POLICY).sort(),['conflict','durability','history','validation']);
 for(const clause of Object.values(SAVE_POLICY))assert.ok(clause.trim(),'every save clause must be stated');
});

test('a command states real availability and rejects anything else',()=>{
 const created=createCommand(command());
 assert.ok(Object.isFrozen(created));
 assert.ok(Object.isFrozen(created.availability));
 assert.equal(created.availability.reason,null);
 const disabled=createCommand(command({availability:{enabled:false,reason:'No project is open'}}));
 assert.equal(disabled.availability.enabled,false);

 code(()=>validateCommand(command({availability:{enabled:false,reason:null}})),CODES.INVALID_INPUT);
 code(()=>validateCommand(command({availability:{enabled:true,reason:'because'}})),CODES.INVALID_INPUT);
 code(()=>validateCommand(command({checked:'yes'})),CODES.INVALID_INPUT);
 code(()=>validateCommand(command({shortcut:'Control+Shift+?'})),CODES.INVALID_INPUT);
 code(()=>validateCommand(command({icon:'rocket'})),CODES.INVALID_INPUT);
 code(()=>validateCommand(command({label:'   '})),CODES.INVALID_INPUT);
 code(()=>validateCommand(command({id:'not an id'})),CODES.INVALID_INPUT);
});

test('a resource carries a bounded revision and a declared type',()=>{
 const workspaceScoped=createResource({
  id:'res-1',workspaceId:'ws-1',projectId:null,type:'document',revision:0,dirty:false});
 assert.equal(workspaceScoped.projectId,null);
 validateResource({id:'res-2',workspaceId:'ws-1',projectId:'prj-1',type:'project',revision:12,dirty:true});

 code(()=>validateResource({id:'res-1',workspaceId:'ws-1',projectId:null,type:'widget',revision:0,dirty:false}),CODES.INVALID_INPUT);
 code(()=>validateResource({id:'res-1',workspaceId:'ws-1',projectId:null,type:'document',revision:-1,dirty:false}),CODES.INVALID_INPUT);
 code(()=>validateResource({id:'res-1',workspaceId:'ws-1',projectId:null,type:'document',revision:1.5,dirty:false}),CODES.INVALID_INPUT);
 code(()=>validateResource({id:'res-1',workspaceId:'ws-1',projectId:null,type:'document',revision:0,dirty:false,size:4}),CODES.INVALID_INPUT);
});

test('a diagnostic names a severity, a code and an optional location',()=>{
 const diagnostic=createDiagnostic({
  severity:'warning',code:'project.unsaved',message:'The project has unsaved changes',
  resourceId:'res-1',location:{path:'zarc-project.json',line:3,column:1},
  providerId:null,operationId:'op-1'});
 assert.ok(Object.isFrozen(diagnostic));
 validateDiagnostic({severity:'error',code:'core.internal',message:'Failure',
  resourceId:null,location:null,providerId:null,operationId:null});

 code(()=>validateDiagnostic({severity:'fatal',code:'core.internal',message:'x',
  resourceId:null,location:null,providerId:null,operationId:null}),CODES.INVALID_INPUT);
 code(()=>validateDiagnostic({severity:'error',code:'core.internal',message:'x',
  resourceId:null,location:{path:'a.json',line:0},providerId:null,operationId:null}),CODES.INVALID_INPUT);
 code(()=>validateDiagnostic({severity:'error',code:'core.internal',message:'x',
  resourceId:null,location:{path:'a.json',offset:4},providerId:null,operationId:null}),CODES.INVALID_INPUT);
});

test('an operation cannot report a success it has not finished or stay cancellable',()=>{
 const created=createOperation(operation());
 assert.ok(Object.isFrozen(created));
 validateOperation(operation({status:'succeeded',progress:{completed:4,total:4},cancellable:false}));

 code(()=>validateOperation(operation({status:'succeeded',progress:{completed:2,total:4},cancellable:false})),
  CODES.INVALID_INPUT);
 code(()=>validateOperation(operation({status:'failed',progress:{completed:4,total:2},cancellable:false})),
  CODES.INVALID_INPUT);
 code(()=>validateOperation(operation({status:'cancelled',cancellable:true})),CODES.INVALID_INPUT);
 code(()=>validateOperation(operation({sequence:-1})),CODES.INVALID_INPUT);
 code(()=>validateOperation(operation({sessionGeneration:'3'})),CODES.INVALID_INPUT);
 code(()=>validateOperation(operation({diagnostics:[{severity:'error'}]})),CODES.INVALID_INPUT);
 code(()=>validateOperation(operation({progress:{completed:1,total:4,percent:25}})),CODES.INVALID_INPUT);
});

test('an operation update advances the sequence and cannot rewrite identity',()=>{
 const previous=createOperation(operation());
 const next=advanceOperation(previous,{status:'succeeded',progress:{completed:4,total:4},cancellable:false});
 assert.equal(next.sequence,1);
 assert.equal(next.status,'succeeded');
 assert.equal(previous.sequence,0);

 const forced=advanceOperation(previous,{sequence:9});
 assert.equal(forced.sequence,1);

 code(()=>advanceOperation(previous,{id:'op-2'}),CODES.CONFLICT);
 code(()=>advanceOperation(previous,{projectId:'prj-2'}),CODES.CONFLICT);
 code(()=>advanceOperation(previous,{telemetry:'on'}),CODES.INVALID_INPUT);

 const settled=createOperation(operation({status:'succeeded',progress:{completed:4,total:4},cancellable:false}));
 code(()=>advanceOperation(settled,{status:'running'}),CODES.CONFLICT);
 code(()=>advanceOperation(settled,{status:'cancelled'}),CODES.CONFLICT);
 const repeated=advanceOperation(settled,{diagnostics:[]});
 assert.equal(repeated.status,'succeeded');
 assert.equal(repeated.sequence,1);
});

test('a provider discloses capability, authorization, health and what it refuses',()=>{
 const provider=createProvider({
  id:'provider.simulation',version:'1.2.3',capabilities:['step','reset'],unsupported:[],
  authorization:{state:'granted',grantId:grant},health:'ok'});
 assert.ok(Object.isFrozen(provider));
 assert.ok(Object.isFrozen(provider.unsupported));
 validateProvider({id:'provider.simulation',version:'1.0.0',capabilities:[],unsupported:[],
  authorization:{state:'not-requested',grantId:null},health:'unknown'});
 validateProvider({id:'provider.simulation',version:'1.2.3',capabilities:['step'],
  unsupported:[{capability:'co-simulation',reason:'No FMU host is admitted yet'}],
  authorization:{state:'not-requested',grantId:null},health:'degraded'});

 code(()=>validateProvider({id:'provider.simulation',version:'1.2.3',capabilities:['step'],unsupported:[],
  authorization:{state:'granted',grantId:null},health:'ok'}),CODES.INVALID_INPUT);
 code(()=>validateProvider({id:'provider.simulation',version:'1.2.3',capabilities:['step'],unsupported:[],
  authorization:{state:'denied',grantId:grant},health:'ok'}),CODES.INVALID_INPUT);
 code(()=>validateProvider({id:'provider.simulation',version:'1.2',capabilities:[],unsupported:[],
  authorization:{state:'not-requested',grantId:null},health:'ok'}),CODES.INVALID_INPUT);
 code(()=>validateProvider({id:'provider.simulation',version:'1.2.3',capabilities:['step','step'],unsupported:[],
  authorization:{state:'not-requested',grantId:null},health:'ok'}),CODES.INVALID_INPUT);
 code(()=>validateProvider({id:'provider.simulation',version:'1.2.3',capabilities:[],unsupported:[],
  authorization:{state:'not-requested',grantId:null},health:'excellent'}),CODES.INVALID_INPUT);
 code(()=>validateProvider({id:'provider.simulation',version:'1.2.3',capabilities:['step'],
  authorization:{state:'not-requested',grantId:null},health:'ok'}),CODES.INVALID_INPUT);
 code(()=>validateProvider({id:'provider.simulation',version:'1.2.3',capabilities:['step'],
  unsupported:[{capability:'step',reason:'and also supports it'}],
  authorization:{state:'not-requested',grantId:null},health:'ok'}),CODES.INVALID_INPUT);
 code(()=>validateProvider({id:'provider.simulation',version:'1.2.3',capabilities:[],
  unsupported:[{capability:'co-simulation',reason:'   '}],
  authorization:{state:'not-requested',grantId:null},health:'ok'}),CODES.INVALID_INPUT);
 code(()=>validateProvider({id:'provider.simulation',version:'1.2.3',capabilities:[],
  unsupported:[{capability:'mdf',reason:'Not admitted'},{capability:'mdf',reason:'Not admitted twice'}],
  authorization:{state:'not-requested',grantId:null},health:'ok'}),CODES.INVALID_INPUT);
 code(()=>validateProvider({id:'provider.simulation',version:'1.2.3',capabilities:[],
  unsupported:[{capability:'mdf'}],
  authorization:{state:'not-requested',grantId:null},health:'ok'}),CODES.INVALID_INPUT);
});

test('a grant is opaque and can never double as a path',()=>{
 assert.equal(validateGrant(grant),grant);
 for(const path of ['C:/Users/secret/zarc-project.json','C:\\Users\\secret','/home/secret','file:///secret','..\\..\\secret']){
  code(()=>validateGrant(path),CODES.INVALID_INPUT);
 }
 code(()=>validateGrant(''),CODES.INVALID_INPUT);
 code(()=>validateGrant(null),CODES.INVALID_INPUT);
});

test('panels and selections stay closed and internally consistent',()=>{
 const panel=createPanel({id:'panel.explorer',version:1,layout:{region:'left',order:0,visible:true}});
 assert.ok(Object.isFrozen(panel));
 code(()=>validatePanel({id:'panel.explorer',version:1,layout:{region:'top',order:0,visible:true}}),CODES.INVALID_INPUT);
 code(()=>validatePanel({id:'panel.explorer',version:1,layout:{region:'left',order:0,visible:true,width:320}}),CODES.INVALID_INPUT);

 const selection=createSelection({workspaceId:'ws-1',projectId:'prj-1',entityId:'ecu-1',entityType:'ecu'});
 assert.equal(selection.entityId,'ecu-1');
 validateSelection({workspaceId:'ws-1',projectId:'prj-1',entityId:null,entityType:'none'});
 code(()=>validateSelection({workspaceId:'ws-1',projectId:'prj-1',entityId:'ecu-1',entityType:'none'}),CODES.INVALID_INPUT);
 code(()=>validateSelection({workspaceId:'ws-1',projectId:'prj-1',entityId:null,entityType:'ecu'}),CODES.INVALID_INPUT);
 code(()=>validateSelection({workspaceId:'ws-1',projectId:'prj-1',entityId:'ecu-1',entityType:'ecu',zoom:2}),CODES.INVALID_INPUT);
});

test('the request envelope is closed, versioned and carries the method outside it',()=>{
 const created=createRequest('chooseProject',{requestId:'req-1',sessionGeneration:0,payload:{}});
 assert.ok(Object.isFrozen(created));
 assert.equal(created.protocolVersion,1);
 assert.equal(created.workspaceId,null);
 assert.equal(created.projectId,null);
 assert.equal('expectedRevision' in created,false);

 const saved=createRequest('saveProject',request('saveProject',{document:document()},{expectedRevision:4}));
 assert.equal(saved.expectedRevision,4);

 code(()=>createRequest('saveProject',request('saveProject',{document:document()})),CODES.INVALID_INPUT);
 code(()=>createRequest('launchRockets',request('launchRockets',{})),CODES.UNKNOWN_IDENTIFIER);
 code(()=>validateRequest({protocolVersion:2,requestId:'req-1',workspaceId:null,projectId:null,
  sessionGeneration:0,payload:{}}),CODES.UNSUPPORTED_VERSION);
 code(()=>validateRequest({protocolVersion:1,requestId:'req-1',workspaceId:null,projectId:null,
  sessionGeneration:0,payload:{},method:'chooseProject'}),CODES.INVALID_INPUT);
 code(()=>validateRequest({protocolVersion:1,requestId:'req-1',workspaceId:null,projectId:null,
  sessionGeneration:0,payload:{},expectedRevision:null}),CODES.INVALID_INPUT);
});

test('every admitted method has one exact payload shape',()=>{
 validatePayload('chooseProject',{});
 validatePayload('chooseWorkspace',{});
 validatePayload('readGrantedProject',{grant});
 validatePayload('saveProject',{document:document()});
 validatePayload('exportProject',{});
 validatePayload('exportProject',{format:'portable-v1'});
 validatePayload('listResources',{});
 validatePayload('listResources',{type:'evidence'});
 validatePayload('readResource',{resourceId:'res-1'});
 validatePayload('providerCapabilities',{providerId:'provider.simulation'});
 validatePayload('startOperation',{kind:'simulate'});
 validatePayload('startOperation',{kind:'simulate',input:{steps:10}});
 validatePayload('cancelOperation',{operationId:'op-1'});
 validatePayload('subscribeOperation',{operationId:'op-1'});
 validatePayload('unsubscribeOperation',{subscription:'sub-1'});

 code(()=>validatePayload('chooseProject',{grant}),CODES.INVALID_INPUT);
 code(()=>validatePayload('chooseProject',{path:'C:/secret'}),CODES.INVALID_INPUT);
 code(()=>validatePayload('chooseWorkspace',{grant,parent:'C:/secret'}),CODES.INVALID_INPUT);
 code(()=>validatePayload('readResource',{resourceId:'res-1',depth:2}),CODES.INVALID_INPUT);
 code(()=>validatePayload('listResources',{type:'widget'}),CODES.INVALID_INPUT);
 code(()=>validatePayload('exportProject',{grant}),CODES.INVALID_INPUT);
 code(()=>validatePayload('exportProject',{format:'pdf'}),CODES.INVALID_INPUT);
 code(()=>validatePayload('startOperation',{kind:'simulate',input:[1,2]}),CODES.INVALID_INPUT);
 code(()=>validatePayload('saveProject',{document:{...document(),version:2}}),CODES.UNSUPPORTED_VERSION);
 code(()=>validatePayload('saveProject',{document:{...document(),telemetry:true}}),CODES.INVALID_INPUT);
 code(()=>validatePayload('unsubscribeOperation',{operationId:'op-1'}),CODES.INVALID_INPUT);
 code(()=>validatePayload('unsubscribeOperation',{subscription:'not a subscription'}),CODES.INVALID_INPUT);
 code(()=>validatePayload('cancelOperation',{operationId:'not an id'}),CODES.INVALID_INPUT);
 code(()=>validatePayload('unknownMethod',{}),CODES.UNKNOWN_IDENTIFIER);
 code(()=>validatePayload('constructor',{}),CODES.UNKNOWN_IDENTIFIER);
 code(()=>validatePayload('__proto__',{}),CODES.UNKNOWN_IDENTIFIER);
});

test('an invocation binds a method to a request and a payload',()=>{
 const invocation={method:'chooseProject',request:request('chooseProject',{},{workspaceId:null,projectId:null,sessionGeneration:0})};
 validateInvocation(invocation);
 validateInvocation({method:'chooseWorkspace',request:request('chooseWorkspace',{},{workspaceId:null,projectId:null,sessionGeneration:0})});
 validateInvocation({method:'readGrantedProject',request:request('readGrantedProject',{grant})});

 code(()=>validateInvocation({method:'launchRockets',request:invocation.request}),CODES.UNKNOWN_IDENTIFIER);
 code(()=>validateInvocation({method:'readGrantedProject',request:request('readGrantedProject',{grant:'C:/secret'})}),
  CODES.INVALID_INPUT);
 code(()=>validateInvocation({method:'chooseProject',request:request('chooseProject',{grant},{
  workspaceId:null,projectId:null,sessionGeneration:0})}),CODES.INVALID_INPUT);
 code(()=>validateInvocation({method:'chooseProject',request:request('chooseProject',{},{
  workspaceId:null,projectId:null,sessionGeneration:0,method:'chooseProject'})}),CODES.INVALID_INPUT);
 const saving=createRequest('saveProject',request('saveProject',{document:document()},{expectedRevision:2}));
 assert.equal(saving.expectedRevision,2);
 code(()=>createRequest('saveProject',request('saveProject',{document:document()})),CODES.INVALID_INPUT);
});

test('a renderer with no grant can ask the host for a file and replay only what it was given',()=>{
 const asked=createRequest('chooseProject',{requestId:'req-1',workspaceId:null,projectId:null,
  sessionGeneration:0,payload:{}});
 assert.deepEqual({...asked.payload},{});
 assert.ok(Object.isFrozen(asked));

 const data={grant,projectId:'prj-1'};
 validateResult('chooseProject',data);
 const answer=okResult('chooseProject',asked,data);
 assert.equal(assertEcho(asked,answer),answer);
 assert.equal(answer.data.grant,grant);

 const replay=createRequest('readGrantedProject',{requestId:'req-2',workspaceId:'ws-1',
  projectId:'prj-1',sessionGeneration:1,payload:{grant}});
 validateInvocation({method:'readGrantedProject',request:replay});
 assert.equal(replay.payload.grant,grant);

 validateResult('chooseWorkspace',{grant,workspaceId:'ws-1'});
 validateResult('exportProject',{name:'project.zarc',revision:2,format:'portable-v1'});

 code(()=>validateResult('chooseProject',{grant}),CODES.INVALID_INPUT);
 code(()=>validateResult('chooseProject',{grant:'C:/secret',projectId:'prj-1'}),CODES.INVALID_INPUT);
 code(()=>validateResult('chooseWorkspace',{grant,workspaceId:'ws-1',path:'C:/secret'}),CODES.INVALID_INPUT);
});

test('a result cannot over-claim a path, a format or a finished cancellation',()=>{
 validateResult('readResource',{resource:{id:'res-1',workspaceId:'ws-1',projectId:'prj-1',
  type:'document',revision:0,dirty:false}});

 code(()=>validateResult('readResource',{resource:{id:'res-1'}}),CODES.INVALID_INPUT);
 code(()=>validateResult('readGrantedProject',{project:{},revision:-1}),CODES.INVALID_INPUT);
 code(()=>validateResult('exportProject',{name:'C:/secret/project.zarc',revision:2,format:'portable-v1'}),
  CODES.INVALID_INPUT);
 code(()=>validateResult('exportProject',{name:'..',revision:2,format:'portable-v1'}),CODES.INVALID_INPUT);
 code(()=>validateResult('exportProject',{name:'project.zarc',revision:2,format:'pdf'}),CODES.INVALID_INPUT);
 code(()=>validateResult('exportProject',{revision:2,format:'portable-v1'}),CODES.INVALID_INPUT);
 code(()=>validateResult('listResources',{resources:{}}),CODES.INVALID_INPUT);
 code(()=>validateResult('launchRockets',{}),CODES.UNKNOWN_IDENTIFIER);
 code(()=>validateResult('constructor',{}),CODES.UNKNOWN_IDENTIFIER);

 const cancelled=createOperation(operation({status:'cancelled',progress:{completed:1,total:4},
  cancellable:false}));
 validateResult('cancelOperation',{operation:cancelled,outcome:cancellationOutcome(cancelled)});

 const running=createOperation(operation());
 const requested=okResult('cancelOperation',createRequest('cancelOperation',request('cancelOperation',
  {operationId:'op-1'})),{operation:running,outcome:cancellationOutcome(running)});
 assert.equal(requested.data.outcome.cancelled,false);
 assert.equal(requested.data.outcome.status,'running');
 code(()=>validateResult('cancelOperation',{operation:running,
  outcome:{cancelled:true,reason:'cancellation-requested',status:'cancelled'}}),CODES.INVALID_INPUT);
 code(()=>validateResult('cancelOperation',{operation:running,
  outcome:{cancelled:true,reason:'cancellation-requested',status:'running'}}),CODES.INVALID_INPUT);
 code(()=>validateResult('cancelOperation',{operation:running,
  outcome:{cancelled:false,reason:'operation-finished',status:'running'}}),CODES.INVALID_INPUT);
 code(()=>validateResult('cancelOperation',{operation:running,
  outcome:{cancelled:false,reason:'not-cancellable',status:'running'}}),CODES.INVALID_INPUT);
 code(()=>validateResult('cancelOperation',{operation:cancelled,
  outcome:{cancelled:false,reason:'operation-finished',status:'cancelled'}}),CODES.INVALID_INPUT);
 const succeeded=createOperation(operation({status:'succeeded',progress:{completed:4,total:4},
  cancellable:false}));
 code(()=>validateResult('cancelOperation',{operation:succeeded,
  outcome:{cancelled:false,reason:'cancellation-requested',status:'succeeded'}}),CODES.INVALID_INPUT);

 const fixed=createOperation(operation({cancellable:false}));
 const refused=okResult('cancelOperation',createRequest('cancelOperation',request('cancelOperation',
  {operationId:'op-1'})),{operation:fixed,outcome:{cancelled:false,reason:'not-cancellable',status:'running'}});
 assert.equal(refused.data.outcome.cancelled,false);
 code(()=>okResult('cancelOperation',createRequest('cancelOperation',request('cancelOperation',
  {operationId:'op-1'})),{operation:running,outcome:{cancelled:false,reason:'made-up',status:'running'}}),
  CODES.INVALID_INPUT);
 code(()=>okResult('cancelOperation',createRequest('cancelOperation',request('cancelOperation',
  {operationId:'op-1'})),{operation:cancelled,outcome:{cancelled:false,reason:'cancellation-requested',
  status:'cancelled'}}),CODES.INVALID_INPUT);
});

test('a response echoes the identity it answers and never fakes a failure or a success',()=>{
 const asked=createRequest('readResource',request('readResource',{resourceId:'res-1'}));
 const success=okResponse(asked,{resource:{id:'res-1'}});
 assert.ok(Object.isFrozen(success));
 assert.equal(success.ok,true);
 assert.equal(assertEcho(asked,success),success);

 const failure=errorResponse(asked,{code:CODES.CONFLICT,message:'Revision mismatch'});
 assert.equal(failure.ok,false);
 assert.equal(failure.error.code,CODES.CONFLICT);
 assertEcho(asked,failure);

 const mapped=errorFromCaught(asked,new Error('Disk is full'));
 assert.equal(mapped.error.code,CODES.INTERNAL);
 assert.equal(mapped.error.message,'Disk is full');

 code(()=>assertEcho(asked,{...success,requestId:'req-9'}),CODES.CONFLICT);
 code(()=>assertEcho(asked,{...success,sessionGeneration:4}),CODES.CONFLICT);
 code(()=>validateResponse({...success,ok:false}),CODES.INVALID_INPUT);
 code(()=>validateResponse({protocolVersion:1,requestId:'req-1',workspaceId:null,projectId:null,
  sessionGeneration:0,ok:true}),CODES.INVALID_INPUT);
 code(()=>validateResponse({...success,protocolVersion:2}),CODES.UNSUPPORTED_VERSION);
 code(()=>validateResponse({...success,error:{code:'conflict',message:'also an error'}}),CODES.INVALID_INPUT);
 code(()=>validateResponse({...success,sequence:1}),CODES.INVALID_INPUT);
 code(()=>validateResponse({...failure,error:{code:'made-up',message:'x'}}),CODES.INVALID_INPUT);
 code(()=>validateResponse({...failure,error:{code:'conflict',message:'  '}}),CODES.INVALID_INPUT);
});

/* A resolved code must not be re-derived away on the way into the response, or
   every boundary that reports a conflict would report an internal failure. */
test('a resolved error code and message survive response building in every shape',()=>{
 const asked=createRequest('readResource',request('readResource',{resourceId:'res-1'}));
 const descriptor=errorResponse(asked,{code:CODES.LIMIT_EXCEEDED,message:'Too many events',details:{count:2}});
 assert.equal(descriptor.error.code,CODES.LIMIT_EXCEEDED);
 assert.equal(descriptor.error.message,'Too many events');
 assert.deepEqual(descriptor.error.details,{count:2});
 const typed=errorResponse(asked,new StudioError(CODES.CONFLICT,'Revision mismatch',{revision:3}));
 assert.equal(typed.error.code,CODES.CONFLICT);
 assert.equal(typed.error.message,'Revision mismatch');
 assert.deepEqual(typed.error.details,{revision:3});
 assert.equal(errorFromCaught(asked,new StudioError(CODES.CANCELLED,'Operation was cancelled')).error.code,CODES.CANCELLED);
 const foreign=errorResponse(asked,Object.assign(new Error('ENOENT here'),{code:'ENOENT'}));
 assert.equal(foreign.error.code,CODES.INTERNAL);
 assert.equal(foreign.error.message,'ENOENT here');
 assert.equal(errorResponse(asked,{code:'made-up',message:'Unlisted'}).error.code,CODES.INTERNAL);
 assert.equal(errorResponse(asked,'plain text').error.message,'plain text');
 for(const blank of [null,undefined,{},{code:CODES.CONFLICT},{code:CODES.CONFLICT,message:'   '}]){
  assert.equal(errorResponse(asked,blank).error.message,'Operation failed');
 }
 assert.equal(errorResponse(asked,null).error.code,CODES.INTERNAL);
 assert.equal(errorResponse(asked,{code:CODES.CONFLICT}).error.code,CODES.CONFLICT);
 assert.equal(errorResponse(asked,{code:CODES.INTERNAL,message:'x'.repeat(LIMITS.MESSAGE+64)}).error.message.length,LIMITS.MESSAGE);
});

test('bounded JSON refuses pollution, non-finite numbers and runaway shapes',()=>{
 assert.equal(validateBoundedJson({a:1,b:['x',null,true]}).a,1);
 assert.equal(isPlainObject(Object.create(null)),true);
 assert.equal(isPlainObject([]),false);
 assert.equal(isPlainObject(null),false);
 assert.equal(isPlainObject(new Date(0)),false);
 validateBoundedJson(Object.assign(Object.create(null),{ok:true}));

 const polluted=JSON.parse('{"__proto__":{"polluted":true}}');
 code(()=>validateBoundedJson(polluted),CODES.INVALID_INPUT);
 assert.equal({}.polluted,undefined);

 code(()=>validateBoundedJson({value:Number.POSITIVE_INFINITY}),CODES.INVALID_INPUT);
 code(()=>validateBoundedJson({value:Number.NaN}),CODES.INVALID_INPUT);
 code(()=>validateBoundedJson(new Date(0)),CODES.INVALID_INPUT);
 code(()=>validateBoundedJson({value:()=>1}),CODES.INVALID_INPUT);

 let deep={value:0};
 for(let level=0;level<12;level+=1)deep={value:deep};
 code(()=>validateBoundedJson(deep),CODES.LIMIT_EXCEEDED);

 code(()=>validateBoundedJson({items:new Array(513).fill(0)}),CODES.LIMIT_EXCEEDED);
 code(()=>validateBoundedJson({text:'x'.repeat(LIMITS.TEXT+1)}),CODES.LIMIT_EXCEEDED);

 const wide={};
 for(let index=0;index<LIMITS.KEYS+1;index+=1)wide['k'+index]=index;
 code(()=>validateBoundedJson(wide),CODES.LIMIT_EXCEEDED);
});

test('cancellation is reported as a request, never as an achieved pass',()=>{
 const running=createOperation(operation());
 const requested=cancellationOutcome(running);
 assert.deepEqual({...requested},{cancelled:false,reason:'cancellation-requested',status:'running'});

 const finished=cancellationOutcome(createOperation(operation({
  status:'succeeded',progress:{completed:4,total:4},cancellable:false})));
 assert.deepEqual({...finished},{cancelled:false,reason:'operation-finished',status:'succeeded'});

 const cancelled=cancellationOutcome(createOperation(operation({status:'cancelled',
  progress:{completed:1,total:4},cancellable:false})));
 assert.deepEqual({...cancelled},{cancelled:true,reason:'operation-finished',status:'cancelled'});

 const fixed=cancellationOutcome(createOperation(operation({cancellable:false})));
 assert.deepEqual({...fixed},{cancelled:false,reason:'not-cancellable',status:'running'});
});

test('a save names the revision it replaces and reports a bounded history',()=>{
 assert.equal(assertSaveable(4,4),4);
 code(()=>assertSaveable(3,4),CODES.CONFLICT);
 code(()=>assertSaveable(5,4),CODES.CONFLICT);
 code(()=>assertSaveable(-1,4),CODES.INVALID_INPUT);

 validateResult('saveProject',{revision:5,historyRetained:1});
 validateResult('saveProject',{revision:5,historyRetained:LIMITS.HISTORY});
 code(()=>validateResult('saveProject',{revision:5}),CODES.INVALID_INPUT);
 code(()=>validateResult('saveProject',{revision:5,historyRetained:0}),CODES.INVALID_INPUT);
 code(()=>validateResult('saveProject',{revision:5,historyRetained:LIMITS.HISTORY+1}),CODES.INVALID_INPUT);
 code(()=>validateResult('saveProject',{revision:5,historyRetained:2,path:'C:/secret'}),CODES.INVALID_INPUT);
 assert.match(SAVE_POLICY.history,/at most 32 revisions/);
 assert.match(SAVE_POLICY.conflict,/conflict/);
});

test('a document is admitted only when it is the portable version this contract knows',()=>{
 validateDocument(document());
 validateDocument(document({ecus:[],services:[],links:[],packages:[]}));

 code(()=>validateDocument(document({version:2})),CODES.UNSUPPORTED_VERSION);
 code(()=>validateDocument(document({version:'1'})),CODES.UNSUPPORTED_VERSION);
 code(()=>validateDocument(document({telemetry:true})),CODES.INVALID_INPUT);
 code(()=>validateDocument(document({name:'   '})),CODES.INVALID_INPUT);
 code(()=>validateDocument(document({name:'x'.repeat(LIMITS.PROJECT_NAME+1)})),CODES.LIMIT_EXCEEDED);
 code(()=>validateDocument(document({parameters:{mass:'heavy'}})),CODES.INVALID_INPUT);
 code(()=>validateDocument(document({parameters:[]})),CODES.INVALID_INPUT);
 code(()=>validateDocument(document({ecus:{}})),CODES.INVALID_INPUT);
 code(()=>validateDocument(document({links:new Array(LIMITS.ARRAY+1).fill({})})),CODES.LIMIT_EXCEEDED);
 code(()=>validateDocument(document({link:[{id:'a'}]})),CODES.INVALID_INPUT);
 const missing={...document()};
 delete missing.packages;
 code(()=>validateDocument(missing),CODES.INVALID_INPUT);
});

test('perspectives and restored sessions are versioned at every level',()=>{
 const created=createPerspective(perspective());
 assert.ok(Object.isFrozen(created));
 assert.ok(Object.isFrozen(created.panels));

 const restore={schemaVersion:CONTRACT_VERSION,workspaceId:'ws-1',projectId:'prj-1',sessionGeneration:3,
  perspective:perspective(),
  selection:{workspaceId:'ws-1',projectId:'prj-1',entityId:'ecu-0',entityType:'ecu'}};
 const restored=restoreSession(restore);
 assert.ok(Object.isFrozen(restored));
 validateSessionRestore({schemaVersion:CONTRACT_VERSION,workspaceId:'ws-1',projectId:null,sessionGeneration:0,
  perspective:perspective()});

 code(()=>validatePerspective(perspective({schemaVersion:2})),CODES.UNSUPPORTED_VERSION);
 code(()=>validatePerspective(perspective({panels:[
  {id:'panel.explorer',version:1,layout:{region:'left',order:0,visible:true,width:320}}]})),CODES.INVALID_INPUT);
 code(()=>validatePerspective(perspective({panels:[
  {id:'panel.explorer',version:1,layout:{region:'left',order:0,visible:true}},
  {id:'panel.explorer',version:1,layout:{region:'right',order:1,visible:false}}]})),CODES.INVALID_INPUT);
 code(()=>validatePerspective(perspective({activePanelId:'panel.debug'})),CODES.INVALID_INPUT);
 code(()=>validatePerspective(perspective({nativeWindow:'C:/secret'})),CODES.INVALID_INPUT);
 code(()=>validateSessionRestore({...restore,schemaVersion:2}),CODES.UNSUPPORTED_VERSION);
 code(()=>validateSessionRestore({...restore,perspective:perspective({schemaVersion:2})}),CODES.UNSUPPORTED_VERSION);
 code(()=>validateSessionRestore({...restore,selection:{...restore.selection,projectId:'prj-2'}}),CODES.INVALID_INPUT);
 code(()=>validateSessionRestore({...restore,selection:{...restore.selection,workspaceId:'ws-2'}}),CODES.INVALID_INPUT);
 code(()=>validateSessionRestore({...restore,projectId:null}),CODES.INVALID_INPUT);
 code(()=>validateSessionRestore({...restore,path:'C:/secret'}),CODES.INVALID_INPUT);
});

test('a subscription can be ended and the host must confirm the removal',()=>{
 validatePayload('unsubscribeOperation',{subscription:'sub-1'});
 const asked=createRequest('unsubscribeOperation',request('unsubscribeOperation',{subscription:'sub-1'}));
 validateInvocation({method:'unsubscribeOperation',request:asked});
 validateResult('unsubscribeOperation',{subscription:'sub-1',removed:true});
 const answer=okResult('unsubscribeOperation',asked,{subscription:'sub-1',removed:true});
 assert.equal(answer.data.removed,true);

 code(()=>validateResult('unsubscribeOperation',{subscription:'sub-1',removed:false}),CODES.INVALID_INPUT);
 code(()=>validateResult('unsubscribeOperation',{subscription:'sub-1'}),CODES.INVALID_INPUT);
 code(()=>validateResult('unsubscribeOperation',{removed:true}),CODES.INVALID_INPUT);
 code(()=>validateResult('unsubscribeOperation',{subscription:'sub-1',removed:true,
  operationId:'op-1'}),CODES.INVALID_INPUT);
});

test('the size budget is charged in UTF-8 bytes, not in JavaScript string length',()=>{
 assert.equal(encodedBytes('plain ascii'),11);
 assert.equal(encodedBytes('e\u0301'),3);
 assert.equal(encodedBytes('\u00e9'),2);
 assert.equal(encodedBytes('\u6f22'),3);
 assert.equal(encodedBytes('\u{1F697}'),4);

 const cjk='\u6f22'.repeat(3900);
 assert.equal(encodedBytes(cjk),11700);
 validateBoundedJson({text:cjk});

 /* 500 strings of 3900 CJK characters are about 5.85 MB encoded while their
    JavaScript length is 1.95 M, which string-length accounting admits. */
 code(()=>validateBoundedJson({items:new Array(500).fill(cjk)}),CODES.LIMIT_EXCEEDED);
 /* The same shape in ascii is 1.95 MB encoded and still admitted, so the limit
    refuses encoded size rather than character count. */
 validateBoundedJson({items:new Array(500).fill('x'.repeat(3900))});
});

test('a workspace role is presentation, not authorization',()=>{
 const engineer=rolePresentation('engineer');
 assert.equal(engineer.role,'engineer');
 assert.equal(engineer.label,'Engineer');
 assert.match(engineer.note,/Presentation only/);
 assert.ok(Object.isFrozen(engineer));
 code(()=>rolePresentation('admin'),CODES.INVALID_INPUT);
});

const execIdentity=(overrides={})=>({version:1,workspaceId:'ws-1',projectId:'prj-1',sessionGeneration:3,sessionId:'session-1',providerId:'native-service',mode:'native-host',...overrides});
const execProvider=(mode='native-host',overrides={})=>({version:1,mode,descriptor:{id:'native-service',version:'1.0.0',health:'unknown',authorization:{state:'granted',grantId:grant},capabilities:['run-batch','observe'],unsupported:[{capability:'step',reason:'Fixed batch only'}],...overrides}});
const execEvent=(overrides={})=>({version:1,identity:execIdentity(),sequence:0,timestamp:{clockDomain:'simulation',timeMs:10},type:'signal',payload:{value:1},...overrides});

test('execution identity and provider selection never silently fall back',()=>{
 const identity=execIdentity(),native=execProvider();
 const synthetic=execProvider('synthetic',{id:'reference',capabilities:['run','step'],unsupported:[]});
 assert.equal(selectExecutionProvider(identity,[synthetic,native]).mode,'native-host');
 code(()=>selectExecutionProvider(identity,[synthetic]),CODES.CONFLICT);
 code(()=>selectExecutionProvider(identity,[native,native]),CODES.CONFLICT);
 code(()=>selectExecutionProvider(identity,[execProvider('recorded')]),CODES.CONFLICT);
 code(()=>createExecutionIdentity(execIdentity({version:2})),CODES.UNSUPPORTED_VERSION);
 code(()=>createExecutionIdentity(execIdentity({sessionGeneration:2**53})),CODES.LIMIT_EXCEEDED);
 assert.ok(Object.isFrozen(createExecutionIdentity(identity)));
});

test('execution availability respects authorization, lifecycle and exact declared capabilities',()=>{
 const identity=execIdentity(),native=execProvider();
 assert.deepEqual(executionAvailability(identity,native,'run','ready'),{enabled:true,reason:null,capability:'run-batch'});
 for(const state of ['paused','stopped'])assert.equal(executionAvailability(identity,native,'run',state).enabled,false);
 assert.equal(executionAvailability(identity,native,'pause','running').enabled,false);
 assert.equal(executionAvailability(identity,native,'stop','running').enabled,false);
 assert.equal(executionAvailability(identity,native,'step','ready').reason,'Fixed batch only');
 assert.equal(executionAvailability(identity,native,'observe','completed').enabled,true);
 const noGrant=execProvider('native-host',{authorization:{state:'not-requested',grantId:null}});
 assert.equal(executionAvailability(identity,noGrant,'run','ready').reason,'Host authorization required');
 assert.equal(executionAvailability(identity,execProvider('native-host',{health:'unavailable'}),'run','ready').enabled,false);
 const replay=execProvider('recorded',{capabilities:['import-recorded'],unsupported:[]});
 assert.equal(executionAvailability(execIdentity({mode:'recorded'}),replay,'run','ready').capability,'import-recorded');
 const model=execProvider('synthetic',{capabilities:['run','pause','stop','reset','step'],unsupported:[],authorization:{state:'not-requested',grantId:null}});
 const modelIdentity=execIdentity({mode:'synthetic'});
 assert.equal(executionAvailability(modelIdentity,model,'pause','running').enabled,true);
 assert.equal(executionAvailability(modelIdentity,model,'step','running').enabled,false);
 assert.equal(executionAvailability(modelIdentity,model,'step','paused').enabled,true);
});

test('execution routing request admits only declared fields and versions',()=>{
 const request={version:1,identity:execIdentity(),profileId:'native-service',action:'run'};
 assert.deepEqual(createExecutionRequest(request),request);
 assert.ok(Object.isFrozen(createExecutionRequest(request).identity));
 code(()=>createExecutionRequest({...request,path:'/tmp/source'}),CODES.INVALID_INPUT);
 code(()=>createExecutionRequest({...request,profileId:'../../source'}),CODES.INVALID_INPUT);
 code(()=>createExecutionRequest({...request,action:'shell'}),CODES.INVALID_INPUT);
 code(()=>createExecutionRequest({...request,version:3}),CODES.UNSUPPORTED_VERSION);
});

test('execution cursor refuses stale, foreign, skipped and backwards events without consuming sequence',()=>{
 const cursor=createExecutionCursor(execIdentity());
 assert.equal(cursor.accept(execEvent()).sequence,0);
 code(()=>cursor.accept(execEvent()),CODES.CONFLICT);
 code(()=>cursor.accept(execEvent({sequence:2})),CODES.CONFLICT);
 code(()=>cursor.accept(execEvent({sequence:1,identity:execIdentity({sessionGeneration:4})})),CODES.CONFLICT);
 code(()=>cursor.accept(execEvent({sequence:1,identity:execIdentity({mode:'recorded'})})),CODES.CONFLICT);
 code(()=>cursor.accept(execEvent({sequence:1,timestamp:{clockDomain:'simulation',timeMs:9}})),CODES.CONFLICT);
 assert.equal(cursor.nextSequence,1);
 assert.equal(cursor.accept(execEvent({sequence:1,timestamp:{clockDomain:'host',timeMs:0}})).sequence,1);
 assert.equal(cursor.accept(execEvent({sequence:2})).sequence,2);
 assert.equal(cursor.nextSequence,3);
 code(()=>createExecutionEvent(execEvent({payload:{value:Infinity}})),CODES.INVALID_INPUT);
 code(()=>createExecutionEvent(execEvent({timestamp:{clockDomain:'host',timeMs:-1}})),CODES.INVALID_INPUT);
});

test('published execution v1 fixture admits all four declared modes and deterministic event order',()=>{
 const fixture=JSON.parse(readFileSync(new URL('../examples/execution-contract-v1.json',import.meta.url),'utf8'));
 assert.equal(fixture.schema,'zarc-studio.execution-contract-fixture/1');
 assert.match(fixture.classification,/test-fixture-only/);
 assert.deepEqual(fixture.cases.map(item=>item.identity.mode),EXECUTION_MODES);
 const providers=fixture.cases.map(item=>createExecutionProvider(item.provider));
 for(const item of fixture.cases){
  const identity=createExecutionIdentity(item.identity);
  const provider=selectExecutionProvider(identity,providers);
  assert.deepEqual(createExecutionRequest(item.request),item.request);
  assert.equal(executionAvailability(identity,provider,'run','ready').capability,item.expected.readyRun);
  assert.equal(executionAvailability(identity,provider,'step','paused').enabled,item.expected.pausedStep);
  assert.equal(executionAvailability(identity,provider,'stop','running').enabled,item.expected.runningStop);
  code(()=>selectExecutionProvider(identity,providers.filter(p=>p.descriptor.id!==identity.providerId)),CODES.CONFLICT);
 }
 const cursor=createExecutionCursor(fixture.events[0].identity);
 cursor.accept(fixture.events[0]);
 code(()=>cursor.accept({...fixture.events[1],identity:{...fixture.events[1].identity,sessionGeneration:2}}),CODES.CONFLICT);
 assert.equal(cursor.nextSequence,1);
 for(const event of fixture.events.slice(1))assert.deepEqual(cursor.accept(event),event);
 assert.equal(cursor.nextSequence,fixture.events.length);
});

test('sustained host resource counters preserve scope and reject physical claims',()=>{
 const counters={user_s:1.5,system_s:0.25,peak_rss_kib:4096,major_faults:0,minor_faults:8};
 const usage={scope:'LINUX_HOST_SUPERVISOR_AND_REAPED_CHILDREN',peak_rss_scope:'PROCESS_LIFETIME_HIGH_WATER_NOT_AGGREGATE',
  ecu_resources:'NOT MEASURED',gpu_resources:'NOT MEASURED',supervisor:counters,reaped_children:{...counters}};
 assert.deepEqual(validateSustainedHostUsage(usage),usage);
 for(const bad of [{...usage,gpu_resources:'PASS'},{...usage,supervisor:{...counters,user_s:-1}},
  {...usage,reaped_children:{...counters,peak_rss_kib:1.5}},{...usage,extra:true}])assert.throws(()=>validateSustainedHostUsage(bad));
});

test('grant timing distinguishes logical hours from actual producer windows',()=>{
 const value={scope:'AFTER_ECU_READY_TO_FINAL_COMMITTED_GRANT',clock:'HOST_MONOTONIC_NS',grants:3600,
  elapsed_ns:3600e9,max_grant_interval_ns:1e9,sha256:'a'.repeat(64),physical_timing:'NOT ASSERTED'};
 assert.equal(validateGrantHostTiming(value,3600,'PASS_SCOPED'),value);
 const fast={...value,elapsed_ns:3000e9};
 assert.equal(validateGrantHostTiming(fast,3600,'INSUFFICIENT_DURATION'),fast);
 for(const [timing,count,verdict] of [[fast,3600,'PASS_SCOPED'],[value,3599,'PASS_SCOPED'],
  [{...value,max_grant_interval_ns:1},3600,'PASS_SCOPED'],[{...value,physical_timing:'PASS'},3600,'PASS_SCOPED'],
  [{...value,elapsed_ns:Infinity},3600,'PASS_SCOPED'],[{...value,sha256:'bad'},3600,'PASS_SCOPED']])
  assert.throws(()=>validateGrantHostTiming(timing,count,verdict));
});

/* PRD-245 (audit 2026-12-24): the plain-object rule had ~46 hand-written copies
   across core/, services/ and lab/, all of which rejected a null-prototype object
   while this module's exported `isPlainObject` accepts one. Both rules are kept —
   they answer different questions — but each now has exactly one implementation
   and a consumer picks one by name. These two tests pin the semantics and refuse a
   new restatement in any tree that is allowed to import core/. */
test('the strict and permissive plain-object rules differ only on a null prototype',()=>{
  for(const value of [{},Object.assign(Object.create(null),{a:1}),[],[1],new Date(),null,undefined,0,'',true,()=>({})]){
    const label=(value===null?'null':value===undefined?'undefined':typeof value)+'/proto='+(value===null||value===undefined?'-':Object.getPrototypeOf(value)===null?'null':'other');
    assert.equal(isPlainObject(value),isStrictPlainObject(value)||(Object.getPrototypeOf(value??{})===null),'both rules agree except on a null prototype: '+label);
  }
  assert.equal(isStrictPlainObject({}),true);
  assert.equal(isPlainObject({}),true);
  assert.equal(isStrictPlainObject(Object.create(null)),false,'the strict rule refuses a null prototype');
  assert.equal(isPlainObject(Object.create(null)),true,'the permissive rule accepts a parsed null-prototype object');
  assert.equal(isStrictPlainObject(Object.assign(Object.create(null),{a:1})),false);
  assert.equal(isPlainObject(Object.assign(Object.create(null),{a:1})),true);
  for(const value of [null,undefined,[],[1],new Date(),0,'',true,()=>({})]){
    assert.equal(isStrictPlainObject(value),false,'strict rejects '+typeof value);
    assert.equal(isPlainObject(value),false,'permissive rejects '+typeof value);
  }
});

// A standalone restatement of the prototype comparison under a predicate-shaped name.
const PLAIN_OBJECT_RESTATEMENT=
 /^\s*(?:const|let|var)\s+(?:plain|isPlain|isPlainObject|plainObject|object|obj|isObj|isObject|isRecord)\s*=\s*\(?[A-Za-z_$][\w$]*\)?\s*=>[^\n]*Object\.getPrototypeOf\([^\n]*Object\.prototype/;
// Every remaining restatement, named, with the reason it cannot import the helper.
const PLAIN_OBJECT_EXCEPTIONS=new Map([
 ['diagnostics/dtc.mjs','the diagnostics layer declares may_import:[] in architecture/boundaries.json, so reaching core/contracts.mjs needs an owner-approved admitted edge'],
 ['diagnostics/export.mjs','the diagnostics layer declares may_import:[] in architecture/boundaries.json, so reaching core/contracts.mjs needs an owner-approved admitted edge'],
 ['diagnostics/fault-tree.mjs','the diagnostics layer declares may_import:[] in architecture/boundaries.json, so reaching core/contracts.mjs needs an owner-approved admitted edge'],
 ['diagnostics/history.mjs','the diagnostics layer declares may_import:[] in architecture/boundaries.json, so reaching core/contracts.mjs needs an owner-approved admitted edge'],
 ['diagnostics/injection.mjs','the diagnostics layer declares may_import:[] in architecture/boundaries.json, so reaching core/contracts.mjs needs an owner-approved admitted edge'],
 ['diagnostics/lifecycle.mjs','the diagnostics layer declares may_import:[] in architecture/boundaries.json, so reaching core/contracts.mjs needs an owner-approved admitted edge'],
 ['diagnostics/session.mjs','the diagnostics layer declares may_import:[] in architecture/boundaries.json, so reaching core/contracts.mjs needs an owner-approved admitted edge'],
]);
const RESTATEMENT_SKIP=new Set(['node_modules','.git','sdk','tests','docs','examples','evidence','public-site','assets']);

function firstPartyModules(dir,out=[]) {
 for(const entry of readdirSync(dir,{withFileTypes:true})) {
  if(entry.isDirectory()) { if(!RESTATEMENT_SKIP.has(entry.name)) firstPartyModules(join(dir,entry.name),out); }
  else if(entry.name.endsWith('.mjs')) out.push(join(dir,entry.name));
 }
 return out;
}

test('no module that may import core/ restates the plain-object predicate',()=>{
 const repo=fileURLToPath(new URL('..',import.meta.url));
 const restatements=[],importers=new Set();
 for(const abs of firstPartyModules(repo)) {
  const rel=relative(repo,abs).split('\\').join('/');
  if(rel==='core/contracts.mjs') continue;                 // the implementation itself
  const source=readFileSync(abs,'utf8');
  if(/from\s+'[^']*core\/contracts\.mjs'/.test(source)&&/is(Strict)?PlainObject/.test(source)) importers.add(rel);
  source.split('\n').forEach((line,index)=>{
   if(!PLAIN_OBJECT_RESTATEMENT.test(line)) return;
   if(PLAIN_OBJECT_EXCEPTIONS.has(rel)) return;
   restatements.push(rel+':'+(index+1));
  });
 }
 assert.deepEqual(restatements,[],'plain-object predicate restated instead of imported: '+restatements.join(', '));
 assert.ok(importers.size>=40,'the shared helpers must actually be in use, not merely exported: '+importers.size);
 for(const rel of PLAIN_OBJECT_EXCEPTIONS.keys()) {
  assert.ok(firstPartyModules(repo).some(abs=>relative(repo,abs).split('\\').join('/')===rel),
   'the diagnostics exception table names a file that no longer exists: '+rel);
 }
 // The reason strings above are prose, so they are checked against the committed layer table rather
 // than trusted: an exception is only valid while the module's own layer still forbids importing
 // core/. If an owner ever admits a diagnostics -> core edge, every entry here becomes a real
 // duplication defect and this assertion goes red to force the import instead of the restatement.
 const layers=JSON.parse(readFileSync(join(repo,'architecture','boundaries.json'),'utf8')).layers;
 for(const rel of PLAIN_OBJECT_EXCEPTIONS.keys()) {
  const owner=layers.find(layer=>(layer.files||[]).some(pattern=>{
   if(!pattern.endsWith('/*.mjs')) return false;
   const prefix=pattern.slice(0,-'*.mjs'.length);
   return rel.startsWith(prefix)&&!rel.slice(prefix.length).includes('/');
  }));
  assert.ok(owner,'the exception table names a module no layer in architecture/boundaries.json claims: '+rel);
  assert.ok(!(owner.may_import||[]).includes('core'),
   'the exception for '+rel+' is stale: its layer '+owner.id+' now may import core/, so the predicate must be imported from core/contracts.mjs instead of restated');
 }
});
