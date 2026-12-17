// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {REQUIRED_WORKSPACES,REVIEW_VIEWPORTS,reconcileWorkspaces,assessVisualMatrix} from '../tools/qa-workspace-coverage.mjs';
const base=[...REQUIRED_WORKSPACES];
const matrix=ids=>ids.flatMap(workspace=>REVIEW_VIEWPORTS.map(([width,height])=>({workspace,width,height,filename:`${workspace}-${width}x${height}.png`,inventoryFile:`${workspace}-${width}x${height}-controls.json`})));
test('all baseline workspace identities reconcile',()=>assert.deepEqual(reconcileWorkspaces(base,[...base].reverse()),base));
test('new workspace is admitted only with corresponding navigation and panel',()=>{
 const ids=[...base,'assistant'];assert.deepEqual(reconcileWorkspaces(ids,ids),ids);
 assert.throws(()=>reconcileWorkspaces(ids,base),/navigation without panel/);
 assert.throws(()=>reconcileWorkspaces(base,ids),/panel without navigation/);
});
test('missing required workspace fails even when both inventories agree',()=>assert.throws(()=>reconcileWorkspaces(base.slice(1),base.slice(1)),/required workspace missing: vehicle/));
test('duplicate and malformed identities fail',()=>{
 assert.throws(()=>reconcileWorkspaces([...base,base[0]],base),/duplicate/);
 assert.throws(()=>reconcileWorkspaces(base,[...base,'bad id']),/invalid workspace identity/);
 assert.throws(()=>reconcileWorkspaces([],base),/empty/);
});
test('complete six-viewport matrix includes every discovered workspace, never acceptance',()=>{
 const ids=[...base,'assistant'];const result=assessVisualMatrix(ids,matrix(ids));
 assert.equal(result.expected,66);assert.equal(result.recorded,66);assert.equal(result.acceptance,'NOT_RUN');
});
test('missing, duplicate and unexpected matrix rows fail',()=>{
 const rows=matrix(base);assert.throws(()=>assessVisualMatrix(base,rows.slice(1)),/missing visual matrix entries/);
 assert.throws(()=>assessVisualMatrix(base,[...rows,rows[0]]),/duplicate visual matrix entry/);
 assert.throws(()=>assessVisualMatrix(base,[...rows,{...rows[0],width:1}]),/unexpected visual matrix entry/);
});
test('artifact reference must identify the exact workspace and viewport',()=>{
 const rows=matrix(base);rows[0].filename=rows[1].filename;
 assert.throws(()=>assessVisualMatrix(base,rows),/invalid filename/);
 const other=matrix(base);other[0].inventoryFile='other.json';assert.throws(()=>assessVisualMatrix(base,other),/invalid inventoryFile/);
});
