// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* W2-CLOSURE interaction-quality and cockpit completion (mission §28, §35, §36, §38).
 *
 * Delivered surfaces, each wired to real admitted behaviour and honestly labelled:
 *  - S28-01 network topology visualization: the lab/comm-network.mjs topology model
 *    rendered as a deterministic SVG design-data view of the declared project network.
 *  - S35-15 mixed virtual and external integration: the bounded virtual ECU model
 *    (lab/w3-devws-virtual-ecu.mjs) fed through a supported same-origin structured
 *    messaging interface (BroadcastChannel, or an injected in-process transport for
 *    tests). External participants are other virtual windows/tabs on this host; values
 *    arrive tagged quality 'external'. No sockets, no physical I/O, never HIL.
 *  - S36-04 asset browser: a persistent, bounded, searchable session asset library with
 *    declared (unverified) provenance for imported, inspected and reference geometry.
 *  - S36-09 simulation timeline: a live timeline scrubber implemented as deterministic
 *    re-execution of the fixed-step reference simulation to a target logical tick.
 *  - S38-05 property search: search across inspector property VALUES of every ECU.
 *  - S38-07 multi-selection: a bounded checkbox selection model applied to the twin overlay.
 *  - S38-13 tooltips: a systematic runtime tooltip layer over interactive controls.
 *  - S38-17 configurable units: user-configurable distance and temperature display units
 *    with exact conversion factors, applied to real readouts.
 *
 * No wall-clock authority, no network beyond same-origin messaging, no physical or
 * hardware qualification claimed anywhere; acceptance remains NOT RUN.
 */
import {initialVirtualEcuState,deployApplication,lifecycleAction,virtualEcuTick,readMeasurements,inspectVirtualEcu,normalizeVirtualEcuConfig} from '../lab/w3-devws-virtual-ecu.mjs';

const LIMITS=Object.freeze({topologyWidth:760,topologyRowGap:56,topologyPadding:36,propertyMatches:200,selectionCapacity:128,assetCapacity:64,feedCapacity:64,feedPorts:32,clamp:[-1e6,1e6],timelineMaxTicks:10000,tooltipChars:90,assetNameChars:120});

// ---------------------------------------------------------------- S28-01 topology
// The declared-project network topology, built to the admitted
// 'zarc-studio.network-topology/1' schema. The schema constructor is inlined here
// rather than imported from lab/comm-network.mjs so the browser bundle is not
// dragged through that module's nine protocol simulators (CAN/LIN/SOMEIP/DoIP/UDS/
// MQTT/transports/faults/bus), none of which this deterministic design-data view needs.
const txt=v=>typeof v==='string'&&v.length>0;
const copy=v=>JSON.parse(JSON.stringify(v));
function createNetworkTopology({name='virtual-network',nodes=[],channels=[]}={}){
 if(!txt(name))throw new RangeError('Invalid network name');
 if(!Array.isArray(nodes)||!Array.isArray(channels))throw new RangeError('Nodes and channels must be arrays');
 const nodeMap={};
 for(const node of nodes){if(!node||!txt(node.id))throw new RangeError('Invalid node');nodeMap[node.id]={...node,type:node.type||'unknown'};}
 const channelMap={};
 for(const channel of channels){if(!channel||!txt(channel.id))throw new RangeError('Invalid channel');channelMap[channel.id]={...channel,protocol:channel.protocol||'unknown'};}
 return Object.freeze({
  schema:'zarc-studio.network-topology/1',interpretation:'virtual network topology',
  name,nodes:copy(nodes),channels:copy(channels),
  nodeMap:copy(nodeMap),channelMap:copy(channelMap),
 });
}
/** Build the admitted network-topology model from a declared project snapshot.
 * Nodes are ECUs; channels are declared links. Design data only, never measured traffic. */
export function networkTopologyFromProject(snapshot){
 if(!snapshot||!Array.isArray(snapshot.ecus)||!Array.isArray(snapshot.links))throw new RangeError('Invalid project snapshot for topology');
 const nodes=snapshot.ecus.map(e=>({id:String(e.id),label:String(e.name??e.id),type:e.enabled?'declared-enabled':'declared-disabled'}));
 const channels=snapshot.links.map((l,i)=>({id:'channel-'+(i+1),protocol:l.kind==='network'?'declared-network-link':'declared-power-link',connectedNodes:[String(l.from),String(l.to)]}));
 return createNetworkTopology({name:String(snapshot.name??'project')+' declared network',nodes,channels});
}
/** Pure validation issues: nodes on no channel, channels on no nodes. */
export function topologyValidationIssues(topology){
 if(!topology||topology.schema!=='zarc-studio.network-topology/1')throw new RangeError('Invalid network topology');
 const issues=[],connected=new Set();
 for(const ch of topology.channels)for(const n of ch.connectedNodes??[])connected.add(n);
 for(const n of topology.nodes)if(!connected.has(n.id))issues.push('Node '+n.id+' is not connected to any channel');
 for(const ch of topology.channels)if(!(ch.connectedNodes??[]).length)issues.push('Channel '+ch.id+' connects no nodes');
 return Object.freeze(issues);
}
/** Deterministic layout: one row per declared channel (link), nodes placed on their
 * first channel row, unconnected nodes on a trailing orphan row. Pure geometry. */
