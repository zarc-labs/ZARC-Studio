// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import test from 'node:test';
import assert from 'node:assert/strict';
import {webcrypto} from 'node:crypto';
import {importedBoardParts,importedMeshParts,boardArcPoints,boardPadContours} from '../lab/electronic-assembly.mjs';
import {parseAsset} from '../lab/gltf.mjs';
import {model,parse} from '../lab/digital-twin.mjs';
import {fromGltf,fromKicadNetlist,fromKicadBoard,sourceDigest,triangulateBoardPolygon,readBoardPolygon,triangulateBoardRegion} from '../lab/twin-imports.mjs';
import {createAssetRegistry,parseAssetRegistry} from '../lab/twin-registry.mjs';
import {verifyArtifactSignature} from '../requirements/artifact-signature.mjs';

const scope={datasetId:'example:pcb',revision:'r1',source:'synthetic test fixture',sha256:'a'.repeat(64)};
const netlist='(export (version "E") (design (source "fixture.kicad_sch")) (components (comp (ref "R1") (value "1k") (footprint "R_0603")) (comp (ref "U1") (value "Controller") (datasheet "none"))) (libparts) (libraries) (nets (net (code "1") (name "Signal") (node (ref "R1") (pin "1") (pintype "passive")) (node (ref "U1") (pin "2") (pinfunction "IN") (pintype "input")))))';
const assetId='0c0bfeab-6846-4f4e-9ce5-f5e2e7310774';
function triangle(){
 const bytes=new Uint8Array(36),dv=new DataView(bytes.buffer);
 [0,0,0,1,0,0,0,1,0].forEach((v,i)=>dv.setFloat32(i*4,v,true));
 const gltf={asset:{version:'2.0',extras:{zarc:{title:'Fixture',revision:'r1',units:'m'}}},scene:0,scenes:[{nodes:[0,1]}],nodes:[{name:'board',mesh:0},{extras:{zarcEcu:'ecu-1'},translation:[0,1,0]}],meshes:[{primitives:[{attributes:{POSITION:0},mode:4}]}],accessors:[{bufferView:0,componentType:5126,count:3,type:'VEC3'}],bufferViews:[{buffer:0,byteOffset:0,byteLength:36}],buffers:[{byteLength:36,uri:'data:application/octet-stream;base64,'+Buffer.from(bytes).toString('base64')}]};
 return new TextEncoder().encode(JSON.stringify(gltf));
}
test('restricted KiCad netlist imports reference designators, declared pin functions and exact connectivity',()=>{
 const t=fromKicadNetlist(netlist,scope);
 assert.equal(t.node('part/R1').properties.value,'1k');
 assert.equal(t.node('part/R1').properties.placement,null);
 assert.equal(t.node('part/U1/pin/2').properties.declaredFunction,'IN');
 assert.equal(t.node('part/U1/pin/2').properties.observedValue,null);
 assert.equal(t.node('net/1').properties.voltage,null);
 assert.equal(t.node('pcb').classification,'unavailable');
 assert.equal(t.node('vehicle').properties.sourceSha256,scope.sha256);
 assert.deepEqual(t.relationships('net/1').map(e=>[e.from,e.kind]),[['part/R1/pin/1','connected-to'],['part/U1/pin/2','connected-to']]);
 assert.equal(t.document().origin,'user-supplied');
 assert.deepEqual(parse(JSON.stringify(t.document())).document(),t.document());
});
test('KiCad parser refuses malformed expressions, unsupported versions, unknown endpoints and duplicate connected pins',()=>{
 for(const bad of [netlist.slice(0,-1),netlist.replace('"E"','"Z"'),netlist.replace('(ref "U1") (pin','(ref "missing") (pin'),netlist.replace('(ref "U1") (pin "2")','(ref "R1") (pin "1")'),netlist.replace('(name "Signal")','(name "Signal") (unexpected true)'),netlist.replace('(pin "2")','(pin "2") (unexpected true)'),netlist+'()', '('.repeat(33)+')'.repeat(33)])assert.throws(()=>fromKicadNetlist(bad,scope));
 assert.throws(()=>fromKicadNetlist(netlist,{...scope,sha256:'unknown'}));
});
test('glTF inventory preserves admitted geometry and anchor declarations without physical allocation',()=>{
 const t=fromGltf(triangle(),{...scope,datasetId:'example:geometry'});
 assert.equal(t.node('geometry').properties.triangles,1);
 assert.equal(t.node('geometry/mesh/0').kind,'geometry-part');
 assert.equal(t.node('geometry/mesh/0').properties.vertices,3);
 assert.equal(t.node('geometry/anchor/ecu-1').properties.physicalAllocation,null);
 assert.equal(t.node('geometry/anchor/ecu-1').properties.xyzMetres,'[0,1,0]');
 assert.equal(t.search('ecu').rows.some(n=>n.kind==='ecu'),false);
 assert.throws(()=>fromGltf(new Uint8Array(8),scope));
});
test('portable registry persists explicit cross-revision aliases without matching names or positions automatically',()=>{
 const a=fromKicadNetlist(netlist,scope),b=fromKicadNetlist(netlist,{...scope,revision:'r2'});
 const empty=createAssetRegistry(),one=empty.bind(a,'part/R1',{assetId,basis:'Operator record'});
 assert.equal(empty.count(),0);assert.equal(one.lookup(b,'part/R1'),null);
 const two=one.bind(b,'part/R1',{assetId,basis:'Approved explicit revision association'});
 const imported=parseAssetRegistry(two.exportText());
 assert.equal(imported.lookup(b,'part/R1').assetId,assetId);assert.equal(imported.aliases(assetId).length,2);
 assert.throws(()=>imported.bind(b,'part/R1',{assetId,basis:'Duplicate'}));
 assert.throws(()=>imported.bind(b,'net/1',{assetId,basis:'Different kind'}));
 const altered=imported.document();altered.bindings[0].basis='tamper';assert.equal(imported.lookup(a,'part/R1').basis,'Operator record');
});
test('registry rejects duplicate bindings, malformed UUIDs, bad fields and incompatible kind assertions',()=>{
 const a=fromKicadNetlist(netlist,scope),r=createAssetRegistry().bind(a,'part/R1',{assetId,basis:'Explicit'});
 const d=r.document();d.bindings.push({...d.bindings[0]});assert.throws(()=>createAssetRegistry(d));
 assert.throws(()=>createAssetRegistry().bind(a,'part/U1',{assetId:'bad',basis:'Explicit'}));
 assert.throws(()=>parseAssetRegistry('x'.repeat(2097153)));
 assert.throws(()=>createAssetRegistry({schema:'studio.twin-asset-registry/1',bindings:[],trusted:true}));
});
test('real Web Crypto hashes original bytes and verifies detached signature without granting authority',async()=>{
 const data=triangle(),pair=await webcrypto.subtle.generateKey({name:'RSA-PSS',modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},true,['sign','verify']);
 const spki=new Uint8Array(await webcrypto.subtle.exportKey('spki',pair.publicKey));
 const sig=new Uint8Array(await webcrypto.subtle.sign({name:'RSA-PSS',saltLength:32},pair.privateKey,data));
 const review=await verifyArtifactSignature(data,spki,sig,webcrypto);
 assert.equal(review.valid,true);assert.equal(review.artifactSha256,await sourceDigest(data,webcrypto));assert.equal(review.keySha256,await sourceDigest(spki,webcrypto));assert.equal(review.trust,'KEY TRUST NOT ESTABLISHED');
 const changed=data.slice();changed[0]^=1;assert.equal((await verifyArtifactSignature(changed,spki,sig,webcrypto)).valid,false);
});

