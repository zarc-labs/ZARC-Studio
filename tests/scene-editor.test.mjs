// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Project,template,validate} from '../lab/domain.mjs';
import {createProject,parseProject,serializeProject,createProjectWorkspace} from '../lab/project.mjs';
import {
 createScene,validateScene,cloneScene,addEntity,renameEntity,deleteEntities,
 duplicateEntities,copyEntities,pasteEntities,setEntityTransform,setEntityParent,
 groupEntities,ungroupEntities,setEntityVisible,setEntityLocked,setEntityLayer,
 addLayer,renameLayer,removeLayer,setLayerVisible,addTag,removeTag,setMetadata,
 removeMetadata,setEntityMaterial,setEntityCollision,setEntityPivot,entityBounds,
 alignEntities,distributeEntities,searchEntities,snapPosition,snapRotation,
 sceneLimits,SCENE_ALIGN_MODES
} from '../lab/scene-model.mjs';

const fixture=()=>readFileSync(new URL('../examples/lab-project.json',import.meta.url),'utf8');
const baseScene=()=>{
 let scene=createScene();
 scene=addEntity(scene,{kind:'box',name:'Chassis',dimensions:{width:4,height:.5,depth:2},position:[0,.25,0]}).scene;
 scene=addEntity(scene,{kind:'box',name:'Wheel FL',dimensions:{width:.4,height:.4,depth:.4},position:[-1.5,.2,-1.1]}).scene;
 scene=addEntity(scene,{kind:'sphere',name:'Sensor',dimensions:{diameter:.3},position:[1.8,1,0],tags:['lidar'],metadata:{range:200}}).scene;
 return scene;
};
const idOf=(scene,name)=>scene.entities.find(e=>e.name===name).id;

test('scene schema: default document validates, malformed documents are refused',()=>{
 const scene=createScene();
 assert.equal(validateScene(scene),true);
 assert.deepEqual(scene.layers,[{id:'layer-default',name:'Default',visible:true}]);
 assert.deepEqual(scene.entities,[]);
 assert.throws(()=>validateScene(null),/must be an object/);
 assert.throws(()=>validateScene({...scene,version:2}),/Unsupported scene version/);
 assert.throws(()=>validateScene({...scene,layers:[]}),/layers/);
 assert.throws(()=>validateScene({...scene,layers:[...scene.layers,{id:'layer-default',name:'Dup',visible:true}]}),/Duplicate layer id/);
 assert.throws(()=>validateScene({...scene,entities:[{id:'box-1',name:'x',kind:'pyramid',position:[0,0,0],rotation:[0,0,0],scaling:[1,1,1],meshOffset:[0,0,0],visible:true,locked:false,layerId:'layer-default',tags:[],metadata:{}}]}),/unknown kind/);
 assert.throws(()=>validateScene({...scene,entities:[{id:'Box-1',name:'x',kind:'box',dimensions:{width:1,height:1,depth:1},parent:null,position:[0,0,0],rotation:[0,0,0],scaling:[1,1,1],meshOffset:[0,0,0],visible:true,locked:false,layerId:'layer-default',tags:[],metadata:{}}]}),/id must match/);
 assert.throws(()=>validateScene({...scene,entities:[{}]}),/Invalid scene entity 0: id must match/);
 // scaling and dimension bounds
 const scaled=addEntity(scene,{kind:'box',name:'Over',dimensions:{width:50,height:1,depth:1}});
 assert.throws(()=>validateScene({...scene,entities:[...scene.entities,{...scaled.scene.entities.at(-1),scaling:[.001,1,1]}]}),/scaling outside/);
 assert.deepEqual(cloneScene(scene),scene);
});

