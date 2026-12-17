// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* Scene editor model (W1-SCENE). Pure, DOM-free document logic for the
   authoritative scene graph carried inside a portable project document:
   hierarchy, transforms, layers, tags/metadata, material overrides,
   collision-shape metadata and the copy/paste clipboard.

   Every operation is a pure function over a scene document; the caller
   (lab/domain.mjs Project) validates and transactions the result, so each
   operation is undoable and persisted with the project. Rotation follows the
   Babylon.js 7.54.3 euler convention verified against its world matrix:
   worldRotation = Ry(y) * Rx(x) * Rz(z) with standard axis rotation matrices.

   Collision shapes are metadata only: a declared contract for later physics
   consumption (W1-PHYSICS). Nothing here simulates, resolves or verifies a
   physical collision. Bounds used by alignment/distribution are axis-aligned
   declared-dimension bounds; parent and local rotations are applied to
   positions but extents stay axis-aligned. */
const SCENE_LIMITS=Object.freeze({
 entities:256,layers:16,tags:32,metadataKeys:64,collisionShapes:8,depth:16,
 position:200,rotation:1000,scalingMin:.01,scalingMax:100,dimensionMin:.001,dimensionMax:50,
 metadataValueLength:200,tagLength:40,nameLength:100,layerNameLength:60
});
export const SCENE_SCHEMA='zarc-studio.scene/1';
export const SCENE_ENTITY_KINDS=Object.freeze(['box','sphere','cylinder','torus','group']);
export const SCENE_COLLISION_KINDS=Object.freeze(['box','sphere','capsule']);
export const SCENE_ALIGN_MODES=Object.freeze(['minX','maxX','minY','maxY','minZ','maxZ','centerX','centerY','centerZ']);
export const SCENE_DISTRIBUTE_AXES=Object.freeze(['x','y','z']);
export const SCENE_PIVOT_MODES=Object.freeze(['center','base','top','origin']);
const ENTITY_ID=/^[a-z][a-z0-9-]{0,63}$/,LAYER_ID=/^[a-z][a-z0-9-]{0,31}$/,TAG=/^[A-Za-z0-9][A-Za-z0-9 ._\/-]{0,39}$/,METADATA_KEY=/^[A-Za-z0-9][A-Za-z0-9._\/-]{0,39}$/,HEX=/^#[0-9a-fA-F]{6}$/;
const fail=message=>{throw new Error(message)};
const finite=(v,min,max)=>typeof v==='number'&&Number.isFinite(v)&&v>=min&&v<=max;
const vec3=(v,min,max)=>Array.isArray(v)&&v.length===3&&v.every(n=>finite(n,min,max));
const label=(v,max)=>typeof v==='string'&&v.trim().length>0&&v.trim().length<=max;
const clone=value=>JSON.parse(JSON.stringify(value));
const cp=clone;

/* Rotation convention pinned to the installed Babylon.js build (verified
   against its world matrix): R = Ry * Rx * Rz. */
function rotationMatrix(rotation){
 const [x,y,z]=rotation,cx=Math.cos(x),sx=Math.sin(x),cy=Math.cos(y),sy=Math.sin(y),cz=Math.cos(z),sz=Math.sin(z);
 const rx=[1,0,0,0,cx,-sx,0,sx,cx],ry=[cy,0,sy,0,1,0,-sy,0,cy],rz=[cz,-sz,0,sz,cz,0,0,0,1];
 const mul=(a,b)=>{const o=new Array(9);for(let i=0;i<3;i++)for(let j=0;j<3;j++)o[i*3+j]=a[i*3]*b[j*3]+a[i*3+1]*b[3+j]+a[i*3+2]*b[6+j];return o;};
 return mul(mul(ry,rx),rz);
}
const transpose=m=>[m[0],m[3],m[6],m[1],m[4],m[7],m[2],m[5],m[8]];
const apply=(m,v)=>[m[0]*v[0]+m[1]*v[1]+m[2]*v[2],m[3]*v[0]+m[4]*v[1]+m[5]*v[2],m[6]*v[0]+m[7]*v[1]+m[8]*v[2]];

export function createScene(){
 return {version:1,layers:[{id:'layer-default',name:'Default',visible:true}],entities:[]};
}

