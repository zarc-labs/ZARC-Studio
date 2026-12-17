// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// Bounded local glTF 2.0 / GLB reader for admitted OEM assets.
// Declarative only: no external buffers, scripts or texture fetch; narrowly admitted material extensions.
// Produces engine-neutral geometry so the domain and browser tests never require a GPU.

export const assetLimits=Object.freeze({bytes:8388608,nodes:256,meshes:64,primitives:128,triangles:300000,anchors:64,chunks:3,buffers:4,materials:32,images:8,imageBytes:2097152,imageDimension:4096,imagePixels:4194304,totalImagePixels:8388608,textureBindings:32,totalBindingPixels:8388608});

const GLB_MAGIC=0x46546c67,CHUNK_JSON=0x4e4f534a,CHUNK_BIN=0x004e4942;
const FLOAT=5126,UINT16=5123,UINT32=5125,UINT8=5121;
const UNITS={m:1,cm:.01,mm:.001};
const IMAGE_MIME=['image/png','image/jpeg'];
const unit=value=>typeof value==='number'&&Number.isFinite(value)&&value>=0&&value<=1;
const ident=x=>typeof x==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9._/-]{0,95}$/.test(x);
const fail=message=>{throw new Error(message)};

function container(bytes,limits){
 if(bytes.byteLength>=12&&new DataView(bytes.buffer,bytes.byteOffset).getUint32(0,true)===GLB_MAGIC){
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  if(view.getUint32(4,true)!==2)fail('Unsupported GLB version');
  if(view.getUint32(8,true)!==bytes.byteLength)fail('Malformed GLB length');
  let offset=12,json=null,bin=null,count=0;
  while(offset<bytes.byteLength){
   if(offset+8>bytes.byteLength)fail('Malformed GLB chunk header');
   const length=view.getUint32(offset,true),type=view.getUint32(offset+4,true);
   offset+=8;
   if(offset+length>bytes.byteLength)fail('Malformed GLB chunk length');
   if(++count>limits.chunks)fail('Too many GLB chunks');
   const data=bytes.subarray(offset,offset+length);
   if(type===CHUNK_JSON){if(json)fail('Duplicate GLB JSON chunk');json=data}
   else if(type===CHUNK_BIN){if(bin)fail('Duplicate GLB binary chunk');bin=data}
   else fail('Unsupported GLB chunk type');
   offset+=length;
  }
  if(!json)fail('GLB asset has no JSON chunk');
  return {json:decodeJson(json),bin};
 }
 let text;
 try{text=new TextDecoder('utf-8',{fatal:true}).decode(bytes)}
 catch(e){fail('Asset is not valid UTF-8 JSON or GLB')}
 return {json:decodeJson(new TextEncoder().encode(text)),bin:null};
}

function decodeJson(bytes){
 let text=new TextDecoder('utf-8').decode(bytes).trim();
 if(!text.startsWith('{'))fail('Not a glTF or GLB asset');
 try{return JSON.parse(text)}catch(e){fail('Invalid glTF JSON')}
}

function decodeBase64(uri){
 const match=/^data:[^,]*;base64,([A-Za-z0-9+/=]+)$/.exec(uri);
 if(!match)fail('Unsupported buffer data URI');
 let text;
 try{text=atob(match[1])}catch(e){fail('Invalid base64 buffer')}
 const out=new Uint8Array(text.length);
 for(let i=0;i<text.length;i++)out[i]=text.charCodeAt(i);
 return out;
}

