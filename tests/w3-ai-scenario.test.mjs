// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {SCENARIO_GENERATOR_V1,generateScenario,generateFaultScenario,generateVariants,validateScenario} from '../lab/w3-ai-scenario.mjs';

const baseSpec={profile:'urban-stop-and-go',seed:42,durationSeconds:6,stepMs:100};

test('generator declares rule-based deterministic origin, never a model',()=>{
  assert.equal(SCENARIO_GENERATOR_V1.aiModel,false);
  assert.equal(SCENARIO_GENERATOR_V1.outputsRequireReview,true);
  assert.equal(SCENARIO_GENERATOR_V1.executed,false);
  assert.equal(SCENARIO_GENERATOR_V1.kind,'rule-based-deterministic');
});

test('every generated draft carries an explicit review-required generation marker',()=>{
  const doc=generateScenario(baseSpec);
  assert.equal(doc.generation.aiModel,false);
  assert.equal(doc.generation.reviewRequired,true);
  assert.equal(doc.generation.executed,false);
  assert.equal(doc.generation.generator,'w3-ai-scenario/1');
  assert.match(doc.generation.notice,/not a language model/i);
  assert.equal(validateScenario(doc),true);
});

test('same seed and spec always produce byte-identical drafts',()=>{
  const a=generateScenario(baseSpec),b=generateScenario({...baseSpec});
  assert.deepEqual(JSON.parse(JSON.stringify(a)),JSON.parse(JSON.stringify(b)));
  const c=generateScenario({...baseSpec,seed:43});
  assert.notDeepEqual(JSON.parse(JSON.stringify(a)),JSON.parse(JSON.stringify(c)));
});

test('all four profiles generate bounded, in-range channel values',()=>{
  for(const profile of SCENARIO_GENERATOR_V1.profiles.filter(p=>p!=='sensor-fault-injection')){
    const doc=generateScenario({...baseSpec,profile,durationSeconds:10});
    assert.equal(doc.inputs.length,doc.timing.steps);
    for(const input of doc.inputs){
      for(const key of ['throttle','brake'])
        if(input[key]!==undefined)assert.ok(input[key]>=0&&input[key]<=1,key+' out of range');
      assert.ok(input.switch===0||input.switch===1);
      assert.ok(input.button===0||input.button===1);
    }
  }
});

test('braking-event profile is accelerate then brake',()=>{
  const doc=generateScenario({...baseSpec,profile:'braking-event',durationSeconds:10});
  const mid=Math.floor(doc.timing.steps*0.6);
  assert.equal(doc.inputs[0].throttle,0.6);
  assert.equal(doc.inputs[mid].brake,0.7);
  assert.equal(doc.inputs[mid].throttle??0,0);
});

test('fault injection requires operator-declared targets and never invents any',()=>{
  assert.throws(()=>generateScenario({...baseSpec,profile:'sensor-fault-injection'}),/explicit faultTargets/);
  const doc=generateFaultScenario({seed:7,durationSeconds:10,stepMs:100,faultTargets:['speed-sensor','body-ecu']});
  assert.equal(doc.profile,'sensor-fault-injection');
  const injected=doc.inputs.filter(i=>i.faults);
  assert.ok(injected.length>0,'expected some injected faults');
  for(const input of injected)for(const fault of input.faults){
    assert.ok(['speed-sensor','body-ecu'].includes(fault.target));
    assert.ok(SCENARIO_GENERATOR_V1.faultKinds.includes(fault.kind));
  }
  assert.throws(()=>generateFaultScenario({seed:7,durationSeconds:10,stepMs:100,faultTargets:[]}),/Invalid fault target list/);
  assert.throws(()=>generateFaultScenario({seed:7,durationSeconds:10,stepMs:100,faultTargets:['a','a']}),/Duplicate fault target/);
  assert.throws(()=>generateFaultScenario({seed:7,durationSeconds:10,stepMs:100,faultTargets:['x'.repeat(97)]}),/Invalid fault target/);
});

