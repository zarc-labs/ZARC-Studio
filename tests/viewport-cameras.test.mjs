// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import test from 'node:test';
import assert from 'node:assert/strict';
import {CAMERA_PRESETS,INTERIOR_EYE,validateViewpoint,interiorPose,cameraPreset,transition,PROBE_STATES,resolveViewportMode,xrMode} from '../lab/viewport-cameras.mjs';

const PI=Math.PI;

test('every camera preset validates as a viewpoint and matches the documented renderer values',()=>{
 assert.deepEqual(Object.keys(CAMERA_PRESETS).sort(),['chase','cockpit','engineering','front','low-front','rear','side','top']);
 assert.deepEqual(cameraPreset('engineering'),{alpha:-PI/3.4,beta:1.12,radius:6.0,target:[0,.7,0],projection:'perspective'});
 assert.deepEqual(cameraPreset('chase'),{alpha:PI,beta:1.2,radius:6.4,target:[0,.7,0],projection:'perspective'});
 assert.deepEqual(cameraPreset('cockpit'),{alpha:0,beta:1.45,radius:1.5,target:[-.6,1.2,0],projection:'perspective'});
 for(const name of Object.keys(CAMERA_PRESETS)){
  const v=validateViewpoint(cameraPreset(name));
  assert.ok(v.beta>=.04&&v.beta<=PI-.04);
  assert.ok(v.radius>=1.2&&v.radius<=24);
  assert.ok(v.target.every(n=>Math.abs(n)<=100));
 }
 assert.throws(()=>cameraPreset('walkthrough'));
 assert.throws(()=>cameraPreset(null));
});

test('interior poses are kind-specific and reject unknown kinds',()=>{
 assert.deepEqual(Object.keys(INTERIOR_EYE).sort(),['Commercial','EV','Hybrid','ICE']);
 for(const kind of Object.keys(INTERIOR_EYE)){
  const v=cameraPreset('interior',kind);
  assert.equal(v.alpha,PI);
  assert.equal(v.beta,PI/2);
  assert.equal(v.radius,1.5);
 }
 assert.deepEqual(cameraPreset('interior','Commercial'),validateViewpoint(interiorPose('Commercial')));
 assert.notDeepEqual(interiorPose('Commercial').target,interiorPose('EV').target);
 assert.ok(interiorPose('Commercial').target[1]>interiorPose('Hybrid').target[1]);
 assert.throws(()=>cameraPreset('interior'));
 assert.throws(()=>cameraPreset('interior','Motorhome'));
 assert.throws(()=>interiorPose(null));
});

test('viewpoint validation rejects out-of-range coordinates and projections',()=>{
 const base={alpha:0,beta:1,radius:5,target:[0,1,0],projection:'perspective'};
 assert.deepEqual(validateViewpoint(base),base);
 for(const bad of [{...base,beta:0},{...base,beta:PI},{...base,radius:1},{...base,radius:25},{...base,target:[0,101,0]},{...base,target:[0,0]},{...base,projection:'isometric'},{...base,alpha:NaN},null,'x'])assert.throws(()=>validateViewpoint(bad));
 assert.equal(validateViewpoint({...base,projection:'orthographic'}).projection,'orthographic');
});

test('transitions are deterministic, bounded and land exactly on the destination',()=>{
 const from=cameraPreset('engineering'),to=cameraPreset('chase');
 const a=transition(from,to,{durationMs:800,steps:9});
 const b=transition(from,to,{durationMs:800,steps:9});
 assert.deepEqual(a,b);
 assert.equal(a.length,9);
 assert.deepEqual(a[0],from);
 assert.deepEqual(a.at(-1),to);
 for(const f of a){assert.ok(Number.isFinite(f.alpha)&&Number.isFinite(f.beta)&&Number.isFinite(f.radius));assert.equal(f.target.length,3);}
 assert.equal(transition(from,to,{steps:1}).length,1);
 assert.deepEqual(transition(from,to,{steps:1})[0],from);
 assert.throws(()=>transition(from,to,{durationMs:-1}));
 assert.throws(()=>transition(from,to,{durationMs:5001}));
 assert.throws(()=>transition(from,to,{steps:0}));
 assert.throws(()=>transition(from,to,{steps:241}));
 assert.throws(()=>transition(from,to,{reducedMotion:'yes'}));
 assert.throws(()=>transition(from,null));
});

test('reduced motion resolves a transition to a single destination frame without animation',()=>{
 const frames=transition(cameraPreset('engineering'),cameraPreset('cockpit'),{reducedMotion:true,steps:24});
 assert.equal(frames.length,1);
 assert.deepEqual(frames[0],cameraPreset('cockpit'));
});

test('optional XR is admitted only with an explicit availability declaration and never claims qualification by default',()=>{
 assert.deepEqual(xrMode({immersiveXR:true}),{mode:'immersive',qualified:false,notice:'XR is optional and separately qualified; presentation here does not claim vestibular qualification'});
 assert.equal(xrMode({immersiveXR:true,qualified:true}).qualified,true);
 assert.deepEqual(xrMode({immersiveXR:false}),{mode:'fallback',qualified:false,reason:'XR not available on this host'});
 assert.throws(()=>xrMode({}));
 assert.throws(()=>xrMode({immersiveXR:'yes'}));
 assert.throws(()=>xrMode(null));
 assert.throws(()=>xrMode(['immersive']));
});

test('viewport mode resolution maps probe states to 3D, text or non-3D fallback',()=>{
 assert.deepEqual(PROBE_STATES,['unavailable','no-adapter','timeout','adapter-present','adapter-error']);
 assert.deepEqual(resolveViewportMode({state:'adapter-present'}),{mode:'3d',fallbackAdapter:false});
 assert.deepEqual(resolveViewportMode({state:'adapter-present',fallbackAdapter:true}),{mode:'3d',fallbackAdapter:true});
 assert.deepEqual(resolveViewportMode({state:'adapter-present',fallbackAdapter:'yes'}),{mode:'3d',fallbackAdapter:false});
 for(const state of ['unavailable','no-adapter','timeout','adapter-error']){
  const r=resolveViewportMode({state});
  assert.equal(r.mode,'fallback');
  assert.match(r.reason,/explorer, inspector and text workspace remain available/);
  assert.match(r.reason,new RegExp(state));
 }
 assert.deepEqual(resolveViewportMode({state:'adapter-present'},{textMode:true}),{mode:'text',reason:'Text-focused workspace requested'});
 assert.throws(()=>resolveViewportMode({state:'degraded'}));
 assert.throws(()=>resolveViewportMode(null));
 assert.throws(()=>resolveViewportMode({state:'adapter-present'},'nope'));
 assert.throws(()=>resolveViewportMode({state:'adapter-present'},{textMode:'yes'}));
});