import {test} from 'node:test';
import assert from 'node:assert/strict';
import {CODES,StudioError,isStudioError,codeOf,describe,fail,expect} from '../core/errors.mjs';
import {Clock,MAX_STEP_MS,runSteps} from '../core/clock.mjs';
import {Bus,MAX_ERRORS} from '../core/bus.mjs';
import {SchemaRegistry} from '../core/schema.mjs';
const code=(operation,value)=>{try{operation();throw new Error('expected a failure')}catch(error){if(!isStudioError(error))throw error;assert.equal(error.code,value);return error}};

test('the error taxonomy refuses an uncatalogued code and an empty message',()=>{
 assert.ok(Object.isFrozen(CODES));
 assert.throws(()=>new StudioError('made-up','message'),/Unknown error code/);
 assert.throws(()=>new StudioError(CODES.CONFLICT,'   '),/requires a message/);
 const error=new StudioError(CODES.LIMIT_EXCEEDED,'Too many nodes',{limit:4});
 assert.equal(error.code,'limit-exceeded');
 assert.equal(error.details.limit,4);
 assert.equal(new StudioError(CODES.INTERNAL,'plain').details,null);
 assert.equal(isStudioError(error),true);
 assert.equal(isStudioError(new Error('x')),false);
});

test('describe and codeOf never lose a failure, even when it is not a StudioError',()=>{
 assert.equal(describe(new StudioError(CODES.CANCELLED,'Stopped')),'cancelled: Stopped');
 assert.equal(describe(new Error('boom')),'internal: boom');
 assert.equal(describe('text'),'internal: text');
 assert.equal(codeOf(new StudioError(CODES.CONFLICT,'Both')),'conflict');
 assert.equal(codeOf(new TypeError('nope')),CODES.INTERNAL);
 code(()=>fail(CODES.UNKNOWN_IDENTIFIER,'No such node'),CODES.UNKNOWN_IDENTIFIER);
 expect(true,CODES.INTERNAL,'never runs');
 code(()=>expect(false,CODES.INVALID_INPUT,'Must be set'),CODES.INVALID_INPUT);
});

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

test('the clock fires one tick per step and carries a partial step forward',()=>{
 const clock=new Clock();
 assert.equal(clock.advance(10),1);
 assert.equal(clock.advance(5),0);
 assert.equal(clock.state.pendingMs,5);
 assert.equal(clock.advance(5),1);
 assert.deepEqual(clock.state,{stepMs:10,ticks:2,elapsedMs:20,pendingMs:0,droppedMs:0});
 assert.equal(clock.seconds,0.02);
 assert.equal(clock.advance(30),3);
 assert.equal(clock.state.ticks,5);
 clock.reset();
 assert.deepEqual(clock.state,{stepMs:10,ticks:0,elapsedMs:0,pendingMs:0,droppedMs:0});
});

test('a long delta is clamped and the excess is accounted as dropped, not simulated',()=>{
 const clock=new Clock({stepMs:10});
 assert.equal(clock.advance(5000),MAX_STEP_MS/10);
 assert.deepEqual(clock.state,{stepMs:10,ticks:25,elapsedMs:250,pendingMs:0,droppedMs:4750});
});

test('maxTicks caps a burst and the unrun remainder is dropped rather than queued',()=>{
 const clock=new Clock({stepMs:10,maxTicks:3});
 assert.equal(clock.advance(250),3);
 assert.equal(clock.state.ticks,3);
 assert.equal(clock.state.pendingMs,0);
 assert.equal(clock.state.droppedMs,220);
});

test('the clock refuses a non-finite, negative or nonsensical configuration',()=>{
 code(()=>new Clock({stepMs:0}),CODES.INVALID_INPUT);
 code(()=>new Clock({stepMs:Number.NaN}),CODES.INVALID_INPUT);
 code(()=>new Clock({maxTicks:0}),CODES.INVALID_INPUT);
 code(()=>new Clock({maxTicks:65}),CODES.INVALID_INPUT);
 code(()=>new Clock().advance(-1),CODES.INVALID_INPUT);
 code(()=>new Clock().advance(Number.POSITIVE_INFINITY),CODES.INVALID_INPUT);
 code(()=>runSteps(new Clock(),null,0),CODES.INVALID_INPUT);
});

test('the same deltas produce the same state on any host, and runSteps is exact',()=>{
 const first=new Clock(),second=new Clock();
 for(const delta of [16,17,3,400,1,9]){first.advance(delta);second.advance(delta)}
 assert.deepEqual(first.state,second.state);
 const seen=[];
 const state=runSteps(new Clock(),(snapshot,index)=>seen.push([snapshot.ticks,index]),4);
 assert.equal(seen.length,4);
 assert.deepEqual(seen,[[1,0],[2,1],[3,2],[4,3]]);
 assert.equal(state.ticks,4);
 assert.equal(state.elapsedMs,40);
});

