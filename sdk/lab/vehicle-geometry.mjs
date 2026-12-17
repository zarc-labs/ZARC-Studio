// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// Premium procedural vehicle geometry kernel. Pure, deterministic, engine-neutral ESM:
// no dependencies, no DOM, no fetch, no GPU objects, no Math.random and no clock reads.

/* Coordinate and winding contract
   - Right-handed, Y-up, metres. +x is forward, +y is up, +z completes x cross y = z.
   - Every component is authored counter-clockwise as seen from outside, so the geometric
     face normal of a triangle (cross of its first edge with its second) agrees with the
     declared vertex normals and points away from the vehicle.
   - A consumer that mirrors z into a left-handed scene must negate the z component of
     positions, normals and wheel pivots, and reverse each triangle's second and third
     index exactly once. Reversing twice, or mirroring without reversing, inverts faces.
   - positions, normals and uvs are component-local. transform.translation places the
     component in vehicle space. bounds and wheel.pivot are in vehicle space.
   - Wheel metadata is authored per corner, never guessed from a part name:
     {radius, axle:'z', pivot:[x,y,z], spokes}. pivot is the wheel centre in vehicle space
     and is also that component's transform origin, so a rotation about pivot[2] spins that
     one wheel and a rotation about pivot[1] steers it; spokes is the authored rim spoke
     count. */

export const VEHICLE_KINDS=Object.freeze(['EV','ICE','Hybrid','Commercial']);
export const DETAIL_LEVELS=Object.freeze(['low','standard','high']);
export const geometryLimits=Object.freeze({components:48,triangles:{low:12000,standard:32000,high:48000},bytes:8388608});

const TAU=Math.PI*2;
const round=value=>{const out=+value.toFixed(6);return out===0?0:out};
const sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const length=a=>Math.hypot(a[0],a[1],a[2]);
const unit=a=>{const l=length(a);return l>1e-12?[a[0]/l,a[1]/l,a[2]/l]:[0,1,0]};
const mix=(a,b,t)=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,a[2]+(b[2]-a[2])*t];

// Monotone-in-x control stations with smoothstep easing, so silhouettes are curved
// rather than piecewise linear while staying exactly reproducible.
function stations(points){
 const first=points[0],last=points[points.length-1];
 return x=>{
  if(x<=first[0])return first[1];
  if(x>=last[0])return last[1];
  for(let i=1;i<points.length;i++){
   if(x<=points[i][0]){
    const [x0,v0]=points[i-1],[x1,v1]=points[i];
    const u=(x-x0)/(x1-x0);
    return v0+(v1-v0)*u*u*(3-2*u);
   }
  }
  return last[1];
 };
}

const soup=()=>({position:[],uv:[],index:[]});
function tri(s,a,b,c){
 const base=s.position.length/3;
 s.position.push(a[0],a[1],a[2],b[0],b[1],b[2],c[0],c[1],c[2]);
 s.uv.push(0,0,1,0,1,1);
 s.index.push(base,base+1,base+2);
}
function quad(s,a,b,c,d){tri(s,a,b,c);tri(s,a,c,d)}

// Vertices are merged only inside a smoothing group: incident faces whose unit normals are
// pairwise within 60 degrees. A face across a sharper crease gets its own vertex, so the
// averaged normal is never dragged off a face that contributed to it. Because every member
// of a group lies within 60 degrees of every other, the unit sum stays within 60 degrees of
// each member and dot(faceNormal,vertexNormal) >= 0.5 by construction. Beveled silhouettes
// keep their hard section creases instead of being averaged into a sagging surface.
const CREASE_COS=Math.cos(Math.PI/3);

function smooth(s){
 const triangles=s.index.length/3,faceNormal=new Array(triangles),groups=new Map();
 for(let t=0;t<triangles;t++){
  const a=s.index[t*3]*3,b=s.index[t*3+1]*3,c=s.index[t*3+2]*3;
  const n=cross(
   [s.position[b]-s.position[a],s.position[b+1]-s.position[a+1],s.position[b+2]-s.position[a+2]],
   [s.position[c]-s.position[a],s.position[c+1]-s.position[a+1],s.position[c+2]-s.position[a+2]]
  );
  const l=Math.hypot(n[0],n[1],n[2]);
  faceNormal[t]=l>1e-15?[n[0]/l,n[1]/l,n[2]/l]:null;
  for(let corner=t*3;corner<t*3+3;corner++){
   const v=s.index[corner],key=s.position[v*3]+','+s.position[v*3+1]+','+s.position[v*3+2];
   let group=groups.get(key);
   if(!group){group={point:[s.position[v*3],s.position[v*3+1],s.position[v*3+2]],corners:[]};groups.set(key,group)}
   group.corners.push(corner);
  }
 }
 const position=[],uv=[],normals=[],index=new Array(s.index.length).fill(0);
 for(const group of groups.values()){
  const clusters=[];
  for(const corner of group.corners){
   const n=faceNormal[(corner/3)|0];
   let cluster=null;
   if(n){for(const candidate of clusters)if(candidate.normals.every(m=>dot(m,n)>=CREASE_COS)){cluster=candidate;break}}
   else if(clusters.length)cluster=clusters[0];
   if(!cluster){cluster={normals:[],corners:[]};clusters.push(cluster)}
   if(n)cluster.normals.push(n);
   cluster.corners.push(corner);
  }
  for(const cluster of clusters){
   const at=position.length/3;
   position.push(group.point[0],group.point[1],group.point[2]);
   uv.push(s.uv[cluster.corners[0]*2],s.uv[cluster.corners[0]*2+1]);
   let x=0,y=0,z=0;
   for(const n of cluster.normals){x+=n[0];y+=n[1];z+=n[2]}
   const l=Math.hypot(x,y,z);
   if(l>1e-12)normals.push(x/l,y/l,z/l);else normals.push(0,1,0);
   for(const corner of cluster.corners)index[corner]=at;
  }
 }
 s.position=position;s.uv=uv;s.index=index;
 return normals;
}

// One global orientation decision keeps a component self-consistent. Closed shells use the
// signed volume about the origin, which is positive only when all faces point outward.
// Open surfaces use the summed outward projection from a probe point inside the vehicle.
function orient(s,n,probe){
 let sum=0;
 if(probe==='volume'){
  for(let i=0;i<s.index.length;i+=3){
   const a=s.index[i]*3,b=s.index[i+1]*3,c=s.index[i+2]*3;
   sum+=dot([s.position[a],s.position[a+1],s.position[a+2]],cross([s.position[b],s.position[b+1],s.position[b+2]],[s.position[c],s.position[c+1],s.position[c+2]]));
  }
 }else{
  for(let i=0;i<s.position.length;i+=3)sum+=n[i]*(s.position[i]-probe[0])+n[i+1]*(s.position[i+1]-probe[1])+n[i+2]*(s.position[i+2]-probe[2]);
 }
 if(sum<0){
  for(let i=0;i<s.index.length;i+=3){const swap=s.index[i+1];s.index[i+1]=s.index[i+2];s.index[i+2]=swap}
  for(let i=0;i<n.length;i++)n[i]=-n[i];
 }
}

