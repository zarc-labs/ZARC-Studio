import test from 'node:test';
import assert from 'node:assert/strict';
import {createDevelopmentService} from '../desktop/development.mjs';
test('development actions require trusted fixed configuration and separate debugger opt-in',async()=>{
 assert.throws(()=>createDevelopmentService({source:'relative',commit:'a'.repeat(40)}));
 assert.throws(()=>createDevelopmentService({source:'/trusted/source',commit:'main'}));
 const service=createDevelopmentService({source:'/trusted/source',commit:'a'.repeat(40)});
 assert.deepEqual(service.actions,['symbols','compile']);
 assert.throws(()=>service.run('debug'));
 assert.throws(()=>service.run('arbitrary command'));
 await service.close();
 assert.throws(()=>service.run('compile'));
 const debug=createDevelopmentService({source:'/trusted/source',commit:'a'.repeat(40),authorizeDebug:true});
 assert.deepEqual(debug.actions,['symbols','compile','debug']);
 await debug.close();
});
