// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* Deterministic rule-based scenario drafting (mission S44-06).
   No language model, no network, no execution, no authority to attest results.
   Every output is an explicitly labelled reviewable draft: it must pass human
   engineering review before it may enter an authoritative scenario baseline. */

export const SCENARIO_GENERATOR_V1=Object.freeze({
  apiVersion:1,
  generator:'w3-ai-scenario/1',
  kind:'rule-based-deterministic',
  aiModel:false,
  outputsRequireReview:true,
  executed:false,
  maxSteps:128,
  maxDurationSeconds:600,
  stepMsOptions:Object.freeze([10,20,50,100]),
  maxVariants:32,
  maxVariantAttempts:128,
  maxEnvelopeDelta:0.3,
  profiles:Object.freeze(['urban-stop-and-go','highway-cruise','braking-event','sensor-fault-injection']),
  faultKinds:Object.freeze(['stale','interruption','shutdown']),
  faultTargetsMax:8,
  notice:'Rule-based deterministic draft; not a language model and not model inference. Requires engineering review. Nothing was executed or verified.'
});

const AI_OUTPUT_NOTICE=SCENARIO_GENERATOR_V1.notice;
const fail=message=>{throw new TypeError(message)};
const obj=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const exact=(x,keys)=>obj(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const str=(x,max)=>typeof x==='string'&&x.length>0&&x.length<=max&&x===x.trim();
const finiteInt=(x,min,max)=>Number.isSafeInteger(x)&&x>=min&&x<=max;
const quantize=v=>Math.round(v*20)/20;
const clamp01=v=>Math.min(1,Math.max(0,v));

// Deterministic 32-bit PRNG (mulberry32); same seed always yields the same draft.
function prng(seed){
  let a=seed>>>0;
  return()=>{a=(a+0x6D2B79F5)>>>0;let t=a;t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);return((t^(t>>>14))>>>0)/4294967296};
}

function generationMark(seed,extra={}){
  return Object.freeze({generator:SCENARIO_GENERATOR_V1.generator,kind:SCENARIO_GENERATOR_V1.kind,
    aiModel:false,reviewRequired:true,executed:false,seed,notice:AI_OUTPUT_NOTICE,...extra});
}

function validateFault(fault){
  if(!exact(fault,['target','kind','durationTicks']))fail('Invalid fault shape');
  if(!str(fault.target,96)||!SCENARIO_GENERATOR_V1.faultKinds.includes(fault.kind)||
    !finiteInt(fault.durationTicks,1,8))fail('Invalid fault declaration');
  return true;
}

// Validate an admitted scenario document; used for generated output and for
// variant bases. Fail-closed: unknown fields, unbounded values or undeclared
// channels are refused, never silently corrected.
export function validateScenario(doc){
  if(!exact(doc,['version','seed','profile','generation','timing','inputs']))fail('Invalid scenario document shape');
  if(doc.version!==1||!finiteInt(doc.seed,0,0xffffffff))fail('Invalid scenario version or seed');
  if(!SCENARIO_GENERATOR_V1.profiles.includes(doc.profile))fail('Unknown scenario profile');
  const markerKeys=doc.generation.variantIndex===undefined
    ?['generator','kind','aiModel','reviewRequired','executed','seed','notice']
    :['generator','kind','aiModel','reviewRequired','executed','seed','notice','variantOf','variantIndex'];
  if(!exact(doc.generation,markerKeys))
    fail('Missing or malformed generation marker; scenario origin must be declared');
  if(doc.generation.aiModel!==false||doc.generation.reviewRequired!==true||doc.generation.executed!==false)
    fail('Scenario generation marker must declare rule-based, review-required, not-executed');
  if(!exact(doc.timing,['durationSeconds','stepMs','steps']))fail('Invalid scenario timing');
  const {durationSeconds,stepMs,steps}=doc.timing;
  if(!finiteInt(steps,1,SCENARIO_GENERATOR_V1.maxSteps)||
    !SCENARIO_GENERATOR_V1.stepMsOptions.includes(stepMs)||
    typeof durationSeconds!=='number'||!Number.isFinite(durationSeconds)||
    durationSeconds<1||durationSeconds>SCENARIO_GENERATOR_V1.maxDurationSeconds||
    Math.abs(steps*stepMs/1000-durationSeconds)>0.001*durationSeconds+0.05)
    fail('Invalid scenario timing bounds');
  if(!Array.isArray(doc.inputs)||doc.inputs.length!==steps)fail('Scenario input count must equal declared steps');
  for(const input of doc.inputs){
    if(!obj(input))fail('Invalid scenario input');
    for(const key of Object.keys(input)){
      if(!['throttle','brake','switch','button','faults'].includes(key))fail('Undeclared scenario channel: '+key);
      const value=input[key];
      if(key==='faults'){
        if(!Array.isArray(value)||value.length>4)fail('Invalid fault list');
        for(const fault of value)validateFault(fault);
      }else if(key==='switch'||key==='button'){
        if(value!==0&&value!==1)fail('Invalid digital channel value');
      }else{
        if(typeof value!=='number'||!Number.isFinite(value)||value<0||value>1)fail('Invalid analog channel value');
      }
    }
  }
  return true;
}

