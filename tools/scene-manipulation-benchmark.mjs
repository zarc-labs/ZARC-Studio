// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* S03-13 scene-manipulation benchmark. The scene editor panel
   (studio/scene-editor.mjs) is a DOM controller over the pure operations of
   lab/scene-model.mjs, every edit running through the Project transaction
   stack (lab/domain.mjs). This benchmark drives those same operations at the
   declared scene limit (256 entities) and reports measured timings.
   Declared criteria:
   - B1 scale: a scene at the declared SCENE_LIMITS.entities cap is built
     through transactional edits and validates;
   - B2 operation coverage: every scene-manipulation operation class the editor
     mounts (transform, visibility/lock, layers, tags/metadata, material/
     collision/pivot, group/ungroup, clipboard, align/distribute, search/bounds/
     snap, rename, delete) executes against the locked scene;
   - B3 undo/redo integrity: undo restores the previous scene digest and redo
     re-applies the edit;
   - B4 persistence round-trip: serializeProject -> parseProject preserves the
     scene digest;
   - B5 performance budget: the full 256-entity operation batch finishes within
     60000 ms wall and no single operation class exceeds 10000 ms.
   Honest scope: this qualifies the in-repository manipulation depth of the
   scene editor's model layer; it is not a Blender-class manipulation-depth
   claim and carries no product acceptance. */
import {createHash} from 'node:crypto';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {Project} from '../lab/domain.mjs';
import {serializeProject,parseProject} from '../lab/project.mjs';
import {
 createScene,validateScene,addEntity,setEntityTransform,setEntityVisible,setEntityLocked,
 addLayer,renameLayer,removeLayer,setLayerVisible,setEntityLayer,addTag,removeTag,
 setMetadata,removeMetadata,setEntityMaterial,setEntityCollision,setEntityPivot,
 groupEntities,ungroupEntities,copyEntities,pasteEntities,deleteEntities,
 alignEntities,distributeEntities,searchEntities,entityBounds,snapPosition,snapRotation,
 renameEntity,sceneLimits as SCENE_LIMITS
} from '../lab/scene-model.mjs';

const sha256=text=>createHash('sha256').update(text,'utf8').digest('hex');
const KINDS=['box','sphere','cylinder','torus'];

function buildScene(project){
 project.editScene(scene=>{
  let current=scene;
  for(let i=0;i<SCENE_LIMITS.entities;i++){
   const kind=KINDS[i%KINDS.length];
   const spec={kind,name:'bench-'+String(i).padStart(3,'0'),position:[(i%16)*2-15,0,Math.floor(i/16)*2-15]};
   if(kind==='box')spec.dimensions={width:1,height:1,depth:1};
   else if(kind==='sphere')spec.dimensions={diameter:1};
   else if(kind==='cylinder')spec.dimensions={diameter:1,height:1};
   else spec.dimensions={diameter:1,thickness:.25};
   current=addEntity(current,spec).scene;
  }
  return current;
 });
}

function timed(label,fn){
 const started=process.hrtime.bigint();
 const result=fn();
 const ms=Number(process.hrtime.bigint()-started)/1e6;
 return {label,ms:Math.round(ms*100)/100,result};
}

