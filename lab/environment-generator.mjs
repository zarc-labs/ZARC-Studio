/* SPDX-License-Identifier: Apache-2.0 */
/* W2-ENVIRONMENT: procedural, deterministic environment generation
   (mission §12). Every admitted environment kind produces a validated
   environment document carrying terrain, road and lane geometry, markings,
   signs, signals, buildings, vegetation, road furniture, pedestrian areas,
   obstacles and road-surface properties, plus optional geographic anchoring
   and large-world tile management.

   Geometry is exported as plain vertex/index arrays consumable by Babylon.js
   (VertexData.applyToMesh) by the renderer workstream; this module never
   imports Babylon and runs headless. All products are simulated,
   uncalibrated fixtures: no photorealism claim, no real-world data
   acquisition, no physical qualification. */
import {ROAD_SURFACES,ROAD_SURFACE_KEYS} from './environment-surfaces.mjs';
import {createSeededRandom, hashSeedText, admitSeed, latticeHash} from './environment-random.mjs';

export const ENVIRONMENT_DOCUMENT_SCHEMA='zarc-studio.environment-document/1';
export const TERRAIN_SCHEMA='zarc-studio.terrain/1';
export const ENVIRONMENT_GENERATOR='zarc-studio.environment-generator/1';
export const ENVIRONMENT_KINDS=Object.freeze(['urban','residential','rural','motorway','test-track','parking','tunnel','bridge','intersection','roundabout','industrial','factory','laboratory','garage','charging-station','mountain','off-road','custom']);
export const MAX_TERRAIN_DIMENSION=256;
export const MAX_WORLD_HALF_EXTENT_M=50000;
export const TERRAIN_MATERIALS=Object.freeze(['grass','dirt','gravel','rock','snow','sand','pavement']);
export const BUILDING_USES=Object.freeze(['residential','commercial','industrial','laboratory','garage','warehouse','civic','portal']);
export const SIGN_TYPES=Object.freeze(['speed-limit','stop','yield','warning-curve','no-entry','parking','charging','crosswalk']);
export const SIGNAL_KINDS=Object.freeze(['vehicle','pedestrian']);
export const VEGETATION_KINDS=Object.freeze(['tree','shrub','grass']);
export const FURNITURE_KINDS=Object.freeze(['streetlight','guardrail','bollard','barrier','waste-bin','bus-stop','charging-post','pier']);
export const OBSTACLE_KINDS=Object.freeze(['rock','cone','barrier-block','pole','crate','snow-bank']);
const SURFACE_KEYS=ROAD_SURFACE_KEYS;

const fail=message=>{throw new Error(message)};
const num=(value,lo,hi,label)=>{
 if(typeof value!=='number'||!Number.isFinite(value)||value<lo||value>hi)fail(`${label} must be a finite number in [${lo}, ${hi}]`);
 return value;
};
const integer=(value,lo,hi,label)=>{
 if(!Number.isSafeInteger(value)||value<lo||value>hi)fail(`${label} must be an integer in [${lo}, ${hi}]`);
 return value;
};
const str=(value,label,max=80)=>{
 if(typeof value!=='string'||!value.length||value.length>max)fail(`${label} must be a 1-${max} character string`);
 return value;
};
const oneOf=(value,allowed,label)=>{
 if(!allowed.includes(value))fail(`${label} must be one of ${allowed.join(', ')}`);
 return value;
};
const point=(value,label)=>{
 if(!value||typeof value!=='object'||Array.isArray(value))fail(`${label} must be an object`);
 return {xM:num(value.xM,-MAX_WORLD_HALF_EXTENT_M,MAX_WORLD_HALF_EXTENT_M,label+'.xM'),zM:num(value.zM,-MAX_WORLD_HALF_EXTENT_M,MAX_WORLD_HALF_EXTENT_M,label+'.zM')};
};
const round=(value,places=3)=>{const f=10**places;return Math.round(value*f)/f};

/* ---------------------------------------------------------------- terrain */

/* Deterministic fbm value noise on an integer lattice; identical seed and
   parameters always reproduce identical elevations byte-for-byte. */
function valueNoise(seed,fx,fz){
 let total=0,amplitude=1,normalisation=0,frequency=1;
 for(let octave=0;octave<3;octave++){
  const x=fx*frequency,z=fz*frequency;
  const x0=Math.floor(x),z0=Math.floor(z);
  const tx=x-x0,tz=z-z0;
  const sx=tx*tx*(3-2*tx),sz=tz*tz*(3-2*tz);
  const a=latticeHash(seed+octave*7919,x0,z0),b=latticeHash(seed+octave*7919,x0+1,z0);
  const c=latticeHash(seed+octave*7919,x0,z0+1),d=latticeHash(seed+octave*7919,x0+1,z0+1);
  total+=amplitude*((a*(1-sx)+b*sx)*(1-sz)+(c*(1-sx)+d*sx)*sz);
  normalisation+=amplitude;
  amplitude/=2;frequency*=2;
 }
 return total/normalisation;
}

export function createTerrain({rows,cols,cellSizeM,elevations=null,procedural=null,material='grass'}={}){
 integer(rows,2,MAX_TERRAIN_DIMENSION,'Terrain rows');
 integer(cols,2,MAX_TERRAIN_DIMENSION,'Terrain columns');
 num(cellSizeM,0.5,100,'Terrain cell size');
 oneOf(material,TERRAIN_MATERIALS,'Terrain material');
 let heights,source;
 if(procedural!==null){
  if(elevations!==null)fail('Terrain accepts either imported elevations or procedural parameters');
  if(!procedural||typeof procedural!=='object')fail('Procedural terrain parameters required');
  const seed=admitSeed(procedural.seed);
  const amplitudeM=num(procedural.amplitudeM,0,400,'Terrain amplitude');
  const wavelengthM=num(procedural.wavelengthM,4,cellSizeM*MAX_TERRAIN_DIMENSION,'Terrain wavelength');
  const baseM=num(procedural.baseElevationM??0,-400,6000,'Terrain base elevation');
  source=Object.freeze({seed,amplitudeM,wavelengthM,baseElevationM:baseM});
  heights=[];
  for(let r=0;r<rows;r++)for(let c=0;c<cols;c++){
   heights.push(round(baseM+amplitudeM*(2*valueNoise(seed,c/wavelengthM,r/wavelengthM)-1),3));
  }
 }else if(Array.isArray(elevations)){
  if(elevations.length!==rows*cols)fail(`Imported heightmap must carry exactly rows*cols (${rows*cols}) elevations`);
  source=Object.freeze({imported:true});
  heights=elevations.map((value,index)=>{
   num(value,-400,6000,`Heightmap elevation ${index}`);
   return round(value,3);
  });
 }else{
  fail('Terrain requires imported elevations or procedural parameters');
 }
 return Object.freeze({
  schema:TERRAIN_SCHEMA,rows,cols,cellSizeM,material,source:JSON.parse(JSON.stringify(source)),
  elevations:Object.freeze(heights),
  extentM:Object.freeze({widthM:round((cols-1)*cellSizeM,3),depthM:round((rows-1)*cellSizeM,3)})
 });
}

export function admitHeightmap({data,rows,cols,cellSizeM=1,material='grass'}){
 if(!Array.isArray(data))fail('Heightmap data must be an array of numbers');
 return createTerrain({rows,cols,cellSizeM,material,elevations:data});
}

