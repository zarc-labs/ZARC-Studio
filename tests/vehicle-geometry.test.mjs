// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createVehicleGeometry,VEHICLE_KINDS,DETAIL_LEVELS,geometryLimits} from '../lab/vehicle-geometry.mjs';
import {architectures,types,template} from '../lab/domain.mjs';

const KINDS=[...VEHICLE_KINDS];
const ROLES=['paint','glass','rubber','metal','lamp','tail-lamp','trim','interior','grille'];
const clone=value=>JSON.parse(JSON.stringify(value));
const triangles=geometry=>geometry.components.reduce((total,part)=>total+part.indices.length/3,0);
const byteFloor=geometry=>geometry.components.reduce((total,part)=>total+(part.positions.length+part.normals.length+part.uvs.length+part.indices.length)*4,0);
const size=geometry=>[0,1,2].map(axis=>geometry.bounds.max[axis]-geometry.bounds.min[axis]);

// Geometric face normal of one triangle, from component-local positions.
function face(positions,indices,offset){
 const a=indices[offset]*3,b=indices[offset+1]*3,c=indices[offset+2]*3;
 const ab=[positions[b]-positions[a],positions[b+1]-positions[a+1],positions[b+2]-positions[a+2]];
 const ac=[positions[c]-positions[a],positions[c+1]-positions[a+1],positions[c+2]-positions[a+2]];
 const normal=[ab[1]*ac[2]-ab[2]*ac[1],ab[2]*ac[0]-ab[0]*ac[2],ab[0]*ac[1]-ab[1]*ac[0]];
 return {normal,area:Math.hypot(normal[0],normal[1],normal[2])/2};
}

// The document must be plain JSON data: no class instances, no functions, no NaN.
function plain(value,path){
 const type=typeof value;
 if(type==='number'){assert.ok(Number.isFinite(value),path+' is not a finite number');return}
 if(type==='string'||type==='boolean')return;
 if(value===null)return;
 if(Array.isArray(value)){value.forEach((item,index)=>plain(item,path+'['+index+']'));return}
 assert.equal(type,'object',path+' holds an unsupported '+type);
 assert.equal(Object.getPrototypeOf(value),Object.prototype,path+' is not a plain object');
 for(const key of Object.keys(value))plain(value[key],path+'.'+key);
}

test('every authored kind is deterministic and returns the documented contract',()=>{
 for(const kind of KINDS){
  const first=createVehicleGeometry(kind),second=createVehicleGeometry(kind);
  assert.deepEqual(first,second);
  assert.deepEqual(clone(first),first);
  assert.equal(first.version,1);
  assert.equal(first.kind,kind);
  assert.equal(first.units,'m');
  assert.equal(first.detail,'standard');
  assert.deepEqual(Object.keys(first).sort(),['bounds','components','detail','kind','materials','units','version']);
  assert.deepEqual(Object.keys(first.bounds).sort(),['max','min']);
  assert.equal(first.bounds.min.length,3);
  assert.equal(first.bounds.max.length,3);
  assert.ok(first.components.length>0&&first.components.length<=geometryLimits.components);
  assert.deepEqual(Object.keys(first.materials).sort(),[...ROLES].sort());
 }
});

test('the four kinds are four physically different vehicles',()=>{
 const profiles=KINDS.map(kind=>{
  const geometry=createVehicleGeometry(kind);
  return {kind,bounds:geometry.bounds,size:size(geometry),triangles:triangles(geometry)};
 });
 const profile=kind=>profiles.find(entry=>entry.kind===kind);
 assert.equal(new Set(profiles.map(entry=>JSON.stringify(entry.bounds))).size,4);
 assert.equal(new Set(profiles.map(entry=>entry.size[0])).size,4);
 assert.equal(new Set(profiles.map(entry=>entry.size[1])).size,4);
 assert.equal(new Set(profiles.map(entry=>entry.size[2])).size,4);
 assert.equal(new Set(profiles.map(entry=>entry.triangles)).size,4);
 assert.ok(profile('Commercial').size[0]>profile('EV').size[0],'the van is the longest body');
 assert.ok(profile('Commercial').size[1]>profile('Hybrid').size[1],'the van is the tallest body');
 assert.ok(profile('Hybrid').size[1]>profile('ICE').size[1],'the crossover roof sits above the sedan roof');
 assert.ok(profile('Commercial').size[2]>profile('EV').size[2],'the van is the widest body');
 for(const entry of profiles){
  assert.ok(entry.size[0]>4&&entry.size[0]<6,'plausible length');
  assert.ok(entry.size[1]>1&&entry.size[1]<2.6,'plausible height');
  assert.ok(entry.size[2]>1.7&&entry.size[2]<2.2,'plausible width');
  assert.ok(entry.bounds.min[1]>=0&&entry.bounds.min[1]<.02,'tyres rest on the ground plane');
  assert.ok(entry.bounds.min[2]<0&&entry.bounds.max[2]>0,'symmetric about the centre plane');
 }
});