test('entity creation assigns ids, defaults and bounds-checked dimensions',()=>{
 const scene=createScene();
 const a=addEntity(scene,{kind:'box',name:'A'});
 assert.equal(a.id,'box-1');
 const b=addEntity(a.scene,{kind:'box',name:'B'});
 assert.equal(b.id,'box-2');
 const entity=a.scene.entities[0];
 assert.deepEqual(entity.position,[0,0,0]);
 assert.deepEqual(entity.rotation,[0,0,0]);
 assert.deepEqual(entity.scaling,[1,1,1]);
 assert.deepEqual(entity.meshOffset,[0,0,0]);
 assert.equal(entity.visible,true);assert.equal(entity.locked,false);
 assert.equal(entity.layerId,'layer-default');
 assert.throws(()=>addEntity(a.scene,{kind:'box',name:'C',dimensions:{width:0,height:1,depth:1}}),/dimension width outside/);
 assert.throws(()=>addEntity(a.scene,{kind:'box',name:'D',position:[1e21,0,0]}),/position outside/);
 assert.throws(()=>addEntity(a.scene,{kind:'torus',name:'E',dimensions:{diameter:1}}),/dimensions must declare exactly diameter, thickness/);
 let crowded=createScene();
 for(let i=0;i<sceneLimits.entities;i++)crowded=addEntity(crowded,{kind:'group',name:'G'+i}).scene;
 assert.throws(()=>addEntity(crowded,{kind:'group',name:'Overflow'}),/entity limit reached/);
});

test('rename trims, deletes cascade to descendants and refuse locked entities',()=>{
 let scene=baseScene();
 const chassis=idOf(scene,'Chassis');
 scene=renameEntity(scene,chassis,'  Body  ');
 assert.equal(scene.entities.find(e=>e.id===chassis).name,'Body');
 assert.throws(()=>renameEntity(scene,chassis,'   '),/must be 1-/);
 // parent-child cascade
 let grouped=baseScene();
 const fl=idOf(grouped,'Wheel FL');
 const result=groupEntities(grouped,[chassisOf(grouped),fl],{name:'Undercarriage'});
 grouped=result.scene;
 const deleted=deleteEntities(grouped,[result.id]);
 assert.deepEqual(new Set(deleted.deleted),new Set([result.id,chassisOf(grouped),fl]));
 assert.equal(deleted.scene.entities.length,1);
 // locked entities refuse destructive and transform edits
 let locked=baseScene();
 const sensor=idOf(locked,'Sensor');
 locked=setEntityLocked(locked,sensor,true);
 assert.throws(()=>deleteEntities(locked,[sensor]),/locked/);
 assert.throws(()=>setEntityTransform(locked,sensor,{position:[9,9,9]}),/locked/);
 assert.throws(()=>setEntityParent(locked,sensor,null),/locked/);
 assert.throws(()=>deleteEntities(locked,[]),/No scene entities selected/);
});
function chassisOf(scene){return idOf(scene,'Chassis');}

test('duplicate offsets positions and mints fresh ids',()=>{
 let scene=baseScene();
 const fl=idOf(scene,'Wheel FL');
 const result=duplicateEntities(scene,[fl],{offset:[1,0,0]});
 const copy=result.scene.entities.find(e=>e.id===result.ids[0]);
 assert.equal(copy.name,'Wheel FL copy');
 assert.deepEqual(copy.position,[-.5,.2,-1.1]);
 assert.equal(result.scene.entities.length,4);
 assert.equal(new Set(result.scene.entities.map(e=>e.id)).size,4);
 assert.throws(()=>duplicateEntities(scene,[fl],{offset:[1e21,0,0]}),/Invalid duplicate offset/);
});