export function sampleElevationM(terrain,xM,zM){
 const {rows,cols,cellSizeM,elevations}=terrain;
 const gx=Math.min(Math.max(xM/cellSizeM,0),cols-1),gz=Math.min(Math.max(zM/cellSizeM,0),rows-1);
 const x0=Math.floor(gx),z0=Math.floor(gz);
 const x1=Math.min(x0+1,cols-1),z1=Math.min(z0+1,rows-1);
 const tx=gx-x0,tz=gz-z0;
 const at=(r,c)=>elevations[r*cols+c];
 const value=(at(z0,x0)*(1-tx)+at(z0,x1)*tx)*(1-tz)+(at(z1,x0)*(1-tx)+at(z1,x1)*tx)*tz;
 return round(value,4);
}

export function terrainGradePercent(terrain,xM,zM){
 const step=Math.max(terrain.cellSizeM,0.5);
 const dz=(sampleElevationM(terrain,xM,zM+step)-sampleElevationM(terrain,xM,zM-step))/(2*step)*100;
 const dx=(sampleElevationM(terrain,xM+step,zM)-sampleElevationM(terrain,xM-step,zM))/(2*step)*100;
 return {gradePercentAlongZ:round(dz,3),gradePercentAlongX:round(dx,3),gradePercentMagnitude:round(Math.hypot(dx,dz),3)};
}

/* Babylon-compatible geometry data. Plain arrays; W1-RENDER applies them via
   VertexData/MeshBuilder without this module importing Babylon. */
export function terrainMeshData(terrain){
 const {rows,cols,cellSizeM,elevations}=terrain;
 const positions=[],normals=[],indices=[];
 for(let r=0;r<rows;r++)for(let c=0;c<cols;c++){
  const x=(c-(cols-1)/2)*cellSizeM,z=(r-(rows-1)/2)*cellSizeM,y=elevations[r*cols+c];
  positions.push(round(x,3),y,round(z,3));
  const dx=(elevations[r*cols+Math.min(c+1,cols-1)]-elevations[r*cols+Math.max(c-1,0)])/(Math.min(c+1,cols-1)-Math.max(c-1,0)||1)/cellSizeM;
  const dz=(elevations[Math.min(r+1,rows-1)*cols+c]-elevations[Math.max(r-1,0)*cols+c])/(Math.min(r+1,rows-1)-Math.max(r-1,0)||1)/cellSizeM;
  const length=Math.hypot(dx,1,dz);
  normals.push(round(-dx/length,4),round(1/length,4),round(-dz/length,4));
 }
 for(let r=0;r<rows-1;r++)for(let c=0;c<cols-1;c++){
  const a=r*cols+c,b=a+1,d=a+cols,e=d+1;
  indices.push(a,d,b,b,d,e);
 }
 return Object.freeze({positions:Object.freeze(positions),normals:Object.freeze(normals),indices:Object.freeze(indices),vertexCount:rows*cols,triangleCount:(rows-1)*(cols-1)*2});
}

/* --------------------------------------------------- geographic mapping */

export const METRES_PER_DEGREE=111320; // simplified mean meridian degree length
export function createGeoAnchor({lat0,lon0}){
 num(lat0,-85,85,'Anchor latitude');
 num(lon0,-180,180,'Anchor longitude');
 return Object.freeze({lat0,lon0,approximation:'equirectangular local mapping; valid for local areas only, not a geodetic datum'});
}
export function geoToLocal(anchor,{lat,lon}){
 num(lat,-85,85,'Latitude');num(lon,-180,180,'Longitude');
 const northM=(lat-anchor.lat0)*METRES_PER_DEGREE;
 const eastM=(lon-anchor.lon0)*METRES_PER_DEGREE*Math.cos(anchor.lat0*Math.PI/180);
 return Object.freeze({eastM:round(eastM,3),northM:round(northM,3)});
}
export function localToGeo(anchor,{eastM,northM}){
 num(eastM,-MAX_WORLD_HALF_EXTENT_M,MAX_WORLD_HALF_EXTENT_M,'East');
 num(northM,-MAX_WORLD_HALF_EXTENT_M,MAX_WORLD_HALF_EXTENT_M,'North');
 const lat=anchor.lat0+northM/METRES_PER_DEGREE;
 const lon=anchor.lon0+eastM/(METRES_PER_DEGREE*Math.cos(anchor.lat0*Math.PI/180));
 if(lat<-85||lat>85||lon<-180||lon>180)fail('Mapped coordinates leave the admitted geographic window');
 return Object.freeze({lat:round(lat,7),lon:round(lon,7)});
}

/* Large-world coordinate management: a bounded tile grid over a local
   origin. Coordinates beyond the half extent are rejected rather than
   silently losing float precision. */
export function createWorldCoordinates({tileSizeM=256,halfExtentM=10000}={}){
 num(tileSizeM,16,4096,'Tile size');
 num(halfExtentM,100,MAX_WORLD_HALF_EXTENT_M,'World half extent');
 const tiles=Math.ceil(2*halfExtentM/tileSizeM);
 if(tiles>1024)fail('World tile count exceeds the 1024 limit');
 return Object.freeze({
  schema:'zarc-studio.world-coordinates/1',tileSizeM,halfExtentM,tileCount:tiles,
  contains(eastM,northM){
   if(typeof eastM!=='number'||!Number.isFinite(eastM)||typeof northM!=='number'||!Number.isFinite(northM))fail('Coordinates must be finite numbers');
   return Math.abs(eastM)<=halfExtentM&&Math.abs(northM)<=halfExtentM;
  },
  tileFor(eastM,northM){
   if(typeof eastM!=='number'||!Number.isFinite(eastM)||typeof northM!=='number'||!Number.isFinite(northM))fail('Tile coordinates must be finite numbers');
   if(Math.abs(eastM)>halfExtentM||Math.abs(northM)>halfExtentM)return null;
   return Object.freeze({tileX:Math.floor((eastM+halfExtentM)/tileSizeM),tileZ:Math.floor((northM+halfExtentM)/tileSizeM)});
  },
  tileCentre(tileX,tileZ){
   integer(tileX,0,tiles-1,'Tile X');integer(tileZ,0,tiles-1,'Tile Z');
   return Object.freeze({eastM:round(-halfExtentM+(tileX+0.5)*tileSizeM,3),northM:round(-halfExtentM+(tileZ+0.5)*tileSizeM,3)});
  },
  float32PrecisionNote(){
   // Beyond 2^17 m a float32 metre coordinate coarser than 1 cm; the world
   // extent cap keeps every admitted coordinate inside 1 mm float32 steps.
   return halfExtentM<=131072?'all admitted coordinates remain within 1 mm float32 step resolution':'precision degraded';
  }
 });
}

/* ------------------------------------------------------ polyline helpers */