test('low and standard detail stay inside the published budgets and keep the silhouette',()=>{
 assert.deepEqual([...DETAIL_LEVELS],['low','standard','high']);
 assert.equal(geometryLimits.bytes,8388608);
 for(const kind of KINDS){
  const standard=createVehicleGeometry(kind),low=createVehicleGeometry(kind,{detail:'low'});
  assert.equal(low.detail,'low');
  assert.ok(triangles(low)<triangles(standard));
  for(const geometry of [low,standard]){
   assert.ok(triangles(geometry)<=geometryLimits.triangles[geometry.detail]);
   assert.ok(geometry.components.length<=geometryLimits.components);
   assert.ok(byteFloor(geometry)<geometryLimits.bytes);
  }
  for(const axis of [0,1,2]){
   assert.ok(Math.abs(low.bounds.min[axis]-standard.bounds.min[axis])<.06);
   assert.ok(Math.abs(low.bounds.max[axis]-standard.bounds.max[axis])<.06);
  }
 }
});

test('unsupported kinds and options are rejected',()=>{
 assert.equal(KINDS.length,4);
 for(const kind of ['Truck','ev','Sedan','',null,undefined,0,{},['EV']])assert.throws(()=>createVehicleGeometry(kind),/Unsupported vehicle kind/);
 assert.throws(()=>createVehicleGeometry('EV',{detail:'ultra'}),/Unsupported detail level/);
 assert.throws(()=>createVehicleGeometry('EV',{detail:null}),/Unsupported detail level/);
 assert.throws(()=>createVehicleGeometry('EV',{detail:1}),/Unsupported detail level/);
 assert.throws(()=>createVehicleGeometry('EV',{architecture:'zonal'}),/Unsupported geometry option/);
 assert.throws(()=>createVehicleGeometry('EV',{seed:7}),/Unsupported geometry option/);
 assert.throws(()=>createVehicleGeometry('EV',null),/plain object/);
 assert.throws(()=>createVehicleGeometry('EV',[]),/plain object/);
 assert.throws(()=>createVehicleGeometry('EV','standard'),/plain object/);
});

test('component arrays are finite, in range, normalised and material-referenced',()=>{
 for(const kind of KINDS){
  const geometry=createVehicleGeometry(kind);
  assert.equal(new Set(geometry.components.map(part=>part.id)).size,geometry.components.length,'component ids are unique');
  for(const part of geometry.components){
   assert.equal(typeof part.id,'string');
   assert.ok(part.id.length>0);
   assert.equal(typeof part.name,'string');
   assert.ok(part.name.length>0);
   assert.equal(typeof part.group,'string');
   assert.ok(part.group.length>0);
   assert.ok(ROLES.includes(part.role),'unknown role '+part.role);
   assert.ok(Object.hasOwn(geometry.materials,part.role),'role '+part.role+' has no material');
   assert.equal(part.positions.length%3,0);
   assert.equal(part.normals.length,part.positions.length);
   assert.equal(part.uvs.length,part.positions.length/3*2);
   assert.equal(part.indices.length%3,0);
   assert.ok(part.indices.length>=3);
   assert.equal(part.transform.translation.length,3);
   assert.equal(part.explodeOffset.length,3);
   assert.ok(part.positions.every(Number.isFinite));
   assert.ok(part.uvs.every(value=>Number.isFinite(value)&&value>=0&&value<=1));
   assert.ok(part.transform.translation.every(Number.isFinite));
   assert.ok(part.explodeOffset.every(Number.isFinite));
   const vertices=part.positions.length/3;
   assert.ok(part.indices.every(index=>Number.isInteger(index)&&index>=0&&index<vertices));
   for(let i=0;i<part.normals.length;i+=3)assert.ok(Math.abs(Math.hypot(part.normals[i],part.normals[i+1],part.normals[i+2])-1)<1e-4,'unit normal in '+part.id);
   if(part.wheel)assert.ok(Object.hasOwn(geometry.materials,'rubber')&&(part.role==='rubber'||part.role==='metal'));
  }
  for(const role of Object.keys(geometry.materials)){
   const material=geometry.materials[role];
   assert.equal(material.baseColor.length,4);
   assert.ok(material.baseColor.every(value=>Number.isFinite(value)&&value>=0&&value<=1));
   assert.ok(material.metallic>=0&&material.metallic<=1);
   assert.ok(material.roughness>=0&&material.roughness<=1);
   assert.equal(typeof material.doubleSided,'boolean');
   assert.equal(material.doubleSided,role==='glass','only glass is double-sided');
  }
 }
});

