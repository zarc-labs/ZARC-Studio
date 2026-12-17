/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* W1-ENV-WORLD (mission §12): the generated environment consumption wiring.
   Every admitted environment kind must produce a consumable renderer view;
   terrain, elevation, road/lane geometry, markings, signs, signals, buildings,
   vegetation, furniture, obstacles, pedestrian areas, surface properties,
   geographic anchoring and world tiles must reach the live consumers (the
   Babylon renderer on NullEngine, the physics kernel and the portable project).
   All data under test is simulated; no photorealism or physical claim. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';

import {
 generateEnvironment,customEnvironmentSource,ENVIRONMENT_KINDS,environmentDigest,
 sampleElevationM,createWorldCoordinates,createGeoAnchor,geoToLocal,localToGeo
} from '../lab/environment-generator.mjs';
import {createConditionState} from '../lab/environment-conditions.mjs';
import {
 buildEnvironmentView,environmentPhysicsInput,laneAssociation,pedestrianAreaAt,
 environmentFriction,signalPhaseAt,MAX_VIEW_FEATURES
} from '../lab/de-environment-view.mjs';
import {createWorld,createBody,createStaticBox,createHeightfield,heightfieldSample,triggerContains} from '../lab/physics-kernel.mjs';
import {magicFormulaForce} from '../lab/physics-tires.mjs';
import {createProject,serializeProject,parseProject} from '../lab/project.mjs';

const urban=()=>generateEnvironment({kind:'urban',seed:11});
const foggy=()=>createConditionState({timeH:22,weather:'fog',precipitationMmPerH:5,temperatureC:2});

/* ------------------------------------------------------------ all kinds */

const EXPECTED={
 urban:signals=>assert.ok(signals.length>0,'urban signals'),
 residential:()=>{},
 rural:()=>{},
 motorway:()=>{},
 'test-track':()=>{},
 parking:()=>{},
 tunnel:()=>{},
 bridge:()=>{},
 intersection:signals=>assert.ok(signals.length>0,'intersection signals'),
 roundabout:()=>{},
 industrial:()=>{},
 factory:()=>{},
 laboratory:()=>{},
 garage:()=>{},
 'charging-station':()=>{},
 mountain:()=>{},
 'off-road':()=>{},
 custom:()=>{}
};

test('all eighteen environment kinds produce a consumable renderer view',()=>{
 for(const kind of ENVIRONMENT_KINDS){
  const document=kind==='custom'
   ?customEnvironmentSource({name:'W1 custom',seed:5,roads:[{id:'road-1',waypoints:[{xM:-120,zM:0},{xM:0,zM:0},{xM:120,zM:40}],laneCount:1,laneWidthM:3.5,speedLimitKph:20,surface:'dry-asphalt'}]})
   :generateEnvironment({kind,seed:11});
  const view=buildEnvironmentView(document,foggy());
  assert.equal(view.kind,kind);
  assert.equal(view.schema,'zarc-studio.de-environment-view/1');
  assert.equal(view.digest,environmentDigest(document));
  assert.ok(view.roads.length>=1,kind+' roads');
  assert.equal(view.lanes.length,view.roads.length,kind+' lane coverage');
  for(const road of view.roads){
   assert.ok(road.mesh.vertexCount>=4,kind+' road mesh');
   assert.ok(['solid','dashed','none'].includes(road.markings.edgeLines));
   assert.ok(['solid','dashed','none'].includes(road.markings.centerLine));
   assert.equal(typeof road.markings.laneDividers,'boolean');
   assert.ok(Array.isArray(road.markings.crosswalks));
  }
  assert.ok(view.terrain.mesh.vertexCount>0,kind+' terrain mesh');
  assert.equal(view.lighting.weather,'fog');
  EXPECTED[kind](view.signals);
 }
});