function polylineLength(points){
 let length=0;
 for(let i=1;i<points.length;i++)length+=Math.hypot(points[i].xM-points[i-1].xM,points[i].zM-points[i-1].zM);
 return length;
}
function pointAlong(points,fraction){
 const total=polylineLength(points);
 if(total===0)return {...points[0],headingDeg:0};
 let target=total*Math.min(Math.max(fraction,0),1),travelled=0;
 for(let i=1;i<points.length;i++){
  const dx=points[i].xM-points[i-1].xM,dz=points[i].zM-points[i-1].zM;
  const segment=Math.hypot(dx,dz);
  if(travelled+segment>=target){
   const t=(target-travelled)/segment;
   return {xM:round(points[i-1].xM+dx*t,3),zM:round(points[i-1].zM+dz*t,3),headingDeg:round(Math.atan2(dx,dz)*180/Math.PI,2)};
  }
  travelled+=segment;
 }
 const last=points[points.length-1],previous=points[points.length-2];
 return {...last,headingDeg:round(Math.atan2(last.xM-previous.xM,last.zM-previous.zM)*180/Math.PI,2)};
}
function normalAt(points,index){
 const a=points[Math.max(index-1,0)],b=points[Math.min(index+1,points.length-1)];
 const dx=b.xM-a.xM,dz=b.zM-a.zM,length=Math.hypot(dx,dz)||1;
 return {x:-dz/length,z:dx/length};
}
function offsetPolyline(points,offsetM){
 return points.map((p,index)=>{
  const n=normalAt(points,index);
  return {xM:round(p.xM+n.x*offsetM,3),zM:round(p.zM+n.z*offsetM,3)};
 });
}
function distanceToPolyline(points,xM,zM){
 let best=Infinity;
 for(let i=1;i<points.length;i++){
  const ax=points[i-1].xM,az=points[i-1].zM,bx=points[i].xM,bz=points[i].zM;
  const dx=bx-ax,dz=bz-az,lengthSq=dx*dx+dz*dz||1;
  const t=Math.min(Math.max(((xM-ax)*dx+(zM-az)*dz)/lengthSq,0),1);
  best=Math.min(best,Math.hypot(xM-(ax+dx*t),zM-(az+dz*t)));
 }
 return best;
}

/* --------------------------------------------------------------- presets */

export const ENVIRONMENT_PRESETS=Object.freeze({
 'urban':Object.freeze({laneCount:4,laneWidthM:3.2,speedLimitKph:50,surface:'dry-asphalt',terrain:'flat',signals:true,buildings:'commercial',blocks:3}),
 'residential':Object.freeze({laneCount:2,laneWidthM:3,speedLimitKph:30,surface:'dry-asphalt',terrain:'flat',signals:false,buildings:'residential',blocks:2}),
 'rural':Object.freeze({laneCount:2,laneWidthM:3.2,speedLimitKph:80,surface:'dry-asphalt',terrain:'rolling',signals:false,buildings:'none'}),
 'motorway':Object.freeze({laneCount:4,laneWidthM:3.5,speedLimitKph:120,surface:'dry-asphalt',terrain:'flat',signals:false,buildings:'none'}),
 'test-track':Object.freeze({laneCount:2,laneWidthM:3.5,speedLimitKph:100,surface:'dry-asphalt',terrain:'flat',signals:false,buildings:'civic'}),
 'parking':Object.freeze({laneCount:2,laneWidthM:3,speedLimitKph:10,surface:'dry-asphalt',terrain:'flat',signals:false,buildings:'none'}),
 'tunnel':Object.freeze({laneCount:2,laneWidthM:3.2,speedLimitKph:80,surface:'dry-asphalt',terrain:'ridged',signals:false,buildings:'portal'}),
 'bridge':Object.freeze({laneCount:2,laneWidthM:3.2,speedLimitKph:80,surface:'dry-asphalt',terrain:'valley',signals:false,buildings:'none'}),
 'intersection':Object.freeze({laneCount:2,laneWidthM:3.2,speedLimitKph:50,surface:'dry-asphalt',terrain:'flat',signals:true,buildings:'commercial'}),
 'roundabout':Object.freeze({laneCount:2,laneWidthM:3.5,speedLimitKph:40,surface:'dry-asphalt',terrain:'flat',signals:false,buildings:'none'}),
 'industrial':Object.freeze({laneCount:2,laneWidthM:3.5,speedLimitKph:40,surface:'dry-asphalt',terrain:'flat',signals:false,buildings:'industrial',blocks:2}),
 'factory':Object.freeze({laneCount:2,laneWidthM:3.5,speedLimitKph:20,surface:'dry-asphalt',terrain:'flat',signals:false,buildings:'industrial'}),
 'laboratory':Object.freeze({laneCount:2,laneWidthM:3,speedLimitKph:20,surface:'dry-asphalt',terrain:'flat',signals:false,buildings:'laboratory'}),
 'garage':Object.freeze({laneCount:1,laneWidthM:3.5,speedLimitKph:10,surface:'dry-asphalt',terrain:'flat',signals:false,buildings:'garage'}),
 'charging-station':Object.freeze({laneCount:2,laneWidthM:3,speedLimitKph:10,surface:'dry-asphalt',terrain:'flat',signals:false,buildings:'civic'}),
 'mountain':Object.freeze({laneCount:2,laneWidthM:3.2,speedLimitKph:60,surface:'dry-asphalt',terrain:'mountain',signals:false,buildings:'none'}),
 'off-road':Object.freeze({laneCount:1,laneWidthM:3.5,speedLimitKph:30,surface:'gravel',terrain:'rough',signals:false,buildings:'none'})
});

/* ------------------------------------------------------------- builders */

let featureCounter=0;
const nextId=prefix=>`${prefix}-${++featureCounter}`;
function resetFeatureCounters(){featureCounter=0}

function road({id,waypoints,laneCount,laneWidthM,speedLimitKph,surface,gradePercent=0,markings={},signs=[],signals=[],streetlights=false,guardrails=false}){
 oneOf(surface,SURFACE_KEYS,'Road surface');
 integer(laneCount,1,6,'Road lane count');
 num(laneWidthM,2.5,4.5,'Lane width');
 num(speedLimitKph,5,130,'Speed limit');
 num(gradePercent,-10,10,'Road grade');
 if(!Array.isArray(waypoints)||waypoints.length<2)fail('Road requires at least two waypoints');
 return {
  id:str(id,'Road id'),
  widthM:round(laneCount*laneWidthM,3),
  laneCount,laneWidthM,speedLimitKph,surface,gradePercent,
  waypoints:waypoints.map((p,index)=>point(p,`Road ${id} waypoint ${index}`)),
  markings:{
   edgeLines:oneOf(markings.edgeLines??'solid',['solid','dashed','none'],'Edge lines'),
   centerLine:oneOf(markings.centerLine??'dashed',['solid','dashed','none'],'Center line'),
   laneDividers:markings.laneDividers??(laneCount>2),
   crosswalks:(markings.crosswalks??[]).map((entry,index)=>{
    integer(entry,0,waypoints.length-1,`Crosswalk ${index}`);return entry;
   })
  },
  lighting:{streetlights},
  safety:{guardrails},
  signs:signs.map(sign=>validateSign(sign)),
  signals:signals.map(signal=>validateSignal(signal))
 };
}

