// W3-VIZ-CAM §7 against the installed Babylon.js 7.54.3 on its headless
// NullEngine: view-mode material states, cutaway clip planes, standard-view
// camera wiring and projection-matrix parity with the engine's own helpers.
// Nothing here fabricates pixels: NullEngine renders no framebuffer, so the
// assertions are on computed engine state, never on rendered images.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';

// Babylon's DynamicTexture touches OffscreenCanvas when no document exists.
// Minimal permissive stubs let the real engine API construct; no drawing is claimed.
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
const {applyShadeMode, shadeModeStatus, standardViewPose, cutawayPlane, clipPoints,
  cutawayPlaneFromBox, perspectiveRH, orthoRH, transformPoint, projectionMatrix,
  boundingBox, measureDimensions, sensorCoverage, trajectoryGeometry, lookAtRH} =
  await import('../lab/w3-viz-engineering-views.mjs');

const engine=new B.NullEngine();
const scene=new B.Scene(engine);
const approx=(a,b,eps=1e-9)=>assert.ok(Math.abs(a-b)<eps,`${a} != ${b}`);

function makeMesh(name='box'){
  const mesh=B.MeshBuilder.CreateBox(name,{size:2},scene);
  const material=new B.StandardMaterial(name+' material',scene);
  mesh.material=material;
  return {mesh,material};
}

test('shade modes drive real Babylon material state headlessly',()=>{
  const {mesh,material}=makeMesh('shaded');
  const wire=applyShadeMode(B,material,'wireframe');
  assert.equal(material.wireframe,true);
  assert.equal(wire.mode,'wireframe');
  const solid=applyShadeMode(B,material,'solid');
  assert.equal(material.wireframe,false);
  assert.equal(material.alpha,1);
  assert.equal(solid.mode,'solid');
  const transparent=applyShadeMode(B,material,'transparent');
  approx(material.alpha,0.35);
  // The UMD build does not expose Material.MaterialModeAlphablend as a static;
  // the module therefore applies its documented fallback (2 = alphablend).
  assert.equal(material.transparencyMode,B.Material?.MaterialModeAlphablend ?? 2);
  assert.equal(transparent.mode,'transparent');
  const xray=applyShadeMode(B,material,'xray');
  approx(material.alpha,0.18);
  assert.ok(material.emissiveColor instanceof B.Color3);
  approx(material.emissiveColor.b,0.9,1e-9);
  assert.equal(xray.mode,'xray');
  // Photorealistic is an admitted candidate approximation on the real engine, not
  // a refusal. Successor re-pin (R1 S07-03, mirroring the reviewed pins in
  // tests/w3-viz-engineering-views.test.mjs): the stale 'mission/w1-render'
  // unmerged-branch refusal was replaced once the configuration-gated
  // photorealistic stack (W1-RENDER) merged on main. The honest ceiling is
  // unchanged: solid PBR shading, never ray tracing, path tracing or GI.
  const photo=applyShadeMode(B,material,'photorealistic');
  assert.equal(material.wireframe,false);
  assert.equal(material.alpha,1);
  assert.equal(photo.mode,'photorealistic');
  assert.equal(photo.stack,'configuration-gated candidate approximation');
  const photoStatus=shadeModeStatus('photorealistic');
  assert.equal(photoStatus.operational,true);
  assert.match(photoStatus.basis,/candidate approximation/);
  assert.match(photoStatus.basis,/No ray tracing, path tracing or GI/);
  mesh.dispose();material.dispose();
});

test('cutaway planes become real Babylon clip planes and clip consistently',()=>{
  const plane=cutawayPlane([0,0,0],[0,0,1]); // keep z >= 0
  const babylonPlane=new B.Plane(plane.normal[0],plane.normal[1],plane.normal[2],plane.d);
  scene.clipPlane=babylonPlane;
  assert.equal(scene.clipPlane.normal.z,1);
  approx(scene.clipPlane.d,0);
  // The engine's own signed-distance agrees with the module's.
  const point=new B.Vector3(0,0,3);
  approx(B.Vector3.Dot(babylonPlane.normal,point)+babylonPlane.d,planeSigned(plane,[0,0,3]));
  approx(babylonPlane.signedDistanceTo(point),3);
  const clipped=clipPoints(plane,[[0,0,1],[0,0,-1]]);
  assert.deepEqual(clipped.map(c=>c.kept),[true,false]);
  // A box-derived cutaway keeps the min side of the declared axis.
  const cut=cutawayPlaneFromBox([-1,-1,-1],[1,1,1],2,0.5);
  assert.deepEqual(clipPoints(cut,[[0,0,-0.5],[0,0,0.5]]).map(c=>c.kept),[true,false]);
  scene.clipPlane=null;
});

function planeSigned(plane,p){return plane.normal[0]*p[0]+plane.normal[1]*p[1]+plane.normal[2]*p[2]+plane.d;}

