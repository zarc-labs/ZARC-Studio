/* SPDX-License-Identifier: Apache-2.0 */
// Authoritative versioned scenario document for the W2 scenario workstream.
// DOM-free, dependency-free, deterministic. The validator is authoritative;
// schemas/scenario.schema.json documents the same shape for tooling.
import {CODES, StudioError} from '../core/errors.mjs';

export const SCENARIO_SCHEMA='zarc-studio.scenario/1';
export const SCENARIO_STEP_MS=100;
export const SCENARIO_LIMITS=Object.freeze({
  actors:32, waypoints:64, triggers:32, events:32, criteria:32, parameters:16,
  roads:16, lanesPerRoad:8, signalsPerRoad:8, includes:4, includeDepth:2,
  durationMs:[100,60000], worldExtentM:500, outcomes:16, signalSchedule:16,
  geometryPoints:256, maxErrors:10});
const ID=/^[a-z][a-z0-9-]{0,63}$/, PARAM=/^[a-z][A-Za-z0-9_]{0,31}$/, REF=/^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$/;
const OPERATORS=['<=','>=','=='];
const METRICS=Object.freeze(['max-speed','final-speed','final-x','final-y','distance-travelled','arrival-time-ms','min-headway-m','signal-violations','speed-limit-violations','collisions']);
const ACTOR_METRICS=new Set(['max-speed','final-speed','final-x','final-y','distance-travelled','arrival-time-ms','min-headway-m']);
const TRIGGER_KINDS=['time','actor-speed','actor-arrived','signal-state','parameter'];

const isPlain=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const finite=(v,lo,hi)=>typeof v==='number'&&Number.isFinite(v)&&v>=lo&&v<=hi;
const integer=(v,lo,hi)=>Number.isSafeInteger(v)&&v>=lo&&v<=hi;
const bool=v=>typeof v==='boolean';
const text=(v,max)=>typeof v==='string'&&v.length>0&&v.length<=max;
const present=v=>v!==undefined&&v!==null;

class DocError extends StudioError{
  constructor(path,message){super(CODES.INVALID_INPUT,`scenario${path?'.'+path:''}: ${message}`);this.path=path;}
}

/** Validate and normalize a scenario document. Throws a StudioError whose
 * message is path-qualified ("scenario.actors[0].controller: ..."); at most
 * SCENARIO_LIMITS.maxErrors are reported together. */