export function topologyViewLayout(topology,{width=LIMITS.topologyWidth,rowGap=LIMITS.topologyRowGap,padding=LIMITS.topologyPadding}={}){
 if(!topology||topology.schema!=='zarc-studio.network-topology/1')throw new RangeError('Invalid network topology');
 if(!Number.isSafeInteger(width)||width<200||width>4000)throw new RangeError('Invalid topology width');
 const rows=topology.channels.map(ch=>({channelId:ch.id,protocol:ch.protocol??'unknown',nodeIds:(ch.connectedNodes??[]).filter(id=>Object.hasOwn(topology.nodeMap,id))}));
 const firstRow=new Map();
 rows.forEach((row,index)=>{for(const id of row.nodeIds)if(!firstRow.has(id))firstRow.set(id,index);});
 const order=topology.nodes.map(n=>n.id);
 const rowCount=rows.length+(order.some(id=>!firstRow.has(id))?1:0);
 const rowNodes=rows.map(row=>row.nodeIds.filter(id=>firstRow.get(id)===rows.indexOf(row)));
 const nodeIndex=new Map();
 const nodes=[];
 order.forEach(id=>{
  const rowIndex=firstRow.has(id)?firstRow.get(id):rows.length;
  const peers=firstRow.has(id)?rowNodes[rowIndex]:order.filter(other=>!firstRow.has(other));
  const slot=peers.indexOf(id);
  const x=padding+(slot+1)*(width-2*padding)/(peers.length+1);
  const y=padding+rowIndex*rowGap;
  const node={id,label:String(topology.nodeMap[id]?.label??id),kind:topology.nodeMap[id]?.type??'unknown',x:Math.round(x*10)/10,y};
  nodeIndex.set(id,node);nodes.push(node);
 });
 const links=[];
 rows.forEach(row=>{
  const ids=row.nodeIds;
  for(let i=0;i+1<ids.length;i++){
   const a=nodeIndex.get(ids[i]),b=nodeIndex.get(ids[i+1]);
   if(!a||!b)continue;
   links.push(Object.freeze({from:ids[i],to:ids[i+1],channelId:row.channelId,protocol:row.protocol,x1:a.x,y1:a.y,x2:b.x,y2:b.y}));
  }
 });
 return Object.freeze({width,height:padding*2+Math.max(0,rowCount-1)*rowGap,rows:rows.map((row,index)=>Object.freeze({channelId:row.channelId,protocol:row.protocol,y:padding+index*rowGap,count:row.nodeIds.length})),nodes:Object.freeze(nodes.map(n=>Object.freeze(n))),links:Object.freeze(links.map(l=>Object.freeze(l))),orphans:Object.freeze(order.filter(id=>!firstRow.has(id))),issues:topologyValidationIssues(topology)});
}

// ---------------------------------------------------------------- S36-09 timeline
export const TIMELINE_MAX_TICKS=LIMITS.timelineMaxTicks;
export const TIMELINE_NOTE=Object.freeze({mode:'deterministic-re-execution',note:'The live timeline is reconstructed by resetting the fixed-step reference simulation and re-executing it from logical time zero to the target tick; steps beyond the recorded input history use the current control values. This is not a rewind of measured data.'});
/** Validate and plan a scrub. Throws on non-integer, negative or out-of-window targets. */
export function timelineScrubPlan({currentTicks=0,targetTicks=0}={}){
 for(const v of [currentTicks,targetTicks])if(!Number.isSafeInteger(v)||v<0)throw new RangeError('Timeline ticks must be non-negative integers');
 if(targetTicks>TIMELINE_MAX_TICKS)throw new RangeError('Timeline scrub target beyond the bounded deterministic replay window ('+TIMELINE_MAX_TICKS+' logical steps)');
 return Object.freeze({currentTicks,targetTicks,steps:targetTicks});
}
/** Reset and re-execute the admitted simulation engine to the target tick.
 * The engine interface is the lab/simulation-engine.mjs contract (reset/singleStep/snapshot). */
export function deterministicScrub(engine,getInput,targetTicks){
 if(!engine||['closed'].includes(engine.status))throw new RangeError('Simulation session is closed');
 if(!['ready','paused','stopped','failed'].includes(engine.status))throw new RangeError('Timeline scrub requires a settled (not running) session');
 const currentTicks=engine.status==='failed'?0:engine.snapshot().clock.ticks;
 const plan=timelineScrubPlan({currentTicks,targetTicks});
 engine.reset();
 let snapshot=engine.snapshot();
 for(let i=0;i<plan.steps;i++)snapshot=engine.singleStep(getInput());
 return Object.freeze({snapshot,ticks:plan.targetTicks,plan,note:TIMELINE_NOTE.note});
}

// ---------------------------------------------------------------- S38-05 property search
export const PROPERTY_SEARCH_FIELDS=Object.freeze(['Name','Identifier','Declared CPU budget','Illustrative cost','Position X','Position Y','Position Z','Declared state']);
/** Search inspector property VALUES across every ECU. Pure, bounded, case-insensitive. */
export function searchProjectProperties(snapshot,query){
 if(!snapshot||!Array.isArray(snapshot.ecus))throw new RangeError('Invalid project snapshot');
 const q=String(query??'').trim().toLowerCase();
 if(!q)return Object.freeze([]);
 const out=[];
 for(const e of snapshot.ecus){
  const xyz=Array.isArray(e.xyz)?e.xyz:[];
  const fields=[['Name',e.name],['Identifier',e.id],['Declared CPU budget',e.cpu],['Illustrative cost',e.cost],['Position X',xyz[0]],['Position Y',xyz[1]],['Position Z',xyz[2]],['Declared state',e.enabled?'Enabled':'Disabled']];
  for(const [property,value] of fields){
   const v=String(value??'');
   if(property.toLowerCase().includes(q)||v.toLowerCase().includes(q))out.push(Object.freeze({ecuId:String(e.id),ecuName:String(e.name??e.id),property,value:v}));
   if(out.length>LIMITS.propertyMatches)return Object.freeze(out.slice(0,LIMITS.propertyMatches));
  }
 }
 return Object.freeze(out);
}