function dimensionsOf(entity){
 const d=entity.dimensions;
 if(entity.kind==='box')return [d.width,d.height,d.depth];
 if(entity.kind==='sphere')return [d.diameter,d.diameter,d.diameter];
 if(entity.kind==='cylinder')return [d.diameter,d.height,d.diameter];
 if(entity.kind==='torus')return [d.diameter,d.thickness,d.diameter];
 return null;
}

function validateCollision(scene){
 const collision=scene.collision;
 if(collision===undefined)return;
 if(!collision||typeof collision!=='object'||Array.isArray(collision)||Object.keys(collision).length!==1||!Object.hasOwn(collision,'shapes'))fail('Invalid collision declaration: expected { shapes }');
 if(!Array.isArray(collision.shapes)||collision.shapes.length>SCENE_LIMITS.collisionShapes)fail('Invalid collision shapes: expected at most '+SCENE_LIMITS.collisionShapes+' shapes');
 for(const shape of collision.shapes){
  if(!shape||typeof shape!=='object'||Array.isArray(shape))fail('Invalid collision shape');
  if(!SCENE_COLLISION_KINDS.includes(shape.kind))fail('Unknown collision shape kind');
  if(!vec3(shape.offset,-SCENE_LIMITS.position,SCENE_LIMITS.position))fail('Invalid collision shape offset');
  if(shape.kind==='box'){if(!vec3(shape.size,SCENE_LIMITS.dimensionMin,SCENE_LIMITS.dimensionMax))fail('Invalid collision box size');if(Object.keys(shape).length!==3)fail('Unsupported collision shape field');}
  else if(shape.kind==='sphere'){if(!finite(shape.radius,SCENE_LIMITS.dimensionMin,SCENE_LIMITS.dimensionMax))fail('Invalid collision sphere radius');if(Object.keys(shape).length!==3)fail('Unsupported collision shape field');}
  else if(!finite(shape.radius,SCENE_LIMITS.dimensionMin,SCENE_LIMITS.dimensionMax)||!finite(shape.height,SCENE_LIMITS.dimensionMin,100))fail('Invalid collision capsule dimensions');
  else if(Object.keys(shape).length!==4)fail('Unsupported collision shape field');
 }
}

function validateEntity(entity,index,layerIds){
 const prefix='Invalid scene entity '+index+': ';
 if(!entity||typeof entity!=='object'||Array.isArray(entity))fail(prefix+'must be an object');
 if(!ENTITY_ID.test(entity.id??''))fail(prefix+'id must match '+ENTITY_ID);
 if(!label(entity.name,SCENE_LIMITS.nameLength))fail(prefix+'name must be 1-'+SCENE_LIMITS.nameLength+' characters');
 if(!SCENE_ENTITY_KINDS.includes(entity.kind))fail(prefix+'unknown kind');
 const admitted=['id','name','kind','dimensions','parent','position','rotation','scaling','meshOffset','visible','locked','layerId','tags','metadata','material','collision'];
 if(Object.keys(entity).some(k=>!admitted.includes(k)))fail(prefix+'unsupported field');
 if(entity.kind!=='group'){
  const d=entity.dimensions;
  if(!d||typeof d!=='object'||Array.isArray(d))fail(prefix+'dimensions required');
  const expected=entity.kind==='box'?['width','height','depth']:entity.kind==='sphere'?['diameter']:entity.kind==='cylinder'?['diameter','height']:['diameter','thickness'];
  if(Object.keys(d).length!==expected.length||expected.some(k=>!Object.hasOwn(d,k)))fail(prefix+'dimensions must declare exactly '+expected.join(', '));
  for(const key of expected)if(!finite(d[key],SCENE_LIMITS.dimensionMin,SCENE_LIMITS.dimensionMax))fail(prefix+'dimension '+key+' outside admitted bounds');
 }else if(entity.dimensions!==undefined)fail(prefix+'group entities carry no dimensions');
 if(entity.parent!==null&&typeof entity.parent!=='string')fail(prefix+'parent must be an id or null');
 if(!vec3(entity.position,-SCENE_LIMITS.position,SCENE_LIMITS.position))fail(prefix+'position outside admitted bounds');
 if(!vec3(entity.rotation,-SCENE_LIMITS.rotation,SCENE_LIMITS.rotation))fail(prefix+'rotation outside admitted bounds');
 if(!vec3(entity.scaling,SCENE_LIMITS.scalingMin,SCENE_LIMITS.scalingMax))fail(prefix+'scaling outside admitted bounds');
 if(!vec3(entity.meshOffset,-SCENE_LIMITS.position,SCENE_LIMITS.position))fail(prefix+'meshOffset outside admitted bounds');
 if(typeof entity.visible!=='boolean'||typeof entity.locked!=='boolean')fail(prefix+'visible/locked must be boolean');
 if(!layerIds.has(entity.layerId))fail(prefix+'unknown layer');
 if(!Array.isArray(entity.tags)||entity.tags.length>SCENE_LIMITS.tags||entity.tags.some(t=>!TAG.test(t))||new Set(entity.tags).size!==entity.tags.length)fail(prefix+'invalid tags');
 const meta=entity.metadata;
 if(!meta||typeof meta!=='object'||Array.isArray(meta)||Object.keys(meta).length>SCENE_LIMITS.metadataKeys)fail(prefix+'invalid metadata');
 for(const [key,value] of Object.entries(meta)){
  if(!METADATA_KEY.test(key))fail(prefix+'invalid metadata key');
  if(typeof value==='string'){if(value.length>SCENE_LIMITS.metadataValueLength)fail(prefix+'metadata value too long');}
  else if(!finite(value,-1e9,1e9))fail(prefix+'metadata value must be a string or finite number');
 }
 const material=entity.material;
 if(material!==undefined){
  if(!material||typeof material!=='object'||Array.isArray(material))fail(prefix+'invalid material override');
  if(!HEX.test(material.albedo??''))fail(prefix+'material albedo must be #rrggbb');
  if(!finite(material.metallic,0,1)||!finite(material.roughness,0,1)||!finite(material.alpha,.05,1))fail(prefix+'material factors outside admitted bounds');
  if(Object.keys(material).length!==4)fail(prefix+'unsupported material field');
 }
 validateCollision(entity);
}

