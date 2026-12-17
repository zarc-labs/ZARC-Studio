// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// STU-3D-002 / V-STU-3D-002 — "Studio SHALL provide transparent, isolated, exploded and
// architecture overlay views." Acceptance: "Toggle each mode and check visibility and
// unchanged engineering state."
//
// Headless verification record (2026-12-17, traceability closure wave):
//  - lab/renderer.mjs        VEHICLE_VIEWS catalog + setView/setComponent on Babylon's
//                            NullEngine: every mode toggles, unknown modes are refused and
//                            the engineering snapshot is never mutated by a view toggle.
//  - lab/vehicle-geometry.mjs authored components carry explode offsets and transparent
//                            material roles (paint/glass/interior) that the view modes use.
//  - lab/electronic-assembly.mjs describeAssemblyPresentation projects exact exploded /
//                            isolated visibility without mutating the part records.
// Documented limitation: the live Babylon scene of lab/architecture-viewport.mjs and any
// GPU pixel-level visibility claim remain browser-level verification, consistent with the
// STU-FEAT-003 note in requirements/features.json. This suite verifies the headless
// contracts only and never claims a rendered-pixel result.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';

// Headless DOM stubs (same pattern as tests/w1-renderer-integration-nullengine.test.mjs):
// Babylon's DynamicTexture and the renderer's visibility handling touch OffscreenCanvas and
// document; these stubs keep construction honest without a real browser.
class StubContext{
 constructor(){this.canvas=null;this.fillStyle='';this.strokeStyle='';this.globalAlpha=1;this.globalCompositeOperation='source-over';
  this.font='';this.textAlign='start';this.textBaseline='alphabetic';this.lineWidth=1;this.filter='none';}
 createRadialGradient(){return {addColorStop(){}};}
 createLinearGradient(){return {addColorStop(){}};}
 createPattern(){return null;}
 createImageData(w=1,h=1){return {data:new Uint8ClampedArray(w*h*4),width:w,height:h};}
 getImageData(x=0,y=0,w=1,h=1){return this.createImageData(w,h);}
 putImageData(){}
 clearRect(){}fillRect(){}strokeRect(){}beginPath(){}closePath(){}moveTo(){}lineTo(){}arc(){}ellipse(){}
 rect(){}fill(){}stroke(){}clip(){}save(){}restore(){}translate(){}rotate(){}scale(){}transform(){}setTransform(){}
 resetTransform(){}drawImage(){}fillText(){}strokeText(){}quadraticCurveTo(){}bezierCurveTo(){}measureText(){return {width:0};}
}
class StubCanvas{
 constructor(w,h){this.width=w||1;this.height=h||1;this.style={};this._ctx=new StubContext();this._ctx.canvas=this;}
 getContext(){return this._ctx;}
}
globalThis.OffscreenCanvas=StubCanvas;
const documentStub={hidden:false,visibilityState:'visible',
 addEventListener(){},removeEventListener(){},
 createElement(tag){if(tag==='canvas')return new StubCanvas(1,1);return {style:{},setAttribute(){},addEventListener(){},removeEventListener(){},appendChild(){},classList:{add(){},remove(){},toggle(){}}};}};
globalThis.document=documentStub;
globalThis.addEventListener=()=>{};globalThis.removeEventListener=()=>{};

const require=createRequire(import.meta.url);
const B=require('babylonjs');
globalThis.BABYLON=B;
const {makeRenderer,VEHICLE_VIEWS}=await import('../lab/renderer.mjs');
const {createVehicleGeometry}=await import('../lab/vehicle-geometry.mjs');
const {describeAssemblyPresentation,referenceAssemblyParts}=await import('../lab/electronic-assembly.mjs');

const canvasStub=()=>({isConnected:true,clientWidth:960,clientHeight:600,width:960,height:600,style:{},
 addEventListener(){},removeEventListener(){},focus(){},setPointerCapture(){},releasePointerCapture(){},
 getBoundingClientRect:()=>({left:0,top:0,width:960,height:600}),ownerDocument:documentStub,
 getContext:()=>new StubContext()});

// The engineering snapshot is the state a view toggle must never change (acceptance clause).
const snapshot=()=>({kind:'EV',
 ecus:[{id:'front',xyz:[0,.9,1.6],enabled:true,cpu:60},{id:'rear',xyz:[0,.9,-1.6],enabled:true,cpu:40},
  {id:'body',xyz:[0,1.1,0],enabled:true,cpu:80},{id:'power',xyz:[1,.8,.4],enabled:false,cpu:20},{id:'hpc',xyz:[-1,.8,-.4],enabled:true,cpu:50}],
 links:[{from:'front',to:'body',kind:'can'},{from:'rear',to:'body',kind:'can'},{from:'power',to:'body',kind:'power'},{from:'hpc',to:'power',kind:'can'}],
 services:[{id:'svc-a',ecu:'front',requires:[]},{id:'svc-b',ecu:'rear',requires:['svc-a']}]});

const clone=value=>JSON.parse(JSON.stringify(value));

// Every renderer is disposed in a finally block: a failed assertion must never leave a live
// render loop keeping the headless test process alive.
const withRenderer=async fn=>{
 const stats=[];
 const renderer=await makeRenderer(canvasStub(),()=>{},payload=>stats.push(payload),
  {authoredGeometry:true,engineFactory:(c,namespace)=>new namespace.NullEngine()});
 try{return await fn(renderer,stats);}finally{renderer.dispose();}
};