// Bounded gzip transport for self-contained glTF/GLB. Never inflate an entire
// untrusted file before checking its decompressed size; both representations
// are restricted to the same admitted byte budget.
export async function decodeAssetBytes(input,{signal,limit=assetLimits.bytes}={}){
 if(!(input instanceof Uint8Array)||!Number.isSafeInteger(limit)||limit<20||limit>assetLimits.bytes||input.length>limit)fail('Asset exceeds the admitted size limit');
 const cancelled=()=>{if(signal?.aborted)throw new DOMException('Asset import cancelled','AbortError');};
 cancelled();
 if(input[0]!==31||input[1]!==139)return {bytes:input,compression:'none'};
 if(input.length<18||input[2]!==8)fail('Malformed gzip asset');
 if(typeof DecompressionStream!=='function')fail('Gzip asset decompression unavailable; select an uncompressed GLB/glTF');
 const reader=new Blob([input]).stream().pipeThrough(new DecompressionStream('gzip')).getReader();
 const cancel=()=>{reader.cancel().catch(()=>{});};signal?.addEventListener('abort',cancel,{once:true});
 try{
  const chunks=[];let total=0;
  while(true){cancelled();const {done,value}=await reader.read();cancelled();if(done)break;total+=value.byteLength;if(total>limit){cancel();fail('Decompressed asset exceeds the admitted size limit');}chunks.push(value);}
  if(total<20)fail('Decompressed asset is too small');
  const bytes=new Uint8Array(total);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}
  return {bytes,compression:'gzip'};
 }finally{signal?.removeEventListener('abort',cancel);reader.releaseLock();}
}

// Inspect bounded embedded image headers before browser decoding or GPU allocation.
export function embeddedImageDimensions(bytes,mimeType){
 const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
 if(mimeType==='image/png'){
  if(bytes.length<33||![137,80,78,71,13,10,26,10].every((v,i)=>bytes[i]===v)||view.getUint32(8)!==13||view.getUint32(12)!==0x49484452)fail('Invalid PNG texture header');
  return {width:view.getUint32(16),height:view.getUint32(20)};
 }
 if(mimeType==='image/jpeg'){
  if(bytes.length<4||bytes[0]!==255||bytes[1]!==216)fail('Invalid JPEG texture header');
  let offset=2;
  while(offset<bytes.length){
   if(bytes[offset++]!==255)fail('Invalid JPEG texture marker');
   while(offset<bytes.length&&bytes[offset]===255)offset++;
   if(offset>=bytes.length)break;
   const marker=bytes[offset++];
   if(marker===0xda||marker===0xd9)break;
   if(marker===0x01||marker>=0xd0&&marker<=0xd7)continue;
   if(offset+2>bytes.length)break;
   const length=view.getUint16(offset);
   if(length<2||offset+length>bytes.length)fail('Invalid JPEG texture segment');
   if([0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf].includes(marker)){
    if(length<8)fail('Invalid JPEG frame header');
    return {width:view.getUint16(offset+5),height:view.getUint16(offset+3)};
   }
   offset+=length;
  }
  fail('JPEG texture has no supported frame header');
 }
 fail('Unsupported texture type');
}
function imagesOf(gltf,buffers,limits){
 const list=gltf.images??[];
 if(!Array.isArray(list)||list.length>limits.images)fail('Unsupported image count');
 let totalPixels=0;
 function admitted(mimeType,bytes){const {width,height}=embeddedImageDimensions(bytes,mimeType),pixels=width*height;totalPixels+=pixels;
  if(width<1||height<1||width>limits.imageDimension||height>limits.imageDimension||pixels>limits.imagePixels||totalPixels>limits.totalImagePixels)fail('Asset texture exceeds the admitted pixel budget');
  return {mimeType,byteLength:bytes.length,bytes,width,height};
 }
 return list.map(image=>{
  if(!image||typeof image!=='object')fail('Invalid asset image');
  if(image.bufferView!==undefined){
   if(!IMAGE_MIME.includes(image.mimeType))fail('Only embedded PNG or JPEG textures are admitted');
   const view=(gltf.bufferViews??[])[image.bufferView],buffer=view?buffers[view.buffer]:null;
   if(!view||!buffer)fail('Image without an available buffer view');
   const start=view.byteOffset??0,length=view.byteLength;
   if(!Number.isSafeInteger(start)||start<0||!Number.isSafeInteger(length)||length<1||start+length>buffer.byteLength)fail('Image buffer view exceeds its buffer');
   if(length>limits.imageBytes)fail('Asset texture exceeds the admitted size limit');
   return admitted(image.mimeType,buffer.subarray(start,start+length));
  }
  const uri=image.uri,match=typeof uri==='string'?/^data:(image\/(?:png|jpeg));base64,([A-Za-z0-9+/=]+)$/.exec(uri):null;
  if(!match)fail('External textures are not admitted');
  const bytes=decodeBase64(uri);
  if(bytes.length>limits.imageBytes)fail('Asset texture exceeds the admitted size limit');
  return admitted(match[1],bytes);
 });
}