export function validateScene(scene){
 if(!scene||typeof scene!=='object'||Array.isArray(scene))fail('Scene document must be an object');
 if(scene.version!==1)fail('Unsupported scene version: expected 1');
 if(!Array.isArray(scene.layers)||scene.layers.length<1||scene.layers.length>SCENE_LIMITS.layers)fail('Scene must declare 1-'+SCENE_LIMITS.layers+' layers');
 const layerIds=new Set();
 for(const layer of scene.layers){
  if(!layer||typeof layer!=='object'||Array.isArray(layer)||Object.keys(layer).length!==3)fail('Invalid layer');
  if(!LAYER_ID.test(layer.id))fail('Invalid layer id');
  if(!label(layer.name,SCENE_LIMITS.layerNameLength))fail('Invalid layer name');
  if(typeof layer.visible!=='boolean')fail('Invalid layer visibility');
  if(layerIds.has(layer.id))fail('Duplicate layer id');
  layerIds.add(layer.id);
 }
 if(!Array.isArray(scene.entities)||scene.entities.length>SCENE_LIMITS.entities)fail('Scene entities must be a list of at most '+SCENE_LIMITS.entities);
 const ids=new Set();
 scene.entities.forEach((entity,index)=>{
  validateEntity(entity,index,layerIds);
  if(ids.has(entity.id))fail('Duplicate scene entity id: '+entity.id);
  ids.add(entity.id);
 });
 for(const entity of scene.entities){
  if(entity.parent===null)continue;
  if(!ids.has(entity.parent))fail('Scene entity '+entity.id+' references a missing parent');
  let cursor=entity,depth=0;const seen=new Set([entity.id]);
  while(cursor.parent!==null){
   if(seen.has(cursor.parent))fail('Scene hierarchy contains a cycle at '+entity.id);
   seen.add(cursor.parent);cursor=scene.entities.find(e=>e.id===cursor.parent);depth++;
   if(depth>SCENE_LIMITS.depth)fail('Scene hierarchy depth exceeds '+SCENE_LIMITS.depth);
  }
 }
 return true;
}

export function cloneScene(scene){validateScene(scene);return cp(scene)}

export function nextEntityId(scene,kind='entity'){
 const base=kind.replace(/[^a-z0-9-]/g,'').slice(0,48)||'entity';
 for(let n=1;n<=SCENE_LIMITS.entities;n++){const id=base+'-'+n;if(!scene.entities.some(e=>e.id===id))return id;}
 fail('Scene entity id space exhausted');
}