test('copy/paste clipboard strips identities and regenerates them on paste',()=>{
 let scene=baseScene();
 const chassis=idOf(scene,'Chassis'),fl=idOf(scene,'Wheel FL');
 const clipboard=copyEntities(scene,[chassis,fl]);
 assert.equal(clipboard.version,1);
 assert.equal(clipboard.entities.length,2);
 assert.ok(clipboard.entities.every(e=>e.id===undefined));
 assert.equal(clipboard.entities[0].parentExisted,false);
 const pasted=pasteEntities(scene,clipboard,{offset:[0,2,0]});
 assert.equal(pasted.ids.length,2);
 assert.ok(pasted.ids.every(id=>!scene.entities.some(e=>e.id===id)));
 const moved=pasted.scene.entities.find(e=>e.id===pasted.ids[0]);
 assert.deepEqual(moved.position,[0,2.25,0]);
 // hierarchy is preserved only when the source had a parent and a parent is supplied
 let nested=baseScene();
 const nChassis=nested.entities[0].id,nFl=nested.entities[1].id,sensor=nested.entities[2].id;
 nested=setEntityParent(nested,nFl,nChassis);
 const subtree=copyEntities(nested,[nFl]);
 assert.equal(subtree.entities[0].parentExisted,true);
 const withParent=pasteEntities(nested,subtree,{parentId:sensor});
 assert.equal(withParent.scene.entities.find(e=>e.id===withParent.ids[0]).parent,sensor);
 const withoutParent=pasteEntities(nested,subtree,{parentId:null});
 assert.equal(withoutParent.scene.entities.find(e=>e.id===withoutParent.ids[0]).parent,null);
 assert.throws(()=>pasteEntities(scene,{version:999,entities:[]}),/Invalid scene clipboard/);
 assert.throws(()=>pasteEntities(scene,null),/Invalid scene clipboard/);
 assert.throws(()=>copyEntities(scene,[]),/No scene entities selected/);
});

test('transform edits validate bounds and rotation snapping helpers round-trip',()=>{
 let scene=baseScene();
 const sensor=idOf(scene,'Sensor');
 scene=setEntityTransform(scene,sensor,{position:[1,2,3],rotation:[0,Math.PI/2,0],scaling:[2,2,2]});
 const entity=scene.entities.find(e=>e.id===sensor);
 assert.deepEqual(entity.position,[1,2,3]);
 assert.throws(()=>setEntityTransform(scene,sensor,{scaling:[0,1,1]}),/Invalid scaling/);
 assert.throws(()=>setEntityTransform(scene,sensor,{position:['1',0,0]}),/Invalid position/);
 assert.deepEqual(snapPosition([1.24,.9,-.4],{step:.5}),[1,1,-.5]);
 assert.deepEqual(snapPosition([1.24,3.7,-.4],{step:null}),[1.24,3.7,-.4]);
 assert.deepEqual(snapPosition([1.2,3.7,-.4],{ground:0}),[1.2,0,-.4]);
 const quarter=snapRotation([0,Math.PI/2,0],90);
 assert.ok(Math.abs(quarter[1]-Math.PI/2)<1e-12);
 assert.deepEqual(snapRotation([.1,.2,.3],null),[.1,.2,.3]);
 assert.throws(()=>snapPosition([1e21,0,0],{step:1}),/Invalid position to snap/);
});

test('reparenting refuses self-parenting and cycles',()=>{
 let scene=baseScene();
 const chassis=idOf(scene,'Chassis'),fl=idOf(scene,'Wheel FL'),sensor=idOf(scene,'Sensor');
 scene=setEntityParent(scene,fl,chassis);
 assert.equal(scene.entities.find(e=>e.id===fl).parent,chassis);
 scene=setEntityParent(scene,fl,chassis);
 scene=setEntityParent(scene,sensor,fl);
 assert.throws(()=>setEntityParent(scene,chassis,sensor),/cycle/);
 assert.throws(()=>setEntityParent(scene,chassis,chassis),/cannot parent itself/);
 scene=setEntityParent(scene,fl,null);
 assert.equal(scene.entities.find(e=>e.id===fl).parent,null);
});

