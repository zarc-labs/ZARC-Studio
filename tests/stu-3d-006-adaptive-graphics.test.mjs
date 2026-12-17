// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// STU-3D-006 / V-STU-3D-006 — "Studio SHALL support adaptive graphics and a non-3D fallback."
// Acceptance: "Exercise both on reference hosts; inspect equivalent component controls."
//
// Headless verification record (2026-12-17, traceability closure wave):
//  - lab/renderer.mjs        createAdaptiveQuality (tier selection from advisory host hints,
//                            mode pinning, sustained-fps degradation/recovery),
//                            referenceDetailForTier (geometry detail per tier),
//                            createRendererFailureRecovery (bounded restart/degrade decisions
//                            ending in a loud terminal 'fallback' state) and the honest
//                            configuration degradation of makeRenderer on Babylon's NullEngine
//                            (a WebGL1 software host stand-in).
//  - lab/viewport-cameras.mjs resolveViewportMode: probe states resolve to '3d', the non-3D
//                            'fallback' or the explicit 'text' workspace, with the fallback
//                            reason keeping explorer/inspector/text controls available.
// Documented limitation: "exercise both on reference hosts" means a real GPU host and a
// software-only host in a browser; GPU pixel output, real context-loss injection and the
// studio/app.mjs text workspace remain browser/runtime-level verification (the STU-FEAT-030
// note in requirements/features.json records browser-level re-verification as open). The
// recovery controller is a modelled decision layer (measuredHere:false), never a GPU-crash
// simulator, and nothing here claims hardware qualification.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';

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
const {makeRenderer,createAdaptiveQuality,referenceDetailForTier,createRendererFailureRecovery,RENDERER_RECOVERY_LIMITS}=await import('../lab/renderer.mjs');
const {CONFIGURATION_IDS}=await import('../lab/render-config.mjs');
const {PROBE_STATES,resolveViewportMode}=await import('../lab/viewport-cameras.mjs');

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

test('STU-3D-006: adaptive quality selects an honest tier from advisory host hints',()=>{
 // Software renderer hint or WebGL1 forces the reduced tier even on strong hardware.
 assert.equal(createAdaptiveQuality({hardwareConcurrency:16,deviceMemory:16,softwareRendererHint:true}).settings().tier,2);
 assert.equal(createAdaptiveQuality({hardwareConcurrency:16,deviceMemory:16,webGLVersion:1}).settings().tier,2);
 // Low-spec hosts degrade; high-spec hosts start at full quality; middling hosts at tier 1.
 assert.equal(createAdaptiveQuality({hardwareConcurrency:2,deviceMemory:2}).settings().tier,2);
 assert.equal(createAdaptiveQuality({hardwareConcurrency:16,deviceMemory:16}).settings().tier,0);
 assert.equal(createAdaptiveQuality({}).settings().tier,1);
 // Unknown hints stay null — the twin never draws an invented value — and are labelled advisory.
 const hinted=createAdaptiveQuality({hardwareConcurrency:NaN,deviceMemory:Infinity});
 assert.equal(hinted.hints.hardwareConcurrency,null);
 assert.equal(hinted.hints.deviceMemoryGiB,null);
 assert.equal(hinted.hints.classification,'ADVISORY_LOCAL_HINTS');
 // Every preset is a bounded, complete quality decision.
 for(const tier of [0,1,2,3]){
  const settings=createAdaptiveQuality({}).setMode(['ultra','medium','low','battery'][tier]);
  assert.equal(settings.tier,tier);
  assert.ok(settings.scaling>=1&&settings.scaling<=2.5);
  assert.ok(settings.flowLimit>=0&&settings.flowLimit<=16);
 }
});

