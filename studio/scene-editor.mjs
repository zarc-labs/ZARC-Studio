// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* Scene editor panel (W1-SCENE). DOM controller for the authoritative scene
   document that lives inside the project (lab/scene-model.mjs via
   lab/domain.mjs Project). Every operation runs through the caller's mutate()
   so it is validated, undoable, workspace-persisted and digest-bound on save.
   The panel mirrors the renderer's scene-editor state (gizmo tool, coordinate
   space, snapping, bounding boxes, collision visualization); when no renderer
   is mounted the model still edits, save and reopen — the viewport simply
   does not display the scene yet. Labels are honest about what is declared
   metadata (collision shapes) versus simulated physics (nothing here). */
 import {
 addEntity,deleteEntities,duplicateEntities,copyEntities,pasteEntities,
 setEntityTransform,groupEntities,ungroupEntities,
 renameEntity,setEntityVisible,setEntityLocked,setEntityLayer,
 addLayer,renameLayer,removeLayer,setLayerVisible,
 addTag,removeTag,setMetadata,removeMetadata,
 setEntityMaterial,setEntityCollision,setEntityPivot,
 alignEntities,distributeEntities,searchEntities,validateScene
} from '../lab/scene-model.mjs';

const KIND_DIMENSIONS={box:{width:1,height:1,depth:1},sphere:{diameter:1},cylinder:{diameter:1,height:1},torus:{diameter:1,thickness:.25}};
const ALIGN_OPTIONS=[['minX','Align left faces (min X)'],['maxX','Align right faces (max X)'],['minY','Align bottoms (min Y)'],['maxY','Align tops (max Y)'],['minZ','Align front faces (min Z)'],['maxZ','Align back faces (max Z)'],['centerX','Center on X'],['centerY','Center on Y'],['centerZ','Center on Z']];

