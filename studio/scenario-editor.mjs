/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// W2 scenario editor surface. The core (validation, timeline computation,
// edit operations) is DOM-free and testable in Node; createScenarioEditorPanel is
// the thin browser adapter, and the orchestrator integration pass it was written
// for has now been performed.
// REACHABILITY (measured 2026-12-21, worktree STUDIO-vsim-wiring off be099930):
// LIVE. One production importer: studio/virtual-simulation.mjs, which
// studio/app.mjs imports and desktop/main.mjs serves, so the browser graph walk in
// tests/desktop-static-allowlist.test.mjs reaches it. Re-derive with
// `node --test tests/desktop-static-allowlist.test.mjs`.
// SUPERSEDED CLAIM, retained rather than deleted (append-only record rule): the
// previous header, measured at 04b27c34, recorded this module as DEAD with "no
// consumer at all", absent from the desktop/main.mjs studio allowlist, and the
// app.mjs integration pass "never performed", so "ready for the orchestrator" was
// an unimplemented claim rather than shipped surface. Every part of that was
// accurate at that revision and is no longer true; the wiring pass named there is
// the change that moved it.
// Retained under a recorded reuse decision: architecture/reuse-catalog.json
// (studio-current, decision reuse) and RETAIN-CATALOG-RECORDED in
// docs/governance/module-graph-dead-code-disposition-2026-12-18.md. Do not delete without owner parity.
import {validateScenarioDocument, SCENARIO_SCHEMA, SCENARIO_STEP_MS} from '../lab/scenario-document.mjs';
import {runScenario} from '../lab/scenario-simulation.mjs';

export const TIMELINE_SCHEMA='zarc-studio.scenario-timeline/1';

/** Parse + validate editor input without throwing (mirrors the existing
 * inspectScenarioInput pattern used by the current scenario textarea). */
export function inspectScenarioDocument(raw){
  try{
    if(typeof raw!=='string'||raw.length===0)throw new Error('Enter a scenario document');
    let data;try{data=JSON.parse(raw);}catch{throw new Error('Enter valid JSON. Check brackets, commas, quotes and numeric values.');}
    return {valid:true,value:validateScenarioDocument(data),message:''};
  }catch(error){return {valid:false,value:null,message:String(error?.message??error)};}
}

/** Compute a timeline view of a scenario: actor tracks, event/trigger
 * markers, signal bands and termination. Uses executed samples when a run
 * report is supplied, otherwise derives the authored geometry. */