const materialExtensions=Object.freeze(['KHR_materials_clearcoat','KHR_materials_ior']);
function materialsOf(gltf,images,limits){
 const list=gltf.materials??[];
 if(!Array.isArray(list)||list.length>limits.materials)fail('Unsupported material count');
 const textures=gltf.textures??[];if(!Array.isArray(textures)||textures.length>128)fail('Unsupported texture count');
 function binding(ref,role,level=1){
  if(ref===undefined)return null;
  if(!ref||typeof ref!=='object'||Array.isArray(ref)||ref.extensions||ref.texCoord!==undefined&&ref.texCoord!==0)fail('Only TEXCOORD_0 without texture extensions is admitted');
  const index=ref.index,texture=textures[index],source=texture?.source;
  if(!Number.isSafeInteger(index)||index<0||!Number.isSafeInteger(source)||!images[source]||texture.extensions)fail('Invalid '+role+' texture reference');
  const sampler=texture.sampler===undefined?{}:gltf.samplers?.[texture.sampler];
  if(!sampler||typeof sampler!=='object'||texture.sampler!==undefined&&!Number.isSafeInteger(texture.sampler))fail('Invalid texture sampler');
  const wrapS=sampler.wrapS??10497,wrapT=sampler.wrapT??10497,magFilter=sampler.magFilter??9729,minFilter=sampler.minFilter??9987;
  if(![33071,33648,10497].includes(wrapS)||![33071,33648,10497].includes(wrapT)||![9728,9729].includes(magFilter)||![9728,9729,9984,9985,9986,9987].includes(minFilter))fail('Unsupported texture sampler');
  return {source,role,level,wrapS,wrapT,magFilter,minFilter,colorSpace:['baseColor','emissive'].includes(role)?'srgb':'linear'};
 }
 const factor=(value,fallback,label,min=0,max=1)=>{const n=value??fallback;if(typeof n!=='number'||!Number.isFinite(n)||n<min||n>max)fail('Invalid '+label);return n;};
 return list.map(material=>{
  if(!material||typeof material!=='object'||Array.isArray(material))fail('Invalid asset material');
  const pbr=material.pbrMetallicRoughness??{},raw=pbr.baseColorFactor;
  if(raw!==undefined&&(!Array.isArray(raw)||raw.length!==4||raw.some(value=>!unit(value))))fail('Invalid material base colour');
  const metallic=factor(pbr.metallicFactor,1,'metallic factor'),roughness=factor(pbr.roughnessFactor,1,'roughness factor');
  const alphaMode=material.alphaMode??'OPAQUE';if(!['OPAQUE','MASK','BLEND'].includes(alphaMode))fail('Invalid alpha mode');
  const alphaCutoff=factor(material.alphaCutoff,.5,'alpha cutoff'),emissive=material.emissiveFactor??[0,0,0];
  if(!Array.isArray(emissive)||emissive.length!==3||!emissive.every(unit))fail('Invalid emissive factor');
  const normalScale=factor(material.normalTexture?.scale,1,'normal scale',0,4),occlusionStrength=factor(material.occlusionTexture?.strength,1,'occlusion strength');
  const extensions=material.extensions??{},clear=extensions.KHR_materials_clearcoat??{},ior=extensions.KHR_materials_ior??{};
  if(!extensions||typeof extensions!=='object'||Array.isArray(extensions)||Object.keys(extensions).some(k=>!materialExtensions.includes(k))||!clear||typeof clear!=='object'||Array.isArray(clear)||!ior||typeof ior!=='object'||Array.isArray(ior))fail('Unsupported material extensions');
  const clearcoat={factor:factor(clear.clearcoatFactor,0,'clearcoat factor'),roughness:factor(clear.clearcoatRoughnessFactor,0,'clearcoat roughness')};
  if(clear.clearcoatTexture||clear.clearcoatRoughnessTexture||clear.clearcoatNormalTexture)fail('Clearcoat texture extensions are not yet admitted');
  const indexOfRefraction=factor(ior.ior,1.5,'index of refraction',1,3);
  const maps={baseColor:binding(pbr.baseColorTexture,'baseColor'),metallicRoughness:binding(pbr.metallicRoughnessTexture,'metallicRoughness'),normal:binding(material.normalTexture,'normal',normalScale),occlusion:binding(material.occlusionTexture,'occlusion',occlusionStrength),emissive:binding(material.emissiveTexture,'emissive')};
  return {name:String(material.name??'material'),baseColor:raw?raw.slice():[1,1,1,1],metallic,roughness,doubleSided:material.doubleSided===true,texture:maps.baseColor?.source??null,alphaMode,alphaCutoff,emissive:emissive.slice(),maps,clearcoat,indexOfRefraction};
 });
}
// Each distinct sampler, channel role and strength has a bounded texture allocation.
export function textureBindingKey(binding){return JSON.stringify(binding);}
export function textureBindingPlan(materials,images,limits=assetLimits){
 const unique=new Map();let pixels=0;
 for(const material of materials)for(const binding of Object.values(material?.maps??{})){
  if(!binding)continue;const key=textureBindingKey(binding);if(unique.has(key))continue;
  const image=images[binding.source];if(!image)fail('Missing texture image');
  pixels+=image.width*image.height;
  if(unique.size>=limits.textureBindings||pixels>limits.totalBindingPixels)fail('Asset texture binding budget exceeded');
  unique.set(key,{key,...binding});
 }
 return {bindings:[...unique.values()],pixels};
}