function boundsOf(position){
 const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
 for(let i=0;i<position.length;i+=3)for(let axis=0;axis<3;axis++){
  const v=position[i+axis];
  if(v<min[axis])min[axis]=v;
  if(v>max[axis])max[axis]=v;
 }
 return {min,max};
}

// A closed, watertight loft of superellipse sections along x. Rounding exponents above two
// give the beveled, tapered body surfaces; caps are fans so the shell stays manifold.
function shellLoft(s,{from,to,sections,ring,width,bottom,top,exponent}){
 const grid=[];
 for(let i=0;i<sections;i++){
  const t=sections>1?i/(sections-1):0,x=from+(to-from)*t;
  const w=Math.max(.001,width(x)),b=bottom(x),tp=Math.max(b+.02,top(x)),e=Math.max(2,exponent(x));
  const cy=(b+tp)/2,h=(tp-b)/2,row=[];
  for(let j=0;j<ring;j++){
   const a=j/ring*TAU,c=Math.cos(a),sn=Math.sin(a);
   row.push([x,cy+Math.sign(sn)*Math.pow(Math.abs(sn),2/e)*h,Math.sign(c)*Math.pow(Math.abs(c),2/e)*w]);
  }
  grid.push(row);
 }
 for(let i=0;i<sections-1;i++)for(let j=0;j<ring;j++){
  const k=(j+1)%ring;
  quad(s,grid[i][j],grid[i+1][j],grid[i+1][k],grid[i][k]);
 }
 for(const [index,front] of [[0,false],[sections-1,true]]){
  const row=grid[index],centre=row.reduce((a,p)=>[a[0]+p[0]/ring,a[1]+p[1]/ring,a[2]+p[2]/ring],[0,0,0]);
  for(let j=0;j<ring;j++){
   const k=(j+1)%ring;
   if(front)tri(s,centre,row[k],row[j]);
   else tri(s,centre,row[j],row[k]);
  }
 }
}

// Bilinear panel with a signed bulge so glazing and lamp lenses read as curved surfaces.
// Quads are emitted already wound outward, so a panel can share a component with closed
// shells without the whole-component orientation vote disagreeing with itself.
function curvedPanel(s,corners,nu,nv,bulge,probe){
 const n=unit(cross(sub(corners[1],corners[0]),sub(corners[3],corners[0])));
 const centre=mix(mix(corners[0],corners[1],.5),mix(corners[3],corners[2],.5),.5);
 const flip=dot(n,sub(centre,probe))<0,outward=flip?n.map(v=>-v):n;
 const at=(u,v)=>{
  const p=mix(mix(corners[0],corners[1],u),mix(corners[3],corners[2],u),v);
  const k=Math.sin(Math.PI*u)*Math.sin(Math.PI*v)*bulge;
  return [p[0]+outward[0]*k,p[1]+outward[1]*k,p[2]+outward[2]*k];
 };
 for(let i=0;i<nu;i++)for(let j=0;j<nv;j++){
  const a=at(i/nu,j/nv),b=at((i+1)/nu,j/nv),c=at((i+1)/nu,(j+1)/nv),d=at(i/nu,(j+1)/nv);
  if(flip)quad(s,a,d,c,b);else quad(s,a,b,c,d);
 }
}

// Rectangular prism between two points: pillars, spokes, seams, rails and body members.
function beam(s,from,to,width,depth,up=[0,1,0]){
 const axis=unit(sub(to,from));
 let side=cross(up,axis);
 if(length(side)<1e-6)side=cross([1,0,0],axis);
 side=unit(side);
 const vertical=unit(cross(axis,side));
 const corner=(point,sw,uv)=>[
  point[0]+side[0]*sw*width/2+vertical[0]*uv*depth/2,
  point[1]+side[1]*sw*width/2+vertical[1]*uv*depth/2,
  point[2]+side[2]*sw*width/2+vertical[2]*uv*depth/2
 ];
 const p=[[corner(from,-1,-1),corner(from,-1,1),corner(from,1,1),corner(from,1,-1)],
          [corner(to,-1,-1),corner(to,-1,1),corner(to,1,1),corner(to,1,-1)]];
 quad(s,p[0][0],p[0][1],p[0][2],p[0][3]);
 quad(s,p[1][3],p[1][2],p[1][1],p[1][0]);
 quad(s,p[0][0],p[1][0],p[1][1],p[0][1]);
 quad(s,p[0][2],p[1][2],p[1][3],p[0][3]);
 quad(s,p[0][0],p[0][3],p[1][3],p[1][0]);
 quad(s,p[0][1],p[1][1],p[1][2],p[0][2]);
}

function box(s,centre,size){beam(s,[centre[0]-size[0]/2,centre[1],centre[2]],[centre[0]+size[0]/2,centre[1],centre[2]],size[2],size[1])}

// Revolve a closed (radius, axial-offset) profile around the z axis through the centre.
function revolve(s,centre,profile,segments){
 for(let i=0;i<segments;i++)for(let j=0;j<profile.length;j++){
  const p0=profile[j],p1=profile[(j+1)%profile.length];
  const a0=Math.cos(i/segments*TAU),b0=Math.sin(i/segments*TAU),a1=Math.cos((i+1)/segments*TAU),b1=Math.sin((i+1)/segments*TAU);
  quad(s,
   [centre[0]+a0*p0[0],centre[1]+b0*p0[0],centre[2]+p0[1]],
   [centre[0]+a1*p0[0],centre[1]+b1*p0[0],centre[2]+p0[1]],
   [centre[0]+a1*p1[0],centre[1]+b1*p1[0],centre[2]+p1[1]],
   [centre[0]+a0*p1[0],centre[1]+b0*p1[0],centre[2]+p1[1]]);
 }
}

// Closed disc with a z-axis thickness: hub faces and rim lips.
function disc(s,centre,radius,halfDepth,segments){
 const front=[],back=[];
 for(let i=0;i<segments;i++){
  const a=i/segments*TAU;
  front.push([centre[0]+Math.cos(a)*radius,centre[1]+Math.sin(a)*radius,centre[2]+halfDepth]);
  back.push([centre[0]+Math.cos(a)*radius,centre[1]+Math.sin(a)*radius,centre[2]-halfDepth]);
 }
 const fc=[centre[0],centre[1],centre[2]+halfDepth],bc=[centre[0],centre[1],centre[2]-halfDepth];
 for(let i=0;i<segments;i++){
  const j=(i+1)%segments;
  tri(s,fc,front[i],front[j]);
  tri(s,bc,back[j],back[i]);
  quad(s,front[i],back[i],back[j],front[j]);
 }
}

