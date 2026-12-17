// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createProvider} from '../core/contracts.mjs';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {Project, ReferenceProvider, Recorder, scenario, ecu} from '../lab/domain.mjs';
import {SimulationEngine, replayScenario, MAX_SCENARIO_STEPS} from '../lab/simulation-engine.mjs';
import {createReferenceSimulation, BehaviouralReferenceProvider, REFERENCE_DESCRIPTOR, REFERENCE_METADATA} from '../lab/simulation-reference.mjs';
import {PERIPHERAL_LIMITS} from '../lab/virtual-hardware.mjs';
const signals=e=>e.snapshot().model.hardware.signals;
const fault=(target,kind,durationTicks)=>({target,kind,durationTicks});
const input={throttle:.6,brake:0,steering:.2,switch:1,pwm:6500,analogV:2.5};

test('provider-independent lifecycle and exact clock, no renderer or wall time',()=>{
 let ticks=0,seed,closed=false;
 const provider={initialize(config,s){seed=s;assert.equal(config,'fixture')},reset(){ticks=0},step(dt){assert.equal(dt,10);ticks++},snapshot(){return {ticks}},close(){closed=true}};
 const e=new SimulationEngine(provider,'fixture',{stepMs:10,seed:42});assert.equal(seed,42);
 assert.throws(()=>e.step());assert.equal(e.snapshot().clock.ticks,0);
 assert.equal(e.singleStep().clock.elapsedMs,10);assert.equal(e.status,'paused');assert.throws(()=>e.step());
 e.resume();e.step();e.pause();assert.equal(e.singleStep().model.ticks,3);e.stop();e.start();e.step();e.stop();
 assert.equal(e.snapshot().clock.elapsedMs,40);e.reset();assert.equal(e.snapshot().model.ticks,0);assert.equal(e.snapshot().clock.ticks,0);
 e.close();e.close();assert.ok(closed);assert.throws(()=>e.start());
});
test('provider observation failures invalidate every lifecycle operation until reset',()=>{
 const actions=[
  [()=>{},e=>e.start()],
  [e=>e.start(),e=>e.pause()],
  [e=>{e.start();e.pause()},e=>e.resume()],
  [e=>e.start(),e=>e.stop()],
  [()=>{},e=>e.reset()],
  [()=>{},e=>e.restore({version:1,stepMs:100,ticks:0,provider:{}})],
  [()=>{},e=>e.snapshot()],
  [e=>e.start(),e=>e.step()],
 ];
 for(const [prepare,observe] of actions){
  let failSnapshot=false;
  const provider={
   initialize(){},reset(){},step(){},close(){},restore(){},
   snapshot(){if(failSnapshot)throw Error('observation unavailable');return {ok:true}},
  };
  const engine=new SimulationEngine(provider,{});
  prepare(engine);
  failSnapshot=true;
  assert.throws(()=>observe(engine),/observation unavailable/);
  assert.equal(engine.status,'failed');
  assert.throws(()=>engine.start(),/not admitted in failed/);
  failSnapshot=false;
  assert.deepEqual(engine.reset().model,{ok:true});
  assert.equal(engine.status,'ready');
  engine.close();
 }
 const engine=new SimulationEngine({
  initialize(){},reset(){},step(){},close(){},
  snapshot(){return {nonserializable:()=>{}}},
 },{});
 assert.throws(()=>engine.start(),{name:'DataCloneError'});
 assert.equal(engine.status,'failed');
});