function profileStep(profile,i,steps,rnd,faultTargets){
  const base={throttle:0,brake:0,switch:1,button:0};
  if(profile==='urban-stop-and-go'){
    const period=Math.max(8,Math.floor(steps/6)),phase=i%period;
    base.throttle=phase<period*0.4?0.55:0;
    base.brake=phase>=period*0.7?0.45:0;
  }else if(profile==='highway-cruise'){
    base.throttle=quantize(0.55+rnd()*0.2);
    base.brake=0;
  }else if(profile==='braking-event'){
    if(i<Math.floor(steps*0.6)){base.throttle=0.6;}else{base.brake=0.7;}
  }else if(profile==='sensor-fault-injection'){
    base.throttle=0.6;
    if(faultTargets.length&&i%7===3){
      const target=faultTargets[Math.floor(i/7)%faultTargets.length];
      base.faults=[{target,kind:SCENARIO_GENERATOR_V1.faultKinds[Math.floor(i/7)%SCENARIO_GENERATOR_V1.faultKinds.length],durationTicks:1+(i%3)}];
    }
  }
  return base;
}

// Generate one bounded, deterministic, review-required scenario draft.
export function generateScenario(spec){
  if(!exact(spec,['profile','seed','durationSeconds','stepMs']))fail('Invalid scenario specification');
  if(!SCENARIO_GENERATOR_V1.profiles.includes(spec.profile))fail('Unknown scenario profile');
  if(!finiteInt(spec.seed,0,0xffffffff))fail('Invalid scenario seed');
  if(!SCENARIO_GENERATOR_V1.stepMsOptions.includes(spec.stepMs))fail('Invalid scenario step');
  if(typeof spec.durationSeconds!=='number'||!Number.isFinite(spec.durationSeconds)||
    spec.durationSeconds<1||spec.durationSeconds>SCENARIO_GENERATOR_V1.maxDurationSeconds)
    fail('Invalid scenario duration');
  const steps=Math.round(spec.durationSeconds*1000/spec.stepMs);
  if(steps<1||steps>SCENARIO_GENERATOR_V1.maxSteps)
    fail('Scenario exceeds the bounded step limit; reduce duration or enlarge stepMs');
  if(spec.profile==='sensor-fault-injection'){
    // Fault targets must be explicitly declared by the caller; none are inferred.
    fail('sensor-fault-injection requires explicit faultTargets; use generateFaultScenario');
  }
  return buildScenario(spec.profile,spec.seed,spec.durationSeconds,spec.stepMs,steps,[]);
}