function buffersOf(gltf,bin){
 const list=gltf.buffers??[];
 if(!Array.isArray(list)||list.length>assetLimits.buffers)fail('Unsupported buffer count');
 return list.map((buffer,index)=>{
  if(!buffer||typeof buffer!=='object')fail('Invalid buffer');
  const uri=buffer.uri;
  if(uri===undefined){
   if(index===0&&bin)return bin;
   fail('External or missing buffers are not admitted');
  }
  if(typeof uri!=='string'||!uri.startsWith('data:'))fail('External or missing buffers are not admitted');
  return decodeBase64(uri);
 });
}

function accessor(gltf,buffers,index,type,components,allowed){
 if(!Number.isSafeInteger(index)||index<0||index>=(gltf.accessors??[]).length)fail('Invalid accessor index');
 const a=gltf.accessors[index],kinds=Array.isArray(allowed)?allowed:[allowed];
 if(!a||a.type!==type||!kinds.includes(a.componentType)||!Number.isSafeInteger(a.count)||a.count<1||a.count>20000000)fail('Unsupported accessor encoding');
 const normalized=a.normalized===true;if(normalized&&!(type==='VEC2'&&[UINT8,UINT16].includes(a.componentType)))fail('Normalized accessor encoding is not admitted');
 if(a.sparse)fail('Sparse accessors are not admitted');
 const view=(gltf.bufferViews??[])[a.bufferView];
 if(a.bufferView===undefined||!view)fail('Accessor without buffer view');
 const buffer=buffers[view.buffer];
 if(!buffer)fail('Accessor references an unavailable buffer');
 const byteOffset=view.byteOffset??0,byteLength=view.byteLength;
 if(!Number.isSafeInteger(byteOffset)||byteOffset<0||!Number.isSafeInteger(byteLength)||byteLength<0||byteOffset+byteLength>buffer.byteLength)fail('Buffer view exceeds its buffer');
 const stride=view.byteStride??0,elementSize=components*(a.componentType===UINT8?1:a.componentType===UINT16?2:4);
 if(!Number.isSafeInteger(stride)||stride<0||stride&&stride<elementSize)fail('Invalid buffer view stride');
 const start=(a.byteOffset??0)+byteOffset;
 const span=(a.count-1)*(stride||elementSize)+elementSize;
 if(!Number.isSafeInteger(a.byteOffset??0)||(a.byteOffset??0)<0||start+span>byteOffset+byteLength)fail('Accessor exceeds its buffer view');
 const view3=new DataView(buffer.buffer,buffer.byteOffset,buffer.byteLength);
 const read=a.componentType===FLOAT?(offset=>view3.getFloat32(offset,true)):a.componentType===UINT32?(offset=>view3.getUint32(offset,true)):a.componentType===UINT16?(offset=>view3.getUint16(offset,true)):(offset=>view3.getUint8(offset));
 const out=new Array(a.count*components);
 for(let i=0;i<a.count;i++)for(let c=0;c<components;c++){const n=read(start+i*(stride||elementSize)+c*(elementSize/components));if(!Number.isFinite(n))fail('Nonfinite accessor value');out[i*components+c]=normalized?n/(a.componentType===UINT8?255:65535):n;}
 return {count:a.count,components,values:out};
}

