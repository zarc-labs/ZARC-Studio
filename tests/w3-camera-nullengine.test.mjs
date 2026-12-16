// W3-VIZ-CAM §8 against the installed Babylon.js 7.54.3 on its headless
// NullEngine: camera rigs drive real Babylon cameras, cinematic paths and
// capture sessions stay deterministic, and the suite claims no pixels — the
// NullEngine exposes no rendering canvas, so every assertion is on computed
// engine state (positions, projections, manifests), never on images.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';

class StubContext{
 constructor(){this.canvas=null;}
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
globalThis.OffscreenCanvas ??= StubCanvas;

const require=createRequire(import.meta.url);
const B=require('babylonjs');
globalThis.BABYLON=B;
const {createCameraRig, createCinematicPath, createCinematicSequence, createCameraAnimator,
  createCaptureSession, serializeCameraState, createViewportGroup, computeSplitLayout,
  CAMERA_PRESETS} = await import('../lab/w3-camera-cinematic-systems.mjs');

const engine=new B.NullEngine();
const scene=new B.Scene(engine);
const approx=(a,b,eps=1e-9)=>assert.ok(Math.abs(a-b)<eps,`${a} != ${b}`);

function attachCamera(pose){
  const camera=new B.FreeCamera('rig-cam',B.Vector3.FromArray(pose.position),scene);
  camera.setTarget(B.Vector3.FromArray(pose.target));
  if(pose.up)camera.upVector=B.Vector3.FromArray(pose.up);
  return camera;
}

test('camera rigs drive real Babylon cameras at their computed poses',()=>{
  // Orbit: the engine camera sits exactly at the spherical position.
  const orbit=createCameraRig('orbit',{alpha:0,beta:Math.PI/2,radius:6,target:[0,1,0]});
  const orbitPose=orbit.evaluate();
  const orbitCam=attachCamera(orbitPose);
  approx(orbitCam.position.x,orbitPose.position[0],1e-12);
  approx(orbitCam.position.y,orbitPose.position[1],1e-12);
  approx(orbitCam.position.z,orbitPose.position[2],1e-12);
  // beta = 90deg, alpha = 0: the eye sits on +Z... the module's spherical layout
  // puts it at target + radius*(sin b sin a, cos b, sin b cos a) = (0,1,6).
  approx(orbitCam.position.z,6,1e-12);
  orbitCam.dispose();

  // Chase: the engine camera converges onto the computed chase point.
  const chase=createCameraRig('chase',{distance:6,height:2,responsiveness:100});
  const ctx={pose:{position:[10,0,20],yaw:0,pitch:0}};
  let pose=null;
  for(let i=0;i<200;i++){chase.update(ctx,10);pose=chase.evaluate(ctx);}
  const chaseCam=attachCamera(pose);
  approx(chaseCam.position.x,10,1e-6);
  approx(chaseCam.position.y,2,1e-6);
  approx(chaseCam.position.z,26,1e-6); // 6 m behind the vehicle along +Z
  chaseCam.dispose();

  // Sensor-mounted: the engine camera sits on the declared sensor anchor.
  const sensor=createCameraRig('sensor-mounted',{sensorId:'frontCam'});
  const sensorPose=sensor.evaluate({pose:{position:[0,0,0],yaw:0,pitch:0},
    sensorAnchors:[{id:'frontCam',position:[0,1.5,2.2],yaw:0,pitch:0}]});
  const sensorCam=attachCamera(sensorPose);
  approx(sensorCam.position.y,1.5,1e-12);
  approx(sensorCam.position.z,2.2,1e-12);
  sensorCam.dispose();
});

test('orthographic engineering cameras wire real Babylon ortho state',()=>{
  const ortho=createCameraRig('orthographic-engineering',{axis:'side',width:6,height:4,near:0.5,far:60});
  const pose=ortho.evaluate({focus:[0,1,0]});
  assert.equal(pose.projection.type,'orthographic');
  const camera=new B.FreeCamera('ortho-cam',B.Vector3.FromArray(pose.position),scene);
  camera.mode=B.Camera.ORTHOGRAPHIC_CAMERA;
  camera.setTarget(B.Vector3.FromArray(pose.target));
  camera.orthoLeft=-pose.projection.width/2;
  camera.orthoRight=pose.projection.width/2;
  camera.orthoBottom=-pose.projection.height/2;
  camera.orthoTop=pose.projection.height/2;
  assert.equal(camera.mode,B.Camera.ORTHOGRAPHIC_CAMERA);
  approx(camera.orthoRight,3);
  approx(camera.orthoTop,2);
  // The engine's projection matrix is finite and non-degenerate.
  const projection=camera.getProjectionMatrix(false);
  for(const value of projection.m)assert.ok(Number.isFinite(value));
  camera.dispose();
});

test('cinematic paths move a real camera deterministically on a synthetic clock',()=>{
  const path=createCinematicPath({waypoints:[
    {position:[0,0,-10]},{position:[10,0,-10]},{position:[20,0,0]},{position:[30,0,10]}],
    samplesPerSegment:48});
  const camera=attachCamera(path.poseAtTime(0,{speedMps:2}));
  const samples=[];
  for(let t=0;t<=4000;t+=500){
    const pose=path.poseAtTime(t,{speedMps:2});
    camera.position.copyFrom(B.Vector3.FromArray(pose.position));
    samples.push([camera.position.x,camera.position.y,camera.position.z]);
  }
  // Every sampled pose is finite and the camera actually moved.
  for(const s of samples)for(const c of s)assert.ok(Number.isFinite(c));
  const first=samples[0],last=samples.at(-1);
  assert.ok(Math.hypot(last[0]-first[0],last[2]-first[2])>5,'the camera travelled');
  // Determinism: an identical path replays identical poses.
  const replay=createCinematicPath({waypoints:[
    {position:[0,0,-10]},{position:[10,0,-10]},{position:[20,0,0]},{position:[30,0,10]}],
    samplesPerSegment:48});
  const again=replay.poseAtTime(2000,{speedMps:2});
  approx(again.position[0],samples[4][0],1e-12);
  approx(again.position[2],samples[4][2],1e-12);
  camera.dispose();
});

test('a cinematic sequence drives shot transitions on real engine cameras',()=>{
  const pathA=createCinematicPath({waypoints:[{position:[0,0,0]},{position:[5,0,0]}],samplesPerSegment:16});
  const pathB=createCinematicPath({waypoints:[{position:[5,0,0]},{position:[5,0,5]}],samplesPerSegment:16});
  const seq=createCinematicSequence({shots:[
    {id:'approach',durationMs:1000,path:pathA},
    {id:'orbit-out',durationMs:1000,path:pathB}]});
  seq.play(0);
  const camera=new B.FreeCamera('seq-cam',B.Vector3.Zero(),scene);
  const seen=new Set();
  for(let t=0;t<=2000;t+=100){
    const tick=seq.tick(t);
    if(tick.pose){
      seen.add(tick.shotId);
      camera.position.copyFrom(B.Vector3.FromArray(tick.pose.position));
      assert.ok(Number.isFinite(camera.position.x));
    }
  }
  assert.deepEqual([...seen].sort(),['approach','orbit-out']);
  assert.equal(seq.snapshot().state,'complete');
  camera.dispose();
});

test('synchronized viewport groups share one frame counter across engine cameras',()=>{
  const rigA=createCameraRig('orbit',{alpha:0,beta:1,radius:6,target:[0,1,0]});
  const rigB=createCameraRig('orbit',{alpha:1,beta:1,radius:8,target:[0,1,0]});
  const group=createViewportGroup({viewports:[{id:'main',rig:rigA},{id:'detail',rig:rigB}],syncMode:'mirror'});
  const cameras={main:attachCamera(group.tick(0).poses.main),detail:null};
  const tick=group.tick(16);
  cameras.detail=attachCamera(tick.poses.detail);
  assert.equal(tick.frameId,2);
  // Mirror mode: the detail camera sits exactly on the driver's pose.
  approx(cameras.detail.position.x,cameras.main.position.x,1e-12);
  approx(cameras.detail.position.y,cameras.main.position.y,1e-12);
  approx(cameras.detail.position.z,cameras.main.position.z,1e-12);
  cameras.main.dispose();cameras.detail.dispose();
});

test('capture sessions bind deterministic frame descriptors to serialized camera states',()=>{
  const rig=createCameraRig('orbit',{alpha:0,beta:1,radius:6,target:[0,1,0]});
  const pose=rig.evaluate();
  const state=serializeCameraState({position:pose.position,target:pose.target,up:pose.up,projection:pose.projection});
  const session=createCaptureSession({mode:'frame-sequence',width:1280,height:720,fps:10,maxFrames:3});
  session.start(0);
  const f0=session.requestFrame(0,state);
  assert.equal(f0.filename,'frame-000001.png');
  assert.equal(f0.cameraStateChecksum.length,8);
  // The checksum is stable across sessions for the same serialized state.
  const again=createCaptureSession({mode:'frame-sequence',width:1280,height:720,fps:10,maxFrames:3});
  again.start(0);
  const g0=again.requestFrame(0,state);
  assert.equal(g0.cameraStateChecksum,f0.cameraStateChecksum);
  const manifest=session.stop(200);
  assert.equal(manifest.frameCount,1);
  assert.match(manifest.encodingNote,/browser\/tooling step/);
  // Split layouts tile the engine viewport without overlaps.
  const rects=computeSplitLayout({panes:4});
  const area=rects.reduce((acc,r)=>acc+r.width*r.height,0);
  approx(area,1,1e-12);
});

test('the headless engine exposes no pixel surface: no image claims are made',()=>{
  assert.ok(engine instanceof B.NullEngine);
  assert.equal(engine.getRenderingCanvas(),undefined);
  scene.dispose();engine.dispose();
});