test('per-kind environment content reaches the view',()=>{
 const check=(kind,assertions)=>{
  const view=buildEnvironmentView(generateEnvironment({kind,seed:11}),null);
  assertions(view);
 };
 check('urban',view=>{
  assert.ok(view.buildings.length>0);
  assert.ok(view.pedestrianAreas.length>0);
  assert.ok(view.features.some(f=>f.category==='furniture'&&f.kind==='streetlight'));
  assert.ok(view.signs.some(s=>s.type==='speed-limit'));
 });
 check('residential',view=>{assert.ok(view.buildings.length>0);assert.ok(view.pedestrianAreas.length>0);});
 check('rural',view=>{assert.ok(view.features.some(f=>f.category==='vegetation'));assert.equal(view.roads.length,1);});
 check('motorway',view=>{assert.ok(view.features.some(f=>f.kind==='guardrail'));assert.equal(view.roads.length,1);});
 check('test-track',view=>{assert.ok(view.roads.length>=4);assert.ok(view.features.some(f=>f.category==='obstacle'));});
 check('parking',view=>{assert.ok(view.features.some(f=>f.kind==='bollard'));assert.ok(view.signs.some(s=>s.type==='parking'));});
 check('tunnel',view=>{assert.ok(view.structures.tunnel);assert.ok(view.buildings.some(b=>b.use==='portal'));});
 check('bridge',view=>{assert.ok(view.structures.bridge);assert.ok(view.features.some(f=>f.kind==='pier'));});
 check('intersection',view=>{
  assert.ok(view.roads.some(r=>r.markings.crosswalks.length>0),'crosswalk markings');
  assert.ok(view.pedestrianAreas.length>0);
  assert.ok(view.signals.length>0);
 });
 check('roundabout',view=>{assert.ok(view.signs.some(s=>s.type==='yield'));assert.ok(view.features.some(f=>f.category==='obstacle'));});
 check('industrial',view=>{assert.ok(view.buildings.length>0);assert.ok(view.pedestrianAreas.length>0);});
 check('factory',view=>{assert.ok(view.buildings.some(b=>b.use==='industrial'));});
 check('laboratory',view=>{assert.ok(view.buildings.some(b=>b.use==='laboratory'));});
 check('garage',view=>{assert.ok(view.buildings.some(b=>b.use==='garage'));});
 check('charging-station',view=>{assert.ok(view.features.some(f=>f.kind==='charging-post'));assert.ok(view.signs.some(s=>s.type==='charging'));});
 check('mountain',view=>{assert.ok(view.features.some(f=>f.category==='vegetation'));assert.ok(view.signs.some(s=>s.type==='warning-curve'));});
 check('off-road',view=>{
  assert.ok(view.features.some(f=>f.category==='obstacle'));
  assert.ok(view.features.some(f=>f.category==='vegetation'));
  assert.ok(view.roads.some(r=>r.surface==='gravel'));
 });
 check('urban',view=>{
  // Surface properties cover every road with an admitted band.
  assert.equal(view.surfaceProperties.roadSurfaces.length,view.roads.length);
  for(const entry of view.surfaceProperties.roadSurfaces)assert.equal(entry.muBand.length,2);
 });
});

/* ------------------------------------------- terrain, elevation, structures */

test('terrain and elevation data ride the view meshes',()=>{
 const mountain=generateEnvironment({kind:'mountain',seed:11});
 const view=buildEnvironmentView(mountain,null);
 const terrain=mountain.terrain;
 assert.equal(view.terrain.mesh.vertexCount,terrain.rows*terrain.cols);
 assert.equal(view.terrain.mesh.triangleCount,(terrain.rows-1)*(terrain.cols-1)*2);
 // Road ribbon vertices sit on the terrain surface.
 const road=view.roads[0];
 const waypoint=mountain.roads[0].waypoints[0];
 const surfaceY=sampleElevationM(terrain,waypoint.xM,waypoint.zM);
 assert.ok(Math.abs(road.mesh.positions[1]-surfaceY)<1e-6,'road vertex elevation matches the terrain sample');
 assert.ok(surfaceY>0,'mountain terrain elevates the road');
 // Building bases sit on the terrain too.
 for(const building of view.buildings){
  assert.equal(building.baseElevationM,sampleElevationM(terrain,building.centerM.xM,building.centerM.zM));
 }
});

