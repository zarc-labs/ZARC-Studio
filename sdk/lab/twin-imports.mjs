// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// Restricted offline engineering imports. No execution, network lookup or
// inferred physical allocation. Sources remain user-supplied.
import {model} from './digital-twin.mjs';
import {parseAsset,describeAsset} from './gltf.mjs';
import {parseVehicleParameters,COORDINATE_CONVENTION} from './twin-vehicle-parameters.mjs';
import {parseComponentModel} from './twin-components.mjs';
const need=(ok,msg)=>{if(!ok)throw Error(msg);};
const text=(v,max=256)=>typeof v==='string'&&v.length>0&&v.length<=max&&!/[\x00-\x1f\x7f]/.test(v);
const id=v=>text(v,128)&&/^[A-Za-z0-9][A-Za-z0-9._:%/-]*$/.test(v);
function builder(scope,format){
 need(scope&&id(scope.datasetId)&&text(scope.revision,128)&&text(scope.source,600)&&/^[a-f0-9]{64}$/.test(scope.sha256),'Explicit dataset ID, revision, source and SHA-256 required');
 const d={schema:'studio.digital-twin/1',datasetId:scope.datasetId,revision:scope.revision,origin:'user-supplied',nodes:[],edges:[]};
 const source=scope.source+' · '+format+' · SHA-256 '+scope.sha256;
 function add(id,parent,kind,name,properties={},classification='user-supplied'){
  d.nodes.push({id,parent,kind,name,classification,source,properties,links:[]});return id;
 }
 function edge(from,to,kind){d.edges.push({from,to,kind,classification:'user-supplied',source});}
 add('vehicle',null,'vehicle','Unmapped engineering asset',{assetFormat:format,sourceSha256:scope.sha256,physicalVehicle:null},'unavailable');
 return {add,edge,finish:()=>model(d)};
}
export async function sourceDigest(bytes,provider=globalThis.crypto){
 need(bytes instanceof Uint8Array&&bytes.byteLength>0&&bytes.byteLength<=8388608&&provider?.subtle,'Invalid bounded source or Web Crypto unavailable');
 return Array.from(new Uint8Array(await provider.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
}
export function fromGltf(bytes,scope){
 const desc=describeAsset(parseAsset(bytes)),b=builder(scope,'restricted glTF 2.0 / GLB');
 b.add('geometry','vehicle','geometry',desc.title,{sourceRevision:desc.revision,sourceUnits:desc.declaredSourceUnits,coordinateUnits:'m',triangles:desc.triangles,bounds:JSON.stringify(desc.boundsMetres),physicalAccuracy:null});
 const counts=new Map();
 for(const m of desc.meshes)counts.set(m.name,(counts.get(m.name)??0)+1);
 for(const m of desc.meshes){
  // A mesh name/index alone is not a stable cross-revision identity.
  const key='geometry/mesh/'+m.index;
  b.add(key,'geometry','geometry-part',m.name.slice(0,256)||'Unnamed mesh',{sourceIndex:m.index,sourceName:m.name.slice(0,512),nameUnique:counts.get(m.name)===1,identityScope:'revision-local; explicit registry association required',triangles:m.triangles,vertices:m.vertices,boundsMetres:JSON.stringify(m.boundsMetres),material:m.material?.name?.slice(0,256)??null,wheel:m.wheel?JSON.stringify(m.wheel):null});
 }
 for(const a of desc.anchors)b.add('geometry/anchor/'+encodeURIComponent(a.ecuId),'geometry','anchor',a.ecuId,{declaredEcuId:a.ecuId,xyzMetres:JSON.stringify(a.xyz),physicalAllocation:null});
 return b.finish();
}
// KiCad exported S-expression netlist subset: version D or E, component
// inventory and named nets. Metadata sections are deliberately not projected.
const MAX_NETLIST_BYTES=1048576,MAX_TOKENS=150000;
function sexpr(input){
 need(typeof input==='string'&&input.length<=MAX_NETLIST_BYTES&&new TextEncoder().encode(input).length<=MAX_NETLIST_BYTES,'Netlist exceeds 1 MiB');
 let i=0,tokens=0,root=null;const stack=[];
 const push=v=>{need(++tokens<=MAX_TOKENS,'Netlist token limit');if(stack.length)stack.at(-1).push(v);else{need(root===null&&Array.isArray(v),'Expected one root expression');root=v;}};
 while(i<input.length){
  const c=input[i];if(/\s/.test(c)){i++;continue;}
  if(c==='('){need(stack.length<32,'Netlist nesting limit');const list=[];push(list);stack.push(list);i++;continue;}
  if(c===')'){need(stack.length>0,'Unexpected closing parenthesis');stack.pop();i++;continue;}
  let s='';
  if(c==='"'){i++;let closed=false;while(i<input.length){let ch=input[i++];if(ch==='"'){closed=true;break;}if(ch==='\\'){ch=input[i++];need(ch==='"'||ch==='\\','Unsupported quoted escape');}s+=ch;need(s.length<=1024,'Netlist token length');}need(closed,'Unterminated string');}
  else{while(i<input.length&&!/[\s()"]/.test(input[i])){s+=input[i++];need(s.length<=1024,'Netlist token length');}}
  need(!/[\x00-\x1f\x7f]/.test(s),'Invalid control character');push(s);
 }
 need(root&&stack.length===0,'Incomplete netlist expression');return root;
}
const tag=(a,name)=>Array.isArray(a)&&a[0]===name;
function field(a,name,required=true){
 const fields=a.slice(1).filter(x=>tag(x,name));
 need(fields.length<=1,'Duplicate '+name);
 if(!fields.length){need(!required,'Missing '+name);return null;}
 need(fields[0].length===2&&typeof fields[0][1]==='string','Invalid '+name);return fields[0][1];
}
function section(a,name){const sections=a.slice(1).filter(x=>tag(x,name));need(sections.length===1,'Expected one '+name+' section');return sections[0].slice(1);}
const records=(a,kind)=>{need(a.every(x=>tag(x,kind)),'Unsupported '+kind+' section record');return a;};
export function fromKicadNetlist(input,scope){
 const root=sexpr(input);
 need(tag(root,'export')&&['D','E'].includes(field(root,'version')),'Only KiCad exported S-expression netlist versions D/E are supported');
 need(root.slice(1).every(v=>Array.isArray(v)&&['version','design','components','libparts','libraries','nets'].includes(v[0])),'Unsupported root section');
 const components=records(section(root,'components'),'comp'),nets=records(section(root,'nets'),'net');
 need(components.length>0&&components.length<=3000&&nets.length<=3000,'Component or net inventory limit');
 const b=builder(scope,'KiCad S-expression netlist D/E (restricted)');const U='unavailable';
 b.add('domain','vehicle','domain','Unmapped electronics',{},U);b.add('subsystem','domain','subsystem','Unmapped electronics subsystem',{},U);b.add('zone','subsystem','zone','No zone mapping',{},U);b.add('ecu','zone','ecu','No ECU mapping',{},U);b.add('assembly','ecu','assembly','Imported schematic inventory',{},U);b.add('pcb','assembly','pcb','Board association not established',{layout:null,stackup:null},U);
 const refs=new Map(),pins=new Set(),codes=new Set();
 const token=v=>text(v,96)&&/^[A-Za-z0-9_.:+-]+$/.test(v);
 for(const c of components){
  const ref=field(c,'ref'),value=field(c,'value',false),footprint=field(c,'footprint',false),datasheet=field(c,'datasheet',false);
  need(token(ref)&&!refs.has(ref),'Invalid or duplicate component reference');
  const cid='part/'+encodeURIComponent(ref);refs.set(ref,cid);
  b.add(cid,'pcb','part',ref,{reference:ref,value,footprint,datasheet,placement:null});
 }
 for(const net of nets){
  const code=field(net,'code'),name=field(net,'name');
  need(token(code)&&!codes.has(code)&&text(name,256),'Invalid or duplicate net identity');codes.add(code);
  const nid='net/'+encodeURIComponent(code);
  b.add(nid,'pcb','electrical-net',name,{netCode:code,semanticType:null,voltage:null});
  need(net.slice(1).every(v=>Array.isArray(v)&&['code','name','class','node'].includes(v[0])),'Unsupported net record');
  const nodes=net.slice(1).filter(v=>tag(v,'node'));need(nodes.length>0,'Empty net');
  for(const n of nodes){
   need(n.slice(1).every(v=>Array.isArray(v)&&['ref','pin','pinfunction','pintype'].includes(v[0])),'Unsupported net endpoint');
   const ref=field(n,'ref'),pin=field(n,'pin'),fn=field(n,'pinfunction',false),type=field(n,'pintype',false);
   need(refs.has(ref)&&token(pin),'Unknown component or invalid pin');
   const pid=refs.get(ref)+'/pin/'+encodeURIComponent(pin);
   need(!pins.has(pid)&&pins.size<12000,'Duplicate connected pin or pin inventory limit');pins.add(pid);
   b.add(pid,refs.get(ref),'pin',ref+' pin '+pin,{pin,declaredFunction:fn,declaredType:type,observedValue:null});
   b.edge(pid,nid,'connected-to');
  }
 }
 return b.finish();
}

// KiCad board inspection profile: layers, explicit stackup, footprints/pads,
// named nets, straight segments and vias. Not an EDA design-rule checker.
// Format reference: https://dev-docs.kicad.org/en/file-formats/sexpr-pcb/
function record(a,name,required=true){
 const rows=a.slice(1).filter(x=>tag(x,name));
 need(rows.length<=1,'Duplicate '+name);
 if(!rows.length){need(!required,'Missing '+name);return null;}
 return rows[0];
}
function number(v,{positive=false}={}){
 need(typeof v==='string'&&/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(v),'Invalid board coordinate');
 const n=Number(v);need(Number.isFinite(n)&&Math.abs(n)<=1000000&&(!positive||n>0),'Board coordinate out of range');return n;
}
function vector(a,name,min,max=min){
 const row=record(a,name);need(row.length>=min+1&&row.length<=max+1,'Invalid '+name+' dimensions');
 return row.slice(1).map(v=>number(v));
}
function optionalNumber(a,name){const v=field(a,name,false);return v===null?null:number(v,{positive:true});}
// Bounded simple polygons only. Reject touching/self-intersecting contours,
// including bridged hole representations. Never turn unsupported holes into solid copper.
export function triangulateBoardPolygon(input){
 need(Array.isArray(input)&&input.length>=3&&input.length<=128,'Polygon vertex limit (3–128)');
 const p=input.map(v=>{need(Array.isArray(v)&&v.length===2&&v.every(n=>typeof n==='number'&&Number.isFinite(n)&&Math.abs(n)<=1e6),'Invalid polygon coordinate');return v.slice();});
 const same=(a,b)=>a[0]===b[0]&&a[1]===b[1];
 if(same(p[0],p.at(-1)))p.pop();
 need(p.length>=3&&new Set(p.map(v=>JSON.stringify(v))).size===p.length,'Repeated polygon vertex');
 const cross=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]),eps=1e-10;
 const on=(a,b,c)=>Math.abs(cross(a,b,c))<=eps&&c[0]>=Math.min(a[0],b[0])-eps&&c[0]<=Math.max(a[0],b[0])+eps&&c[1]>=Math.min(a[1],b[1])-eps&&c[1]<=Math.max(a[1],b[1])+eps;
 const intersects=(a,b,c,d)=>{const u=cross(a,b,c),v=cross(a,b,d),w=cross(c,d,a),x=cross(c,d,b);return (u>eps&&v< -eps||u< -eps&&v>eps)&&(w>eps&&x< -eps||w< -eps&&x>eps)||on(a,b,c)||on(a,b,d)||on(c,d,a)||on(c,d,b);};
 for(let i=0;i<p.length;i++)for(let j=i+1;j<p.length;j++){
  if(j===i+1||i===0&&j===p.length-1)continue;
  need(!intersects(p[i],p[(i+1)%p.length],p[j],p[(j+1)%p.length]),'Non-simple polygon or hole bridge');
 }
 let area=0;for(let i=1;i<p.length-1;i++)area+=cross(p[0],p[i],p[i+1]);
 need(Math.abs(area)>eps,'Degenerate polygon');
 const order=Array.from({length:p.length},(_,i)=>i);
 if(area<0)order.reverse();
 const indices=[];
 while(order.length>3){
  let cut=false;
  for(let i=0;i<order.length;i++){
   const a=order[(i+order.length-1)%order.length],b=order[i],c=order[(i+1)%order.length];
   if(cross(p[a],p[b],p[c])<=eps)continue;
   if(order.some(j=>j!==a&&j!==b&&j!==c&&cross(p[a],p[b],p[j])>=-eps&&cross(p[b],p[c],p[j])>=-eps&&cross(p[c],p[a],p[j])>=-eps))continue;
   indices.push(a,b,c);order.splice(i,1);cut=true;break;
  }
  need(cut,'Polygon cannot be triangulated without loss');
 }
 need(cross(...order.map(i=>p[i]))>eps,'Degenerate final triangle');indices.push(...order);
 return {points:p,indices,areaMm2:Math.abs(area)/2};
}

// Restricted contour topology: one outer ring, disjoint strictly interior
// holes. Slab decomposition uses source coordinates and even/odd coverage.
export function triangulateBoardRegion(outer,holes=[]){
 need(Array.isArray(holes)&&holes.length<=32,'Board hole count limit');
 const rings=[outer,...holes].map(r=>triangulateBoardPolygon(r).points);
 const total=rings.reduce((n,r)=>n+r.length,0);need(total<=512,'Board contour vertex limit');
 const eps=1e-9,cross=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
 const on=(a,b,c)=>Math.abs(cross(a,b,c))<=eps&&c[0]>=Math.min(a[0],b[0])-eps&&c[0]<=Math.max(a[0],b[0])+eps&&c[1]>=Math.min(a[1],b[1])-eps&&c[1]<=Math.max(a[1],b[1])+eps;
 const inside=(p,r)=>{let hit=false;for(let i=0,j=r.length-1;i<r.length;j=i++){const a=r[j],b=r[i];if(on(a,b,p))return false;if((a[1]>p[1])!==(b[1]>p[1])&&p[0]<(b[0]-a[0])*(p[1]-a[1])/(b[1]-a[1])+a[0])hit=!hit;}return hit;};
 const edges=r=>r.map((a,i)=>[a,r[(i+1)%r.length]]);
 const intersects=(a,b,c,d)=>{const u=cross(a,b,c),v=cross(a,b,d),w=cross(c,d,a),x=cross(c,d,b);return (u>eps&&v< -eps||u< -eps&&v>eps)&&(w>eps&&x< -eps||w< -eps&&x>eps)||on(a,b,c)||on(a,b,d)||on(c,d,a)||on(c,d,b);};
 for(let i=1;i<rings.length;i++){
  need(rings[i].every(p=>inside(p,rings[0])),'Cutout is not strictly inside outline');
  for(let j=0;j<i;j++){
   need(!edges(rings[i]).some(([a,b])=>edges(rings[j]).some(([c,d])=>intersects(a,b,c,d))),'Intersecting or touching contours');
   if(j>0)need(!inside(rings[i][0],rings[j])&&!inside(rings[j][0],rings[i]),'Nested holes are outside this profile');
  }
 }
 const xs=[...new Set(rings.flat().map(p=>p[0]))].sort((a,b)=>a-b),segments=rings.flatMap(edges),points=[],indices=[];
 let areaMm2=0;
 function triangle(a,b,c){const twice=cross(a,b,c);if(Math.abs(twice)<=eps)return;need(indices.length<65532,'Board triangulation budget exceeded');const i=points.length;points.push(a,b,c);indices.push(i,i+1,i+2);areaMm2+=Math.abs(twice)/2;}
 for(let i=1;i<xs.length;i++){
  const l=xs[i-1],r=xs[i],mid=l+(r-l)/2;if(r-l<=eps)continue;
  const lines=segments.filter(([a,b])=>Math.min(a[0],b[0])<mid&&Math.max(a[0],b[0])>mid).map(([a,b])=>{const y=x=>a[1]+(b[1]-a[1])*(x-a[0])/(b[0]-a[0]);return {mid:y(mid),left:y(l),right:y(r)};}).sort((a,b)=>a.mid-b.mid);
  need(lines.length%2===0,'Unpaired board boundary');
  for(let j=0;j<lines.length;j+=2){const a=lines[j],b=lines[j+1];triangle([l,a.left],[r,a.right],[r,b.right]);triangle([l,a.left],[r,b.right],[l,b.left]);}
 }
 const expected=triangulateBoardPolygon(rings[0]).areaMm2-rings.slice(1).reduce((n,r)=>n+triangulateBoardPolygon(r).areaMm2,0);
 need(expected>eps&&Math.abs(expected-areaMm2)<=Math.max(1e-7,expected*1e-8),'Board area conservation failed');
 return {rings,points,indices,areaMm2};
}
function polygonPoints(r){
 const pts=record(r,'pts');need(pts.length>=4&&pts.length<=129,'Polygon point budget');
 return pts.slice(1).map(v=>{need(tag(v,'xy')&&v.length===3,'Invalid polygon point');return v.slice(1).map(n=>number(n));});
}
function polygonProperties(points){
 const checked=triangulateBoardPolygon(points),properties={vertexCount:checked.points.length,areaMm2:checked.areaMm2};
 for(let i=0;i<checked.points.length;i+=8)properties['points'+i/8]=JSON.stringify(checked.points.slice(i,i+8));
 return properties;
}
export function readBoardPolygon(properties){
 const count=properties.vertexCount;need(Number.isInteger(count)&&count>=3&&count<=128,'Invalid stored polygon inventory');
 const points=[];for(let i=0;i<Math.ceil(count/8);i++){const chunk=JSON.parse(properties['points'+i]);need(Array.isArray(chunk)&&chunk.length===Math.min(8,count-i*8),'Invalid stored polygon chunk');points.push(...chunk);}
 const checked=triangulateBoardPolygon(points);need(checked.points.length===count,'Stored polygon count mismatch');return checked;
}
export function fromKicadBoard(input,scope){
 const root=sexpr(input),version=field(root,'version');
 need(tag(root,'kicad_pcb')&&/^20\d{6}$/.test(version),'Expected date-versioned KiCad board');
 const b=builder(scope,'KiCad PCB inspection profile'),U='unavailable';
 b.add('domain','vehicle','domain','Unmapped electronics',{},U);b.add('subsystem','domain','subsystem','Unmapped electronics subsystem',{},U);b.add('zone','subsystem','zone','No zone mapping',{},U);b.add('ecu','zone','ecu','No ECU mapping',{},U);b.add('assembly','ecu','assembly','Imported board assembly',{},U);
 const general=record(root,'general',false),setup=record(root,'setup',false),stackup=setup?record(setup,'stackup',false):null;
 let omitted=root.slice(1).filter(x=>!Array.isArray(x)||!['version','generator','generator_version','general','paper','title_block','layers','setup','net','footprint','segment','via','arc','gr_rect','gr_poly','gr_line','zone'].includes(x[0])).length;
 const boardProperties={formatVersion:version,coordinateUnit:'mm',declaredThicknessMm:general?optionalNumber(general,'thickness'):null,stackupDeclared:!!stackup,omittedTopLevelRecords:0,omittedPolygonCount:0,scope:'Partial inspection: one exterior contour with disjoint explicit cutouts and stored simple copper polygons; no DRC or verified physical connectivity'};
 b.add('pcb','assembly','pcb','User-supplied PCB',boardProperties);
 const layers=new Map(),nets=new Map(),refs=new Set();
 const layerRows=section(root,'layers');need(layerRows.length>0&&layerRows.length<=128,'Layer inventory limit');
 for(const l of layerRows){
  need(Array.isArray(l)&&[3,4].includes(l.length)&&/^\d{1,3}$/.test(l[0])&&text(l[1],128)&&text(l[2],32)&&!layers.has(l[1]),'Invalid or duplicate board layer');
  const lid='layer/'+encodeURIComponent(l[1]);layers.set(l[1],lid);
  b.add(lid,'pcb','layer',l[1],{layerOrdinal:Number(l[0]),layerType:l[2],userName:l[3]??null});
 }
 if(stackup){
  const stackRows=stackup.slice(1).filter(x=>tag(x,'layer'));need(stackRows.length<=128,'Stackup inventory limit');
  for(const [i,l] of stackRows.entries()){
   need(text(l[1],128),'Invalid stackup layer');
   const lid='stackup/'+i;
   b.add(lid,'pcb','layer',l[1],{stackupOrder:i,material:field(l,'material',false),layerType:field(l,'type',false),thicknessMm:optionalNumber(l,'thickness'),dielectricConstant:optionalNumber(l,'epsilon_r'),lossTangent:field(l,'loss_tangent',false)===null?null:number(field(l,'loss_tangent')),declaredBoardLayer:layers.has(l[1])?l[1]:null});
  }
 }
 for(const n of root.slice(1).filter(x=>tag(x,'net'))){
  need(n.length===3&&/^\d{1,8}$/.test(n[1])&&typeof n[2]==='string'&&n[2].length<=256&&!nets.has(n[1]),'Invalid or duplicate board net');
  nets.set(n[1],{name:n[2],id:n[1]==='0'?null:'net/'+n[1]});
  if(n[1]!=='0')b.add('net/'+n[1],'pcb','electrical-net',n[2]||'Net '+n[1],{netCode:n[1],voltage:null});
 }
 function connect(a,id){
  const net=record(a,'net',false);if(!net)return;
  need([2,3].includes(net.length)&&/^\d{1,8}$/.test(net[1]),'Invalid board net reference');
  if(net[1]==='0'){need(net.length===2||net[2]==='','Invalid unconnected net');return;}
  const n=nets.get(net[1]);need(n&&(net.length===2||net[2]===n.name),'Unknown or inconsistent board net');
  b.edge(id,n.id,'connected-to');
 }
 const footprints=root.slice(1).filter(x=>tag(x,'footprint'));need(footprints.length<=3000,'Footprint inventory limit');
 function prop(a,name){
  const matches=a.slice(1).filter(x=>tag(x,'property')&&x[1]===name);
  need(matches.length<=1,'Duplicate footprint property '+name);
  if(matches.length){need(typeof matches[0][2]==='string','Invalid footprint property');return matches[0][2];}
  const legacy=a.slice(1).filter(x=>tag(x,'fp_text')&&x[1]===name.toLowerCase());
  need(legacy.length<=1,'Duplicate footprint text '+name);return legacy[0]?.[2]??null;
 }
 let padCount=0;
 for(const f of footprints){
  const reference=prop(f,'Reference'),value=prop(f,'Value'),layer=field(f,'layer');
  need(text(reference,96)&&!refs.has(reference)&&text(f[1],256)&&layers.has(layer),'Invalid or duplicate footprint identity/layer');
  refs.add(reference);const fid='part/'+encodeURIComponent(reference),at=vector(f,'at',2,3);
  b.add(fid,'pcb','part',reference,{footprint:f[1],value,layer,xMm:at[0],yMm:at[1],rotationDeg:at[2]??0,placementSource:'board coordinates'});
  const pads=f.slice(1).filter(x=>tag(x,'pad'));
  for(const [i,p] of pads.entries()){
   need(++padCount<=12000&&typeof p[1]==='string'&&p[1].length<=96&&['thru_hole','smd','connect','np_thru_hole'].includes(p[2])&&text(p[3],64),'Invalid or oversized pad inventory');
   const pa=vector(p,'at',2,3),size=vector(p,'size',2),pl=record(p,'layers');
   need(size.every(v=>v>0)&&pl.length>=2&&pl.length<=128&&pl.slice(1).every(v=>text(v,128)),'Invalid pad size/layers');
   const drill=record(p,'drill',false),offset=drill?record(drill,'offset',false):null;
   const args=drill?drill.slice(1).filter(v=>!tag(v,'offset')):[];
   const oval=args[0]==='oval',dimensions=oval?args.slice(1):args;
   let dx=null,dy=null,profile='absent',offsetX=0,offsetY=0;
   if(offset){need(offset.length===3,'Invalid copper shape offset');offsetX=number(offset[1]);offsetY=number(offset[2]);}
   if(drill&&dimensions.length){
    if(dimensions.every(v=>typeof v==='string')&&(oval?[1,2].includes(dimensions.length):dimensions.length===1)){
     dx=number(dimensions[0],{positive:true});dy=dimensions.length===2?number(dimensions[1],{positive:true}):dx;
     profile=oval&&dx!==dy?'centered-oval':'centered-round';
    }else profile='unsupported-extended';
   }
   const complex=p.slice(1).some(v=>Array.isArray(v)&&['padstack','backdrill','tertiary_drill','secondary_drill','rect_delta','chamfer','primitives'].includes(v[0]));
   const ratio=field(p,'roundrect_rratio',false),cornerRatio=ratio===null?null:number(ratio);
   need(cornerRatio===null||cornerRatio>=0&&cornerRatio<=.5,'Invalid rounded pad corner ratio');
   const pid=fid+'/pad/'+i;
   b.add(pid,fid,'pad',reference+' pad '+(p[1]||'(unnumbered)'),{padNumber:p[1],padType:p[2],shape:p[3],localXmm:pa[0],localYmm:pa[1],localRotationDeg:pa[2]??0,boardRotationDeg:pa[2]??0,drillMm:profile==='centered-round'?dx:null,drillWidthMm:dx,drillHeightMm:dy,drillProfile:complex?'unsupported-extended':profile,copperOffsetXmm:offsetX,copperOffsetYmm:offsetY,cornerRatio,complexPadProfile:complex,widthMm:size[0],heightMm:size[1],declaredLayers:JSON.stringify(pl.slice(1)),identityScope:'revision-local; explicit registry association required'});
   connect(p,pid);
  }
 }
 const tracks=root.slice(1).filter(x=>tag(x,'segment')||tag(x,'via')||tag(x,'arc'));need(tracks.length<=12000,'Track inventory limit');
 const ids=new Set();
 for(const [i,t] of tracks.entries()){
  const rawId=field(t,'uuid',false)??field(t,'tstamp',false),tid=t[0]+'/'+(rawId?encodeURIComponent(rawId):'ordinal-'+i);
  need(!ids.has(tid),'Duplicate track identity');ids.add(tid);
  if(t[0]==='segment'){
   const start=vector(t,'start',2),end=vector(t,'end',2),width=number(field(t,'width'),{positive:true}),layer=field(t,'layer');
   need(layers.has(layer),'Unknown segment layer');b.add(tid,'pcb','trace-segment','Straight track '+i,{x1Mm:start[0],y1Mm:start[1],x2Mm:end[0],y2Mm:end[1],widthMm:width,layer,sourceObjectId:rawId});
  }else if(t[0]==='arc'){
   const start=vector(t,'start',2),mid=vector(t,'mid',2),end=vector(t,'end',2),width=number(field(t,'width'),{positive:true}),layer=field(t,'layer');
   need(layers.has(layer),'Unknown arc layer');
   const [ax,ay]=start,[bx,by]=mid,[cx,cy]=end;
   need(Math.abs((bx-ax)*(cy-ay)-(by-ay)*(cx-ax))>1e-10,'Degenerate arc');
   b.add(tid,'pcb','trace-segment','Curved track '+i,{x1Mm:ax,y1Mm:ay,xMidMm:bx,yMidMm:by,x2Mm:cx,y2Mm:cy,widthMm:width,layer,sourceObjectId:rawId,curve:'three-point circular arc'});
  }else{
   const at=vector(t,'at',2),diameter=number(field(t,'size'),{positive:true}),drill=number(field(t,'drill'),{positive:true}),ls=record(t,'layers');
   need(drill<=diameter&&ls.length===3&&ls.slice(1).every(v=>layers.has(v)),'Invalid via layer or dimensions');
   b.add(tid,'pcb','via','Via '+i,{xMm:at[0],yMm:at[1],diameterMm:diameter,drillMm:drill,viaType:t[1]==='blind'?'blind':t[1]==='micro'?'micro':'through-declared',layers:JSON.stringify(ls.slice(1)),sourceObjectId:rawId});
  }
  connect(t,tid);
 }
 // Explicit separate closed contours; no guessed joins or union.
 const graphics=root.slice(1).filter(x=>Array.isArray(x)&&x[0].startsWith('gr_'));
 const outline=graphics.filter(x=>field(x,'layer',false)==='Edge.Cuts');
 const recognized=graphics.filter(x=>['gr_rect','gr_poly','gr_line'].includes(x[0]));
 omitted+=recognized.filter(x=>!outline.includes(x)).length;
 function contours(){
  need(outline.length<=128&&outline.every(x=>recognized.includes(x)),'Unsupported outline record');
  const rings=[],links=[],same=(a,b)=>a[0]===b[0]&&a[1]===b[1];
  for(const item of outline){
   if(tag(item,'gr_rect')){const [x,y]=vector(item,'start',2),[u,v]=vector(item,'end',2);rings.push([[x,y],[u,y],[u,v],[x,v]]);}
   else if(tag(item,'gr_poly'))rings.push(polygonPoints(item));
   else links.push([vector(item,'start',2),vector(item,'end',2)]);
  }
  while(links.length){
   const points=links.shift();while(!same(points[0],points.at(-1))){
    const tail=points.at(-1),matches=links.map((l,i)=>[l,i]).filter(([l])=>l.some(v=>same(v,tail)));
    need(matches.length===1,'Open or ambiguous Edge.Cuts contour');const [l,i]=matches[0];links.splice(i,1);points.push(same(l[0],tail)?l[1]:l[0]);
   }
   rings.push(points);
  }
  need(rings.length>0&&rings.length<=33,'Outline contour limit');
  const sorted=rings.map(r=>triangulateBoardPolygon(r)).sort((a,b)=>b.areaMm2-a.areaMm2);
  return triangulateBoardRegion(sorted[0].points,sorted.slice(1).map(r=>r.points));
 }
 if(outline.length){
  try{const region=contours();
   b.add('outline','pcb','board-outline','Declared exterior board outline',{...polygonProperties(region.rings[0]),layer:'Edge.Cuts',contourRole:'exterior',netAreaMm2:region.areaMm2,cutoutCount:region.rings.length-1});
   for(let i=1;i<region.rings.length;i++)b.add('outline/cutout/'+i,'pcb','board-outline','Declared board cutout '+i,{...polygonProperties(region.rings[i]),layer:'Edge.Cuts',contourRole:'cutout'});
  }catch{omitted+=outline.filter(x=>recognized.includes(x)).length;boardProperties.omittedPolygonCount++;}
 }
 let fillCount=0,vertexCount=0;
 const zones=root.slice(1).filter(x=>tag(x,'zone'));
 for(const [zi,z] of zones.entries()){
  const fills=z.slice(1).filter(x=>tag(x,'filled_polygon'));
  if(!fills.length){omitted++;continue;}
  for(const [pi,f] of fills.entries()){
   try{
    need(fillCount<128,'Fill polygon count limit');
    need(!f.slice(1).some(x=>Array.isArray(x)&&!['layer','pts','island'].includes(x[0])),'Unsupported fill record');
    const layer=field(f,'layer'),net=field(z,'net',false);
    need(layers.has(layer)&&layer.endsWith('.Cu'),'Invalid copper fill layer');
    need(net===null||nets.has(net),'Unknown copper fill net');
    const properties=polygonProperties(polygonPoints(f));need(vertexCount+properties.vertexCount<=4096,'Fill vertex budget');
    const id='fill/'+zi+'/'+pi;
    b.add(id,'pcb','copper-fill','Stored copper fill '+zi+'/'+pi,{...properties,layer,netCode:net,sourceScope:'Stored polygon; no refill or DRC'});
    if(net&&net!=='0')b.edge(id,nets.get(net).id,'connected-to');
    fillCount++;vertexCount+=properties.vertexCount;
   }catch{boardProperties.omittedPolygonCount++;}
  }
 }
 boardProperties.omittedTopLevelRecords=omitted;
 return b.finish();
}

// W2-TWIN §9/§10 projections into the portable twin hierarchy. These make the
// parametric contract and the component inventory searchable, diffable and
// registry-bindable with the existing twin tooling. Projections are indexes:
// the canonical documents (parameter/component/function files) remain the
// source of truth, and oversized values are explicitly truncated here.
const scalarProp=v=>v===null||typeof v==='boolean'||typeof v==='number'&&Number.isFinite(v)||typeof v==='string'&&v.length<=1024;
const propString=v=>{const s=typeof v==='string'?v:JSON.stringify(v);return s.length<=1024?s:'[omitted:'+s.length+' bytes; canonical document holds the full value]';};
export function fromVehicleParameters(text,scope){
 const parsed=parseVehicleParameters(text);
 const doc=parsed.document();
 const b=builder(scope,'studio.vehicle-parameters/1');
 b.add('domain/parameters','vehicle','domain','Parametric vehicle contract (§9)',{vehicleClass:doc.parameters.identification.vehicleClass.value,coordinateConvention:JSON.stringify(COORDINATE_CONVENTION).slice(0,1024),provenance:doc.origin});
 const GROUPS=['identification','body','dimensions','mass','centerOfGravity','wheels','tire','suspension','steering','drivetrain','powertrain','transmission','aerodynamics','battery'];
 const ARRAY_GROUPS=['sensors','ecus','network','software'];
 let leaves=0;
 for(const group of GROUPS){
  if(doc.parameters[group]===undefined)continue;
  b.add('domain/parameters/'+group,'domain/parameters','subsystem',group+' parameters',{});
  const walkLeaf=(node,path)=>{
   for(const [key,value] of Object.entries(node)){
    if(value&&typeof value==='object'&&!Array.isArray(value)){walkLeaf(value,path+'/'+key);continue;}
    const id='domain/parameters/'+group+'/'+path+'/'+key;
    b.add(id,'domain/parameters/'+group,'zone',group+' · '+path+'/'+key,{parameterPath:path+'/'+key,value:scalarProp(value)?value??null:propString(value),unit:value&&typeof value==='object'&&'unit' in value?value.unit??null:null,provenance:value&&typeof value==='object'&&'provenance' in value?value.provenance??null:null},doc.origin==='authored'?'synthetic-reference':'user-supplied');
    leaves++;
   }
  };
  walkLeaf(doc.parameters[group],group);
 }
 for(const group of ARRAY_GROUPS){
  const rows=doc.parameters[group]?.value??[];
  b.add('domain/parameters/'+group,'domain/parameters','subsystem',group+' placements (declared)',{});
  rows.forEach((row,i)=>{
   b.add('domain/parameters/'+group+'/item/'+i,'domain/parameters/'+group,'zone',group+' item '+i,{itemPath:group+'/'+i,item:propString(row)},doc.origin==='authored'?'synthetic-reference':'user-supplied');
   leaves++;
  });
 }
 void leaves;
 return b.finish();
}
export function fromTwinComponents(text,scope){
 const parsed=parseComponentModel(text);
 const doc=parsed.document();
 const b=builder(scope,'studio.twin-components/1');
 b.add('domain/components','vehicle','domain','Vehicle component inventory (§10)',{vehicleClass:doc.vehicleClass??null,componentCount:doc.components.length,linkPolicy:'requirement/verification links remain in the canonical component document; this projection is a search/diff index only'});
 for(const category of new Set(doc.components.map(c=>c.category))){
  b.add('domain/components/'+category,'domain/components','subsystem',category+' components',{});
 }
 for(const c of doc.components){
  const id='domain/components/'+c.id;
  b.add(id,'domain/components/'+c.category,'zone',c.name,{
   componentKind:c.kind,category:c.category,classification:c.classification,
   massKg:c.physical?.massKg??null,massSource:c.physical?.massSource??null,
   nominalVoltageV:c.electrical?.nominalVoltageV??null,
   placement:c.placement?propString(c.placement):null,
   buses:propString(c.communication?.buses??[]),
   deployedSoftware:propString(c.software?.deployed??[]),
   liveState:propString(c.liveState??{}),
   fault:c.faultState?.fault??null,faultCode:c.faultState?.code??null,
   geometryShape:c.geometry?.shape??'unspecified'
  },c.classification==='synthetic-reference'?'synthetic-reference':'user-supplied');
 }
 // Declared gateway attachment edges only; routing policy is never asserted.
 const gateways=doc.components.filter(c=>c.kind==='gateway');
 const harnesses=doc.components.filter(c=>c.kind==='wiring-harness');
 for(const g of gateways)for(const h of harnesses)b.edge('domain/components/'+g.id,'domain/components/'+h.id,'network');
 return b.finish();
}