// ---------------------------------------------------------------- S38-07 multi-selection
/** Bounded session-local selection model over admitted identifiers. */
export function createSelectionModel({capacity=LIMITS.selectionCapacity}={}){
 if(!Number.isSafeInteger(capacity)||capacity<1)throw new RangeError('Invalid selection capacity');
 let ids=[];
 const api={
  toggle(id){
   if(typeof id!=='string'||!id)throw new RangeError('Invalid selection identifier');
   if(ids.includes(id))ids=ids.filter(x=>x!==id);
   else{if(ids.length>=capacity)throw new RangeError('Multi-selection capacity exceeded');ids=[...ids,id];}
   return api.list();
  },
  only(id){if(typeof id!=='string'||!id)throw new RangeError('Invalid selection identifier');ids=[id];return api.list();},
  clear(){ids=[];return api.list();},
  retain(valid){ids=ids.filter(id=>valid instanceof Set?valid.has(id):Array.isArray(valid)&&valid.includes(id));return api.list();},
  list:()=>[...ids],
  contains:id=>ids.includes(id),
  count:()=>ids.length,
 };
 return Object.freeze(api);
}

// ---------------------------------------------------------------- S36-04 asset library
export const ASSET_LIBRARY_KEY='zarc.studio.w2-asset-library.v1';
export const ASSET_KINDS=Object.freeze(['reference-geometry','imported-asset','inspected-geometry','environment']);
export const ASSET_LIBRARY_NOTE=Object.freeze({schema:'zarc.studio.w2-asset-library/1',scope:'session asset library persisted in local storage',provenance:'user-declared and unverified; licenceVerified is always false unless an admitting workflow verified it',physicalAccuracy:'NOT ASSERTED',qualification:'no licence, safety or physical-accuracy claim'});
export function createAssetLibrary({storage=null,capacity=LIMITS.assetCapacity}={}){
 if(!Number.isSafeInteger(capacity)||capacity<1)throw new RangeError('Invalid asset library capacity');
 let entries=[],sequence=0;
 const persist=()=>{try{storage?.setItem(ASSET_LIBRARY_KEY,JSON.stringify({version:1,entries}));}catch{}};
 try{
  const raw=storage?.getItem(ASSET_LIBRARY_KEY);
  if(raw){const doc=JSON.parse(raw);if(doc?.version===1&&Array.isArray(doc.entries)){entries=doc.entries.filter(e=>e&&ASSET_KINDS.includes(e.kind)&&typeof e.name==='string'&&e.name.length>0).slice(0,capacity);
   // Restore the sequence as the maximum persisted numeric suffix so new ids
   // can never collide with retained asset-N ids after a reload that followed
   // any removal (entries.length would reuse freed id space).
   const suffix=e=>{const m=/^asset-(\d+)$/.exec(e.id);return m?Number(m[1]):0;};
   sequence=entries.reduce((max,e)=>Math.max(max,suffix(e)),0);}}
 }catch{}
 const add=({kind,name,provenance=null}={})=>{
  if(!ASSET_KINDS.includes(kind))throw new RangeError('Unknown asset kind');
  const label=String(name??'').trim();
  if(!label||label.length>LIMITS.assetNameChars)throw new RangeError('Asset name must be 1-'+LIMITS.assetNameChars+' characters');
  const entry=Object.freeze({id:'asset-'+String(++sequence),kind,name:label,provenance:provenance&&typeof provenance==='object'?JSON.parse(JSON.stringify(provenance)):null,licenseVerified:false,physicalAccuracy:'NOT ASSERTED',addedAtSequence:sequence});
  entries=[entry,...entries.filter(e=>!(e.name===entry.name&&e.kind===entry.kind))].slice(0,capacity);
  persist();
  return entry;
 };
 const list=({query='',kind=''}={})=>{
  const q=String(query??'').trim().toLowerCase();
  if(kind&&!ASSET_KINDS.includes(kind))throw new RangeError('Unknown asset kind filter');
  return entries.filter(e=>(!kind||e.kind===kind)&&(!q||[e.name,e.kind,e.provenance?.source,e.provenance?.license,e.provenance?.sha256,e.provenance?.classification].some(v=>String(v??'').toLowerCase().includes(q))));
 };
 const remove=id=>{const before=entries.length;entries=entries.filter(e=>e.id!==id);persist();return entries.length<before;};
 const clear=()=>{entries=[];sequence=0;persist();};
 const exportJSON=()=>JSON.stringify({version:1,entries,note:ASSET_LIBRARY_NOTE},null,2);
 return Object.freeze({add,list,remove,clear,exportJSON,entry:id=>entries.find(e=>e.id===id)??null,get size(){return entries.length;}});
}

