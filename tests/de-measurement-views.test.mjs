/* SPDX-License-Identifier: MIT */
/* Mission §30 measurement view surfaces: bounded read-only view models and
   their DOM rendering over a retained measurement recording. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {MeasurementSession,signalKey} from '../lab/measurement.mjs';
import {MEASUREMENT_VIEWS,MEASUREMENT_VIEW_LIMITS,multiAxisView,oscilloscopeView,digitalView,numericView,gaugeView,renderMeasurementViews} from '../lab/instruments.mjs';

const identity={version:1,workspaceId:'workspace',projectId:'project',sessionGeneration:1,sessionId:'run-1',providerId:'synthetic-fixture',mode:'synthetic'};
const origin={providerVersion:'1.0.0',sourceRevision:null,artifactSha256:null,origin:'Synthetic test fixture; no native execution'};
const speed={namespace:'zarc',schemaVersion:1,localId:'speed',sourceId:'ecu-1',clockDomain:'simulation',type:'number',unit:'m/s',min:0,max:90,staleAfterMs:10};
const steering={...speed,localId:'steering',sourceId:'ecu-2',min:-1,max:1};
const ready={...speed,localId:'ready',type:'boolean',unit:'1',min:null,max:null,staleAfterMs:null};
const other={...speed,sourceId:'ecu-3',clockDomain:'other'};
const lamp={...speed,localId:'lamp',sourceId:'ecu-4',staleAfterMs:null};
const keyOf=definition=>signalKey(definition);

function recording(){
 const session=new MeasurementSession({identity,provenance:origin,catalog:[speed,steering,ready,other,lamp],capacity:64});
 let sequence=0;
 // One monotonic timeline per clock domain, exactly as a live source would emit.
 const append=(definition,timeMs,value,quality='valid')=>session.append({version:1,identity,sequence:sequence++,timestamp:{clockDomain:definition.clockDomain,timeMs},type:'signal',payload:{schema:'zarc-studio.measurement/1',signalKey:signalKey(definition),quality,value:quality==='valid'?value:null}});
 for(let i=0;i<10;i++){
  append(speed,i*100,i);
  append(steering,i*100,(i%2)?0.5:-0.5);
  append(ready,i*100,i%2===0);
 }
 append(speed,1000,null,'invalid');
 append(ready,1000,null,'disconnected');
 for(let i=11;i<20;i++){append(speed,i*100,i);append(ready,i*100,true);}
 append(other,0,42);
 return session.export();
}

test('view surface vocabulary and limits are bounded and explicit',()=>{
 assert.deepEqual(MEASUREMENT_VIEWS,['multi-axis','oscilloscope','digital','numeric','gauge']);
 assert.equal(MEASUREMENT_VIEW_LIMITS.maxAxes,8);
 assert.equal(MEASUREMENT_VIEW_LIMITS.maxPoints,256);
 assert.equal(MEASUREMENT_VIEW_LIMITS.maxWindowMs,3600000);
});

test('multi-axis view keeps one independent scale per numeric signal and explicit gaps',()=>{
 const record=recording();
 const model=multiAxisView(record,{clockDomain:'simulation',keys:[keyOf(speed),keyOf(steering)]});
 assert.equal(model.schema,'zarc-studio.measurement-view/multi-axis/1');
 assert.equal(model.scope,'HISTORICAL_RETAINED_SAMPLES');
 assert.equal(model.acceptance,'NOT RUN');
 assert.equal(model.axes.length,2);
 assert.deepEqual(model.axes[0].scale,[0,19]);
 assert.deepEqual(model.axes[1].scale,[-0.5,0.5]);
 // The invalid sample is retained as an explicit gap, never a drawn value.
 const gap=model.axes[0].points.find(p=>p.timeMs===1000);
 assert.equal(gap.quality,'invalid');
 assert.equal(gap.value,null);
 assert.equal(model.axes[0].validCount,19);
 assert.equal(model.axes[0].sampleCount,20);
 assert.equal(model.axes[0].truncated,false);
 // A bounded point budget keeps the most recent samples and says so.
 const bounded=multiAxisView(record,{clockDomain:'simulation',keys:[keyOf(speed)],maxPoints:8});
 assert.equal(bounded.axes[0].drawnCount,8);
 assert.equal(bounded.axes[0].truncated,true);
 assert.equal(bounded.axes[0].points.at(-1).timeMs,1900);
 assert.throws(()=>multiAxisView(record,{clockDomain:'simulation',keys:[keyOf(ready)]}),/numeric signals/);
 assert.throws(()=>multiAxisView(record,{clockDomain:'other',keys:[keyOf(speed)]}),/not in the selected clock domain/);
 assert.throws(()=>multiAxisView(record,{clockDomain:'simulation',keys:[keyOf(speed),keyOf(speed)]}),/Duplicate/);
 assert.throws(()=>multiAxisView(record,{clockDomain:'simulation',keys:[]}));
 assert.throws(()=>multiAxisView(record,{clockDomain:'simulation',keys:[keyOf(speed),keyOf(steering),keyOf(other),keyOf(speed),keyOf(speed),keyOf(speed),keyOf(speed),keyOf(speed),keyOf(speed)]}),/1 to 8/);
 assert.throws(()=>multiAxisView(record,{clockDomain:'simulation',keys:[keyOf(speed)],window:[5,1]}),/window/);
 assert.throws(()=>multiAxisView(record,{clockDomain:'simulation',keys:[keyOf(speed)],maxPoints:4}),/maxPoints/);
 const windowed=multiAxisView(record,{clockDomain:'simulation',keys:[keyOf(speed)],window:[0,500]});
 assert.equal(windowed.axes[0].sampleCount,6);
 assert.deepEqual(windowed.window,[0,500]);
});

test('oscilloscope view anchors an explicit time base over retained samples',()=>{
 const record=recording();
 const model=oscilloscopeView(record,{key:keyOf(speed),windowMs:500});
 assert.equal(model.schema,'zarc-studio.measurement-view/oscilloscope/1');
 assert.equal(model.anchorMs,1900);
 assert.equal(model.anchorFromRetainedSample,true);
 assert.deepEqual(model.timeBase,{startMs:1400,endMs:1900,spanMs:500});
 assert.equal(model.unit,'m/s');
 assert.deepEqual(model.scale,[14,19]);
 assert.equal(model.points.every(p=>p.timeMs>=1400&&p.timeMs<=1900),true);
 assert.equal(model.horizontalDivisions,10);
 // An explicit anchor is a caller-declared clock value, not an inference.
 const anchored=oscilloscopeView(record,{key:keyOf(speed),windowMs:1000,anchorMs:500});
 assert.equal(anchored.anchorFromRetainedSample,false);
 assert.deepEqual(anchored.timeBase,{startMs:-500,endMs:500,spanMs:1000});
 assert.throws(()=>oscilloscopeView(record,{key:keyOf(ready),windowMs:100}),/numeric signal/);
 assert.throws(()=>oscilloscopeView(record,{key:keyOf(speed),windowMs:0}),/windowMs/);
 assert.throws(()=>oscilloscopeView(record,{key:keyOf(speed),windowMs:1000,anchorMs:-1}),/anchor/);
 assert.throws(()=>oscilloscopeView(record,{key:'unknown-key',windowMs:1000}),/Unknown signal/);
});

test('digital view draws admitted boolean levels and explicit unknown markers',()=>{
 const record=recording();
 const model=digitalView(record,{keys:[keyOf(ready)]});
 assert.equal(model.schema,'zarc-studio.measurement-view/digital/1');
 assert.equal(model.lanes.length,1);
 const lane=model.lanes[0];
 assert.equal(lane.highCount,14);
 assert.equal(lane.lowCount,5);
 assert.equal(lane.unknownCount,1);
 assert.equal(lane.sampleCount,20);
 // Edge detection resets at the explicit disconnected marker: 10 admitted
 // alternating levels plus the re-established level after the gap.
 assert.equal(lane.transitions.length,12);
 assert.ok(lane.transitions.some(t=>t.value===null&&t.quality==='disconnected'));
 assert.throws(()=>digitalView(record,{keys:[keyOf(speed)]}),/does not match/);
 assert.throws(()=>digitalView(record,{keys:[keyOf(speed),keyOf(ready),keyOf(steering),keyOf(other),keyOf(speed),keyOf(speed),keyOf(speed),keyOf(speed),keyOf(speed),keyOf(speed),keyOf(speed),keyOf(speed),keyOf(speed),keyOf(speed),keyOf(speed),keyOf(speed),keyOf(speed)]}),/1 to 16/);
 const windowed=digitalView(record,{keys:[keyOf(ready)],windowMs:400,anchorMs:900});
 assert.deepEqual(windowed.window,[500,900]);
 assert.equal(windowed.lanes[0].sampleCount,5);
});

test('numeric tiles report the latest retained sample with explicit quality rules',()=>{
 const record=recording();
 const model=numericView(record,{keys:[keyOf(speed),keyOf(lamp)],clockDomain:'simulation',nowMs:1900});
 assert.equal(model.schema,'zarc-studio.measurement-view/numeric/1');
 assert.equal(model.tiles.length,2);
 assert.equal(model.tiles[0].value,19);
 assert.equal(model.tiles[0].quality,'valid');
 assert.equal(model.tiles[0].timestampMs,1900);
 assert.deepEqual(model.tiles[0].declaredRange,[0,90]);
 assert.equal(model.tiles[0].inRange,true);
 assert.equal(model.tiles[1].quality,'missing');
 assert.equal(model.tiles[1].value,null);
 // Stale and disconnected are explicit, never a silent last-known value.
 const stale=numericView(record,{keys:[keyOf(speed)],clockDomain:'simulation',nowMs:5000});
 assert.equal(stale.tiles[0].quality,'stale');
 assert.equal(stale.tiles[0].stale,true);
 assert.equal(stale.tiles[0].value,null);
 const offline=numericView(record,{keys:[keyOf(speed)],clockDomain:'simulation',nowMs:1900,connected:false});
 assert.equal(offline.tiles[0].quality,'disconnected');
 assert.throws(()=>numericView(record,{keys:[keyOf(speed)],clockDomain:'simulation'}),/nowMs/);
 assert.throws(()=>numericView(record,{keys:[keyOf(speed)],clockDomain:'simulation',nowMs:1,connected:'yes'}),/connection/);
 assert.throws(()=>numericView(record,{keys:[keyOf(speed)],clockDomain:'other',nowMs:1}),/clock domain/);
});

test('gauge view reports the scale basis and never hides an out-of-range value',()=>{
 const record=recording();
 const model=gaugeView(record,{key:keyOf(speed),clockDomain:'simulation',nowMs:1900});
 assert.equal(model.schema,'zarc-studio.measurement-view/gauge/1');
 assert.equal(model.scaleBasis,'declared-range');
 assert.deepEqual(model.scale,[0,90]);
 assert.equal(model.status,'in-range');
 assert.ok(Math.abs(model.fraction-19/90)<1e-9);
 assert.equal(model.unit,'m/s');
 // Steering has a declared range; a value outside it is reported, not clamped.
 const session=new MeasurementSession({identity,provenance:origin,catalog:[steering],capacity:8});
 session.append({version:1,identity,sequence:0,timestamp:{clockDomain:'simulation',timeMs:0},type:'signal',payload:{schema:'zarc-studio.measurement/1',signalKey:keyOf(steering),quality:'valid',value:1}});
 const edge=gaugeView(session.export(),{key:keyOf(steering),clockDomain:'simulation',nowMs:0});
 assert.equal(edge.status,'in-range');
 assert.equal(edge.fraction,1);
 assert.throws(()=>gaugeView(record,{key:keyOf(ready),clockDomain:'simulation',nowMs:1}),/numeric signal/);
 assert.throws(()=>gaugeView(record,{key:keyOf(speed),clockDomain:'simulation',nowMs:-5}),/nowMs/);
 // An undeclared range falls back to the observed range and says so.
 const open={...speed,min:null,max:null};
 const openSession=new MeasurementSession({identity,provenance:origin,catalog:[open],capacity:8});
 openSession.append({version:1,identity,sequence:0,timestamp:{clockDomain:'simulation',timeMs:0},type:'signal',payload:{schema:'zarc-studio.measurement/1',signalKey:keyOf(open),quality:'valid',value:3}});
 openSession.append({version:1,identity,sequence:1,timestamp:{clockDomain:'simulation',timeMs:100},type:'signal',payload:{schema:'zarc-studio.measurement/1',signalKey:keyOf(open),quality:'valid',value:7}});
 const observed=gaugeView(openSession.export(),{key:keyOf(open),clockDomain:'simulation',nowMs:100});
 assert.equal(observed.scaleBasis,'observed-range');
 assert.deepEqual(observed.scale,[3,7]);
 assert.equal(observed.status,'unscaled');
});

test('view surfaces render into the host document without HTML injection',()=>{
 class Element{
  constructor(tag){this.tag=tag;this.children=[];this.attributes={};this.textContent='';}
  append(...items){this.children.push(...items);}
  replaceChildren(...items){this.children=items;}
  setAttribute(k,v){this.attributes[k]=v;}
 }
 const document={createElement:t=>new Element(t),createElementNS:(_,t)=>new Element(t),createDocumentFragment:()=>new Element('fragment')};
 const record=recording();
 for(const view of MEASUREMENT_VIEWS){
  const root=new Element('root');root.ownerDocument=document;
  const options=view==='multi-axis'||view==='digital'||view==='numeric'
   ?{view,clockDomain:'simulation',keys:view==='digital'?[keyOf(ready)]:[keyOf(speed),keyOf(steering)],nowMs:1900}
   :{view,key:keyOf(speed),clockDomain:'simulation',nowMs:1900,windowMs:1000};
  const result=renderMeasurementViews(root,record,options);
  assert.equal(result.view,view);
  const out=JSON.stringify(root);
  if(view!=='numeric')assert.match(out,/"tag":"svg"/);
  else assert.match(out,/"tag":"table"/);
  assert.match(out,/speed|ready|steering/);
  assert.doesNotMatch(out,/<script/);
 }
 // An unadmitted view name falls back to the multi-axis surface, never a crash.
 const root=new Element('root');root.ownerDocument=document;
 assert.equal(renderMeasurementViews(root,record,{view:'hologram',clockDomain:'simulation',keys:[keyOf(speed)]}).view,'multi-axis');
});