// Fault injection requires operator-declared targets; nothing is invented.
export function generateFaultScenario(spec){
  if(!exact(spec,['seed','durationSeconds','stepMs','faultTargets']))fail('Invalid fault scenario specification');
  if(!Array.isArray(spec.faultTargets)||spec.faultTargets.length<1||spec.faultTargets.length>SCENARIO_GENERATOR_V1.faultTargetsMax)
    fail('Invalid fault target list');
  for(const target of spec.faultTargets)if(!str(target,96))fail('Invalid fault target');
  if(new Set(spec.faultTargets).size!==spec.faultTargets.length)fail('Duplicate fault target');
  if(!finiteInt(spec.seed,0,0xffffffff)||!SCENARIO_GENERATOR_V1.stepMsOptions.includes(spec.stepMs)||
    typeof spec.durationSeconds!=='number'||!Number.isFinite(spec.durationSeconds)||
    spec.durationSeconds<1||spec.durationSeconds>SCENARIO_GENERATOR_V1.maxDurationSeconds)
    fail('Invalid fault scenario timing');
  const steps=Math.round(spec.durationSeconds*1000/spec.stepMs);
  if(steps<1||steps>SCENARIO_GENERATOR_V1.maxSteps)fail('Fault scenario exceeds the bounded step limit');
  return buildScenario('sensor-fault-injection',spec.seed,spec.durationSeconds,spec.stepMs,steps,spec.faultTargets);
}

function buildScenario(profile,seed,durationSeconds,stepMs,steps,faultTargets){
  const rnd=prng(seed),inputs=[];
  for(let i=0;i<steps;i++){
    const step=profileStep(profile,i,steps,rnd,faultTargets),input={};
    if(step.throttle)input.throttle=quantize(step.throttle);
    if(step.brake)input.brake=quantize(step.brake);
    input.switch=step.switch;input.button=step.button;
    if(step.faults)input.faults=step.faults;
    inputs.push(input);
  }
  const doc={version:1,seed,profile,
    generation:generationMark(seed),
    timing:{durationSeconds,stepMs,steps},inputs};
  validateScenario(doc);
  return Object.freeze(doc);
}

// Bounded deterministic perturbation of an admitted draft base. The envelope is
// explicit and narrow; nothing outside it is produced and duplicates are dropped.
export function generateVariants(base,{seed=1,count=4,envelope={}}={}){
  validateScenario(base);
  if(!Number.isSafeInteger(seed)||seed<0||seed>0xffffffff)fail('Invalid variant seed');
  if(!finiteInt(count,1,SCENARIO_GENERATOR_V1.maxVariants))fail('Invalid variant count');
  if(!obj(envelope))fail('Invalid variant envelope');
  for(const channel of Object.keys(envelope)){
    if(!['throttle','brake'].includes(channel))fail('Envelope channel must be analog: '+channel);
    const delta=envelope[channel];
    if(typeof delta!=='number'||!Number.isFinite(delta)||delta<=0||delta>SCENARIO_GENERATOR_V1.maxEnvelopeDelta)
      fail('Invalid envelope delta: '+channel);
  }
  const rnd=prng((seed^0x9e3779b9)>>>0),seen=new Set([JSON.stringify(base.inputs)]),variants=[];
  let attempts=0;
  while(variants.length<count&&attempts<SCENARIO_GENERATOR_V1.maxVariantAttempts){
    attempts++;
    const inputs=base.inputs.map((input,i)=>{
      const next={...input};
      for(const channel of Object.keys(envelope)){
        if(typeof next[channel]==='number')
          next[channel]=clamp01(base.inputs[i][channel]+quantize((rnd()*2-1)*envelope[channel]));
      }
      return next;
    });
    const key=JSON.stringify(inputs);
    if(seen.has(key))continue;
    seen.add(key);
    const doc={version:1,seed:base.seed,profile:base.profile,
      generation:generationMark(base.seed,{variantOf:base.generation.generator,variantIndex:variants.length}),
      timing:{...base.timing},inputs};
    validateScenario(doc);
    variants.push(Object.freeze(doc));
  }
  if(variants.length<count)fail('Variant envelope too narrow to produce the requested distinct variants');
  return Object.freeze({apiVersion:SCENARIO_GENERATOR_V1.apiVersion,base:{seed:base.seed,profile:base.profile},
    variants,notice:AI_OUTPUT_NOTICE});
}