function entityDefaults(overrides){
 const kind=overrides.kind;
 const dimensions=overrides.dimensions??(kind==='box'?{width:1,height:1,depth:1}:kind==='sphere'?{diameter:1}:kind==='cylinder'?{diameter:1,height:1}:kind==='torus'?{diameter:1,thickness:.25}:undefined);
 return {
  id:overrides.id??null,name:overrides.name??'Entity',kind,
  ...(kind==='group'?{}:{dimensions:cp(dimensions)}),
  parent:overrides.parent??null,
  position:cp(overrides.position??[0,0,0]),rotation:cp(overrides.rotation??[0,0,0]),scaling:cp(overrides.scaling??[1,1,1]),
  meshOffset:cp(overrides.meshOffset??[0,0,0]),
  visible:overrides.visible??true,locked:overrides.locked??false,
  layerId:overrides.layerId??'layer-default',
  tags:cp(overrides.tags??[]),metadata:cp(overrides.metadata??{}),
  ...(overrides.material!==undefined?{material:cp(overrides.material)}:{}),
  ...(overrides.collision!==undefined?{collision:cp(overrides.collision)}:{})
 };
}

export function addEntity(scene,spec){
 const next=cp(scene);
 if(next.entities.length>=SCENE_LIMITS.entities)fail('Scene entity limit reached');
 const id=spec.id??nextEntityId(next,spec.kind==='group'?'group':spec.kind);
 const entity=entityDefaults({...spec,id});
 next.entities.push(entity);
 validateScene(next);
 return {scene:next,id};
}

function findEntity(scene,id){
 const entity=scene.entities.find(e=>e.id===id);
 if(!entity)fail('Unknown scene entity: '+id);
 return entity;
}
function requireUnlocked(entity){if(entity.locked)fail('Scene entity '+entity.id+' is locked; unlock it before this edit')}
function descendants(scene,id){
 const children=new Map();
 for(const entity of scene.entities)if(entity.parent!==null){if(!children.has(entity.parent))children.set(entity.parent,[]);children.get(entity.parent).push(entity.id);}
 const out=[],stack=[id];
 while(stack.length){const current=stack.pop();for(const child of children.get(current)??[]){out.push(child);stack.push(child);}}
 return out;
}

export function renameEntity(scene,id,name){
 const next=cp(scene);requireUnlocked(findEntity(next,id));findEntity(next,id).name=name.trim();validateScene(next);return next;
}

export function deleteEntities(scene,ids){
 const next=cp(scene);
 if(!Array.isArray(ids)||!ids.length)fail('No scene entities selected');
 const doomed=new Set();
 for(const id of ids){const entity=findEntity(next,id);requireUnlocked(entity);doomed.add(id);for(const d of descendants(next,id))doomed.add(d);}
 next.entities=next.entities.filter(e=>!doomed.has(e.id));
 validateScene(next);
 return {scene:next,deleted:[...doomed]};
}

export function duplicateEntities(scene,ids,{offset=[1,0,0]}={}){
 const next=cp(scene);
 if(!Array.isArray(ids)||!ids.length)fail('No scene entities selected');
 if(!vec3(offset,-SCENE_LIMITS.position,SCENE_LIMITS.position))fail('Invalid duplicate offset');
 if(next.entities.length+ids.length>SCENE_LIMITS.entities)fail('Scene entity limit reached');
 const created=[];
 for(const id of ids){
  const source=findEntity(next,id);
  const copy=entityDefaults({...cp(source),id:nextEntityId(next,source.kind),name:(source.name+' copy').slice(0,SCENE_LIMITS.nameLength),position:source.position.map((v,i)=>v+offset[i])});
  next.entities.push(copy);created.push(copy.id);
 }
 validateScene(next);
 return {scene:next,ids:created};
}

/* Clipboard: ids are stripped; paste regenerates identities so a pasted
   subtree can never collide with its source. */
export function copyEntities(scene,ids){
 const next=cp(scene);
 if(!Array.isArray(ids)||!ids.length)fail('No scene entities selected');
 const entities=[];
 for(const id of ids){
  const entity=findEntity(next,id);
  const {id:_id,parent:_parent,...rest}=cp(entity);
  entities.push({parentExisted:entity.parent!==null,...rest});
 }
 validateScene(next);
 return {version:1,entities};
}

