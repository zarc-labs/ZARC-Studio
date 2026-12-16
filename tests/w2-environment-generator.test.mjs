import test from 'node:test';
import assert from 'node:assert/strict';
import {
 ENVIRONMENT_KINDS,ENVIRONMENT_DOCUMENT_SCHEMA,ENVIRONMENT_PRESETS,
 generateEnvironment,validateEnvironmentDocument,environmentDigest,
 createTerrain,admitHeightmap,sampleElevationM,terrainGradePercent,terrainMeshData,
 roadLaneGeometry,roadMeshData,
 createGeoAnchor,geoToLocal,localToGeo,
 createWorldCoordinates,
 customEnvironmentSource,admitCustomEnvironment,
 MAX_WORLD_HALF_EXTENT_M
} from '../lab/environment-generator.mjs';

const generatedKinds=ENVIRONMENT_KINDS.filter(kind=>kind!=='custom');

test('every admitted environment kind generates a validated, deterministic document',()=>{
 assert.equal(ENVIRONMENT_KINDS.length,18);
 for(const kind of generatedKinds){
  const a=generateEnvironment({kind,seed:42});
  const b=generateEnvironment({kind,seed:42});
  assert.equal(a.schema,ENVIRONMENT_DOCUMENT_SCHEMA,kind);
  assert.equal(a.kind,kind);
  assert.ok(a.roads.length>=1,kind+' has roads');
  assert.equal(JSON.stringify(a),JSON.stringify(b),kind+' is byte-reproducible for one seed');
  validateEnvironmentDocument(a);
 }
 const urban=generateEnvironment({kind:'urban',seed:1});
 const other=generateEnvironment({kind:'urban',seed:2});
 assert.notEqual(environmentDigest(urban),environmentDigest(other));
});

test('generated environments carry the full mission §12 feature vocabulary',()=>{
 const urban=generateEnvironment({kind:'urban',seed:5});
 assert.ok(urban.signals.length>0,'urban has traffic signals');
 assert.ok(urban.buildings.length>0,'urban has buildings');
 assert.ok(urban.furniture.some(f=>f.kind==='streetlight'),'urban has streetlights');
 assert.ok(urban.pedestrianAreas.length>0,'urban has pedestrian areas');
 assert.ok(urban.lanes.every(entry=>entry.lanes.length>0),'lane geometry covers roads');
 assert.ok(urban.surfaceProperties.roadSurfaces.every(entry=>Array.isArray(entry.muBand)),'surface properties carry mu bands');
 const intersection=generateEnvironment({kind:'intersection',seed:5});
 assert.ok(intersection.signals.some(s=>s.phases.length===3),'signals carry phase plans');
 assert.ok(intersection.roads.some(r=>r.markings.crosswalks.length>0),'intersection has crosswalks');
 const mountain=generateEnvironment({kind:'mountain',seed:5});
 assert.ok(mountain.signs.some(s=>s.type==='warning-curve'),'mountain has curve warnings');
 assert.ok(mountain.furniture.some(f=>f.kind==='guardrail'),'mountain has guardrails');
 const tunnel=generateEnvironment({kind:'tunnel',seed:5});
 assert.ok(tunnel.structures.tunnel,'tunnel structure declared');
 assert.equal(tunnel.buildings.filter(b=>b.use==='portal').length,2);
 const bridge=generateEnvironment({kind:'bridge',seed:5});
 assert.ok(bridge.structures.bridge,'bridge structure declared');
 assert.ok(bridge.furniture.some(f=>f.kind==='pier'));
 const charging=generateEnvironment({kind:'charging-station',seed:5});
 assert.ok(charging.furniture.some(f=>f.kind==='charging-post'),'charging station has charging posts');
 const offRoad=generateEnvironment({kind:'off-road',seed:5});
 assert.ok(offRoad.obstacles.length>0,'off-road has obstacles');
 assert.ok(offRoad.terrain.material==='dirt','off-road terrain is dirt');
 assert.ok(offRoad.roads.some(r=>r.surface==='gravel'),'off-road track uses gravel surface');
});

