/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// Typed communication surface tests (mission §25: publication/subscription,
// request/response, event delivery, service registration/discovery/lifecycle).
// These prove the Studio session contract only; the discovery/refusal
// vocabulary mirrors OAIF draft D05 vectors as a design reference (REVIEW_ONLY).
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createTypedCommunication,MESSAGE_SCHEMA,REGISTRATION_STATES} from '../services/runtime-typed-communication.mjs';
import {createMemoryLedger} from '../services/runtime-session-manager.mjs';

function surface(){
 const ledger=createMemoryLedger();
 const communication=createTypedCommunication({sessionId:'comm-test',ledger});
 communication.registerService({id:'vehicle.speed-service',contract:'test.service/1',revision:'1.0.0',
  publications:['zarc.test.speed'],requests:[{method:'get-speed',handler:()=>({speed:120})}],events:['zarc.test.alert']});
 communication.activate('vehicle.speed-service');
 communication.registerService({id:'vehicle.body-service',contract:'test.service/1',revision:'1.0.0',
  publications:['zarc.test.body'],requests:[],events:[]});
 communication.activate('vehicle.body-service');
 return {communication,ledger};
}

test('service registration, activation and discovery with explicit refusals',()=>{
 const {communication}=surface();
 const duplicate=communication.registerService({id:'vehicle.speed-service',contract:'test.service/1',revision:'1.0.0'});
 assert.equal(duplicate.status,'DUPLICATE_REGISTRATION');
 assert.equal(communication.discover({service:'vehicle.speed-service'}).status,'AVAILABLE');
 assert.equal(communication.discover({service:'vehicle.speed-service',revision:'2.0.0'}).status,'UNSUPPORTED_REVISION');
 assert.equal(communication.discover({service:'vehicle.speed-service',contract:'other/1'}).status,'UNSUPPORTED_CONTRACT');
 assert.equal(communication.discover({service:'vehicle.missing'}).status,'UNKNOWN_SERVICE');
 communication.deactivate('vehicle.speed-service');
 assert.equal(communication.discover({service:'vehicle.speed-service'}).status,'UNAVAILABLE');
 assert.equal(communication.activate('vehicle.speed-service').status,'ACTIVE');
 assert.equal(communication.deregister('vehicle.body-service').status,'DEREGISTERED');
 assert.equal(communication.discover({service:'vehicle.body-service'}).status,'UNKNOWN_SERVICE');
 assert.deepEqual(REGISTRATION_STATES,['REGISTERED','ACTIVE','UNAVAILABLE','DEREGISTERED']);
});

test('publication and subscription deliver typed payloads only',()=>{
 const {communication}=surface();
 const received=[];
 assert.equal(communication.subscribe({service:'vehicle.body-service',topic:'zarc.test.speed',handler:value=>received.push(value)}).status,'SUBSCRIBED');
 assert.throws(()=>communication.subscribe({service:'vehicle.body-service',topic:'zarc.test.unknown',handler:()=>{}}),/not declared/);
 const published=communication.publish({from:'vehicle.speed-service',topic:'zarc.test.speed',payload:120,type:'number'});
 assert.equal(published.status,'OK');
 assert.deepEqual(published.delivered,['vehicle.body-service']);
 assert.deepEqual(received,[120]);
 // Type mismatches and undeclared publishers are refused, never coerced.
 assert.throws(()=>communication.publish({from:'vehicle.speed-service',topic:'zarc.test.speed',payload:'120',type:'number'}),/does not match/);
 assert.throws(()=>communication.publish({from:'vehicle.body-service',topic:'zarc.test.speed',payload:1,type:'number'}),/does not declare the topic/);
 assert.throws(()=>communication.publish({from:'vehicle.missing',topic:'zarc.test.speed',payload:1,type:'number'}),/unknown publisher/);
});

test('event delivery reaches declared event subscribers',()=>{
 const {communication}=surface();
 const events=[];
 communication.subscribe({service:'vehicle.body-service',topic:'zarc.test.alert',handler:(value,message)=>events.push({value,kind:message.kind})});
 const delivered=communication.deliver({from:'vehicle.speed-service',topic:'zarc.test.alert',payload:true,type:'boolean'});
 assert.equal(delivered.status,'OK');
 assert.deepEqual(events,[{value:true,kind:'event'}]);
 assert.throws(()=>communication.deliver({from:'vehicle.speed-service',topic:'zarc.test.speed',payload:1,type:'number'}),/does not declare the event topic/);
});