function multiply(a,b){
 const out=new Array(16);
 for(let row=0;row<4;row++)for(let col=0;col<4;col++){let sum=0;for(let k=0;k<4;k++)sum+=a[k*4+row]*b[col*4+k];out[col*4+row]=sum}
 return out;
}

function nodeMatrix(node){
 if(Array.isArray(node.matrix)&&node.matrix.length===16&&node.matrix.every(v=>Number.isFinite(v)))return node.matrix.slice();
 const [x,y,z]=Array.isArray(node.translation)&&node.translation.length===3?node.translation:[0,0,0];
 const q=Array.isArray(node.rotation)&&node.rotation.length===4?node.rotation:[0,0,0,1];
 const [sx,sy,sz]=Array.isArray(node.scale)&&node.scale.length===3?node.scale:[1,1,1];
 if(![x,y,z,sx,sy,sz,...q].every(v=>typeof v==='number'&&Number.isFinite(v)))fail('Invalid node transform');
 const [qx,qy,qz,qw]=q,n=Math.hypot(qx,qy,qz,qw);
 if(!(n>0))fail('Invalid node rotation');
 const a=qx/n,b=qy/n,c=qz/n,d=qw/n;
 const r00=1-2*(b*b+c*c),r01=2*(a*b-c*d),r02=2*(a*c+b*d);
 const r10=2*(a*b+c*d),r11=1-2*(a*a+c*c),r12=2*(b*c-a*d);
 const r20=2*(a*c-b*d),r21=2*(b*c+a*d),r22=1-2*(a*a+b*b);
 return [r00*sx,r10*sx,r20*sx,0,r01*sy,r11*sy,r21*sy,0,r02*sz,r12*sz,r22*sz,0,x,y,z,1];
}

const applyPoint=(m,p)=>[m[0]*p[0]+m[4]*p[1]+m[8]*p[2]+m[12],m[1]*p[0]+m[5]*p[1]+m[9]*p[2]+m[13],m[2]*p[0]+m[6]*p[1]+m[10]*p[2]+m[14]];
const applyVector=(m,v)=>[m[0]*v[0]+m[4]*v[1]+m[8]*v[2],m[1]*v[0]+m[5]*v[1]+m[9]*v[2],m[2]*v[0]+m[6]*v[1]+m[10]*v[2]];

function smoothNormals(positions,indices){
 const normals=new Array(positions.length).fill(0);
 for(let i=0;i<indices.length;i+=3){
  const a=indices[i]*3,b=indices[i+1]*3,c=indices[i+2]*3;
  const ux=positions[b]-positions[a],uy=positions[b+1]-positions[a+1],uz=positions[b+2]-positions[a+2];
  const vx=positions[c]-positions[a],vy=positions[c+1]-positions[a+1],vz=positions[c+2]-positions[a+2];
  const nx=uy*vz-uz*vy,ny=uz*vx-ux*vz,nz=ux*vy-uy*vx;
  for(const o of [a,b,c]){normals[o]+=nx;normals[o+1]+=ny;normals[o+2]+=nz}
 }
 for(let i=0;i<normals.length;i+=3){const n=Math.hypot(normals[i],normals[i+1],normals[i+2]);if(n>1e-12){normals[i]/=n;normals[i+1]/=n;normals[i+2]/=n}else{normals[i+1]=1}}
 return normals;
}

/**
 * Parse a local glTF 2.0 or GLB asset into engine-neutral triangle geometry.
 * Rejects external buffers, unsupported extensions, non-triangle primitives and oversized input.
 */
