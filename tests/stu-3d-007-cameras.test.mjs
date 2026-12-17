// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// STU-3D-007 / V-STU-3D-007 — "Studio SHALL support cockpit, chase and engineering cameras
// and optional XR." Acceptance: "Verify camera transitions; qualify XR separately."
//
// Headless verification record (2026-12-17, traceability closure wave):
//  - lab/viewport-cameras.mjs  cockpit/chase/engineering preset contract, deterministic
//                              bounded transition frames and the reduced-motion rule; the
//                              xrMode decision that requires an explicit XR declaration and
//                              never claims qualification.
//  - lab/renderer.mjs          the live setCamera presets on Babylon's NullEngine land on
//                              exactly the documented preset values; the interior cockpit
//                              eye position follows the vehicle kind.
//  - lab/sdv-bindings.mjs      cockpit widgets are declarative descriptors bound to admitted
//                              signals; unknown signals are refused and unobserved samples
//                              stay unknown (no inferred cockpit values).
// Documented limitation: the XR runtime is unimplemented by design and "qualify XR
// separately" is out of scope here — no test in this suite claims XR qualification or
// vestibular safety. Browser-level GPU rendering of the cameras remains open, consistent
// with the STU-FEAT-030 note in requirements/features.json.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {CAMERA_PRESETS,INTERIOR_EYE,validateViewpoint,cameraPreset,transition,resolveViewportMode,xrMode} from '../lab/viewport-cameras.mjs';
import {createBindingSet} from '../lab/sdv-bindings.mjs';

const PI=Math.PI;
const near=(actual,expected,tolerance=1e-9)=>assert.ok(Math.abs(actual-expected)<=tolerance,`${actual} != ${expected}`);

// Headless DOM stubs (same pattern as tests/w1-renderer-integration-nullengine.test.mjs).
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
const {makeRenderer}=await import('../lab/renderer.mjs');

const canvasStub=()=>({isConnected:true,clientWidth:960,clientHeight:600,width:960,height:600,style:{},
 addEventListener(){},removeEventListener(){},focus(){},setPointerCapture(){},releasePointerCapture(){},
 getBoundingClientRect:()=>({left:0,top:0,width:960,height:600}),ownerDocument:documentStub,
 getContext:()=>new StubContext()});

const withRenderer=async fn=>{
 const stats=[];
 const renderer=await makeRenderer(canvasStub(),()=>{},payload=>stats.push(payload),
  {authoredGeometry:true,engineFactory:(c,namespace)=>new namespace.NullEngine()});
 try{return await fn(renderer,stats);}finally{renderer.dispose();}
};

const snapshot=kind=>({kind,
 ecus:[{id:'front',xyz:[0,.9,1.6],enabled:true,cpu:60},{id:'body',xyz:[0,1.1,0],enabled:true,cpu:80}],
 links:[{from:'front',to:'body',kind:'can'}],
 services:[{id:'svc-a',ecu:'front',requires:[]}]});

test('STU-3D-007: cockpit, chase and engineering cameras are declared and validate',()=>{
 for(const name of ['cockpit','chase','engineering'])assert.ok(Object.hasOwn(CAMERA_PRESETS,name),'missing preset '+name);
 // The documented contract values (mirrored exactly by lab/renderer.mjs setCamera).
 assert.deepEqual(cameraPreset('engineering'),{alpha:-PI/3.4,beta:1.12,radius:6.0,target:[0,.7,0],projection:'perspective'});
 assert.deepEqual(cameraPreset('chase'),{alpha:PI,beta:1.2,radius:6.4,target:[0,.7,0],projection:'perspective'});
 assert.deepEqual(cameraPreset('cockpit'),{alpha:0,beta:1.45,radius:1.5,target:[-.6,1.2,0],projection:'perspective'});
 for(const name of ['cockpit','chase','engineering'])assert.doesNotThrow(()=>validateViewpoint(cameraPreset(name)));
 // Unknown camera names are refused, not defaulted.
 assert.throws(()=>cameraPreset('orbit-mixed'),/Unknown camera preset/);
 assert.throws(()=>cameraPreset(null));
});