// Closed rectangular tube swept over an arc: wheel arches that clear the tyres.
function archBand(s,{centre,radius,thickness,halfWidth,from,to,segments}){
 const inner=radius-thickness/2,outer=radius+thickness/2,rings=[];
 for(let i=0;i<=segments;i++){
  const a=from+(to-from)*i/segments,c=Math.cos(a),sn=Math.sin(a);
  rings.push([
   [centre[0]+c*outer,centre[1]+sn*outer,centre[2]-halfWidth],
   [centre[0]+c*outer,centre[1]+sn*outer,centre[2]+halfWidth],
   [centre[0]+c*inner,centre[1]+sn*inner,centre[2]+halfWidth],
   [centre[0]+c*inner,centre[1]+sn*inner,centre[2]-halfWidth]
  ]);
 }
 for(let i=0;i<segments;i++){
  const a=rings[i],b=rings[i+1];
  for(let k=0;k<4;k++){const n=(k+1)%4;quad(s,a[k],b[k],b[n],a[n])}
 }
 const first=rings[0],last=rings[segments];
 quad(s,first[0],first[1],first[2],first[3]);
 quad(s,last[3],last[2],last[1],last[0]);
}

// Deterministic tessellation budgets. Both levels stay far below the 32 000-triangle
// standard cap so one vehicle remains a small fraction of the 8 MiB asset admission.
const DETAIL={
 low:{sections:14,ring:12,roofSections:10,arch:8,wheel:18,rim:14,spokes:6,panelU:2,panelV:2,glassRun:.68},
 standard:{sections:22,ring:18,roofSections:16,arch:14,wheel:26,rim:22,spokes:10,panelU:4,panelV:3,glassRun:.62},
 high:{sections:40,ring:36,roofSections:28,arch:28,wheel:48,rim:40,spokes:10,panelU:8,panelV:6,glassRun:.62}
};

/* Four authored silhouettes. The domain architecture is deliberately absent: architecture
   changes the ECU graph, never the coachwork, so there are four shapes and not twenty. */
const SHAPES={
 EV:{
  width:1.90,axles:[1.46,-1.50],radii:[.352,.356],tireWidth:.235,paint:[.34,.42,.52,1],
  body:{rear:-2.46,front:2.46,
   halfWidth:[[-2.46,.58],[-2.34,.80],[-2.10,.906],[-1.60,.945],[-.40,.95],[1.30,.945],[2.10,.885],[2.34,.76],[2.46,.52]],
   bottom:[[-2.46,.40],[-2.20,.30],[-1.90,.255],[-1.20,.225],[1.20,.225],[1.90,.255],[2.20,.30],[2.46,.42]],
   top:[[-2.46,.88],[-2.34,.955],[-2.10,1.00],[-1.30,1.005],[.20,.995],[.95,.965],[1.60,.935],[2.10,.885],[2.46,.74]],
   exponent:[[-2.46,3.6],[-1.6,5.2],[0,5.6],[1.6,5.0],[2.46,3.4]]},
  cabin:{from:-1.62,to:1.10,widthScale:.85,
   roof:[[-1.62,1.01],[-1.20,1.18],[-.70,1.33],[-.05,1.40],[.50,1.32],[1.10,1.03]]},
  fascia:{width:.80,height:.26,centre:.56}
 },
 ICE:{
  width:1.84,axles:[1.40,-1.44],radii:[.338,.342],tireWidth:.225,paint:[.34,.20,.19,1],
  body:{rear:-2.35,front:2.35,
   halfWidth:[[-2.35,.62],[-2.20,.82],[-1.95,.895],[-1.40,.915],[-.30,.92],[1.20,.915],[1.95,.88],[2.20,.78],[2.35,.56]],
   bottom:[[-2.35,.42],[-2.10,.30],[-1.75,.26],[-1.10,.235],[1.10,.235],[1.78,.26],[2.10,.31],[2.35,.44]],
   top:[[-2.35,.90],[-2.20,.965],[-1.95,1.00],[-1.10,1.005],[.20,.995],[.90,.975],[1.70,.945],[2.10,.90],[2.35,.80]],
   exponent:[[-2.35,4.0],[-1.5,5.4],[0,5.4],[1.5,4.8],[2.35,3.6]]},
  cabin:{from:-1.10,to:1.02,widthScale:.86,
   roof:[[-1.10,1.02],[-.92,1.30],[-.55,1.44],[-.12,1.47],[.35,1.40],[.80,1.16],[1.02,1.02]]},
  grille:{width:1.02,height:.30,centre:.60}
 },
 Hybrid:{
  width:1.92,axles:[1.38,-1.42],radii:[.360,.364],tireWidth:.235,paint:[.23,.34,.31,1],
  body:{rear:-2.39,front:2.39,
   halfWidth:[[-2.39,.64],[-2.24,.84],[-1.98,.925],[-1.40,.95],[-.30,.955],[1.20,.95],[1.98,.915],[2.24,.82],[2.39,.58]],
   bottom:[[-2.39,.44],[-2.12,.32],[-1.80,.275],[-1.15,.25],[1.15,.25],[1.82,.275],[2.12,.32],[2.39,.46]],
   top:[[-2.39,.94],[-2.24,1.06],[-1.98,1.10],[-1.20,1.12],[.30,1.10],[1.00,1.06],[1.75,1.00],[2.15,.94],[2.39,.82]],
   exponent:[[-2.39,4.2],[-1.5,5.2],[0,5.4],[1.5,4.8],[2.39,3.8]]},
  cabin:{from:-1.78,to:1.12,widthScale:.87,
   roof:[[-1.78,1.56],[-1.30,1.62],[-.60,1.66],[.20,1.65],[.70,1.50],[1.12,1.13]]},
  grille:{width:.80,height:.24,centre:.64},rails:true
 },
 Commercial:{
  width:2.02,axles:[1.78,-1.58],radii:[.372,.382],tireWidth:.255,paint:[.70,.72,.75,1],
  body:{rear:-2.81,front:2.81,
   halfWidth:[[-2.81,.78],[-2.66,.94],[-2.40,1.00],[-1.40,1.01],[.60,1.01],[1.30,.995],[2.00,.95],[2.45,.86],[2.81,.66]],
   bottom:[[-2.81,.46],[-2.55,.34],[-2.20,.30],[-1.20,.285],[1.40,.285],[2.10,.31],[2.55,.36],[2.81,.48]],
   top:[[-2.81,.94],[-2.66,1.19],[-2.40,1.21],[-1.40,1.22],[.60,1.21],[1.20,1.19],[1.70,1.12],[2.20,1.02],[2.81,.90]],
   exponent:[[-2.81,4.6],[-1.5,5.6],[0,5.8],[1.5,5.0],[2.81,4.0]]},
  cabin:{from:.55,to:1.72,widthScale:.93,
   roof:[[.55,2.30],[1.00,2.28],[1.35,2.14],[1.72,1.24]]},
  cargo:{from:-2.78,to:.55,bottom:1.18,top:2.32,widthScale:.995},
  grille:{width:1.10,height:.34,centre:.70}
 }
};