export function validateScenarioDocument(input,{depth=0}={}){
  if(!isPlain(input))throw new DocError('','document must be a JSON object');
  const errors=[];
  const err=(path,message)=>{if(errors.length<SCENARIO_LIMITS.maxErrors)errors.push(new DocError(path,message));};
  const allowed=new Set(['schema','version','id','name','description','seed','stepMs','durationMs','parameters','randomization','world','actors','trafficRules','triggers','events','termination','expectedOutcomes','passFailCriteria','composition','compatibility']);
  for(const key of Object.keys(input))if(!allowed.has(key))err('',`unknown field "${key}"`);
  if(input.stepMs!==undefined&&input.stepMs!==SCENARIO_STEP_MS)err('stepMs',`must equal ${SCENARIO_STEP_MS} (the engine's fixed scenario step)`);
  if(input.schema!==SCENARIO_SCHEMA)err('schema',`must equal "${SCENARIO_SCHEMA}"`);
  if(input.version!==1)err('version','must equal 1');
  if(!ID.test(String(input.id??'')))err('id','must match /^[a-z][a-z0-9-]{0,63}$/');
  if(input.name!==undefined&&!text(input.name,120))err('name','must be 1–120 characters');
  if(input.description!==undefined&&!text(input.description,500))err('description','must be 1–500 characters');
  if(input.seed!==undefined&&!integer(input.seed,0,0xffffffff))err('seed','must be a uint32');
  if(!integer(input.durationMs,1,1e9)||input.durationMs%SCENARIO_STEP_MS!==0||input.durationMs<SCENARIO_LIMITS.durationMs[0]||input.durationMs>SCENARIO_LIMITS.durationMs[1])
    err('durationMs',`must be a multiple of ${SCENARIO_STEP_MS} between ${SCENARIO_LIMITS.durationMs[0]} and ${SCENARIO_LIMITS.durationMs[1]}`);
  if(errors.length)throw new DocError('',errors.map(e=>e.message).join(' | '));

  const doc={schema:SCENARIO_SCHEMA,version:1,id:input.id,name:input.name,description:input.description,
    seed:input.seed??1,durationMs:input.durationMs,stepMs:SCENARIO_STEP_MS};

  // Parameters (mutable during composition merging; frozen at the end)
  const parameters={};
  if(input.parameters!==undefined){
    if(!isPlain(input.parameters))err('parameters','must be an object');
    else{
      const names=Object.keys(input.parameters);
      if(names.length>SCENARIO_LIMITS.parameters)err('parameters',`at most ${SCENARIO_LIMITS.parameters} parameters`);
      for(const name of names){
        const spec=input.parameters[name];
        if(!PARAM.test(name)){err(`parameters.${name}`,'name must match /^[a-z][A-Za-z0-9_]{0,31}$/');continue;}
        if(!isPlain(spec)){err(`parameters.${name}`,'must be an object');continue;}
        const {default:def,min,max,sweep}=spec;
        if(Object.keys(spec).some(k=>!['default','min','max','sweep'].includes(k))){err(`parameters.${name}`,'supports default, min, max and optional sweep only');continue;}
        if(!finite(def,-1e6,1e6)){err(`parameters.${name}.default`,'must be a finite number');continue;}
        if(!finite(min,-1e6,1e6)||!finite(max,-1e6,1e6)||min>def||def>max){err(`parameters.${name}`,'requires min <= default <= max');continue;}
        if(sweep!==undefined&&(!Array.isArray(sweep)||sweep.length<1||sweep.length>32||!sweep.every(v=>finite(v,min,max))||new Set(sweep).size!==sweep.length)){err(`parameters.${name}.sweep`,'must be 1–32 unique finite values within [min, max]');continue;}
        parameters[name]=Object.freeze({default:def,min,max,...(sweep?{sweep:Object.freeze([...sweep])}:{})});
      }
    }
  }

  // Randomization
  if(input.randomization!==undefined){
    const r=input.randomization;
    if(!isPlain(r)||Object.keys(r).some(k=>!['speedVarianceRatio'].includes(k))||!finite(r.speedVarianceRatio,0,0.5))err('randomization','requires speedVarianceRatio between 0 and 0.5');
  }
  doc.randomization=Object.freeze({speedVarianceRatio:input.randomization?.speedVarianceRatio??0});

  // World (road network, optionally imported from OpenDRIVE)
  let world=null;const signalIndex=new Map();
  if(present(input.world)){
    if(!isPlain(input.world)||!Array.isArray(input.world.roads)||Object.keys(input.world).some(k=>!['roads','compatibility'].includes(k)))err('world','must contain a roads array (and optional compatibility record)');
    else{
      const {roads}=input.world;
      if(roads.length>SCENARIO_LIMITS.roads)err('world.roads',`at most ${SCENARIO_LIMITS.roads} roads`);
      const roadIds=new Set();const parsed=[];
      for(let i=0;i<roads.length;i++){
        const road=roads[i],path=`world.roads[${i}]`;
        if(!isPlain(road)||!REF.test(String(road.id??''))||Object.keys(road).some(k=>!['id','lengthM','lanes','geometry','signals','compatibility'].includes(k))){err(path,'requires id, lengthM, lanes, geometry and optional signals/compatibility');continue;}
        if(roadIds.has(road.id)){err(`${path}.id`,'duplicate road id');continue;}
        if(!finite(road.lengthM,1,5000)){err(`${path}.lengthM`,'must be between 1 and 5000');continue;}
        if(!Array.isArray(road.lanes)||road.lanes.length<1||road.lanes.length>SCENARIO_LIMITS.lanesPerRoad){err(`${path}.lanes`,'requires 1–8 lanes');continue;}
        const lanes=[];let laneError=false;
        for(let j=0;j<road.lanes.length;j++){
          const lane=road.lanes[j],lp=`${path}.lanes[${j}]`;
          if(!isPlain(lane)||!REF.test(String(lane.id??''))||!integer(lane.index,0,7)||!['positive','negative','none'].includes(lane.direction)||!(finite(lane.speedLimitMps,0,83.4)||lane.speedLimitMps===null)||!finite(lane.widthM,2,6)){err(lp,'requires id, index 0–7, direction, speedLimitMps 0–83.4 or null (no encoded limit) and widthM 2–6');laneError=true;break;}
          lanes.push(Object.freeze({id:lane.id,index:lane.index,direction:lane.direction,speedLimitMps:lane.speedLimitMps,widthM:lane.widthM}));
        }
        if(laneError)continue;
        if(!isPlain(road.geometry)||!Array.isArray(road.geometry.points)||road.geometry.points.length<2||road.geometry.points.length>SCENARIO_LIMITS.geometryPoints){err(`${path}.geometry.points`,'requires 2–256 [s, x, y] centerline points');continue;}
        let sPrev=-1,geometryError=false;const points=[];
        for(const p of road.geometry.points){
          if(!Array.isArray(p)||p.length!==3||!p.every(v=>finite(v,-500,500))||p[0]<sPrev||p[0]>road.lengthM){err(`${path}.geometry.points`,'each point is [s, x, y] with finite values, s non-decreasing and within [0, lengthM]');geometryError=true;break;}
          sPrev=p[0];points.push(Object.freeze([p[0],p[1],p[2]]));
        }
        if(geometryError)continue;
        const signals=[];let signalError=false;
        if(road.signals!==undefined){
          if(!Array.isArray(road.signals)||road.signals.length>SCENARIO_LIMITS.signalsPerRoad){err(`${path}.signals`,'requires at most 8 signals');signalError=true;}
          else{
            const signalIds=new Set();
            for(let j=0;j<road.signals.length&&!signalError;j++){
              const signal=road.signals[j],sp=`${path}.signals[${j}]`;
              if(!isPlain(signal)||!REF.test(String(signal.id??''))||signalIds.has(signal.id)||!['traffic-light','sign','unspecified'].includes(signal.type)||!finite(signal.s,0,road.lengthM)){err(sp,'requires unique id, type traffic-light|sign|unspecified and s within the road length');signalError=true;break;}
              let schedule=null;
              if(signal.schedule!==undefined&&signal.schedule!==null){
                if(!Array.isArray(signal.schedule)||signal.schedule.length<1||signal.schedule.length>SCENARIO_LIMITS.signalSchedule){err(`${sp}.schedule`,'requires 1–16 phases');signalError=true;break;}
                let fromPrev=-1;schedule=[];
                for(const phase of signal.schedule){
                  if(!isPlain(phase)||!['green','yellow','red'].includes(phase.state)||!integer(phase.fromMs,0,doc.durationMs)||phase.fromMs<=fromPrev){err(`${sp}.schedule`,'phases need state green|yellow|red and strictly increasing fromMs');signalError=true;break;}
                  fromPrev=phase.fromMs;schedule.push(Object.freeze({fromMs:phase.fromMs,state:phase.state}));
                }
                if(signalError)break;
              }
              signalIds.add(signal.id);
              signals.push(Object.freeze({id:signal.id,type:signal.type,s:signal.s,laneId:signal.laneId??null,schedule:schedule?Object.freeze(schedule):null}));
            }
          }
        }
        if(signalError)continue;
        roadIds.add(road.id);
        for(const signal of signals)signalIndex.set(`${road.id}:${signal.id}`,signal);
        parsed.push(Object.freeze({id:road.id,lengthM:road.lengthM,lanes:Object.freeze(lanes),geometry:Object.freeze({points:Object.freeze(points)}),signals:Object.freeze(signals),compatibility:road.compatibility??null}));
      }
      if(!errors.length)world=Object.freeze({roads:Object.freeze(parsed)});
    }
  }

  // Actors
  const actors=[],actorIds=new Set();
  if(!Array.isArray(input.actors)||input.actors.length<1||input.actors.length>SCENARIO_LIMITS.actors)err('actors',`requires 1–${SCENARIO_LIMITS.actors} actors`);
  else for(let i=0;i<input.actors.length;i++){
    const actor=input.actors[i],path=`actors[${i}]`;
    if(!isPlain(actor)||!REF.test(String(actor.id??''))||Object.keys(actor).some(k=>!['id','kind','controller','spawn','dimensions','roadId','laneId','updateEveryMs'].includes(k))){err(path,'requires id, kind, controller, spawn and optional dimensions/roadId/laneId/updateEveryMs');continue;}
    if(actorIds.has(actor.id)){err(`${path}.id`,'duplicate actor id');continue;}
    if(!['vehicle','pedestrian','cyclist'].includes(actor.kind)){err(`${path}.kind`,'must be vehicle, pedestrian or cyclist');continue;}
    const c=actor.controller;
    if(!isPlain(c)||!['trajectory','car-following','crossing','pattern','standstill'].includes(c.type)){err(`${path}.controller`,'type must be trajectory|car-following|crossing|pattern|standstill');continue;}
    let controller=null;
    try{controller=validateController(c,doc,path);}
    catch(error){err(path,String(error.message??error).replace(/^scenario[^:]*: /,''));continue;}
    if(!isPlain(actor.spawn)||!finite(actor.spawn.x,-500,500)||!finite(actor.spawn.y,-500,500)||(actor.spawn.heading!==undefined&&!finite(actor.spawn.heading,-4*Math.PI,4*Math.PI))||(actor.spawn.speed!==undefined&&!finite(actor.spawn.speed,0,33))){err(`${path}.spawn`,'requires finite x, y in [-500, 500] and optional heading/speed');continue;}
    let dimensions={lengthM:actor.kind==='vehicle'?4.5:actor.kind==='cyclist'?1.8:0.6,widthM:actor.kind==='vehicle'?1.9:actor.kind==='cyclist'?0.7:0.6};
    if(actor.dimensions!==undefined){
      const d=actor.dimensions;
      if(!isPlain(d)||!finite(d.lengthM,0.2,20)||!finite(d.widthM,0.2,6)){err(`${path}.dimensions`,'requires lengthM 0.2–20 and widthM 0.2–6');continue;}
      dimensions={lengthM:d.lengthM,widthM:d.widthM};
    }
    if(present(actor.roadId)&&!world?.roads.some(r=>r.id===actor.roadId)){err(`${path}.roadId`,'references an unknown road in the scenario world');continue;}
    if(actor.updateEveryMs!==undefined&&(!integer(actor.updateEveryMs,SCENARIO_STEP_MS,5000)||actor.updateEveryMs%SCENARIO_STEP_MS!==0)){err(`${path}.updateEveryMs`,'must be a multiple of 100 ms between 100 and 5000 (multi-rate actor control)');continue;}
    actorIds.add(actor.id);
    actors.push(Object.freeze({id:actor.id,kind:actor.kind,controller:controller,spawn:Object.freeze({x:actor.spawn.x,y:actor.spawn.y,heading:actor.spawn.heading??0,speed:actor.spawn.speed??0}),dimensions:Object.freeze(dimensions),roadId:actor.roadId??null,laneId:actor.laneId??null,updateEveryMs:actor.updateEveryMs??SCENARIO_STEP_MS}));
  }
  // Car-following leads must reference known actors (checked after the pass so
  // forward references within one document are admitted).
  for(const actor of actors)if(actor.controller.type==='car-following'&&!actorIds.has(actor.controller.leadActorId))err(`actors(${actor.id}).controller.leadActorId`,'references an unknown actor');

  // Traffic rules
  const rules=input.trafficRules??{};
  if(!isPlain(rules)||Object.keys(rules).some(k=>!['speedLimits','signalCompliance','minHeadwayM'].includes(k))||(rules.speedLimits!==undefined&&!bool(rules.speedLimits))||(rules.signalCompliance!==undefined&&!bool(rules.signalCompliance))||(rules.minHeadwayM!==undefined&&!finite(rules.minHeadwayM,0.5,50)))err('trafficRules','supports speedLimits, signalCompliance booleans and optional minHeadwayM 0.5–50');
  const trafficRules=Object.freeze({speedLimits:isPlain(rules)?rules.speedLimits??true:true,signalCompliance:isPlain(rules)?rules.signalCompliance??true:true,minHeadwayM:isPlain(rules)?rules.minHeadwayM??1.0:1.0});

  // Triggers
  const triggers=[],triggerIds=new Set();
  const condCtx={durationMs:doc.durationMs,parameters};
  if(input.triggers!==undefined){
    if(!Array.isArray(input.triggers)||input.triggers.length>SCENARIO_LIMITS.triggers)err('triggers',`requires at most ${SCENARIO_LIMITS.triggers} triggers`);
    else for(let i=0;i<input.triggers.length;i++){
      const trigger=input.triggers[i],path=`triggers[${i}]`;
      try{
        if(!isPlain(trigger)||!REF.test(String(trigger.id??''))||triggerIds.has(trigger.id))throw new DocError(path,'requires unique id');
        if(!TRIGGER_KINDS.includes(trigger.kind))throw new DocError(`${path}.kind`,'must be one of '+TRIGGER_KINDS.join('|'));
        if(trigger.once!==undefined&&!bool(trigger.once))throw new DocError(`${path}.once`,'must be boolean');
        const condition=validateCondition(trigger.condition??trigger,condCtx,actorIds,signalIndex,path);
        triggerIds.add(trigger.id);
        triggers.push(Object.freeze({id:trigger.id,kind:trigger.kind,condition:condition,once:trigger.once??true}));
      }catch(error){err(path,String(error.message??error).replace(/^scenario[^:]*: /,''));}
    }
  }

  // Events
  const events=[],eventIds=new Set();
  if(input.events!==undefined){
    if(!Array.isArray(input.events)||input.events.length>SCENARIO_LIMITS.events)err('events',`requires at most ${SCENARIO_LIMITS.events} events`);
    else for(let i=0;i<input.events.length;i++){
      const event=input.events[i],path=`events[${i}]`;
      try{
        if(!isPlain(event)||!REF.test(String(event.id??''))||eventIds.has(event.id)||Object.keys(event).some(k=>!['id','atMs','triggerId','if','actions','repeatEveryMs'].includes(k)))throw new DocError(path,'requires unique id and optional atMs/triggerId/if/actions/repeatEveryMs');
        if(!present(event.atMs)&&!present(event.triggerId)&&!present(event.if))throw new DocError(path,'requires atMs scheduling, a triggerId or an if condition');
        if(present(event.atMs)&&!integer(event.atMs,0,doc.durationMs))throw new DocError(`${path}.atMs`,'must be an integer 0–durationMs');
        if(present(event.triggerId)&&!triggerIds.has(event.triggerId))throw new DocError(`${path}.triggerId`,'references an unknown trigger');
        if(present(event.repeatEveryMs)&&(!integer(event.repeatEveryMs,SCENARIO_STEP_MS,doc.durationMs)||event.repeatEveryMs%SCENARIO_STEP_MS!==0))throw new DocError(`${path}.repeatEveryMs`,'must be a multiple of 100 ms within the duration');
        let cond=null;
        if(present(event.if)){if(!isPlain(event.if))throw new DocError(`${path}.if`,'must be an object');cond=validateCondition(event.if,condCtx,actorIds,signalIndex,`${path}.if`);}
        const actions=[];
        if(!Array.isArray(event.actions)||event.actions.length>8)throw new DocError(`${path}.actions`,'requires 0–8 actions');
        for(let j=0;j<event.actions.length;j++){
          const action=event.actions[j],ap=`${path}.actions[${j}]`;
          if(!isPlain(action)||!['set-parameter','set-actor-speed','set-signal-state'].includes(action.kind)||Object.keys(action).some(k=>!['kind','name','value','actorId','signalId','state'].includes(k)))throw new DocError(ap,'kind must be set-parameter|set-actor-speed|set-signal-state with matching fields');
          if(action.kind==='set-parameter'){
            if(!Object.hasOwn(parameters,String(action.name??''))||!finite(action.value,-1e6,1e6))throw new DocError(ap,'requires a known parameter name and finite value');
            actions.push(Object.freeze({kind:'set-parameter',name:action.name,value:action.value}));
          }else if(action.kind==='set-actor-speed'){
            if(!actorIds.has(action.actorId)||!finite(action.value,0,33))throw new DocError(ap,'requires a known actorId and speed 0–33');
            actions.push(Object.freeze({kind:'set-actor-speed',actorId:action.actorId,value:action.value}));
          }else{
            if(!signalIndex.has(String(action.signalId??''))||!['green','yellow','red'].includes(action.state))throw new DocError(ap,'requires a known signal reference and state');
            actions.push(Object.freeze({kind:'set-signal-state',signalId:action.signalId,state:action.state}));
          }
        }
        eventIds.add(event.id);
        events.push(Object.freeze({id:event.id,atMs:event.atMs??null,triggerId:event.triggerId??null,if:cond?Object.freeze(cond):null,actions:Object.freeze(actions),repeatEveryMs:event.repeatEveryMs??null}));
      }catch(error){err(path,String(error.message??error).replace(/^scenario[^:]*: /,''));}
    }
  }

  // Termination
  const term=input.termination;
  if(!isPlain(term)||Object.keys(term).filter(k=>present(term[k])).length===0||Object.keys(term).some(k=>!['atMs','allActorsStopped','allActorsExited'].includes(k)))err('termination','requires at least one of atMs, allActorsStopped, allActorsExited');
  else{
    if(present(term.atMs)&&!integer(term.atMs,SCENARIO_STEP_MS,doc.durationMs))err('termination.atMs',`must be a multiple of ${SCENARIO_STEP_MS} ms up to durationMs`);
    for(const key of ['allActorsStopped','allActorsExited'])if(present(term[key])&&!bool(term[key]))err(`termination.${key}`,'must be boolean');
  }
  const termination=Object.freeze({atMs:isPlain(term)?term.atMs??null:null,allActorsStopped:isPlain(term)?term.allActorsStopped??false:false,allActorsExited:isPlain(term)?term.allActorsExited??false:false});

  // Expected outcomes (declarative statements, assessed through criteria)
  const outcomes=[];
  if(input.expectedOutcomes!==undefined){
    if(!Array.isArray(input.expectedOutcomes)||input.expectedOutcomes.length>SCENARIO_LIMITS.outcomes)err('expectedOutcomes',`requires at most ${SCENARIO_LIMITS.outcomes} outcomes`);
    else{
      const outcomeIds=new Set();
      for(let i=0;i<input.expectedOutcomes.length;i++){
        const outcome=input.expectedOutcomes[i],path=`expectedOutcomes[${i}]`;
        if(!isPlain(outcome)||!REF.test(String(outcome.id??''))||outcomeIds.has(outcome.id)||Object.keys(outcome).some(k=>!['id','statement','criterionId'].includes(k))||!text(outcome.statement,240)){err(path,'requires unique id and a 1–240 character statement');continue;}
        if(present(outcome.criterionId)&&!REF.test(String(outcome.criterionId))){err(`${path}.criterionId`,'must be a valid identifier');continue;}
        outcomeIds.add(outcome.id);
        outcomes.push(Object.freeze({id:outcome.id,statement:outcome.statement,criterionId:outcome.criterionId??null}));
      }
    }
  }

  // Pass/fail criteria
  const criteria=[],criterionIds=new Set();
  if(!Array.isArray(input.passFailCriteria)||input.passFailCriteria.length<1||input.passFailCriteria.length>SCENARIO_LIMITS.criteria)err('passFailCriteria',`requires 1–${SCENARIO_LIMITS.criteria} criteria`);
  else for(let i=0;i<input.passFailCriteria.length;i++){
    const criterion=input.passFailCriteria[i],path=`passFailCriteria[${i}]`;
    if(!isPlain(criterion)||!REF.test(String(criterion.id??''))||criterionIds.has(criterion.id)||Object.keys(criterion).some(k=>!['id','metric','actorId','operator','value','unit','required'].includes(k))){err(path,'requires unique id, metric, operator, value and optional actorId/unit/required');continue;}
    if(!METRICS.includes(criterion.metric)){err(`${path}.metric`,'unsupported metric: '+criterion.metric);continue;}
    if(ACTOR_METRICS.has(criterion.metric)&&!actorIds.has(criterion.actorId)){err(`${path}.actorId`,'is required and must reference a known actor for metric '+criterion.metric);continue;}
    if(present(criterion.actorId)&&!actorIds.has(criterion.actorId)){err(`${path}.actorId`,'references an unknown actor');continue;}
    if(!OPERATORS.includes(criterion.operator)){err(`${path}.operator`,'must be <=, >= or ==');continue;}
    if(!finite(criterion.value,-1e6,1e6)){err(`${path}.value`,'must be a finite number');continue;}
    if(present(criterion.unit)&&!text(criterion.unit,24)){err(`${path}.unit`,'must be 1–24 characters');continue;}
    if(present(criterion.required)&&!bool(criterion.required)){err(`${path}.required`,'must be boolean');continue;}
    criterionIds.add(criterion.id);
    criteria.push(Object.freeze({id:criterion.id,metric:criterion.metric,actorId:criterion.actorId??null,operator:criterion.operator,value:criterion.value,unit:criterion.unit??null,required:criterion.required??true}));
  }

  // Composition: inline included scenarios merged with prefixed identifiers
  let composition=null,merged=null;
  if(present(input.composition)){
    if(Array.isArray(input.composition))composition=input.composition; // normalized record from a prior validation
    else if(depth>=SCENARIO_LIMITS.includeDepth)err('composition','include nesting depth exceeds the limit');
    else if(!isPlain(input.composition)||!Array.isArray(input.composition.includes)||input.composition.includes.length>SCENARIO_LIMITS.includes)err('composition','requires an includes array of at most 4 inline scenario documents');
    else{
      merged={actors:[...actors],triggers:[...triggers],events:[...events],passFailCriteria:[...criteria],expectedOutcomes:[...outcomes],parameters:{...parameters}};
      composition=[];
      input.composition.includes.forEach((included,index)=>{
        const prefix=`inc${index}-`;
        try{
          const child=validateScenarioDocument(included,{depth:depth+1});
          const childHasSignals=child.world?.roads.some(r=>r.signals.length>0);
          const childSignalsReferenced=child.triggers.some(t=>t.condition.kind==='signal-state')||child.events.some(e=>e.if?.kind==='signal-state'||e.actions.some(a=>a.kind==='set-signal-state'));
          if(childHasSignals&&childSignalsReferenced)throw new DocError('','composition cannot merge signal references; define world signals in the including document');
          for(const id of [...child.actors.map(a=>a.id),...child.triggers.map(t=>t.id),...child.events.map(e=>e.id),...child.passFailCriteria.map(c=>c.id)])
            if(actorIds.has(prefix+id)||triggerIds.has(prefix+id)||eventIds.has(prefix+id)||criterionIds.has(prefix+id))throw new DocError('',`merged identifier collides: ${prefix+id}`);
          for(const actor of child.actors){actorIds.add(prefix+actor.id);const keepsRoad=world?.roads.some(r=>r.id===actor.roadId);merged.actors.push({...actor,id:prefix+actor.id,roadId:keepsRoad?actor.roadId:null,laneId:keepsRoad?actor.laneId:null,controller:actor.controller.type==='car-following'?{...actor.controller,leadActorId:prefix+actor.controller.leadActorId}:actor.controller});}
          for(const trigger of child.triggers){triggerIds.add(prefix+trigger.id);merged.triggers.push({...trigger,id:prefix+trigger.id,condition:prefixCondition(trigger.condition,prefix,actorIds)});}
          for(const event of child.events){eventIds.add(prefix+event.id);merged.events.push({...event,id:prefix+event.id,triggerId:event.triggerId?prefix+event.triggerId:event.triggerId});}
          for(const criterion of child.passFailCriteria){criterionIds.add(prefix+criterion.id);merged.passFailCriteria.push({...criterion,id:prefix+criterion.id,actorId:criterion.actorId?prefix+criterion.actorId:criterion.actorId});}
          for(const outcome of child.expectedOutcomes)merged.expectedOutcomes.push({...outcome,id:prefix+outcome.id});
          for(const [name,spec] of Object.entries(child.parameters)){
            if(Object.hasOwn(parameters,name)){if(parameters[name].default!==spec.default)throw new DocError('',`parameter ${name} conflicts with the including document`);}
            else parameters[name]=spec;
          }
          composition.push(Object.freeze({sourceId:child.id,actors:child.actors.length,triggers:child.triggers.length,events:child.events.length,criteria:child.passFailCriteria.length}));
        }catch(error){err(`composition.includes[${index}]`,String(error.message??error).replace(/^scenario[^:]*: /,''));}
      });
    }
  }
  if(present(input.compatibility)&&!isPlain(input.compatibility))err('compatibility','must be an object when present');

  if(errors.length)throw new DocError('',errors.map(e=>e.message).join(' | '));
  const effective=merged??{actors,triggers,events,passFailCriteria:criteria,expectedOutcomes:outcomes,parameters};
  return Object.freeze({
    schema:SCENARIO_SCHEMA,version:1,id:doc.id,name:doc.name,description:doc.description,
    seed:doc.seed,durationMs:doc.durationMs,stepMs:SCENARIO_STEP_MS,
    parameters:Object.freeze({...effective.parameters}),
    randomization:doc.randomization,
    world:world?Object.freeze({roads:world.roads}):null,
    actors:Object.freeze(effective.actors),trafficRules,
    triggers:Object.freeze(effective.triggers),events:Object.freeze(effective.events),
    termination,expectedOutcomes:Object.freeze(effective.expectedOutcomes),
    passFailCriteria:Object.freeze(effective.passFailCriteria),
    composition:composition?Object.freeze(composition):null,
    compatibility:input.compatibility?Object.freeze(structuredClone(input.compatibility)):null});
}

