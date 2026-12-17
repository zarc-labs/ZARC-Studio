// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import test from 'node:test';
import assert from 'node:assert/strict';
import {DYNAMICS_MODELS,DYNAMICS_FIDELITY,dynamicsCatalog,admitDynamicsSelection,evaluateDynamics,createCoSimulation,convertTimebase,validateFaultInjection,FAULT_CONTEXTS} from '../lab/simulation-fidelity.mjs';

const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-9,`${a} != ${b}`);
const FAULT_LIMIT_DURATION=1001;

test('STU-SIM-003 admitted declarative dynamics catalog covers the five model families with published limits',()=>{
 assert.deepEqual([...DYNAMICS_MODELS],['tire','suspension','powertrain','energy','thermal']);
 const catalog=dynamicsCatalog();
 assert.equal(catalog.fidelity,DYNAMICS_FIDELITY);
 assert.equal(catalog.models.length,5);
 const json=JSON.stringify(catalog);
 assert.ok(json.includes('not a physical qualification'));
 for(const m of catalog.models){
  assert.equal(m.fidelity,DYNAMICS_FIDELITY);
  assert.ok(Object.keys(m.parameters).length>=2);
  for(const d of Object.values(m.parameters))assert.ok(d.min<d.max&&typeof d.unit==='string');
  assert.ok(m.published&&m.limitations.length>=2);
 }
 const selection=admitDynamicsSelection({model:'tire',parameters:{corneringStiffness:50000,peakFriction:1,ratedLoad:4000}});
 assert.equal(selection.fidelity,DYNAMICS_FIDELITY);
 assert.throws(()=>admitDynamicsSelection({model:'rocket',parameters:{}}));
 assert.throws(()=>admitDynamicsSelection({model:'tire',parameters:{corneringStiffness:50000,peakFriction:1}}));
 assert.throws(()=>admitDynamicsSelection({model:'tire',parameters:{corneringStiffness:50000,peakFriction:1,ratedLoad:4000,extra:1}}));
 assert.throws(()=>admitDynamicsSelection({model:'tire',parameters:{corneringStiffness:Infinity,peakFriction:1,ratedLoad:4000}}));
});

test('STU-SIM-003 model-specific evaluation stays deterministic inside published limits',()=>{
 const tire={corneringStiffness:50000,peakFriction:1,ratedLoad:8000};
 const slip={slipAngle:.1,verticalLoad:8000};
 const a=evaluateDynamics('tire',tire,slip),b=evaluateDynamics('tire',tire,slip);
 assert.deepEqual(a,b);close(a.lateralForceN,5000);assert.equal(a.saturated,false);
 const saturated=evaluateDynamics('tire',{corneringStiffness:200000,peakFriction:1,ratedLoad:4000},{slipAngle:.35,verticalLoad:4000});
 assert.equal(saturated.saturated,true);close(saturated.lateralForceN,4000);
 const suspension=evaluateDynamics('suspension',{springRate:20000,damping:2000,sprungMass:300,unsprungMass:40},{roadDisplacement:.1,bodyVelocity:0,bodyDisplacement:0,dtMs:100});
 assert.ok(Number.isFinite(suspension.bodyVelocityMps)&&suspension.dampingRatio>0);
 const powertrain=evaluateDynamics('powertrain',{peakEfficiency:.9,maxTorque:300,maxSpeedRpm:6000},{requestedTorque:100,speedRpm:3000});
 close(powertrain.mechanicalPowerW,100*2*Math.PI*3000/60);close(powertrain.electricalDrawW,powertrain.mechanicalPowerW/.9);
 const energy=evaluateDynamics('energy',{capacityKwh:50,socFloor:.1,socCeiling:.9},{demandedKwh:10,currentSoc:.5});
 close(energy.deliveredKwh,10);close(energy.newSoc,.3);close(energy.unmetKwh,0);
 const clipped=evaluateDynamics('energy',{capacityKwh:50,socFloor:.1,socCeiling:.9},{demandedKwh:50,currentSoc:.2});
 close(clipped.deliveredKwh,5);assert.ok(clipped.unmetKwh>0);
 const thermal=evaluateDynamics('thermal',{capacityJPerK:10000,coolingWPerK:10},{ambientC:20,currentC:20,heatW:1000,dtMs:100});
 close(thermal.temperatureRiseC,1000*.1/10000);
 assert.throws(()=>evaluateDynamics('tire',{...tire,peakFriction:2},slip),/published limits/);
 assert.throws(()=>evaluateDynamics('tire',tire,{...slip,slipAngle:.4}),/published limits/);
 assert.throws(()=>evaluateDynamics('tire',tire,{...slip,verticalLoad:-1}));
 assert.throws(()=>evaluateDynamics('powertrain',{peakEfficiency:.9,maxTorque:300,maxSpeedRpm:6000},{requestedTorque:400,speedRpm:3000}),/published limits/);
 assert.throws(()=>evaluateDynamics('energy',{capacityKwh:50,socFloor:.1,socCeiling:.9},{demandedKwh:1,currentSoc:.05}),/published band/);
 assert.throws(()=>evaluateDynamics('suspension',{springRate:200000,damping:100,sprungMass:100,unsprungMass:20},{roadDisplacement:.5,bodyVelocity:5,bodyDisplacement:1,dtMs:250}),/published domain/);
 assert.throws(()=>evaluateDynamics('tire',tire,{...slip,extra:1}));
});