const board='(kicad_pcb (version 20240108) (generator pcbnew) (general (thickness 1.6)) (layers (0 "F.Cu" signal) (31 "B.Cu" signal)) (setup (stackup (layer "F.Cu" (type "copper") (thickness 0.035)) (layer "dielectric 1" (type "core") (thickness 1.53) (material "FR4") (epsilon_r 4.5)) (layer "B.Cu" (type "copper") (thickness 0.035)))) (net 0 "") (net 1 "Signal") (footprint "R_0603" (layer "F.Cu") (at 12.5 9 90) (property "Reference" "R1") (property "Value" "1k") (pad "1" smd rect (at 0.3 0) (size 0.5 0.4) (layers "F.Cu") (net 1 "Signal"))) (segment (start 12 9) (end 15 9) (width 0.25) (layer "F.Cu") (net 1) (uuid "trace-1")) (via (at 15 9) (size 0.8) (drill 0.4) (layers "F.Cu" "B.Cu") (net 1) (uuid "via-1")) (zone (net 1)))';
test('PCB inspection preserves explicit stackup, local pad geometry and board-coordinate trace data',()=>{
 const t=fromKicadBoard(board,scope);
 assert.equal(t.node('pcb').properties.declaredThicknessMm,1.6);
 assert.equal(t.node('pcb').properties.omittedTopLevelRecords,1);
 assert.equal(t.node('stackup/1').properties.material,'FR4');
 assert.equal(t.node('stackup/1').properties.dielectricConstant,4.5);
 assert.equal(t.node('part/R1').properties.rotationDeg,90);
 assert.equal(t.node('part/R1/pad/0').properties.localXmm,0.3);
 assert.equal(t.node('segment/trace-1').properties.widthMm,0.25);
 assert.equal(t.node('via/via-1').properties.drillMm,0.4);
 assert.deepEqual(t.relationships('net/1').map(e=>e.from),['part/R1/pad/0','segment/trace-1','via/via-1']);
 assert.equal(t.node('net/1').properties.voltage,null);
});
test('PCB inspection rejects dangling net, layer, malformed coordinates and invalid via dimensions',()=>{
 for(const bad of [board.replace('(net 1 "Signal")))', '(net 2 "Signal")))'),board.replace('(layer "F.Cu") (net 1)','(layer "missing") (net 1)'),board.replace('(width 0.25)','(width Infinity)'),board.replace('(drill 0.4)','(drill 1.1)'),board.slice(0,-1)])assert.throws(()=>fromKicadBoard(bad,scope));
});