export function pasteEntities(scene,clipboard,{parentId=null,offset=[0.5,0,0]}={}){
 const next=cp(scene);
 if(!clipboard||clipboard.version!==1||!Array.isArray(clipboard.entities)||!clipboard.entities.length)fail('Invalid scene clipboard');
 if(parentId!==null)findEntity(next,parentId);
 if(!vec3(offset,-SCENE_LIMITS.position,SCENE_LIMITS.position))fail('Invalid paste offset');
 const ids=new Set(next.entities.map(e=>e.id));
 const created=[];
 for(const entry of clipboard.entities){
  const {parentExisted,...entity}=cp(entry);
  if(next.entities.length+created.length>=SCENE_LIMITS.entities)fail('Scene entity limit reached');
  const id=nextEntityId(next,entity.kind);
  const parent=parentExisted&&ids.has(parentId)?parentId:null;
  next.entities.push(entityDefaults({...entity,id,parent,position:entity.position.map((v,i)=>v+offset[i])}));
  ids.add(id);created.push(id);
 }
 validateScene(next);
 return {scene:next,ids:created};
}

export function setEntityTransform(scene,id,{position,rotation,scaling}={}){
 const next=cp(scene);const entity=findEntity(next,id);requireUnlocked(entity);
 if(position!==undefined){if(!vec3(position,-SCENE_LIMITS.position,SCENE_LIMITS.position))fail('Invalid position');entity.position=cp(position);}
 if(rotation!==undefined){if(!vec3(rotation,-SCENE_LIMITS.rotation,SCENE_LIMITS.rotation))fail('Invalid rotation');entity.rotation=cp(rotation);}
 if(scaling!==undefined){if(!vec3(scaling,SCENE_LIMITS.scalingMin,SCENE_LIMITS.scalingMax))fail('Invalid scaling');entity.scaling=cp(scaling);}
 validateScene(next);return next;
}

export function setEntityParent(scene,id,newParent){
 const next=cp(scene);const entity=findEntity(next,id);requireUnlocked(entity);
 if(newParent===null){entity.parent=null;validateScene(next);return next;}
 const parent=findEntity(next,newParent);
 if(parent.id===id)fail('An entity cannot parent itself');
 if(descendants(next,id).includes(newParent))fail('Reparenting into a descendant would create a cycle');
 entity.parent=newParent;validateScene(next);return next;
}

export function groupEntities(scene,ids,{name}={}){
 const next=cp(scene);
 if(!Array.isArray(ids)||ids.length<2)fail('Grouping requires at least two selected entities');
 const groupId=nextEntityId(next,'group');
 const grouped=new Set(ids);
 // the group takes the selection's common parent; if that parent is itself
 // being grouped, climb to its parent or the re-parenting would form a cycle
 let parent=findEntity(next,ids[0])?.parent??null;
 while(parent!==null&&grouped.has(parent))parent=findEntity(next,parent).parent;
 next.entities.push(entityDefaults({id:groupId,name:name??'Group',kind:'group',parent}));
 for(const id of ids){const entity=findEntity(next,id);requireUnlocked(entity);entity.parent=groupId;}
 validateScene(next);
 return {scene:next,id:groupId};
}

export function ungroupEntities(scene,groupId){
 const next=cp(scene);const group=findEntity(next,groupId);
 if(group.kind!=='group')fail('Unknown scene group');
 const promoted=next.entities.filter(e=>e.parent===groupId).map(e=>e.id);
 if(!promoted.length)fail('Group has no children to ungroup');
 for(const id of promoted){const entity=findEntity(next,id);requireUnlocked(entity);entity.parent=group.parent;}
 next.entities=next.entities.filter(e=>e.id!==groupId);
 validateScene(next);
 return {scene:next,ids:promoted};
}

export function setEntityVisible(scene,id,visible){
 const next=cp(scene);findEntity(next,id).visible=Boolean(visible);validateScene(next);return next;
}
export function setEntityLocked(scene,id,locked){
 const next=cp(scene);findEntity(next,id).locked=Boolean(locked);validateScene(next);return next;
}
export function setEntityLayer(scene,id,layerId){
 const next=cp(scene);const entity=findEntity(next,id);
 if(!next.layers.some(l=>l.id===layerId))fail('Unknown scene layer');
 entity.layerId=layerId;validateScene(next);return next;
}