function recorder(name,log){
 return {initialize(){},reset(){log.push(name+':reset');},step(dtMs,input){log.push(`${name}:${dtMs}`);},snapshot(){return {name};},close(){log.push(name+':close');}};
}
test('STU-SIM-005 co-simulation owns the master clock, orders participants and accounts declared offsets',()=>{
 const log=[];
 const sim=createCoSimulation({participants:[
  {id:'plant',clockDomain:'plant',timebaseMs:100,provider:recorder('plant',log)},
  {id:'brakes',clockDomain:'brakes',timebaseMs:50,offsetMs:0,provider:recorder('brakes',log)}],masterStepMs:100});
 assert.equal(sim.status,'ready');
 sim.tick({plant:{throttle:.5}});
 assert.deepEqual(log,['plant:reset','brakes:reset','plant:100','brakes:50','brakes:50']);
 const state=sim.state();
 assert.equal(state.master.ticks,1);assert.equal(state.master.elapsedMs,100);
 assert.equal(state.participants[0].localTimeMs,100);assert.equal(state.participants[1].subSteps,2);
 assert.deepEqual(state.participants.map(p=>p.driftMs),[0,0]);
 assert.equal(sim.status,'running');
 sim.tick({});
 assert.equal(sim.state().master.elapsedMs,200);
 sim.reset();
 const after=sim.state();
 assert.equal(after.master.ticks,0);assert.ok(after.participants.every(p=>p.localTimeMs===0&&p.subSteps===0));
 assert.equal(after.status,'ready');
 sim.close();
 assert.ok(log.includes('plant:close'));
 assert.throws(()=>createCoSimulation({participants:[{id:'x',clockDomain:'d',timebaseMs:30,provider:recorder('x',[])}]}),/divide the master step/);
 assert.throws(()=>createCoSimulation({participants:[{id:'x',clockDomain:'d',timebaseMs:100,provider:recorder('x',[])},{id:'x',clockDomain:'e',timebaseMs:100,provider:recorder('y',[])}]}),/Duplicate/);
 assert.throws(()=>createCoSimulation({participants:[{id:'x',clockDomain:'d',timebaseMs:100,provider:{}}]}),/Incomplete/);
 assert.throws(()=>createCoSimulation({participants:[{id:'x',clockDomain:'d',timebaseMs:100,provider:recorder('x',[])}],syncPolicy:'loose'}),/policy/);
});

test('STU-SIM-005 strict drift policy fails the run; reported policy keeps accounting; provider errors need reset',()=>{
 const log=[];
 const strict=createCoSimulation({participants:[{id:'laggard',clockDomain:'d',timebaseMs:100,offsetMs:50,provider:recorder('laggard',log)}],maxDriftMs:0,syncPolicy:'strict'});
 assert.throws(()=>strict.tick({}),/drift exceeded/);
 assert.equal(strict.status,'failed');
 assert.throws(()=>strict.tick({}),/not admitted in failed/);
 strict.reset();assert.equal(strict.status,'ready');
 const reported=createCoSimulation({participants:[{id:'laggard',clockDomain:'d',timebaseMs:100,offsetMs:50,provider:recorder('laggard',[])}],maxDriftMs:0,syncPolicy:'reported'});
 reported.tick({});
 assert.equal(reported.state().observedDriftMs,50);
 assert.equal(reported.state().participants[0].driftMs,50);
 const broken={initialize(){},reset(){},step(){throw Error('provider exploded')},snapshot(){return {}},close(){}};
 const failing=createCoSimulation({participants:[{id:'bad',clockDomain:'d',timebaseMs:100,provider:broken}]});
 assert.throws(()=>failing.tick({}),/provider exploded/);
 assert.equal(failing.status,'failed');
 assert.throws(()=>failing.tick({}),/not admitted in failed/);
});