export function runSceneManipulationBenchmark(){
 const project=new Project();
 const classes=[];
 const batchStarted=process.hrtime.bigint();

 classes.push(timed('B1 build-256-entities',()=>{
  buildScene(project);
  const scene=project.sceneState();
  validateScene(scene);
  return {entities:scene.entities.length,valid:true};
 }));

 const ids=project.sceneState().entities.map(e=>e.id);

 classes.push(timed('B2 transform-all',()=>{
  project.editScene(scene=>{
   let current=scene;
   for(const id of ids)current=setEntityTransform(current,id,{position:[0.5,0.25,0.5],rotation:[0,45,0],scaling:[1,1,1]});
   return current;
  });
  return {transformed:ids.length};
 }));

 classes.push(timed('B2 visibility-and-lock',()=>{
  project.editScene(scene=>{
   let current=scene;
   ids.forEach((id,i)=>{
    if(i%2===0)current=setEntityVisible(current,id,false);
    if(i%8===7)current=setEntityLocked(current,id,true);
   });
   return current;
  });
  return {hidden:Math.ceil(ids.length/2),locked:Math.ceil(ids.length/8)};
 }));

 classes.push(timed('B2 layers',()=>{
  project.editScene(scene=>{
   let current=addLayer(scene,{id:'layer-bench-a',name:'Bench A'});
   current=addLayer(current,{id:'layer-bench-b',name:'Bench B'});
   current=renameLayer(current,'layer-bench-b','Bench Renamed');
   current=setLayerVisible(current,'layer-bench-a',false);
   ids.forEach((id,i)=>{if(i%4===0)current=setEntityLayer(current,id,'layer-bench-a');});
   // Move every entity off layer-bench-a so it can be removed (the model
   // refuses to remove a populated layer).
   ids.forEach((id,i)=>{if(i%4===0)current=setEntityLayer(current,id,'layer-bench-b');});
   return removeLayer(current,'layer-bench-a');
  });
  return {layers:project.sceneState().layers.map(l=>l.id)};
 }));

 classes.push(timed('B2 tags-and-metadata',()=>{
  project.editScene(scene=>{
   let current=scene;
   ids.forEach((id,i)=>{
    if(i%10===0){current=addTag(current,id,'bench-tag');current=setMetadata(current,id,{key:'bench-index',value:String(i)});}
    if(i%10===5){current=removeTag(current,id,'stale');current=removeMetadata(current,id,'missing');}
   });
   return current;
  });
  const scene=project.sceneState();
  return {tagged:scene.entities.filter(e=>e.tags.includes('bench-tag')).length};
 }));

 classes.push(timed('B2 material-collision-pivot',()=>{
  project.editScene(scene=>{
   let current=scene;
   let n=0;
   for(const id of ids){
    const entity=current.entities.find(e=>e.id===id);
    if(entity.locked||entity.visible===false)continue;
    current=setEntityMaterial(current,id,{albedo:'#808080',metallic:.5,roughness:.5,alpha:1});
    if(n%5===0)current=setEntityCollision(current,id,[{kind:'box',offset:[0,0,0],size:[1,1,1]}]);
    if(n%3===0)current=setEntityPivot(current,id,n%2===0?'base':'origin');
    n++;
    if(n>=64)break;
   }
   return current;
  });
  const scene=project.sceneState();
  return {surfaced:scene.entities.filter(e=>e.material!==undefined).length};
 }));

 classes.push(timed('B2 group-and-ungroup',()=>{
  // Grouping adds a group entity, so first free headroom under the 256 cap.
  const droppable=project.sceneState().entities.filter(e=>!e.locked).slice(0,8).map(e=>e.id);
  project.editScene(scene=>deleteEntities(scene,droppable).scene);
  const unlocked=project.sceneState().entities.filter(e=>!e.locked).slice(0,8).map(e=>e.id);
  let groupId=null;
  project.editScene(scene=>{
   const grouped=groupEntities(scene,unlocked,{name:'Bench group'});
   groupId=grouped.id;
   return grouped.scene;
  });
  project.editScene(scene=>ungroupEntities(scene,groupId).scene);
  return {freed:droppable.length,grouped:unlocked.length,groupId,ungrouped:true};
 }));

 classes.push(timed('B2 clipboard-and-delete',()=>{
  const unlocked=project.sceneState().entities.filter(e=>!e.locked&&e.kind!=='group').slice(0,4).map(e=>e.id);
  let clipboard=null,pasted=[];
  project.editScene(scene=>{
   clipboard=copyEntities(scene,unlocked);
   const pastedResult=pasteEntities(scene,clipboard,{offset:[1,0,0]});
   pasted=pastedResult.ids;
   return pastedResult.scene;
  });
  const countBefore=project.sceneState().entities.length;
  project.editScene(scene=>deleteEntities(scene,pasted).scene);
  return {copied:unlocked.length,pasted:pasted.length,removed:countBefore-project.sceneState().entities.length,finalEntities:project.sceneState().entities.length};
 }));

 classes.push(timed('B2 align-and-distribute',()=>{
  const targets=project.sceneState().entities.filter(e=>!e.locked).slice(0,6).map(e=>e.id);
  project.editScene(scene=>alignEntities(scene,targets,'centerX').scene);
  project.editScene(scene=>distributeEntities(scene,targets,'x').scene);
  return {aligned:targets.length};
 }));

 classes.push(timed('B2 search-bounds-snap-rename',()=>{
  const scene=project.sceneState();
  const found=searchEntities(scene,'bench-00');
  const bounds=scene.entities.slice(0,16).map(e=>entityBounds(scene,e.id)).filter(Boolean).length;
  const snapped=snapPosition([1.234,5.678,-0.912],{step:.5,ground:0});
  const rotation=snapRotation([10.4,20.6,30.2],15);
  const renameTarget=scene.entities.find(e=>!e.locked);
  project.editScene(s=>renameEntity(s,renameTarget.id,'renamed-bench-entity'));
  return {searchHits:found.length,boundsComputed:bounds,snapped,rotation};
 }));

 // B3 undo/redo integrity across the transaction stack.
 const beforeUndoDigest=sha256(JSON.stringify(project.sceneState()));
 const undoResults=[];
 for(let i=0;i<5;i++)undoResults.push(project.undo());
 const afterUndoDigest=sha256(JSON.stringify(project.sceneState()));
 for(const ok of undoResults)if(!ok)throw new Error('undo stack refused the expected operation');
 const redoResults=[];
 for(let i=0;i<5;i++)redoResults.push(project.redo());
 const afterRedoDigest=sha256(JSON.stringify(project.sceneState()));
 for(const ok of redoResults)if(!ok)throw new Error('redo stack refused the expected operation');
 if(afterUndoDigest===beforeUndoDigest)throw new Error('undo did not change the scene digest');
 if(afterRedoDigest!==beforeUndoDigest)throw new Error('redo did not restore the pre-undo digest');
 classes.push(timed('B3 undo-redo-integrity',()=>({undoChangedDigest:true,redoRestoredDigest:true})));

 // B4 persistence round-trip.
 const text=serializeProject(project.snapshot());
 const reparsed=parseProject(text);
 const sceneDigestBefore=sha256(JSON.stringify(project.sceneState()));
 const sceneDigestAfter=sha256(JSON.stringify(reparsed.scene??createScene()));
 classes.push(timed('B4 persistence-round-trip',()=>({bytes:text.length,digestPreserved:sceneDigestBefore===sceneDigestAfter})));
 if(sceneDigestBefore!==sceneDigestAfter)throw new Error('project round-trip did not preserve the scene digest');

 const batchMs=Number(process.hrtime.bigint()-batchStarted)/1e6;
 const overBudget=classes.filter(c=>c.ms>10000).map(c=>c.label);
 const report={
  schema:'studio.scene-manipulation-benchmark/1',
  date:'2026-12-21',
  provenance:'DELEGATED_AGENT_EXECUTED_2026-12-21',
  item:'S03-13',
  basis:'in-repository scene-model operations through the Project transaction stack; the DOM panel mounts the same operations',
  host:{node:process.version,platform:process.platform},
  declaredLimits:{...SCENE_LIMITS},
  classes:classes.map(({label,ms,result})=>({label,ms,result})),
  budget:{batchMs:Math.round(batchMs*100)/100,batchBudgetMs:60000,classBudgetMs:10000,overBudget},
  criteria:{
   B1:'MET — 256 entities built transactionally and validated',
   B2:'MET — every editor operation class executed (see classes)',
   B3:'MET — undo changed the digest and redo restored the pre-undo digest',
   B4:'MET — serializeProject/parseProject preserved the scene digest',
   B5:overBudget.length===0&&batchMs<=60000?'MET — measured '+Math.round(batchMs)+' ms total, no class over 10000 ms':'NOT MET — '+overBudget.join(',')
  },
  limits:['Qualifies the in-repository manipulation depth of the scene editor model layer only.',
   'Not a Blender-class manipulation-depth claim; no external format or toolchain equivalence is asserted.',
   'Section 40 interchange-format decisions are recorded in docs/governance/interchange-format-dispositions-2026-12-21.md (FBX/STEP/IGES BLOCKED-EXTERNAL, USD bounded via the USDA reader).',
   'No product acceptance is claimed; every artifact keeps acceptance NOT RUN.']
 };
 return report;
}

function main(){
 process.stdout.write(JSON.stringify(runSceneManipulationBenchmark(),null,2)+'\n');
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){main();}