export function parseAsset(input,options={}){
 const limits={...assetLimits,...options};
 if(!(input instanceof Uint8Array)&&!(input instanceof ArrayBuffer))fail('Asset must be raw bytes');
 const bytes=input instanceof Uint8Array?input:new Uint8Array(input);
 if(bytes.byteLength<20)fail('Asset is too small to be a glTF document');
 if(bytes.byteLength>limits.bytes)fail('Asset exceeds the admitted size limit');
 const {json:gltf,bin}=container(bytes,limits);
 if(!gltf||typeof gltf!=='object'||Array.isArray(gltf))fail('Invalid glTF document');
 if(!gltf.asset||gltf.asset.version!=='2.0')fail('Asset must declare glTF 2.0');
 if(gltf.extensionsRequired!==undefined&&(!Array.isArray(gltf.extensionsRequired)||gltf.extensionsRequired.some(x=>!materialExtensions.includes(x))))fail('Required glTF extensions are not admitted');
 if(gltf.extensionsUsed?.some(x=>typeof x!=='string'))fail('Invalid glTF extension list');
 const meta=(gltf.asset.extras&&typeof gltf.asset.extras==='object'?gltf.asset.extras.zarc:null)??(gltf.extras&&typeof gltf.extras==='object'?gltf.extras.zarc:null)??{};
 if(meta!==null&&typeof meta!=='object')fail('Invalid asset metadata');
 const unitsKey=typeof meta.units==='string'?meta.units:'m';
 if(!Object.hasOwn(UNITS,unitsKey))fail('Unsupported asset units');
 const scale=UNITS[unitsKey];
 const buffers=buffersOf(gltf,bin);
 const images=imagesOf(gltf,buffers,limits);
 const materials=materialsOf(gltf,images,limits);
 const texturePlan=textureBindingPlan(materials,images,limits);
 const nodes=gltf.nodes??[];
 const meshes=gltf.meshes??[];
 if(!Array.isArray(nodes)||nodes.length>limits.nodes)fail('Too many asset nodes');
 if(!Array.isArray(meshes)||meshes.length>limits.meshes)fail('Too many asset meshes');
 const scene=(gltf.scenes??[])[gltf.scene??0];
 const children=new Map();
 for(let i=0;i<nodes.length;i++){
  const node=nodes[i];
  if(!node||typeof node!=='object')fail('Invalid asset node');
  if(node.children!==undefined&&(!Array.isArray(node.children)||node.children.length>limits.nodes||node.children.some(c=>!Number.isSafeInteger(c)||c<0||c>=nodes.length)))fail('Invalid node children');
 }
 const roots=scene&&Array.isArray(scene.nodes)&&scene.nodes.length?scene.nodes:[];
 if(scene&&(!Array.isArray(scene.nodes)||scene.nodes.some(n=>!Number.isSafeInteger(n)||n<0||n>=nodes.length)))fail('Invalid scene nodes');
 const listed=new Set(roots.flatMap(root=>[root]));
 if(!roots.length){for(let i=0;i<nodes.length;i++)listed.add(i);for(const node of nodes)for(const c of node.children??[])listed.delete(c)}
 if(![gltf.scene??0].every(n=>Number.isSafeInteger(n)&&n>=0))fail('Invalid scene index');
 const geometry=[],anchors=[],bounds={min:[Infinity,Infinity,Infinity],max:[-Infinity,-Infinity,-Infinity]};
 let triangles=0,primitiveCount=0;
 const visiting=new Set();
 function visit(index,parent){
  if(visiting.has(index))fail('Cyclic asset node graph');
  visiting.add(index);
  const node=nodes[index],world=multiply(parent,nodeMatrix(node));
  const anchor=node.extras&&typeof node.extras==='object'?node.extras.zarcEcu:undefined;
  if(anchor!==undefined){
   if(!ident(anchor))fail('Invalid component anchor identity');
   if(anchors.length>=limits.anchors)fail('Too many component anchors');
   if(!anchors.some(a=>a.ecuId===anchor))anchors.push({ecuId:anchor,xyz:applyPoint(world,[0,0,0]).map(v=>+(v*scale).toFixed(4))});
  }
  if(node.mesh!==undefined){
   const mesh=meshes[node.mesh];
   if(!mesh||!Array.isArray(mesh.primitives)||!mesh.primitives.length)fail('Invalid asset mesh');
   mesh.primitives.forEach((primitive,p)=>{
    if(++primitiveCount>limits.primitives)fail('Too many asset primitives');
    if(!primitive||typeof primitive!=='object')fail('Invalid asset primitive');
    if((primitive.mode??4)!==4)fail('Only triangle primitives are admitted');
    if(primitive.extensions&&Object.keys(primitive.extensions).length)fail('Asset primitive extensions are not admitted');
    const attributes=primitive.attributes;
    if(!attributes||!Number.isSafeInteger(attributes.POSITION))fail('Primitive without POSITION accessor');
    const pos=accessor(gltf,buffers,attributes.POSITION,'VEC3',3,FLOAT);
    let indices;
    if(primitive.indices===undefined)indices=Array.from({length:pos.count},(_,i)=>i);
    else indices=accessor(gltf,buffers,primitive.indices,'SCALAR',1,[UINT8,UINT16,UINT32]).values;
    if(indices.length<3||indices.length%3)fail('Triangle primitive has an invalid index count');
    if(indices.some(i=>i>=pos.count))fail('Triangle index exceeds vertex count');
    if(primitive.material!==undefined&&(!Number.isSafeInteger(primitive.material)||!materials[primitive.material]))fail('Invalid material reference');
    const surface=primitive.material===undefined?null:materials[primitive.material];
    let uvs=null;
    if(attributes.TEXCOORD_0!==undefined){
     const uvAccessor=gltf.accessors?.[attributes.TEXCOORD_0];if(uvAccessor?.componentType!==FLOAT&&!uvAccessor?.normalized)fail('Integer texture coordinates must be normalized');
     const src=accessor(gltf,buffers,attributes.TEXCOORD_0,'VEC2',2,[FLOAT,UINT8,UINT16]);
     if(src.count!==pos.count)fail('Texture coordinate count mismatch');
     uvs=src.values.slice();
    }
    if(surface&&Object.values(surface.maps).some(Boolean)&&!uvs)fail('Textured primitive requires TEXCOORD_0');
    const stride=pos.components,positions=new Array(pos.count*3),normals=[];let useNormals=Boolean(attributes.NORMAL!==undefined);
    for(let i=0;i<pos.count;i++){
     const p=applyPoint(world,[pos.values[i*stride],pos.values[i*stride+1],pos.values[i*stride+2]]);
     positions[i*3]=p[0]*scale;positions[i*3+1]=p[1]*scale;positions[i*3+2]=p[2]*scale;
     for(let axis=0;axis<3;axis++){const v=positions[i*3+axis];if(v<bounds.min[axis])bounds.min[axis]=v;if(v>bounds.max[axis])bounds.max[axis]=v}
    }
    if(useNormals){
     try{
      const src=accessor(gltf,buffers,attributes.NORMAL,'VEC3',3,FLOAT);
      if(src.count!==pos.count)throw Error('Normal count mismatch');
      for(let i=0;i<src.count;i++){
       const n=applyVector(world,[src.values[i*3],src.values[i*3+1],src.values[i*3+2]]);
       const len=Math.hypot(n[0],n[1],n[2]);
       if(!(len>1e-12)){useNormals=false;break}
       normals.push(n[0]/len,n[1]/len,n[2]/len);
      }
     }catch(e){useNormals=false}
    }
    triangles+=indices.length/3;
    if(triangles>limits.triangles)fail('Asset exceeds the admitted triangle budget');
    if(!useNormals)normals.length=0;
    const name=String(mesh.name??node.name??'mesh')+(mesh.primitives.length>1?' '+p:'');
    let wheel=null;
    if(/wheel|tyre|tire/i.test(name)){
     const low=[Infinity,Infinity,Infinity],high=[-Infinity,-Infinity,-Infinity];
     for(let i=0;i<positions.length;i+=3)for(let axis=0;axis<3;axis++){const v=positions[i+axis];if(v<low[axis])low[axis]=v;if(v>high[axis])high[axis]=v}
     const size=[high[0]-low[0],high[1]-low[1],high[2]-low[2]],axle=size.indexOf(Math.min(...size));
     wheel={pivot:[0,1,2].map(axis=>+((low[axis]+high[axis])/2).toFixed(4)),axle:'xyz'[axle],radius:+Math.max(...size).toFixed(4)/2};
    }
    geometry.push({name,positions,indices:indices.slice(),normals:useNormals?normals:smoothNormals(positions,indices),uvs,material:surface,wheel});
   });
  }
  for(const child of node.children??[])visit(child,world);
  visiting.delete(index);
 }
 const identity=[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1];
 for(const root of listed)visit(root,identity);
 if(!geometry.length)fail('Asset has no renderable triangle geometry');
 const title=typeof meta.title==='string'&&meta.title.trim()?meta.title.trim().slice(0,100):typeof gltf.asset.generator==='string'?gltf.asset.generator.slice(0,100):'Local glTF asset';
 const revision=typeof meta.revision==='string'&&meta.revision.trim()?meta.revision.trim().slice(0,40):'unspecified';
 return {title,revision,units:unitsKey,scale,byteLength:bytes.byteLength,triangles,meshes:geometry,images,materials:materials.length,texturePlan,anchors,bounds:{min:bounds.min.map(v=>+v.toFixed(4)),max:bounds.max.map(v=>+v.toFixed(4))}};
}