function prefixCondition(condition,prefix){
  const out={...condition};
  if(out.actorId)out.actorId=prefix+out.actorId;
  return out;
}

function validateController(c,doc,path){
  const message=error=>new DocError(`${path}.controller`,error);
  switch(c.type){
    case 'trajectory':{
      if(!Array.isArray(c.waypoints)||c.waypoints.length<1||c.waypoints.length>SCENARIO_LIMITS.waypoints||Object.keys(c).some(k=>!['type','waypoints','speedMps','loop'].includes(k)))throw message('trajectory requires 1–64 waypoints, speedMps and optional loop');
      let tPrev=-1;const waypoints=[];
      for(let i=0;i<c.waypoints.length;i++){
        const wp=c.waypoints[i];
        if(!isPlain(wp)||!finite(wp.x,-500,500)||!finite(wp.y,-500,500)||Object.keys(wp).some(k=>!['tMs','x','y'].includes(k)))throw message(`waypoints[${i}] requires finite x, y and optional tMs`);
        const tMs=wp.tMs;
        if(tMs!==undefined){
          if(!integer(tMs,0,doc.durationMs))throw message(`waypoints[${i}].tMs must be an integer up to durationMs`);
          if(tMs<=tPrev)throw message('waypoint times must strictly increase');
          tPrev=tMs;
        }
        waypoints.push(Object.freeze({tMs:tMs??null,x:wp.x,y:wp.y}));
      }
      const timed=waypoints.filter(wp=>wp.tMs!==null).length;
      if(timed!==0&&timed!==waypoints.length)throw message('waypoints must either all carry tMs or none do');
      if(!finite(c.speedMps,0,33))throw message('speedMps must be between 0 and 33');
      if(c.loop!==undefined&&!bool(c.loop))throw message('loop must be boolean');
      return Object.freeze({type:'trajectory',waypoints:Object.freeze(waypoints),speedMps:c.speedMps,loop:c.loop??false});
    }
    case 'car-following':{
      if(!REF.test(String(c.leadActorId??''))||Object.keys(c).some(k=>!['type','leadActorId','desiredSpeedMps','minGapM','maxAccelMps2','maxDecelMps2'].includes(k)))throw message('car-following requires leadActorId, desiredSpeedMps, minGapM, maxAccelMps2 and maxDecelMps2');
      if(!finite(c.desiredSpeedMps,0,33))throw message('desiredSpeedMps must be between 0 and 33');
      if(!finite(c.minGapM,0.5,50))throw message('minGapM must be between 0.5 and 50');
      if(!finite(c.maxAccelMps2,0.1,8))throw message('maxAccelMps2 must be between 0.1 and 8');
      if(!finite(c.maxDecelMps2,0.5,10))throw message('maxDecelMps2 must be between 0.5 and 10');
      return Object.freeze({type:'car-following',leadActorId:c.leadActorId,desiredSpeedMps:c.desiredSpeedMps,minGapM:c.minGapM,maxAccelMps2:c.maxAccelMps2,maxDecelMps2:c.maxDecelMps2});
    }
    case 'crossing':{
      if(!Array.isArray(c.target)||c.target.length!==2||!c.target.every(v=>finite(v,-500,500))||Object.keys(c).some(k=>!['type','target','speedMps','yieldToSignals'].includes(k)))throw message('crossing requires a two-element target [x, y], speedMps and optional yieldToSignals');
      if(!finite(c.speedMps,0.5,10))throw message('speedMps must be between 0.5 and 10');
      if(c.yieldToSignals!==undefined&&!bool(c.yieldToSignals))throw message('yieldToSignals must be boolean');
      return Object.freeze({type:'crossing',target:Object.freeze([c.target[0],c.target[1]]),speedMps:c.speedMps,yieldToSignals:c.yieldToSignals??true});
    }
    case 'pattern':{
      if(Object.keys(c).some(k=>!['type','from','to','speedMps','pauseMs'].includes(k)))throw message('pattern requires from, to, speedMps and optional pauseMs');
      for(const key of ['from','to'])if(!Array.isArray(c[key])||c[key].length!==2||!c[key].every(v=>finite(v,-500,500)))throw message(`pattern requires ${key} [x, y]`);
      if(!finite(c.speedMps,0.5,6))throw message('pattern speedMps must be between 0.5 and 6');
      if(c.pauseMs!==undefined&&!integer(c.pauseMs,0,10000))throw message('pauseMs must be an integer 0–10000');
      return Object.freeze({type:'pattern',from:Object.freeze([...c.from]),to:Object.freeze([...c.to]),speedMps:c.speedMps,pauseMs:c.pauseMs??0});
    }
    default:
      if(Object.keys(c).some(k=>!['type'].includes(k)))throw message('standstill takes no further fields');
      return Object.freeze({type:'standstill'});
  }
}