test('board viewport projection retains hierarchy pick IDs and declared copper geometry without inventing a package',()=>{
 const t=fromKicadBoard(board,scope),v=importedBoardParts(t);
 assert.ok(v.scale>0);assert.ok(v.parts.length>=4);
 for(const p of v.parts){assert.equal(t.node(p.id).classification,'user-supplied');if(p.positions){assert.ok(p.positions.every(Number.isFinite));assert.ok(p.indices.length>0&&p.indices.every(i=>i>=0&&i<p.positions.length/3));}else assert.ok(p.size.every(x=>Number.isFinite(x)&&x>0));assert.ok(p.position.every(Number.isFinite));}
 assert.ok(v.parts.some(p=>p.id==='segment/trace-1'));assert.ok(v.parts.some(p=>p.id==='via/via-1'&&p.round));assert.ok(v.description.includes('schematic layer spacing'));
});
test('declared circular routing arcs are retained and projected through their midpoint',()=>{
 const arc='(arc (start 0 0) (mid 1 1) (end 2 0) (width 0.25) (layer "F.Cu") (net 1) (uuid "arc-1"))';
 const t=fromKicadBoard(board.replace('(zone (net 1))',arc),scope),p=t.node('arc/arc-1').properties,points=boardArcPoints(p);
 assert.deepEqual(points[0],[0,0]);assert.deepEqual(points.at(-1),[2,0]);assert.ok(points.some(([x,y])=>Math.abs(x-1)<1e-8&&Math.abs(y-1)<1e-8));
 assert.ok(importedBoardParts(t).parts.filter(p=>p.id==='arc/arc-1').length>2);
 assert.throws(()=>fromKicadBoard(board.replace('(zone (net 1))',arc.replace('(mid 1 1)','(mid 1 0)')),scope));
});
test('imported GLTF uses admitted triangles and corresponding hierarchy identity, not a bounding box',()=>{
 const bytes=triangle(),t=fromGltf(bytes,scope),parts=importedMeshParts(parseAsset(bytes));
 assert.equal(parts.length,1);const p=parts[0];assert.equal(t.node(p.id).kind,'geometry-part');assert.equal(p.positions.length,9);assert.equal(p.indices.length,3);assert.ok(p.positions.every(Number.isFinite));assert.equal(p.explode,0);
});