test('STU-3D-006: sustained frame rates degrade and recover the tier within budget',()=>{
 const adaptive=createAdaptiveQuality({hardwareConcurrency:16,deviceMemory:16});
 assert.equal(adaptive.settings().tier,0);
 // Two consecutive slow samples degrade one tier and reset the streak; the tier never
 // leaves [0,3].
 assert.equal(adaptive.sample(30).tier,0);
 assert.equal(adaptive.sample(30).tier,1);
 assert.equal(adaptive.sample(30).tier,1);
 assert.equal(adaptive.sample(30).tier,2);
 assert.equal(adaptive.sample(30).tier,2);
 assert.equal(adaptive.sample(30).tier,3);
 assert.equal(adaptive.sample(30).tier,3,'tier floor respected');
 // Five consecutive fast samples climb back one tier, never below tier 0.
 for(let i=0;i<5;i++)adaptive.sample(60);
 assert.equal(adaptive.settings().tier,2);
 for(let i=0;i<5;i++)adaptive.sample(60);
 assert.equal(adaptive.settings().tier,1);
 for(let i=0;i<5;i++)adaptive.sample(60);
 assert.equal(adaptive.settings().tier,0);
 for(let i=0;i<5;i++)adaptive.sample(60);
 assert.equal(adaptive.settings().tier,0,'tier ceiling respected');
 // A pinned mode does not adapt; invalid samples never move the tier.
 const pinned=createAdaptiveQuality({});
 pinned.setMode('battery');
 assert.equal(pinned.settings().tier,3);
 for(let i=0;i<10;i++)assert.equal(pinned.sample(120).tier,3);
 const auto=createAdaptiveQuality({});
 assert.equal(auto.sample(NaN).tier,auto.settings().tier);
 assert.equal(auto.sample(-5).tier,auto.settings().tier);
 assert.equal(auto.setMode('no-such-mode').tier,auto.settings().tier,'unknown mode routes to auto');
});

test('STU-3D-006: geometry detail follows the quality tier',()=>{
 assert.deepEqual([0,1,2,3].map(t=>referenceDetailForTier(t)),['standard','standard','low','low']);
 assert.equal(referenceDetailForTier(0,'ultra'),'high');
 assert.equal(referenceDetailForTier(0,'cinematic'),'high');
 assert.equal(referenceDetailForTier(3,'cinematic'),'low');
 for(const bad of [-1,4,NaN,1.5,'1',null])assert.throws(()=>referenceDetailForTier(bad),/Invalid quality tier/);
});

test('STU-3D-006: non-3D fallback resolution keeps equivalent component controls',()=>{
 assert.equal(PROBE_STATES.length,5);
 for(const state of ['unavailable','no-adapter','timeout']){
  const resolution=resolveViewportMode({state});
  assert.equal(resolution.mode,'fallback');
  // The fallback notice keeps the engineering controls available: explorer, inspector and
  // the text workspace — the contract-level "equivalent component controls".
  assert.match(resolution.reason,/3D graphics unavailable/);
  assert.match(resolution.reason,/explorer, inspector and text workspace remain available/);
 }
 // A present adapter (including a software fallback adapter) resolves to the 3D mode honestly.
 assert.deepEqual(resolveViewportMode({state:'adapter-present'}),{mode:'3d',fallbackAdapter:false});
 assert.deepEqual(resolveViewportMode({state:'adapter-present',fallbackAdapter:true}),{mode:'3d',fallbackAdapter:true});
 // The text-focused workspace is an explicit non-3D mode that overrides the probe.
 assert.deepEqual(resolveViewportMode({state:'adapter-present'},{textMode:true}),{mode:'text',reason:'Text-focused workspace requested'});
 assert.equal(resolveViewportMode({state:'timeout'},{textMode:true}).mode,'text');
 // Unknown probes and preferences are refused, never defaulted.
 for(const bad of [null,{},[],{state:'unknown'},'adapter-present'])
  assert.throws(()=>resolveViewportMode(bad),/probe/);
 assert.throws(()=>resolveViewportMode({state:'timeout'},null),/preferences/);
 assert.throws(()=>resolveViewportMode({state:'timeout'},[]),/preferences/);
 assert.throws(()=>resolveViewportMode({state:'timeout'},{textMode:'yes'}),/boolean/);
 // An empty preference object is valid and still resolves to the fallback.
 assert.equal(resolveViewportMode({state:'timeout'},{}).mode,'fallback');
});

