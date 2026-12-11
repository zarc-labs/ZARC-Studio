import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Clock,runSteps,MAX_STEP_MS} from '../core/clock.mjs';
import {SchemaRegistry} from '../core/schema.mjs';
import {CODES,StudioError} from '../core/errors.mjs';
const errorCode=code=>error=>error instanceof StudioError&&error.code===code;

test('explicit logical steps are not clamped by the wall-time input budget',()=>{
 const clock=new Clock({stepMs:MAX_STEP_MS*2});
 const seen=[];
 const result=runSteps(clock,(state,index)=>seen.push([state.ticks,state.elapsedMs,index]),3);
 assert.deepEqual(seen,[[1,500,0],[2,1000,1],[3,1500,2]]);
 assert.deepEqual(result,{stepMs:500,ticks:3,elapsedMs:1500,pendingMs:0,droppedMs:0});
});

test('explicit logical stepping preserves wall-time remainder and dropped-time accounting',()=>{
 const clock=new Clock({stepMs:10});
 clock.advance(5);clock.advance(MAX_STEP_MS+1);
 const previous=clock.state;
 const result=clock.step();
 assert.equal(result.ticks,previous.ticks+1);
 assert.equal(result.elapsedMs,previous.elapsedMs+10);
 assert.equal(result.pendingMs,previous.pendingMs);
 assert.equal(result.droppedMs,previous.droppedMs);
});

test('elapsed logical time is derived from tick identity rather than repeated addition',()=>{
 const clock=new Clock({stepMs:0.1});
 const result=runSteps(clock,null,10);
 assert.equal(result.ticks,10);
 assert.equal(result.elapsedMs,1);
 assert.equal(result.pendingMs,0);
});

test('migration validates its source even for a no-op, without running a rejected migration',()=>{
 let calls=0;
 const schemas=new SchemaRegistry();
 schemas.register('widget',1,{validate:d=>typeof d.name==='string'||'name required',step:d=>{calls++;return {version:2,name:String(d.name)}}});
 schemas.register('widget',2,{validate:d=>typeof d.name==='string'});
 assert.throws(()=>schemas.migrate('widget',{version:1,name:1},1),errorCode(CODES.INVALID_INPUT));
 assert.throws(()=>schemas.migrate('widget',{version:1,name:1},2),errorCode(CODES.INVALID_INPUT));
 assert.equal(calls,0);
});

test('migration validates every intermediate and final document before another step can run',()=>{
 let calls=0;
 const schemas=new SchemaRegistry();
 schemas.register('widget',1,{step:()=>({version:2,name:42})});
 schemas.register('widget',2,{validate:d=>typeof d.name==='string'||'name required',step:()=>{calls++;return {version:3,name:'valid'}}});
 schemas.register('widget',3,{validate:d=>typeof d.name==='string'});
 assert.throws(()=>schemas.migrate('widget',{version:1},3),errorCode(CODES.INVALID_INPUT));
 assert.equal(calls,0);
 assert.throws(()=>schemas.migrate('widget',{version:1},2),errorCode(CODES.INVALID_INPUT));
});

test('an unregistered intermediate version is refused before executing the step',()=>{
 let calls=0;
 const schemas=new SchemaRegistry();
 schemas.register('widget',1,{step:()=>{calls++;return {version:2}}});
 schemas.register('widget',3);
 assert.throws(()=>schemas.migrate('widget',{version:1},3),errorCode(CODES.UNSUPPORTED_VERSION));
 assert.equal(calls,0);
});

test('valid migration still returns the exact version trace and valid no-op identity',()=>{
 const schemas=new SchemaRegistry();
 schemas.register('widget',1,{validate:d=>typeof d.name==='string',step:d=>({version:2,name:d.name,tags:[]})});
 schemas.register('widget',2,{validate:d=>typeof d.name==='string'&&Array.isArray(d.tags)});
 const original={version:1,name:'valid'};
 const result=schemas.migrate('widget',original,2);
 assert.deepEqual(result,{document:{version:2,name:'valid',tags:[]},from:1,to:2,applied:[2]});
 assert.equal(schemas.migrate('widget',original,1).document,original);
});