test('environment validation rejects malformed documents',()=>{
 const valid=generateEnvironment({kind:'residential',seed:3});
 assert.throws(()=>validateEnvironmentDocument({...valid,schema:'zarc-studio.environment-document/2'}),/schema/);
 assert.throws(()=>validateEnvironmentDocument({...valid,kind:'space-station'}),/kind/);
 assert.throws(()=>validateEnvironmentDocument({...valid,roads:[]}),/road/);
 assert.throws(()=>validateEnvironmentDocument({...valid,lanes:[]}),/ane/);
 const duplicate=JSON.parse(JSON.stringify(valid));
 duplicate.buildings.push({...duplicate.buildings[0]});
 assert.throws(()=>validateEnvironmentDocument(duplicate),/Duplicate/);
 const outOfWorld=JSON.parse(JSON.stringify(valid));
 outOfWorld.vegetation.push({id:'v-far',kind:'tree',position:{xM:valid.world.halfExtentM+10,zM:0},headingDeg:0,heightM:5,sizeM:null});
 assert.throws(()=>validateEnvironmentDocument(outOfWorld),/outside the world extent/);
 assert.throws(()=>generateEnvironment({kind:'not-a-kind'}),/kind/);
 assert.throws(()=>generateEnvironment({kind:'urban',seed:-1}),/Seed/);
});

test('terrain generation is deterministic, bounded and sampleable',()=>{
 const a=createTerrain({rows:16,cols:16,cellSizeM:10,procedural:{seed:9,amplitudeM:30,wavelengthM:60}});
 const b=createTerrain({rows:16,cols:16,cellSizeM:10,procedural:{seed:9,amplitudeM:30,wavelengthM:60}});
 assert.deepEqual(a.elevations,b.elevations);
 assert.equal(a.elevations.length,256);
 assert.ok(a.elevations.every(v=>Math.abs(v)<=30.001));
 assert.throws(()=>createTerrain({rows:1,cols:16,cellSizeM:10,procedural:{seed:1,amplitudeM:1,wavelengthM:10}}),/rows/);
 assert.throws(()=>createTerrain({rows:16,cols:16,cellSizeM:10,procedural:{seed:1,amplitudeM:1,wavelengthM:10},elevations:new Array(256).fill(0)}),/either/);
 const flat=createTerrain({rows:4,cols:4,cellSizeM:5,elevations:new Array(16).fill(7.5)});
 assert.equal(sampleElevationM(flat,0,0),7.5);
 assert.equal(sampleElevationM(flat,7.5,7.5),7.5);
 const ramp=createTerrain({rows:4,cols:4,cellSizeM:5,elevations:[0,0,0,0, 1,1,1,1, 2,2,2,2, 3,3,3,3]});
 assert.equal(sampleElevationM(ramp,0,5),1);
 const grade=terrainGradePercent(ramp,0,5);
 assert.ok(Math.abs(grade.gradePercentAlongZ-20)<0.01,'grade along z is 20%');
 assert.throws(()=>createTerrain({rows:4,cols:4,cellSizeM:5,elevations:[0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,9000]}),/elevation/);
});

test('imported heightmaps are admitted with strict bounds',()=>{
 const data=Array.from({length:64},(_,i)=>(i%7)*2);
 const terrain=admitHeightmap({data,rows:8,cols:8,cellSizeM:2});
 assert.equal(terrain.source.imported,true);
 assert.equal(terrain.elevations.length,64);
 assert.throws(()=>admitHeightmap({data:new Array(63).fill(0),rows:8,cols:8}),/rows\*cols/);
 assert.throws(()=>admitHeightmap({data:new Array(64).fill('x'),rows:8,cols:8}),/elevation/);
 assert.throws(()=>admitHeightmap({data:'nope',rows:8,cols:8}),/array/);
});

test('mesh data is Babylon-consumable and index-consistent',()=>{
 const terrain=createTerrain({rows:8,cols:8,cellSizeM:10,procedural:{seed:2,amplitudeM:10,wavelengthM:30}});
 const mesh=terrainMeshData(terrain);
 assert.equal(mesh.vertexCount,64);
 assert.equal(mesh.triangleCount,98);
 assert.equal(mesh.positions.length,64*3);
 assert.equal(mesh.normals.length,64*3);
 for(const index of mesh.indices)assert.ok(index>=0&&index<64);
 const custom=customEnvironmentSource({name:'M',roads:[{id:'r',waypoints:[{xM:-50,zM:0},{xM:50,zM:0},{xM:50,zM:50}],laneCount:2,laneWidthM:3,speedLimitKph:30,surface:'dry-asphalt'}]});
 const road=roadMeshData(custom.roads[0],custom.terrain);
 assert.equal(road.vertexCount,6);
 assert.equal(road.triangleCount,4);
 for(const index of road.indices)assert.ok(index>=0&&index<6);
});