export function computeTimeline(document,result=null){
  const doc=validateScenarioDocument(document);
  const tracks=doc.actors.map(actor=>{
    const executed=result?.series?.some(sample=>sample.actors.some(a=>a.id===actor.id));
    let points=null,segments=[];
    if(executed&&result){
      points=result.series.map(sample=>{
        const a=sample.actors.find(x=>x.id===actor.id);
        return a?{timeMs:sample.timeMs,x:a.x,y:a.y,speed:a.speed}:null;
      }).filter(Boolean);
    }else{
      const c=actor.controller;
      if(c.type==='trajectory'){
        for(let i=1;i<c.waypoints.length;i++){
          const a=c.waypoints[i-1],b=c.waypoints[i];
          const t0=a.tMs??0,t1=b.tMs??t0;
          segments.push({startMs:t0,endMs:t1,from:[a.x,a.y],to:[b.x,b.y],kind:'waypoint-leg'});
        }
      }else if(c.type==='pattern'){
        const legMs=Math.max(1,Math.round(Math.hypot(c.to[0]-c.from[0],c.to[1]-c.from[1])/c.speed*1000));
        segments.push({startMs:0,endMs:legMs,from:[...c.from],to:[...c.to],kind:'pattern-leg',pauseMs:c.pauseMs});
        segments.push({startMs:legMs+c.pauseMs,endMs:2*legMs+c.pauseMs,from:[...c.to],to:[...c.from],kind:'pattern-leg'});
      }else if(c.type==='crossing'){
        const legMs=Math.max(1,Math.round(Math.hypot(c.target[0]-actor.spawn.x,c.target[1]-actor.spawn.y)/c.speed*1000));
        segments.push({startMs:0,endMs:legMs,from:[actor.spawn.x,actor.spawn.y],to:[...c.target],kind:'crossing-leg',yieldToSignals:c.yieldToSignals});
      }else{
        segments.push({startMs:0,endMs:0,from:[actor.spawn.x,actor.spawn.y],to:[actor.spawn.x,actor.spawn.y],kind:c.type});
      }
    }
    const markers=[];
    if(result){
      for(const event of result.events)markers.push({kind:'event',refId:event.ref,timeMs:event.timeMs,detail:event.detail});
      for(const violation of result.violations)markers.push({kind:'violation',refId:violation.actorId,timeMs:violation.timeMs,detail:violation.detail});
    }
    return {actorId:actor.id,kind:actor.kind,controller:actor.controller.type,points,segments,markers,
      arrivalTimeMs:result?.metrics?.actors?.[actor.id]?.arrivalTimeMs??null};
  });
  const eventMarkers=[];
  for(const event of doc.events)if(event.atMs!==null)eventMarkers.push({kind:'scheduled-event',refId:event.id,timeMs:event.atMs});
  for(const trigger of doc.triggers)if(trigger.kind==='time')eventMarkers.push({kind:'time-trigger',refId:trigger.id,timeMs:trigger.condition.atMs});
  const signalBands=[];
  for(const road of doc.world?.roads??[])for(const signal of road.signals){
    if(!signal.schedule)continue;
    const bands=[];
    signal.schedule.forEach((phase,index)=>{
      const next=signal.schedule[index+1];
      bands.push({fromMs:phase.fromMs,toMs:next?next.fromMs:doc.durationMs,state:phase.state});
    });
    signalBands.push({signalRef:`${road.id}:${signal.id}`,type:signal.type,bands});
  }
  return {schema:TIMELINE_SCHEMA,sourceKind:'simulated',
    classification:executedClassification(result),
    source:result?'executed':'authored',
    scenarioId:doc.id,durationMs:doc.durationMs,stepMs:SCENARIO_STEP_MS,
    tracks,eventMarkers,signalBands,
    terminationMarker:doc.termination.atMs!==null?{kind:'termination',timeMs:doc.termination.atMs,conditions:doc.termination}:null,
    criteria:doc.passFailCriteria.map(c=>({id:c.id,metric:c.metric,actorId:c.actorId,operator:c.operator,value:c.value,required:c.required})),
    verdict:result?.verdict??null};
}
function executedClassification(result){
  return result?'TIMELINE_OF_A_SIMULATED_FIXTURE_RUN':'AUTHORED_TIMELINE_OF_THE_SCENARIO_MODEL';
}

/** Immutable-document editor model with precise, path-qualified validation.
 * Every mutation re-validates the whole document; a rejected mutation leaves
 * the previous document untouched. */
