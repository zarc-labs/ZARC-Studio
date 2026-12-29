/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// W2-SCENARIO: deterministic traffic-agent simulation and rule checks (§14 goal 3, §18-08..11).
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {validateScenarioDocument} from '../lab/scenario-document.mjs';
import {runScenario,ScenarioTrafficProvider,createSeededRng,pointAtS,projectOntoRoad,signalStateAt} from '../lab/scenario-simulation.mjs';

const here=fileURLToPath(new URL('.',import.meta.url));
const urban=JSON.parse(readFileSync(here+'../examples/scenarios/w2-urban-intersection.json','utf8'));
const platoon=JSON.parse(readFileSync(here+'../examples/scenarios/w2-platoon-following.json','utf8'));
const vru=JSON.parse(readFileSync(here+'../examples/scenarios/w2-vru-patterns.json','utf8'));

test('runs are deterministic and byte-identical for a fixed seed',()=>{
  const a=runScenario(urban,{seed:11});
  const b=runScenario(urban,{seed:11});
  assert.equal(JSON.stringify(a),JSON.stringify(b));
  assert.equal(a.verdict.status,'PASS');
  assert.equal(a.sourceKind,'simulated');
  assert.match(a.classification,/NOT PHYSICAL SIMULATION/);
});

test('different seeds may diverge but every run stays self-consistent',()=>{
  const a=runScenario(vru,{seed:31});
  const b=runScenario(vru,{seed:32});
  assert.equal(a.verdict.status,'PASS');
  assert.equal(b.verdict.status,'PASS');
  for(const report of [a,b]){
    assert.ok(report.series.length>0);
    assert.ok(report.metrics.actors.walker.distanceTravelled>0);
  }
});

test('seeded RNG is reproducible and bounded to [0,1)',()=>{
  const a=createSeededRng(42),b=createSeededRng(42);
  for(let i=0;i<50;i++)assert.equal(a(),b());
  const rng=createSeededRng(7);
  for(let i=0;i<200;i++){const v=rng();assert.ok(v>=0&&v<1);}
  assert.notEqual(createSeededRng(7)(),createSeededRng(8)());
});

test('the pedestrian yields to the red phase and crosses after green',()=>{
  const report=runScenario(urban,{seed:11});
  const ped=report.series.flatMap(sample=>sample.actors.filter(a=>a.id==='ped').map(a=>({t:sample.timeMs,y:a.y,speed:a.speed})));
  const held=ped.filter(p=>p.t>=2000&&p.t<=4900);
  assert.ok(held.length>0,'the pedestrian must hold during the red phase');
  for(const p of held)assert.ok(Math.abs(p.y+1.9)<0.35,`pedestrian held position drifted at t=${p.t}`);
  const greenCross=ped.find(p=>p.t>=5000&&p.y>0);
  assert.ok(greenCross,'the pedestrian crosses after the green phase');
  const arrival=report.metrics.actors.ped.arrivalTimeMs;
  assert.ok(arrival>=5000&&arrival<=10000);
  assert.equal(report.violations.filter(v=>v.kind==='signal-compliance').length,0);
});

test('the ego trajectory clears the intersection and final metrics are recorded',()=>{
  const report=runScenario(urban,{seed:11});
  assert.equal(report.metrics.actors.ego.finalX,60);
  assert.ok(report.metrics.actors.ego.distanceTravelled>=59);
  assert.equal(report.terminationReason,'time-limit');
  assert.equal(report.actualTimeMs,12000);
});

test('car-following keeps a gap behind the lead and honours the speed limit at the default parameter',()=>{
  const report=runScenario(platoon,{seed:23});
  assert.equal(report.verdict.status,'PASS');
  assert.equal(report.violations.filter(v=>v.kind==='speed-limit').length,0);
  const gaps=report.series.map(sample=>{
    const lead=sample.actors.find(a=>a.id==='lead'),follower=sample.actors.find(a=>a.id==='follower');
    return lead&&follower?Math.hypot(lead.x-follower.x,lead.y-follower.y):Infinity;
  });
  assert.ok(Math.min(...gaps)>=2,'the follower must never close below the 2 m minimum gap');
});