export function addLayer(scene,{id,name}){
 const next=cp(scene);
 if(next.layers.length>=SCENE_LIMITS.layers)fail('Scene layer limit reached');
 const layerId=id??('layer-'+(next.layers.length+1)+'-'+Math.random().toString(36).slice(2,6));
 if(!LAYER_ID.test(layerId))fail('Invalid layer id');
 if(next.layers.some(l=>l.id===layerId))fail('Duplicate layer id');
 next.layers.push({id:layerId,name:name.trim(),visible:true});validateScene(next);return next;
}
export function renameLayer(scene,id,name){
 const next=cp(scene);const layer=next.layers.find(l=>l.id===id);
 if(!layer)fail('Unknown scene layer');
 layer.name=name.trim();validateScene(next);return next;
}
export function removeLayer(scene,id){
 const next=cp(scene);
 if(id==='layer-default')fail('The default layer cannot be removed');
 const layer=next.layers.find(l=>l.id===id);
 if(!layer)fail('Unknown scene layer');
 if(next.entities.some(e=>e.layerId===id))fail('Move or delete the entities on this layer first');
 next.layers=next.layers.filter(l=>l.id!==id);validateScene(next);return next;
}
export function setLayerVisible(scene,id,visible){
 const next=cp(scene);const layer=next.layers.find(l=>l.id===id);
 if(!layer)fail('Unknown scene layer');
 layer.visible=Boolean(visible);validateScene(next);return next;
}

export function addTag(scene,id,tag){
 const next=cp(scene);const entity=findEntity(next,id);
 if(!TAG.test(tag))fail('Invalid tag: 1-'+SCENE_LIMITS.tagLength+' characters, starting alphanumeric');
 if(entity.tags.includes(tag))fail('Tag already present');
 if(entity.tags.length>=SCENE_LIMITS.tags)fail('Tag limit reached');
 entity.tags.push(tag);validateScene(next);return next;
}
export function removeTag(scene,id,tag){
 const next=cp(scene);const entity=findEntity(next,id);
 entity.tags=entity.tags.filter(t=>t!==tag);validateScene(next);return next;
}
export function setMetadata(scene,id,{key,value}){
 const next=cp(scene);const entity=findEntity(next,id);
 if(!METADATA_KEY.test(key))fail('Invalid metadata key');
 if(typeof value!=='string'&&!finite(value,-1e9,1e9))fail('Metadata value must be a string or finite number');
 if(typeof value==='string'&&value.length>SCENE_LIMITS.metadataValueLength)fail('Metadata value too long');
 if(Object.keys(entity.metadata).length>=SCENE_LIMITS.metadataKeys&&!Object.hasOwn(entity.metadata,key))fail('Metadata limit reached');
 entity.metadata[key]=value;validateScene(next);return next;
}
export function removeMetadata(scene,id,key){
 const next=cp(scene);const entity=findEntity(next,id);
 delete entity.metadata[key];validateScene(next);return next;
}

export function setEntityMaterial(scene,id,material){
 const next=cp(scene);findEntity(next,id);
 if(material===null){delete next.entities.find(e=>e.id===id).material;}
 else{
  if(!material||typeof material!=='object'||Array.isArray(material)||Object.keys(material).length!==4)fail('Invalid material override');
  if(!HEX.test(material.albedo??''))fail('Material albedo must be #rrggbb');
  if(!finite(material.metallic,0,1)||!finite(material.roughness,0,1)||!finite(material.alpha,.05,1))fail('Material factors outside admitted bounds');
  next.entities.find(e=>e.id===id).material=cp(material);
 }
 validateScene(next);return next;
}

export function setEntityCollision(scene,id,shapes){
 const next=cp(scene);findEntity(next,id);
 if(shapes===null){delete next.entities.find(e=>e.id===id).collision;}
 else next.entities.find(e=>e.id===id).collision={shapes:cp(shapes)};
 validateScene(next);return next;
}

/* Pivot management. The entity origin is the pivot; the mesh sits at
   meshOffset in the pivot frame. Changing the pivot mode keeps the mesh
   centre fixed in the entity's parent frame: newMeshOffset = oldMeshOffset +
   R^-1 (oldPosition - newPosition), with R the documented euler convention. */
