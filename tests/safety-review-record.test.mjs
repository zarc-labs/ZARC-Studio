/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {inspectSafetyReview,MAX_REVIEW_BYTES} from '../tools/safety-review-record.mjs';
import {parseSafetyProject,addSafetyRecord,serializeSafetyProject} from '../lab/safety-project.mjs';
const base=parseSafetyProject(readFileSync(new URL('../examples/safety-project.json',import.meta.url),'utf8'));
const project=addSafetyRecord(base,'items',{id:'ITEM-REVIEW',name:'Synthetic fixture',function:'Display state',boundary:'Virtual model',assumptions:'Offline review fixture'},base.revision);
const bytes=Buffer.from(serializeSafetyProject(project),'utf8');
const record={schema:'zarc-studio.safety-review-record/1',reviewId:'REVIEW-1',projectId:project.projectId,projectRevision:project.revision,projectSha256:createHash('sha256').update(bytes).digest('hex'),reviewer:'Synthetic example reviewer',independenceDeclaration:'Fixture only; independence not verified',scope:'Offline example',findings:[{id:'FINDING-1',targetKind:'item',targetId:project.items[0].id,observation:'Example finding',disposition:'OPEN'}]};
const encode=value=>Buffer.from(JSON.stringify(value),'utf8');
test('SAF-023 revision-bound review record is deterministic and never grants approval',()=>{
 const first=inspectSafetyReview(bytes,encode(record));
 assert.deepEqual(first,inspectSafetyReview(bytes,encode(record)));
 assert.equal(first.identity,'NOT AUTHENTICATED');assert.equal(first.independence,'NOT VERIFIED');assert.equal(first.acceptance,'NOT RUN');assert.equal(first.openFindings,1);
});
test('SAF-023 refuses foreign, stale, forged and unresolved records',()=>{
 for(const bad of [{...record,projectRevision:record.projectRevision+1},{...record,projectSha256:'0'.repeat(64)},{...record,projectId:'FOREIGN'},{...record,approved:true},{...record,findings:[]},{...record,findings:[...record.findings,...record.findings]},{...record,findings:[{...record.findings[0],targetId:'MISSING'}]},{...record,findings:[{...record.findings[0],disposition:'APPROVED'}]}])assert.throws(()=>inspectSafetyReview(bytes,encode(bad)),/Safety review/);
 assert.throws(()=>inspectSafetyReview(bytes,Buffer.alloc(MAX_REVIEW_BYTES+1)),/bounded/);
 assert.throws(()=>inspectSafetyReview(Buffer.concat([bytes,Buffer.from(' ')]),encode(record)),/subject mismatch/);
});