test('geographic anchoring and large-world tiles pass through to the view',()=>{
 const anchor=createGeoAnchor({lat0:52.5,lon0:13.4});
 const document=generateEnvironment({kind:'urban',seed:11,geoAnchor:{lat0:52.5,lon0:13.4}});
 const view=buildEnvironmentView(document,null);
 assert.equal(view.world.geoAnchor.lat0,anchor.lat0);
 assert.equal(view.world.geoAnchor.lon0,anchor.lon0);
 // Round trip through the admitted local mapping stays inside the window.
 const local=geoToLocal(anchor,{lat:52.51,lon:13.41});
 const back=localToGeo(anchor,local);
 assert.ok(Math.abs(back.lat-52.51)<1e-4&&Math.abs(back.lon-13.41)<1e-4);
 // Tile management: features carry their tile; out-of-extent positions refuse.
 const tiles=createWorldCoordinates({tileSizeM:view.world.tileSizeM,halfExtentM:view.world.halfExtentM});
 for(const feature of view.features){
  const tile=view.world.tileFor(feature.position.xM,feature.position.zM);
  assert.ok(tile&&tile.tileX>=0&&tile.tileZ>=0);
  assert.deepEqual(tile,tiles.tileFor(feature.position.xM,feature.position.zM));
 }
 assert.equal(view.world.tileFor(view.world.halfExtentM+1,0),null);
});

test('signal phases resolve deterministically at an hour of day',()=>{
 const view=buildEnvironmentView(urban(),createConditionState({timeH:0}));
 const signal=view.signals[0];
 const state=signalPhaseAt(signal,0);
 assert.ok(['green','amber','red'].includes(state));
 // The declared cycle repeats exactly; the phase never depends on wall clocks.
 assert.equal(signalPhaseAt(signal,signal.cycleS/3600),state);
 // A half-cycle offset flips the resolved phase.
 const shifted=signalPhaseAt({...signal,offsetS:signal.cycleS/2},0);
 assert.notEqual(shifted,state);
 assert.throws(()=>signalPhaseAt(signal,25));
});

/* ------------------------------------------------------- physics consumption */

test('the physics kernel consumes environment colliders and terrain',()=>{
 const document=generateEnvironment({kind:'test-track',seed:11});
 const input=environmentPhysicsInput(document);
 assert.equal(input.dropped.colliders,0);
 const world=createWorld();
 const field=createHeightfield(input.heightfield);
 world.setHeightfield(field);
 const terrain=document.terrain;
 const probe=heightfieldSample(field,0,0);
 assert.ok(Math.abs(probe.height-sampleElevationM(terrain,0,0))<1e-3,'kernel ground matches the terrain sample');
 assert.equal(input.colliders.length,document.obstacles.length);
 assert.ok(input.colliders.length>0);
 for(const collider of input.colliders){
  world.addStaticCollider(createStaticBox({id:collider.id,min:collider.min,max:collider.max}));
 }
 // A sphere dropped onto the first obstacle box rests on it.
 const first=input.colliders[0];
 const top=first.max[1];
 const body=createBody({id:'drop',shape:{kind:'sphere',radiusM:.5},mass:120,
  position:[(first.min[0]+first.max[0])/2,top+2.5,(first.min[2]+first.max[2])/2]});
 world.addBody(body);
 for(let i=0;i<400;i++)world.step(10);
 const resting=world.state().bodies.find(entry=>entry.id==='drop');
 assert.ok(resting.position[1]>top&&resting.position[1]<top+1.2,'sphere rests on the obstacle box, y='+resting.position[1]);
 assert.ok(Math.abs(resting.velocity[1])<.5,'the dropped sphere settles');
});

test('out-of-window terrain is refused, never clamped',()=>{
 const mountain=generateEnvironment({kind:'mountain',seed:11});
 assert.throws(()=>environmentPhysicsInput(mountain),/physics-kernel heightfield window/);
});

test('pedestrian areas become kernel triggers with honest containment',()=>{
 const document=urban();
 const input=environmentPhysicsInput(document);
 assert.equal(input.dropped.triggers,0);
 assert.ok(input.triggers.length>0);
 const trigger=input.triggers[0];
 const area=document.pedestrianAreas.find(entry=>entry.id+'-trigger'===trigger.id);
 assert.ok(area);
 const inside=[area.rect.xM+area.rect.widthM/2,1,area.rect.zM+area.rect.depthM/2];
 assert.ok(triggerContains(trigger,inside));
 assert.ok(!triggerContains(trigger,[area.rect.xM+area.rect.widthM+50,1,area.rect.zM+50]));
});