test('face winding agrees with the declared normals except double-sided glass',()=>{
 for(const kind of KINDS){
  const geometry=createVehicleGeometry(kind);
  for(const part of geometry.components){
   if(part.role==='glass'){assert.equal(geometry.materials.glass.doubleSided,true);continue}
   for(let offset=0;offset<part.indices.length;offset+=3){
    const {normal,area}=face(part.positions,part.indices,offset);
    assert.ok(area>0,'degenerate triangle in '+part.id);
    const unit=[normal[0]/(area*2),normal[1]/(area*2),normal[2]/(area*2)];
    for(let corner=0;corner<3;corner++){
     const at=part.indices[offset+corner]*3;
     const agree=unit[0]*part.normals[at]+unit[1]*part.normals[at+1]+unit[2]*part.normals[at+2];
     // The kernel groups incident faces into smoothing clusters only when their normals are
     // pairwise within 60 degrees, so a vertex normal stays within 60 degrees of every face
     // that produced it and the dot product is at least 0.5 before rounding. Requiring more
     // than a bare positive value keeps hard creases (cap rims, bevels) from being averaged
     // into a normal that merely happens to lean the right way; 0.4 allows for the 6-decimal
     // rounding of positions and normals.
     assert.ok(agree>=.4,'triangle '+(offset/3)+' corner '+corner+' of '+part.id+' winds against its own normals: '+agree);
    }
   }
  }
 }
});

test('triangles are non-degenerate and bounds equal the transformed extent',()=>{
 for(const kind of KINDS){
  const geometry=createVehicleGeometry(kind);
  const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
  for(const part of geometry.components){
   for(let offset=0;offset<part.indices.length;offset+=3)assert.ok(face(part.positions,part.indices,offset).area>5e-9,'degenerate triangle in '+part.id);
   const translation=part.transform.translation;
   for(let i=0;i<part.positions.length;i+=3)for(const axis of [0,1,2]){
    const value=part.positions[i+axis]+translation[axis];
    if(value<min[axis])min[axis]=value;
    if(value>max[axis])max[axis]=value;
   }
  }
  for(const axis of [0,1,2]){
   assert.ok(Math.abs(min[axis]-geometry.bounds.min[axis])<1e-6,'bounds.min['+axis+'] matches the vertices');
   assert.ok(Math.abs(max[axis]-geometry.bounds.max[axis])<1e-6,'bounds.max['+axis+'] matches the vertices');
  }
 }
});

test('components are component-local and placed only by their transform',()=>{
 for(const kind of KINDS){
  const geometry=createVehicleGeometry(kind);
  for(const part of geometry.components){
   assert.equal(part.positions.length>0,true);
   for(const axis of [0,1,2]){
    let low=Infinity,high=-Infinity;
    for(let i=axis;i<part.positions.length;i+=3){
     if(part.positions[i]<low)low=part.positions[i];
     if(part.positions[i]>high)high=part.positions[i];
    }
    assert.ok(high>0,'component '+part.id+' has no extent on axis '+axis);
    if(part.wheel){
     // Wheels are authored around their pivot, which is the rotation origin, not the centre
     // of their own bounds, so only the pivot itself is guaranteed.
     assert.ok(low<=0&&high>=0,'wheel '+part.id+' does not straddle its pivot on axis '+axis);
     assert.deepEqual(part.transform.translation,part.wheel.pivot);
    }else{
     assert.ok(Math.abs(low+high)<1e-4,'component '+part.id+' is not centred on its transform on axis '+axis);
    }
   }
  }
 }
});

