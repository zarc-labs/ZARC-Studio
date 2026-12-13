import {test} from 'node:test';
import assert from 'node:assert/strict';
import {advanceWalkPose,approachOpacity,videoDimensions,inspectWebGPU,WALK_ACTIONS} from '../lab/renderer.mjs';
import {createVehicleGeometry,encodeReferenceGlb,VEHICLE_KINDS} from '../lab/vehicle-geometry.mjs';
import {parseAsset} from '../lab/gltf.mjs';
const pose={alpha:0,beta:Math.PI/2,radius:2,target:[0,1,0],projection:'perspective'};
const near=(a,b)=>a.every((v,i)=>Math.abs(v-b[i])<1e-8);
const eye=p=>p.target.map((v,i)=>v+p.radius*[Math.cos(p.alpha)*Math.sin(p.beta),Math.cos(p.beta),Math.sin(p.alpha)*Math.sin(p.beta)][i]);
test('walkthrough translation follows the view and rotation preserves the eye',()=>{
 assert.ok(near(advanceWalkPose(pose,'forward',.5).target,[-.5,1,0]));
 assert.ok(near(advanceWalkPose(pose,'right',.5).target,[0,1,.5]));
 assert.ok(near(advanceWalkPose(pose,'up',.5).target,[0,1.5,0]));
 for(const action of ['yawLeft','yawRight','pitchUp','pitchDown'])assert.ok(near(eye(advanceWalkPose(pose,action)),eye(pose)));
 for(const action of WALK_ACTIONS){const p=advanceWalkPose(pose,action);assert.equal(p.radius,2);assert.equal(p.projection,'perspective');}
 assert.throws(()=>advanceWalkPose(pose,'unknown'));assert.throws(()=>advanceWalkPose(pose,'forward',2));
 assert.throws(()=>advanceWalkPose({...pose,target:[50,0,0]},'back'),/boundary/);
});
test('opacity interpolation is bounded and respects reduced motion',()=>{
 assert.equal(approachOpacity(1,.2,0),1);assert.ok(approachOpacity(1,.2,.04)<1);assert.ok(approachOpacity(1,.2,.04)>.2);
 assert.equal(approachOpacity(1,.2,.04,true),.2);assert.equal(approachOpacity(0,1,1),1);
 assert.throws(()=>approachOpacity(-1,.2,.1));assert.throws(()=>approachOpacity(1,.2,-.1));
});
test('recording profiles use exact 16:9 dimensions',()=>{
 assert.deepEqual([1280,1920,2560,3840].map(w=>videoDimensions(w).height),[720,1080,1440,2160]);
 assert.equal(videoDimensions(3840).bitrate,12000000);assert.throws(()=>videoDimensions(4096));
});
test('adapter probe distinguishes no adapter, errors, timeout and exposed adapter',async()=>{
 assert.deepEqual(await inspectWebGPU(null),{state:'unavailable'});
 assert.deepEqual(await inspectWebGPU({requestAdapter:async()=>null}),{state:'no-adapter'});
 assert.deepEqual(await inspectWebGPU({requestAdapter:async()=>({isFallbackAdapter:true})}),{state:'adapter-present',fallbackAdapter:true});
 assert.deepEqual(await inspectWebGPU({requestAdapter:async()=>{throw Error('denied');}}),{state:'adapter-error'});
 assert.deepEqual(await inspectWebGPU({requestAdapter:()=>new Promise(()=>{})},5),{state:'timeout'});
});
test('all four high reference assemblies round trip through the existing bounded GLB parser',()=>{
 for(const kind of VEHICLE_KINDS){
  const first=encodeReferenceGlb(kind),second=encodeReferenceGlb(kind);
  assert.deepEqual(first,second);
  const model=createVehicleGeometry(kind,{detail:'high'}),asset=parseAsset(first);
  assert.equal(asset.triangles,model.components.reduce((n,p)=>n+p.indices.length/3,0));
  assert.equal(asset.meshes.length,model.components.length);assert.equal(asset.materials,8);assert.equal(asset.anchors.length,0);
  assert.equal(asset.units,'m');assert.ok(first.byteLength<8388608);
  assert.deepEqual(asset.meshes.map(p=>p.name),model.components.map(p=>p.id));
  for(const bound of ['min','max'])for(let axis=0;axis<3;axis++)assert.ok(Math.abs(asset.bounds[bound][axis]-model.bounds[bound][axis])<.001);
 }
});