/* ------------------------------------------- simulation-side queries */

test('lane association resolves the nearest admitted lane',()=>{
 const document=urban();
 const view=buildEnvironmentView(document,null);
 const lane=view.lanes[0].lanes[0];
 const point=lane.points[lane.points.length-1];
 const association=laneAssociation(view.lanes,{xM:point.xM,zM:point.zM});
 assert.equal(association.roadId,view.lanes[0].roadId);
 assert.equal(association.laneIndex,lane.laneIndex);
 assert.ok(association.distanceM<1e-6);
 assert.ok(association.widthM>0);
 assert.throws(()=>laneAssociation(view.lanes,{xM:Number.NaN,zM:0}));
});

test('pedestrian area queries serve scenario consumption',()=>{
 const document=urban();
 const area=document.pedestrianAreas[0];
 const hit=pedestrianAreaAt(document.pedestrianAreas,{xM:area.rect.xM+1,zM:area.rect.zM+1});
 assert.equal(hit.id,area.id);
 assert.equal(pedestrianAreaAt(document.pedestrianAreas,{xM:area.rect.xM+area.rect.widthM+5,zM:area.rect.zM}),null);
});

/* ------------------------------------------------- friction -> tyre model */

test('road-surface friction feeds the tyre model under conditions',()=>{
 const document=urban();
 const roadId=document.roads[0].id;
 const dry=environmentFriction({document,roadId});
 assert.equal(dry.surfaceState,'dry');
 assert.deepEqual([...dry.band],[.8,1.0]);
 assert.equal(dry.effectiveMu,.9);
 // Rain: the wet-asphalt state band takes over.
 const rain=environmentFriction({document,roadId,conditions:createConditionState({weather:'rain',temperatureC:6,precipitationMmPerH:10})});
 assert.equal(rain.surfaceState,'wet');
 assert.ok(rain.effectiveMu>=.5&&rain.effectiveMu<=.7);
 // Ice: the ice band.
 const ice=environmentFriction({document,roadId,conditions:createConditionState({weather:'rain',temperatureC:-3,precipitationMmPerH:2})});
 assert.equal(ice.surfaceState,'ice');
 assert.ok(ice.effectiveMu>=.05&&ice.effectiveMu<=.15);
 // The published tyre model consumes the friction honestly.
 const force=magicFormulaForce({friction:dry.effectiveMu,verticalLoadN:4000,slip:.1});
 assert.ok(Math.abs(force)<=dry.effectiveMu*4000);
 assert.ok(force>0);
 const icy=magicFormulaForce({friction:ice.effectiveMu,verticalLoadN:4000,slip:.1});
 assert.ok(Math.abs(icy)<Math.abs(force),'ice grip is lower than dry grip');
 assert.throws(()=>environmentFriction({document,roadId:'nope'}));
});

/* --------------------------------------------- project persistence (S12-18) */

test('custom environments persist with the portable project',()=>{
 const project=createProject({name:'W1 environment project'});
 assert.equal(project.environment,null,'projects default to environment-free');
 const custom=customEnvironmentSource({name:'Imported circuit',seed:9,
  roads:[{id:'road-1',waypoints:[{xM:-200,zM:0},{xM:0,zM:120},{xM:200,zM:0}],laneCount:2,laneWidthM:3.5,speedLimitKph:60,surface:'dry-asphalt'}]});
 project.environment=custom;
 const text=serializeProject(project);
 const restored=parseProject(text);
 assert.equal(environmentDigest(restored.environment),environmentDigest(custom));
 assert.equal(restored.environment.kind,'custom');
 assert.equal(restored.environment.roads.length,1);
 // The restored environment feeds the same live consumers.
 const view=buildEnvironmentView(restored.environment,null);
 assert.equal(view.kind,'custom');
 const association=laneAssociation(view.lanes,{xM:0,zM:120});
 assert.equal(association.roadId,'road-1');
 // A malformed environment is refused, not silently dropped.
 const broken=JSON.parse(text);
 broken.environment.kind='not-a-kind';
 assert.throws(()=>parseProject(JSON.stringify(broken)),/environment/);
});