test('same project, seed and inputs yield identical full frames after reset',()=>{
 const inputs=Array.from({length:80},(_,i)=>({...input,button:i%2,throttle:i<50?.5:0,brake:i>=50?.3:0,faults:i===12?[fault('speed-sensor','stale',4)]:[]}));
 const e=createReferenceSimulation(new Project(),{seed:123});const a=replayScenario(e,inputs,{captureLimit:80});const b=replayScenario(e,inputs,{captureLimit:80});
 assert.deepEqual(a,b);assert.equal(a.final.clock.elapsedMs,8000);assert.equal(a.final.model.vehicle.timeMs,8000);
 const other=replayScenario(createReferenceSimulation(new Project(),{seed:124}),inputs,{captureLimit:80});
 assert.notEqual(a.frames[0].model.hardware.signals.temperatureSensor.value,other.frames[0].model.hardware.signals.temperatureSensor.value);
});
test('renderer cadence independence: pauses, inspections and single steps do not change logical output',()=>{
 const seq=Array.from({length:12},(_,i)=>({...input,button:i%2}));const a=createReferenceSimulation();const b=createReferenceSimulation();
 a.start();for(const x of seq)a.step(x);a.stop();
 b.singleStep(seq[0]);for(const x of seq.slice(1)){b.snapshot();b.resume();b.pause();b.singleStep(x);b.snapshot();}b.stop();
 assert.deepEqual(a.snapshot(),b.snapshot());
});
test('legacy vehicle dynamics and scenario API unchanged when no hardware fault is applied',()=>{
 const p=new Project(), old=new ReferenceProvider(), e=createReferenceSimulation(p);e.start();
 const sequence=Array.from({length:15},()=>input);
 for(const x of sequence){const state=old.step(p.snapshot(),x);assert.deepEqual(e.step(x).model.vehicle,state);}
 assert.deepEqual(scenario(p,sequence).final,e.snapshot().model.vehicle);
});
test('GPIO, ADC/DAC, PWM, timer, button edges and actuators have bounded units',()=>{
 const e=createReferenceSimulation();assert.equal(signals(e).timer.value,0);e.start();e.step({...input,button:1});
 const s=signals(e);assert.equal(s.gpioInput.value,1);assert.equal(s.gpioOutput.value,1);assert.equal(s.relay.value,1);assert.equal(s.lamp.value,1);
 assert.equal(s.adc.value,32768);assert.equal(s.dac.value,Math.round(.65*PERIPHERAL_LIMITS.dac));assert.equal(s.pwm.value,6500);assert.equal(s.timer.value,100);assert.equal(s.counter.value,1);assert.ok(s.motor.value>0);assert.ok(s.fan.value>0);assert.ok(s.batterySoc.value<.8);
 e.step({...input,button:1});assert.equal(signals(e).counter.value,1);e.step({...input,button:0});e.step({...input,button:1});assert.equal(signals(e).counter.value,2);
});
test('bounded isolated stale sensor blocks drive and recovers at exact tick',()=>{
 const e=createReferenceSimulation();e.start();e.step({...input,faults:[fault('speed-sensor','stale',2)]});
 assert.equal(signals(e).speedSensor.quality,'stale');assert.equal(signals(e).speedSensor.value,null);assert.equal(signals(e).lamp.value,1);assert.equal(e.snapshot().model.vehicle.speed,0);
 e.step(input);assert.equal(signals(e).speedSensor.quality,'stale');e.step(input);assert.equal(signals(e).speedSensor.quality,'valid');assert.ok(e.snapshot().model.vehicle.speed>0);assert.deepEqual(e.snapshot().model.hardware.faults,[]);
});
test('interruption isolates logical link without changing the source GPIO',()=>{
 const e=createReferenceSimulation();e.start();e.step({...input,faults:[fault('body-to-relay','interruption',1)]});
 assert.equal(signals(e).gpioOutput.value,1);assert.equal(signals(e).relay.value,0);assert.equal(signals(e).lamp.value,0);assert.equal(e.snapshot().model.hardware.connections['body-to-relay'],'unavailable');assert.ok(e.snapshot().model.vehicle.speed>0);
 e.step(input);assert.equal(signals(e).lamp.value,1);
});
test('shutdown marks dependent fixture components unavailable, recovery restores service',()=>{
 const e=createReferenceSimulation();e.start();e.step({...input,faults:[fault('body-ecu','shutdown',2)]});assert.equal(signals(e).lamp.quality,'unavailable');assert.equal(signals(e).fan.value,null);assert.equal(signals(e).motor.quality,'valid');
 e.step(input);e.step(input);assert.equal(signals(e).lamp.value,1);assert.equal(signals(e).timer.value,100);
 e.step({...input,powerEnabled:0});assert.equal(signals(e).supplyVoltage.quality,'unavailable');assert.equal(signals(e).speedSensor.value,null);assert.equal(signals(e).motor.value,null);
});
test('project availability is reused and frozen for each run',()=>{
 const p=new Project();p.remove(p.snapshot().services.find(s=>s.id==='drive').ecu);const e=createReferenceSimulation(p);e.start();e.step(input);
 assert.equal(e.snapshot().model.projectAvailability.drive,false);assert.equal(e.snapshot().model.vehicle.speed,0);assert.equal(e.snapshot().model.projectSamples.find(s=>s.id==='acceleration').quality,'unavailable');assert.equal(signals(e).motor.value,0);
});
test('snapshots are detached; legacy Recorder accepts hardware and project samples',()=>{
 const e=createReferenceSimulation();e.start();const frame=e.step(input);frame.model.vehicle.speed=999;frame.model.hardware.signals.lamp.value=999;
 assert.notEqual(e.snapshot().model.vehicle.speed,999);assert.equal(signals(e).lamp.value,1);
 const r=new Recorder(1);r.add(e.snapshot().model.hardwareSamples);r.add(e.snapshot().model.projectSamples);assert.equal(r.export().dropped,1);
 assert.equal(e.snapshot().model.metadata.modelKind,'synthetic-behavioural');assert.equal(REFERENCE_DESCRIPTOR.authorization.state,'not-requested');assert.equal(REFERENCE_METADATA.deterministic,true);
});
test('invalid inputs never mutate time or state; fault admission is bounded',()=>{
 const e=createReferenceSimulation();e.start();const before=e.snapshot();
 for(const bad of [{pwm:10001},{analogV:NaN},{switch:true},{unknown:1},{faults:[fault('host','shutdown',1)]},{faults:[fault('lamp','shutdown',1001)]},{faults:[fault('lamp','shutdown',1),fault('lamp','shutdown',2)]},{faults:Array(9).fill(fault('lamp','shutdown',1))}]){
  assert.throws(()=>e.step(bad));assert.deepEqual(e.snapshot(),before);
 }
 assert.throws(()=>replayScenario(e,Array(MAX_SCENARIO_STEPS+1).fill({})));assert.throws(()=>replayScenario(e,[],{captureLimit:257}));
});
test('capture bound and reset remove previous faults and counters',()=>{
 const e=createReferenceSimulation();const r=replayScenario(e,Array.from({length:300},(_,i)=>({...input,button:i%2,faults:i===299?[fault('lamp','shutdown',10)]:[]})),{captureLimit:5});
 assert.equal(r.frames.length,5);assert.equal(r.dropped,295);assert.equal(r.final.clock.ticks,300);assert.equal(r.final.model.hardware.signals.lamp.quality,'unavailable');
 e.reset();assert.deepEqual(e.snapshot().model.hardware.faults,[]);assert.equal(signals(e).counter.value,0);assert.equal(signals(e).batterySoc.value,.8);assert.equal(signals(e).lamp.quality,'valid');
});
test('execution error invalidates session until reset',()=>{
 const p=new BehaviouralReferenceProvider();const e=new SimulationEngine(p,new Project().snapshot(),{stepMs:10});e.start();assert.throws(()=>e.step(input));assert.equal(e.status,'failed');assert.throws(()=>e.snapshot());e.reset();assert.equal(e.snapshot().clock.ticks,0);
});