export function setEntityPivot(scene,id,mode){
 if(!SCENE_PIVOT_MODES.includes(mode))fail('Unknown pivot mode');
 const next=cp(scene);const entity=findEntity(next,id);requireUnlocked(entity);
 if(entity.kind==='group'&&(mode==='base'||mode==='top'))fail('Group entities have no declared extent for this pivot mode');
 const dims=dimensionsOf(entity);
 const half=dims?[dims[0]*entity.scaling[0]/2,dims[1]*entity.scaling[1]/2,dims[2]*entity.scaling[2]/2]:[0,0,0];
 const R=rotationMatrix(entity.rotation),Rt=transpose(R);
 const centre=entity.position.map((v,i)=>v+apply(R,entity.meshOffset)[i]);
 let pivot=centre;
 if(mode==='base')pivot=centre.map((v,i)=>v-apply(R,[0,half[1],0])[i]);
 else if(mode==='top')pivot=centre.map((v,i)=>v+apply(R,[0,half[1],0])[i]);
 else if(mode==='origin')pivot=[0,0,0];
 const delta=entity.position.map((v,i)=>v-pivot[i]);
 entity.position=cp(pivot);
 entity.meshOffset=entity.meshOffset.map((v,i)=>v+apply(Rt,delta)[i]);
 validateScene(next);return next;
}

/* Frame chain for an entity: every ancestor contributes translation and a
   composed rotation matrix (never added euler angles). RParent is the rotation
   of the parent chain in the scene frame; RSelf includes the entity's own
   rotation; origin is the entity origin expressed in the scene frame. */
const IDENTITY_MATRIX=[1,0,0,0,1,0,0,0,1];
function matrixProduct(a,b){const o=new Array(9);for(let i=0;i<3;i++)for(let j=0;j<3;j++)o[i*3+j]=a[i*3]*b[j*3]+a[i*3+1]*b[3+j]+a[i*3+2]*b[6+j];return o;}
function chainFrame(scene,id){
 const entity=findEntity(scene,id);
 const chain=[];let cursor=entity;
 while(cursor){chain.unshift(cursor);cursor=cursor.parent===null?null:scene.entities.find(e=>e.id===cursor.parent);}
 let origin=[0,0,0],R=IDENTITY_MATRIX;
 const frames=[];
 for(const node of chain){frames.push({origin:[...origin],R:[...R]});origin=origin.map((v,i)=>v+apply(R,node.position)[i]);R=matrixProduct(R,rotationMatrix(node.rotation));}
 const self=frames.length-1;
 // frames[self] is the parent frame of the entity; `origin` after the loop is
 // the entity origin itself in the scene frame.
 return {entity,RParent:frames[self].R,RSelf:matrixProduct(transpose(frames[self].R),R),origin};
}

/* Axis-aligned declared-dimension bounds in the scene (root) frame. Positions
   follow the full parent translation/rotation chain; extents stay axis-aligned
   (rotation of the shape itself is not swept). A group's bounds are the union
   of its descendant leaf bounds. */
export function entityBounds(scene,id){
 validateScene(scene);
 const entity=scene.entities.find(e=>e.id===id);
 if(!entity)fail('Unknown scene entity: '+id);
 if(entity.kind!=='group'){
  const dims=dimensionsOf(entity);
  const frame=chainFrame(scene,id);
  const offset=apply(frame.RSelf,entity.meshOffset);
  const centre=frame.origin.map((v,i)=>v+offset[i]);
  const half=dims.map((d,i)=>d*entity.scaling[i]/2);
  return {min:centre.map((v,i)=>v-half[i]),max:centre.map((v,i)=>v+half[i])};
 }
 let min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity],found=false;
 for(const child of descendants(scene,id)){
  const b=entityBounds(scene,child);
  if(!b)continue;found=true;
  for(let i=0;i<3;i++){min[i]=Math.min(min[i],b.min[i]);max[i]=Math.max(max[i],b.max[i]);}
 }
 return found?{min,max}:null;
}