test('four wheels expose authored pivots, individual radii and valid spokes',()=>{
 for(const kind of KINDS){
  const geometry=createVehicleGeometry(kind);
  const wheels=geometry.components.filter(part=>part.wheel);
  const tyres=wheels.filter(part=>part.id.startsWith('tyre-')),rims=wheels.filter(part=>part.id.startsWith('rim-'));
  assert.equal(wheels.length,8,'one tyre and one rim per corner');
  assert.equal(tyres.length,4);
  assert.equal(rims.length,4);
  assert.equal(new Set(wheels.map(part=>part.group)).size,4,'one group per corner');
  assert.equal(new Set(wheels.map(part=>part.wheel.pivot.join(','))).size,4,'four distinct pivots');
  assert.equal(new Set(tyres.map(part=>part.wheel.radius)).size,2,'front and rear tyres differ in radius');
  const zs=wheels.map(part=>part.wheel.pivot[2]);
  assert.ok(zs.some(value=>value>0)&&zs.some(value=>value<0),'left and right corners');
  assert.equal(new Set(zs.map(value=>Math.abs(value))).size,1,'mirrored track width');
  for(const part of wheels){
   const wheel=part.wheel;
   assert.equal(wheel.axle,'z');
   assert.ok(Math.abs(wheel.pivot[1]-wheel.radius)<1e-6,'pivot height equals the rolling radius');
   assert.ok(Number.isInteger(wheel.spokes)&&wheel.spokes>=6&&wheel.spokes%2===0,'authored spoke count');
   assert.deepEqual(part.transform.translation,wheel.pivot.map(value=>value||0),'the wheel spins about its own pivot');
   for(const peer of wheels.filter(other=>other.group===part.group)){
    assert.equal(peer.wheel.radius,wheel.radius);
    assert.equal(peer.wheel.spokes,wheel.spokes);
    assert.deepEqual(peer.wheel.pivot,wheel.pivot);
   }
  }
  for(const part of tyres){
   let reach=0;
   for(let i=0;i<part.positions.length;i+=3)reach=Math.max(reach,Math.hypot(part.positions[i],part.positions[i+1]));
   assert.ok(Math.abs(reach-part.wheel.radius)<part.wheel.radius*.01,'tyre reach matches the declared radius');
  }
  for(const part of rims){
   let reach=0;
   for(let i=0;i<part.positions.length;i+=3)reach=Math.max(reach,Math.hypot(part.positions[i],part.positions[i+1]));
   assert.ok(reach<part.wheel.radius,'the rim sits inside the tyre');
   assert.ok(reach>part.wheel.radius*.5,'the rim spans the wheel face');
   assert.ok(part.indices.length/3>=part.wheel.spokes*12,'every spoke is tessellated');
  }
 }
});

test('the domain architecture never alters the authored coachwork',()=>{
 assert.equal(architectures.length,5);
 assert.deepEqual([...VEHICLE_KINDS].sort(),Object.keys(types).sort());
 const profiles=new Map();
 for(const kind of KINDS){
  const reference=JSON.stringify(createVehicleGeometry(kind));
  for(const architecture of architectures){
   const project=template(kind,architecture);
   assert.equal(project.kind,kind);
   assert.equal(JSON.stringify(createVehicleGeometry(project.kind)),reference,'architecture '+architecture+' changed '+kind);
  }
  profiles.set(kind,reference);
 }
 assert.equal(profiles.size,4);
 assert.equal(new Set(profiles.values()).size,4,'four authored shapes, not twenty');
});

test('multiple explodable body meshes keep the engineering picking groups',()=>{
 for(const kind of KINDS){
  const geometry=createVehicleGeometry(kind);
  const groups=new Set(geometry.components.map(part=>part.group));
  assert.ok(groups.size>=8,'assemblies are grouped');
  const paint=geometry.components.filter(part=>part.role==='paint');
  assert.ok(paint.length>=2,'more than one painted body mesh');
  assert.ok(geometry.components.filter(part=>part.explodeOffset.some(value=>value!==0)).length>=6,'assemblies are deliberately explodable');
  assert.ok(geometry.components.some(part=>part.id==='body-lower'&&part.group==='body'));
  assert.ok(geometry.components.some(part=>part.id==='body-roof'&&part.group==='roof'));
  assert.ok(geometry.components.some(part=>part.role==='interior'));
  assert.ok(geometry.components.some(part=>part.id==='chassis'));
  assert.ok(geometry.components.some(part=>part.id==='powertrain'));
  assert.ok(geometry.components.some(part=>part.id==='seams'),'panel shut lines');
  assert.ok(geometry.components.some(part=>part.id.startsWith('arch-')),'wheel arches');
  assert.ok(geometry.components.some(part=>part.id.startsWith('pillars-')),'pillars');
  assert.equal(geometry.components.filter(part=>part.role==='glass').length,4);
  assert.equal(geometry.components.filter(part=>part.role==='lamp').length,2);
  assert.equal(geometry.components.filter(part=>part.role==='tail-lamp').length,2);
  assert.equal(geometry.components.filter(part=>part.role==='rubber').length,4);
  assert.ok(geometry.components.filter(part=>part.role==='metal').length>=5);
  assert.equal(geometry.components.some(part=>part.id==='body-cargo'),kind==='Commercial','only the commercial body carries a cargo shell');
  assert.equal(geometry.components.some(part=>part.id==='roof-rails'),kind==='Hybrid','only the crossover carries roof rails');
  assert.equal(geometry.components.some(part=>part.role==='grille'),kind!=='EV','the electric car has a closed fascia');
 }
});