/* ------------------------------------------------ renderer (NullEngine) */

// Headless DOM stubs mirror tests/w1-renderer-integration-nullengine.test.mjs:
// Babylon's DynamicTexture and the renderer's visibility handling touch
// OffscreenCanvas/document; these stubs keep construction honest headlessly.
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

const canvasStub=()=>({isConnected:true,clientWidth:960,clientHeight:600,width:960,height:600,style:{},
 addEventListener(){},removeEventListener(){},focus(){},setPointerCapture(){},releasePointerCapture(){},
 getBoundingClientRect:()=>({left:0,top:0,width:960,height:600}),ownerDocument:documentStub,
 getContext:()=>new StubContext()});

const withRenderer=async(options,fn)=>{
 const {makeRenderer}=await import('../lab/renderer.mjs');
 const renderer=await makeRenderer(canvasStub(),()=>{},()=>{},
  {authoredGeometry:true,engineFactory:(c,namespace)=>new namespace.NullEngine(),...options});
 try{return await fn(renderer);}finally{renderer.dispose();}
};

test('the live renderer consumes a generated environment world',async()=>{
 const document=urban();
 const conditions=createConditionState({timeH:22,weather:'fog',precipitationMmPerH:5,temperatureC:2});
 await withRenderer({environmentWorld:{document,conditions}},renderer=>{
  const report=renderer.stats().environmentWorld;
  assert.ok(report,'the renderer reports the consumed environment world');
  assert.equal(report.kind,'urban');
  assert.equal(report.digest,environmentDigest(document));
  assert.ok(report.meshes>0);
  assert.ok(report.triangles>0);
  assert.ok(report.features.rendered>0);
  assert.equal(report.features.dropped,0);
  assert.ok(report.signals.count>0);
  assert.equal(report.conditions.weather,'fog');
  assert.equal(report.conditions.dayPhase,'astronomical-twilight');
  assert.equal(report.conditions.fogEnabled,true);
  assert.ok(report.scale>0&&report.scale<1,'the world is scaled onto the bounded studio stage');
  assert.match(report.interpretation,/simulated/);
  // The report is a copy: mutating it cannot corrupt renderer state.
  report.kind='tampered';
  assert.equal(renderer.environmentWorldReport().kind,'urban');
 });
});

test('setEnvironmentWorld swaps environments and refuses invalid documents',async()=>{
 const rural=generateEnvironment({kind:'rural',seed:12});
 const urbanDoc=urban();
 await withRenderer({environmentWorld:{document:urbanDoc,conditions:null}},renderer=>{
  assert.equal(renderer.environmentWorldReport().kind,'urban');
  const report=renderer.setEnvironmentWorld(rural,createConditionState({timeH:12,weather:'clear'}));
  assert.equal(report.kind,'rural');
  assert.equal(renderer.environmentWorldReport().kind,'rural');
  assert.equal(renderer.environmentWorldReport().conditions.weather,'clear');
  // A rejected environment keeps the previous world intact. Validation runs
  // before the previous world is disposed, so the raw refusal surfaces.
  assert.throws(()=>renderer.setEnvironmentWorld({kind:'nope'},null),/Unsupported environment schema|must be one of|failed/i);
  assert.equal(renderer.environmentWorldReport().kind,'rural');
 });
});

test('condition lighting reaches the scene: night dims, fog fogs',async()=>{
 const document=urban();
 await withRenderer({environmentWorld:{document,conditions:createConditionState({timeH:13,weather:'clear'})}},async renderer=>{
  const day=renderer.environmentWorldReport();
  assert.equal(day.conditions.lightingIntensity,1);
  const night=renderer.setEnvironmentWorld(document,createConditionState({timeH:1,weather:'clear'}));
  assert.equal(night.conditions.dayPhase,'night');
  assert.ok(night.conditions.lightingIntensity<.05);
  const fog=renderer.setEnvironmentWorld(document,createConditionState({timeH:10,weather:'fog',precipitationMmPerH:0}));
  assert.equal(fog.conditions.fogEnabled,true);
  assert.ok(fog.conditions.visibilityM>=100&&fog.conditions.visibilityM<=500);
 });
});