export function alignEntities(scene,ids,mode){
 if(!SCENE_ALIGN_MODES.includes(mode))fail('Unknown alignment mode');
 const next=cp(scene);
 if(!Array.isArray(ids)||ids.length<2)fail('Alignment requires at least two selected entities');
 const target=entityBounds(next,ids[0]);
 if(!target)fail('Selection has no declared bounds to align to');
 const moved=[];
 const axis=mode.endsWith('X')?0:mode.endsWith('Y')?1:2;
 for(const id of ids.slice(1)){
  const entity=findEntity(next,id);requireUnlocked(entity);
  const bounds=entityBounds(next,id);
  if(!bounds)continue;
  const centre=(bounds.min[axis]+bounds.max[axis])/2;
  // Face modes land the matching face of the moving entity on the target face;
  // centre modes land centres on the target centre.
  let destination;
  if(mode.startsWith('min'))destination=target.min[axis]+(centre-bounds.min[axis]);
  else if(mode.startsWith('max'))destination=target.max[axis]-(bounds.max[axis]-centre);
  else destination=(target.min[axis]+target.max[axis])/2;
  // Bounds live in the scene frame; the move is expressed in the entity's
  // parent frame through the composed parent rotation.
  const worldDelta=[0,0,0];worldDelta[axis]=destination-centre;
  const localDelta=apply(transpose(chainFrame(next,id).RParent),worldDelta);
  entity.position=entity.position.map((v,i)=>v+localDelta[i]);
  moved.push(id);
 }
 validateScene(next);
 return {scene:moved.length?next:scene,moved};
}

export function distributeEntities(scene,ids,axis){
 if(!SCENE_DISTRIBUTE_AXES.includes(axis))fail('Unknown distribution axis');
 const next=cp(scene);
 if(!Array.isArray(ids)||ids.length<3)fail('Distribution requires at least three selected entities');
 const index=axis==='x'?0:axis==='y'?1:2;
 const ordered=ids.map(id=>({id,bounds:entityBounds(next,id)})).filter(row=>row.bounds);
 if(ordered.length<3)fail('Distribution requires declared bounds on every selection');
 ordered.sort((a,b)=>a.bounds.min[index]-b.bounds.min[index]);
 const first=ordered[0].bounds.min[index],last=ordered[ordered.length-1].bounds.min[index];
 const spacing=(last-first)/(ordered.length-1);
 const moved=[];
 ordered.forEach((row,i)=>{
  const entity=findEntity(next,row.id);requireUnlocked(entity);
  const delta=first+spacing*i-row.bounds.min[index];
  if(Math.abs(delta)>1e-9){
   const worldDelta=[0,0,0];worldDelta[index]=delta;
   const localDelta=apply(transpose(chainFrame(next,row.id).RParent),worldDelta);
   entity.position=entity.position.map((v,j)=>v+localDelta[j]);
   moved.push(row.id);
  }
 });
 validateScene(next);
 return {scene:moved.length?next:scene,moved};
}

export function searchEntities(scene,query){
 const needle=String(query??'').trim().toLowerCase();
 if(!needle)return scene.entities.map(e=>e.id);
 const layerNames=new Map(scene.layers.map(l=>[l.id,l.name.toLowerCase()]));
 return scene.entities.filter(entity=>{
  const haystack=[entity.name,entity.id,entity.kind,layerNames.get(entity.layerId)??'',...entity.tags,...Object.entries(entity.metadata).flatMap(([k,v])=>[k,String(v)])].join(' ').toLowerCase();
  return haystack.includes(needle);
 }).map(e=>e.id);
}

/* Snapping helpers. Grid snap rounds each axis to a multiple of the step;
   ground snap places the pivot on the declared ground plane. */
export function snapValue(value,step){
 if(!Number.isFinite(value))fail('Invalid snap value');
 if(step===null||step===undefined)return value;
 if(!finite(step,1e-4,100))fail('Invalid snap step');
 return Math.round(value/step)*step;
}
export function snapPosition(position,{step=null,ground=null}={}){
 if(!vec3(position,-SCENE_LIMITS.position,SCENE_LIMITS.position))fail('Invalid position to snap');
 const snapped=position.map(v=>snapValue(v,step));
 if(ground!==null&&ground!==undefined){if(!finite(ground,-SCENE_LIMITS.position,SCENE_LIMITS.position))fail('Invalid ground plane');snapped[1]=ground;}
 return snapped;
}
export function snapRotation(rotation,degrees){
 if(!vec3(rotation,-SCENE_LIMITS.rotation,SCENE_LIMITS.rotation))fail('Invalid rotation to snap');
 if(degrees===null||degrees===undefined)return rotation;
 if(!finite(degrees,.1,90))fail('Invalid rotation snap');
 const radians=degrees*Math.PI/180;
 return rotation.map(v=>Math.round(v/radians)*radians);
}

export const sceneLimits=SCENE_LIMITS;