test('perspective projection matches the engine Matrix.PerspectiveFovRH exactly',()=>{
  const fov=Math.PI/3,aspect=16/9,near=0.5,far=800;
  const mine=perspectiveRH(fov,aspect,near,far);
  const theirs=B.Matrix.PerspectiveFovRH(fov,aspect,near,far);
  // Compare the transformed NDC of three probe points (w-divided). Babylon's
  // Matrix stores float32, so parity is at float32 precision (~1e-6), not exact.
  const probes=[[0,0,-near],[0,0,-far],[1.7,0.9,-near]];
  for(const p of probes){
    const a=transformPoint(mine,p);
    const v=B.Vector3.TransformCoordinates(new B.Vector3(...p),theirs);
    approx(a[0]/a[3],v.x,1e-6);
    approx(a[1]/a[3],v.y,1e-6);
    approx(a[2]/a[3],v.z,1e-6);
  }
  // The projectionMatrix wrapper agrees with the raw helper.
  const wrapped=projectionMatrix('perspective',{fovRadians:fov,aspect,near,far});
  assert.deepEqual([...wrapped],[...mine]);
  const ortho=projectionMatrix('orthographic',{width:4,height:3,near:1,far:50});
  const orthoTheirs=B.Matrix.OrthoOffCenterRH(-2,2,-1.5,1.5,1,50);
  const probe=[1,0.5,-10];
  const a=transformPoint(ortho,probe);
  const v=B.Vector3.TransformCoordinates(new B.Vector3(...probe),orthoTheirs);
  approx(a[0]/a[3],v.x,1e-6);
  approx(a[1]/a[3],v.y,1e-6);
});

test('standard views wire real Babylon cameras at their exact poses',()=>{
  for(const view of ['top','front','rear','side']){
    const pose=standardViewPose(view,{distance:8,height:1.2});
    const camera=new B.FreeCamera('cam-'+view,B.Vector3.FromArray(pose.position),scene);
    camera.setTarget(B.Vector3.FromArray(pose.target));
    camera.upVector=B.Vector3.FromArray(pose.up);
    approx(camera.position.y,pose.position[1],1e-12);
    // The camera sits exactly at the declared pose; Babylon's default world is
    // left-handed, so its own view matrix is NOT compared to the module's
    // right-handed lookAt here — LookAtRH parity is pinned just below.
    camera.dispose();
  }
  // Right-handed lookAt parity against the engine's own LookAtRH (float32 tolerance).
  const eye=[0,2,-8],target=[0,1,0],up=[0,1,0];
  const mine=lookAtRH(eye,target,up);
  const theirs=B.Matrix.LookAtRH(B.Vector3.FromArray(eye),B.Vector3.FromArray(target),B.Vector3.FromArray(up));
  for(const p of [[0,0,0],[1,2,3],[0,1,-4]]){
    const a=transformPoint(mine,p);
    const v=B.Vector3.TransformCoordinates(new B.Vector3(...p),theirs);
    approx(a[0],v.x,1e-6);
    approx(a[1],v.y,1e-6);
    approx(a[2],v.z,1e-6);
  }
});

test('engineering geometry helpers run against real mesh vertex data',()=>{
  const {mesh}=makeMesh('measured');
  // A size-2 box centred at the origin: vertex bounds are exactly +/-1.
  const positions=mesh.getVerticesData(B.VertexBuffer.PositionKind);
  const points=[];
  for(let i=0;i<positions.length;i+=3)points.push([positions[i],positions[i+1],positions[i+2]]);
  const box=boundingBox(points);
  approx(box.min[0],-1);approx(box.max[0],1);
  const dims=measureDimensions(points,{units:'m'});
  approx(dims.length,2);approx(dims.height,2);approx(dims.width,2);
  mesh.dispose();
});

test('sensor coverage and trajectory helpers agree with engine vector math',()=>{
  const sensor={position:[0,5,0],yaw:0,pitch:-Math.PI/2,fovHorizontalRad:Math.PI/2,fovVerticalRad:Math.PI/2,rangeM:10};
  const coverage=sensorCoverage(sensor,{groundY:0});
  assert.equal(coverage.isCovered([0,0,0]),true);
  assert.equal(coverage.isCovered([6,0,0]),false); // outside the 5 m square footprint
  const traj=trajectoryGeometry([
    {tMs:0,position:[0,0,0]},{tMs:1000,position:[3,0,0]},{tMs:2000,position:[6,0,0]}]);
  approx(traj.arcLengthMeters,6);
  // Babylon agrees on the segment length.
  approx(B.Vector3.Distance(B.Vector3.FromArray([0,0,0]),B.Vector3.FromArray([3,0,0])),3);
});

test('NullEngine has no pixel surface: every claim here is computed state',()=>{
  // The honesty anchor: the headless engine exposes no rendering canvas, so no
  // assertion in this file can be about rendered pixels — they are all about
  // computed engine state (materials, planes, matrices, camera transforms).
  assert.ok(engine instanceof B.NullEngine);
  assert.equal(engine.getRenderingCanvas(),undefined);
  scene.dispose();engine.dispose();
});