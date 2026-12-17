// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// Evidence identity only: never treats PNG headers or matching bytes as visual acceptance.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
const signature=Buffer.from([137,80,78,71,13,10,26,10]);
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const bound=64*1024*1024;
function bytes(value,label){
 assert.ok(Buffer.isBuffer(value)&&value.length>0&&value.length<=bound,`${label}: invalid byte buffer`);
 return value;
}
export function identifyVisualArtifacts(row,png,inventory){
 assert.ok(row&&typeof row.workspace==='string'&&/^[a-z][a-z0-9-]{0,63}$/.test(row.workspace),'invalid workspace identity');
 assert.ok(Number.isInteger(row.width)&&row.width>0&&Number.isInteger(row.height)&&row.height>0,'invalid viewport');
 bytes(png,'screenshot');bytes(inventory,'inventory');
 assert.ok(png.length>=33&&png.subarray(0,8).equals(signature)&&png.readUInt32BE(8)===13&&png.toString('ascii',12,16)==='IHDR','invalid PNG header');
 const width=png.readUInt32BE(16),height=png.readUInt32BE(20);
 assert.equal(width,row.width,'PNG width differs from viewport');assert.equal(height,row.height,'PNG height differs from viewport');
 const parsed=JSON.parse(inventory.toString('utf8'));
 assert.equal(parsed?.workspace,row.workspace,'inventory workspace mismatch');
 assert.equal(parsed?.width,row.width,'inventory width mismatch');
 assert.equal(parsed?.height,row.height,'inventory height mismatch');
 assert.equal(parsed?.acceptance,'NOT_RUN','inventory cannot assert acceptance');
 assert.ok(Array.isArray(parsed.controls)&&parsed.controls.length>0,'empty control inventory');
 assert.ok(parsed.controls.every(c=>c&&c.functionalResult==='NOT_RUN'),'inventory cannot assert functional result');
 return {screenshot:{sha256:digest(png),bytes:png.length,width,height},inventory:{sha256:digest(inventory),bytes:inventory.length,controls:parsed.controls.length},acceptance:'NOT_RUN',scope:'byte identity and PNG header dimensions only; pixels and provenance not independently reviewed'};
}
export function verifyVisualArtifactIdentity(row,png,inventory,recorded){
 const actual=identifyVisualArtifacts(row,png,inventory);
 assert.deepEqual(actual,recorded,'visual artifact identity differs');
 return actual;
}
