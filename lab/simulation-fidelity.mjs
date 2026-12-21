// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* Simulation fidelity contracts:
   STU-SIM-003 — admitted declarative advanced-dynamics model descriptors
   (tire, suspension, powertrain, energy, thermal) with published limits and
   bounded deterministic evaluation. Never executable arbitrary code; never a
   claim of physical qualification.
   STU-SIM-005 — admitted co-simulation over a coordinator-owned master clock
   with explicit, declared clock synchronization, drift accounting and
   timebase conversion.
   STU-SIM-007 — failure-injection confinement: fault declarations are
   admitted only against the closed synthetic virtual fixture inventory, or
   against independently authorized isolated test fixtures; an admitted
   decision is applyable to the confined engine step input under a re-asserted
   confinement guard that fails closed. Breach detection is out of scope. */
import {Clock} from '../core/clock.mjs';
import {COMPONENTS,CONNECTIONS,FAULT_LIMITS} from './virtual-hardware.mjs';

function createSimulationFidelity(){
 const cp=x=>JSON.parse(JSON.stringify(x));
 const fail=m=>{throw new Error(m)};
 const plain=x=>x!==null&&typeof x==='object'&&!Array.isArray(x)&&[Object.prototype,null].includes(Object.getPrototypeOf(x));
 const fields=(x,keys)=>plain(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
 const finite=(x,lo,hi)=>typeof x==='number'&&Number.isFinite(x)&&x>=lo&&x<=hi;
 const text=x=>typeof x==='string'&&x.length>0&&x.length<=96;
 const ident=x=>text(x)&&/^[a-zA-Z0-9][a-zA-Z0-9._/-]{0,95}$/.test(x);
 const domain=x=>text(x)&&/^[A-Za-z0-9][A-Za-z0-9._:-]*$/.test(x);

 // ---- STU-SIM-003: declarative advanced dynamics -------------------------
 const DYNAMICS_FIDELITY='declarative-educational';
 const DYNAMICS_LIMITATIONS=[
  'Educational declarative fixture; uncalibrated and not a physical qualification',
  'Closed-form bounded evaluation only; no executable user model code',
  'Published parameter and input limits are the admission boundary, not measured envelopes'];
 const DYNAMICS={
  tire:{model:'linear-slip-tire/1',unit:'N',
   parameters:{corneringStiffness:{min:1000,max:200000,unit:'N/rad'},peakFriction:{min:0.1,max:1.5,unit:'1'},ratedLoad:{min:500,max:20000,unit:'N'}},
   inputs:{slipAngle:{min:-0.35,max:0.35,unit:'rad'},verticalLoad:{min:0,max:20000,unit:'N'}},
   published:{maxSlipAngleRad:0.35,lateralForceCap:'peakFriction * verticalLoad, saturated by the friction circle',saturating:'beyond the cap the reported force stays on the cap'},
   evaluate(p,v){const cap=p.peakFriction*v.verticalLoad,force=p.corneringStiffness*v.slipAngle;return {lateralForceN:Math.abs(force)>cap?Math.sign(force)*cap:force,saturated:Math.abs(force)>cap,forceCapN:cap,unit:'N'}}},
  suspension:{model:'quarter-car-step/1',unit:'m',
   parameters:{springRate:{min:5000,max:200000,unit:'N/m'},damping:{min:100,max:20000,unit:'N.s/m'},sprungMass:{min:100,max:2000,unit:'kg'},unsprungMass:{min:20,max:400,unit:'kg'}},
   inputs:{roadDisplacement:{min:-0.5,max:0.5,unit:'m'},bodyVelocity:{min:-5,max:5,unit:'m/s'},bodyDisplacement:{min:-1,max:1,unit:'m'},dtMs:{min:10,max:250,unit:'ms'}},
   published:{maxBodyDisplacementM:1,maxBodyVelocityMps:5,stability:'explicit Euler step; damping ratio is reported, not guaranteed stable'},
   evaluate(p,v){const dt=v.dtMs/1000,a=(-p.springRate*(v.bodyDisplacement-v.roadDisplacement)-p.damping*v.bodyVelocity)/p.sprungMass;const velocity=v.bodyVelocity+a*dt,displacement=v.bodyDisplacement+velocity*dt;
    if(!Number.isFinite(velocity)||!Number.isFinite(displacement)||Math.abs(displacement)>2||Math.abs(velocity)>20)fail('Suspension step left the published domain');
    return {accelerationMps2:a,bodyVelocityMps:velocity,bodyDisplacementM:displacement,dampingRatio:p.damping/(2*Math.sqrt(p.springRate*p.sprungMass)),unit:'m'}}},
  powertrain:{model:'efficiency-map/1',unit:'W',
   parameters:{peakEfficiency:{min:0.2,max:0.99,unit:'1'},maxTorque:{min:20,max:1000,unit:'N.m'},maxSpeedRpm:{min:1000,max:20000,unit:'rpm'}},
   inputs:{requestedTorque:{min:0,max:2000,unit:'N.m'},speedRpm:{min:0,max:20000,unit:'rpm'}},
   published:{maxRequestedTorqueNm:2000,maxSpeedRpm:20000,efficiencyBand:[0.2,0.99]},
   evaluate(p,v){if(v.requestedTorque>p.maxTorque||v.speedRpm>p.maxSpeedRpm)fail('Powertrain request outside published limits');const torque=Math.min(v.requestedTorque,p.maxTorque),mechanicalW=torque*2*Math.PI*v.speedRpm/60;return {mechanicalPowerW:mechanicalW,electricalDrawW:mechanicalW/p.peakEfficiency,deliveredTorqueNm:torque,unit:'W'}}},
  energy:{model:'battery-bounds/1',unit:'kWh',
   parameters:{capacityKwh:{min:1,max:200,unit:'kWh'},socFloor:{min:0,max:0.4,unit:'1'},socCeiling:{min:0.6,max:1,unit:'1'}},
   inputs:{demandedKwh:{min:0,max:50,unit:'kWh'},currentSoc:{min:0,max:1,unit:'1'}},
   published:{socBand:'[socFloor, socCeiling]',maxDemandKwh:50},
   evaluate(p,v){if(v.currentSoc<p.socFloor||v.currentSoc>p.socCeiling)fail('State of charge outside the published band');const available=p.capacityKwh*(v.currentSoc-p.socFloor),delivered=Math.min(v.demandedKwh,available);return {deliveredKwh:delivered,requestedKwh:v.demandedKwh,unmetKwh:v.demandedKwh-delivered,newSoc:v.currentSoc-delivered/p.capacityKwh,unit:'kWh'}}},
  thermal:{model:'first-order-lag/1',unit:'degC',
   parameters:{capacityJPerK:{min:100,max:100000,unit:'J/K'},coolingWPerK:{min:0.1,max:500,unit:'W/K'}},
   inputs:{ambientC:{min:-40,max:85,unit:'degC'},currentC:{min:-40,max:150,unit:'degC'},heatW:{min:0,max:50000,unit:'W'},dtMs:{min:10,max:1000,unit:'ms'}},
   published:{temperatureCeilingC:200,maxHeatW:50000},
   evaluate(p,v){const rise=(v.heatW-p.coolingWPerK*(v.currentC-v.ambientC))*v.dtMs/1000/p.capacityJPerK,next=v.currentC+rise;if(!Number.isFinite(next)||next>200||next<-60)fail('Thermal step left the published domain');return {temperatureC:next,temperatureRiseC:rise,unit:'degC'}}}
 };
 const dynamicsCatalog=()=>cp({schema:'zarc-studio.dynamics-catalog/1',fidelity:DYNAMICS_FIDELITY,interpretation:'Admitted declarative model descriptors with published limits; educational fixtures, not physical qualification',limitations:DYNAMICS_LIMITATIONS,models:Object.entries(DYNAMICS).map(([id,m])=>({id,model:m.model,unit:m.unit,fidelity:DYNAMICS_FIDELITY,parameters:cp(m.parameters),inputs:cp(m.inputs),published:cp(m.published),limitations:DYNAMICS_LIMITATIONS}))});
 function admitDynamicsSelection(selection){
  if(!fields(selection,['model','parameters'])||!Object.hasOwn(DYNAMICS,selection.model))fail('Unknown dynamics model');
  const m=DYNAMICS[selection.model];
  if(!fields(selection.parameters,Object.keys(m.parameters)))fail('Dynamics parameters must match the published set exactly');
  for(const [k,d] of Object.entries(m.parameters))if(!finite(selection.parameters[k],d.min,d.max))fail('Parameter outside published limits: '+k);
  return cp({model:selection.model,fidelity:DYNAMICS_FIDELITY,parameters:selection.parameters});
 }
 function evaluateDynamics(modelId,parameters,inputs){
  const admitted=admitDynamicsSelection({model:modelId,parameters}),m=DYNAMICS[modelId];
  if(!fields(inputs,Object.keys(m.inputs)))fail('Dynamics inputs must match the published set exactly');
  for(const [k,d] of Object.entries(m.inputs))if(!finite(inputs[k],d.min,d.max))fail('Input outside published limits: '+k);
  return cp({schema:'zarc-studio.dynamics-result/1',model:m.model,fidelity:DYNAMICS_FIDELITY,interpretation:'Bounded deterministic declarative evaluation; uncalibrated, not physical qualification',...m.evaluate(admitted.parameters,inputs)});
 }

 // ---- STU-SIM-005: admitted co-simulation with explicit clock sync -------
 const SYNC_POLICIES=['strict','reported'];
 function convertTimebase(mapping,timeMs){
  if(!fields(mapping,['fromClockDomain','toClockDomain','offsetMs','scaleNumerator','scaleDenominator']))fail('Invalid timebase mapping');
  const {fromClockDomain,toClockDomain,offsetMs,scaleNumerator,scaleDenominator}=mapping;
  if(!domain(fromClockDomain)||!domain(toClockDomain))fail('Invalid mapping clock domain');
  if(!Number.isSafeInteger(offsetMs)||offsetMs<0)fail('Invalid mapping offset');
  if(!Number.isSafeInteger(scaleNumerator)||scaleNumerator<1||!Number.isSafeInteger(scaleDenominator)||scaleDenominator<1)fail('Invalid mapping scale');
  if(!Number.isSafeInteger(timeMs)||timeMs<0)fail('Invalid source time');
  const scaled=(timeMs-offsetMs)*scaleNumerator;
  if(scaled<0||scaled%scaleDenominator!==0)fail('Explicit timebase conversion requires a non-negative integer result');
  return {fromClockDomain,toClockDomain,timeMs,convertedMs:scaled/scaleDenominator,offsetMs,scaleNumerator,scaleDenominator,interpretation:'Declared linear mapping only; no inferred clock synchronization'};
 }
 function createCoSimulation({participants,masterStepMs=100,maxDriftMs=0,syncPolicy='strict',maxTicks=10000}={}){
  if(!Array.isArray(participants)||participants.length<1||participants.length>16)fail('Invalid participant count');
  if(!Number.isInteger(masterStepMs)||masterStepMs<1||masterStepMs>250)fail('Invalid master step');
  if(!Number.isSafeInteger(maxDriftMs)||maxDriftMs<0||maxDriftMs>10000)fail('Invalid drift budget');
  if(!SYNC_POLICIES.includes(syncPolicy))fail('Invalid synchronization policy');
  if(!Number.isSafeInteger(maxTicks)||maxTicks<1||maxTicks>100000)fail('Invalid tick budget');
  const declared=participants.map(p=>{
   const allowed=['id','clockDomain','timebaseMs','provider'],optional=['offsetMs'];
   const keys=plain(p)?Object.keys(p):[];
   if(!plain(p)||!keys.every(k=>[...allowed,...optional].includes(k))||!allowed.every(k=>keys.includes(k)))fail('Invalid participant declaration');
   const provider=p.provider;
   if(!provider||!['reset','step','snapshot'].every(k=>typeof provider[k]==='function'))fail('Incomplete co-simulation provider');
   const offsetMs=p.offsetMs===undefined?0:p.offsetMs;
   if(!ident(p.id)||!domain(p.clockDomain))fail('Invalid participant identity');
   if(!Number.isSafeInteger(p.timebaseMs)||p.timebaseMs<1||masterStepMs%p.timebaseMs!==0)fail('Participant timebase must divide the master step');
   if(!Number.isSafeInteger(offsetMs)||offsetMs<0||offsetMs>10000)fail('Invalid participant offset');
   return {id:p.id,clockDomain:p.clockDomain,timebaseMs:p.timebaseMs,offsetMs,provider};
  });
  if(new Set(declared.map(p=>p.id)).size!==declared.length)fail('Duplicate participant id');
  const master=new Clock({stepMs:masterStepMs});
  let local=new Map(),ticks=0,observedDrift=0,status='ready';
  const driftOf=p=>local.get(p.id).timeMs+p.offsetMs-master.state.elapsedMs;
  function reset(){
   for(const p of declared)p.provider.reset();
   master.reset();local=new Map(declared.map(p=>[p.id,{timeMs:0,subSteps:0}]));
   ticks=0;observedDrift=0;status='ready';
   return state();
  }
  function state(){
   return cp({version:1,status,ticks,master:master.state,maxDriftMs,observedDriftMs:observedDrift,syncPolicy,
    participants:declared.map(p=>({id:p.id,clockDomain:p.clockDomain,timebaseMs:p.timebaseMs,offsetMs:p.offsetMs,localTimeMs:local.get(p.id).timeMs,subSteps:local.get(p.id).subSteps,driftMs:driftOf(p)}))});
  }
  function tick(inputByParticipant={}){
   if(status==='failed'||status==='closed')fail('Co-simulation is not admitted in '+status);
   if(!plain(inputByParticipant))fail('Invalid tick input map');
   if(ticks>=maxTicks)fail('Co-simulation tick budget exceeded; reset required');
   for(const p of declared)if(Object.hasOwn(inputByParticipant,p.id)&&(typeof inputByParticipant[p.id]!=='object'||inputByParticipant[p.id]===null))fail('Invalid participant input');
   try{
    master.step();ticks++;
    for(const p of declared){
     const input=Object.hasOwn(inputByParticipant,p.id)?inputByParticipant[p.id]:{};
     for(let i=0;i<masterStepMs/p.timebaseMs;i++){p.provider.step(p.timebaseMs,input);local.get(p.id).timeMs+=p.timebaseMs;local.get(p.id).subSteps++;}
    }
    for(const p of declared)observedDrift=Math.max(observedDrift,Math.abs(driftOf(p)));
    if(syncPolicy==='strict'){
     for(const p of declared)if(Math.abs(driftOf(p))>maxDriftMs){status='failed';fail('Clock synchronization drift exceeded for '+p.id);}
    }
    status='running';
    return state();
   }catch(error){status='failed';throw error;}
  }
  function close(){for(const p of declared)p.provider.close?.();status='closed';}
  reset();
  return Object.freeze({reset,tick,state,close,get status(){return status}});
 }

 // ---- STU-SIM-007: failure-injection confinement -------------------------
 const FAULT_CONTEXTS=['virtual-simulation','isolated-fixture'];
 const SENSOR_TARGETS=['speed-sensor','temperature-sensor','voltage-sensor'];
 const CONNECTION_TARGETS=CONNECTIONS.map(c=>c.id);
 const OUTSIDE=/^(host|network|real|physical|native|vehicle|hardware-bridge|remote|cloud)/i;
 const virtualTarget=(kind,target)=>(kind==='shutdown'&&COMPONENTS.includes(target))||(kind==='stale'&&SENSOR_TARGETS.includes(target))||(kind==='interruption'&&CONNECTION_TARGETS.includes(target));
 function validateFaultInjection(declaration,{context}={}){
  const allowed=['schema','target','kind','durationTicks'],optional=['authorization'];
  const keys=plain(declaration)?Object.keys(declaration):[];
  if(!plain(declaration)||!keys.every(k=>[...allowed,...optional].includes(k))||!allowed.every(k=>keys.includes(k)))fail('Invalid fault injection declaration');
  if(declaration.schema!=='zarc-studio.fault-injection/1')fail('Invalid fault injection schema');
  if(!FAULT_CONTEXTS.includes(context))fail('Fault injection requires a declared confinement context');
  if(!['shutdown','stale','interruption'].includes(declaration.kind))fail('Unknown fault kind');
  if(!Number.isSafeInteger(declaration.durationTicks)||declaration.durationTicks<1||declaration.durationTicks>FAULT_LIMITS.durationTicks)fail('Fault duration outside published limits');
  if(!text(declaration.target))fail('Invalid fault target');
  if(OUTSIDE.test(declaration.target))fail('Failure injection is confined to virtual simulation or authorized isolated fixtures; target '+declaration.target+' is outside the synthetic inventory');
  if(context==='isolated-fixture'){
   if(!fields(declaration.authorization??null,['state','grantId'])||declaration.authorization.state!=='granted'||!text(declaration.authorization.grantId))fail('Isolated-fixture fault injection requires independent authorization');
  }else if(Object.hasOwn(declaration,'authorization'))fail('Virtual-simulation fault injection does not carry fixture authorization');
  if(!virtualTarget(declaration.kind,declaration.target))fail('Fault target/kind is outside the closed virtual fixture inventory');
  return cp({schema:'zarc-studio.fault-injection-decision/1',admitted:true,context,target:declaration.target,kind:declaration.kind,durationTicks:declaration.durationTicks,confinement:context==='virtual-simulation'?'virtual-simulation':'isolated-fixture',interpretation:'Confined to the synthetic virtual fixture inventory; no host, network or real device is addressed by this declaration'});
 }

 // STU-SIM-007 application: make an admitted decision applyable by transforming
 // it into the engine step input the confined reference provider already
 // consumes. validateFaultInjection stays the admission gate; this only adds
 // application. The guard below re-asserts confinement at the application
 // boundary and fails closed, so a fault can never reach a host, network or real
 // target even when handed a decision object directly. Breach detection is not
 // performed here.
 function faultInjectionStepInput(decision){
  if(!plain(decision)||decision.admitted!==true)fail('Fault injection decision is not admitted');
  if(!FAULT_CONTEXTS.includes(decision.confinement))fail('Fault injection requires a declared confinement context');
  if(OUTSIDE.test(decision.target))fail('Failure injection is confined to virtual simulation or authorized isolated fixtures; target '+decision.target+' is outside the synthetic inventory');
  if(!virtualTarget(decision.kind,decision.target))fail('Fault target/kind is outside the closed virtual fixture inventory');
  if(!Number.isSafeInteger(decision.durationTicks)||decision.durationTicks<1||decision.durationTicks>FAULT_LIMITS.durationTicks)fail('Fault duration outside published limits');
  return cp({faults:[{target:decision.target,kind:decision.kind,durationTicks:decision.durationTicks}]});
 }
 function applyFaultInjection(declaration,{context,engine,history=null,ticks=1}={}){
  if(!engine||typeof engine.step!=='function')fail('Fault application requires a simulation engine');
  if(!Number.isSafeInteger(ticks)||ticks<1)fail('Fault application requires at least one step');
  const decision=validateFaultInjection(declaration,{context});
  const appliedInput=faultInjectionStepInput(decision);
  let last=null;
  for(let i=0;i<ticks;i++)last=engine.step(cp(appliedInput));
  if(history&&typeof history.append==='function'){
   const elapsedMs=last&&last.clock?last.clock.elapsedMs:0;
   history.append({timeMs:elapsedMs,kind:'fault-injected',informationClass:'SIMULATED',payload:{schema:'zarc-studio.fault-injection-decision/1',target:decision.target,kind:decision.kind,durationTicks:decision.durationTicks,confinement:decision.confinement,appliedInput,interpretation:'Declared synthetic fault applied to the confined virtual fixture step input; no host, network or real target addressed; no contract breach detected'}});
  }
  return cp({schema:'zarc-studio.fault-injection-application/1',decision,appliedInput,ticks,snapshot:last,interpretation:'Declared fault applied within the declared confinement context on a synthetic behavioural reference model; not physical; no contract, timing or signal breach is detected by this path',limitations:['Declared synthetic fault on a synthetic behavioural reference model; not physical','No contract, timing or signal breach is detected by this application path','Confinement refuses host, network and real targets; no external device is addressed']});
 }

 return {DYNAMICS_FIDELITY,DYNAMICS_MODELS:Object.freeze(Object.keys(DYNAMICS)),dynamicsCatalog,admitDynamicsSelection,evaluateDynamics,
  SYNC_POLICIES:Object.freeze(SYNC_POLICIES),convertTimebase,createCoSimulation,
  FAULT_CONTEXTS:Object.freeze(FAULT_CONTEXTS),validateFaultInjection,faultInjectionStepInput,applyFaultInjection};
}
export const {DYNAMICS_FIDELITY,DYNAMICS_MODELS,dynamicsCatalog,admitDynamicsSelection,evaluateDynamics,SYNC_POLICIES,convertTimebase,createCoSimulation,FAULT_CONTEXTS,validateFaultInjection,faultInjectionStepInput,applyFaultInjection}=createSimulationFidelity();
