// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// R1 closure (mission S06-20): tags and metadata in the scene editor.
// The dedicated tag/metadata editing UI is wired: index.html carries the controls,
// studio/scene-editor.mjs binds them to the validated scene-model operations, and the
// scene document persists with the project. Static wiring is pinned here (every control
// id must exist in the markup and have a live handler) plus the behavioural contract of
// the underlying model operations against the real scene model.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const html=read('index.html');
const editor=read('studio/scene-editor.mjs');
const {createScene,addEntity,addTag,removeTag,setMetadata,removeMetadata,validateScene}=await import('../lab/scene-model.mjs');

const CONTROLS=['sceneTagInput','sceneTagAdd','sceneTagRemove','sceneMetaKey','sceneMetaValue','sceneMetaSet','sceneMetaRemove'];

test('tag and metadata editing controls exist in the workspace markup',()=>{
 for(const id of CONTROLS){
  assert.match(html,new RegExp('id="'+id+'"'),'missing control '+id);
 }
 // The controls sit in a labelled tags/metadata section, not buried silently.
 assert.match(html,/Tags and metadata/);
 assert.match(html,/aria-label="Add tag to selected entity"/);
 assert.match(html,/aria-label="Remove tag from selected entity"/);
 assert.match(html,/aria-label="Set metadata on selected entity"/);
 assert.match(html,/aria-label="Remove metadata key from selected entity"/);
});

test('every tag/metadata control is wired to a live handler in the scene editor',()=>{
 for(const id of CONTROLS){
  assert.match(editor,new RegExp("\\$\\('"+id+"'\\)"),'scene editor does not bind '+id);
 }
 // The handlers route through the validated model operations via the undoable edit().
 assert.match(editor,/addTag\(current,entity\.id/);
 assert.match(editor,/removeTag\(current,entity\.id/);
 assert.match(editor,/setMetadata\(current,entity\.id/);
 assert.match(editor,/removeMetadata\(current,entity\.id/);
 assert.match(editor,/edit\(current=>/);
});

test('tag and metadata operations validate, bound and round-trip through the scene model',()=>{
 let scene=createScene();
 scene=addEntity(scene,{kind:'sphere',name:'Sensor',dimensions:{diameter:.3},position:[1.8,1,0],tags:['lidar'],metadata:{range:200}}).scene;
 const sensor=scene.entities.find(e=>e.name==='Sensor').id;
 // Add (the UI add-tag path), refuse duplicates and malformed tags.
 scene=addTag(scene,sensor,'front');
 assert.deepEqual(scene.entities.find(e=>e.id===sensor).tags,['lidar','front']);
 assert.throws(()=>addTag(scene,sensor,'lidar'),/already present/);
 assert.throws(()=>addTag(scene,sensor,'..bad'),/Invalid tag/);
 // Remove (the UI remove-tag path).
 scene=removeTag(scene,sensor,'lidar');
 assert.deepEqual(scene.entities.find(e=>e.id===sensor).tags,['front']);
 // Metadata set accepts text and finite numeric values (the UI set path).
 scene=setMetadata(scene,sensor,{key:'serial',value:'SN-9'});
 scene=setMetadata(scene,sensor,{key:'weight',value:12.5});
 assert.deepEqual(scene.entities.find(e=>e.id===sensor).metadata,{range:200,serial:'SN-9',weight:12.5});
 assert.throws(()=>setMetadata(scene,sensor,{key:'bad key',value:'x'}),/Invalid metadata key/);
 // Metadata remove (the UI remove path).
 scene=removeMetadata(scene,sensor,'serial');
 assert.equal(scene.entities.find(e=>e.id===sensor).metadata.serial,undefined);
 // The edited document still validates and serialises round-trip (project persistence).
 assert.equal(validateScene(scene),true);
 assert.deepEqual(JSON.parse(JSON.stringify(scene)),scene);
});