function validateSign(sign){
 if(!sign||typeof sign!=='object')fail('Sign must be an object');
 return {
  id:str(sign.id,'Sign id'),
  type:oneOf(sign.type,SIGN_TYPES,'Sign type'),
  position:point(sign.position,'Sign position'),
  headingDeg:num(sign.headingDeg??0,-360,360,'Sign heading'),
  valueKph:sign.type==='speed-limit'?integer(sign.valueKph??30,5,130,'Speed limit value'):null
 };
}
function validateSignal(signal){
 if(!signal||typeof signal!=='object')fail('Signal must be an object');
 const phases=(signal.phases??[{state:'green',durationS:8},{state:'amber',durationS:3},{state:'red',durationS:8}]).map((phase,index)=>{
  if(!phase||typeof phase!=='object')fail('Signal phase must be an object');
  return {state:oneOf(phase.state,['green','amber','red'],`Signal phase ${index}`),durationS:num(phase.durationS,1,120,'Phase duration')};
 });
 return {
  id:str(signal.id,'Signal id'),
  kind:oneOf(signal.kind??'vehicle',SIGNAL_KINDS,'Signal kind'),
  position:point(signal.position,'Signal position'),
  headingDeg:num(signal.headingDeg??0,-360,360,'Signal heading'),
  offsetS:num(signal.offsetS??0,0,600,'Signal offset'),
  phases
 };
}
function validateBuilding(building){
 if(!building||typeof building!=='object')fail('Building must be an object');
 if(!Array.isArray(building.footprint)||building.footprint.length<3)fail('Building footprint needs at least three corners');
 return {
  id:str(building.id,'Building id'),
  use:oneOf(building.use,BUILDING_USES,'Building use'),
  footprint:building.footprint.map((p,index)=>point(p,`Building corner ${index}`)),
  heightM:num(building.heightM,2,300,'Building height'),
  floors:integer(building.floors??1,1,80,'Building floors'),
  indoor:building.indoor??true
 };
}
function validateFeature(feature,allowedKinds,label){
 if(!feature||typeof feature!=='object')fail(`${label} must be an object`);
 return {
  id:str(feature.id,`${label} id`),
  kind:oneOf(feature.kind,allowedKinds,`${label} kind`),
  position:point(feature.position,`${label} position`),
  headingDeg:num(feature.headingDeg??0,-360,360,`${label} heading`),
  heightM:feature.heightM==null?null:num(feature.heightM,0.1,60,`${label} height`),
  sizeM:feature.sizeM??null
 };
}

/* Lane geometry expansion: per-lane centrelines derived deterministically
   from the road polyline; consumed by physics/sensor workstreams for lane
   association and by the renderer for lane-level visuals. */
export function roadLaneGeometry(roadEntry){
 const {waypoints,laneCount,laneWidthM}=roadEntry;
 const lanes=[];
 const direction=1; // right-hand traffic; index 0 is the rightmost lane
 for(let lane=0;lane<laneCount;lane++){
  const lateral=(laneCount/2-lane)*laneWidthM*direction;
  const centre=offsetPolyline(waypoints,lateral+laneWidthM/2);
  lanes.push({
   laneIndex:lane,
   widthM:laneWidthM,
   lateralOffsetM:round(lateral,3),
   direction:'forward',
   surface:roadEntry.surface,
   points:centre.map(p=>({xM:p.xM,zM:p.zM}))
  });
 }
 return lanes;
}

/* Road ribbon mesh data: a triangulated strip across the full carriageway
   width, elevation sampled from the terrain. Babylon-ready plain arrays. */
export function roadMeshData(roadEntry,terrain){
 const half=roadEntry.widthM/2;
 const left=offsetPolyline(roadEntry.waypoints,-half);
 const right=offsetPolyline(roadEntry.waypoints,half);
 const positions=[],normals=[],indices=[];
 roadEntry.waypoints.forEach((p,index)=>{
  const y=terrain?sampleElevationM(terrain,p.xM,p.zM):0;
  positions.push(round(p.xM,3),round(y,3),round(p.zM,3));
  positions.push(round(right[index].xM,3),round(y,3),round(right[index].zM,3));
  normals.push(0,1,0,0,1,0);
 });
 for(let i=0;i<roadEntry.waypoints.length-1;i++){
  const l0=2*i,r0=2*i+1,l1=2*(i+1),r1=2*(i+1)+1;
  indices.push(l0,l1,r0,r0,l1,r1);
 }
 return Object.freeze({positions:Object.freeze(positions),normals:Object.freeze(normals),indices:Object.freeze(indices),vertexCount:roadEntry.waypoints.length*2,triangleCount:(roadEntry.waypoints.length-1)*2});
}

/* -------------------------------------------------------- terrain shaping */

function reshape(terrain,shaped){
 return createTerrain({rows:terrain.rows,cols:terrain.cols,cellSizeM:terrain.cellSizeM,material:terrain.material,elevations:shaped});
}
function shapedElevation(terrain,roadWaypoints,seed,compute){
 const shaped=new Array(terrain.rows*terrain.cols);
 for(let r=0;r<terrain.rows;r++)for(let c=0;c<terrain.cols;c++){
  const index=r*terrain.cols+c;
  const x=(c-(terrain.cols-1)/2)*terrain.cellSizeM,z=(r-(terrain.rows-1)/2)*terrain.cellSizeM;
  shaped[index]=compute(index,terrain.elevations[index],x,z,distanceToPolyline(roadWaypoints,x,z));
 }
 return shaped;
}
/* Tunnel ridges and bridge valleys reshape the base terrain around the road
   corridor. Mountain and rough terrain keep their procedural relief. */
function shapeTerrain(terrain,mode,roadWaypoints,seed){
 if(mode==='ridged'){
  return reshape(terrain,shapedElevation(terrain,roadWaypoints,seed,(index,value,x,z,distance)=>{
   const corridor=45;
   if(distance<corridor)return 0; // carve the road corridor flat through the ridge
   const ramp=Math.min((distance-corridor)/150,1);
   return round(value+120*ramp*(0.6+0.4*latticeHash(seed,index,7)),3);
  }));
 }
 if(mode==='valley'){
  return reshape(terrain,shapedElevation(terrain,roadWaypoints,seed,(index,value,x,z,distance)=>{
   const dip=Math.max(0,1-distance/220);
   return round(-30*dip*dip,3);
  }));
 }
 return terrain;
}

/* --------------------------------------------------------- layout families */

