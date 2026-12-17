// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {identifyVisualArtifacts,verifyVisualArtifactIdentity} from '../tools/qa-visual-artifact.mjs';
// Actual small PNG fixture; no product screenshots or product acceptance.
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jR1sAAAAASUVORK5CYII=','base64');
const row={workspace:'vehicle',width:1,height:1};
const inv=(overrides={})=>Buffer.from(JSON.stringify({...row,acceptance:'NOT_RUN',controls:[{functionalResult:'NOT_RUN'}],...overrides}));
test('valid fixture produces exact dimensions, byte counts and stable hashes without acceptance',()=>{
 const i=inv(),r=identifyVisualArtifacts(row,png,i);assert.equal(r.screenshot.width,1);assert.equal(r.screenshot.bytes,png.length);assert.equal(r.inventory.bytes,i.length);assert.match(r.screenshot.sha256,/^[a-f0-9]{64}$/);assert.equal(r.acceptance,'NOT_RUN');assert.deepEqual(verifyVisualArtifactIdentity(row,png,i,r),r);
});
test('malformed PNG and wrong viewport are refused',()=>{
 assert.throws(()=>identifyVisualArtifacts(row,Buffer.from('not a PNG'),inv()),/PNG header/);
 assert.throws(()=>identifyVisualArtifacts({...row,width:2},png,inv()),/PNG width/);
 assert.throws(()=>identifyVisualArtifacts({...row,height:2},png,inv()),/PNG height/);
});
test('inventory mismatch and malformed JSON are refused',()=>{
 assert.throws(()=>identifyVisualArtifacts(row,png,inv({workspace:'hardware'})),/workspace mismatch/);
 assert.throws(()=>identifyVisualArtifacts(row,png,inv({width:2})),/width mismatch/);
 assert.throws(()=>identifyVisualArtifacts(row,png,Buffer.from('{')),SyntaxError);
});
test('inventory cannot assert functional or acceptance results or be empty',()=>{
 assert.throws(()=>identifyVisualArtifacts(row,png,inv({acceptance:'PASSED'})),/cannot assert acceptance/);
 assert.throws(()=>identifyVisualArtifacts(row,png,inv({controls:[{functionalResult:'PASS'}]})),/cannot assert functional result/);
 assert.throws(()=>identifyVisualArtifacts(row,png,inv({controls:[]})),/empty control inventory/);
});
test('changed screenshot or inventory bytes cannot match recorded identity',()=>{
 const i=inv(),r=identifyVisualArtifacts(row,png,i),changed=Buffer.from(png);changed[35]^=1;
 assert.throws(()=>verifyVisualArtifactIdentity(row,changed,i,r),/identity differs/);
 assert.throws(()=>verifyVisualArtifactIdentity(row,png,Buffer.concat([i,Buffer.from('\n')]),r),/identity differs/);
});
test('empty or invalid buffers and invalid workspace are refused',()=>{
 assert.throws(()=>identifyVisualArtifacts(row,Buffer.alloc(0),inv()),/invalid byte buffer/);
 assert.throws(()=>identifyVisualArtifacts(row,png,'{}'),/invalid byte buffer/);
 assert.throws(()=>identifyVisualArtifacts({...row,workspace:'bad id'},png,inv()),/workspace identity/);
});
