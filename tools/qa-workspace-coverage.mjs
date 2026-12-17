// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// Workspace discovery is inventory, not acceptance. Baseline perspectives may not disappear.
import assert from 'node:assert/strict';
export const REQUIRED_WORKSPACES=Object.freeze(['vehicle','architecture','hardware','software','simulation','measurement','diagnostics','requirements','verification','project']);
export const REVIEW_VIEWPORTS=Object.freeze([[1280,720],[1920,1080],[2560,1440],[3840,2160],[3440,1440],[390,844]].map(Object.freeze));
function validatedIds(values,kind){
 assert.ok(Array.isArray(values)&&values.length>0,`${kind}: empty or invalid inventory`);
 assert.ok(values.every(v=>typeof v==='string'&&/^[a-z][a-z0-9-]{0,63}$/.test(v)),`${kind}: invalid workspace identity`);
 assert.equal(new Set(values).size,values.length,`${kind}: duplicate workspace identity`);
 return new Set(values);
}
export function reconcileWorkspaces(navigation,panels){
 const nav=validatedIds(navigation,'navigation'),deck=validatedIds(panels,'panels');
 for(const id of REQUIRED_WORKSPACES)assert.ok(nav.has(id)&&deck.has(id),`required workspace missing: ${id}`);
 for(const id of nav)assert.ok(deck.has(id),`navigation without panel: ${id}`);
 for(const id of deck)assert.ok(nav.has(id),`panel without navigation: ${id}`);
 return [...navigation];
}
export function assessVisualMatrix(workspaces,rows){
 const ids=validatedIds(workspaces,'workspaces');
 for(const id of REQUIRED_WORKSPACES)assert.ok(ids.has(id),`required workspace missing: ${id}`);
 assert.ok(Array.isArray(rows),'visual matrix must be an array');
 const expected=new Set([...ids].flatMap(id=>REVIEW_VIEWPORTS.map(([w,h])=>`${id}:${w}x${h}`))), seen=new Set(), files=new Set();
 for(const row of rows){
  const key=`${row?.workspace}:${row?.width}x${row?.height}`;
  assert.ok(expected.has(key),`unexpected visual matrix entry: ${key}`);
  assert.ok(!seen.has(key),`duplicate visual matrix entry: ${key}`);
  seen.add(key);
  for(const [field,suffix] of [['filename','.png'],['inventoryFile','-controls.json']]){
   const name=row[field];assert.equal(name,`${row.workspace}-${row.width}x${row.height}${suffix}`,`invalid ${field}: ${key}`);
   assert.ok(!files.has(name),`duplicate artifact reference: ${name}`);files.add(name);
  }
 }
 assert.deepEqual([...expected].filter(key=>!seen.has(key)),[],'missing visual matrix entries');
 return {expected:expected.size,recorded:seen.size,acceptance:'NOT_RUN',scope:'manifest completeness only; screenshots and artifact bytes not reviewed'};
}