test('the bus delivers in publish order, breadth-first',()=>{
 const bus=new Bus(),seen=[];
 bus.subscribe('bus',payload=>seen.push(payload));
 bus.subscribe('ecu',payload=>{seen.push(payload);bus.publish('bus','echo-'+payload)});
 bus.publish('ecu','a');
 bus.publish('ecu','b');
 assert.equal(bus.publish('ecu','c'),true);
 assert.equal(bus.drain(3),3);
 assert.equal(bus.pending,3);
 assert.deepEqual(seen,['a','b','c']);
 assert.equal(bus.drain(),3);
 assert.deepEqual(seen,['a','b','c','echo-a','echo-b','echo-c']);
 assert.deepEqual(bus.state,{delivered:6,dropped:0,pending:0,errors:0,topics:['bus','ecu']});
});

test('a full queue reports a drop instead of growing without limit',()=>{
 const bus=new Bus({queueLimit:2});
 assert.equal(bus.publish('t',1),true);
 assert.equal(bus.publish('t',2),true);
 assert.equal(bus.publish('t',3),false);
 assert.equal(bus.state.dropped,1);
 assert.equal(bus.pending,2);
 assert.equal(bus.drain(1),1);
 assert.equal(bus.publish('t',4),true);
 assert.equal(bus.drain(),2);
 assert.equal(bus.state.delivered,3);
});

test('a throwing handler is isolated and the other subscribers still run',()=>{
 const bus=new Bus(),seen=[];
 bus.subscribe('t',()=>{throw new StudioError(CODES.CONFLICT,'Refused')});
 bus.subscribe('t',payload=>seen.push(payload));
 bus.publish('t','kept');
 assert.equal(bus.drain(),1);
 assert.deepEqual(seen,['kept']);
 assert.equal(bus.state.errors,1);
 assert.equal(bus.errors[0].topic,'t');
 assert.equal(bus.errors[0].reason,'conflict: Refused');
});

test('unsubscribe detaches one handler and is idempotent',()=>{
 const bus=new Bus(),seen=[];
 const off=bus.subscribe('t',payload=>seen.push(payload));
 bus.subscribe('t',payload=>seen.push(payload*2));
 bus.publish('t',1);
 bus.drain();
 assert.deepEqual(seen,[1,2]);
 assert.equal(off(),true);
 assert.equal(off(),false);
 bus.publish('t',3);
 bus.drain();
 assert.deepEqual(seen,[1,2,6]);
 assert.deepEqual(bus.state.topics,['t']);
});

test('nested drains cannot interleave subscriber delivery or bypass the outer drain budget',()=>{
 const bus=new Bus(),seen=[];
 bus.subscribe('t',payload=>{
  seen.push('first:'+payload);
  if(payload===1){
   bus.publish('t',3);
   bus.drain();
  }
 });
 bus.subscribe('t',payload=>seen.push('second:'+payload));
 bus.publish('t',1);bus.publish('t',2);
 assert.equal(bus.drain(1),1);
 assert.deepEqual(seen,['first:1','second:1']);
 assert.equal(bus.pending,2);
 assert.equal(bus.state.errors,1);
 assert.match(bus.errors[0].reason,/^conflict:/);
 assert.equal(bus.drain(),2);
 assert.deepEqual(seen,['first:1','second:1','first:2','second:2','first:3','second:3']);
});

test('reset cannot discard queued work from inside a subscriber',()=>{
 const bus=new Bus(),seen=[];
 bus.subscribe('t',payload=>{if(payload===1)bus.reset()});
 bus.subscribe('t',payload=>seen.push(payload));
 bus.publish('t',1);bus.publish('t',2);
 assert.equal(bus.drain(),2);
 assert.deepEqual(seen,[1,2]);
 assert.equal(bus.state.errors,1);
 assert.match(bus.errors[0].reason,/^conflict:/);
 assert.equal(bus.reset(),bus);
 assert.deepEqual(bus.state,{delivered:0,dropped:0,pending:0,errors:0,topics:[]});
});

test('failure retention is bounded without hiding the cumulative failure count',()=>{
 const bus=new Bus({errorLimit:2}),seen=[];
 bus.subscribe('t',payload=>{throw new Error('failure '+payload)});
 bus.subscribe('t',payload=>seen.push(payload));
 for(let i=1;i<=5;i++)bus.publish('t',i);
 assert.equal(bus.drain(),5);
 assert.deepEqual(seen,[1,2,3,4,5]);
 assert.equal(bus.state.errors,5);
 assert.equal(bus.discardedErrors,3);
 assert.deepEqual(bus.errors,[{topic:'t',reason:'internal: failure 4'},{topic:'t',reason:'internal: failure 5'}]);
 bus.reset();assert.equal(bus.discardedErrors,0);assert.equal(bus.state.errors,0);assert.deepEqual(bus.errors,[]);
});

test('invalid retention limits are refused',()=>{
 for(const errorLimit of [0,-1,1.5,Infinity,MAX_ERRORS+1]){
  assert.throws(()=>new Bus({errorLimit}),error=>error instanceof StudioError&&error.code===CODES.INVALID_INPUT);
 }
});