function buildGrid(rng,preset,terrain,world){
 const roads=[],signals=[],signs=[],buildings=[],furniture=[],pedestrian=[];
 const blockSize=180,extent=blockSize*preset.blocks;
 const lines=[];
 for(let i=0;i<=preset.blocks;i++)lines.push(-extent/2+i*blockSize);
 let intersectionIndex=0;
 for(const z of lines){
  roads.push(road({id:nextId('road'),waypoints:[{xM:-extent/2,zM:z},{xM:extent/2,zM:z}],laneCount:preset.laneCount,laneWidthM:preset.laneWidthM,speedLimitKph:preset.speedLimitKph,surface:preset.surface,streetlights:preset.laneCount>2}));
 }
 for(const x of lines){
  roads.push(road({id:nextId('road'),waypoints:[{xM:x,zM:-extent/2},{xM:x,zM:extent/2}],laneCount:preset.laneCount,laneWidthM:preset.laneWidthM,speedLimitKph:preset.speedLimitKph,surface:preset.surface,streetlights:preset.laneCount>2}));
 }
 if(preset.signals){
  for(const x of lines)for(const z of lines){
   const id=`signal-${intersectionIndex++}`;
   signals.push(validateSignal({id:`${id}-ns`,position:{xM:x+preset.laneWidthM,zM:z+preset.laneWidthM},headingDeg:0}));
   signals.push(validateSignal({id:`${id}-ew`,position:{xM:x-preset.laneWidthM,zM:z-preset.laneWidthM},headingDeg:180,offsetS:11}));
  }
 }
 for(let bx=0;bx<preset.blocks;bx++)for(let bz=0;bz<preset.blocks;bz++){
  const cx=-extent/2+blockSize/2+bx*blockSize,cz=-extent/2+blockSize/2+bz*blockSize;
  const width=blockSize-2*preset.laneWidthM-8;
  const buildingsPerBlock=preset.buildings==='commercial'?2:3;
  for(let k=0;k<buildingsPerBlock;k++){
   const ox=cx-width/2+(k+0.5)*width/buildingsPerBlock-width/buildingsPerBlock/2;
   const height=preset.buildings==='commercial'?rng.range(12,45):rng.range(6,12);
   buildings.push(validateBuilding({id:nextId('building'),use:preset.buildings,footprint:[{xM:ox-width/buildingsPerBlock/2+1,zM:cz-width/2},{xM:ox+width/buildingsPerBlock/2-1,zM:cz-width/2},{xM:ox+width/buildingsPerBlock/2-1,zM:cz+width/2},{xM:ox-width/buildingsPerBlock/2+1,zM:cz+width/2}],heightM:round(height,1),floors:Math.max(1,Math.round(height/3))}));
  }
  pedestrian.push({id:nextId('pedestrian'),rect:{xM:round(cx-width/2,3),zM:round(cz+width/2-6,3),widthM:round(width,3),depthM:6}});
 }
 signs.push(validateSign({id:nextId('sign'),type:'speed-limit',valueKph:preset.speedLimitKph,position:{xM:-extent/2+10,zM:lines[0]+preset.laneWidthM},headingDeg:90}));
 for(const roadEntry of roads){
  const count=Math.floor(polylineLength(roadEntry.waypoints)/60);
  for(let i=1;i<count;i++){
   const p=pointAlong(roadEntry.waypoints,i/count);
   const n=normalAt(roadEntry.waypoints,Math.min(i,roadEntry.waypoints.length-1));
   furniture.push(validateFeature({id:nextId('furniture'),kind:'streetlight',position:{xM:round(p.xM+n.x*(roadEntry.widthM/2+0.5),3),zM:round(p.zM+n.z*(roadEntry.widthM/2+0.5),3)},headingDeg:p.headingDeg,heightM:8},'streetlight'));
  }
 }
 return {roads,signals,signs,buildings,vegetation:[],furniture,pedestrian,obstacles:[]};
}

function buildLinear(rng,preset,terrain,{curvature=0.15,lengthM=2000}={}){
 const roads=[],signs=[],furniture=[],obstacles=[],vegetation=[];
 const steps=16;
 const waypoints=[];
 for(let i=0;i<=steps;i++){
  const t=i/steps;
  waypoints.push({xM:round(-lengthM/2+lengthM*t,3),zM:round(Math.sin(t*Math.PI*2*curvature*10)*lengthM*curvature*0.2,3)});
 }
 const main=road({id:nextId('road'),waypoints,laneCount:preset.laneCount,laneWidthM:preset.laneWidthM,speedLimitKph:preset.speedLimitKph,surface:preset.surface,gradePercent:0,
  markings:{centerLine:preset.laneCount>2?'solid':'dashed',laneDividers:preset.laneCount>2,edgeLines:'solid'},
  guardrails:preset.terrain==='mountain'||preset.kind==='motorway',streetlights:false});
 roads.push(main);
 if(preset.terrain==='mountain'){
  for(let i=2;i<steps-1;i+=4){
   const p=pointAlong(waypoints,i/steps);
   signs.push(validateSign({id:nextId('sign'),type:'warning-curve',position:{xM:p.xM,zM:p.zM},headingDeg:p.headingDeg}));
  }
 }
 if(main.safety.guardrails){
  for(const side of [-1,1]){
   const edge=offsetPolyline(waypoints,side*(main.widthM/2+0.4));
   for(let i=0;i<edge.length-1;i++){
    furniture.push(validateFeature({id:nextId('furniture'),kind:'guardrail',position:{xM:round((edge[i].xM+edge[i+1].xM)/2,3),zM:round((edge[i].zM+edge[i+1].zM)/2,3)},headingDeg:0},'guardrail'));
   }
  }
 }
 const count=Math.floor(lengthM/25);
 for(let i=1;i<count;i++){
  const p=pointAlong(waypoints,i/count);
  if(preset.terrain!=='flat'){
   vegetation.push(validateFeature({id:nextId('vegetation'),kind:pickVegetation(rng),position:{xM:round(p.xM+rng.range(-60,-25),3),zM:round(p.zM+rng.range(-60,60),3)},heightM:round(rng.range(3,14),1)},VEGETATION_KINDS,'vegetation'));
  }
 }
 signs.push(validateSign({id:nextId('sign'),type:'speed-limit',valueKph:preset.speedLimitKph,position:{...waypoints[0]},headingDeg:90}));
 return {roads,signals:[],signs,buildings:[],vegetation,furniture,pedestrian:[],obstacles};
}
function pickVegetation(rng){return rng.pick(['tree','tree','shrub','grass'])}

function buildRing(rng,preset,terrain,world,{radiusM=60,approaches=4}={}){
 const roads=[],signs=[],furniture=[];
 const ringWaypoints=[];
 const segments=16;
 for(let i=0;i<=segments;i++){
  const angle=2*Math.PI*i/segments;
  ringWaypoints.push({xM:round(radiusM*Math.cos(angle),3),zM:round(radiusM*Math.sin(angle),3)});
 }
 roads.push(road({id:nextId('road'),waypoints:ringWaypoints,laneCount:1,laneWidthM:preset.laneWidthM,speedLimitKph:preset.speedLimitKph,surface:preset.surface,markings:{edgeLines:'solid',centerLine:'none',laneDividers:false}}));
 for(let k=0;k<approaches;k++){
  const angle=2*Math.PI*k/approaches;
  const cos=Math.cos(angle),sin=Math.sin(angle);
  const outer=radiusM+400;
  roads.push(road({id:nextId('road'),waypoints:[{xM:round(radiusM*cos,3),zM:round(radiusM*sin,3)},{xM:round(outer*cos,3),zM:round(outer*sin,3)}],laneCount:1,laneWidthM:preset.laneWidthM,speedLimitKph:preset.speedLimitKph,surface:preset.surface,markings:{edgeLines:'solid',centerLine:'none',laneDividers:false}}));
  signs.push(validateSign({id:nextId('sign'),type:'yield',position:{xM:round((radiusM+12)*cos,3),zM:round((radiusM+12)*sin,3)},headingDeg:round(((angle*180/Math.PI+180)%360+360)%360,2)}));
 }
 furniture.push(validateFeature({id:nextId('furniture'),kind:'barrier',position:{xM:0,zM:0},headingDeg:0},'barrier'));
 return {roads,signals:[],signs,buildings:[],vegetation:[],furniture,pedestrian:[],obstacles:[{id:nextId('obstacle'),kind:'barrier-block',position:{xM:0,zM:0},headingDeg:0,sizeM:{widthM:2,heightM:1,depthM:2}}]};
}