// One material per authored role. alpha rides in baseColor[3] as in glTF; doubleSided is
// declared rather than inferred, so glass is the only two-sided surface in the kernel.
function materialsFor(kind){
 return {
  paint:{baseColor:SHAPES[kind].paint.slice(),metallic:.68,roughness:.26,doubleSided:false},
  glass:{baseColor:[.30,.44,.50,.42],metallic:.08,roughness:.06,doubleSided:true},
  rubber:{baseColor:[.045,.05,.055,1],metallic:.02,roughness:.94,doubleSided:false},
  metal:{baseColor:[.62,.66,.72,1],metallic:.95,roughness:.2,doubleSided:false},
  lamp:{baseColor:[.86,.92,1,.92],metallic:0,roughness:.12,doubleSided:false,emissive:[.78,.86,.95]},
  'tail-lamp':{baseColor:[.52,.025,.018,.92],metallic:0,roughness:.15,doubleSided:false,emissive:[.65,.018,.012]},
  trim:{baseColor:[.10,.12,.15,1],metallic:.42,roughness:.52,doubleSided:false},
  interior:{baseColor:[.075,.085,.10,1],metallic:.05,roughness:.82,doubleSided:false},
  grille:{baseColor:[.065,.075,.09,1],metallic:.62,roughness:.38,doubleSided:false}
 };
}

// Assign stable six-direction texture charts. Split vertices only at chart seams;
// the original smoothed normals and triangle winding remain unchanged.
// A dominant face projection avoids collapsed UVs on vertical or curved surfaces.
// Charts intentionally overlap for tileable procedural materials, not baked textures.
function chartSurface(positions,normals,indices){
 const extent=boundsOf(positions),span=extent.max.map((n,i)=>n-extent.min[i]);
 const result={positions:[],normals:[],indices:[],uvs:[]},vertices=new Map();
 for(let offset=0;offset<indices.length;offset+=3){
  const triangle=indices.slice(offset,offset+3),points=triangle.map(i=>positions.slice(i*3,i*3+3));
  const n=cross(sub(points[1],points[0]),sub(points[2],points[0]));
  const axis=[0,1,2].reduce((best,i)=>Math.abs(n[i])>Math.abs(n[best])?i:best,0);
  const negative=n[axis]<0,u=(axis+1)%3,v=(axis+2)%3;
  for(const i of triangle){
   const key=i+':'+axis+':'+Number(negative);
   if(!vertices.has(key)){
    const index=result.positions.length/3,point=positions.slice(i*3,i*3+3);
    const x=span[u]?(point[u]-extent.min[u])/span[u]:0;
    const y=span[v]?(point[v]-extent.min[v])/span[v]:0;
    result.positions.push(...point);result.normals.push(...normals.slice(i*3,i*3+3));
    result.uvs.push(negative?1-x:x,y);vertices.set(key,index);
   }
   result.indices.push(vertices.get(key));
  }
 }
 return result;
}
// Finish one component: split vertices at creases, orient outward, recentre and round.
function component(spec,s,probe,origin){
 if(!s.index.length)throw new Error('Empty geometry component: '+spec.id);
 const normals=smooth(s);
 orient(s,normals,probe);
 const extent=boundsOf(s.position);
 const centre=(origin??[(extent.min[0]+extent.max[0])/2,(extent.min[1]+extent.max[1])/2,(extent.min[2]+extent.max[2])/2]).map(round);
 const out={
  id:spec.id,name:spec.name,role:spec.role,group:spec.group,
  transform:{translation:centre},
  ...chartSurface(s.position.map((v,i)=>round(v-centre[i%3])),normals.map(round),s.index),
  explodeOffset:spec.explodeOffset.slice()
 };
 if(spec.wheel)out.wheel={radius:round(spec.wheel.radius),axle:'z',pivot:spec.wheel.pivot.map(round),spokes:spec.wheel.spokes};
 return out;
}

const ROOF_EXPONENT=5.4;
const SIDES=[[1,'left'],[-1,'right']];