// ---------------------------------------------------------------- S38-17 configurable units
// Exact conversion factors: 1 mi = 1609.344 m (defined); °F = °C·9/5+32; K = °C+273.15.
export const DISTANCE_UNITS=Object.freeze({m:Object.freeze({metersPerUnit:1,symbol:'m'}),km:Object.freeze({metersPerUnit:1000,symbol:'km'}),mi:Object.freeze({metersPerUnit:1609.344,symbol:'mi'})});
export const TEMPERATURE_UNITS=Object.freeze({celsius:Object.freeze({symbol:'°C'}),fahrenheit:Object.freeze({symbol:'°F'}),kelvin:Object.freeze({symbol:'K'})});
export function convertDistance(meters,unit='m'){
 if(!Object.hasOwn(DISTANCE_UNITS,unit))throw new RangeError('Unknown distance unit');
 if(!Number.isFinite(meters))throw new RangeError('Distance must be finite');
 return meters/DISTANCE_UNITS[unit].metersPerUnit;
}
export function convertTemperature(celsius,unit='celsius'){
 if(!Number.isFinite(celsius))throw new RangeError('Temperature must be finite');
 if(!Object.hasOwn(TEMPERATURE_UNITS,unit))throw new RangeError('Unknown temperature unit');
 if(unit==='fahrenheit')return celsius*9/5+32;
 if(unit==='kelvin')return celsius+273.15;
 return celsius;
}
export const UNIT_PREFERENCE_KEY='zarc.studio.w2-units.v1';
export function readUnitPreferences(storage){
 const fallback=Object.freeze({distance:'m',temperature:'celsius'});
 try{
  const raw=storage?.getItem(UNIT_PREFERENCE_KEY);
  if(!raw)return fallback;
  const p=JSON.parse(raw);
  if(p?.version!==1)return fallback;
  return Object.freeze({distance:Object.hasOwn(DISTANCE_UNITS,p.distance)?p.distance:'m',temperature:Object.hasOwn(TEMPERATURE_UNITS,p.temperature)?p.temperature:'celsius'});
 }catch{return fallback;}
}
export function writeUnitPreferences(storage,prefs){
 if(!prefs||!Object.hasOwn(DISTANCE_UNITS,prefs.distance)||!Object.hasOwn(TEMPERATURE_UNITS,prefs.temperature))throw new RangeError('Invalid unit preferences');
 try{storage?.setItem(UNIT_PREFERENCE_KEY,JSON.stringify({version:1,distance:prefs.distance,temperature:prefs.temperature}));}catch{return false;}
 return true;
}

// ---------------------------------------------------------------- S38-13 tooltips
/** Derive a tooltip from the first available honest source; null when one exists. */
export function deriveTooltip(spec={}){
 if(String(spec.title??'').trim())return null;
 const source=[spec.text,spec.placeholder,spec.ariaLabel].map(v=>String(v??'').trim()).find(Boolean);
 if(!source)return null;
 return source.length>LIMITS.tooltipChars?source.slice(0,LIMITS.tooltipChars-1)+'…':source;
}

// ---------------------------------------------------------------- S35-15 mixed integration
export const EXTERNAL_INTEGRATION_NOTE=Object.freeze({schema:'zarc.studio.w2-mixed-integration/1',interface:'same-origin structured messaging (BroadcastChannel); an injectable in-process transport exists for tests',external:'values tagged quality=external are delivered by other virtual windows or tabs on this host through the supported messaging interface',virtual:'the bounded synthetic virtual ECU model executes on caller-driven fixed steps',transport:'this feed validates and queues only; no sockets, no physical I/O',qualification:'simulated evidence only; never physical or HIL qualification; acceptance NOT RUN'});
export const W2_MIXED_DEMO_CONFIG=Object.freeze({
 ecus:Object.freeze([
  Object.freeze({id:'w2-condition',behaviour:'gain',gain:2,input:'ext-in',output:'cond-out'}),
  Object.freeze({id:'w2-forward',behaviour:'passthrough',input:'cond-in',output:'fwd-out'}),
 ]),
 connections:Object.freeze([Object.freeze({id:'w2-link',from:Object.freeze({ecu:'w2-condition',port:'cond-out'}),to:Object.freeze({ecu:'w2-forward',port:'cond-in'})})]),
 applications:Object.freeze([
  Object.freeze({id:'w2-condition-app',ecuId:'w2-condition',artifact:Object.freeze({name:'w2-condition.app',sizeBytes:2048})}),
  Object.freeze({id:'w2-forward-app',ecuId:'w2-forward',artifact:Object.freeze({name:'w2-forward.app',sizeBytes:1024})}),
 ]),
});
export const W2_EXTERNAL_PORT='w2-condition.ext-in';
/** Strict envelope validation for one inbound external stimulus message. */
export function normalizeExternalMessage(message,{knownPorts}={}){
 if(!message||typeof message!=='object'||Array.isArray(message))throw new RangeError('Invalid external message');
 if(message.version!==1||message.kind!=='external-stimulus')throw new RangeError('Unsupported external message envelope');
 const stimuli=message.stimuli;
 if(!stimuli||typeof stimuli!=='object'||Array.isArray(stimuli))throw new RangeError('External stimuli must be an object');
 const keys=Object.keys(stimuli);
 if(!keys.length||keys.length>LIMITS.feedPorts)throw new RangeError('External stimulus port count out of bounds');
 const values={};
 for(const [key,value] of Object.entries(stimuli)){
  if(!(knownPorts instanceof Set)||!knownPorts.has(key))throw new RangeError('Unknown external stimulus port '+key);
  if(!Number.isFinite(value)||value<LIMITS.clamp[0]||value>LIMITS.clamp[1])throw new RangeError('External stimulus out of bounds: '+key);
  values[key]=value;
 }
 return Object.freeze({version:1,kind:'external-stimulus',stimuli:Object.freeze(values)});
}
/** Bounded validated queue fed by a supported-interface transport.
 * transport: {subscribe(handler)->unsubscribe, close?()} — the studio mount uses a
 * BroadcastChannel adapter; tests inject an in-process transport. */