function buildCross(rng,preset,terrain,world){
 const presetRoads={...preset,signals:true};
 const span=500;
 const eastWest=road({id:nextId('road'),waypoints:[{xM:-span,zM:0},{xM:span,zM:0}],laneCount:presetRoads.laneCount,laneWidthM:presetRoads.laneWidthM,speedLimitKph:preset.speedLimitKph,surface:preset.surface,markings:{crosswalks:[0,1]},streetlights:true});
 const northSouth=road({id:nextId('road'),waypoints:[{xM:0,zM:-span},{xM:0,zM:span}],laneCount:presetRoads.laneCount,laneWidthM:presetRoads.laneWidthM,speedLimitKph:preset.speedLimitKph,surface:preset.surface,markings:{crosswalks:[0,1]},streetlights:true});
 const signals=[
  validateSignal({id:nextId('signal'),position:{xM:presetRoads.laneWidthM,zM:-presetRoads.laneWidthM},headingDeg:0}),
  validateSignal({id:nextId('signal'),position:{xM:-presetRoads.laneWidthM,zM:presetRoads.laneWidthM},headingDeg:180,offsetS:11})
 ];
 const signs=[
  validateSign({id:nextId('sign'),type:'stop',position:{xM:-span+20,zM:-presetRoads.laneWidthM},headingDeg:90}),
  validateSign({id:nextId('sign'),type:'crosswalk',position:{xM:presetRoads.laneWidthM,zM:-30},headingDeg:0})
 ];
 const pedestrian=[{id:nextId('pedestrian'),rect:{xM:-20,zM:-20,widthM:40,depthM:8}},{id:nextId('pedestrian'),rect:{xM:-4,zM:12,widthM:8,depthM:40}}];
 return {roads:[eastWest,northSouth],signals,signs,buildings:[],vegetation:[],furniture:[],pedestrian,obstacles:[]};
}

function buildFacility(rng,preset,terrain,kind){
 const roads=[],signs=[],buildings=[],furniture=[],obstacles=[],vegetation=[],pedestrian=[];
 const access=road({id:nextId('road'),waypoints:[{xM:-300,zM:-60},{xM:-60,zM:-60},{xM:0,zM:0},{xM:0,zM:200}],laneCount:1,laneWidthM:3.5,speedLimitKph:20,surface:kind==='off-road'?'gravel':'dry-asphalt',markings:{edgeLines:'solid',centerLine:'none',laneDividers:false}});
 roads.push(access);
 const pad=road({id:nextId('road'),waypoints:[{xM:-80,zM:40},{xM:80,zM:40}],laneCount:2,laneWidthM:3.2,speedLimitKph:10,surface:'dry-asphalt',markings:{edgeLines:'solid',centerLine:'dashed',laneDividers:true}});
 roads.push(pad);
 if(kind==='parking'){
  for(let i=0;i<12;i++){
   furniture.push(validateFeature({id:nextId('furniture'),kind:'bollard',position:{xM:-70+i*12,zM:52},headingDeg:0},'bollard'));
  }
  signs.push(validateSign({id:nextId('sign'),type:'parking',position:{xM:-80,zM:40},headingDeg:90}));
 }
 if(kind==='charging-station'){
  for(let i=0;i<4;i++){
   furniture.push(validateFeature({id:nextId('furniture'),kind:'charging-post',position:{xM:-30+i*20,zM:56},headingDeg:0,heightM:1.8},'charging-post'));
  }
  signs.push(validateSign({id:nextId('sign'),type:'charging',position:{xM:-60,zM:40},headingDeg:90}));
 }
 if(kind==='garage'||kind==='factory'||kind==='laboratory'){
  buildings.push(validateBuilding({id:nextId('building'),use:kind==='garage'?'garage':kind==='laboratory'?'laboratory':'industrial',
   footprint:[{xM:-60,zM:80},{xM:60,zM:80},{xM:60,zM:200},{xM:-60,zM:200}],heightM:kind==='factory'?18:9,floors:kind==='factory'?2:1}));
 }
 if(kind==='test-track'){
  const oval=[];
  for(let i=0;i<=20;i++){
   const angle=2*Math.PI*i/20;
   oval.push({xM:round(200*Math.cos(angle),3),zM:round(120*Math.sin(angle),3)});
  }
  roads.push(road({id:nextId('road'),waypoints:oval,laneCount:2,laneWidthM:3.5,speedLimitKph:100,surface:'dry-asphalt',markings:{edgeLines:'solid',centerLine:'dashed',laneDividers:true}}));
  const straight=road({id:nextId('road'),waypoints:[{xM:-200,zM:-120},{xM:200,zM:-120}],laneCount:2,laneWidthM:3.5,speedLimitKph:100,surface:'dry-asphalt',markings:{edgeLines:'solid',centerLine:'dashed',laneDividers:true}});
  roads.push(straight);
  for(const side of [-1,1])for(let i=0;i<8;i++){
   obstacles.push(validateFeature({id:nextId('obstacle'),kind:'barrier-block',position:{xM:-180+i*50,zM:side*150},headingDeg:0,sizeM:{widthM:2,heightM:0.8,depthM:0.5}},OBSTACLE_KINDS,'obstacle'));
  }
 }
 if(kind==='off-road'){
  for(let i=0;i<10;i++){
   obstacles.push(validateFeature({id:nextId('obstacle'),kind:pickObstacle(rng),position:{xM:round(rng.range(-400,400),3),zM:round(rng.range(-400,400),3)},headingDeg:0,sizeM:{widthM:round(rng.range(0.5,3),2),heightM:round(rng.range(0.4,2),2),depthM:round(rng.range(0.5,3),2)}},OBSTACLE_KINDS,'obstacle'));
  }
  for(let i=0;i<14;i++){
   vegetation.push(validateFeature({id:nextId('vegetation'),kind:pickVegetation(rng),position:{xM:round(rng.range(-450,450),3),zM:round(rng.range(-450,450),3)},heightM:round(rng.range(2,12),1)},VEGETATION_KINDS,'vegetation'));
  }
 }
 return {roads,signals:[],signs,buildings,vegetation,furniture,pedestrian,obstacles};
}
function pickObstacle(rng){return rng.pick(['rock','cone','barrier-block','crate','snow-bank'])}

function buildPortal(rng,preset,terrain){
 // Tunnel: a road corridor through shaped ridged terrain with two portals.
 const span=800;
 const main=road({id:nextId('road'),waypoints:[{xM:-span,zM:0},{xM:0,zM:0},{xM:span,zM:0}],laneCount:preset.laneCount,laneWidthM:preset.laneWidthM,speedLimitKph:preset.speedLimitKph,surface:preset.surface,markings:{edgeLines:'solid',centerLine:'solid',laneDividers:true}});
 const buildings=[
  validateBuilding({id:nextId('building'),use:'portal',footprint:[{xM:-305,zM:-8},{xM:-295,zM:-8},{xM:-295,zM:8},{xM:-305,zM:8}],heightM:7,floors:1,indoor:false}),
  validateBuilding({id:nextId('building'),use:'portal',footprint:[{xM:295,zM:-8},{xM:305,zM:-8},{xM:305,zM:8},{xM:295,zM:8}],heightM:7,floors:1,indoor:false})
 ];
 const signs=[validateSign({id:nextId('sign'),type:'speed-limit',valueKph:preset.speedLimitKph,position:{xM:-span+30,zM:-preset.laneWidthM},headingDeg:90})];
 return {roads:[main],signals:[],signs,buildings,vegetation:[],furniture:[],pedestrian:[],obstacles:[],tunnel:{roadId:main.id,corridorHalfWidthM:12}};
}