function assemble(kind,shape,detail){
 const d=DETAIL[detail];
 const halfWidth=stations(shape.body.halfWidth),bottom=stations(shape.body.bottom);
 const belt=stations(shape.body.top),exponent=stations(shape.body.exponent);
 const roofCurve=stations(shape.cabin.roof);
 const roof=x=>Math.max(belt(x)+.05,roofCurve(x));
 const cabinWidth=x=>halfWidth(x)*shape.cabin.widthScale;
 // Surface half-width of the greenhouse shell at a given station and height, so glazing
 // is placed on the authored cabin surface instead of a guessed box.
 const roofHalf=(x,y)=>{
  const w=cabinWidth(x),b=belt(x)+.02,t=roof(x),cy=(b+t)/2,h=Math.max(.001,(t-b)/2);
  const q=Math.min(1,Math.abs((y-cy)/h));
  return w*Math.pow(Math.max(0,1-Math.pow(q,ROOF_EXPONENT)),1/ROOF_EXPONENT);
 };
 // The same evaluation on the lower body, so sills, shut lines and mirrors land on the
 // painted surface instead of floating outside it or sinking inside it.
 const bodyHalf=(x,y)=>{
  const w=halfWidth(x),b=bottom(x),t=belt(x),cy=(b+t)/2,h=Math.max(.001,(t-b)/2);
  const e=Math.max(2,exponent(x)),q=Math.min(1,Math.abs((y-cy)/h));
  return w*Math.pow(Math.max(0,1-Math.pow(q,e)),1/e);
 };
 const glassZ=(x,y,offset)=>roofHalf(x,y)+offset;
 const probe=[0,.9,0];
 const parts=[];
 const add=(spec,s,options={})=>parts.push(component(spec,s,options.probe??probe,options.origin));
 const front=shape.body.front,rear=shape.body.rear;

 // Shells ------------------------------------------------------------------------------
 const lower=soup();
 shellLoft(lower,{from:rear,to:front,sections:d.sections,ring:d.ring,width:halfWidth,bottom,top:belt,exponent});
 add({id:'body-lower',name:'Lower body shell',role:'paint',group:'body',explodeOffset:[0,0,0]},lower,{probe:'volume'});

 if(shape.cargo){
  const cargo=soup();
  shellLoft(cargo,{from:shape.cargo.from,to:shape.cargo.to,sections:d.roofSections,ring:d.ring,width:x=>halfWidth(x)*shape.cargo.widthScale,bottom:()=>shape.cargo.bottom,top:()=>shape.cargo.top,exponent:()=>5.8});
  add({id:'body-cargo',name:'Cargo body shell',role:'paint',group:'cargo',explodeOffset:[0,.72,0]},cargo,{probe:'volume'});
 }

 const greenhouse=soup();
 shellLoft(greenhouse,{from:shape.cabin.from,to:shape.cabin.to,sections:d.roofSections,ring:d.ring,width:cabinWidth,bottom:x=>belt(x)+.02,top:roof,exponent:()=>ROOF_EXPONENT});
 add({id:'body-roof',name:'Roof and cant rail structure',role:'paint',group:'roof',explodeOffset:[0,.62,0]},greenhouse,{probe:'volume'});

 // Fictional cabin furnishings are individual inspectable assemblies, not OEM CAD.
 const cabinLength=shape.cabin.to-shape.cabin.from,cabinMid=shape.cabin.from+cabinLength*.5;
 const interior=soup(),floorY=belt(cabinMid)-.24;
 box(interior,[cabinMid,floorY,0],[cabinLength*.80,.045,shape.width*.62]);
 add({id:'interior',name:'Cabin floor and interior base',role:'interior',group:'interior',explodeOffset:[0,.22,0]},interior,{probe:'volume'});
 const seats=soup(),seatX=shape.cabin.from+cabinLength*.54,seatY=belt(seatX)-.12,seatWidth=shape.width*.20,seatLength=Math.min(.48,cabinLength*.34),seatTop=Math.min(roof(seatX)-.095,belt(seatX)+.25);
 for(const side of [-1,1]){const z=side*shape.width*.20;box(seats,[seatX,seatY,z],[seatLength,.11,seatWidth]);beam(seats,[seatX-seatLength*.38,seatY+.045,z],[seatX-seatLength*.54,seatTop-.075,z],seatWidth,.10);box(seats,[seatX-seatLength*.54,seatTop-.05,z],[.12,.10,seatWidth*.48]);}
 add({id:'front-seats',name:'Front seat assemblies',role:'interior',group:'interior-seats',explodeOffset:[0,.56,0]},seats,{probe:'volume'});
 if(kind!=='Commercial'){const rearSeat=soup(),x=shape.cabin.from+cabinLength*.28,y=belt(x)-.10,top=Math.min(roof(x)-.10,belt(x)+.20),l=Math.min(.36,cabinLength*.22);box(rearSeat,[x,y,0],[l,.10,shape.width*.57]);beam(rearSeat,[x-l*.42,y+.04,0],[x-l*.60,top,0],shape.width*.57,.09);add({id:'rear-seat',name:'Rear bench assembly',role:'interior',group:'interior-seats',explodeOffset:[0,.53,0]},rearSeat,{probe:'volume'});}
 const dash=soup(),dashX=shape.cabin.from+cabinLength*.80,dashY=belt(dashX)+.03;
 box(dash,[dashX,dashY,0],[Math.min(.24,cabinLength*.15),.13,shape.width*.62]);
 box(dash,[seatX,seatY+.01,0],[seatLength*.85,.14,.15]);
 add({id:'dashboard',name:'Dashboard and center console',role:'trim',group:'interior-controls',explodeOffset:[.13,.45,0]},dash,{probe:'volume'});
 const steering=soup(),wheelX=dashX-Math.min(.20,cabinLength*.13),wheelY=Math.min(roof(wheelX)-.20,dashY+.11),wheelZ=shape.width*.20,steeringRadius=.145;
 for(let i=0;i<d.wheel;i++){const a=i/d.wheel*TAU,b=(i+1)/d.wheel*TAU;beam(steering,[wheelX,wheelY+Math.cos(a)*steeringRadius,wheelZ+Math.sin(a)*steeringRadius],[wheelX,wheelY+Math.cos(b)*steeringRadius,wheelZ+Math.sin(b)*steeringRadius],.025,.025,[1,0,0]);}
 box(steering,[wheelX,wheelY,wheelZ],[.065,.08,.08]);beam(steering,[wheelX,wheelY,wheelZ],[dashX,wheelY-.045,wheelZ],.04,.04);
 add({id:'steering-control',name:'Steering wheel and column',role:'trim',group:'interior-controls',explodeOffset:[.1,.44,0]},steering,{probe:'volume'});

 // Glazing -----------------------------------------------------------------------------
 const run=d.glassRun,wsLow=shape.cabin.to-.02,wsHigh=shape.cabin.to-run;
 const wsBase=x=>belt(x)+.045,wsTop=x=>roof(x)-.02;
 const windscreen=soup();
 curvedPanel(windscreen,[
  [wsLow,wsBase(wsLow),-glassZ(wsLow,wsBase(wsLow),.010)],
  [wsLow,wsBase(wsLow),glassZ(wsLow,wsBase(wsLow),.010)],
  [wsHigh,wsTop(wsHigh),glassZ(wsHigh,wsTop(wsHigh),.010)],
  [wsHigh,wsTop(wsHigh),-glassZ(wsHigh,wsTop(wsHigh),.010)]
 ],d.panelU,d.panelV,.016,probe);
 add({id:'glazing-windscreen',name:'Windscreen',role:'glass',group:'glass',explodeOffset:[.10,.46,0]},windscreen);

 const backlight=soup();
 if(shape.cargo){
  const doorX=shape.cargo.from+.02;
  curvedPanel(backlight,[[doorX,1.60,-.52],[doorX,1.60,.52],[doorX,2.06,.52],[doorX,2.06,-.52]],d.panelU,d.panelV,.01,probe);
  add({id:'glazing-rear',name:'Rear door glazing',role:'glass',group:'glass',explodeOffset:[-.10,.46,0]},backlight);
 }else{
  // The rear screen sits on the fastback slope, not at the tapered end of the greenhouse
  // where the loft closes to a cap and the glass would pinch to a point.
  const cabinSpan=shape.cabin.to-shape.cabin.from;
  const blLow=shape.cabin.from+cabinSpan*.05,blHigh=blLow+cabinSpan*.42;
  const blBase=x=>belt(x)+.045,blTop=x=>roof(x)-.02;
  curvedPanel(backlight,[
   [blLow,blBase(blLow),-glassZ(blLow,blBase(blLow),.010)],
   [blLow,blBase(blLow),glassZ(blLow,blBase(blLow),.010)],
   [blHigh,blTop(blHigh),glassZ(blHigh,blTop(blHigh),.010)],
   [blHigh,blTop(blHigh),-glassZ(blHigh,blTop(blHigh),.010)]
  ],d.panelU,d.panelV,.014,probe);
  add({id:'glazing-rear',name:'Rear screen',role:'glass',group:'glass',explodeOffset:[-.10,.46,0]},backlight);
 }

 const inset=(shape.cabin.to-shape.cabin.from)*.16,sx0=shape.cabin.from+inset,sx1=shape.cabin.to-inset;
 for(const [side,name] of SIDES){
  const glass=soup();
  const yLow=x=>belt(x)+.06,yHigh=x=>Math.max(belt(x)+.13,roof(x)-.055);
  const z=(x,y)=>side*(roofHalf(x,y)+.008);
  curvedPanel(glass,[
   [sx0,yLow(sx0),z(sx0,yLow(sx0))],
   [sx1,yLow(sx1),z(sx1,yLow(sx1))],
   [sx1,yHigh(sx1),z(sx1,yHigh(sx1))],
   [sx0,yHigh(sx0),z(sx0,yHigh(sx0))]
  ],d.panelU,d.panelV,.008,probe);
  add({id:'glazing-side-'+name,name:name==='left'?'Left side glazing':'Right side glazing',role:'glass',group:'glass',explodeOffset:[0,.46,side*.10]},glass);
 }

 // Pillars -----------------------------------------------------------------------------
 for(const [side,name] of SIDES){
  const pillars=soup();
  const aY0=belt(wsLow)+.05,aY1=roof(wsHigh)-.01;
  beam(pillars,[wsLow,aY0,side*glassZ(wsLow,aY0,.024)],[wsHigh,aY1,side*glassZ(wsHigh,aY1,.024)],.06,.05);
  const cp=shape.cabin.from+run*.72,cY0=belt(shape.cabin.from+.03)+.05,cY1=roof(cp)-.01;
  beam(pillars,[shape.cabin.from+.03,cY0,side*glassZ(shape.cabin.from+.03,cY0,.024)],[cp,cY1,side*glassZ(cp,cY1,.024)],.055,.045);
  const mid=(shape.cabin.from+shape.cabin.to)/2,bY0=belt(mid)+.05,bY1=roof(mid)-.055;
  beam(pillars,[mid,bY0,side*glassZ(mid,bY0,.024)],[mid,bY1,side*glassZ(mid,bY1,.024)],.05,.04);
  add({id:'pillars-'+name,name:name==='left'?'Left pillars':'Right pillars',role:'trim',group:'pillars',explodeOffset:[0,.50,side*.05]},pillars);
 }

 // Wheel arches ------------------------------------------------------------------------
 for(const [side,name] of SIDES)for(const [axleName,index] of [['front',0],['rear',1]]){
  const arch=soup(),radius=shape.radii[index];
  archBand(arch,{centre:[shape.axles[index],radius,side*(shape.width/2-.03)],radius:radius+.085,thickness:.05,halfWidth:.06,from:.14,to:Math.PI-.14,segments:d.arch});
  add({id:'arch-'+axleName+'-'+name,name:(axleName==='front'?'Front ':'Rear ')+name+' wheel arch',role:'trim',group:'arches',explodeOffset:[0,.16,side*.12]},arch,{probe:'volume'});
 }

 // Wheels, tyres and rims --------------------------------------------------------------
 for(const [side,name] of SIDES)for(const [axleName,index] of [['front',0],['rear',1]]){
  const radius=shape.radii[index],halfTyre=shape.tireWidth/2;
  const pivot=[shape.axles[index],radius,side*(shape.width/2-.12)];
  const tyre=soup();
  revolve(tyre,[pivot[0],pivot[1],pivot[2]],[
   [radius*.997,-halfTyre*.86],[radius*.997,halfTyre*.86],
   [radius*.80,halfTyre],[radius*.68,halfTyre*.94],[radius*.645,halfTyre*.55],
   [radius*.645,-halfTyre*.55],[radius*.68,-halfTyre*.94],[radius*.80,-halfTyre]
  ],d.wheel);
  add({id:'tyre-'+axleName+'-'+name,name:(axleName==='front'?'Front ':'Rear ')+name+' tyre',role:'rubber',group:'wheel-'+axleName+'-'+name,explodeOffset:[0,.12,side*.16],wheel:{radius,pivot,spokes:d.spokes}},tyre,{probe:'volume',origin:pivot});

  const rim=soup(),faceZ=pivot[2]+side*halfTyre*.55,backZ=pivot[2]-side*halfTyre*.62;
  // Backing plate inboard of the spokes, a raised hub on the outboard face, the barrel and
  // spokes standing proud of the hub so the wheel reads as a spoked alloy, not a blank disc.
  disc(rim,[pivot[0],pivot[1],backZ],radius*.62,.018,d.rim);
  disc(rim,[pivot[0],pivot[1],faceZ],radius*.22,.024,d.rim);
  revolve(rim,[pivot[0],pivot[1],pivot[2]],[
   [radius*.60,-halfTyre*.70],[radius*.645,-halfTyre*.70],[radius*.645,halfTyre*.70],[radius*.60,halfTyre*.70]
  ],d.rim);
  for(let i=0;i<d.spokes;i++){
   const a=i/d.spokes*TAU,cos=Math.cos(a),sin=Math.sin(a);
   beam(rim,[pivot[0]+cos*radius*.17,pivot[1]+sin*radius*.17,faceZ],[pivot[0]+cos*radius*.585,pivot[1]+sin*radius*.585,faceZ],.052,.034,[0,0,1]);
  }
  add({id:'rim-'+axleName+'-'+name,name:(axleName==='front'?'Front ':'Rear ')+name+' rim',role:'metal',group:'wheel-'+axleName+'-'+name,explodeOffset:[0,.12,side*.16],wheel:{radius,pivot,spokes:d.spokes}},rim,{probe:'volume',origin:pivot});
 }

 // Front fascia, grille and lamps ------------------------------------------------------
 if(shape.grille){
  const grille=shape.grille,gx=front+.004,half=grille.width/2;
  const low=grille.centre-grille.height/2,high=grille.centre+grille.height/2,frontParts=soup();
  curvedPanel(frontParts,[[gx,low,-half],[gx,low,half],[gx,high,half],[gx,high,-half]],d.panelU,d.panelV,.012,probe);
  const rows=d.spokes>6?5:3;
  for(let i=0;i<rows;i++){
   const y=low+(i+.5)/rows*(high-low);
   beam(frontParts,[gx+.02,y,-half*.92],[gx+.02,y,half*.92],.018,.03);
  }
  add({id:'grille',name:'Front grille and intake',role:'grille',group:'front',explodeOffset:[.16,0,0]},frontParts);
 }else if(shape.fascia){
  const fascia=shape.fascia,gx=front+.004,half=fascia.width/2;
  const low=fascia.centre-fascia.height/2,high=fascia.centre+fascia.height/2,nose=soup();
  curvedPanel(nose,[[gx,low,-half],[gx,low,half],[gx,high,half],[gx,high,-half]],d.panelU,d.panelV,.02,probe);
  add({id:'fascia',name:'Closed front fascia',role:'trim',group:'front',explodeOffset:[.16,0,0]},nose);
 }

 const headY=(bottom(front)+belt(front))/2,tailY=(bottom(rear)+belt(rear))/2;
 for(const [side,name] of SIDES){
  const head=soup(),hz=side*(halfWidth(front)-.20);
  curvedPanel(head,[[front+.004,headY-.055,hz-.15],[front+.004,headY-.055,hz+.15],[front+.004,headY+.055,hz+.15],[front+.004,headY+.055,hz-.15]],d.panelU,d.panelV,.012,probe);
  add({id:'lamp-head-'+name,name:(name==='left'?'Left':'Right')+' headlamp',role:'lamp',group:'lamps',explodeOffset:[.12,0,0]},head);
  const tail=soup(),tz=side*(halfWidth(rear)-.18);
  curvedPanel(tail,[[rear-.004,tailY-.06,tz-.14],[rear-.004,tailY-.06,tz+.14],[rear-.004,tailY+.06,tz+.14],[rear-.004,tailY+.06,tz-.14]],d.panelU,d.panelV,.01,probe);
  add({id:'lamp-tail-'+name,name:(name==='left'?'Left':'Right')+' tail lamp',role:'tail-lamp',group:'lamps',explodeOffset:[-.12,0,0]},tail);
 }

 // Lower body details ------------------------------------------------------------------
 const seams=soup(),seamY=belt(.2)-.03,seamZ=bodyHalf(.2,belt(.2)-.03)+.004;
 for(const [side,name] of SIDES)beam(seams,[-.95,seamY,side*seamZ],[.95,seamY,side*seamZ],.008,.014);
 const hoodX=shape.cabin.to+.12,hoodZ=bodyHalf(hoodX,belt(hoodX)-.03)*.85;
 beam(seams,[hoodX,belt(hoodX)+.006,-hoodZ],[hoodX,belt(hoodX)+.006,hoodZ],.012,.012);
 add({id:'seams',name:'Authored panel shut lines',role:'trim',group:'seams',explodeOffset:[0,.10,0]},seams);

 const rockers=soup(),rockerZ=bodyHalf(0,.30)+.002;
 for(const [side,name] of SIDES)beam(rockers,[-1.25,.30,side*rockerZ],[1.25,.30,side*rockerZ],.04,.09);
 add({id:'rockers',name:'Rocker panels',role:'trim',group:'lower',explodeOffset:[0,-.06,0]},rockers);

 const underbody=soup();
 box(underbody,[0,.245,0],[front-rear-.5,.03,shape.width*.55]);
 add({id:'underbody',name:'Underbody panel',role:'trim',group:'lower',explodeOffset:[0,-.10,0]},underbody,{probe:'volume'});

 // Chassis, powertrain and mirrors -----------------------------------------------------
 const chassis=soup();
 for(const [side,name] of SIDES)box(chassis,[0,.33,side*.40],[(front-rear)*.66,.11,.10]);
 box(chassis,[shape.axles[0],.33,0],[.10,.11,shape.width*.62]);
 box(chassis,[shape.axles[1],.33,0],[.10,.11,shape.width*.62]);
 add({id:'chassis',name:'Ladder chassis',role:'metal',group:'chassis',explodeOffset:[0,-.14,0]},chassis,{probe:'volume'});

 const suspension=soup(),brakes=soup();for(const [axle,x] of shape.axles.entries())for(const side of [-1,1]){const radius=shape.radii[axle],z=side*(shape.width/2-shape.tireWidth*.55);disc(brakes,[x,radius,z],radius*.57,.022,d.rim);beam(suspension,[x-.16,.34,side*.40],[x,radius,z*.85],.06,.045);beam(suspension,[x+.16,.34,side*.40],[x,radius,z*.85],.06,.045);beam(suspension,[x,radius,z*.78],[x,.63,z*.66],.07,.07);}
 add({id:'brake-discs',name:'Reference brake discs',role:'metal',group:'brakes',explodeOffset:[0,-.08,0]},brakes,{probe:'volume'});
 add({id:'suspension',name:'Reference suspension and steering links',role:'metal',group:'suspension',explodeOffset:[0,-.12,0]},suspension,{probe:'volume'});
 const power=soup();
 if(kind==='EV'){
  box(power,[0,.285,0],[2.10,.035,shape.width*.56]);
  box(power,[shape.axles[1],.36,0],[.42,.34,shape.width*.42]);
 }else if(kind==='ICE'){
  box(power,[shape.axles[0]-.62,.52,0],[.62,.42,shape.width*.44]);
  box(power,[shape.axles[0]-1.12,.44,0],[.56,.30,.30]);
 }else if(kind==='Hybrid'){
  box(power,[-.25,.285,0],[1.30,.035,shape.width*.50]);
  box(power,[shape.axles[0]-.10,.50,0],[.50,.36,shape.width*.40]);
 }else{
  box(power,[shape.axles[0]-.55,.55,0],[.70,.46,shape.width*.46]);
  box(power,[-1.55,.42,0],[.90,.34,.34]);
 }
 add({id:'powertrain',name:kind==='EV'?'Battery pack and drive unit':'Powertrain assembly',role:'metal',group:'chassis',explodeOffset:[0,-.10,0]},power,{probe:'volume'});

 const powerDetail=soup();if(kind==='EV'||kind==='Hybrid'){const span=kind==='EV'?2.0:1.2,cx=kind==='EV'?0:-.25,w=shape.width*(kind==='EV'?.52:.46);for(let i=0;i<4;i++)for(const side of [-1,1])box(powerDetail,[cx-span/2+span*(i+.5)/4,.34,side*w*.25],[span*.225,.075,w*.44]);}else{const x=shape.axles[0]-(kind==='ICE'?.62:.55),w=shape.width*.38;for(let i=0;i<4;i++)box(powerDetail,[x-.24+i*.16,.73,0],[.10,.045,w]);}
 add({id:'powertrain-detail',name:kind==='EV'||kind==='Hybrid'?'Reference battery modules':'Reference engine cover ribs',role:'trim',group:'powertrain-detail',explodeOffset:[0,-.18,0]},powerDetail,{probe:'volume'});
 const sensorHousings=soup();box(sensorHousings,[front-.15,belt(front-.15)-.12,0],[.07,.055,.18]);box(sensorHousings,[rear+.13,belt(rear+.13)-.10,0],[.06,.045,.12]);
 add({id:'sensor-housings',name:'Illustrative front and rear sensor housings',role:'trim',group:'sensors',explodeOffset:[0,.18,0]},sensorHousings,{probe:'volume'});
 const mirrorX=shape.cabin.to-.28,mirrorY=belt(mirrorX)+.12;
 for(const [side,name] of SIDES){
  const mirrors=soup(),inner=roofHalf(mirrorX,mirrorY)-.008,outer=shape.width/2-.075;
  beam(mirrors,[mirrorX,mirrorY,side*inner],[mirrorX,mirrorY+.01,side*outer],.05,.04);
  box(mirrors,[mirrorX-.01,mirrorY+.03,side*(outer-.02)],[.16,.09,.09]);
  add({id:'mirror-'+name,name:(name==='left'?'Left':'Right')+' mirror',role:'trim',group:'mirrors',explodeOffset:[0,.20,side*.14]},mirrors);
 }

 if(shape.rails){
  const rails=soup(),x0=shape.cabin.from+.30,x1=shape.cabin.to-.55;
  for(const [side,name] of SIDES)beam(rails,[x0,roof(x0)-.01,side*cabinWidth(x0)*.86],[x1,roof(x1)-.01,side*cabinWidth(x1)*.86],.05,.045);
  add({id:'roof-rails',name:'Roof rails',role:'trim',group:'roof-rails',explodeOffset:[0,.72,0]},rails);
 }

 return parts;
}