test('fail-closed rejection of invalid specifications',()=>{
  assert.throws(()=>generateScenario({...baseSpec,profile:'unknown-profile'}),/Unknown scenario profile/);
  assert.throws(()=>generateScenario({...baseSpec,seed:-1}),/Invalid scenario seed/);
  assert.throws(()=>generateScenario({...baseSpec,seed:1.5}),/Invalid scenario seed/);
  assert.throws(()=>generateScenario({...baseSpec,stepMs:33}),/Invalid scenario step/);
  assert.throws(()=>generateScenario({...baseSpec,durationSeconds:0}),/Invalid scenario duration/);
  assert.throws(()=>generateScenario({...baseSpec,durationSeconds:10000}),/Invalid scenario duration/);
  assert.throws(()=>generateScenario({...baseSpec,extra:true}),/Invalid scenario specification/);
  // 64-step bound: 7s at 100ms is fine, 100s is refused, not silently clamped.
  assert.throws(()=>generateScenario({...baseSpec,durationSeconds:100}),/bounded step limit/);
});

test('validateScenario refuses unmarked, undeclared-channel and out-of-range documents',()=>{
  const doc=JSON.parse(JSON.stringify(generateScenario(baseSpec)));
  delete doc.generation;
  assert.throws(()=>validateScenario(doc),/Invalid scenario document shape/);
  const marked=JSON.parse(JSON.stringify(generateScenario(baseSpec)));
  marked.generation={generator:'anonymous'};
  assert.throws(()=>validateScenario(marked),/generation marker/);
  const tampered=JSON.parse(JSON.stringify(generateScenario(baseSpec)));
  tampered.inputs[0].boost=1;
  assert.throws(()=>validateScenario(tampered),/Undeclared scenario channel/);
  const bad=JSON.parse(JSON.stringify(generateScenario(baseSpec)));
  bad.inputs[0].throttle=1.5;
  assert.throws(()=>validateScenario(bad),/Invalid analog channel value/);
  const lied=JSON.parse(JSON.stringify(generateScenario(baseSpec)));
  lied.generation.reviewRequired=false;
  assert.throws(()=>validateScenario(lied),/review-required/);
  const mismatch=JSON.parse(JSON.stringify(generateScenario(baseSpec)));
  mismatch.timing.steps=mismatch.timing.steps+1;
  assert.throws(()=>validateScenario(mismatch));
});

test('variants are bounded, distinct, in-envelope and labelled',()=>{
  const base=generateScenario({...baseSpec,durationSeconds:10});
  const result=generateVariants(base,{seed:5,count:4,envelope:{throttle:0.2}});
  assert.equal(result.variants.length,4);
  const keys=result.variants.map(v=>JSON.stringify(v.inputs));
  assert.equal(new Set(keys).size,4,'variants must be distinct');
  for(const [index,variant] of result.variants.entries()){
    assert.equal(variant.generation.variantIndex,index);
    assert.equal(variant.generation.reviewRequired,true);
    assert.equal(variant.generation.aiModel,false);
    validateScenario(variant);
    for(let i=0;i<base.inputs.length;i++)
      for(const key of ['throttle','brake'])
        if(base.inputs[i][key]!==undefined&&variant.inputs[i][key]!==undefined)
          assert.ok(Math.abs(variant.inputs[i][key]-base.inputs[i][key])<=0.2+1e-9,'envelope exceeded on '+key);
  }
  assert.match(result.notice,/not a language model/i);
});

test('variants refuse invalid seeds, counts, channels and deltas',()=>{
  const base=generateScenario(baseSpec);
  assert.throws(()=>generateVariants(base,{seed:-2,count:2}));
  assert.throws(()=>generateVariants(base,{seed:1,count:0}));
  assert.throws(()=>generateVariants(base,{seed:1,count:SCENARIO_GENERATOR_V1.maxVariants+1}));
  assert.throws(()=>generateVariants(base,{seed:1,count:2,envelope:{switch:0.1}}),/analog/);
  assert.throws(()=>generateVariants(base,{seed:1,count:2,envelope:{throttle:0.9}}),/Invalid envelope delta/);
  assert.throws(()=>generateVariants(base,{seed:1,count:2,envelope:{throttle:0}}),/Invalid envelope delta/);
  // Zero-width envelope can never produce distinct variants; refused, not faked.
  assert.throws(()=>generateVariants(base,{seed:1,count:3,envelope:{}}),/too narrow/);
  assert.throws(()=>generateVariants({version:2,seed:1,profile:'urban-stop-and-go'},{}),/Invalid scenario document/);
});