export function mountSceneEditor({getProject,mutate,notify,getRenderer,t}){
 const $=id=>document.getElementById(id);
 let selection=new Set(),clipboard=null,searchQuery='';
 const view={gizmoTool:'none',gizmoSpace:'world',snapStep:.5,snapGround:false,snapRotation:null,showBounds:false,showCollision:false};
 const tree=$('sceneHierarchy'),status=$('sceneEditorStatus'),inspector=$('sceneInspector');

 const scene=()=>getProject().sceneState();
 const entities=()=>scene().entities;
 const byId=id=>entities().find(e=>e.id===id);
 const selectedEntities=()=>[...selection].map(byId).filter(Boolean);

 function edit(apply){
  mutate(()=>getProject().editScene(current=>apply(current)));
 }
 function requireSelection(){
  if(!selection.size)throw Error('Select at least one scene entity first');
  return selectedEntities();
 }
 function primary(){
  const selected=selectedEntities();
  if(selected.length!==1)throw Error('This operation needs exactly one selected entity');
  return selected[0];
 }

 function syncRenderer(){
  const renderer=getRenderer();
  if(!renderer?.setSceneEditor)return;
  try{
   renderer.setSceneEditor({scene:scene(),selection:[...selection],showBounds:view.showBounds,showCollision:view.showCollision,
    gizmo:{tool:view.gizmoTool,space:view.gizmoSpace,snap:{position:view.snapStep,ground:view.snapGround?0:null,rotation:view.snapRotation}}});
  }catch(error){notify('Scene viewport sync failed: '+error.message);}
 }

 function rowFor(entity,depth,visibleLayers){
  const row=document.createElement('div');
  row.className='scene-row';
  row.style.marginLeft=(depth*14)+'px';
  const button=document.createElement('button');
  button.type='button';
  button.textContent=entity.name+' ('+entity.kind+')';
  button.setAttribute('aria-pressed',String(selection.has(entity.id)));
  button.onclick=event=>{
   if(event.ctrlKey||event.metaKey){
    if(selection.has(entity.id))selection.delete(entity.id);else selection.add(entity.id);
   }else selection=new Set([entity.id]);
   refresh();
  };
  row.append(button);
  const markers=[];
  if(entity.locked)markers.push('locked');
  if(!entity.visible)markers.push('hidden');
  if(!(visibleLayers.get(entity.layerId)??true))markers.push('layer hidden');
  if(markers.length){const span=document.createElement('span');span.className='hint';span.textContent=' — '+markers.join(', ');row.append(span);}
  const focus=document.createElement('button');
  focus.type='button';focus.textContent=t('focus');focus.setAttribute('aria-label','Focus camera on '+entity.name);
  focus.onclick=()=>{const renderer=getRenderer();if(!renderer?.focusSceneEntity)throw Error('Renderer unavailable');renderer.focusSceneEntity(entity.id);};
  row.append(focus);
  return row;
 }

 function renderTree(){
  tree.replaceChildren();
  const sceneDoc=scene();
  const visibleLayers=new Map(sceneDoc.layers.map(layer=>[layer.id,layer.visible]));
  const matches=new Set(searchEntities(sceneDoc,searchQuery));
  const children=new Map();
  for(const entity of sceneDoc.entities)if(entity.parent!==null){if(!children.has(entity.parent))children.set(entity.parent,[]);children.get(entity.parent).push(entity);}
  const walk=(id,depth)=>{
   for(const entity of children.get(id)??[]){
    if(!searchQuery||matches.has(entity.id))tree.append(rowFor(entity,depth,visibleLayers));
    walk(entity.id,depth+1);
   }
  };
  for(const root of sceneDoc.entities.filter(e=>e.parent===null)){
   if(!searchQuery||matches.has(root.id))tree.append(rowFor(root,0,visibleLayers));
   walk(root.id,1);
  }
  if(!tree.childElementCount){const empty=document.createElement('p');empty.className='hint';empty.textContent=searchQuery?'No scene entities match the search.':'No scene entities yet. Create a primitive above.';tree.append(empty);}
 }

 function renderLayers(){
  const sceneDoc=scene();
  const select=$('sceneLayerSelect'),previous=select.value;
  select.replaceChildren(...sceneDoc.layers.map(layer=>{const option=document.createElement('option');option.value=layer.id;option.textContent=layer.name+(layer.visible?'':' (hidden)');return option;}));
  if([...select.options].some(option=>option.value===previous))select.value=previous;
  const active=sceneDoc.layers.find(layer=>layer.id===select.value);
  $('sceneLayerVisible').checked=active?active.visible:false;
 }

 function renderInspector(){
  inspector.replaceChildren();
  const selected=selectedEntities();
  if(!selected.length){const empty=document.createElement('p');empty.className='hint';empty.textContent='No entity selected. Select rows in the hierarchy or pick entities in the viewport.';inspector.append(empty);return;}
  for(const entity of selected){
   const block=document.createElement('div');
   const heading=document.createElement('h3');heading.textContent=entity.name+' — '+entity.id;
   const data=document.createElement('pre');
   data.textContent=JSON.stringify({kind:entity.kind,dimensions:entity.dimensions??null,parent:entity.parent,position:entity.position,rotation:entity.rotation,scaling:entity.scaling,meshOffset:entity.meshOffset,visible:entity.visible,locked:entity.locked,layerId:entity.layerId,tags:entity.tags,metadata:entity.metadata,material:entity.material??null,collision:entity.collision??null},null,2);
   block.append(heading,data);inspector.append(block);
  }
  const note=document.createElement('p');
  note.className='hint';
  note.textContent='Declared scene metadata. Collision shapes are a data contract for later physics (W1-PHYSICS); no contact is simulated here. Bounds used by alignment are axis-aligned declared-dimension bounds.';
  inspector.append(note);
 }

 function refresh(){
  const document=scene();
  validateScene(document);
  renderTree();renderLayers();renderInspector();
  const count=document.entities.length;
  status.textContent=count+' scene entit'+(count===1?'y':'ies')+' · '+selection.size+' selected'+(clipboard?' · clipboard: '+clipboard.entities.length+' entit'+(clipboard.entities.length===1?'y':'ies'):'')+' · gizmo '+view.gizmoTool+' ('+view.gizmoSpace+')'+(view.snapStep?' · grid snap '+view.snapStep:' · no grid snap')+(view.showBounds?' · bounding boxes on':'')+(view.showCollision?' · collision shapes shown':'')+'.';
  const single=selection.size===1;
  $('sceneDuplicate').disabled=!selection.size;$('sceneDelete').disabled=!selection.size;
  $('sceneCopy').disabled=!selection.size;$('scenePaste').disabled=!clipboard;
  $('sceneGroup').disabled=selection.size<2;$('sceneUngroup').disabled=!single||primary().kind!=='group';
  $('sceneLockToggle').disabled=!selection.size;$('sceneVisibleToggle').disabled=!selection.size;
  $('sceneRenameApply').disabled=!single;$('scenePivotApply').disabled=!single;
  $('sceneTransformApply').disabled=!single;$('sceneMaterialApply').disabled=!single;$('sceneMaterialClear').disabled=!single||!byId([...selection][0])?.material;
  $('sceneTagAdd').disabled=!single;$('sceneTagRemove').disabled=!single;
  $('sceneMetaSet').disabled=!single;$('sceneMetaRemove').disabled=!single;
  $('sceneCollisionAdd').disabled=!single;$('sceneCollisionRemove').disabled=!single||!byId([...selection][0])?.collision?.shapes?.length;
  $('sceneCollisionClear').disabled=!single||!byId([...selection][0])?.collision;
  $('sceneAlignApply').disabled=selection.size<2;$('sceneDistributeApply').disabled=selection.size<3;
  $('sceneLayerAssign').disabled=!selection.size;
  if(selection.size===1){const entity=primary();$('sceneRename').value=entity.name;}
  syncRenderer();
 }

 // ---- controls ---------------------------------------------------------------
 $('sceneSearch').oninput=()=>{searchQuery=$('sceneSearch').value;renderTree();};
 $('sceneCreate').onclick=()=>{
  const kind=$('sceneCreateKind').value;
  const height=KIND_DIMENSIONS[kind]?.height??1;
  let createdId=null;
  edit(current=>{const result=addEntity(current,{kind,name:nextName(current,kind),dimensions:KIND_DIMENSIONS[kind],position:[0,height/2,0]});createdId=result.id;return result.scene;});
  selection=new Set([createdId]);refresh();
 };
 function nextName(document,kind){
  let n=1;while(document.entities.some(e=>e.name===kind+' '+n))n++;
  return kind+' '+String(n);
 }
 $('sceneDuplicate').onclick=()=>{
  const ids=[...selection];let created=[];
  edit(current=>{const result=duplicateEntities(current,ids,{offset:[1,0,0]});created=result.ids;return result.scene;});
  selection=new Set(created);refresh();
 };
 $('sceneDelete').onclick=()=>{
  const doomed=new Set([...selection]);
  const collect=(document,id)=>{for(const child of document.entities.filter(e=>e.parent===id)){doomed.add(child.id);collect(document,child.id);}};
  for(const id of [...selection])collect(scene(),id);
  if(!confirm('Delete '+doomed.size+' scene entit'+(doomed.size===1?'y':'ies')+' (including descendants)? Undo is available.'))return;
  edit(current=>deleteEntities(current,[...selection]).scene);
  selection=new Set();refresh();
 };
 $('sceneCopy').onclick=()=>{clipboard=copyEntities(scene(),[...selection]);notify('Copied '+clipboard.entities.length+' scene entit'+(clipboard.entities.length===1?'y':'ies')+' to the session clipboard (not persisted with the project).');refresh();};
 $('scenePaste').onclick=()=>{
  if(!clipboard)return;
  let created=[];
  edit(current=>{const result=pasteEntities(current,clipboard,{});created=result.ids;return result.scene;});
  selection=new Set(created);refresh();
 };
 $('sceneGroup').onclick=()=>{const ids=[...selection];const result=groupEntities(scene(),ids,{name:'Group'});edit(current=>result.scene);selection=new Set([result.id]);refresh();};
 $('sceneUngroup').onclick=()=>{const result=ungroupEntities(scene(),primary().id);edit(current=>result.scene);selection=new Set(result.ids);refresh();};
 $('sceneLockToggle').onclick=()=>{
  const selected=selectedEntities();const lock=!selected.every(e=>e.locked);
  edit(current=>{let next=current;for(const entity of selected)next=setEntityLocked(next,entity.id,lock);return next;});
  refresh();
 };
 $('sceneVisibleToggle').onclick=()=>{
  const selected=selectedEntities();const visible=!selected.every(e=>e.visible);
  edit(current=>{let next=current;for(const entity of selected)next=setEntityVisible(next,entity.id,visible);return next;});
  refresh();
 };
 $('sceneRenameApply').onclick=()=>{const entity=primary();edit(current=>renameEntity(current,entity.id,$('sceneRename').value));refresh();};
 $('sceneTransformApply').onclick=()=>{
  const entity=primary();
  const read=(id,parse=Number)=>{const input=$(id);if(!input.checkValidity()){input.setAttribute('aria-invalid','true');input.reportValidity();input.focus();throw Error('Invalid transform input');}input.removeAttribute('aria-invalid');return parse(input.value);};
  const transform={position:[read('scenePosX'),read('scenePosY'),read('scenePosZ')],rotation:[read('sceneRotX'),read('sceneRotY'),read('sceneRotZ')],scaling:[read('sceneScaleX'),read('sceneScaleY'),read('sceneScaleZ')]};
  edit(current=>setEntityTransform(current,entity.id,transform));refresh();
 };
 $('scenePivotApply').onclick=()=>{const entity=primary();edit(current=>setEntityPivot(current,entity.id,$('scenePivotMode').value));refresh();};
 $('sceneAlignApply').onclick=()=>{const result=alignEntities(scene(),[...selection],$('sceneAlignMode').value);edit(current=>result.scene);refresh();};
 $('sceneDistributeApply').onclick=()=>{const result=distributeEntities(scene(),[...selection],$('sceneDistributeAxis').value);edit(current=>result.scene);refresh();};
 $('sceneLayerAssign').onclick=()=>{const layerId=$('sceneLayerSelect').value;edit(current=>{let next=current;for(const id of selection)next=setEntityLayer(next,id,layerId);return next;});refresh();};
 $('sceneLayerAdd').onclick=()=>{edit(current=>addLayer(current,{name:$('sceneLayerName').value}));$('sceneLayerName').value='';refresh();};
 $('sceneLayerRename').onclick=()=>{edit(current=>renameLayer(current,$('sceneLayerSelect').value,$('sceneLayerName').value||'Layer'));refresh();};
 $('sceneLayerDelete').onclick=()=>{edit(current=>removeLayer(current,$('sceneLayerSelect').value));refresh();};
 $('sceneLayerVisible').onchange=()=>{edit(current=>setLayerVisible(current,$('sceneLayerSelect').value,$('sceneLayerVisible').checked));refresh();};
 $('sceneTagAdd').onclick=()=>{const entity=primary();edit(current=>addTag(current,entity.id,$('sceneTagInput').value.trim()));$('sceneTagInput').value='';refresh();};
 $('sceneTagRemove').onclick=()=>{const entity=primary();edit(current=>removeTag(current,entity.id,$('sceneTagInput').value.trim()));refresh();};
 $('sceneMetaSet').onclick=()=>{
  const entity=primary(),key=$('sceneMetaKey').value.trim(),value=$('sceneMetaValue').value;
  if(!key)return;
  const numeric=Number(value);
  edit(current=>setMetadata(current,entity.id,{key,value:value.trim()!==''&&Number.isFinite(numeric)&&value.trim()===String(numeric)?numeric:value}));
  refresh();
 };
 $('sceneMetaRemove').onclick=()=>{const entity=primary();edit(current=>removeMetadata(current,entity.id,$('sceneMetaKey').value.trim()));refresh();};
 $('sceneMaterialApply').onclick=()=>{
  const entity=primary();
  const material={albedo:$('sceneMatColor').value,metallic:Number($('sceneMatMetallic').value),roughness:Number($('sceneMatRoughness').value),alpha:Number($('sceneMatAlpha').value)};
  edit(current=>setEntityMaterial(current,entity.id,material));refresh();
 };
 $('sceneMaterialClear').onclick=()=>{const entity=primary();edit(current=>setEntityMaterial(current,entity.id,null));refresh();};
 $('sceneCollisionAdd').onclick=()=>{
  const entity=primary(),kind=$('sceneCollisionKind').value;
  const size=Number($('sceneCollisionSize').value),height=Number($('sceneCollisionHeight').value);
  const offset=[Number($('sceneCollisionOffsetX').value),Number($('sceneCollisionOffsetY').value),Number($('sceneCollisionOffsetZ').value)];
  const shape=kind==='box'?{kind,size:[size,size,size],offset}:kind==='sphere'?{kind,radius:size,offset}:{kind,radius:size,height,offset};
  const shapes=[...(entity.collision?.shapes??[]),shape];
  edit(current=>setEntityCollision(current,entity.id,shapes));refresh();
 };
 $('sceneCollisionRemove').onclick=()=>{
  const entity=primary(),shapes=[...(entity.collision?.shapes??[])];
  shapes.pop();
  edit(current=>setEntityCollision(current,entity.id,shapes.length?shapes:null));refresh();
 };
 $('sceneCollisionClear').onclick=()=>{const entity=primary();edit(current=>setEntityCollision(current,entity.id,null));refresh();};
 $('sceneShowBounds').onchange=()=>{view.showBounds=$('sceneShowBounds').checked;refresh();};
 $('sceneShowCollision').onchange=()=>{view.showCollision=$('sceneShowCollision').checked;refresh();};
 $('sceneGizmoTool').onchange=()=>{view.gizmoTool=$('sceneGizmoTool').value;refresh();};
 $('sceneGizmoSpace').onchange=()=>{view.gizmoSpace=$('sceneGizmoSpace').value;refresh();};
 $('sceneSnapStep').onchange=()=>{const value=$('sceneSnapStep').value.trim();view.snapStep=value===''?null:Number(value);refresh();};
 $('sceneSnapGround').onchange=()=>{view.snapGround=$('sceneSnapGround').checked;refresh();};
 $('sceneSnapRotation').onchange=()=>{const value=$('sceneSnapRotation').value.trim();view.snapRotation=value===''?null:Number(value);refresh();};
 // Lighting/camera: drive the same renderer state as the viewport controls;
 // honest labels — per-light editing and camera animation are not connected.
 $('sceneLighting').onchange=()=>{const renderer=getRenderer();if(!renderer?.setLighting)throw Error('Renderer unavailable');renderer.setLighting($('sceneLighting').value);$('studioLighting').value=$('sceneLighting').value;notify('Studio lighting preset applied to the viewport.');};
 $('sceneExposure').oninput=()=>{const renderer=getRenderer();if(!renderer?.setExposure)return;renderer.setExposure(Number($('sceneExposure').value));};
 $('sceneCamera').onchange=()=>{const renderer=getRenderer();if(!renderer?.setCamera)throw Error('Renderer unavailable');renderer.setCamera($('sceneCamera').value);$('camera').value=$('sceneCamera').value;};

 return Object.freeze({
  refresh,
  selection:()=>[...selection],
  pickFromViewport(id){selection=new Set([id]);refresh();},
  commitTransform(id,transform){edit(current=>setEntityTransform(current,id,transform));}
 });
}