/** Validate one trigger/event condition shape and return its normalized form. */
function validateCondition(cond,doc,actorIds,signalIndex,path){
  if(!isPlain(cond)||!TRIGGER_KINDS.includes(cond.kind))throw new DocError(`${path}.kind`,'must be one of '+TRIGGER_KINDS.join('|'));
  switch(cond.kind){
    case 'time':
      if(!integer(cond.atMs,0,doc.durationMs))throw new DocError(`${path}.atMs`,'must be an integer 0–durationMs');
      return Object.freeze({kind:'time',atMs:cond.atMs});
    case 'actor-speed':{
      if(!actorIds.has(cond.actorId))throw new DocError(`${path}.actorId`,'references an unknown actor');
      if(!OPERATORS.includes(cond.operator)||!finite(cond.value,0,40))throw new DocError(path,'requires operator <=|>=|== and value 0–40');
      return Object.freeze({kind:'actor-speed',actorId:cond.actorId,operator:cond.operator,value:cond.value});
    }
    case 'actor-arrived':{
      if(!actorIds.has(cond.actorId))throw new DocError(`${path}.actorId`,'references an unknown actor');
      if(!finite(cond.x,-500,500)||!finite(cond.y,-500,500)||!finite(cond.radiusM,0.1,50))throw new DocError(path,'requires x, y and radiusM 0.1–50');
      return Object.freeze({kind:'actor-arrived',actorId:cond.actorId,x:cond.x,y:cond.y,radiusM:cond.radiusM});
    }
    case 'signal-state':{
      if(!signalIndex.has(String(cond.signalId??'')))throw new DocError(`${path}.signalId`,'must reference a known world signal as "roadId:signalId"');
      if(!['green','yellow','red'].includes(cond.state))throw new DocError(`${path}.state`,'must be green|yellow|red');
      return Object.freeze({kind:'signal-state',signalId:cond.signalId,state:cond.state});
    }
    default:{
      if(!Object.hasOwn(doc.parameters,String(cond.name??'')))throw new DocError(`${path}.name`,'references an unknown scenario parameter');
      if(!OPERATORS.includes(cond.operator)||!finite(cond.value,-1e6,1e6))throw new DocError(path,'requires operator and finite value');
      return Object.freeze({kind:'parameter',name:cond.name,operator:cond.operator,value:cond.value});
    }
  }
}