test('STU-3D-006: the software-host renderer degrades every requested configuration honestly',()=>withRenderer(renderer=>{
 // NullEngine reports WebGL1: the software reference host stand-in. Every requested
 // configuration degrades to software-minimum with recorded reasons — never a false claim.
 assert.equal(renderer.backend,'WebGL');
 for(const id of CONFIGURATION_IDS){
  const result=renderer.setConfiguration(id);
  assert.equal(result.configuration,'software-minimum','configuration '+id+' did not degrade honestly');
  if(id!=='software-minimum'){
   assert.equal(result.requestedAvailable,false);
   assert.ok(result.reasons.length>0,'configuration '+id+' lacks reasons');
  }
 }
 // The quality alias routes onto the same honest decision.
 renderer.quality('cinematic');
 assert.equal(renderer.stats().configuration.configuration,'software-minimum');
 assert.match(renderer.stats().configuration.reasons.join(' '),/offline-cinematic/);
 // Adaptive state is observable in stats and stays within the published tiers.
 assert.ok(renderer.stats().qualityTier>=0&&renderer.stats().qualityTier<=3);
}));

test('STU-3D-006: renderer failure recovery ends in a loud fallback state, never a silent drop',()=>{
 const recovery=createRendererFailureRecovery({rendererId:'stu-3d-006',maxAttempts:2,baseBackoffMs:250,backoffFactor:2,maxBackoffMs:1000,historyLimit:32});
 // Detection is only legal on a healthy viewport and stays visible.
 let snap=recovery.detectFailure(0,'context-lost','modelled context loss');
 assert.equal(snap.state,'failed');
 assert.equal(snap.failure.kind,'context-lost');
 assert.throws(()=>recovery.detectFailure(1,'context-lost','again'),/outside a healthy viewport/);
 // First attempt restarts the render loop; a failure backs off; the budget exhausts into fallback.
 let attempt=recovery.attemptRecovery(10);
 assert.equal(attempt.action,'restart-render-loop');
 snap=recovery.failRecovery(20);
 assert.equal(snap.state,'backoff');
 assert.ok(snap.nextAttemptAt>20);
 attempt=recovery.attemptRecovery(snap.nextAttemptAt);
 assert.equal(attempt.action,'degrade-quality');
 snap=recovery.failRecovery(snap.nextAttemptAt+10);
 assert.equal(snap.state,'fallback','budget exhaustion must be a loud terminal fallback state');
 // The terminal fallback refuses further recovery attempts: the drop is never silent.
 assert.throws(()=>recovery.attemptRecovery(1000),/outside a failure or backoff/);
 assert.equal(recovery.snapshot().state,'fallback');
 // A successful recovery returns the viewport to healthy.
 const healthy=createRendererFailureRecovery({rendererId:'stu-3d-006-b'});
 healthy.detectFailure(0,'frame-error','modelled frame error');
 healthy.attemptRecovery(5);
 assert.equal(healthy.confirmRecovery(6).state,'healthy');
 // Every record is labelled as a modelled control, not a hardware measurement.
 assert.equal(snap.basis,'modelled-recovery-control');
 assert.equal(snap.measuredHere,false);
 assert.ok(RENDERER_RECOVERY_LIMITS.maxAttempts>=1);
 // Invalid construction parameters are refused.
 assert.throws(()=>createRendererFailureRecovery({maxAttempts:0}),/attempt budget/i);
 assert.throws(()=>createRendererFailureRecovery({rendererId:''}),/renderer id/i);
});