test('the document is JSON-safe data with no functions, cycles or non-finite numbers',()=>{
 for(const kind of KINDS){
  const geometry=createVehicleGeometry(kind);
  plain(geometry,kind);
  assert.equal(Object.getPrototypeOf(geometry),Object.prototype);
  for(const part of geometry.components){
   assert.equal(Object.getPrototypeOf(part),Object.prototype);
   assert.equal(Object.getPrototypeOf(part.transform),Object.prototype);
   assert.ok(Array.isArray(part.positions)&&Array.isArray(part.normals)&&Array.isArray(part.indices)&&Array.isArray(part.uvs));
   if(part.wheel){
    assert.equal(Object.getPrototypeOf(part.wheel),Object.prototype);
    assert.deepEqual(Object.keys(part.wheel).sort(),['axle','pivot','radius','spokes']);
   }
  }
  assert.deepEqual(clone(geometry),geometry);
  assert.equal(JSON.stringify(geometry).length,JSON.stringify(clone(geometry)).length);
 }
});

test('detailed fictional vehicle groups expose cabin, brakes, suspension, powertrain and sensor assemblies',()=>{for(const kind of KINDS){const x=createVehicleGeometry(kind);for(const id of ['front-seats','dashboard','steering-control','brake-discs','suspension','powertrain-detail','sensor-housings'])assert.ok(x.components.some(p=>p.id===id),kind+': '+id);assert.equal(x.components.some(p=>p.id==='rear-seat'),kind!=='Commercial');}});

 test('high tessellation retains component identity and bounded silhouette for all four kinds',()=>{
 for(const kind of KINDS){const low=createVehicleGeometry(kind,{detail:'low'}),standard=createVehicleGeometry(kind),high=createVehicleGeometry(kind,{detail:'high'});
 assert.ok(triangles(high)>triangles(standard)&&triangles(standard)>triangles(low));
 assert.ok(triangles(high)<=geometryLimits.triangles.high);assert.ok(byteFloor(high)<geometryLimits.bytes);assert.ok(high.components.length<=geometryLimits.components);
 assert.deepEqual(high.components.map(p=>p.id),standard.components.map(p=>p.id));assert.deepEqual(low.components.map(p=>p.id),standard.components.map(p=>p.id));
 for(const bound of ['min','max'])for(const axis of [0,1,2])assert.ok(Math.abs(high.bounds[bound][axis]-standard.bounds[bound][axis])<.06);
 }
 });

test('fictional reference lamps use separate authored front and rear optical materials',()=>{
 for(const kind of VEHICLE_KINDS)for(const detail of DETAIL_LEVELS){
  const model=createVehicleGeometry(kind,{detail});
  const head=model.components.filter(p=>p.id.startsWith('lamp-head-')),rear=model.components.filter(p=>p.id.startsWith('lamp-tail-'));
  assert.equal(head.length,2);assert.equal(rear.length,2);
  assert.ok(head.every(p=>p.role==='lamp'));assert.ok(rear.every(p=>p.role==='tail-lamp'));
  const front=model.materials.lamp,tail=model.materials['tail-lamp'];
  assert.equal(front.metallic,0);assert.equal(tail.metallic,0);
  assert.ok(front.emissive.every(v=>v>=.75&&v<=1));
  assert.ok(tail.emissive[0]>tail.emissive[1]*10&&tail.emissive[0]>tail.emissive[2]*10);
  assert.ok(tail.baseColor[0]>tail.baseColor[1]*10);
 }
});

// Tileable procedural charts must remain usable after the GLB float32 conversion.
test('all authored faces have noncollapsed, consistently oriented UV charts at every detail',()=>{
 for(const kind of VEHICLE_KINDS)for(const detail of DETAIL_LEVELS){
  const model=createVehicleGeometry(kind,{detail});
  assert.ok(byteFloor(model)<geometryLimits.bytes);
  for(const part of model.components){
   const uv=new Float32Array(part.uvs);
   for(let i=0;i<part.indices.length;i+=3){
    const [a,b,c]=part.indices.slice(i,i+3).map(v=>v*2);
    const area=(uv[b]-uv[a])*(uv[c+1]-uv[a+1])-(uv[b+1]-uv[a+1])*(uv[c]-uv[a]);
    assert.ok(area>0,kind+' / '+detail+' / '+part.id+' / triangle '+i/3);
   }
  }
 }
});