test('STU-3D-007: camera transitions are deterministic, bounded and land exactly on the destination',()=>{
 const engineering=cameraPreset('engineering'),chase=cameraPreset('chase'),cockpit=cameraPreset('cockpit');
 const a=transition(engineering,chase,{durationMs:600,steps:12});
 const b=transition(engineering,chase,{durationMs:600,steps:12});
 assert.deepEqual(a,b,'transitions are deterministic');
 assert.equal(a.length,12);
 assert.deepEqual(a[0],engineering);
 assert.deepEqual(a.at(-1),chase);
 for(const frame of a){
  assert.ok(Number.isFinite(frame.alpha)&&Number.isFinite(frame.beta)&&Number.isFinite(frame.radius));
  assert.equal(frame.target.length,3);
  assert.ok(frame.radius>=1.2&&frame.radius<=24);
 }
 // A cockpit-to-chase transition stays inside the validated viewpoint envelope at every frame.
 for(const frame of transition(cockpit,chase,{steps:24}))assert.doesNotThrow(()=>validateViewpoint(frame));
 // Reduced motion must not animate: one frame at the destination.
 const reduced=transition(engineering,cockpit,{reducedMotion:true});
 assert.equal(reduced.length,1);
 assert.deepEqual(reduced[0],cockpit);
 // Invalid transition parameters are refused.
 assert.throws(()=>transition(engineering,chase,{durationMs:-1}),/duration/);
 assert.throws(()=>transition(engineering,chase,{durationMs:5001}),/duration/);
 assert.throws(()=>transition(engineering,chase,{steps:0}),/steps/);
 assert.throws(()=>transition(engineering,chase,{steps:241}),/steps/);
 assert.throws(()=>transition(engineering,chase,{reducedMotion:'yes'}),/boolean/);
 assert.throws(()=>transition(null,chase),/Invalid viewpoint/);
});

test('STU-3D-007: the live renderer lands exactly on the preset contract',()=>withRenderer(renderer=>{
 renderer.sync(snapshot('EV'),'front');
 renderer.setCamera('engineering');
 let v=renderer.viewpoint();
 near(v.alpha,CAMERA_PRESETS.engineering.alpha);
 near(v.beta,CAMERA_PRESETS.engineering.beta);
 near(v.radius,CAMERA_PRESETS.engineering.radius);
 assert.deepEqual(v.target,CAMERA_PRESETS.engineering.target);
 renderer.setCamera('chase');
 v=renderer.viewpoint();
 near(Math.abs(v.alpha),PI,1e-6);
 near(v.beta,CAMERA_PRESETS.chase.beta);
 near(v.radius,CAMERA_PRESETS.chase.radius);
 renderer.setCamera('cockpit');
 v=renderer.viewpoint();
 near(v.alpha,0,1e-6);
 near(v.beta,CAMERA_PRESETS.cockpit.beta);
 near(v.radius,CAMERA_PRESETS.cockpit.radius);
 assert.deepEqual(v.target,CAMERA_PRESETS.cockpit.target);
 // Unknown camera presets are refused.
 assert.throws(()=>renderer.setCamera('walkthrough'),/Unknown camera preset/);
}));

test('STU-3D-007: the interior cockpit eye position follows the vehicle kind',()=>{
 // The contract poses are kind-specific (STU-FEAT-030 reuses the STU-3D-007 eye positions).
 for(const kind of Object.keys(INTERIOR_EYE)){
  const pose=cameraPreset('interior',kind);
  near(pose.radius,1.5);
  near(pose.beta,PI/2);
 }
 assert.notDeepEqual(cameraPreset('interior','EV'),cameraPreset('interior','Commercial'));
 assert.throws(()=>cameraPreset('interior','Motorhome'));
 return withRenderer(async renderer=>{
  renderer.sync(snapshot('EV'),'front');
  renderer.setCamera('interior');
  const ev=renderer.viewpoint();
  const [eyeX,eyeY,eyeZ]=INTERIOR_EYE.EV;
  near(ev.target[0],eyeX+1.5,1e-6);
  near(ev.target[1],eyeY,1e-6);
  near(ev.target[2],eyeZ,1e-6);
  // Re-syncing as a Commercial vehicle moves the cockpit eye to the commercial position.
  renderer.sync(snapshot('Commercial'),'front');
  renderer.setCamera('interior');
  const commercial=renderer.viewpoint();
  const [cx,cy,cz]=INTERIOR_EYE.Commercial;
  near(commercial.target[0],cx+1.5,1e-6);
  near(commercial.target[1],cy,1e-6);
  assert.notDeepEqual(ev.target,commercial.target);
 });
});

