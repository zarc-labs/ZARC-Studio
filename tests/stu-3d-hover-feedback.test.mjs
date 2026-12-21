// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// Pointer hover feedback in the studio viewport: the pointer-over state that selection
// feedback never covered. Headless verification record:
//  - lab/renderer.mjs hoverEntityIdentity resolves exactly the three declared entity
//    metadata classes (sceneEntity / engineeringId / ecu) and refuses everything else;
//    the main renderer highlights the hovered mesh with one additive HighlightLayer on
//    Babylon's NullEngine and clears it on move-away, topology rebuild and disposal.
//  - lab/architecture-viewport.mjs outlines the hovered ECU marker with a static outline;
//    hover never fires the pick callback.
// Documented limitation: the rendered pixels of the highlight remain browser-level
// verification — no browser was run for this suite. Hover feedback is view-local
// presentation state only: it never claims a requirements/evidence join and never owns
// engineering state.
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
// A BABYLON namespace copy that captures every constructed scene and routes Engine to
// NullEngine, so both viewports (main renderer and read-only architecture viewport) can be
// driven headlessly. The spread copies the getter-only UMD exports into own properties.
const scenes=[];
const BABYLON={...B};
BABYLON.Scene=class extends B.Scene{constructor(...args){super(...args);scenes.push(this);}};
BABYLON.Engine=function(){return new B.NullEngine();};
globalThis.BABYLON=BABYLON;
const {makeRenderer,hoverEntityIdentity}=await import('../lab/renderer.mjs');
const {makeArchitectureViewport}=await import('../lab/architecture-viewport.mjs');

const canvasStub=()=>({isConnected:true,clientWidth:960,clientHeight:600,width:960,height:600,style:{},
 addEventListener(){},removeEventListener(){},focus(){},setPointerCapture(){},releasePointerCapture(){},
 getBoundingClientRect:()=>({left:0,top:0,width:960,height:600}),ownerDocument:documentStub,
 getContext:()=>new StubContext()});

const snapshot=()=>({kind:'EV',
 ecus:[{id:'front',xyz:[0,.9,1.6],enabled:true,cpu:60},{id:'rear',xyz:[0,.9,-1.6],enabled:true,cpu:40},
  {id:'body',xyz:[0,1.1,0],enabled:true,cpu:80},{id:'power',xyz:[1,.8,.4],enabled:false,cpu:20},{id:'hpc',xyz:[-1,.8,-.4],enabled:true,cpu:50}],
 links:[{from:'front',to:'body',kind:'can'},{from:'rear',to:'body',kind:'can'},{from:'power',to:'body',kind:'power'},{from:'hpc',to:'power',kind:'can'}],
 services:[{id:'svc-a',ecu:'front',requires:[]},{id:'svc-b',ecu:'rear',requires:['svc-a']}]});

// Drive the scene pointer observable the way Babylon does for a real pointer move: the
// engine's own pick result arrives in pickInfo (skipPointerMovePicking stays false) and the
// engine-internal observers require an event object.
const movePointerOver=(scene,mesh)=>scene.onPointerObservable.notifyObservers({type:B.PointerEventTypes.POINTERMOVE,pickInfo:{pickedMesh:mesh},event:{}});
const highlightLayer=scene=>scene.effectLayers.find(layer=>typeof layer?.hasMesh==='function');

// Every renderer is disposed in a finally block: a failed assertion must never leave a live
// render loop keeping the headless test process alive.
const withRenderer=async fn=>{
 const before=scenes.length;
 const renderer=await makeRenderer(canvasStub(),()=>{},()=>{},{authoredGeometry:true});
 try{assert.equal(scenes.length,before+1);return await fn(renderer,scenes.at(-1));}finally{renderer.dispose();}
};