// Reported state must agree with what actually happened. `metrics.deliveries`
// was declared and exposed but never incremented, so it reported 0 for any
// number of real deliveries, and `metrics.events` was advanced twice per
// delivery (once here, once by the ledger record) while every other surface
// advanced it once.
test('reported delivery counters agree with the deliveries that actually happened',()=>{
 const {communication,ledger}=surface();
 communication.subscribe({service:'vehicle.body-service',topic:'zarc.test.alert',handler:()=>{}});
 const before=communication.inspect().metrics;
 assert.equal(before.deliveries,0,'no delivery has happened yet');
 for(let index=0;index<3;index+=1)communication.deliver({from:'vehicle.speed-service',topic:'zarc.test.alert',payload:true,type:'boolean'});
 const after=communication.inspect().metrics;
 assert.equal(after.deliveries,3,'every delivered event message is counted');
 assert.equal(after.publications,before.publications,'a delivery is not a publication');
 // metrics.events tracks retained ledger events: one per record(), so the
 // three deliveries add exactly three ledger events and nothing more.
 assert.equal(after.events-before.events,3,'one retained ledger event per delivery, never two');
 assert.equal(after.events,ledger.entries().length,'metrics.events equals the retained ledger event count');
 // A refused delivery moves no counter: the emitter does not declare the topic.
 assert.throws(()=>communication.deliver({from:'vehicle.speed-service',topic:'zarc.test.speed',payload:1,type:'number'}),/does not declare the event topic/);
 assert.equal(communication.inspect().metrics.deliveries,3,'a refused delivery is not counted as a delivery');
 assert.equal(communication.inspect().metrics.events,ledger.entries().length,'a refusal writes no ledger event');
});

test('request and response complete with correlation and explicit refusals',async()=>{
 const {communication}=surface();
 const response=await communication.request({from:'vehicle.body-service',to:'vehicle.speed-service',method:'get-speed',payload:0,type:'integer'});
 assert.equal(response.status,'OK');
 assert.deepEqual(response.response,{speed:120});
 assert.match(response.correlation_id,/^[a-f0-9]{16}$/);
 const unknownMethod=await communication.request({from:'vehicle.body-service',to:'vehicle.speed-service',method:'nope',payload:0,type:'integer'});
 assert.equal(unknownMethod.status,'UNKNOWN_METHOD');
 const unknownService=await communication.request({from:'vehicle.body-service',to:'vehicle.missing',method:'get-speed',payload:0,type:'integer'});
 assert.equal(unknownService.status,'UNKNOWN_SERVICE');
 communication.deactivate('vehicle.speed-service');
 const unavailable=await communication.request({from:'vehicle.body-service',to:'vehicle.speed-service',method:'get-speed',payload:0,type:'integer'});
 assert.equal(unavailable.status,'UNAVAILABLE');
});

test('deadline refusal surfaces as an explicit result',async()=>{
 const {communication}=surface();
 communication.registerService({id:'vehicle.slow-service',contract:'test.service/1',revision:'1.0.0',
  publications:[],requests:[{method:'slow',handler:()=>new Promise(resolve=>setTimeout(()=>resolve({done:true}),50))}],events:[]});
 communication.activate('vehicle.slow-service');
 const result=await communication.request({from:'vehicle.body-service',to:'vehicle.slow-service',method:'slow',payload:0,type:'integer',deadline_ms:1});
 assert.equal(result.status,'DEADLINE_EXCEEDED');
 assert.match(result.error,/deadline exceeded/);
});

test('the deadline timer is cleared once the request settles',async()=>{
 const {communication}=surface();
 communication.registerService({id:'vehicle.slow-service',contract:'test.service/1',revision:'1.0.0',
  publications:[],requests:[{method:'slow',handler:()=>new Promise(resolve=>setTimeout(()=>resolve({done:true}),5))}],events:[]});
 communication.activate('vehicle.slow-service');
 const timeouts=()=>process.getActiveResourcesInfo().filter(kind=>kind==='TIMEOUT').length;
 const before=timeouts();
 const result=await communication.request({from:'vehicle.body-service',to:'vehicle.slow-service',method:'slow',payload:0,type:'integer',deadline_ms:60000});
 assert.equal(result.status,'OK');
 assert.ok(timeouts()<=before,'the long deadline timer must not outlive the settled request');
});

test('the closed session refuses further operations and records evidence',()=>{
 const {communication,ledger}=surface();
 communication.subscribe({service:'vehicle.body-service',topic:'zarc.test.speed',handler:()=>{}});
 const inspection=communication.inspect();
 assert.equal(inspection.schema,MESSAGE_SCHEMA);
 assert.equal(inspection.services.length,2);
 assert.ok(inspection.metrics.publications>=0);
 assert.ok(ledger.entries().some(entry=>entry.event.status==='REGISTERED'));
 assert.ok(ledger.entries().some(entry=>entry.event.status==='SUBSCRIBED'));
 assert.equal(communication.close().status,'CLOSED');
 assert.equal(communication.close().status,'ALREADY_CLOSED');
 assert.throws(()=>communication.discover({service:'vehicle.speed-service'}),/session is closed/);
 assert.throws(()=>communication.registerService({id:'x.y',contract:'c/1',revision:'1.0.0'}),/session is closed/);
});