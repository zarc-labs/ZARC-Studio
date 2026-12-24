/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// Bounded ASAM OpenSCENARIO 1.x import into a ZARC scenario document.
// PARTIAL SUBSET import, not OpenSCENARIO compliance. OpenSCENARIO 2.x is
// deliberately not parsed: it reorganises catalogs, objects and actions, and
// this wave records that decision honestly instead of half-parsing it.
import {parseXml,findAll,findChild,attrNumber} from './scenario-xml.mjs';
import {validateScenarioDocument} from './scenario-document.mjs';

export const OPENSCENARIO_DECISION=Object.freeze({
  format:'OpenSCENARIO',
  version1:'Bounded 1.x subset implemented (see supported list).',
  version2:'OpenSCENARIO 2.x is NOT parsed. Rationale: 2.x replaces the 1.x catalog/storyboard/action model with a different object and catalog architecture; a faithful parser is a separate work package. Files declaring revMajor >= 2 are rejected with this rationale rather than silently mis-parsed.',
  classification:'PARTIAL_SUBSET_IMPORT'});

export const OPENSCENARIO_COMPATIBILITY=Object.freeze({
  ...OPENSCENARIO_DECISION,
  supported:Object.freeze([
    'root <OpenSCENARIO revMajor="1"> version detection',
    '<Entities><ScenarioObject> declarations',
    'Storyboard <Init><Private> spawn actions: entityRef, worldPosition x/y/z, optional property name="Speed"',
    'Storyboard <Stories><Story><Event><Then><Private> with <trajectory><Waypoint timegap position_x position_y [position_z]>',
    'Start <ConditionGroup> triggers: <ByObjectCondition> (standstill, moving, lessThan, greaterThan, equal on property "Speed") and <ByEntityCondition> with <Standstill property="speed">']),
  unsupported:Object.freeze([
    'OpenSCENARIO 2.x (rejected with rationale)',
    'CatalogLocations, ParameterDeclarations, VariableDeclarations, EnvironmentActions, EnvironmentSimulaction',
    'ManeuverGroup/StandardManeuver action vocabulary (accelerate, brake, follow-trajectory variants beyond the bounded waypoint form)',
    'ObjectController paths, lane/position offsets (S, T, L coordinates), lateral/longitudinal motion planning',
    'Conditions beyond the bounded Speed rules (ByUserDefinedCondition, touching, collision, traffic, message)',
    'Actuator-level actions: imported triggers become observational events with no actuation']),
  notClaimed:'Not OpenSCENARIO compliance. A bounded import subset; the compatibility record lists exactly what was supported, ignored or rejected per file.'});

const KNOWN=new Set(['entityRef','OpenSCENARIO','CatalogLocations','ParameterDeclarations','SceneGraph','Storyboard','Init','Actions','Private','Stories','Story','Event','Start','Then','ConditionGroup','Condition','ByObjectCondition','ByEntityCondition','Standstill','trajectory','Waypoint','Entities','ScenarioObject','worldPosition','property','parameter','SimulationApp','FileVariable','Maneuver','ManeuverGroup','Priority','GlobalAction','CurrentActionDuration']);

const slug=name=>String(name).toLowerCase().replace(/[^a-z0-9._-]+/g,'-').replace(/^-+|-+$/g,'').slice(0,48)||'actor';
const refName=ref=>String(ref).replace(/^\[|\]$/g,'');

/* OpenSCENARIO FileHeader sourceName is a free-form attribute in the ASAM 1.x schema, so an
   ordinary file name ("mini-story.xosc") or a path-bearing value must import. The scenario
   document id contract is /^[a-z][a-z0-9-]{0,63}$/ (lab/scenario-document.mjs), which a raw
   file name cannot satisfy because of its dot, so the id is minted FROM the file name instead
   of embedding it: the directory part and one trailing extension are dropped, then the residue
   is reduced to [a-z0-9-]. That is exactly the value the shipped CLI call site already passes
   (tools/scenario-tool.mjs strips directory and extension), so the public API and the CLI mint
   the same id for the same file, and an extension-free sourceName keeps the id it always had.
   Collisions are deterministic: two files with the same basename in different directories share
   one id, which is safe here because document.id is identity/provenance only — this value never
   reaches a filesystem path, a storage key or a resource locator, so the directory strip above is
   presentation, not a traversal guard. The original sourceName is preserved for display.
   Genuinely unusable values (non-string, empty or whitespace-only, over-long, control-character
   bearing) are still refused, loudly, before any parsing. */