/**
 * Build the premium geometry for one fictional vehicle kind.
 * @param {'EV'|'ICE'|'Hybrid'|'Commercial'} kind authored silhouette
 * @param {{detail?:'low'|'standard'}} [options] tessellation budget
 * @returns {object} plain, JSON-serialisable geometry document
 */
export function createVehicleGeometry(kind,options={}){
 if(typeof kind!=='string'||!VEHICLE_KINDS.includes(kind))throw new Error('Unsupported vehicle kind: '+String(kind));
 if(options===null||typeof options!=='object'||Array.isArray(options))throw new Error('Geometry options must be a plain object');
 for(const key of Object.keys(options))if(key!=='detail')throw new Error('Unsupported geometry option: '+key);
 const detail=options.detail===undefined?'standard':options.detail;
 if(!DETAIL_LEVELS.includes(detail))throw new Error('Unsupported detail level: '+String(detail));
 const shape=SHAPES[kind],components=assemble(kind,shape,detail);
 if(components.length>geometryLimits.components)throw new Error('Geometry exceeds the admitted component budget');
 let triangles=0;
 for(const part of components)triangles+=part.indices.length/3;
 if(triangles>geometryLimits.triangles[detail])throw new Error('Geometry exceeds the admitted triangle budget');
 const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
 for(const part of components){
  const t=part.transform.translation;
  for(let i=0;i<part.positions.length;i+=3)for(let axis=0;axis<3;axis++){
   const v=part.positions[i+axis]+t[axis];
   if(v<min[axis])min[axis]=v;
   if(v>max[axis])max[axis]=v;
  }
 }
 return {version:1,kind,units:'m',detail,bounds:{min:min.map(round),max:max.map(round)},components,materials:materialsFor(kind)};
}