/** Bounded, renderer-independent description of admitted geometry, not an interpretation of appearance. */
export function describeAsset(parsed){
 const meshes=parsed.meshes.map((mesh,index)=>{
  const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
  for(let i=0;i<mesh.positions.length;i+=3)for(let axis=0;axis<3;axis++){const n=mesh.positions[i+axis];min[axis]=Math.min(min[axis],n);max[axis]=Math.max(max[axis],n);}
  const material=mesh.material;
  return {index,name:mesh.name,triangles:mesh.indices.length/3,vertices:mesh.positions.length/3,boundsMetres:{min,max},material:material?{name:material.name,baseColor:material.baseColor.slice(),metallic:material.metallic,roughness:material.roughness,alphaMode:material.alphaMode,alphaCutoff:material.alphaCutoff,doubleSided:material.doubleSided,texture:material.texture,maps:material.maps,emissive:material.emissive.slice(),clearcoat:{...material.clearcoat},indexOfRefraction:material.indexOfRefraction}:null,wheel:mesh.wheel?{...mesh.wheel,pivot:mesh.wheel.pivot.slice()}:null};
 });
 return {classification:'USER_SUPPLIED_UNVERIFIED',title:parsed.title,revision:parsed.revision,declaredSourceUnits:parsed.units,coordinateUnits:'m',boundsMetres:{min:parsed.bounds.min.slice(),max:parsed.bounds.max.slice()},triangles:parsed.triangles,materials:parsed.materials,textureBindings:parsed.texturePlan.bindings.length,textureBindingPixels:parsed.texturePlan.pixels,images:parsed.images.map(image=>({mimeType:image.mimeType,width:image.width,height:image.height,byteLength:image.byteLength})),anchors:parsed.anchors.map(anchor=>({ecuId:anchor.ecuId,xyz:anchor.xyz.slice()})),meshes};
}

/** Local bounded asset work shared by the worker and the synchronous fallback.
 * Source digest is over the original admitted bytes, not transformed geometry. */
export async function parseAssetAndDigest(bytes,{describeOnly=false,subtle=globalThis.crypto?.subtle,signal}={}){
 if(!(bytes instanceof Uint8Array)||bytes.byteLength<20||bytes.byteLength>assetLimits.bytes)fail('Invalid local asset size');
 if(typeof describeOnly!=='boolean'||typeof subtle?.digest!=='function')fail('Invalid asset processing environment');
 const decoded=await decodeAssetBytes(bytes,{signal}),parsed=parseAsset(decoded.bytes),digest=async data=>Array.from(new Uint8Array(await subtle.digest('SHA-256',data)),b=>b.toString(16).padStart(2,'0')).join('');const sha256=await digest(bytes),decodedSha256=decoded.compression==='none'?sha256:await digest(decoded.bytes);
 return {sha256,decodedSha256,compression:decoded.compression,decodedBytes:decoded.bytes.byteLength,byteLength:bytes.byteLength,value:describeOnly?describeAsset(parsed):parsed};
}