test('STU-3D-007: XR is optional, explicitly declared and never claimed as qualified',()=>{
 // XR availability must be declared explicitly: absence and wrong types are refused.
 assert.throws(()=>xrMode({}),/explicitly/);
 assert.throws(()=>xrMode(null),/explicitly/);
 assert.throws(()=>xrMode({immersiveXR:'yes'}),/boolean/);
 // An unavailable XR host resolves to the ordinary viewport fallback.
 assert.deepEqual(xrMode({immersiveXR:false}),{mode:'fallback',qualified:false,reason:'XR not available on this host'});
 // An available XR session stays optional and never claims vestibular qualification.
 const immersive=xrMode({immersiveXR:true});
 assert.equal(immersive.mode,'immersive');
 assert.equal(immersive.qualified,false);
 assert.match(immersive.notice,/separately qualified/);
 assert.match(immersive.notice,/does not claim vestibular qualification/);
 // Even a declared qualification flag does not turn the notice into a hardware claim.
 const declared=xrMode({immersiveXR:true,qualified:true});
 assert.equal(declared.mode,'immersive');
 assert.match(declared.notice,/does not claim vestibular qualification/);
 // The XR decision composes with the viewport mode resolution: a text workspace is never XR.
 assert.equal(resolveViewportMode({state:'timeout'},{textMode:true}).mode,'text');
 // Documented limitation: the XR runtime is unimplemented by design; acceptance qualifies XR
 // separately, and no result in this suite is an XR qualification record.
});

test('STU-3D-007: cockpit widgets bind declaratively and never invent values',()=>{
 const speed={namespace:'lab.motion',schemaVersion:1,localId:'speed',sourceId:'motion-service',clockDomain:'simulation'};
 const set=createBindingSet([{...speed,type:'number',unit:'m/s',min:0,max:90,staleAfterMs:200}]);
 // The cockpit camera companion surface: a declarative gauge widget on an admitted signal.
 const gauge=set.bind({id:'b-cockpit-speed',kind:'cockpit-widget',label:'Cockpit speed',signal:speed,widget:{type:'gauge',label:'Speed gauge'}});
 assert.equal(gauge.kind,'cockpit-widget');
 assert.equal(gauge.widget.type,'gauge');
 // A widget without a descriptor, or a non-widget carrying one, is refused.
 assert.throws(()=>set.bind({id:'b-bad',kind:'cockpit-widget',label:'Bad',signal:speed,widget:null}),/widget descriptor/);
 assert.throws(()=>set.bind({id:'b-bad2',kind:'virtual-sensor',label:'Bad',signal:speed,widget:{type:'gauge',label:'x'}}),/Only cockpit widgets/);
 // Binding to an unknown signal is refused — the cockpit never shows an unmapped channel.
 assert.throws(()=>set.bind({id:'b-unknown',kind:'virtual-sensor',label:'U',signal:{...speed,localId:'missing'},widget:null}),/unknown signal/);
 // A valid in-range sample resolves; anything else stays unknown with a null value.
 assert.deepEqual(set.resolve('b-cockpit-speed',{value:42,quality:'valid'}),{bindingId:'b-cockpit-speed',signalKey:gauge.signalKey,state:'known',quality:'valid',value:42});
 assert.equal(set.resolve('b-cockpit-speed',{value:500,quality:'valid'}).state,'unknown','out-of-range value was not refused');
 assert.equal(set.resolve('b-cockpit-speed',{value:null,quality:'invalid'}).state,'unknown');
 assert.equal(set.resolve('b-cockpit-speed',null).state,'unknown');
 assert.equal(set.resolve('b-cockpit-speed',null).value,null,'no value is ever inferred');
});