test('a multi-rate actor integrates on its own interval',()=>{
  const report=runScenario(platoon,{seed:23});
  const follower=report.series.find(sample=>sample.timeMs===200).actors.find(a=>a.id==='follower');
  const lead=report.series.find(sample=>sample.timeMs===200).actors.find(a=>a.id==='lead');
  assert.ok(lead.x>0);
  assert.ok(Number.isFinite(follower.x));
});

test('a parameter boost triggers the speed event and the limit violation is observable',()=>{
  const boosted=structuredClone(platoon);
  boosted.parameters.followSpeed.default=6.5;
  const report=runScenario(boosted,{seed:23});
  const boost=report.events.find(e=>e.kind==='triggered-event'&&e.ref==='e-boost');
  assert.ok(boost,'the boost event must fire when the parameter trigger holds');
  assert.equal(report.parameterValues.followSpeed,6.5);
  const speedViolations=report.violations.filter(v=>v.kind==='speed-limit');
  assert.ok(speedViolations.length>0,'the 6.5 m/s boost over the 5.5 m/s limit must be recorded');
  assert.equal(report.verdict.status,'FAIL');
});

test('scheduled events fire exactly once without repeatEveryMs',()=>{
  const report=runScenario(urban,{seed:11});
  const mid=report.events.filter(e=>e.ref==='e-mid');
  assert.equal(mid.length,1);
  assert.equal(mid[0].timeMs,6000);
  const red=report.events.filter(e=>e.ref==='e-red');
  assert.equal(red.length,1,'a once trigger fires its event a single time');
});

test('conditional events fire while their condition holds and stop after',()=>{
  const doc=structuredClone(platoon);
  doc.parameters.flag={default:0,min:0,max:1};
  doc.events.push({id:'e-flag',if:{kind:'parameter',name:'flag',operator:'>=',value:0},actions:[{kind:'set-parameter',name:'flag',value:0}]});
  validateScenarioDocument(doc);
  const report=runScenario(doc,{seed:23});
  const fired=report.events.filter(e=>e.kind==='conditional-event'&&e.ref==='e-flag');
  assert.equal(fired.length,1,'a one-shot conditional event fires once when its condition holds');
});

test('verdicts are FAIL when a required criterion fails and PASS otherwise',()=>{
  const bad=structuredClone(urban);
  bad.passFailCriteria.push({id:'c-impossible',metric:'final-x',actorId:'ped',operator:'>=',value:999,unit:'m'});
  const report=runScenario(bad,{seed:11});
  assert.equal(report.verdict.status,'FAIL');
  assert.equal(report.verdict.results.find(r=>r.id==='c-impossible').status,'FAIL');
  assert.equal(report.verdict.results.find(r=>r.id==='c-sig').status,'PASS');
});

test('pattern actors traverse both legs and pause between them',()=>{
  const doc=structuredClone(vru);
  doc.durationMs=16000;doc.termination={atMs:16000};
  const report=runScenario(doc,{seed:31});
  const walker=report.series.flatMap(sample=>sample.actors.filter(a=>a.id==='walker').map(a=>({t:sample.timeMs,x:a.x})));
  const maxX=Math.max(...walker.map(p=>p.x));
  assert.ok(maxX>=9.5,'the walker reaches the far end of its 10 m leg');
  const back=walker.filter(p=>p.t>9000&&p.x<maxX-0.5);
  assert.ok(back.length>0,'the walker returns along the ping-pong leg');
});

test('seeded variance keeps pattern speeds inside the declared envelope',()=>{
  const report=runScenario(vru,{seed:31});
  assert.ok(report.metrics.actors.rider.maxSpeed<=4*1.2+1e-9);
  assert.ok(report.metrics.actors.rider.maxSpeed>=4*0.8-1e-9);
});

test('pointAtS and projectOntoRoad behave on the reference road',()=>{
  const doc=validateScenarioDocument(urban);
  const road=doc.world.roads[0];
  assert.deepEqual(pointAtS(road,0),{x:0,y:0,s:0});
  assert.deepEqual(pointAtS(road,30),{x:30,y:0,s:30});
  assert.deepEqual(pointAtS(road,999),{x:60,y:0,s:60});
  const projection=projectOntoRoad(road,30,2);
  assert.ok(projection.distance<=2.001);
  assert.ok(Math.abs(projection.s-30)<1.5);
  const signal=road.signals[0];
  assert.equal(signalStateAt(signal,0),'red');
  assert.equal(signalStateAt(signal,5000),'green');
  assert.equal(signalStateAt({schedule:null},5000),null);
});

