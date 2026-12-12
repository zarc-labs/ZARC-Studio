import test from 'node:test';
import assert from 'node:assert/strict';
import {createProjectWorkspace,createProject,serializeProject} from '../lab/project.mjs';
import {createDevelopmentService,admitSemanticQuery,admitDebugAction,storedProjectContext,admitProjectBuild} from '../desktop/development.mjs';
test('development actions require trusted fixed configuration and separate debugger opt-in',async()=>{
 assert.throws(()=>createDevelopmentService({source:'relative',commit:'a'.repeat(40)}));
 assert.throws(()=>createDevelopmentService({source:'/trusted/source',commit:'main'}));
 const service=createDevelopmentService({source:'/trusted/source',commit:'a'.repeat(40)});
 assert.deepEqual(service.actions,['symbols','compile','documents','completion','definition','hover']);
 assert.throws(()=>service.run('debug'));
 assert.throws(()=>service.run('arbitrary command'));
 await service.close();
 assert.throws(()=>service.run('compile'));
 const debug=createDevelopmentService({source:'/trusted/source',commit:'a'.repeat(40),authorizeDebug:true});
 assert.deepEqual(debug.actions,['symbols','compile','documents','completion','definition','hover','debug']);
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