test('group and ungroup promote and dissolve hierarchy',()=>{
 let scene=baseScene();
 const chassis=idOf(scene,'Chassis'),fl=idOf(scene,'Wheel FL'),sensor=idOf(scene,'Sensor');
 const grouped=groupEntities(scene,[chassis,fl],{name:'Undercarriage'});
 scene=grouped.scene;
 assert.equal(scene.entities.find(e=>e.id===grouped.id).kind,'group');
 assert.equal(scene.entities.find(e=>e.id===chassis).parent,grouped.id);
 assert.throws(()=>groupEntities(scene,[chassis]),/at least two/);
 const ungrouped=ungroupEntities(scene,grouped.id);
 assert.equal(ungrouped.scene.entities.find(e=>e.id===chassis).parent,null);
 assert.equal(ungrouped.scene.entities.some(e=>e.id===grouped.id),false);
 assert.deepEqual(new Set(ungrouped.ids),new Set([chassis,fl]));
 assert.throws(()=>ungroupEntities(scene,idOf(scene,'Sensor')),/Unknown scene group/);
});

test('layers manage visibility, renaming and guarded removal',()=>{
 let scene=baseScene();
 const sensor=idOf(scene,'Sensor');
 scene=addLayer(scene,{id:'layer-sensors',name:'Sensors'});
 scene=setEntityLayer(scene,sensor,'layer-sensors');
 scene=setLayerVisible(scene,'layer-sensors',false);
 assert.equal(scene.layers.find(l=>l.id==='layer-sensors').visible,false);
 scene=renameLayer(scene,'layer-sensors','Perception');
 assert.equal(scene.layers.find(l=>l.id==='layer-sensors').name,'Perception');
 assert.throws(()=>removeLayer(scene,'layer-default'),/default layer/);
 assert.throws(()=>removeLayer(scene,'layer-sensors'),/Move or delete the entities/);
 scene=setEntityLayer(scene,sensor,'layer-default');
 scene=removeLayer(scene,'layer-sensors');
 assert.equal(scene.layers.length,1);
 assert.throws(()=>setEntityLayer(scene,sensor,'layer-missing'),/Unknown scene layer/);
});

test('tags and metadata validate keys, duplicates and limits',()=>{
 let scene=baseScene();
 const sensor=idOf(scene,'Sensor');
 scene=addTag(scene,sensor,'front');
 assert.deepEqual(scene.entities.find(e=>e.id===sensor).tags,['lidar','front']);
 assert.throws(()=>addTag(scene,sensor,'lidar'),/already present/);
 assert.throws(()=>addTag(scene,sensor,'..bad'),/Invalid tag/);
 scene=removeTag(scene,sensor,'lidar');
 assert.deepEqual(scene.entities.find(e=>e.id===sensor).tags,['front']);
 scene=setMetadata(scene,sensor,{key:'serial',value:'SN-9'});
 scene=setMetadata(scene,sensor,{key:'weight',value:12.5});
 assert.deepEqual(scene.entities.find(e=>e.id===sensor).metadata,{range:200,serial:'SN-9',weight:12.5});
 assert.throws(()=>setMetadata(scene,sensor,{key:'bad key',value:'x'}),/Invalid metadata key/);
 assert.throws(()=>setMetadata(scene,sensor,{key:'x',value:NaN}),/finite number/);
 scene=removeMetadata(scene,sensor,'serial');
 assert.equal(scene.entities.find(e=>e.id===sensor).metadata.serial,undefined);
});