test('closed rectangular outline and source copper polygons produce pickable mesh surfaces',()=>{
 const shape='(gr_rect (start 10 5) (end 20 15) (layer "Edge.Cuts"))';
 const zone='(zone (net 1) (filled_polygon (layer "F.Cu") (pts (xy 11 6) (xy 19 6) (xy 19 14) (xy 15 10) (xy 11 14))))';
 const t=fromKicadBoard(board.replace('(zone (net 1))',shape+' '+zone),scope);
 assert.equal(t.node('outline').properties.areaMm2,100);
 assert.equal(t.node('fill/0/0').kind,'copper-fill');
 assert.equal(t.node('pcb').properties.omittedPolygonCount,0);
 assert.ok(t.relationships('net/1').some(e=>e.from==='fill/0/0'));
 const v=importedBoardParts(t);
 const outline=v.parts.find(p=>p.id==='outline'),fill=v.parts.find(p=>p.id==='fill/0/0');
 assert.ok(outline.indices.length>6);assert.equal(outline.declaredThicknessMm,1.6);assert.equal(fill.indices.length,9);assert.ok(fill.positions.every(Number.isFinite));
 assert.equal(outline.doubleSided,true);
});
test('simple concave triangulation preserves area and refuses touching and hole-bridged contours',()=>{
 const polygon=[[0,0],[4,0],[4,4],[2,2],[0,4]],v=triangulateBoardPolygon(polygon);
 let area=0;
 for(let i=0;i<v.indices.length;i+=3){const [a,b,c]=v.indices.slice(i,i+3).map(j=>v.points[j]);area+=Math.abs((b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]))/2;}
 assert.equal(area,12);assert.equal(area,v.areaMm2);
 assert.equal(triangulateBoardPolygon(polygon.slice().reverse()).areaMm2,12);
 assert.throws(()=>triangulateBoardPolygon([[0,0],[2,2],[0,2],[2,0]]));
 assert.throws(()=>triangulateBoardPolygon([[0,0],[4,0],[4,4],[2,2],[1,2],[2,2],[0,4]]));
});
test('disjoint exterior outlines and bridged-hole copper are explicitly omitted, never solid-filled',()=>{
 const extra='(gr_rect (start 0 0) (end 20 20) (layer "Edge.Cuts")) (gr_rect (start 21 21) (end 23 23) (layer "Edge.Cuts")) (zone (net 1) (filled_polygon (layer "F.Cu") (pts (xy 0 0) (xy 5 0) (xy 5 5) (xy 2 2) (xy 1 2) (xy 2 2) (xy 0 5))))';
 const t=fromKicadBoard(board.replace('(zone (net 1))',extra),scope);
 assert.equal(t.node('pcb').properties.omittedPolygonCount,2);
 assert.throws(()=>t.node('outline'));assert.throws(()=>t.node('fill/0/0'));
});
test('unordered line outline closes without guessed connections',()=>{
 const lines='(gr_line (start 0 0) (end 4 0) (layer "Edge.Cuts")) (gr_line (start 4 4) (end 0 4) (layer "Edge.Cuts")) (gr_line (start 4 0) (end 4 4) (layer "Edge.Cuts")) (gr_line (start 0 0) (end 0 4) (layer "Edge.Cuts"))';
 const t=fromKicadBoard(board.replace('(zone (net 1))',lines),scope);
 assert.equal(readBoardPolygon(t.node('outline').properties).areaMm2,16);
 const broken=fromKicadBoard(board.replace('(zone (net 1))',lines.replace('(end 0 4))','(end 0 3))').replace('(end 0 4) (layer','(end 0 3) (layer')),scope);
 assert.throws(()=>broken.node('outline'));
});
test('imported mesh projection preserves base material factors and alpha mode',()=>{
 const parsed=parseAsset(triangle()),m=parsed.meshes[0];
 m.material={name:'Declared finish',baseColor:[.2,.4,.6,.7],metallic:.3,roughness:.8,doubleSided:true,alphaMode:'BLEND',alphaCutoff:.4};
 const part=importedMeshParts(parsed)[0];
 assert.deepEqual(part.surface,{name:'Declared finish',baseColor:[.2,.4,.6,.7],metallic:.3,roughness:.8,doubleSided:true,alphaMode:'BLEND',alphaCutoff:.4});
});