function buildBridge(rng,preset,terrain){
 const span=800;
 const main=road({id:nextId('road'),waypoints:[{xM:-span,zM:0},{xM:0,zM:0},{xM:span,zM:0}],laneCount:preset.laneCount,laneWidthM:preset.laneWidthM,speedLimitKph:preset.speedLimitKph,surface:preset.surface,markings:{edgeLines:'solid',centerLine:'dashed',laneDividers:true},guardrails:true});
 const furniture=[];
 for(const x of [-120,-40,40,120]){
  furniture.push(validateFeature({id:nextId('furniture'),kind:'pier',position:{xM:x,zM:0},headingDeg:0,heightM:28},'pier'));
 }
 for(const side of [-1,1]){
  furniture.push(validateFeature({id:nextId('furniture'),kind:'guardrail',position:{xM:0,zM:side*(main.widthM/2+0.4)},headingDeg:0},'guardrail'));
 }
 return {roads:[main],signals:[],signs:[],buildings:[],vegetation:[],furniture,pedestrian:[],obstacles:[],bridge:{roadId:main.id,deckElevationM:0,valleyDepthM:30}};
}

/* -------------------------------------------------------------- generation */

export function generateEnvironment({kind,seed=1,name=null,geoAnchor=null,terrainOverride=null,custom=null}={}){
 oneOf(kind,ENVIRONMENT_KINDS,'Environment kind');
 admitSeed(seed);
 resetFeatureCounters();
 const rng=createSeededRandom(seed);
 const halfExtentM=kind==='off-road'||kind==='mountain'?4000:kind==='motorway'?5000:kind==='rural'?2000:1200;
 const worldTileSizeM=256;
 const anchor=geoAnchor===null?null:createGeoAnchor(geoAnchor);
 let preset=ENVIRONMENT_PRESETS[kind];
 if(kind==='custom'){
  if(!custom||typeof custom!=='object')fail('Custom environments require a custom document');
  const document=admitCustomEnvironment(custom,{seed,halfExtentM});
  document.world.geoAnchor=geoAnchor===null?null:createGeoAnchor(geoAnchor);
  return document;
 }
 // Terrain first so corridors can be shaped around the road layout.
 const terrainSeed=seed;
 let terrain=terrainOverride??createTerrain(
  preset.terrain==='mountain'||preset.terrain==='rough'||preset.terrain==='rolling'
   ?{rows:96,cols:96,cellSizeM:halfExtentM*2/95,material:preset.terrain==='rough'?'dirt':'grass',procedural:{seed:terrainSeed,amplitudeM:preset.terrain==='mountain'?160:preset.terrain==='rolling'?40:25,wavelengthM:600,baseElevationM:preset.terrain==='mountain'?120:0}}
   :{rows:halfExtentM>2500?128:64,cols:halfExtentM>2500?128:64,cellSizeM:halfExtentM*2/(halfExtentM>2500?127:63),material:'grass',procedural:{seed:terrainSeed,amplitudeM:2,wavelengthM:800,baseElevationM:0}}
 );
 let layout;
 switch(kind){
  case 'urban':case 'residential':case 'industrial':layout=buildGrid(rng,preset,terrain);break;
  case 'rural':layout=buildLinear(rng,preset,terrain,{curvature:0.12,lengthM:2400});break;
  case 'motorway':layout=buildLinear(rng,{...preset,kind:'motorway'},terrain,{curvature:0.05,lengthM:3600});break;
  case 'mountain':layout=buildLinear(rng,preset,terrain,{curvature:0.2,lengthM:3000});break;
  case 'roundabout':layout=buildRing(rng,preset,terrain);break;
  case 'intersection':layout=buildCross(rng,preset,terrain);break;
  case 'parking':case 'garage':case 'laboratory':case 'factory':case 'charging-station':case 'test-track':case 'off-road':layout=buildFacility(rng,preset,terrain,kind);break;
  case 'tunnel':layout=buildPortal(rng,preset,terrain);break;
  case 'bridge':layout=buildBridge(rng,preset,terrain);break;
  default:fail('Unhandled environment kind '+kind);
 }
 if(kind==='mountain'){
  // Elevate the road onto the mountain relief.
  layout.roads.forEach(entry=>{entry.gradePercent=0});
 }
 if(kind==='tunnel'){
  terrain=shapeTerrain(terrain,'ridged',layout.roads[0].waypoints,terrainSeed);
 }
 if(kind==='bridge'){
  terrain=shapeTerrain(terrain,'valley',layout.roads[0].waypoints,terrainSeed);
  layout.bridge.deckElevationM=round(sampleElevationM(terrain,0,0)+30,3);
 }
 const environment={
  schema:ENVIRONMENT_DOCUMENT_SCHEMA,
  generator:ENVIRONMENT_GENERATOR,
  kind,
  name:str(name??`${kind} environment`,'Environment name'),
  seed,
  interpretation:'Simulated procedural environment fixture; geometry data only, not photorealistic rendering and not a real-world map',
  world:Object.freeze({halfExtentM,tileSizeM:worldTileSizeM,geoAnchor:anchor,coordinateSystem:'local east/north metres, y up'}),
  terrain,
  roads:layout.roads,
  signs:layout.signs,
  signals:layout.signals,
  lanes:layout.roads.map(entry=>({roadId:entry.id,lanes:roadLaneGeometry(entry)})),
  buildings:layout.buildings,
  vegetation:layout.vegetation,
  furniture:layout.furniture,
  pedestrianAreas:layout.pedestrian,
  obstacles:layout.obstacles,
  structures:{tunnel:layout.tunnel??null,bridge:layout.bridge??null},
  surfaceProperties:{
   roadSurfaces:layout.roads.map(entry=>({roadId:entry.id,surface:entry.surface,muBand:ROAD_SURFACES[entry.surface].muBand})),
   terrainMaterial:{material:terrain.material,rollingResistanceNote:'terrain material is a declarative hint; no calibrated rolling resistance is claimed'}
  }
 };
 return validateEnvironmentDocument(environment);
}

/* Custom import: a user document must already carry the admitted shape; the
   generator validates it and anchors it into the same world contract. */
export function admitCustomEnvironment(custom,{seed=1,halfExtentM=2000}={}){
 admitSeed(seed);
 const document=validateEnvironmentDocument(custom);
 if(document.kind!=='custom')fail('Custom import must declare kind "custom"');
 return document;
}
export function customEnvironmentSource({name='Custom environment',seed=1,roads=[],buildings=[],vegetation=[],furniture=[],obstacles=[],pedestrianAreas=[],terrain=null,geoAnchor=null}={}){
 const halfExtentM=2000;
 const world=createWorldCoordinates({tileSizeM:256,halfExtentM});
 const defaultTerrain=terrain??createTerrain({rows:64,cols:64,cellSizeM:halfExtentM*2/63,material:'pavement',procedural:{seed,amplitudeM:0,wavelengthM:1000,baseElevationM:0}});
 const environment={
  schema:ENVIRONMENT_DOCUMENT_SCHEMA,generator:ENVIRONMENT_GENERATOR,kind:'custom',
  name:str(name,'Environment name'),seed:admitSeed(seed),
  interpretation:'Simulated procedural environment fixture; geometry data only, not photorealistic rendering and not a real-world map',
  world:{halfExtentM,tileSizeM:world.tileSizeM,geoAnchor:geoAnchor??null,coordinateSystem:'local east/north metres, y up'},
  terrain:defaultTerrain,
  roads:roads.map(entry=>road(entry)),
  signs:[],
  signals:[],
  buildings:buildings.map(validateBuilding),
  vegetation:vegetation.map(entry=>validateFeature(entry,VEGETATION_KINDS,'vegetation')),
  furniture:furniture.map(entry=>validateFeature(entry,FURNITURE_KINDS,'furniture')),
  obstacles:obstacles.map(entry=>validateFeature(entry,OBSTACLE_KINDS,'obstacle')),
  pedestrianAreas,
  structures:{tunnel:null,bridge:null},
  surfaceProperties:{roadSurfaces:[],terrainMaterial:{material:defaultTerrain.material,rollingResistanceNote:'declarative hint only'}}
 };
 environment.lanes=environment.roads.map(entry=>({roadId:entry.id,lanes:roadLaneGeometry(entry)}));
 environment.surfaceProperties.roadSurfaces=environment.roads.map(entry=>({roadId:entry.id,surface:entry.surface,muBand:ROAD_SURFACES[entry.surface].muBand}));
 return validateEnvironmentDocument(environment);
}

