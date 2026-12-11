import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Bus,MAX_ERRORS} from '../core/bus.mjs';
import {CODES,StudioError} from '../core/errors.mjs';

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