test('lane geometry expands deterministically from road polylines',()=>{
 const environment=generateEnvironment({kind:'urban',seed:11});
 const entry=environment.lanes[0];
 const roadEntry=environment.roads[0];
 assert.equal(entry.lanes.length,roadEntry.laneCount);
 const again=roadLaneGeometry(roadEntry);
 assert.deepEqual(again,entry.lanes);
 for(const lane of entry.lanes){
  assert.equal(lane.points.length,roadEntry.waypoints.length);
  assert.equal(lane.surface,roadEntry.surface);
  assert.equal(lane.direction,'forward');
 }
});

test('geographic mapping round-trips within the admitted window',()=>{
 const anchor=createGeoAnchor({lat0:52.52,lon0:13.405});
 const local=geoToLocal(anchor,{lat:52.53,lon:13.42});
 assert.ok(local.northM>1000&&local.eastM>1000);
 const back=localToGeo(anchor,local);
 assert.ok(Math.abs(back.lat-52.53)<1e-5);
 assert.ok(Math.abs(back.lon-13.42)<1e-5);
 assert.throws(()=>createGeoAnchor({lat0:91,lon0:0}),/latitude/);
 assert.throws(()=>localToGeo(anchor,{eastM:MAX_WORLD_HALF_EXTENT_M+1,northM:0}),/East/);
 assert.throws(()=>geoToLocal(anchor,{lat:86,lon:0}),/Latitude/);
 const anchored=generateEnvironment({kind:'urban',seed:4,geoAnchor:{lat0:48.85,lon0:2.35}});
 assert.equal(anchored.world.geoAnchor.lat0,48.85);
});

test('large-world coordinate management tiles the bounded world',()=>{
 const world=createWorldCoordinates({tileSizeM:256,halfExtentM:1000});
 assert.deepEqual(world.tileFor(0,0),{tileX:Math.floor(1000/256),tileZ:Math.floor(1000/256)});
 assert.equal(world.tileFor(1001,0),null);
 assert.deepEqual(world.tileCentre(3,4).eastM,-1000+3.5*256);
 assert.throws(()=>createWorldCoordinates({tileSizeM:8,halfExtentM:1000}),/Tile size/);
 assert.throws(()=>createWorldCoordinates({tileSizeM:256,halfExtentM:100000}),/half extent/);
 assert.throws(()=>world.tileFor(Number.NaN,0),/finite/);
 assert.throws(()=>world.contains(Number.POSITIVE_INFINITY,0),/finite/);
});

test('custom imported environments are admitted through the same validation',()=>{
 const source=customEnvironmentSource({
  name:'Imported depot',
  roads:[{id:'depot-main',waypoints:[{xM:-120,zM:0},{xM:120,zM:0}],laneCount:2,laneWidthM:3.4,speedLimitKph:20,surface:'dry-asphalt',markings:{centerLine:'solid',laneDividers:true}}],
  buildings:[{id:'depot-hall',use:'warehouse',footprint:[{xM:-40,zM:40},{xM:40,zM:40},{xM:40,zM:120},{xM:-40,zM:120}],heightM:14,floors:2}],
  obstacles:[{id:'cone-1',kind:'cone',position:{xM:10,zM:20},headingDeg:0,sizeM:{widthM:0.4,heightM:0.6,depthM:0.4}}]
 });
 assert.equal(source.kind,'custom');
 const admitted=admitCustomEnvironment(source);
 assert.equal(admitted.buildings.length,1);
 const generated=generateEnvironment({kind:'custom',seed:7,custom:source});
 assert.equal(generated.name,'Imported depot');
 assert.equal(JSON.stringify(generated),JSON.stringify(source));
 assert.throws(()=>generateEnvironment({kind:'custom',seed:7}),/custom document/);
 assert.throws(()=>generateEnvironment({kind:'custom',seed:7,custom:{...source,kind:'urban'}}),/kind/);
 assert.throws(()=>customEnvironmentSource({name:'X',roads:[{id:'r',waypoints:[{xM:0,zM:0}],laneCount:2,laneWidthM:3,speedLimitKph:20,surface:'dry-asphalt'}]}),/waypoints/);
});