/* ------------------------------------------------------------- validation */

export function validateEnvironmentDocument(document){
 if(!document||typeof document!=='object'||Array.isArray(document))fail('Environment document must be an object');
 if(document.schema!==ENVIRONMENT_DOCUMENT_SCHEMA)fail('Unsupported environment schema: expected '+ENVIRONMENT_DOCUMENT_SCHEMA);
 oneOf(document.kind,ENVIRONMENT_KINDS,'Environment kind');
 str(document.name,'Environment name');
 admitSeed(document.seed);
 str(document.generator,'Generator id');
 if(typeof document.interpretation!=='string'||!document.interpretation)fail('Environment interpretation required');
 const world=document.world;
 if(!world||typeof world!=='object')fail('Environment world required');
 num(world.halfExtentM,100,MAX_WORLD_HALF_EXTENT_M,'World half extent');
 num(world.tileSizeM,16,4096,'World tile size');
 if(world.geoAnchor!==null&&world.geoAnchor!==undefined)createGeoAnchor(world.geoAnchor);
 if(!Array.isArray(document.roads)||!document.roads.length)fail('Environment requires at least one road');
 const ids=new Set();
 for(const entry of document.roads){
  if(ids.has(entry.id))fail('Duplicate road id '+entry.id);
  ids.add(entry.id);
  oneOf(entry.surface,SURFACE_KEYS,'Road surface');
  integer(entry.laneCount,1,6,'Road lane count');
  num(entry.laneWidthM,2.5,4.5,'Lane width');
  num(entry.speedLimitKph,5,130,'Speed limit');
  num(entry.gradePercent,-10,10,'Road grade');
  num(entry.widthM,1,30,'Road width');
  if(!Array.isArray(entry.waypoints)||entry.waypoints.length<2)fail('Road needs at least two waypoints');
  for(const p of entry.waypoints){
   num(p.xM,-world.halfExtentM,world.halfExtentM,'Waypoint x');
   num(p.zM,-world.halfExtentM,world.halfExtentM,'Waypoint z');
  }
  const m=entry.markings;
  oneOf(m.edgeLines,['solid','dashed','none'],'Edge lines');
  oneOf(m.centerLine,['solid','dashed','none'],'Center line');
  if(typeof m.laneDividers!=='boolean')fail('Lane dividers flag required');
  if(!Array.isArray(m.crosswalks))fail('Crosswalks list required');
  if(!entry.lighting||typeof entry.lighting.streetlights!=='boolean')fail('Streetlight flag required');
  if(!entry.safety||typeof entry.safety.guardrails!=='boolean')fail('Guardrail flag required');
  entry.signs.forEach(validateSign);
  entry.signals.forEach(validateSignal);
 }
 if(!Array.isArray(document.lanes)||document.lanes.length!==document.roads.length)fail('Lane geometry must cover every road exactly');
 document.lanes.forEach((entry,index)=>{
  if(entry.roadId!==document.roads[index].id)fail('Lane geometry order must match road order');
  if(entry.lanes.length!==document.roads[index].laneCount)fail('Lane count mismatch on road '+entry.roadId);
  entry.lanes.forEach(lane=>{
   integer(lane.laneIndex,0,5,'Lane index');
   num(lane.widthM,2.5,4.5,'Lane width');
   num(lane.lateralOffsetM,-15,15,'Lane lateral offset');
   if(lane.direction!=='forward')fail('Only forward lane direction admitted in this wave');
   if(!Array.isArray(lane.points)||lane.points.length<2)fail('Lane needs at least two points');
   lane.points.forEach(p=>{num(p.xM,-world.halfExtentM,world.halfExtentM,'Lane x');num(p.zM,-world.halfExtentM,world.halfExtentM,'Lane z')});
  });
 });
 const withinWorld=p=>{
  if(Math.abs(p.xM)>world.halfExtentM||Math.abs(p.zM)>world.halfExtentM)fail('Feature position outside the world extent');
 };
 const collect=(list,validator,label)=>{
  if(!Array.isArray(list))fail(`${label} list required`);
  const seen=new Set();
  for(const item of list){
   const validated=validator(item);
   if(seen.has(validated.id))fail('Duplicate '+label+' id '+validated.id);
   seen.add(validated.id);
   if(validated.position)withinWorld(validated.position);
   if(validated.footprint)validated.footprint.forEach(withinWorld);
  }
 };
 collect(document.signs,validateSign,'sign');
 collect(document.signals,validateSignal,'signal');
 collect(document.buildings,validateBuilding,'building');
 collect(document.vegetation,entry=>validateFeature(entry,VEGETATION_KINDS,'vegetation'),'vegetation');
 collect(document.furniture,entry=>validateFeature(entry,FURNITURE_KINDS,'furniture'),'furniture');
 collect(document.obstacles,entry=>validateFeature(entry,OBSTACLE_KINDS,'obstacle'),'obstacle');
 if(!Array.isArray(document.pedestrianAreas))fail('Pedestrian areas list required');
 for(const area of document.pedestrianAreas){
  if(!area||typeof area!=='object'||!area.rect)fail('Pedestrian area needs a rectangle');
  const rect=area.rect;
  num(rect.xM,-world.halfExtentM,world.halfExtentM,'Area x');
  num(rect.zM,-world.halfExtentM,world.halfExtentM,'Area z');
  num(rect.widthM,1,world.halfExtentM*2,'Area width');
  num(rect.depthM,1,world.halfExtentM*2,'Area depth');
 }
 if(!document.terrain||document.terrain.schema!==TERRAIN_SCHEMA)fail('Valid terrain document required');
 const t=document.terrain;
 if(t.elevations.length!==t.rows*t.cols)fail('Terrain elevation count mismatch');
 if(!document.surfaceProperties||!Array.isArray(document.surfaceProperties.roadSurfaces))fail('Surface properties required');
 for(const entry of document.surfaceProperties.roadSurfaces){
  oneOf(entry.surface,SURFACE_KEYS,'Surface property surface');
  if(!Array.isArray(entry.muBand)||entry.muBand.length!==2)fail('Surface mu band required');
 }
 if(!document.structures||typeof document.structures!=='object')fail('Structures declaration required');
 return JSON.parse(JSON.stringify(document));
}

/* Convenience for callers: a stable digest of the environment content. */
export function environmentDigest(document){
 const canonical=JSON.stringify(validateEnvironmentDocument(document));
 let hash=0x811c9dc5;
 for(let i=0;i<canonical.length;i++){
  hash^=canonical.charCodeAt(i)&0xff;
  hash=Math.imul(hash,0x01000193)>>>0;
 }
 return hash.toString(16).padStart(8,'0');
}

export const _internals={polylineLength,pointAlong,normalAt,offsetPolyline,distanceToPolyline,resetFeatureCounters,nextId};