const MAX_SOURCE_NAME=240,MAX_DISPLAY_NAME=120;
const sourceLabel=raw=>{
  if(typeof raw!=='string'||!raw.trim())throw new Error('OpenSCENARIO sourceName must be a non-empty string');
  const value=raw.trim();
  if(value.length>MAX_SOURCE_NAME)throw new Error(`OpenSCENARIO sourceName must be at most ${MAX_SOURCE_NAME} characters (got ${value.length})`);
  if(/[\u0000-\u001f\u007f]/.test(value))throw new Error('OpenSCENARIO sourceName must not contain control characters');
  return value;
};
/** Filename to schema-valid document id; idToken drops the dots a file name carries. */
const idToken=value=>value.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'').slice(0,48);
const sourceId=label=>`osc-${idToken(label.split(/[\\/]/).pop().replace(/\.[^.]+$/,''))||'import'}`;
/** Display name keeps the full sourceName for provenance, bounded to the schema's 120 characters. */
const displayName=(version,label)=>{const head=`Imported OpenSCENARIO ${version} (`;return head+label.slice(0,Math.max(0,MAX_DISPLAY_NAME-head.length-1))+')';};
/** entityRef may be an attribute or a child element in 1.x files. */
const refOf=node=>refName(node.attrs.entityRef??node.attrs.objectRef??node.attrs.object??findChild(node,'entityRef')?.text??'');