// Deterministic GLB serialization of our own reference assembly. No OEM geometry or ECU
// association is added; component names and groups remain illustrative metadata.
export function encodeReferenceGlb(kind,detail='high'){
 const model=createVehicleGeometry(kind,{detail}),chunks=[],views=[],accessors=[],meshes=[],nodes=[];
 const roles=Object.keys(model.materials),materials=roles.map(role=>{
  const m=model.materials[role];
  return {name:role,pbrMetallicRoughness:{baseColorFactor:m.baseColor,metallicFactor:m.metallic,roughnessFactor:m.roughness},doubleSided:m.doubleSided,alphaMode:m.baseColor[3]<1?'BLEND':'OPAQUE',...(m.emissive?{emissiveFactor:m.emissive}:{})};
 });
 let offset=0;
 function add(values,components,type,integer=false,bounds=false){
  const bytes=new Uint8Array(values.length*4),view=new DataView(bytes.buffer);
  for(let i=0;i<values.length;i++)integer?view.setUint32(i*4,values[i],true):view.setFloat32(i*4,values[i],true);
  const bufferView=views.length;views.push({buffer:0,byteOffset:offset,byteLength:bytes.length,target:integer?34963:34962});chunks.push(bytes);offset+=bytes.length;
  const accessor={bufferView,componentType:integer?5125:5126,count:values.length/components,type};
  if(bounds){accessor.min=Array(components).fill(Infinity);accessor.max=Array(components).fill(-Infinity);for(let i=0;i<values.length;i++){const value=integer?view.getUint32(i*4,true):view.getFloat32(i*4,true),axis=i%components;accessor.min[axis]=Math.min(accessor.min[axis],value);accessor.max[axis]=Math.max(accessor.max[axis],value);}}
  const index=accessors.length;accessors.push(accessor);return index;
 }
 for(const p of model.components){
  const attributes={POSITION:add(p.positions,3,'VEC3',false,true),NORMAL:add(p.normals,3,'VEC3'),TEXCOORD_0:add(p.uvs,2,'VEC2')};
  const indices=add(p.indices,1,'SCALAR',true,true),mesh=meshes.length;
  meshes.push({name:p.id,primitives:[{attributes,indices,material:roles.indexOf(p.role),mode:4}]});
  nodes.push({name:p.name,mesh,translation:p.transform.translation,extras:{referenceComponent:p.id,referenceGroup:p.group}});
 }
 const gltf={asset:{version:'2.0',generator:'ZARC Studio authored reference geometry',copyright:'Repository-authored reference; see Apache-2.0 LICENSE',extras:{zarc:{units:'m',title:'ZARC '+kind+' '+detail+' fictional reference',revision:'reference-glb/3'}}},scene:0,scenes:[{nodes:nodes.map((_,i)=>i)}],nodes,meshes,materials,buffers:[{byteLength:offset}],bufferViews:views,accessors};
 const json=new TextEncoder().encode(JSON.stringify(gltf)),jsonLength=Math.ceil(json.length/4)*4,total=12+8+jsonLength+8+offset;
 if(total>geometryLimits.bytes)throw Error('Generated GLB exceeds reference budget');
 const bytes=new Uint8Array(total),view=new DataView(bytes.buffer);
 view.setUint32(0,0x46546c67,true);view.setUint32(4,2,true);view.setUint32(8,total,true);view.setUint32(12,jsonLength,true);view.setUint32(16,0x4e4f534a,true);
 bytes.fill(32,20,20+jsonLength);bytes.set(json,20);const binaryStart=20+jsonLength;view.setUint32(binaryStart,offset,true);view.setUint32(binaryStart+4,0x004e4942,true);
 let cursor=binaryStart+8;for(const chunk of chunks){bytes.set(chunk,cursor);cursor+=chunk.length;}
 return bytes;
}