test('maximum scenario run with capture disabled stays bounded',()=>{
 const e=createReferenceSimulation();const r=replayScenario(e,Array(MAX_SCENARIO_STEPS).fill({throttle:.1}),{captureLimit:0});
 assert.equal(r.frames.length,0);assert.equal(r.dropped,MAX_SCENARIO_STEPS);assert.equal(r.final.clock.ticks,MAX_SCENARIO_STEPS);assert.equal(r.final.model.vehicle.timeMs,MAX_SCENARIO_STEPS*100);
 assert.ok(Number.isFinite(r.final.model.vehicle.position));assert.ok(r.final.model.hardware.soc>=0);
});

 test('shared provider descriptor is admitted by the core contract',()=>{
  assert.deepEqual(createProvider(REFERENCE_DESCRIPTOR),REFERENCE_DESCRIPTOR);
 });
 test('separate headless processes produce byte-identical scenario output',()=>{
  const runner=fileURLToPath(new URL('../tools/simulation-headless.mjs',import.meta.url));
  const fixture=fileURLToPath(new URL('../examples/simulation-scenario.json',import.meta.url));
  const run=()=>spawnSync(process.execPath,[runner,fixture],{encoding:'utf8',timeout:15000,maxBuffer:2000000});
  const first=run(),second=run();assert.equal(first.status,0,first.stderr);assert.equal(second.status,0,second.stderr);
  assert.equal(first.stdout,second.stdout);assert.equal(JSON.parse(first.stdout).final.clock.ticks,8);
 });