/** Parse an OpenSCENARIO 1.x file into {document, compatibility}. */
export function parseOpenScenario(text,{sourceName='import'}={}){
  const source=sourceLabel(sourceName);
  const root=parseXml(text);
  if(root.name!=='OpenSCENARIO')throw new Error('Not an OpenSCENARIO file: root element is <'+root.name+'>');
  const revMajor=attrNumber(root.attrs,'revMajor');
  const revMinor=attrNumber(root.attrs,'revMinor')??0;
  if(revMajor===undefined)throw new Error('OpenSCENARIO file declares no revMajor; version cannot be determined');
  if(revMajor>=2)throw new Error(`${OPENSCENARIO_DECISION.version2} (file declares revMajor=${revMajor})`);
  const compatibility={...OPENSCENARIO_COMPATIBILITY,versionDetected:`${revMajor}.${revMinor}`,ignoredElements:[],assumptions:[]};
  const ignored=new Set();
  const trackIgnored=node=>{if(!KNOWN.has(node.name))ignored.add(node.name);for(const child of node.children)trackIgnored(child);};
  trackIgnored(root);

  const entities=new Set(findAll(root,'ScenarioObject').map(e=>e.attrs.name).filter(Boolean));
  const actors=[],trajectories=[],triggers=[];
  let actorSeq=0;
  const actorFor=ref=>{
    const name=refName(ref);
    const id=`osc-${slug(name)}`;
    if(!actors.some(a=>a.id===id)){
      actors.push({id,name,kind:/pedestrian|ped|-person/i.test(name)?'pedestrian':/cyclist|bike|bicycle/i.test(name)?'cyclist':'vehicle',spawn:null,speed:null});
      actorSeq++;
    }
    return actors.find(a=>a.id===id);
  };

  for(const storyboard of findAll(root,'Storyboard')){
    // Init spawns
    for(const init of findAll(storyboard,'Init')){
      for(const action of findAll(init,'Private')){
        const ref=refOf(action);
        if(!ref){ignored.add('Private-without-entityRef');continue;}
        const actor=actorFor(ref);
        const world=findChild(action,'worldPosition');
        const x=world?attrNumber(world.attrs,'x'):undefined,y=world?attrNumber(world.attrs,'y'):undefined;
        const speedProp=findAll(action,'property').find(p=>p.attrs.name==='Speed');
        const speed=speedProp?attrNumber(speedProp.attrs,'value'):undefined;
        if(actor.spawn===null&&(x!==undefined||y!==undefined))actor.spawn={x:x??0,y:y??0};
        if(speed!==undefined&&speed>=0&&speed<=33)actor.speed=speed;
      }
    }
    // Story trajectories
    for(const story of findAll(storyboard,'Story')){
      for(const event of findAll(story,'Event')){
        const then=findChild(event,'Then');
        for(const action of then?findAll(then,'Private'):[]){
          const ref=refOf(action);
          const trajectory=findChild(action,'trajectory');
          if(!trajectory)continue;
          if(!ref){ignored.add('trajectory-Private-without-entityRef');continue;}
          const actor=actorFor(ref);
          const waypoints=[];let t=0;let malformed=false;
          for(const waypoint of findAll(trajectory,'Waypoint')){
            const timegap=attrNumber(waypoint.attrs,'timegap');
            const x=attrNumber(waypoint.attrs,'position_x'),y=attrNumber(waypoint.attrs,'position_y');
            if(timegap===undefined||x===undefined||y===undefined){malformed=true;break;}
            t+=timegap*1000;
            waypoints.push({tMs:Math.round(t),x,y});
          }
          if(malformed||!waypoints.length){ignored.add('malformed-trajectory');continue;}
          if(waypoints[0].tMs<100){ignored.add('trajectory-first-waypoint-within-one-step');continue;}
          if(actor.spawn===null)actor.spawn={x:waypoints[0].x,y:waypoints[0].y};
          trajectories.push({actorId:actor.id,waypoints,speedMps:0});
        }
      }
      // Start conditions → triggers
      for(const start of findAll(story,'Start')){
        for(const group of findAll(start,'ConditionGroup')){
          for(const condition of findAll(group,'Condition')){
            const byObject=findChild(condition,'ByObjectCondition');
            const byEntity=findChild(condition,'ByEntityCondition');
            if(byObject){
              const ref=refOf(byObject);
              const rule=byObject.attrs.rule,property=byObject.attrs.property,value=attrNumber(byObject.attrs,'value');
              if(!ref){ignored.add('ByObjectCondition-without-objectRef');continue;}
              const actor=actorFor(ref);
              let operator=null,threshold=null;
              if(rule==='standstill'){operator='==';threshold=0;}
              else if(rule==='moving'){operator='>=';threshold=0.1;}
              else if(rule==='lessThan'){operator='<=';threshold=value;}
              else if(rule==='greaterThan'){operator='>=';threshold=value;}
              else if(rule==='equal'){operator='==';threshold=value;}
              if(property!=='Speed'&&property!==undefined){compatibility.ignoredElements.push('condition-property:'+property);continue;}
              if(operator===null||threshold===null||!Number.isFinite(threshold)){ignored.add('unsupported-condition-rule:'+rule);continue;}
              triggers.push({id:`trg-${actor.id}-${triggers.length}`,kind:'actor-speed',actorId:actor.id,operator,value:threshold});
            }else if(byEntity){
              const ref=refOf(byEntity);
              const standstill=findChild(byEntity,'Standstill');
              if(!ref||!standstill||standstill.attrs.property!=='speed'){ignored.add('unsupported-entity-condition');continue;}
              const value=attrNumber(standstill.attrs,'value')??0;
              const actor=actorFor(ref);
              triggers.push({id:`trg-${actor.id}-${triggers.length}`,kind:'actor-speed',actorId:actor.id,operator:'<=',value});
            }else ignored.add('unknown-condition');
          }
        }
      }
    }
  }
  compatibility.ignoredElements=[...ignored].sort();

  if(!actors.length)throw new Error('OpenSCENARIO import yielded no actors');
  // Duration: longest trajectory plus a 1 s observation tail, bounded.
  let maxT=0;
  for(const trajectory of trajectories)maxT=Math.max(maxT,trajectory.waypoints.at(-1).tMs);
  const durationMs=Math.max(100,Math.min(60000,Math.ceil((maxT+1000)/100)*100));
  for(const trajectory of trajectories){
    const actor=actors.find(a=>a.id===trajectory.actorId);
    compatibility.assumptions.push(`trajectory ${trajectory.actorId} is time-parameterised by Waypoint timegap; speedMps is set to 0 because explicit times are authoritative`);
    if(actor.spawn===null)compatibility.assumptions.push(`${trajectory.actorId} has no Init spawn; the first waypoint is assumed to be the initial position`);
    if(/pedestrian|ped|-person/i.test(actor.name)&&actor.kind==='pedestrian')compatibility.assumptions.push(`actor kind for ${actor.name} inferred from the entity name (OpenSCENARIO 1.x ScenarioObject carries no kind)`);
  }
  const document={
    schema:'zarc-studio.scenario/1',version:1,
    id:sourceId(source).slice(0,64),
    name:displayName(`${revMajor}.${revMinor}`,source),
    description:'Bounded OpenSCENARIO 1.x subset import. Review the compatibility record before executing.',
    seed:1,durationMs,
    actors:actors.map(actor=>({
      id:actor.id,kind:actor.kind,
      controller:trajectories.some(t=>t.actorId===actor.id)
        ?{type:'trajectory',waypoints:trajectories.find(t=>t.actorId===actor.id).waypoints,speedMps:0}
        :{type:'standstill'},
      spawn:actor.spawn??{x:0,y:0}})),
    termination:{atMs:durationMs},
    passFailCriteria:[{id:'imported-collision-check',metric:'collisions',operator:'<=',value:0}],
    compatibility};
  // Attach authored initial speeds where declared.
  document.actors=document.actors.map(actor=>{
    const source=actors.find(a=>a.id===actor.id);
    return source&&source.speed!==null&&source.speed!==undefined?{...actor,spawn:{...actor.spawn,speed:source.speed}}:actor;
  });
  if(triggers.length){
    document.triggers=triggers.map(t=>({id:t.id,kind:t.kind,actorId:t.actorId,operator:t.operator,value:t.value,once:true}));
    document.events=triggers.map(t=>({id:`evt-${t.id}`,triggerId:t.id,actions:[]}));
    compatibility.assumptions.push('imported triggers are recorded as observational events with no actuation actions (bounded subset)');
  }
  return {document:validateScenarioDocument(document),compatibility};
}