test('ordinary dispatch, unsubscribe, queue backpressure and error messages remain compatible',()=>{
 const bus=new Bus({queueLimit:2}),seen=[];
 const off=bus.subscribe('t',payload=>seen.push(payload));
 bus.subscribe('t',()=>{throw new StudioError(CODES.CONFLICT,'Refused')});
 assert.equal(bus.publish('t',1),true);assert.equal(bus.publish('t',2),true);assert.equal(bus.publish('t',3),false);
 assert.equal(bus.drain(1),1);assert.equal(off(),true);assert.equal(off(),false);
 assert.equal(bus.drain(),1);assert.deepEqual(seen,[1]);
 assert.deepEqual(bus.state,{delivered:2,dropped:1,pending:0,errors:2,topics:['t']});
 assert.deepEqual(bus.errors[0],{topic:'t',reason:'conflict: Refused'});
});

test('the bus refuses an empty topic, a non-function handler and a bad drain bound',()=>{
 const bus=new Bus();
 code(()=>bus.subscribe('',()=>{}),CODES.INVALID_INPUT);
 code(()=>bus.subscribe('t','handler'),CODES.INVALID_INPUT);
 code(()=>bus.publish('','x'),CODES.INVALID_INPUT);
 code(()=>bus.drain(0),CODES.INVALID_INPUT);
 code(()=>new Bus({queueLimit:1.5}),CODES.INVALID_INPUT);
});

test('a schema admits only a registered version and a document its validator accepts',()=>{
 const schemas=new SchemaRegistry();
 const valid=document=>document.version===1&&typeof document.name==='string'||'name must be a string';
 schemas.register('widget',1,{validate:valid});
 assert.deepEqual(schemas.versions('widget'),[1]);
 assert.equal(schemas.latest('widget'),1);
 const document={version:1,name:'Drive'};
 assert.equal(schemas.admit('widget',1,document),document);
 code(()=>schemas.admit('widget',9,{version:9}),CODES.UNSUPPORTED_VERSION);
 code(()=>schemas.admit('widget',1,{version:1}),CODES.INVALID_INPUT);
 code(()=>schemas.admit('ghost',1,{}),CODES.UNKNOWN_IDENTIFIER);
 code(()=>schemas.versions('ghost'),CODES.UNKNOWN_IDENTIFIER);
});

test('registration refuses a duplicate version, a bad name and a non-function hook',()=>{
 const schemas=new SchemaRegistry();
 schemas.register('widget',1);
 code(()=>schemas.register('widget',1),CODES.CONFLICT);
 code(()=>schemas.register('Widget',1),CODES.INVALID_INPUT);
 code(()=>schemas.register('widget',0),CODES.INVALID_INPUT);
 code(()=>schemas.register('widget',2,{step:'no'}),CODES.INVALID_INPUT);
 code(()=>schemas.register('widget',2,{validate:'no'}),CODES.INVALID_INPUT);
});

test('migration upgrades one registered step at a time and never downgrades',()=>{
 const schemas=new SchemaRegistry();
 schemas.register('widget',1,{step:document=>({version:2,name:document.name.toUpperCase()})});
 schemas.register('widget',2,{step:document=>({version:3,name:document.name,tags:[]})});
 schemas.register('widget',3);
 const result=schemas.migrate('widget',{version:1,name:'drive'},3);
 assert.deepEqual(result,{document:{version:3,name:'DRIVE',tags:[]},from:1,to:3,applied:[2,3]});
 const none=schemas.migrate('widget',{version:2,name:'X'},2);
 assert.deepEqual(none.applied,[]);
 assert.equal(none.document.version,2);
 code(()=>schemas.migrate('widget',{version:3,name:'X',tags:[]},1),CODES.CONFLICT);
 code(()=>schemas.migrate('widget',{version:7},7),CODES.UNSUPPORTED_VERSION);
 code(()=>schemas.migrate('widget',{version:1},9),CODES.UNSUPPORTED_VERSION);
 code(()=>schemas.migrate('widget',{name:'no version'},1),CODES.INVALID_INPUT);
 code(()=>schemas.migrate('ghost',{version:1},1),CODES.UNKNOWN_IDENTIFIER);
});

test('a migration whose step is missing, throws, or lies about the version is refused',()=>{
 const missing=new SchemaRegistry();
 missing.register('widget',1);
 missing.register('widget',2);
 code(()=>missing.migrate('widget',{version:1},2),CODES.UNSUPPORTED_VERSION);
 const throws=new SchemaRegistry();
 throws.register('widget',1,{step:()=>{throw new Error('cannot')}});
 throws.register('widget',2);
 const failed=code(()=>throws.migrate('widget',{version:1},2),CODES.CONFLICT);
 assert.match(failed.message,/Migration of widget from 1 failed/);
 const lying=new SchemaRegistry();
 lying.register('widget',1,{step:()=>({version:3})});
 lying.register('widget',2);
 code(()=>lying.migrate('widget',{version:1},2),CODES.INTERNAL);
});

const errorCode=code=>error=>error instanceof StudioError&&error.code===code;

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