test('configurable ECU peripherals propagate previous-tick values and reject invalid wiring',()=>{
 const project=new Project(), ecu=project.snapshot().ecus[0].id;
 const hardware={ports:[{id:'out',ecu,kind:'dac',direction:'output',initial:7},{id:'in',ecu,kind:'adc',direction:'input',initial:0},{id:'timer',ecu,kind:'timer',direction:'output',initial:0},{id:'edges',ecu,kind:'counter',direction:'output',initial:0}],connections:[{id:'wire',from:'out',to:'in'}]};
 const e=createReferenceSimulation(project,{hardware});e.start();
 const a=e.step({ports:{out:100,edges:1}}).model.peripherals;
 assert.equal(a.signals.in.value,7);assert.equal(a.signals.out.value,100);assert.equal(a.signals.timer.value,100);assert.equal(a.signals.edges.value,1);
 const b=e.step({ports:{out:200,edges:1}}).model.peripherals;assert.equal(b.signals.in.value,100);assert.equal(b.signals.edges.value,1);
 const before=e.snapshot();assert.throws(()=>e.step({ports:{in:5}}));assert.deepEqual(e.snapshot(),before);
 const c=e.step({peripheralFaults:[{target:'wire',kind:'interruption',durationTicks:1}]}).model.peripherals;assert.equal(c.signals.in.quality,'unavailable');
 assert.equal(e.step().model.peripherals.signals.in.value,200);
 assert.throws(()=>createReferenceSimulation(project,{hardware:{...hardware,connections:[{id:'bad',from:'in',to:'out'}]}}));
});
test('project ECU role mapping and configurable initial conditions',()=>{
 const p=new Project();const id=p.snapshot().ecus[0].id;p.remove(id);
 const e=createReferenceSimulation(p,{hardware:{roles:{'body-ecu':id},initial:{soc:.4,temperature:35,speed:5},ports:[{id:'pin',ecu:id,kind:'gpio',direction:'input',initial:1}]}});
 assert.equal(e.snapshot().model.vehicle.speed,5);assert.equal(e.snapshot().model.hardware.soc,.4);assert.equal(e.snapshot().model.hardware.temperature,35);
 e.start();const s=e.step({switch:1}).model;assert.equal(s.hardware.signals.lamp.quality,'unavailable');assert.equal(s.peripherals.signals.pin.quality,'unavailable');
 e.stop();e.reset();assert.equal(e.snapshot().model.vehicle.speed,5);
});
test('checkpoint restores exact RNG, active faults, peripheral and vehicle continuation transactionally',()=>{
 const e=createReferenceSimulation(new Project(),{seed:99});e.start();e.step({...input,faults:[fault('lamp','shutdown',3)]});e.pause();
 const checkpoint=JSON.parse(JSON.stringify(e.checkpoint())),before=e.snapshot();e.resume();const next=e.step(input);e.pause();
 assert.throws(()=>e.restore({...checkpoint,ticks:9}));assert.equal(e.snapshot().clock.ticks,2);
 assert.deepEqual(e.restore(checkpoint),before);e.resume();assert.deepEqual(e.step(input),next);
 const other=createReferenceSimulation(new Project(),{seed:98});assert.throws(()=>other.restore(checkpoint));assert.equal(other.snapshot().clock.ticks,0);
 const fresh=createReferenceSimulation(new Project(),{seed:99});assert.deepEqual(fresh.restore(checkpoint),before);
 const resumed=replayScenario(fresh,[input],{checkpoint});assert.equal(resumed.final.clock.ticks,2);assert.deepEqual(resumed.final.model,next.model);
});

test('unassigned ECU metadata cannot change simulation checkpoints or physics',()=>{
 const p=new Project(),e=createReferenceSimulation(p);e.singleStep(input);
 const checkpoint=e.checkpoint(),snapshot=e.snapshot();
 p.add(ecu('unused','Unassigned controller',0,0));
 const next=createReferenceSimulation(p);assert.deepEqual(next.restore(checkpoint),snapshot);
});