test('the provider honours the engine contract and checkpoint/restore',()=>{
  const doc=validateScenarioDocument(urban);
  const provider=new ScenarioTrafficProvider(doc);
  provider.initialize(doc,11);
  provider.reset();
  for(let i=0;i<30;i++)provider.step(100);
  const cp=provider.checkpoint();
  const before=JSON.stringify(provider.snapshot());
  for(let i=0;i<10;i++)provider.step(100);
  const after=JSON.stringify(provider.snapshot());
  assert.notEqual(before,after);
  provider.restore(cp);
  assert.equal(JSON.stringify(provider.snapshot()),before);
  provider.close();
  assert.throws(()=>provider.step(100));
});

test('a checkpoint belongs to the caller: restoring it twice resumes from the same instant',()=>{
  const doc=validateScenarioDocument(urban);
  const provider=new ScenarioTrafficProvider(doc);
  provider.initialize(doc,11);
  provider.reset();
  for(let i=0;i<30;i++)provider.step(100);
  const cp=provider.checkpoint();
  const cpBytes=JSON.stringify(cp);
  const restored=JSON.stringify(provider.restore(cp));
  for(let i=0;i<10;i++)provider.step(100);
  // checkpoint() hands the caller a private copy. If restore() installed that copy by reference, the
  // ten steps above would have rewritten it and this second restore would resume from the end of the
  // first restored run instead of from the captured instant.
  assert.equal(JSON.stringify(provider.restore(cp)),restored,
   'the second restore returns the state the checkpoint captured, not a mutated one');
  assert.equal(JSON.stringify(cp),cpBytes,'stepping after a restore must not write through into the checkpoint');
  for(let i=0;i<5;i++)provider.step(100);
  const forward=JSON.stringify(provider.snapshot());
  provider.restore(cp);
  for(let i=0;i<5;i++)provider.step(100);
  assert.equal(JSON.stringify(provider.snapshot()),forward,'five steps from a checkpoint are five steps, whenever they are taken');
  provider.close();
});

test('step other than the fixed 100 ms step is rejected',()=>{
  const doc=validateScenarioDocument(urban);
  const provider=new ScenarioTrafficProvider(doc);
  provider.initialize(doc,11);
  provider.reset();
  assert.throws(()=>provider.step(50));
  provider.close();
});

test('runScenario rejects invalid documents before any engine step',()=>{
  const bad=structuredClone(urban);bad.seed='twelve';
  assert.throws(()=>runScenario(bad),/seed/);
});
test('headway uses both centre offsets and the completed tick in either update order',()=>{
  for(const [leadLength,followLength] of [[4,4],[6,2],[2,6]]){
    for(const reverse of [false,true]){
      const input=structuredClone(platoon);
      const [lead,follow]=input.actors;
      lead.dimensions={lengthM:leadLength,widthM:1.9};
      follow.dimensions={lengthM:followLength,widthM:1.9};
      follow.updateEveryMs=100;
      follow.spawn.x=-9;
      follow.spawn.speed=5;
      if(reverse)input.actors.reverse();
      for(const threshold of [4.75,5.1]){
        input.trafficRules.minHeadwayM=threshold;
        const report=runScenario(input,{seed:23});
        assert.ok(Math.abs(report.metrics.actors.follower.minHeadwayM-5)<1e-10);
        assert.equal(report.violations.some(v=>v.kind==='headway'),threshold>5);
      }
    }
  }
});

test('free-road braking is bounded and converges to the target without overshoot',()=>{
  for(const target of [0,2]){
    const input=structuredClone(platoon),follow=input.actors[1];
    follow.spawn.x=-50;
    follow.spawn.speed=10;
    follow.controller.desiredSpeedMps=target;
    const report=runScenario(input,{seed:23});
    let previous=10;
    for(const sample of report.series){
      const speed=sample.actors.find(a=>a.id===follow.id).speed;
      assert.ok(speed>=target-1e-10&&speed<=previous+1e-10);
      assert.ok(previous-speed<=follow.controller.maxDecelMps2*follow.updateEveryMs/1000+1e-10);
      previous=speed;
    }
    assert.ok(Math.abs(previous-target)<1e-10);
  }
});