test('material overrides and collision metadata validate and clear',()=>{
 let scene=baseScene();
 const chassis=idOf(scene,'Chassis');
 scene=setEntityMaterial(scene,chassis,{albedo:'#ff8800',metallic:.8,roughness:.3,alpha:.9});
 assert.deepEqual(scene.entities.find(e=>e.id===chassis).material,{albedo:'#ff8800',metallic:.8,roughness:.3,alpha:.9});
 assert.throws(()=>setEntityMaterial(scene,chassis,{albedo:'orange',metallic:.8,roughness:.3,alpha:.9}),/albedo must be #rrggbb/);
 assert.throws(()=>setEntityMaterial(scene,chassis,{albedo:'#ff8800',metallic:2,roughness:.3,alpha:.9}),/outside admitted bounds/);
 scene=setEntityMaterial(scene,chassis,null);
 assert.equal(scene.entities.find(e=>e.id===chassis).material,undefined);
 scene=setEntityCollision(scene,chassis,[
  {kind:'box',size:[4,.5,2],offset:[0,0,0]},
  {kind:'sphere',radius:.2,offset:[1,0,0]},
  {kind:'capsule',radius:.2,height:1,offset:[-1,0,0]}
 ]);
 assert.equal(scene.entities.find(e=>e.id===chassis).collision.shapes.length,3);
 assert.throws(()=>setEntityCollision(scene,chassis,[{kind:'cone',radius:1,offset:[0,0,0]}]),/Unknown collision shape kind/);
 assert.throws(()=>setEntityCollision(scene,chassis,Array.from({length:9},()=>({kind:'sphere',radius:1,offset:[0,0,0]}))),/at most 8 shapes/);
 scene=setEntityCollision(scene,chassis,null);
 assert.equal(scene.entities.find(e=>e.id===chassis).collision,undefined);
});

test('pivot modes keep the mesh centre fixed in the parent frame',()=>{
 // 2x1x2 box rotated 90 degrees about Y, positioned at [3,1,-2] with mesh offset [0,.5,0].
 let scene=createScene();
 scene=addEntity(scene,{kind:'box',name:'P',dimensions:{width:2,height:1,depth:2},position:[3,1,-2],rotation:[0,Math.PI/2,0],meshOffset:[0,.5,0]}).scene;
 const id=scene.entities[0].id;
 const centreOf=document=>{
  const e=document.entities[0];
  return e.position.map((v,i)=>v+e.meshOffset[i]); // rotation about Y does not move a pure-Y offset
 };
 const before=centreOf(scene);
 scene=setEntityPivot(scene,id,'base');
 const afterBase=centreOf(scene);
 assert.ok(Math.abs(afterBase[1]-before[1])<1e-12);
 scene=setEntityPivot(scene,id,'top');
 const afterTop=centreOf(scene);
 assert.ok(Math.abs(afterTop[1]-before[1])<1e-12);
 scene=setEntityPivot(scene,id,'origin');
 assert.deepEqual(scene.entities[0].position,[0,0,0]);
 scene=setEntityPivot(scene,id,'center');
 assert.ok(Math.abs(centreOf(scene)[1]-before[1])<1e-12);
 assert.throws(()=>setEntityPivot(scene,id,'sideways'),/Unknown pivot mode/);
 // group entities have no declared extent for base/top pivots
 let two=createScene();
 two=addEntity(two,{kind:'box',name:'a'}).scene;
 two=addEntity(two,{kind:'box',name:'b'}).scene;
 const groupResult=groupEntities(two,[two.entities[0].id,two.entities[1].id],{name:'G'});
 assert.throws(()=>setEntityPivot(groupResult.scene,groupResult.id,'base'),/no declared extent/);
});

test('bounds are axis-aligned declared extents; groups union descendants',()=>{
 let scene=baseScene();
 const chassis=idOf(scene,'Chassis');
 const bounds=entityBounds(scene,chassis);
 assert.deepEqual(bounds.min,[-2,0,-1]);
 assert.deepEqual(bounds.max,[2,.5,1]);
 // parent translation applies to positions but extents stay axis-aligned
 scene=addEntity(scene,{kind:'box',name:'Child',dimensions:{width:1,height:1,depth:1},parent:chassis,position:[3,0,0]}).scene;
 const child=entityBounds(scene,scene.entities.find(e=>e.name==='Child').id);
 // the parent frame origin is [0,.25,0], so the child centre sits at y=.25
 assert.deepEqual(child.min,[2.5,-.25,-.5]);
 assert.deepEqual(child.max,[3.5,.75,.5]);
 const grouped=groupEntities(scene,[idOf(scene,'Child'),chassis],{name:'Assembly'});
 const groupBounds=entityBounds(grouped.scene,idOf(grouped.scene,'Assembly'));
 assert.ok(Math.abs(groupBounds.min[0]-(-2))<1e-12);
 assert.ok(Math.abs(groupBounds.max[0]-3.5)<1e-12);
});

test('alignment lands faces on faces and centres on centres',()=>{
 let scene=createScene();
 scene=addEntity(scene,{kind:'box',name:'Target',dimensions:{width:2,height:2,depth:2},position:[5,3,0]}).scene;
 scene=addEntity(scene,{kind:'box',name:'Mover',dimensions:{width:1,height:1,depth:1},position:[0,0,0]}).scene;
 const target=scene.entities[0].id,mover=scene.entities[1].id;
 let aligned=alignEntities(scene,[target,mover],'minX');
 assert.equal(aligned.moved.length,1);
 // only the alignment axis moves; the mover's min-X face lands on the target's
 assert.equal(entityBounds(aligned.scene,mover).min[0],entityBounds(aligned.scene,target).min[0]);
 assert.deepEqual(entityBounds(aligned.scene,mover).min.slice(1),entityBounds(scene,mover).min.slice(1));
 aligned=alignEntities(scene,[target,mover],'maxX');
 assert.equal(entityBounds(aligned.scene,mover).max[0],entityBounds(aligned.scene,target).max[0]);
 aligned=alignEntities(scene,[target,mover],'centerY');
 const t=entityBounds(aligned.scene,target),m=entityBounds(aligned.scene,mover);
 assert.ok(Math.abs((t.min[1]+t.max[1])/2-(m.min[1]+m.max[1])/2)<1e-12);
 assert.throws(()=>alignEntities(scene,[target,mover],'minW'),/Unknown alignment mode/);
 assert.throws(()=>alignEntities(scene,[target],'minX'),/at least two/);
 // alignment through a rotated parent chain still lands in world space
 let nested=createScene();
 nested=addEntity(nested,{kind:'group',name:'Pivot',position:[10,0,0],rotation:[0,Math.PI/2,0]}).scene;
 const parent=nested.entities[0].id;
 nested=addEntity(nested,{kind:'box',name:'A',dimensions:{width:2,height:2,depth:2},position:[0,0,0],parent}).scene;
 nested=addEntity(nested,{kind:'box',name:'B',dimensions:{width:1,height:1,depth:1},position:[0,5,0],parent}).scene;
 const a=nested.entities[1].id,b=nested.entities[2].id;
 const rotated=alignEntities(nested,[a,b],'minY');
 const bounds=entityBounds(rotated.scene,b);
 assert.ok(Math.abs(bounds.min[1]-entityBounds(rotated.scene,a).min[1])<1e-9);
 assert.ok(SCENE_ALIGN_MODES.includes('minX'));
});

test('distribution spaces entities evenly along the chosen axis',()=>{
 let scene=createScene();
 for(const [name,x] of [['A',0],['B',10],['C',3]])scene=addEntity(scene,{kind:'box',name,dimensions:{width:1,height:1,depth:1},position:[x,0,0]}).scene;
 const ids=scene.entities.map(e=>e.id);
 const distributed=distributeEntities(scene,ids,'x');
 const xs=scene.entities.map(e=>entityBounds(distributed.scene,e.id).min[0]).sort((p,q)=>p-q);
 assert.deepEqual(xs,[-.5,4.5,9.5]);
 assert.throws(()=>distributeEntities(scene,ids.slice(0,2),'x'),/at least three/);
 assert.throws(()=>distributeEntities(scene,ids,'w'),/Unknown distribution axis/);
});

test('search matches names, ids, kinds, tags, metadata and layer names',()=>{
 let scene=baseScene();
 assert.equal(searchEntities(scene,'').length,3);
 assert.deepEqual(searchEntities(scene,'sensor'),[idOf(scene,'Sensor')]);
 assert.deepEqual(searchEntities(scene,'lidar'),[idOf(scene,'Sensor')]);
 assert.deepEqual(searchEntities(scene,'200'),[idOf(scene,'Sensor')]);
 assert.deepEqual(searchEntities(scene,'box'),[idOf(scene,'Chassis'),idOf(scene,'Wheel FL')]);
 assert.equal(searchEntities(scene,'no-such-thing').length,0);
 scene=addLayer(scene,{id:'layer-props',name:'Props'});
 scene=setEntityLayer(scene,idOf(scene,'Sensor'),'layer-props');
 assert.deepEqual(searchEntities(scene,'Props'),[idOf(scene,'Sensor')]);
});

test('Project transactions make every scene edit undoable and validated',()=>{
 const project=new Project(createProject({name:'Scene host',kind:'EV',architecture:'zonal'}));
 assert.equal(validate(project.snapshot()),true);
 const before=project.sceneState();
 assert.deepEqual(before.entities,[]);
 project.editScene(current=>addEntity(current,{kind:'box',name:'Gate'}).scene);
 assert.equal(project.sceneState().entities.length,1);
 project.undo();
 assert.equal(project.sceneState().entities.length,0);
 project.redo();
 assert.equal(project.sceneState().entities.length,1);
 assert.throws(()=>project.editScene('not a function'),/requires a function/);
 // a rejected edit leaves the transaction untouched
 const snapshotBefore=JSON.stringify(project.snapshot());
 assert.throws(()=>project.editScene(current=>{addEntity(current,{kind:'box',name:'Bad',dimensions:{width:-1,height:1,depth:1}});return current;}),/dimension width outside/);
 assert.equal(JSON.stringify(project.snapshot()),snapshotBefore);
 // locked entities refuse edits inside the project transaction too
 const id=project.sceneState().entities[0].id;
 project.editScene(current=>setEntityLocked(current,id,true));
 assert.throws(()=>project.editScene(current=>setEntityTransform(current,id,{position:[1,0,0]})),/locked/);
});

test('scene rides the portable project document and workspace persistence',()=>{
 const document=JSON.parse(fixture());
 assert.equal(document.scene.version,1);
 assert.deepEqual(document.scene.layers,[{id:'layer-default',name:'Default',visible:true}]);
 // legacy documents without a scene field still parse and gain the default
 const legacy=JSON.parse(fixture());delete legacy.scene;
 const parsed=parseProject(JSON.stringify(legacy));
 assert.deepEqual(parsed.scene,createScene());
 // edited scene survives serialization and a workspace restart
 const project=new Project(parsed);
 project.editScene(current=>{
  const added=addEntity(current,{kind:'box',name:'Persisted',dimensions:{width:2,height:2,depth:2},position:[1,1,1],tags:['keep']});
  return setEntityMaterial(added.scene,added.id,{albedo:'#123456',metallic:.5,roughness:.5,alpha:1});
 });
 const text=serializeProject(project.snapshot());
 const reopened=parseProject(text);
 assert.equal(reopened.scene.entities.length,1);
 assert.equal(reopened.scene.entities[0].name,'Persisted');
 assert.deepEqual(reopened.scene.entities[0].tags,['keep']);
 assert.equal(reopened.scene.entities[0].material.albedo,'#123456');
 const workspace=createProjectWorkspace();
 workspace.add(text);
 const restored=createProjectWorkspace();
 restored.restore(workspace.exportText());
 const active=restored.active();
 assert.equal(active.scene.entities[0].name,'Persisted');
 assert.equal(serializeProject(active),text);
 // a corrupt scene document is refused by the portable document parser
 const corrupt=JSON.parse(text);
 corrupt.scene.entities[0].scaling=[0,1,1];
 assert.throws(()=>parseProject(JSON.stringify(corrupt)),/scaling outside/);
 corrupt.scene.entities.push({...corrupt.scene.entities[0]});
 const duplicated=JSON.parse(text);
 duplicated.scene.layers.push({id:'layer-default',name:'Dup',visible:true});
 assert.throws(()=>parseProject(JSON.stringify(duplicated)),/Duplicate layer id/);
});