/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// Deterministic traffic-agent simulation over the W2 scenario document.
// Kinematic, fixed-step, seeded; an educational behavioural fixture, not a
// physical simulation. Implements the provider contract of
// lab/simulation-engine.mjs (initialize/reset/step/snapshot/close plus
// checkpoint/restore).
import {SimulationEngine} from './simulation-engine.mjs';
import {CODES, expect} from '../core/errors.mjs';
import {validateScenarioDocument, SCENARIO_STEP_MS} from './scenario-document.mjs';

export const SCENARIO_RUN_SCHEMA='zarc-studio.scenario-run/1';
const MAX_RUN_STEPS=660; // durationMs/100 (<=600) plus stop-detection grace
const STOPPED_SPEED=0.05, STOPPED_STEPS=5, STOPPED_MIN_MS=1000;
const SIGNAL_HOLD_M=2.0, SIGNAL_PASS_M=1.5, COLLISION_FACTOR=0.5;

/** Deterministic xorshift32 stream. Never Math.random. */
export function createSeededRng(seed){
  let state=(Number(seed)>>>0)||1;
  return ()=>{state^=state<<13;state>>>=0;state^=state>>>17;state^=state<<5;state>>>=0;return state/4294967296;};
}

const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);

/** Interpolate a road centerline point at arc length s. */
export function pointAtS(road,s){
  const points=road.geometry.points;
  const target=clamp(s,points[0][0],points.at(-1)[0]);
  for(let i=1;i<points.length;i++){
    if(points[i][0]>=target){
      const [s0,x0,y0]=points[i-1],[s1,x1,y1]=points[i];
      const t=s1===s0?0:(target-s0)/(s1-s0);
      return {x:x0+(x1-x0)*t,y:y0+(y1-y0)*t,s:target};
    }
  }
  const last=points.at(-1);return {x:last[1],y:last[2],s:last[0]};
}

/** Nearest centerline projection of a world point onto a road. */
export function projectOntoRoad(road,x,y){
  const points=road.geometry.points;let best=null;
  for(let i=1;i<points.length;i++){
    const [s0,x0,y0]=points[i-1],[s1,x1,y1]=points[i];
    const dx=x1-x0,dy=y1-y0,len2=dx*dx+dy*dy;
    const t=len2===0?0:clamp(((x-x0)*dx+(y-y0)*dy)/len2,0,1);
    const px=x0+dx*t,py=y0+dy*t,d=Math.hypot(x-px,y-py);
    if(!best||d<best.distance)best={distance:d,s:s0+(s1-s0)*t,x:px,y:py};
  }
  return best;
}

/** Active signal state at a scenario time; null when the signal has no schedule. */
export function signalStateAt(signal,timeMs){
  if(!signal.schedule)return null;
  let state=null;
  for(const phase of signal.schedule)if(phase.fromMs<=timeMs)state=phase.state;
  return state;
}

/** Build timed trajectory segments from normalized waypoints and cruise speed. */
function trajectorySegments(controller){
  const {waypoints,speedMps}=controller;
  const pts=waypoints.map(wp=>({x:wp.x,y:wp.y,tMs:wp.tMs}));
  if(pts[0].tMs===null)pts[0].tMs=0;
  if(pts.every(p=>p.tMs!==null)){
    const segments=[];
    for(let i=1;i<pts.length;i++)segments.push({t0:pts[i-1].tMs,t1:pts[i].tMs,x0:pts[i-1].x,y0:pts[i-1].y,x1:pts[i].x,y1:pts[i].y});
    return segments;
  }
  // Constant-speed arc-length parameterisation.
  const segments=[];let t=pts[0].tMs??0;
  for(let i=1;i<pts.length;i++){
    const d=dist(pts[i-1],pts[i]);
    const dt=speedMps>0?d/speedMps:0;
    segments.push({t0:t,t1:t+dt,x0:pts[i-1].x,y0:pts[i-1].y,x1:pts[i].x,y1:pts[i].y});
    t+=dt;
  }
  return segments;
}