test('hoverEntityIdentity resolves exactly the three declared entity metadata classes',()=>{
 assert.deepEqual(hoverEntityIdentity({sceneEntity:'ent-1'}),{kind:'sceneEntity',id:'ent-1'});
 assert.deepEqual(hoverEntityIdentity({engineeringId:'part-1'}),{kind:'engineering',id:'part-1'});
 assert.deepEqual(hoverEntityIdentity({ecu:'front'}),{kind:'ecu',id:'front'});
 // The resolution order matches the existing pick dispatch priority.
 assert.equal(hoverEntityIdentity({sceneEntity:'a',engineeringId:'b',ecu:'c'}).kind,'sceneEntity');
 assert.equal(hoverEntityIdentity({engineeringId:'b',ecu:'c'}).kind,'engineering');
});

test('hoverEntityIdentity refuses undeclared or malformed metadata',()=>{
 // Guard: only a declared, non-empty string identity is an entity. Everything else —
 // including an empty string, a number, an array or a bare object — is not hoverable.
 for(const metadata of [null,undefined,{},[],'ecu','front',7,true,
  {ecu:''},{sceneEntity:''},{engineeringId:''},{ecu:5},{sceneEntity:null},{engineeringId:{}},{ecu:['front']},
  {sceneEntity:true},{engineeringId:['a']}])
 assert.equal(hoverEntityIdentity(metadata),null,'must refuse '+JSON.stringify(metadata??null));
});

test('pointer-over highlights the hovered ECU marker and clears when the pointer moves away',()=>withRenderer((renderer,scene)=>{
 renderer.sync(snapshot(),'rear');
 const layer=highlightLayer(scene);
 assert.ok(layer,'the additive highlight layer is constructed');
 const marker=scene.getMeshByName('ECU front');
 assert.ok(marker,'the ECU marker mesh exists');
 assert.equal(renderer.hovered(),null);
 movePointerOver(scene,marker);
 assert.deepEqual(renderer.hovered(),{kind:'ecu',id:'front'});
 assert.ok(layer.hasMesh(marker),'the hovered marker carries the highlight');
 // Moving onto empty space clears the highlight and the hover identity.
 movePointerOver(scene,null);
 assert.equal(renderer.hovered(),null);
 assert.ok(!layer.hasMesh(marker),'the highlight is removed on move-away');
 // Hovering a second marker moves the single highlight; never two at once.
 const other=scene.getMeshByName('ECU rear');
 movePointerOver(scene,marker);movePointerOver(scene,other);
 assert.deepEqual(renderer.hovered(),{kind:'ecu',id:'rear'});
 assert.ok(!layer.hasMesh(marker)&&layer.hasMesh(other),'exactly one hovered mesh');
 // A topology rebuild disposes the hovered mesh, so the hover state resets.
 renderer.sync({kind:'EV',ecus:snapshot().ecus.map(e=>e.id==='front'?{...e,xyz:[0,.95,1.6]}:e),links:snapshot().links,services:snapshot().services},'front');
 assert.equal(renderer.hovered(),null,'a topology rebuild clears stale hover state');
}));

test('pointer-over covers the engineering and scene-entity metadata classes',()=>withRenderer((renderer,scene)=>{
 const engineering=B.MeshBuilder.CreateBox('eng part',{},scene);engineering.metadata={engineeringId:'part-1'};
 const entity=B.MeshBuilder.CreateBox('scene entity',{},scene);entity.metadata={sceneEntity:'ent-9'};
 const layer=highlightLayer(scene);
 movePointerOver(scene,engineering);
 assert.deepEqual(renderer.hovered(),{kind:'engineering',id:'part-1'});
 assert.ok(layer.hasMesh(engineering));
 movePointerOver(scene,entity);
 assert.deepEqual(renderer.hovered(),{kind:'sceneEntity',id:'ent-9'});
 assert.ok(!layer.hasMesh(engineering)&&layer.hasMesh(entity));
 movePointerOver(scene,null);
 assert.equal(renderer.hovered(),null);
 // A disposed mesh is never re-highlighted: the stale-mesh guard refuses it.
 const stale=B.MeshBuilder.CreateBox('stale',{},scene);stale.metadata={ecu:'front'};
 movePointerOver(scene,stale);
 assert.deepEqual(renderer.hovered(),{kind:'ecu',id:'front'});
 stale.dispose();
 movePointerOver(scene,stale);
 assert.equal(renderer.hovered(),null,'a disposed mesh carries no hover identity');
}));