test('explicit interior cutouts triangulate without filling holes, preserve area and refuse touching boundaries',()=>{
 const exterior=[[0,0],[10,0],[10,10],[0,10]],hole=[[2,2],[4,2],[4,4],[2,4]];
 const region=triangulateBoardRegion(exterior,[hole]);assert.equal(region.areaMm2,96);
 for(let i=0;i<region.indices.length;i+=3){
  const tri=region.indices.slice(i,i+3).map(j=>region.points[j]),x=tri.reduce((n,p)=>n+p[0],0)/3,y=tri.reduce((n,p)=>n+p[1],0)/3;
  assert.ok(!(x>2&&x<4&&y>2&&y<4));
 }
 assert.throws(()=>triangulateBoardRegion(exterior,[[[0,2],[4,2],[4,4],[0,4]]]));
 assert.throws(()=>triangulateBoardRegion(exterior,[hole,[[3,3],[5,3],[5,5],[3,5]]]));
 const source='(gr_rect (start 10 5) (end 20 15) (layer "Edge.Cuts")) (gr_rect (start 11 6) (end 13 7) (layer "Edge.Cuts"))';
 const t=fromKicadBoard(board.replace('(zone (net 1))',source),scope);
 assert.equal(t.node('outline').properties.netAreaMm2,98);assert.equal(t.node('outline/cutout/1').properties.contourRole,'cutout');
 const v=importedBoardParts(t),solid=v.parts.find(p=>p.id==='outline');
 assert.equal(v.representedDrillCount,1);assert.equal(v.unmodeledDrillCount,0);
 assert.equal(solid.declaredThicknessMm,1.6);const cutout=v.parts.find(p=>p.id==='outline/cutout/1');assert.ok(cutout&&cutout.indices.length===24);
 assert.ok(Math.abs((Math.max(...solid.positions.filter((_,i)=>i%3===1))-Math.min(...solid.positions.filter((_,i)=>i%3===1)))/v.scale-1.6)<1e-8);
 assert.ok(solid.indices.every(i=>i>=0&&i<solid.positions.length/3));
});
test('round drill admission preserves via and centered pad hole geometry; overlap is disclosed',()=>{
 const source='(gr_rect (start 10 5) (end 20 15) (layer "Edge.Cuts"))';
 const drilled=board.replace('(pad "1" smd rect (at 0.3 0) (size 0.5 0.4) (layers "F.Cu")','(pad "1" thru_hole circle (at 0.3 0) (size 0.8 0.8) (drill 0.4) (layers "*.Cu")').replace('(zone (net 1))',source);
 const t=fromKicadBoard(drilled,scope);assert.equal(t.node('part/R1/pad/0').properties.drillProfile,'centered-round');
 const v=importedBoardParts(t);assert.equal(v.representedDrillCount,2);assert.equal(v.unmodeledDrillCount,0);
 assert.ok(v.parts.find(p=>p.id==='via/via-1').indices.length>0);
 assert.ok(v.parts.find(p=>p.id==='part/R1/pad/0').indices.length>0);
 const unsupported=fromKicadBoard(drilled.replace('(drill 0.4) (layers "*.Cu")','(drill oval 0.4 0.5) (backdrill (size 0.6) (layers "F.Cu" "B.Cu")) (layers "*.Cu")'),scope);
 const u=importedBoardParts(unsupported);assert.equal(u.unmodeledDrillCount,1);assert.equal(u.representedDrillCount,1);
 const collision=fromKicadBoard(drilled.replace('(via (at 15 9)','(via (at 12.5 8.7)'),scope),c=importedBoardParts(collision);
 assert.equal(c.representedDrillCount,0);assert.equal(c.unmodeledDrillCount,2);assert.ok(c.drillStatus.includes('refused'));
});