export class ScenarioEditorModel{
  #document=null;#lastError=null;
  constructor(document){if(document!==undefined)this.load(document);}
  get document(){return this.#document;}
  get lastError(){return this.#lastError;}
  #commit(next){
    try{this.#document=validateScenarioDocument(next);this.#lastError=null;}
    catch(error){this.#lastError=String(error?.message??error);throw error;}
    return this.#document;
  }
  load(document){return this.#commit(document);}
  inspect(raw){return inspectScenarioDocument(raw);}
  #mutate(fn){
    if(!this.#document)throw new Error('No scenario document loaded');
    const next=structuredClone(this.#document);fn(next);return this.#commit(next);
  }
  setName(name){return this.#mutate(doc=>{doc.name=name;});}
  setSeed(seed){return this.#mutate(doc=>{doc.seed=seed;});}
  setParameter(name,value){return this.#mutate(doc=>{
    const spec=doc.parameters[name];
    if(!spec)throw new Error('scenario.parameters.'+name+': unknown parameter');
    if(!(value>=spec.min&&value<=spec.max))throw new Error(`scenario.parameters.${name}: value must be within [${spec.min}, ${spec.max}]`);
    doc.parameters[name]={...spec,default:value};});}
  moveWaypoint(actorId,index,x,y){return this.#mutate(doc=>{
    const actor=doc.actors.find(a=>a.id===actorId);
    if(!actor)throw new Error('scenario.actors: unknown actor '+actorId);
    if(actor.controller.type!=='trajectory')throw new Error('scenario.actors.'+actorId+'.controller: actor has no trajectory waypoints');
    const waypoint=actor.controller.waypoints[index];
    if(!waypoint)throw new Error('scenario.actors.'+actorId+'.controller.waypoints: index out of range');
    waypoint.x=x;waypoint.y=y;});}
  setSpawn(actorId,x,y,heading){return this.#mutate(doc=>{
    const actor=doc.actors.find(a=>a.id===actorId);
    if(!actor)throw new Error('scenario.actors: unknown actor '+actorId);
    actor.spawn={...actor.spawn,x,y,...(heading!==undefined?{heading}:{})};});}
  addTrigger(trigger){return this.#mutate(doc=>{doc.triggers=[...doc.triggers,trigger];});}
  removeTrigger(id){return this.#mutate(doc=>{
    doc.triggers=doc.triggers.filter(t=>t.id!==id);
    doc.events=doc.events.filter(e=>e.triggerId!==id);});}
  addEvent(event){return this.#mutate(doc=>{doc.events=[...doc.events,event];});}
  removeEvent(id){return this.#mutate(doc=>{doc.events=doc.events.filter(e=>e.id!==id);});}
  addCriterion(criterion){return this.#mutate(doc=>{doc.passFailCriteria=[...doc.passFailCriteria,criterion];});}
  removeCriterion(id){return this.#mutate(doc=>{doc.passFailCriteria=doc.passFailCriteria.filter(c=>c.id!==id);});}
  setTermination(termination){return this.#mutate(doc=>{doc.termination=termination;});}
}

/** Thin browser-panel adapter. DOM-free callers never construct this; the
 * adapter only touches the DOM through the supplied root element. Integration
 * with app.mjs/index.html is deliberately left to the orchestrator's pass. */
export function createScenarioEditorPanel(root,{executor,onDocumentChange}={}){
  if(!root||typeof root.createElement!=='function'||typeof root.appendChild!=='function')
    throw new Error('Scenario editor panel requires a DOM-like root element');
  const model=new ScenarioEditorModel();
  const wrap=root.createElement('div');
  const editor=root.createElement('textarea');
  editor.setAttribute('data-scenario-editor','json');
  const status=root.createElement('pre');
  const validateButton=root.createElement('button');validateButton.textContent='Validate';
  const runButton=root.createElement('button');runButton.textContent='Run (simulated)';
  const timeline=root.createElement('ul');
  wrap.appendChild(editor);wrap.appendChild(validateButton);wrap.appendChild(runButton);wrap.appendChild(status);wrap.appendChild(timeline);
  const setStatus=message=>{status.textContent=message;};
  // The run report is threaded through: computeTimeline already distinguishes an executed
  // view from the authored geometry, and a row that only ever shows authored segments would
  // silently discard the samples the run just produced.
  const refresh=(document,result=null)=>{
    editor.value=JSON.stringify(document,null,2);
    const view=computeTimeline(document,result);
    if(typeof timeline.replaceChildren==='function')timeline.replaceChildren();
    else if(Array.isArray(timeline.children))timeline.children.length=0;
    for(const track of view.tracks){
      const item=root.createElement('li');
      item.textContent=track.points
        ? `${track.actorId} (${track.kind}/${track.controller}) — ${track.points.length} executed points · ${track.markers.length} markers`
        : `${track.actorId} (${track.kind}/${track.controller}) — ${track.segments.length} segments`;
      timeline.appendChild(item);
    }
    onDocumentChange?.(document);
  };
  validateButton.addEventListener('click',()=>{
    const inspected=model.inspect(editor.value);
    if(!inspected.valid){setStatus('Invalid: '+inspected.message);return;}
    model.load(inspected.value);setStatus('Valid scenario '+inspected.value.id);refresh(model.document);
  });
  runButton.addEventListener('click',()=>{
    const inspected=model.inspect(editor.value);
    if(!inspected.valid){setStatus('Invalid: '+inspected.message);return;}
    model.load(inspected.value);
    const report=executor?executor(model.document):runScenario(model.document);
    setStatus(`Run ${report.verdict?.status??'n/a'} — ${report.terminationReason??'no termination'}`);
    refresh(model.document,report);
    return report;
  });
  return {element:wrap,model,setStatus,refresh};
}

export {SCENARIO_SCHEMA,SCENARIO_STEP_MS,runScenario};