test('hover feedback never disturbs selection, flow budgets, reduced motion or the snapshot',()=>withRenderer((renderer,scene)=>{
 const state=snapshot(),frozen=JSON.parse(JSON.stringify(state));
 renderer.sync(state,'rear');
 renderer.setFlows(true);
 const flowsBefore=renderer.stats().flows;
 const marker=scene.getMeshByName('ECU front');
 movePointerOver(scene,marker);
 // Hovering is one static mesh: it never touches the packet flow budget (flowLimit tiers)
 // and never enters the animated predicate that gates idle suspension.
 assert.equal(renderer.stats().flows,flowsBefore,'hovering does not change the flow budget');
 renderer.setSelection(['front']);
 assert.deepEqual(renderer.hovered(),{kind:'ecu',id:'front'});
 renderer.setSelection([]);
 // Reduced motion: the hover highlight is static, so it survives reduced motion instead
 // of being suppressed — the feedback contains no motion to suppress.
 renderer.setReducedMotion(true);
 assert.ok(highlightLayer(scene).hasMesh(marker),'static hover feedback survives reduced motion');
 renderer.setReducedMotion(false);
 assert.deepEqual(state,frozen,'hover and selection never mutate the engineering snapshot');
}));

test('the read-only architecture viewport outlines the hovered ECU marker and never selects on hover',()=>{
 const selected=[],before=scenes.length;
 const viewport=makeArchitectureViewport(canvasStub(),id=>selected.push(id));
 try{
  assert.equal(scenes.length,before+1);
  const scene=scenes.at(-1);
  const project={kind:'EV',ecus:[{id:'front',xyz:[0,.9,1.6],enabled:true},{id:'rear',xyz:[0,.9,-1.6],enabled:false}],links:[]};
  viewport.sync(project,null);
  const marker=scene.getMeshByName('ecu:front');
  assert.ok(marker);
  assert.ok(!marker.renderOutline,'an unhovered marker carries no outline');
  movePointerOver(scene,marker);
  assert.equal(marker.renderOutline,true,'the hovered marker is outlined');
  assert.ok(Math.abs(marker.outlineColor.g-.85)<1e-6&&Math.abs(marker.outlineColor.b-1)<1e-6,'the hover outline is distinct from the selection material swap');
  // Hovering never selects: the pick callback stays untouched.
  assert.deepEqual(selected,[]);
  movePointerOver(scene,null);
  assert.ok(!marker.renderOutline,'move-away clears the outline');
  // A marker outside the admitted project never receives the outline.
  const stray=B.MeshBuilder.CreateBox('stray',{},scene);stray.metadata={ecuId:'ghost'};
  movePointerOver(scene,stray);
  assert.ok(!stray.renderOutline,'an undeclared marker is not hovered');
  // A topology sync clears any stale hover before the markers are disposed.
  movePointerOver(scene,marker);
  viewport.sync(project,'rear');
  assert.ok(!marker.renderOutline,'sync disposes the hovered marker and clears hover');
 }finally{viewport.dispose();}
});

test('disposal clears the hover identity and reports the highlight layer as off',async()=>{
 const before=scenes.length;
 const renderer=await makeRenderer(canvasStub(),()=>{},()=>{},{authoredGeometry:true});
 const scene=scenes.at(-1);
 assert.equal(scenes.length,before+1);
 renderer.sync(snapshot(),'front');
 const marker=scene.getMeshByName('ECU front');
 movePointerOver(scene,marker);
 assert.deepEqual(renderer.hovered(),{kind:'ecu',id:'front'});
 assert.equal(renderer.configuration().features.hoverFeedback.operational,true,'the highlight layer is honestly reported');
 renderer.dispose();
 assert.equal(renderer.hovered(),null,'disposal clears the hover identity');
 assert.equal(renderer.configuration().features.hoverFeedback.operational,false,'the disposed layer is reported off');
});