export function createExternalStimulusFeed({transport,knownPorts,capacity=LIMITS.feedCapacity,onIngest=null}={}){
 if(!transport||typeof transport.subscribe!=='function')throw new RangeError('A supported-interface transport is required');
 let pending=[],received=0,rejected=0,sequence=0,closed=false;
 const unsubscribe=transport.subscribe(event=>{
  if(closed)return;
  try{
   const message=normalizeExternalMessage(event?.data,{knownPorts});
   received++;
   const entry=Object.freeze({sequence:sequence++,message});
   pending=[...pending,entry].slice(-capacity);
   if(typeof onIngest==='function')onIngest(entry);
  }catch{rejected++;}
 });
 return Object.freeze({
  pending:()=>[...pending],
  take(){const out=[...pending];pending=[];return out;},
  /** Merge queued messages into one external stimulus map for the next tick. */
  takeStimuli(){const map={};for(const e of pending)Object.assign(map,e.message.stimuli);pending=[];return map;},
  counts:()=>Object.freeze({received,rejected,pending:pending.length,closed}),
  close(){closed=true;pending=[];try{if(typeof unsubscribe==='function')unsubscribe();transport.close?.();}catch{}},
 });
}
/** A bounded mixed virtual/external session over the admitted virtual ECU model. */
export function createMixedIntegrationSession({config=W2_MIXED_DEMO_CONFIG,transport,knownPorts=null}={}){
 const normalized=normalizeVirtualEcuConfig(config);
 const ports=new Set(knownPorts instanceof Set?knownPorts:[]);
 for(const e of normalized.ecus)ports.add(e.id+'.'+e.input);
 const feed=createExternalStimulusFeed({transport,knownPorts:ports});
 let state=initialVirtualEcuState(config);
 const session={
  feed,
  ports:()=>[...ports],
  deploy(){for(const app of normalized.applications)state=deployApplication(state,config,app.id);return session;},
  start(){state=lifecycleAction(state,config,'start');return session;},
  /** One fixed step; queued external stimuli are applied with quality 'external'. */
  tick({sensor={}}={}){const external=feed.takeStimuli();state=virtualEcuTick(state,config,{sensor,external});return session;},
  snapshot(){
   return Object.freeze({tick:state.tick,modelKind:state.modelKind,execution:state.execution,acceptance:state.acceptance,
    ecus:Object.freeze(normalized.ecus.map(e=>{const i=inspectVirtualEcu(state,e.id);return Object.freeze({ecuId:i.ecuId,lifecycle:i.lifecycle,deployed:i.deployed,output:i.output,outputQuality:i.outputQuality,lastInput:i.lastInput,cpuTicks:i.cpuTicks,overrun:i.overrun});})),
    measurements:Object.freeze(readMeasurements(state)),pending:feed.counts().pending});
  },
 };
 return session;
}

// ---------------------------------------------------------------- DOM mount
const SVG_NS='http://www.w3.org/2000/svg';
const svgEl=(tag,attrs)=>{const n=document.createElementNS(SVG_NS,tag);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,String(v));return n;};

/** Mount every W2 completion surface over the existing shell. All controls bind to
 * admitted behaviour of the host application; nothing here fakes engineering function. */