test('STU-SIM-005 explicit timebase conversion is declared, exact and never inferred',()=>{
 const mapping={fromClockDomain:'plant',toClockDomain:'master',offsetMs:10,scaleNumerator:1,scaleDenominator:2};
 const r=convertTimebase(mapping,20);
 assert.equal(r.convertedMs,5);assert.equal(r.fromClockDomain,'plant');
 assert.equal(convertTimebase({...mapping,scaleNumerator:2,scaleDenominator:1},10).convertedMs,0);
 assert.throws(()=>convertTimebase(mapping,21),/integer result/);
 assert.throws(()=>convertTimebase(mapping,5),/integer result/);
 assert.throws(()=>convertTimebase({...mapping,offsetMs:-1},20));
 assert.throws(()=>convertTimebase({...mapping,scaleDenominator:0},20));
 assert.throws(()=>convertTimebase({...mapping,fromClockDomain:''},20));
 assert.throws(()=>convertTimebase({fromClockDomain:'a',toClockDomain:'b',offsetMs:0,scaleNumerator:1,scaleDenominator:1},-5));
 assert.throws(()=>convertTimebase(mapping,-1));
 assert.throws(()=>convertTimebase({...mapping,extra:1},20));
});

test('STU-SIM-007 failure injection is confined to virtual simulation or authorized isolated fixtures',()=>{
 const decision=validateFaultInjection({schema:'zarc-studio.fault-injection/1',target:'lamp',kind:'shutdown',durationTicks:5},{context:'virtual-simulation'});
 assert.equal(decision.admitted,true);
 assert.equal(decision.confinement,'virtual-simulation');
 assert.equal(validateFaultInjection({schema:'zarc-studio.fault-injection/1',target:'speed-sensor',kind:'stale',durationTicks:1},{context:'virtual-simulation'}).target,'speed-sensor');
 assert.equal(validateFaultInjection({schema:'zarc-studio.fault-injection/1',target:'body-to-relay',kind:'interruption',durationTicks:1},{context:'virtual-simulation'}).kind,'interruption');
 const authorized=validateFaultInjection({schema:'zarc-studio.fault-injection/1',target:'relay',kind:'shutdown',durationTicks:2,authorization:{state:'granted',grantId:'grant-1'}},{context:'isolated-fixture'});
 assert.equal(authorized.confinement,'isolated-fixture');
 for(const context of FAULT_CONTEXTS){
  for(const target of ['host','network-bridge','real-brake','physical-axle','native-runtime'])
   assert.throws(()=>validateFaultInjection({schema:'zarc-studio.fault-injection/1',target,kind:'shutdown',durationTicks:1},{context}),/confined|inventory|authorization/);
 }
 assert.throws(()=>validateFaultInjection({schema:'zarc-studio.fault-injection/1',target:'lamp',kind:'stale',durationTicks:1},{context:'virtual-simulation'}),/inventory/);
 assert.throws(()=>validateFaultInjection({schema:'zarc-studio.fault-injection/1',target:'gearbox',kind:'shutdown',durationTicks:1},{context:'virtual-simulation'}),/inventory/);
 assert.throws(()=>validateFaultInjection({schema:'zarc-studio.fault-injection/1',target:'lamp',kind:'shutdown',durationTicks:1},{context:'hardware'}),/confinement context/);
 assert.throws(()=>validateFaultInjection({schema:'zarc-studio.fault-injection/1',target:'lamp',kind:'shutdown',durationTicks:1,extra:1},{context:'virtual-simulation'}));
 assert.throws(()=>validateFaultInjection({schema:'other',target:'lamp',kind:'shutdown',durationTicks:1},{context:'virtual-simulation'}));
 assert.throws(()=>validateFaultInjection({schema:'zarc-studio.fault-injection/1',target:'lamp',kind:'shutdown',durationTicks:FAULT_LIMIT_DURATION},{context:'virtual-simulation'}));
 assert.throws(()=>validateFaultInjection({schema:'zarc-studio.fault-injection/1',target:'lamp',kind:'shutdown',durationTicks:0},{context:'virtual-simulation'}));
 assert.throws(()=>validateFaultInjection({schema:'zarc-studio.fault-injection/1',target:'lamp',kind:'reboot',durationTicks:1},{context:'virtual-simulation'}));
 assert.throws(()=>validateFaultInjection({schema:'zarc-studio.fault-injection/1',target:'relay',kind:'shutdown',durationTicks:1},{context:'isolated-fixture'}),/authorization/);
 assert.throws(()=>validateFaultInjection({schema:'zarc-studio.fault-injection/1',target:'relay',kind:'shutdown',durationTicks:1,authorization:{state:'denied',grantId:'g'}},{context:'isolated-fixture'}),/authorization/);
 assert.throws(()=>validateFaultInjection({schema:'zarc-studio.fault-injection/1',target:'relay',kind:'shutdown',durationTicks:1,authorization:{state:'granted',grantId:''}},{context:'isolated-fixture'}),/authorization/);
 assert.throws(()=>validateFaultInjection({schema:'zarc-studio.fault-injection/1',target:'lamp',kind:'shutdown',durationTicks:1,authorization:{state:'granted',grantId:'g'}},{context:'virtual-simulation'}),/does not carry/);
});