test('STU-3D-002: the view catalog provides transparent, isolated, exploded and architecture overlay views',()=>{
 // Transparent / isolated / exploded presentation modes ...
 for(const view of ['transparent','isolated','exploded'])assert.ok(VEHICLE_VIEWS.includes(view),'missing view '+view);
 // ... plus the architecture overlay family (network topology, power, resource allocation, services)
 // rendered over the same vehicle model (lab/architecture-viewport.mjs mirrors solid/xray/exploded/network/isolated).
 for(const view of ['network','power','allocation','services'])assert.ok(VEHICLE_VIEWS.includes(view),'missing overlay view '+view);
 // ... and the baseline presentation modes remain available.
 for(const view of ['xray','solid','photorealistic','wireframe'])assert.ok(VEHICLE_VIEWS.includes(view),'missing view '+view);
 assert.equal(new Set(VEHICLE_VIEWS).size,VEHICLE_VIEWS.length,'views are a closed catalog');
});

test('STU-3D-002: every view toggles on the renderer and the engineering state is unchanged',()=>withRenderer(async renderer=>{
 const state=snapshot(),frozen=clone(state);
 renderer.sync(state,'front');
 const triangles=renderer.stats().triangles;
 assert.ok(triangles>0,'authored vehicle geometry is present');
 for(const view of VEHICLE_VIEWS){
  renderer.setView(view);
  // Toggling a view never mutates the engineering snapshot and never drops the model.
  assert.deepEqual(state,frozen,'view '+view+' mutated the engineering snapshot');
  assert.equal(renderer.stats().triangles,triangles,'view '+view+' changed the geometry');
 }
 // An unknown view mode is refused, not silently mapped.
 assert.throws(()=>renderer.setView('nope'),/Unknown view/);
 assert.deepEqual(state,frozen);
}));

test('STU-3D-002: isolation is an explicit component state that survives view toggles',()=>withRenderer(async renderer=>{
 const state=snapshot(),frozen=clone(state);
 renderer.sync(state,'front');
 const inventory=renderer.geometryInventory();
 assert.ok(inventory.length>0);
 const target=inventory[0].id;
 renderer.setComponent(target,true);
 assert.deepEqual(renderer.componentSelection(),{id:target,isolated:true});
 // Isolation composes with the isolated view mode without touching engineering state.
 renderer.setView('isolated');
 assert.deepEqual(renderer.componentSelection(),{id:target,isolated:true});
 renderer.setComponent('',false);
 assert.deepEqual(renderer.componentSelection(),{id:'',isolated:false});
 assert.throws(()=>renderer.setComponent('not-a-component',true),/Unknown reference component/);
 assert.deepEqual(state,frozen,'component isolation mutated the engineering snapshot');
}));

test('STU-3D-002: exploded and isolated assembly views project exact visibility without mutating parts',()=>{
 const parts=referenceAssemblyParts('ecu-trace-002');
 const frozen=clone(parts);
 const selected=parts.find(part=>part.name==='Processor package');
 const plain=describeAssemblyPresentation({host:'ecu-trace-002',id:selected.id,exploded:false,isolated:false},parts);
 const exploded=describeAssemblyPresentation({host:'ecu-trace-002',id:selected.id,exploded:true,isolated:false},parts);
 const isolated=describeAssemblyPresentation({host:'ecu-trace-002',id:selected.id,exploded:true,isolated:true},parts);
 // Exploded view: every part keeps its record but lifts by its declared explode offset.
 assert.equal(exploded.exploded,true);
 assert.equal(exploded.visible,parts.length);
 for(const part of parts){
  const row=exploded.parts.find(r=>r.index===parts.indexOf(part)+1);
  assert.equal(row.position[1],part.position[1]+part.explode,'exploded position of '+part.id);
 }
 // Isolated view: only the selected component stays visible.
 assert.equal(isolated.isolated,true);
 assert.equal(isolated.isolationApplied,true);
 assert.equal(isolated.visible,parts.filter(part=>part.id===selected.id).length);
 assert.ok(isolated.parts.filter(row=>row.visible).every(row=>row.id===selected.id));
 // Plain view: everything visible, nothing displaced.
 assert.equal(plain.visible,parts.length);
 assert.deepEqual(plain.parts.map(row=>row.position),parts.map(part=>part.position));
 // The underlying part records (engineering data) are never mutated by a presentation toggle.
 assert.deepEqual(parts,frozen);
 // An invalid view specification is refused.
 assert.throws(()=>describeAssemblyPresentation({host:'ecu-trace-002',id:selected.id},parts),/Invalid assembly description/);
 assert.throws(()=>describeAssemblyPresentation({host:'ecu-trace-002',id:selected.id,exploded:false,isolated:false},null),/Invalid assembly description/);
});

test('STU-3D-002: authored geometry carries explode offsets and transparent roles for the view modes',()=>{
 const geometry=createVehicleGeometry('EV',{detail:'standard'});
 const frozen=clone(geometry);
 assert.ok(geometry.components.length>0);
 for(const component of geometry.components){
  assert.ok(Array.isArray(component.explodeOffset)&&component.explodeOffset.length===3);
  assert.ok(component.explodeOffset.every(Number.isFinite));
 }
 // The exploded view is real data: at least one component declares a non-zero offset.
 assert.ok(geometry.components.some(component=>component.explodeOffset.some(n=>n!==0)),'no explode offsets authored');
 // The transparent view needs translucent roles: glass is authored with alpha below 1 and
 // paint/glass/interior are the roles the renderer treats as transparent candidates.
 assert.ok(geometry.materials.glass.baseColor[3]<1,'glass role is not transparent');
 for(const role of ['paint','glass','interior'])assert.ok(Object.hasOwn(geometry.materials,role),'missing role '+role);
 // Deterministic re-build: the same request yields the identical document.
 assert.deepEqual(createVehicleGeometry('EV',{detail:'standard'}),geometry);
 assert.deepEqual(geometry,frozen,'geometry construction mutated its own inputs');
});