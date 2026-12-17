// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {workspacePresetIds,workspacePreset} from '../studio/workspace-presets.mjs';
const pages=['vehicle','architecture','hardware','software','simulation','measurement','diagnostics','requirements','verification','project','assistant'];
test('all six specified role presets are available in stable order',()=>{
 assert.deepEqual(workspacePresetIds,['explorer','student','engineer','developer','oem','executive']);
 assert.ok(Object.isFrozen(workspacePresetIds));
});
test('each preset has valid unique tabs, active page and optional split',()=>{
 for(const id of workspacePresetIds){const p=workspacePreset(id);assert.ok(p.tabs.every(x=>pages.includes(x)));assert.equal(new Set(p.tabs).size,p.tabs.length);assert.ok(p.tabs.includes(p.page));if(p.secondary!==null){assert.ok(p.tabs.includes(p.secondary));assert.notEqual(p.secondary,p.page);}}
});
test('presets only contain display settings in the existing layout schema',()=>{
 for(const id of workspacePresetIds){const p=workspacePreset(id);assert.deepEqual(Object.keys(p).sort(),['arrangement','explorer','inspector','monitorHeight','page','panels','secondary','splitDirection','splitRatio','tabs','version'].sort());assert.equal(p.version,1);assert.ok(p.explorer>=160&&p.explorer<=340);assert.ok(p.inspector>=200&&p.inspector<=380);assert.ok(p.monitorHeight>=100&&p.monitorHeight<=360);assert.ok(p.splitRatio>=30&&p.splitRatio<=70);assert.ok(Object.values(p.panels).every(x=>typeof x==='boolean'));}
});
test('each call creates independent mutable display values',()=>{
 const p=workspacePreset('engineer');p.tabs.pop();p.panels.explorer=false;p.page='invalid';const fresh=workspacePreset('engineer');assert.ok(fresh.tabs.includes('verification'));assert.equal(fresh.panels.explorer,true);assert.equal(fresh.page,'architecture');
});
test('unknown and inherited identities are rejected',()=>{
 for(const id of ['unknown','constructor','__proto__',null,undefined])assert.throws(()=>workspacePreset(id),RangeError);
});
test('role presets have distinct presentation layouts without privilege flags',()=>{
 assert.equal(new Set(workspacePresetIds.map(id=>JSON.stringify(workspacePreset(id)))).size,6);
 assert.equal(workspacePreset('executive').panels.monitor,false);
 assert.equal(workspacePreset('developer').page,'software');
});