export function mountW2UxCompletion($,hooks={}){
 const {
  notify=()=>{},guard=fn=>{try{return fn();}catch(e){notify(String(e?.message??e),'error');}},
  table=()=>{},pick=()=>{},snapshot=()=>({ecus:[],links:[]}),
  /* t is injected by the shell (app.mjs passes the live catalog accessor); the identity default
     keeps a bare mount readable rather than throwing. */
  t=(key)=>key,
  getEngine=null,input=null,accept=null,settle=null,resetTrend=null,bumpGeneration=null,invalidateDisplay=null,
  busy=()=>false,
  onApplyOverlay=()=>{},onUnitsChanged=()=>{},
  seedAssets=null,
  storage=null,
 }=hooks;
 const store=storage??(()=>{try{return globalThis.localStorage;}catch{return null;}})();

 // ----- S38-05 property search -----
 let propertySelected=null;
 const renderPropertySearch=()=>{
  const query=$('w2PropertySearch').value;
  const matches=searchProjectProperties(snapshot(),query);
  const status=$('w2PropertySearchStatus');
  const message=query.trim()?(matches.length?matches.length+' property match'+(matches.length===1?'':'es')+' across inspector property values'+(matches.length>=LIMITS.propertyMatches?' (capped at '+LIMITS.propertyMatches+')':'')+'. Select a match to inspect that component.':'No property matches for this query.'):'Property search covers inspector fields: '+PROPERTY_SEARCH_FIELDS.join(', ')+'.';
  if(status.textContent!==message)status.textContent=message;
  table($('w2PropertySearchRows'),['ECU','Property','Value'],matches.map(m=>[m.ecuName+' · '+m.ecuId,m.property,m.value]));
 };
 $('w2PropertySearch').oninput=()=>guard(renderPropertySearch);
 $('w2PropertySearchRows').addEventListener('click',event=>{
  const row=event.target.closest('tr');
  if(!row)return;
  const id=row.querySelector('td')?.textContent?.split(' · ').pop();
  if(id)guard(()=>pick(id));
 });

 // ----- S38-07 multi-selection -----
 const selection=createSelectionModel();
 const renderMultiSelect=()=>{
  const ecus=snapshot().ecus??[];
  const known=new Set(ecus.map(e=>e.id));
  selection.retain(known);
  const root=$('w2MultiSelectList');
  root.replaceChildren(...ecus.map(e=>{
   const label=document.createElement('label');label.className='w2-multi-row';
   const box=document.createElement('input');box.type='checkbox';box.checked=selection.contains(e.id);box.dataset.ecuId=e.id;
   box.setAttribute('aria-label','Select '+e.name+' '+e.id+' for multi-selection');
   box.onchange=()=>guard(()=>{selection.toggle(e.id);renderMultiStatus();});
   label.append(box,document.createTextNode(' '+e.name+' · '+e.id+(e.enabled?'':' (disabled)')));
   return label;
  }));
  renderMultiStatus();
 };
 const renderMultiStatus=()=>{
  const count=selection.count();
  const message=count?selection.count()+' ECU(s) selected: '+selection.list().join(', ')+'. Apply pushes the selection to the twin overlay as additional highlighted anchors.':'No ECU selected. Checkbox multi-selection is session-local and bounded.';
  const status=$('w2MultiSelectStatus');
  if(status.textContent!==message)status.textContent=message;
 };
 $('w2MultiApply').onclick=()=>guard(()=>{
  if(!selection.count())throw new RangeError('Select at least one ECU before applying the multi-selection.');
  onApplyOverlay(selection.list());
 });
 $('w2MultiClear').onclick=()=>guard(()=>{selection.clear();renderMultiSelect();});

 // ----- S36-04 asset library -----
 const library=createAssetLibrary({storage:store});
 let assetSelected=null;
 const renderAssetLibrary=()=>{
  const entries=library.list({query:$('w2AssetSearch').value,kind:$('w2AssetKind').value});
  if(!entries.some(e=>e.id===assetSelected))assetSelected=null;
  const rows=entries.map(e=>{
   const digest=e.provenance?.sha256?String(e.provenance.sha256).slice(0,12)+'…':'—';
   return [e.name,e.kind,e.provenance?.license??'Not declared',digest,e.id];
  });
  table($('w2AssetRows'),['Asset',t('kind'),'Declared licence','SHA-256','Entry'],rows.map(r=>[r[0],r[1],r[2],r[3],r[4]]));
  const details=$('w2AssetDetails');
  const selected=assetSelected?library.entry(assetSelected):null;
  if(selected)details.replaceChildren(Object.assign(document.createElement('p'),{textContent:'Selected entry '+selected.id+'. Provenance is user-declared and unverified; the library records assets handled in this session and makes no physical-accuracy claim (physicalAccuracy: NOT ASSERTED).'}),Object.assign(document.createElement('pre'),{textContent:JSON.stringify(selected,null,2)}));
  else details.replaceChildren(Object.assign(document.createElement('p'),{textContent:'Select a library entry to inspect its declared provenance.'}));
  $('w2AssetRemove').disabled=!assetSelected;
  $('w2AssetExport').disabled=library.size===0;
 };
 $('w2AssetRows').addEventListener('click',event=>{
  const row=event.target.closest('tr');
  if(!row)return;
  const cells=row.querySelectorAll('td');
  assetSelected=cells[cells.length-1]?.textContent??null;
  renderAssetLibrary();
 });
 $('w2AssetSearch').oninput=()=>guard(renderAssetLibrary);
 $('w2AssetKind').onchange=()=>guard(renderAssetLibrary);
 $('w2AssetRefresh').onclick=()=>guard(renderAssetLibrary);
 $('w2AssetRemove').onclick=()=>guard(()=>{if(assetSelected)library.remove(assetSelected);assetSelected=null;renderAssetLibrary();});
 $('w2AssetExport').onclick=()=>guard(()=>{
  const blob=new Blob([library.exportJSON()],{type:'application/json'});
  const url=URL.createObjectURL(blob);
  const a=document.createElement('a');a.href=url;a.download='zarc-w2-asset-library.json';a.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
 });
 if(Array.isArray(seedAssets))for(const seed of seedAssets){try{library.add(seed);}catch{}}
 renderAssetLibrary();

 // ----- S28-01 network topology visualization -----
 const renderNetworkTopology=()=>{
  const topology=networkTopologyFromProject(snapshot());
  const layout=topologyViewLayout(topology);
  const host=$('w2NetworkTopologyView');
  const svg=svgEl('svg',{viewBox:'0 0 '+layout.width+' '+layout.height,role:'img','aria-label':'Declared virtual network topology visualization. Design data only; not measured traffic.'});
  for(const link of layout.links){
   const line=svgEl('line',{x1:link.x1,y1:link.y1,x2:link.x2,y2:link.y2,stroke:link.protocol==='declared-power-link'?'#f59e0b':'#38bdf8','stroke-width':2});
   if(link.protocol==='declared-power-link')line.setAttribute('stroke-dasharray','6 4');
   const title=document.createElementNS(SVG_NS,'title');title.textContent=link.channelId+' · '+link.protocol+' · '+link.from+' → '+link.to;
   line.append(title);svg.append(line);
  }
  for(const node of layout.nodes){
   const circle=svgEl('circle',{cx:node.x,cy:node.y,r:10,fill:node.kind==='declared-disabled'?'#64748b':'#22c55e',stroke:'#0f172a','stroke-width':1.5,cursor:'pointer'});
   circle.addEventListener('click',()=>guard(()=>pick(node.id)));
   const title=document.createElementNS(SVG_NS,'title');title.textContent=node.label+' · '+node.id+' · '+node.kind+' — declared design data; select to inspect.';
   circle.append(title);svg.append(circle);
   const label=svgEl('text',{x:node.x+13,y:node.y+4,'font-size':'11',fill:'#cbd5f5'});
   label.textContent=node.id;svg.append(label);
  }
  host.replaceChildren(svg);
  const status=$('w2NetworkTopologyStatus');
  const message=topology.nodes.length+' nodes · '+topology.channels.length+' channels · '+layout.links.length+' connections'+(layout.orphans.length?' · '+layout.orphans.length+' unconnected node(s): '+layout.orphans.join(', '):'')+(layout.issues.length?' · design issues: '+layout.issues.join('; '):' · design consistent')+'. Declared design data from the project; not measured traffic.';
  if(status.textContent!==message)status.textContent=message;
 };
 $('w2NetworkTopologyRender').onclick=()=>guard(renderNetworkTopology);

 // ----- S36-09 simulation timeline -----
 const timelineStatus=message=>{const el=$('w2TimelineStatus');if(el.textContent!==message)el.textContent=message;};
 const runTimelineScrub=()=>guard(()=>{
  if(busy())throw new Error('Finish capture, video or scenario work before scrubbing the live timeline.');
  if(!getEngine||!input||!accept)throw new Error('Timeline scrub hooks are unavailable.');
  const target=Number($('w2TimelineScrub').value);
  if(settle)settle();
  const result=deterministicScrub(getEngine(),input,target);
  if(resetTrend)resetTrend();
  accept(result.snapshot);
  if(bumpGeneration)bumpGeneration();
  if(invalidateDisplay)invalidateDisplay();
  timelineStatus('Scrubbed to logical step '+result.ticks+' ('+(result.ticks/10).toFixed(1)+' s) by deterministic re-execution from logical time zero; session paused. '+TIMELINE_NOTE.note);
 });
 $('w2TimelineScrub').oninput=()=>{timelineStatus('Target logical step '+$('w2TimelineScrub').value+' — release to re-execute the reference simulation deterministically to that tick.');};
 $('w2TimelineScrub').onchange=runTimelineScrub;

 // ----- S35-15 mixed virtual and external integration -----
 let mixedSession=null,mixedChannel=null;
 const renderMixed=()=>{
  if(!mixedSession){$('w2MixedRows').replaceChildren();$('w2MixedPending').replaceChildren();return;}
  const s=mixedSession.snapshot();
  table($('w2MixedRows'),['Virtual ECU','Lifecycle','Deployed','Output','Quality','Last input (source-tagged)'],s.ecus.map(e=>[e.ecuId,e.lifecycle,e.deployed?'Yes':'No',Number.isFinite(e.output)?String(e.output):'—',e.outputQuality,e.lastInput===null||e.lastInput===undefined?'—':String(e.lastInput)]));
  const counts=mixedSession.feed.counts();
  const pending=mixedSession.feed.pending();
  const note=document.createElement('p');note.className='hint';
  note.textContent='Tick '+s.tick+' · external messages received '+counts.received+' · rejected '+counts.rejected+' · queued '+counts.pending+'. Measurement statistics keep simulated accounting (sourceKind simulated); the ECU output quality field carries the honest external/valid tagging. acceptance NOT RUN.';
  $('w2MixedPending').replaceChildren(note,...pending.map(entry=>{
   const p=document.createElement('p');p.className='hint';
   p.textContent='Queued #'+entry.sequence+': '+JSON.stringify(entry.message.stimuli)+' — will be applied as stimuli.external with quality external on the next tick.';
   return p;
  }));
 };
 const mixedMessage=()=>{
  const status=$('w2MixedStatus');
  const message='Interface connected on channel "'+$('w2MixedChannel').value+'" (same-origin structured messaging). Virtual participants only: post {version:1,kind:"external-stimulus",stimuli:{"'+W2_EXTERNAL_PORT+'":<finite number>}} from another window or tab on this host. No sockets, no physical I/O, never HIL.';
  if(status.textContent!==message)status.textContent=message;
 };
 $('w2MixedConnect').onclick=()=>guard(()=>{
  if(mixedSession)throw new Error('The mixed-integration interface is already connected.');
  const channelName=$('w2MixedChannel').value.trim();
  if(!channelName||channelName.length>64)throw new RangeError('Channel name must be 1-64 characters.');
  if(typeof BroadcastChannel!=='function')throw new Error('This browser does not expose the same-origin structured messaging interface required by the supported integration.');
  mixedChannel=new BroadcastChannel('zarc.studio.external/'+channelName);
  mixedSession=createMixedIntegrationSession({config:W2_MIXED_DEMO_CONFIG,transport:{subscribe:handler=>{mixedChannel.addEventListener('message',handler);return ()=>mixedChannel.removeEventListener('message',handler);},close:()=>mixedChannel.close()}});
  mixedSession.deploy().start();
  $('w2MixedDisconnect').disabled=false;$('w2MixedTick').disabled=false;$('w2MixedChannel').disabled=true;
  mixedMessage();renderMixed();
  notify('Mixed virtual/external integration connected on channel "'+channelName+'" (virtual participants only).');
 });
 $('w2MixedDisconnect').onclick=()=>guard(()=>{
  if(!mixedSession)throw new Error('The interface is not connected.');
  mixedSession.feed.close();mixedSession=null;
  if(mixedChannel){try{mixedChannel.close();}catch{}mixedChannel=null;}
  $('w2MixedDisconnect').disabled=true;$('w2MixedTick').disabled=true;$('w2MixedChannel').disabled=false;
  const status=$('w2MixedStatus');status.textContent='Interface disconnected; queued external stimuli discarded — press '+String($('w2MixedConnect').textContent??'').trim()+' to re-establish the same-origin interface.';
  renderMixed();
 });
 $('w2MixedTick').onclick=()=>guard(()=>{
  if(!mixedSession)throw new Error('Connect the supported interface before advancing ticks.');
  // Only a non-empty, finite input means "send this sensor value"; an empty
  // or invalid field sends no sensor value at all — Number('')===0 must
  // never inject a fabricated zero stimulus on the external port.
  const raw=String($('w2MixedSensor').value??'').trim();
  const sensorValue=Number(raw);
  const sensor=raw!==''&&Number.isFinite(sensorValue)?{[W2_EXTERNAL_PORT]:Math.max(-1000,Math.min(1000,sensorValue))}:{};
  mixedSession.tick({sensor});
  renderMixed();
 });

 // ----- S38-17 configurable units -----
 const storedPrefs=readUnitPreferences(store);
 const unitPrefs={distance:storedPrefs.distance,temperature:storedPrefs.temperature};
 $('w2DistanceUnit').value=unitPrefs.distance;
 $('w2TemperatureUnit').value=unitPrefs.temperature;
 const updateAmbientReadout=()=>{
  const out=$('w2AmbientReadout');
  if(!out)return;
  const celsius=Number($('virtualAmbient')?.value);
  if(!Number.isFinite(celsius)){out.textContent='Ambient readout unavailable.';return;}
  const unit=unitPrefs.temperature;
  const value=convertTemperature(celsius,unit);
  out.textContent='Ambient readout: '+value.toFixed(1)+' '+TEMPERATURE_UNITS[unit].symbol+' (converted from '+celsius+' °C; the model input stays °C).';
 };
 const applyUnitPreferences=()=>guard(()=>{
  const next=Object.freeze({distance:$('w2DistanceUnit').value,temperature:$('w2TemperatureUnit').value});
  if(writeUnitPreferences(store,next)){unitPrefs.distance=next.distance;unitPrefs.temperature=next.temperature;}
  updateAmbientReadout();
  onUnitsChanged(next);
 });
 $('w2DistanceUnit').onchange=applyUnitPreferences;
 $('w2TemperatureUnit').onchange=applyUnitPreferences;
 $('virtualAmbient')?.addEventListener('input',updateAmbientReadout);
 updateAmbientReadout();

 // ----- S38-13 systematic tooltip layer -----
 const tooltipTargets='button,select,input,textarea,summary,[role="button"]';
 const processed=new WeakSet();
 let scanScheduled=false;
 const scanTooltips=root=>{
  for(const el of root.querySelectorAll(tooltipTargets)){
   if(processed.has(el))continue;
   processed.add(el);
   if(String(el.title??'').trim())continue;
   const tip=deriveTooltip({title:el.title,text:el.textContent,placeholder:el.getAttribute('placeholder'),ariaLabel:el.getAttribute('aria-label')});
   if(tip)el.title=tip;
  }
 };
 const scheduleScan=root=>{
  if(scanScheduled)return;
  scanScheduled=true;
  const run=()=>{scanScheduled=false;try{scanTooltips(root);}catch{}};
  if(typeof globalThis.requestAnimationFrame==='function')globalThis.requestAnimationFrame(run);else setTimeout(run,50);
 };
 scanTooltips(document.body);
 const tooltipObserver=typeof MutationObserver==='function'?new MutationObserver(()=>scheduleScan(document.body)):null;
 tooltipObserver?.observe(document.body,{subtree:true,childList:true});

 // ----- public api -----
 const api={
  refresh(){renderPropertySearch();renderMultiSelect();renderAssetLibrary();},
  refreshTimeline(ticks){
   const slider=$('w2TimelineScrub');
   if(!slider||!Number.isSafeInteger(ticks)||ticks<0)return;
   const bounded=Math.min(ticks,TIMELINE_MAX_TICKS);
   if(slider.value!==String(bounded)&&document.activeElement!==slider)slider.value=String(bounded);
  },
  registerAsset(entry){try{library.add(entry);renderAssetLibrary();return true;}catch{return false;}},
  updateAmbientReadout,
  unitPreferences:()=>({...unitPrefs}),
  stopTooltips:()=>tooltipObserver?.disconnect(),
 };
 renderPropertySearch();renderMultiSelect();
 return Object.freeze(api);
}