test('board-file backside positions are rotated once, copper offset is not a drill offset',()=>{
 const f={layer:'B.Cu',xMm:10,yMm:20,rotationDeg:90};
 const p={padType:'thru_hole',shape:'rect',localXmm:2,localYmm:1,boardRotationDeg:90,widthMm:3,heightMm:2,drillProfile:'centered-oval',drillWidthMm:.5,drillHeightMm:1,copperOffsetXmm:.3,copperOffsetYmm:0};
 const {center,copper,drill}=boardPadContours(p,f);
 const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8);
 near(center[0],11);near(center[1],18);
 const bounds=ring=>[Math.min(...ring.map(v=>v[0])),Math.max(...ring.map(v=>v[0])),Math.min(...ring.map(v=>v[1])),Math.max(...ring.map(v=>v[1]))];
 const cb=bounds(copper),db=bounds(drill);
 near((cb[2]+cb[3])/2,17.7);near((db[2]+db[3])/2,18);
 near(db[1]-db[0],1);near(db[3]-db[2],.5);
 assert.ok(triangulateBoardRegion(copper,[drill]).areaMm2>0);
});
test('back-side oval slot and offset rounded pad are projected from explicit KiCad board fields',()=>{
 const source='(gr_rect (start 10 5) (end 20 15) (layer "Edge.Cuts"))';
 const text=board.replace('(footprint "R_0603" (layer "F.Cu")','(footprint "R_0603" (layer "B.Cu")').replace('(pad "1" smd rect (at 0.3 0) (size 0.5 0.4) (layers "F.Cu")','(pad "1" thru_hole roundrect (at 0.3 0 90) (size 1.8 1.6) (drill oval 0.4 0.8 (offset 0.2 0)) (roundrect_rratio 0.25) (layers "*.Cu")').replace('(zone (net 1))',source);
 const t=fromKicadBoard(text,scope),p=t.node('part/R1/pad/0').properties;
 assert.equal(p.drillProfile,'centered-oval');assert.equal(p.drillWidthMm,.4);assert.equal(p.drillHeightMm,.8);assert.equal(p.copperOffsetXmm,.2);assert.equal(p.cornerRatio,.25);
 const v=importedBoardParts(t);assert.equal(v.representedDrillCount,2);assert.equal(v.unmodeledPadCount,0);assert.equal(v.omittedBackPads,0);
 assert.equal(v.parts.filter(p=>p.id==='part/R1/pad/0').length,2);
});
test('unsupported advanced padstack is explicitly counted and not substituted with solid copper',()=>{
 const source=board.replace('(size 0.5 0.4) (layers "F.Cu")','(size 0.5 0.4) (padstack (mode custom)) (layers "F.Cu")');
 const t=fromKicadBoard(source,scope),v=importedBoardParts(t);
 assert.equal(t.node('part/R1/pad/0').properties.complexPadProfile,true);assert.equal(v.unmodeledPadCount,1);assert.ok(!v.parts.some(p=>p.id==='part/R1/pad/0'));
});
