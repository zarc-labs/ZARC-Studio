import test from 'node:test';
import assert from 'node:assert/strict';
import {createDevelopmentService,admitSemanticQuery} from '../desktop/development.mjs';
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