function sampleTrajectory(segments,timeMs,loop){
  const end=segments.at(-1)?.t1??0;
  let t=timeMs;
  if(loop&&end>0)t=timeMs%end;
  if(t>=end)return {x:segments.at(-1).x1,y:segments.at(-1).y1,done:!loop};
  for(const seg of segments){
    if(t<=seg.t1){
      const span=seg.t1-seg.t0,u=span===0?0:(t-seg.t0)/span;
      return {x:seg.x0+(seg.x1-seg.x0)*u,y:seg.y0+(seg.y1-seg.y0)*u,done:false,heading:Math.atan2(seg.y1-seg.y0,seg.x1-seg.x0)};
    }
  }
  return {x:segments.at(-1).x1,y:segments.at(-1).y1,done:!loop};
}

export class ScenarioTrafficProvider{
  #doc;#seed;#closed=false;#state=null;#rng=null;#signals=[];
  constructor(document){
    this.#doc=validateScenarioDocument(document);
  }
  get document(){return this.#doc;}
  initialize(config,seed){
    expect(!this.#closed, CODES.CONFLICT, 'Provider already closed');
    expect(config&&config.schema==='zarc-studio.scenario/1', CODES.INVALID_INPUT, 'Provider requires a validated scenario document');
    expect(Number.isSafeInteger(seed)&&seed>=0&&seed<=0xffffffff, CODES.INVALID_INPUT, 'Seed must be uint32');
    // Re-validate so a directly-instantiated provider cannot drift from the schema.
    const doc=validateScenarioDocument(config);
    this.#doc=doc;this.#seed=seed;
    return this.reset();
  }
  reset(){
    const doc=this.#doc;this.#rng=createSeededRng(this.#seed);
    const variance=doc.randomization.speedVarianceRatio;
    const speedFactor={};
    for(const actor of doc.actors)speedFactor[actor.id]=variance>0?1+variance*(this.#rng()*2-1):1;
    this.#state={
      timeMs:0,actors:{},order:doc.actors.map(a=>a.id),
      parameterValues:Object.fromEntries(Object.entries(doc.parameters).map(([name,spec])=>[name,spec.default])),
      signalOverrides:{},fired:{},lastFire:{},
      events:[],violations:[],violationEpisodes:{},collisionPairs:{},
      stoppedSteps:0,terminated:false,terminationReason:null,verdict:null,series:[]};
    for(const actor of doc.actors){
      const c=actor.controller;
      this.#state.actors[actor.id]={
        id:actor.id,kind:actor.kind,x:actor.spawn.x,y:actor.spawn.y,heading:actor.spawn.heading,
        speed:actor.spawn.speed,speedFactor:speedFactor[actor.id],
        segments:c.type==='trajectory'?trajectorySegments(c):null,
        travel:0,pausedUntilMs:0,leg:1,arrivedMs:null,maxSpeed:actor.spawn.speed,
        headwayMin:null};
    }
    this.#signals=this.#signalWorldPositions();
    this.#state.series.push(this.#sampleSeries(0));
    return structuredClone(this.summary());
  }
  #signalWorldPositions(){
    const out=[];
    for(const road of this.#doc.world?.roads??[])for(const signal of road.signals){
      const p=pointAtS(road,signal.s);
      out.push({ref:`${road.id}:${signal.id}`,x:p.x,y:p.y,type:signal.type,schedule:signal.schedule});
    }
    return out;
  }
  #signalState(ref,timeMs){
    const override=this.#state.signalOverrides[ref];
    if(override!==undefined)return override;
    const signal=this.#signals.find(s=>s.ref===ref);
    return signal?signalStateAt(signal,timeMs):null;
  }
  #sampleSeries(timeMs){
    return {timeMs,actors:this.#doc.actors.map(a=>{const s=this.#state.actors[a.id];return {id:a.id,x:s.x,y:s.y,speed:s.speed};})};
  }
  #recordEvent(kind,ref,detail){this.#state.events.push({kind,ref,timeMs:this.#state.timeMs,detail:detail??null});}
  #violation(kind,actorId,ref,detail){
    const key=`${kind}|${actorId}|${ref??''}`;
    if(this.#state.violationEpisodes[key])return;
    this.#state.violationEpisodes[key]=true;
    this.#state.violations.push({kind,actorId:actorId??null,signalRef:ref??null,timeMs:this.#state.timeMs,detail:detail??null});
    this.#recordEvent('rule-violation',actorId,`${kind}${ref?' on '+ref:''}`);
  }
  step(dtMs){
    expect(!this.#closed, CODES.CONFLICT, 'Provider already closed');
    expect(this.#state, CODES.CONFLICT, `Provider not initialized`);
    expect(dtMs===SCENARIO_STEP_MS, CODES.INVALID_INPUT, `Scenario provider requires the fixed ${SCENARIO_STEP_MS} ms step`);
    const state=this.#state,doc=this.#doc;
    if(state.terminated)return structuredClone(this.summary());
    state.timeMs+=dtMs;
    const positions=Object.fromEntries(Object.entries(state.actors).map(([id,s])=>[id,{x:s.x,y:s.y,speed:s.speed}]));
    for(const id of state.order){
      const actor=doc.actors.find(a=>a.id===id),s=state.actors[id];
      if(actor.updateEveryMs!==SCENARIO_STEP_MS&&state.timeMs%actor.updateEveryMs!==0)continue;
      this.#updateActor(actor,s,positions,actor.updateEveryMs/1000);
    }
    this.#checkRules();
    this.#fireSchedules();
    this.#checkTermination();
    state.series.push(this.#sampleSeries(state.timeMs));
    return structuredClone(this.summary());
  }
  // Spawn and trajectory points are actor centres. This longitudinal proxy
  // assumes aligned vehicles. It is not a swept or oriented collision model.
  #gap(actor,follower,leader){
    const lead=this.#doc.actors.find(a=>a.id===actor.controller.leadActorId);
    return Math.max(0,dist(follower,leader)-(actor.dimensions.lengthM+lead.dimensions.lengthM)/2);
  }
  #updateActor(actor,s,positions,dtSec){
    const c=actor.controller,timeMs=this.#state.timeMs;
    let speed=s.speed;
    switch(c.type){
      case 'trajectory':{
        const sample=sampleTrajectory(s.segments,timeMs,c.loop);
        const prev={x:s.x,y:s.y};
        s.x=sample.x;s.y=sample.y;
        const stepDist=dist(prev,s);
        s.speed=dtSec>0?stepDist/dtSec:0;
        if(stepDist>0)s.heading=Math.atan2(s.y-prev.y,s.x-prev.x);
        s.travel+=stepDist;
        if(sample.done&&s.arrivedMs===null){s.arrivedMs=timeMs;this.#recordEvent('actor-arrived',actor.id,null);}
        break;
      }
      case 'car-following':{
        const lead=positions[c.leadActorId];
        const gap=lead?this.#gap(actor,s,lead):Infinity;
        const desired=c.desiredSpeedMps*s.speedFactor;
        const targetGap=Math.max(c.minGapM,desired*0.5+2);
        let accel;
        if(gap<c.minGapM)accel=-c.maxDecelMps2;
        else if(gap<targetGap)accel=-c.maxDecelMps2*clamp((targetGap-gap)/targetGap,0,1);
        else if(speed>desired)accel=-Math.min(c.maxDecelMps2,(speed-desired)/dtSec);
        else accel=c.maxAccelMps2*clamp((desired-speed)/Math.max(1,desired),0,1);
        speed=clamp(speed+accel*dtSec,0,33);
        s.speed=speed;
        s.x+=speed*Math.cos(s.heading)*dtSec;s.y+=speed*Math.sin(s.heading)*dtSec;
        s.travel+=speed*dtSec;
        break;
      }
      case 'crossing':{
        const dx=c.target[0]-s.x,dy=c.target[1]-s.y,d=Math.hypot(dx,dy);
        if(d<0.05){if(s.arrivedMs===null){s.arrivedMs=timeMs;this.#recordEvent('actor-arrived',actor.id,null);}s.speed=0;break;}
        s.heading=Math.atan2(dy,dx);
        speed=c.speedMps*s.speedFactor;
        if(c.yieldToSignals){
          for(const sig of this.#signals){
            if(sig.type!=='traffic-light'||!sig.schedule)continue;
            const state=this.#signalState(sig.ref,timeMs);
            if(state!=='red'&&state!=='yellow')continue;
            const sigDist=Math.hypot(sig.x-s.x,sig.y-s.y);
            const targetDist=Math.hypot(c.target[0]-s.x,c.target[1]-s.y);
            const signalAhead=Math.hypot(c.target[0]-sig.x,c.target[1]-sig.y);
            if(sigDist<=SIGNAL_HOLD_M&&targetDist>signalAhead-0.1){speed=0;break;}
          }
        }
        s.speed=speed;
        const move=Math.min(speed*dtSec,d);
        s.x+=move*Math.cos(s.heading);s.y+=move*Math.sin(s.heading);
        s.travel+=move;
        if(d-move<0.05&&s.arrivedMs===null){s.arrivedMs=timeMs;this.#recordEvent('actor-arrived',actor.id,null);}
        break;
      }
      case 'pattern':{
        if(timeMs<s.pausedUntilMs){s.speed=0;break;}
        const from=c.from,to=s.leg===1?c.to:c.from;
        const dx=to[0]-s.x,dy=to[1]-s.y,d=Math.hypot(dx,dy);
        if(d<0.05){
          s.leg=s.leg===1?2:1;s.pausedUntilMs=timeMs+c.pauseMs;s.speed=0;
          this.#recordEvent('pattern-turn',actor.id,null);break;
        }
        s.heading=Math.atan2(dy,dx);
        speed=c.speedMps*s.speedFactor;
        s.speed=speed;
        const move=Math.min(speed*dtSec,d);
        s.x+=move*Math.cos(s.heading);s.y+=move*Math.sin(s.heading);s.travel+=move;
        break;
      }
      default:s.speed=0;
    }
    s.maxSpeed=Math.max(s.maxSpeed,s.speed);
  }
  #checkRules(){
    const doc=this.#doc,state=this.#state,timeMs=state.timeMs;
    if(doc.trafficRules.speedLimits){
      for(const actor of doc.actors){
        if(!actor.roadId)continue;
        const road=doc.world.roads.find(r=>r.id===actor.roadId),s=state.actors[actor.id];
        const projection=projectOntoRoad(road,s.x,s.y);
        if(!projection||projection.distance>10)continue;
        const lane=actor.laneId?road.lanes.find(l=>l.id===actor.laneId):null;
        const limits=road.lanes.filter(l=>Number.isFinite(l.speedLimitMps)).map(l=>l.speedLimitMps);
        const limit=lane?lane.speedLimitMps:(limits.length?Math.max(...limits):null);
        if(limit!==null&&s.speed>limit+0.05)this.#violation('speed-limit',actor.id,null,`speed ${s.speed.toFixed(2)} m/s over limit ${limit} m/s at s=${projection.s.toFixed(1)}`);
      }
    }
    if(doc.trafficRules.signalCompliance){
      for(const actor of doc.actors){
        const s=state.actors[actor.id];
        if(s.speed<=STOPPED_SPEED)continue;
        for(const sig of this.#signals){
          if(sig.type!=='traffic-light'||!sig.schedule)continue;
          const st=this.#signalState(sig.ref,timeMs);
          if(st!=='red'&&st!=='yellow')continue;
          if(Math.hypot(sig.x-s.x,sig.y-s.y)<=SIGNAL_PASS_M)this.#violation('signal-compliance',actor.id,sig.ref,`passed ${st} signal ${sig.ref} at ${s.speed.toFixed(2)} m/s`);
        }
      }
    }
    const ids=state.order;
    for(let i=0;i<ids.length;i++)for(let j=i+1;j<ids.length;j++){
      const a=state.actors[ids[i]],b=state.actors[ids[j]];
      const ra=doc.actors.find(x=>x.id===ids[i]).dimensions.lengthM*COLLISION_FACTOR;
      const rb=doc.actors.find(x=>x.id===ids[j]).dimensions.lengthM*COLLISION_FACTOR;
      if(dist(a,b)<ra+rb){
        const key=ids[i]+'|'+ids[j];
        if(!state.collisionPairs[key]){state.collisionPairs[key]=true;this.#violation('collision',ids[i],ids[j],`actors ${ids[i]} and ${ids[j]} within contact distance`);}
      }
    }
    // Controllers consume a common pre-step snapshot. Rule checks and metrics
    // use only the completed tick, including actors held at a slower cadence.
    for(const actor of doc.actors){
      if(actor.controller.type!=='car-following')continue;
      const s=state.actors[actor.id],lead=state.actors[actor.controller.leadActorId];
      if(!lead)continue;
      const gap=this.#gap(actor,s,lead);
      s.headwayMin=s.headwayMin===null?gap:Math.min(s.headwayMin,gap);
      if(gap<doc.trafficRules.minHeadwayM&&s.speed>STOPPED_SPEED)this.#violation('headway',actor.id,actor.controller.leadActorId,`headway ${gap.toFixed(2)} m below ${doc.trafficRules.minHeadwayM} m`);
    }
  }
  #conditionHolds(cond){
    const state=this.#state;
    switch(cond.kind){
      case 'time':return state.timeMs>=cond.atMs;
      case 'actor-speed':{
        const s=state.actors[cond.actorId];if(!s)return false;
        return cond.operator==='<='?s.speed<=cond.value:cond.operator==='>='?s.speed>=cond.value:s.speed===cond.value;
      }
      case 'actor-arrived':{
        const s=state.actors[cond.actorId];if(!s)return false;
        return Math.hypot(s.x-cond.x,s.y-cond.y)<=cond.radiusM;
      }
      case 'signal-state':return this.#signalState(cond.signalId,state.timeMs)===cond.state;
      default:{
        const value=state.parameterValues[cond.name];if(value===undefined)return false;
        return cond.operator==='<='?value<=cond.value:cond.operator==='>='?value>=cond.value:value===cond.value;
      }
    }
  }
  #applyAction(action){
    const state=this.#state;
    if(action.kind==='set-parameter')state.parameterValues[action.name]=action.value;
    else if(action.kind==='set-actor-speed'){const s=state.actors[action.actorId];if(s)s.speed=action.value;}
    else state.signalOverrides[action.signalId]=action.state;
  }
  #fireSchedules(){
    const state=this.#state,doc=this.#doc,timeMs=state.timeMs;
    const firedTriggers=new Set();
    for(const trigger of doc.triggers){
      if(!this.#conditionHolds(trigger.condition))continue;
      const last=state.lastFire[trigger.id];
      if(trigger.once&&state.fired[trigger.id])continue;
      if(!trigger.once&&last!==undefined&&timeMs-last<doc.stepMs)continue;
      state.fired[trigger.id]=true;state.lastFire[trigger.id]=timeMs;firedTriggers.add(trigger.id);
      this.#recordEvent('trigger',trigger.id,null);
    }
    for(const event of doc.events){
      if(event.atMs!==null&&timeMs>=event.atMs){
        const last=state.lastFire['event:'+event.id];
        if(last===undefined||(event.repeatEveryMs!==null&&timeMs-last>=event.repeatEveryMs)){
          state.lastFire['event:'+event.id]=timeMs;
          for(const action of event.actions)this.#applyAction(action);
          this.#recordEvent('scheduled-event',event.id,null);
        }
      }
      if(event.triggerId!==null&&firedTriggers.has(event.triggerId)){
        const last=state.lastFire['triggered:'+event.id];
        if(last===undefined||event.repeatEveryMs===null||timeMs-last>=event.repeatEveryMs){
          state.lastFire['triggered:'+event.id]=timeMs;
          for(const action of event.actions)this.#applyAction(action);
          this.#recordEvent('triggered-event',event.id,event.triggerId);
        }
      }
      if(event.if!==null&&this.#conditionHolds(event.if)){
        const last=state.lastFire['if:'+event.id];
        if(last===undefined||(event.repeatEveryMs!==null&&timeMs-last>=event.repeatEveryMs)){
          state.lastFire['if:'+event.id]=timeMs;
          for(const action of event.actions)this.#applyAction(action);
          this.#recordEvent('conditional-event',event.id,null);
        }
      }
    }
  }
  #checkTermination(){
    const state=this.#state,doc=this.#doc;
    if(doc.termination.atMs!==null&&state.timeMs>=doc.termination.atMs){state.terminated=true;state.terminationReason='time-limit';return;}
    const speeds=Object.values(state.actors).map(s=>s.speed);
    if(doc.termination.allActorsStopped&&state.timeMs>=STOPPED_MIN_MS&&speeds.length&&speeds.every(v=>v<=STOPPED_SPEED)){
      state.stoppedSteps++;
      if(state.stoppedSteps>=STOPPED_STEPS){state.terminated=true;state.terminationReason='all-actors-stopped';return;}
    }else state.stoppedSteps=0;
    if(doc.termination.allActorsExited&&speeds.length){
      const outside=id=>{const s=state.actors[id];return Math.abs(s.x)>500||Math.abs(s.y)>500;};
      if(state.order.every(outside)){state.terminated=true;state.terminationReason='all-actors-exited';return;}
    }
  }
  #metrics(){
    const state=this.#state,doc=this.#doc;
    const actors={};
    for(const id of state.order){
      const s=state.actors[id];
      actors[id]={maxSpeed:s.maxSpeed,finalSpeed:s.speed,finalX:s.x,finalY:s.y,distanceTravelled:s.travel,arrivalTimeMs:s.arrivedMs,minHeadwayM:s.headwayMin};
    }
    const count=kind=>state.violations.filter(v=>v.kind===kind).length;
    return {actors,global:{'signal-violations':count('signal-compliance'),'speed-limit-violations':count('speed-limit'),collisions:count('collision'),headway:count('headway')}};
  }
  #verdict(){
    const metrics=this.#metrics(),results=[];
    for(const criterion of this.#doc.passFailCriteria){
      const value=criterion.actorId?metrics.actors[criterion.actorId]?.[metricKey(criterion.metric)]:metrics.global[criterion.metric];
      const available=typeof value==='number'&&Number.isFinite(value);
      const held=available&&(criterion.operator==='<='?value<=criterion.value:criterion.operator==='>='?value>=criterion.value:value===criterion.value);
      const status=!available?'NOT RUN':held?'PASS':'FAIL';
      results.push({...criterion,actual:available?value:null,unit:criterion.unit??unitFor(criterion.metric),status});
    }
    const status=results.some(r=>r.status==='FAIL')?'FAIL':results.some(r=>r.status==='NOT RUN')?'NOT RUN':'PASS';
    return {status,results};
  }
  summary(){
    const state=this.#state;
    return {scenarioId:this.#doc.id,seed:this.#seed,timeMs:state.timeMs,
      actors:state.order.map(id=>{const s=state.actors[id];return {id,x:s.x,y:s.y,heading:s.heading,speed:s.speed,travel:s.travel,arrivedMs:s.arrivedMs};}),
      events:state.events.slice(-128),violations:state.violations.slice(-64),
      parameterValues:{...state.parameterValues},
      terminated:state.terminated,terminationReason:state.terminationReason,
      verdict:state.terminated?state.verdict:null};
  }
  snapshot(){
    expect(this.#state, CODES.CONFLICT, 'Provider not initialized');
    if(this.#state.terminated&&this.#state.verdict===null)this.#state.verdict=this.#verdict();
    return structuredClone(this.summary());
  }
  /** Full run report: verdict, recorded events, time series and metrics. */
  report(){
    expect(this.#state, CODES.CONFLICT, 'Provider not initialized');
    if(this.#state.terminated&&this.#state.verdict===null)this.#state.verdict=this.#verdict();
    const state=this.#state;
    return {schema:SCENARIO_RUN_SCHEMA,sourceKind:'simulated',
      classification:'DETERMINISTIC_KINEMATIC_SCENARIO_FIXTURE; NOT PHYSICAL SIMULATION',
      scenarioId:this.#doc.id,seed:this.#seed,plannedDurationMs:this.#doc.durationMs,
      actualTimeMs:state.timeMs,steps:Math.round(state.timeMs/SCENARIO_STEP_MS),
      terminated:state.terminated,terminationReason:state.terminationReason,
      verdict:state.verdict,events:state.events,violations:state.violations,
      metrics:this.#metrics(),series:state.series,
      parameterValues:{...state.parameterValues},
      limitations:['Kinematic educational fixture: no tire, powertrain, sensor or collision-dynamics physics.','Rule checks are declarative geometric checks over the scenario model, not traffic-law compliance.','Signal schedules must be authored in the scenario; OpenDRIVE import does not fabricate timing.']};
  }
  checkpoint(){
    expect(this.#state, CODES.CONFLICT, 'Provider not initialized');
    return JSON.parse(JSON.stringify({doc:this.#doc,state:this.#state}));
  }
  restore(checkpoint){
    expect(checkpoint&&checkpoint.doc&&checkpoint.state, CODES.INVALID_INPUT, 'Invalid scenario checkpoint');
    // Both halves are detached from the caller's object. `checkpoint()` JSON-clones on the way out,
    // so the caller owns that copy; installing it by reference here would let the steps that follow
    // mutate it in place, and a second restore(cp) would then resume from the END of the first
    // restored run instead of from the checkpoint. The document line above already detaches by
    // re-validating into a fresh object; the state line had no such guard.
    this.#doc=validateScenarioDocument(checkpoint.doc);this.#state=structuredClone(checkpoint.state);this.#rng=createSeededRng(this.#seed);
    return structuredClone(this.summary());
  }
  close(){this.#closed=true;this.#state=null;}
}

function metricKey(metric){
  return {'max-speed':'maxSpeed','final-speed':'finalSpeed','final-x':'finalX','final-y':'finalY','distance-travelled':'distanceTravelled','arrival-time-ms':'arrivalTimeMs','min-headway-m':'minHeadwayM'}[metric];
}
function unitFor(metric){
  return {'max-speed':'m/s','final-speed':'m/s','final-x':'m','final-y':'m','distance-travelled':'m','arrival-time-ms':'ms','min-headway-m':'m'}[metric]??'count';
}

/** Headless run of one scenario document. Deterministic for a fixed seed. */
export function runScenario(document,{seed}={}){
  const doc=validateScenarioDocument(document);
  const effectiveSeed=seed??doc.seed;
  const provider=new ScenarioTrafficProvider(doc);
  const engine=new SimulationEngine(provider,doc,{seed:effectiveSeed,stepMs:SCENARIO_STEP_MS});
  let report=null,steps=0;
  try{
    engine.reset();engine.start();
    while(steps<MAX_RUN_STEPS){
      engine.step();steps++;
      if(engine.snapshot().model.terminated)break;
    }
    report=provider.report();
    report.engineSteps=steps;
    report.hitStepLimit=!engine.snapshot().model.terminated;
  }finally{
    try{if(engine.status==='running')engine.stop();}catch{}
    engine.close();
  }
  return report;
}
