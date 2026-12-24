/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// Extended OAIF 2.0.0 candidate consumption tests (mission §26 areas).
//
// NOTHING HERE LEAVES THE REPOSITORY
// Every byte is a Studio-tracked file under examples/oaif-2.0.0/, vendored from
// zarc-labs/OAIF 932cdee7d47ff94adbf844ca27daca90bb932a30 by
// tools/oaif200-pin.mjs. The previous version of this suite read a sibling
// checkout through the sibling-root inspector and gated its area-count
// assertion on that directory existing, which made the result machine-dependent:
// it passed on a developer machine that happened to hold the clone and reported
// zero elsewhere. That dependency is gone, and the last test asserts it stays
// gone: no sibling checkout path, no ambient upstream root, no skip of any kind.
//
// WHY THE FAILURES ARE TESTED TOO
// A suite that only ever sees success proves nothing about the accounting. The
// falsification tests here delete a vendored file from a temporary copy, flip a
// byte, truncate a byte and rewrite a declared state, and require the consumer
// to name the artifact that moved. A plan that could not fail this way could not
// be trusted to pass either.
//
// Every result is REVIEW_ONLY / NON-NORMATIVE: the candidate is
// CANDIDATE_NOT_AUTHORIZED, normative admission is NOT_APPROVED upstream and
// false here, and nothing in this file asserts approval, cutover, conformance,
// qualification or release readiness.
import {test, after} from 'node:test';
import assert from 'node:assert/strict';
import {cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {
 createOaifDeepConsumer,
 EXTENDED_CONSUMPTION_AREAS,
 DEEP_SCHEMA,
 CONTRACT_APPROVAL,
 CANDIDATE_REVISION,
 CANDIDATE_STATUS,
 CANDIDATE_STATE,
 LAYOUT_RETIRED,
 LAYOUT_PINNED,
 RETIRED_LAYOUT_ROOTS,
 candidateArtifactLayout,
 VENDORED_ROOT,
 PIN_RECORD,
 MAX_ROWS,
} from '../services/oaif-deep-consumer.mjs';
import {createVendoredReader, inspectVendoredRoot,
 VENDORED_ROOT as TOOL_VENDORED_ROOT, PIN_RECORD as TOOL_PIN_RECORD,
 CANDIDATE_REVISION as TOOL_CANDIDATE_REVISION} from '../tools/oaif-consumer-source.mjs';
import {verifyPinnedSet} from '../core/oaif200-pins.mjs';
import {canonicalBytes, digestBytes} from '../core/oaif200-canonical.mjs';
// The generation services/oaif-deep-consumer.mjs still parses through, so the
// parity of the two canonicalisers over its real inputs is checked here.
import {canonicalBytes as retiredCanonicalBytes, parseStrictJson} from '../core/oaif2-canonical.mjs';
import {parseControlledYaml} from '../core/oaif200-yaml.mjs';
import {compareRevisions, analyzeContractPair, COMPARISON_SCHEMA} from '../services/oaif-compatibility.mjs';

const REPOSITORY_ROOT=resolve(fileURLToPath(new URL('.',import.meta.url)),'..');
const trackedPath=relative=>fileURLToPath(new URL('../'+relative,import.meta.url));
const pin=JSON.parse(readFileSync(trackedPath(PIN_RECORD),'utf8'));
const index=JSON.parse(readFileSync(trackedPath(VENDORED_ROOT+'/index.json'),'utf8'));
const webcrypto=globalThis.crypto;
const sha256Hex=async bytes=>Buffer.from(await webcrypto.subtle.digest('SHA-256',new Uint8Array(bytes))).toString('hex');

/** Raw bytes of one tracked vendored file, exactly as this repository holds them. */
const vendoredBytes=relative=>readFileSync(trackedPath(relative));
const pinRowByPath=new Map(pin.files.map(row=>[row.path,row]));

const planArtifacts=EXTENDED_CONSUMPTION_AREAS.flatMap(area=>area.artifacts);
const planPaths=planArtifacts.map(artifact=>artifact.path);
const planOriginPaths=planArtifacts.map(artifact=>artifact.originPath);
const AREA_NAMES=['core-examples','domain-examples','binding-models','binding-wire-formats','values','composition','schemas'];

const consumeVendored=({repositoryRoot=REPOSITORY_ROOT,read}={})=>createOaifDeepConsumer({
 read:read??createVendoredReader({repositoryRoot})}).consume();

// A reader over an in-memory document map, used only for the accounting shapes
// (absent, partial, refused) that no real vendored byte can produce.
const documentReader=documents=>async path=>Object.hasOwn(documents,path)
 ?{status:'available',text:documents[path]}
 :{status:'unavailable',kind:'absent',reason:'document map has no entry for '+path};

const temporary=[];
/** A copy of the tracked tree: deleting a file there stands in for a deleted
    tracked file without touching this repository. */
const vendoredCopy=()=>{
 const root=mkdtempSync(join(tmpdir(),'studio-oaif200-'));
 temporary.push(root);
 cpSync(join(REPOSITORY_ROOT,VENDORED_ROOT),join(root,VENDORED_ROOT),{recursive:true});
 return root;
};
after(()=>{for(const directory of temporary)rmSync(directory,{recursive:true,force:true})});

test('the extended plan covers seven 2.0.0 areas over vendored bytes only',()=>{
 assert.ok(Object.isFrozen(EXTENDED_CONSUMPTION_AREAS));
 assert.deepEqual(EXTENDED_CONSUMPTION_AREAS.map(area=>area.area),AREA_NAMES);
 assert.equal(new Set(planPaths).size,planPaths.length,'the plan lists an artifact path twice');
 assert.equal(new Set(planOriginPaths).size,planOriginPaths.length,'the plan lists an upstream origin path twice');
 for(const area of EXTENDED_CONSUMPTION_AREAS){
  assert.match(area.mission,/^S26-\d\d$/);
  assert.ok(area.note.length>40&&/not|no |never/.test(area.note),area.area+': a note must state what the area does not establish');
  assert.ok(area.artifacts.length>0);
  for(const artifact of area.artifacts){
   // Every artifact lives in this repository, under the vendored root, and is a
   // plain forward-slash repository-relative path.
   assert.match(artifact.path,/^[A-Za-z0-9._/-]+$/);
   assert.ok(!artifact.path.startsWith('/')&&!artifact.path.split('/').includes('..'),artifact.path+' must stay repository-relative');
   assert.equal(artifact.path.slice(0,VENDORED_ROOT.length+1),VENDORED_ROOT+'/',artifact.path+' is outside the vendored root');
   assert.ok(!artifact.originPath.startsWith('/')&&!artifact.originPath.split('/').includes('..'));
   assert.ok(!artifact.originPath.startsWith(VENDORED_ROOT),artifact.originPath+' must be the upstream path, not the vendored one');
   assert.ok(['json','yaml'].includes(artifact.encoding),artifact.path+': unknown artifact encoding');
   assert.equal(artifact.encoding,artifact.originPath.endsWith('.yaml')?'yaml':'json',artifact.path+': encoding disagrees with its extension');
   assert.ok(Object.isFrozen(area.artifacts)&&Object.isFrozen(artifact),artifact.path+' must not be mutable at run time');
  }
 }
 // Nothing in the plan may name the surface this programme retired: those paths
 // do not exist at the pinned revision, so a plan that named them could only
 // ever report zero.
 for(const path of [...planPaths,...planOriginPaths]){
  assert.ok(!/(^|\/)(idl|test-vectors|draft-)/.test(path),path+' belongs to the retired pre-2.0.0 surface');
 }
});

test('every planned artifact is a tracked file named by the candidate pin',()=>{
 // This is the rot guard the retired plan never had: each plan path must appear
 // in the pin record, at the pinned revision, under both identities.
 assert.equal(pin.schema,'zarc-studio.oaif200-candidate-pin/1');
 assert.equal(pin.commit,CANDIDATE_REVISION,'the plan and the pin record name different upstream revisions');
 assert.equal(pin.candidate_version,'2.0.0');
 assert.equal(pin.file_count,pin.files.length,'pin file_count disagrees with its rows');
 assert.equal(pin.vendored_root,VENDORED_ROOT);
 // The tooling layer repeats these three identities as literals because it may
 // not import the services layer, so the two declarations are guarded here.
 assert.equal(TOOL_VENDORED_ROOT,VENDORED_ROOT,'the reader tool and the consumer disagree about the vendored root');
 assert.equal(TOOL_PIN_RECORD,PIN_RECORD,'the reader tool and the consumer disagree about the pin record');
 assert.equal(TOOL_CANDIDATE_REVISION,CANDIDATE_REVISION,'the reader tool and the consumer disagree about the pinned revision');
 assert.equal(index.schema,'zarc-studio.oaif200-vendored-index/1');
 assert.equal(index.revision,pin.commit,'the vendored index and the pin record disagree');
 assert.deepEqual(index.files.map(row=>row.path),pin.files.map(row=>row.path),'the vendored index and the pin record cover different file sets');
 assert.equal(planPaths.length,pin.files.length,'the plan does not cover the pinned set exactly');
 for(const artifact of planArtifacts){
  const recorded=pinRowByPath.get(artifact.path);
  assert.ok(recorded,artifact.path+' is not pinned, so its bytes are unpinned review data');
  assert.equal(recorded.originPath,artifact.originPath,artifact.path+' pin originPath disagrees with the plan');
  assert.ok(vendoredBytes(artifact.path).length>0,artifact.path+' is tracked but empty');
 }
 // ... and in the other direction: nothing pinned sits unconsumed, so a stale
 // vendored file cannot quietly accumulate outside a plan that claims the tree.
 const planned=new Set(planPaths);
 for(const row of pin.files)assert.ok(planned.has(row.path),row.path+' is pinned but consumed by no area');
});

test('the pinned bytes of every vendored file reproduce from this repository alone',async()=>{
 let reproduced=0;
 for(const row of pin.files){
  const bytes=vendoredBytes(row.path);
  assert.equal(bytes.length,row.bytes,row.path+' byte count drifted from the pin');
  assert.equal(await sha256Hex(bytes),row.sha256,row.path+' SHA-256 drifted from the pin');
  assert.match(row.gitBlob,/^[a-f0-9]{40}$/,row.path+' gitBlob is malformed');
  assert.equal(row.path,VENDORED_ROOT+'/'+row.originPath,row.path+' does not mirror its upstream path under the vendored root');
  reproduced+=1;
 }
 assert.equal(reproduced,pin.files.length);
 const verification=await verifyPinnedSet({index,readFile:relative=>vendoredBytes(relative),crypto:webcrypto});
 assert.equal(verification.ok,true,'the vendored set does not re-measure clean: '+JSON.stringify(verification.counts));
 assert.equal(verification.matched,verification.fileCount);
 assert.equal(verification.fileCount,pin.files.length);
 assert.equal(verification.counts.DIGEST_MISMATCH,0);
 assert.equal(verification.counts.BYTE_COUNT_MISMATCH,0);
 assert.equal(verification.counts.MISSING,0);
 assert.equal(verification.normative_admission,false);
 assert.equal(verification.consumer_cutover,'NOT_AUTHORIZED');
 assert.equal(verification.status,'CANDIDATE_NOT_AUTHORIZED');
});

test('the vendored 2.0.0 surface is consumed read-only, seven of seven areas',async()=>{
 const located=await inspectVendoredRoot({repositoryRoot:REPOSITORY_ROOT});
 assert.equal(located.available,true,'the vendored tree must be present in this repository: '+located.reason);
 assert.equal(located.source,'vendored');
 assert.equal(located.specifier,VENDORED_ROOT);
 const report=await consumeVendored();
 assert.equal(report.schema,DEEP_SCHEMA);
 assert.equal(report.scope,'READ_ONLY_CONSUMPTION');
 assert.equal(report.totals.areas,7);
 assert.equal(report.totals.areas_consumed,7,'every area must be fully projected from vendored bytes, unconditionally');
 assert.equal(report.totals.areas_partial,0);
 assert.equal(report.totals.areas_unavailable,0);
 assert.equal(report.totals.artifacts,planPaths.length);
 assert.equal(report.totals.artifacts_consumed,planPaths.length);
 assert.equal(report.totals.artifacts_refused,0);
 assert.equal(report.totals.artifacts_unavailable,0);
 assert.equal(report.totals.artifacts_absent,0);
 assert.equal(report.totals.artifacts_unreadable,0);
 assert.equal(report.totals.unverified_artifacts,0);
 assert.equal(report.totals.complete,true);
 assert.deepEqual(report.areas.map(area=>area.area),AREA_NAMES);
 assert.ok(report.totals.rows>0,'the plan projected no rows at all');
 assert.ok(report.totals.rows<=MAX_ROWS*planPaths.length);
 assert.equal(report.totals.rows,report.areas.flatMap(area=>area.artifacts)
  .reduce((total,artifact)=>total+(artifact.row_count??0),0),'the row total is not the sum of what was projected');
 for(const area of report.areas){
  assert.equal(area.status,'consumed',area.area+': '+area.reason);
  assert.equal(area.reason,null);
  assert.equal(area.artifacts.length,EXTENDED_CONSUMPTION_AREAS.find(entry=>entry.area===area.area).artifacts.length);
  for(const artifact of area.artifacts){
   assert.equal(artifact.status,'consumed',artifact.path+': '+artifact.reason);
   assert.match(artifact.digest,/^[a-f0-9]{64}$/,artifact.path+' carried no digest');
   // The digest the consumer computed over the bytes it read IS the pinned
   // digest: the report is about these files, not about something else.
   const recorded=pinRowByPath.get(artifact.path);
   assert.equal(artifact.digest,recorded.sha256,artifact.path+' digest drifted from the pin row');
   assert.equal(artifact.bytes,recorded.bytes,artifact.path+' byte count drifted from the pin row');
   assert.equal(artifact.origin_path,recorded.originPath);
   assert.equal(artifact.projection,planArtifacts.find(entry=>entry.path===artifact.path).projection);
   assert.equal(artifact.truncated,false);
   assert.equal(artifact.rows.length,artifact.row_count);
   assert.ok(artifact.row_count>0,artifact.path+' projected no rows at all');
   for(const row of artifact.rows)assert.ok(Object.hasOwn(row,'section'),artifact.path+': a row carries no section');
  }
 }
 assert.deepEqual(await consumeVendored(),report,'consumption of pinned bytes must be deterministic');
});

test('the report claims nothing beyond review of a frozen candidate',async()=>{
 const report=await consumeVendored();
 assert.equal(report.normative_admission,false,'a review projection may not claim normative admission');
 assert.equal(report.review_only,true);
 assert.equal(report.contract_approval,CONTRACT_APPROVAL);
 assert.equal(report.contract_approval,'PENDING');
 assert.equal(report.acceptance,'NOT RUN');
 assert.equal(report.semantic_equivalence,'NOT ESTABLISHED');
 assert.equal(report.physical_qualification,'NOT RUN');
 assert.equal(report.independent_verification,'NOT RUN');
 assert.equal(report.conformance,'NOT RUN');
 assert.equal(report.status,CANDIDATE_STATUS);
 assert.equal(report.candidate_state,CANDIDATE_STATE);
 assert.equal(report.candidate_version,'2.0.0');
 assert.equal(report.candidate_revision,'932cdee7d47ff94adbf844ca27daca90bb932a30');
 assert.equal(report.vendored_root,VENDORED_ROOT);
 assert.equal(report.pin_record,PIN_RECORD);
 assert.equal(report.source_authority,'zarc-labs/OAIF');
 // The pin record still records an unapproved, unauthorized candidate.
 assert.equal(pin.state,'FROZEN_REVIEW_CANDIDATE');
 assert.equal(pin.status,'CANDIDATE_NOT_AUTHORIZED');
 assert.equal(pin.normative_admission,false);
 assert.equal(pin.consumer_cutover,'NOT_AUTHORIZED');
 assert.equal(pin.release_authorization,'NOT_GRANTED');
 assert.equal(pin.rights_clearance,'NOT_RECORDED');
 assert.equal(pin.independent_review,'NOT_RUN');
 assert.match(pin.limitations,/authorises nothing/i);
 // Rows keep the scope the document declared for itself; nothing is relabelled.
 const scoped=report.areas.filter(area=>['binding-models','binding-wire-formats'].includes(area.area))
  .flatMap(area=>area.artifacts).flatMap(artifact=>artifact.rows).filter(row=>row.scope!==undefined);
 assert.ok(scoped.length>0,'the plan/wire surface must really have been projected');
 for(const row of scoped)assert.match(String(row.scope),/REVIEW_ONLY/,JSON.stringify(row));
 const classified=report.areas.find(area=>area.area==='binding-wire-formats').artifacts
  .find(artifact=>artifact.origin_path==='examples/temperature.binding.json').rows
  .filter(row=>row.section==='member');
 assert.ok(classified.length>0,'the binding document members were not projected');
 for(const row of classified)assert.ok(typeof row.classification==='string'&&row.classification.length,JSON.stringify(row));
});

test('declared contract digests resolve to the vendored bytes that carry them',async()=>{
 // The candidate's plans, binding and composition each name a contract by
 // SHA-256. Here those declarations are re-measured against the canonical form
 // of the vendored contract documents, so a report that says it read a plan is
 // checked against the plan's own claim about which contract it describes. This
 // is agreement between documents under Studio's canonicaliser; it is not a
 // semantic-equivalence, validation or qualification finding.
 /** The declared document, parsed the way its own encoding says to read it. */
 const parseDocument=tracked=>tracked.endsWith('.yaml')
  ?parseControlledYaml(vendoredBytes(tracked).toString('utf8'))
  :JSON.parse(vendoredBytes(tracked).toString('utf8'));
 const digests=async tracked=>digestBytes(canonicalBytes(parseDocument(tracked)),webcrypto);
 const contractDocuments=planArtifacts.filter(artifact=>artifact.projection==='contract-document');
 assert.equal(contractDocuments.length,15,'the plan must read every vendored contract document');
 const byDigest=new Map();
 for(const artifact of contractDocuments)byDigest.set(await digests(artifact.path),artifact.path);
 assert.equal(byDigest.size,contractDocuments.length-1,'only the two spellings of one contract may share a digest');
 const report=await consumeVendored();
 const rows=area=>report.areas.find(entry=>entry.area===area).artifacts.flatMap(artifact=>artifact.rows);
 const temperature=await digests(VENDORED_ROOT+'/examples/temperature.json');
 const spelled=contractDocuments.filter(artifact=>artifact.originPath.endsWith('temperature.json')
  ||artifact.originPath.endsWith('temperature.yaml'));
 assert.equal(spelled.length,2);
 assert.equal(await digests(spelled[0].path),await digests(spelled[1].path),
  'the candidate binds one contract as two spellings; their canonical digests must agree');
 const observation=await digests(VENDORED_ROOT+'/examples/bindings/observation.yaml');
 for(const row of rows('binding-models').filter(entry=>entry.section==='plan')){
  assert.equal(row.contract_sha256,observation,row.profile+' declares a contract that is not the vendored observation document');
 }
 const wire=rows('binding-wire-formats').find(entry=>entry.section==='plan');
 assert.equal(wire.contract_sha256,observation,'the wire plan declares a contract that is not the vendored observation document');
 assert.equal(rows('binding-wire-formats').find(entry=>entry.section==='identity').contract_sha256,temperature,
  'the binding document no longer points at the vendored temperature contract');
 const composition=rows('composition').filter(entry=>entry.section==='contract');
 assert.equal(composition.length,4,'the composition declares four contracts');
 for(const row of composition){
  assert.ok(byDigest.has(row.sha256),row.id+' names a digest no vendored contract carries');
  assert.equal(row.id,parseDocument(byDigest.get(row.sha256)).id,
   row.id+' is not the contract the digest belongs to');
 }
 assert.equal(report.normative_admission,false);
});

test('a deleted vendored file is unavailable with kind absent, never a pass',async()=>{
 const root=vendoredCopy();
 // Control first: the same harness over an intact copy still reads seven areas,
 // so the red below can only come from the deletion.
 assert.equal((await consumeVendored({repositoryRoot:root})).totals.areas_consumed,7);
 rmSync(join(root,VENDORED_ROOT,'schemas','profiles.json'));
 const report=await consumeVendored({repositoryRoot:root});
 const totals=report.totals;
 assert.equal(totals.artifacts_absent,1,'a deleted tracked file must be counted as absent');
 assert.equal(totals.artifacts_unreadable,0);
 assert.equal(totals.artifacts_unavailable,1);
 assert.equal(totals.artifacts_refused,0);
 assert.equal(totals.unverified_artifacts,1,'absence may not read as verified');
 assert.equal(totals.complete,false);
 // The area that lost one of twelve files is PARTIAL, not consumed: one missing
 // byte-source cannot satisfy an areas_consumed assertion.
 assert.equal(totals.areas_consumed,6);
 assert.equal(totals.areas_partial,1);
 const schemas=report.areas.find(area=>area.area==='schemas');
 assert.equal(schemas.status,'partial');
 const gone=schemas.artifacts.find(artifact=>artifact.origin_path==='schemas/profiles.json');
 assert.equal(gone.status,'unavailable');
 assert.equal(gone.kind,'absent');
 assert.match(gone.reason,new RegExp('not vendored at '+CANDIDATE_REVISION));
 assert.equal(gone.rows,undefined);
 assert.match(schemas.reason,/unavailable: /);
 // A whole missing tree is the same finding at full scale, still `absent`.
 const missing=await consumeVendored({repositoryRoot:join(root,'no-such-root')});
 assert.equal(missing.totals.artifacts_absent,planPaths.length);
 assert.equal(missing.totals.areas_consumed,0,'a missing vendored tree may not consume any area');
 assert.equal(missing.totals.complete,false);
});

test('a wholesale absence is counted, and the reader may not guess it away',async()=>{
 const reason='vendored tree missing';
 // No `kind` is supplied: the consumer must not infer absence, so every artifact
 // is accounted unreadable while still refusing to count as consumed.
 const report=await createOaifDeepConsumer({read:async()=>({status:'unavailable',reason})}).consume();
 const totals=report.totals;
 assert.equal(totals.areas_consumed,0);
 assert.equal(totals.areas_partial,0);
 assert.equal(totals.areas_unavailable,7);
 assert.equal(totals.artifacts_unavailable,planPaths.length);
 assert.equal(totals.artifacts_unreadable,planPaths.length);
 assert.equal(totals.artifacts_absent,0);
 assert.equal(totals.artifacts_refused,0);
 assert.equal(totals.unverified_artifacts,planPaths.length);
 assert.equal(totals.complete,false);
 for(const area of report.areas){
  assert.equal(area.status,'unavailable');
  assert.match(area.reason,new RegExp(reason));
 }
 // A reader that throws is the same finding under a different reason.
 const throwing=await createOaifDeepConsumer({read:async()=>{throw new Error('permission denied')}}).consume();
 assert.equal(throwing.totals.artifacts_unreadable,planPaths.length);
 assert.equal(throwing.totals.areas_consumed,0);
 assert.match(throwing.areas[0].artifacts[0].reason,/reader refused .*permission denied/);
 assert.throws(()=>createOaifDeepConsumer({}),/read-only artifact reader is required/);
 assert.throws(()=>createOaifDeepConsumer(),/read-only artifact reader is required/);
});

test('reading only the first artifact of each area is partial, never seven',async()=>{
 // Fail-closed regression. The retired accounting called an area consumed when
 // ANY of its artifacts succeeded, so a handful of readable artifacts satisfied
 // an `areas_consumed === 7` assertion while most of the plan was never read.
 // Absence may not read as success at any density.
 const documents={};
 const keep=EXTENDED_CONSUMPTION_AREAS.map(area=>area.artifacts[0].path);
 for(const artifact of planArtifacts)if(keep.includes(artifact.path))documents[artifact.path]=vendoredBytes(artifact.path).toString('utf8');
 const report=await createOaifDeepConsumer({read:documentReader(documents)}).consume();
 const totals=report.totals;
 assert.equal(totals.artifacts_consumed,7);
 assert.equal(totals.artifacts_absent,planPaths.length-7);
 assert.equal(totals.artifacts_unreadable,0);
 // Only the single-artifact area is genuinely covered; the six multi-artifact
 // areas are partial, so a 7/7 assertion cannot be met.
 assert.equal(totals.areas_consumed,1,'only an area whose every artifact was projected may be consumed');
 assert.equal(totals.areas_partial,6);
 assert.equal(totals.unverified_artifacts,planPaths.length-7);
 assert.equal(totals.complete,false);
 for(const area of report.areas){
  const projected=area.artifacts.every(artifact=>artifact.status==='consumed');
  assert.equal(area.status,projected?'consumed':'partial',area.area+' may not be consumed with unread artifacts');
 }
});

test('a mutated or truncated vendored byte is detected, not silently accepted',async()=>{
 // (1) A same-length edit: the projection still succeeds, so only the pinned
 // digest can find it. This is the case a shape check structurally cannot catch.
 const relative=VENDORED_ROOT+'/examples/temperature.json';
 const original=vendoredBytes(relative).toString('utf8');
 const mutated=original.replace('cabin temperature','stove temperature');
 assert.notEqual(mutated,original,'the tamper must really change the bytes');
 const report=await createOaifDeepConsumer({
  read:async path=>({status:'available',text:path===relative?mutated:vendoredBytes(path).toString('utf8')})}).consume();
 const artifact=report.areas.find(area=>area.area==='core-examples').artifacts.find(entry=>entry.path===relative);
 assert.equal(artifact.status,'consumed','a projection reads declared shape, so the shape check is not the detector here');
 assert.equal(artifact.bytes,pinRowByPath.get(relative).bytes,'the tamper moved the byte count, so this is not the same-length case');
 assert.notEqual(artifact.digest,pinRowByPath.get(relative).sha256,'a changed byte left the digest unchanged: the pin cannot detect this edit');
 const digests=new Map(report.areas.flatMap(area=>area.artifacts).map(entry=>[entry.path,entry.digest]));
 for(const row of pin.files){
  if(row.path===relative)continue;
  assert.equal(digests.get(row.path),row.sha256,row.path+' moved without being tampered with');
 }
 // (2) A truncated file: a real length move, which the pin verifier names as such
 // and the projection refuses rather than reading a partial document.
 const copyRoot=vendoredCopy();
 const truncatedRelative=VENDORED_ROOT+'/schemas/value.schema.json';
 writeFileSync(join(copyRoot,truncatedRelative),vendoredBytes(truncatedRelative).subarray(0,400));
 const verification=await verifyPinnedSet({
  index:JSON.parse(readFileSync(join(copyRoot,VENDORED_ROOT,'index.json'),'utf8')),
  readFile:path=>readFileSync(join(copyRoot,path)),crypto:webcrypto});
 assert.equal(verification.ok,false,'a truncated vendored file verified clean');
 assert.equal(verification.counts.BYTE_COUNT_MISMATCH,1,JSON.stringify(verification.counts));
 assert.equal(verification.counts.MATCHED,verification.fileCount-1);
 const row=verification.rows.find(entry=>entry.path===truncatedRelative);
 assert.equal(row.status,'BYTE_COUNT_MISMATCH');
 assert.equal(row.actualBytes,400);
 assert.match(row.reason,/byte count differs/);
 const truncated=await consumeVendored({repositoryRoot:copyRoot});
 const schemaArtifact=truncated.areas.find(area=>area.area==='schemas').artifacts.find(entry=>entry.path===truncatedRelative);
 assert.equal(schemaArtifact.status,'refused','truncated JSON was projected instead of refused');
 assert.match(schemaArtifact.reason,/artifact is not JSON/);
 assert.equal(truncated.totals.artifacts_refused,1);
 assert.equal(truncated.totals.unverified_artifacts,1);
 assert.equal(truncated.totals.areas_consumed,6);
 assert.equal(truncated.totals.complete,false);
});

// The Integrity section of docs/oaif-2.0.0-candidate-consumer.md claims one
// flipped byte names itself as exactly one DIGEST_MISMATCH row instead of
// perturbing an aggregate. Nothing measured that until now, so this pins it.
test('a same-length byte edit yields one DIGEST_MISMATCH row naming that file',async()=>{
 const copyRoot=vendoredCopy();
 const relative=VENDORED_ROOT+'/examples/temperature.json';
 const original=readFileSync(join(copyRoot,relative));
 const mutated=Buffer.from(original.toString('utf8').replace('cabin','stove'),'utf8');
 assert.equal(mutated.length,original.length,'the edit must not move the byte count');
 assert.notEqual(mutated.toString('utf8'),original.toString('utf8'),'the edit changed nothing');
 writeFileSync(join(copyRoot,relative),mutated);
 const verification=await verifyPinnedSet({
  index:JSON.parse(readFileSync(join(copyRoot,VENDORED_ROOT,'index.json'),'utf8')),
  readFile:path=>readFileSync(join(copyRoot,path)),crypto:webcrypto});
 assert.equal(verification.ok,false,'a changed byte verified clean');
 assert.equal(verification.counts.DIGEST_MISMATCH,1,JSON.stringify(verification.counts));
 assert.equal(verification.counts.BYTE_COUNT_MISMATCH,0,'a same-length edit reported a length move');
 assert.equal(verification.counts.MISSING,0);
 assert.equal(verification.counts.MATCHED,verification.fileCount-1);
 const rows=verification.rows.filter(entry=>entry.status!=='MATCHED');
 assert.deepEqual(rows.map(row=>row.path),[relative],'the mismatch named more than the edited file: '+JSON.stringify(rows.map(row=>row.path)));
 const row=rows[0];
 assert.equal(row.actualBytes,row.expectedBytes,'a same-length edit reported as a length change');
 assert.notEqual(row.actualSha256,row.expectedSha256,'the reported digest equals the pinned digest');
 assert.match(row.reason,/bytes differ from the recorded digest/);
});

test('a document that stops declaring itself review-only is refused',async()=>{
 const documents={};
 for(const artifact of planArtifacts)documents[artifact.path]=vendoredBytes(artifact.path).toString('utf8');
 // The binding document carries an explicit review state; promoting it in the
 // bytes must be a refusal, not a wider review row.
 documents[VENDORED_ROOT+'/examples/temperature.binding.json']=
  documents[VENDORED_ROOT+'/examples/temperature.binding.json'].replace('"review_only"','"APPROVED"');
 // A contract whose format token is not the candidate version is not the
 // document the plan claims to read.
 documents[VENDORED_ROOT+'/examples/temperature.json']=
  documents[VENDORED_ROOT+'/examples/temperature.json'].replace('oaif/2.0.0','oaif/1.0.0');
 // Admissible controlled YAML is part of the pin: an anchor is a refusal.
 documents[VENDORED_ROOT+'/examples/temperature.yaml']='a: &anchor 1\n';
 const report=await createOaifDeepConsumer({read:documentReader(documents)}).consume();
 const found=relative=>report.areas.flatMap(area=>area.artifacts).find(entry=>entry.path===relative);
 const promoted=found(VENDORED_ROOT+'/examples/temperature.binding.json');
 assert.equal(promoted.status,'refused');
 assert.match(promoted.reason,/binding status must be review_only/);
 const stale=found(VENDORED_ROOT+'/examples/temperature.json');
 assert.equal(stale.status,'refused');
 assert.match(stale.reason,/contract format must be oaif\/2\.0\.0/);
 const anchored=found(VENDORED_ROOT+'/examples/temperature.yaml');
 assert.equal(anchored.status,'refused');
 assert.match(anchored.reason,/controlled YAML/);
 assert.equal(report.totals.artifacts_refused,3);
 assert.equal(report.totals.unverified_artifacts,3);
 assert.equal(report.totals.areas_consumed,5,'core-examples and binding-wire-formats each lost an artifact');
 assert.equal(report.totals.areas_partial,2);
 assert.equal(report.totals.complete,false);
 assert.equal(report.normative_admission,false);
 // A widened published schema root is refused on the same principle, and only
 // the schemas area moves.
 const schemaRelative=VENDORED_ROOT+'/schemas/interface.schema.json';
 const published=JSON.parse(vendoredBytes(schemaRelative).toString('utf8'));
 assert.equal(published.additionalProperties,false,'the published schema root is not closed, so this test proves nothing');
 const widenedText=JSON.stringify({...published,additionalProperties:true});
 const widened=await createOaifDeepConsumer({
  read:async path=>path===schemaRelative
   ?{status:'available',text:widenedText}
   :createVendoredReader({})(path)}).consume();
 assert.equal(widened.totals.artifacts_refused,1);
 const widenedArtifact=widened.areas.find(area=>area.area==='schemas').artifacts
  .find(entry=>entry.origin_path==='schemas/interface.schema.json');
 assert.equal(widenedArtifact.status,'refused');
 assert.match(widenedArtifact.reason,/close its root object/);
 assert.equal(widened.totals.areas_consumed,6);
 // Non-JSON bytes under a JSON artifact are refused too.
 const notJson=await createOaifDeepConsumer({
  read:async path=>path.endsWith('bindings/catalog.json')
   ?{status:'available',text:'{ not json'}:createVendoredReader({})(path)}).consume();
 assert.equal(notJson.totals.artifacts_refused,1);
 assert.match(notJson.areas.find(area=>area.area==='binding-wire-formats').artifacts
  .find(entry=>entry.path.endsWith('catalog.json')).reason,/artifact is not JSON/);
 assert.equal(notJson.totals.areas_consumed,6);
});

test('an empty or oversized artifact body is unavailable, never consumed',async()=>{
 const empty=await createOaifDeepConsumer({read:async path=>path.endsWith('examples/temperature.json')
  ?{status:'available',text:''}:createVendoredReader({})(path)}).consume();
 const artifact=empty.areas.find(area=>area.area==='core-examples').artifacts
  .find(entry=>entry.path.endsWith('examples/temperature.json'));
 assert.equal(artifact.status,'unavailable');
 assert.equal(artifact.kind,'unreadable');
 assert.match(artifact.reason,/byte read bound/);
 assert.equal(empty.totals.artifacts_consumed,planPaths.length-1);
 assert.equal(empty.totals.areas_consumed,6);
 const oversized=await createOaifDeepConsumer({read:async path=>path.endsWith('examples/temperature.json')
  ?{status:'available',text:'x'.repeat(2*1024*1024+1)}:createVendoredReader({})(path)}).consume();
 assert.equal(oversized.totals.artifacts_unavailable,1);
 assert.equal(oversized.totals.artifacts_unreadable,1);
 assert.equal(oversized.totals.areas_consumed,6);
 // A reader that returns an object with no text is the same finding again.
 const noText=await createOaifDeepConsumer({read:async()=>({status:'available',bytes:4})}).consume();
 assert.match(noText.areas[0].artifacts[0].reason,/reader returned no artifact text/);
 assert.equal(noText.totals.areas_consumed,0);
});

test('Studio-side revision comparison is non-normative Studio logic',()=>{
 const side=revisions=>({contract:'org.example.cabin_temperature',
  revisions:revisions.map(revision=>({revision,digest:'a'.repeat(64),representations:['parsed-json'],offered:[],required:[]}))});
 assert.equal(compareRevisions('1.0.0','1.0.0'),0);
 assert.equal(compareRevisions('1.0.0','2.1.0'),-1);
 assert.equal(compareRevisions('2.0.0','1.9.9'),1);
 assert.equal(compareRevisions('1.0','1.0.0'),null);
 const pair=analyzeContractPair(side(['2.0.0','1.0.0']),side(['1.0.0']));
 assert.equal(pair.schema,COMPARISON_SCHEMA);
 assert.equal(pair.normative,false);
 assert.equal(pair.contract_match,true);
 assert.deepEqual(pair.common_revisions,['1.0.0']);
 assert.equal(pair.digest_matches,1);
 assert.equal(pair.first_revision_order,'LEFT_NEWER');
 assert.equal(pair.acceptance,'NOT RUN');
 const unusable=analyzeContractPair(null,side(['1.0.0']));
 assert.equal(unusable.usable,false);
});

test('this suite depends on no sibling checkout, no ambient root and no skip',async()=>{
 const source=readFileSync(fileURLToPath(import.meta.url),'utf8');
 // Comments may name the retired paths (this file explains why they are barred);
 // executable lines may not.
 const code=source.split('\n').filter(line=>!/^\s*(?:\/\/|\/?\*)/.test(line)).join('\n');
 // Built from parts so this check cannot match its own source text.
 const siblingPath=['..','..','OAIF'].join('/');
 const ambientRoot='OAIF_STUDIO_'+'ROOT';
 const siblingInspector=['inspect','OaifRoot'].join('');
 const siblingDiscovery=['discover','OaifSibling'].join('');
 const siblingConsumption=['consume','SiblingOaif'].join('');
 assert.ok(!code.includes(siblingPath),'no sibling checkout directory may be reachable from this suite');
 assert.ok(!code.includes(ambientRoot),'no ambient upstream root may be consulted');
 assert.ok(!code.includes(siblingInspector),'the sibling-root inspector must not be on the candidate consumption path');
 assert.ok(!code.includes(siblingDiscovery),'sibling discovery must not be on the candidate consumption path');
 assert.ok(!code.includes(siblingConsumption),'the sibling consumption helper must not be on the candidate path');
 // The retired pre-2.0.0 surfaces, again built from parts so this check cannot
 // match its own source text: nothing on the candidate path may name them.
 const retiredIdl='id'+'l/';
 const retiredVectors='test'+'-vectors/';
 assert.ok(!code.includes(retiredIdl),'the retired interface-description surface must stay out of this suite');
 assert.ok(!code.includes(retiredVectors),'the retired vector surface must stay out of this suite');
 assert.ok(!/from ['"]node:(?:https?|net|dns|tls)['"]/.test(code),'a suite that measures a pin must not reach the network');
 assert.ok(!/[A-Za-z]:[\\/]{1,2}(?:workspace|Users)/.test(code),'no absolute host path may be baked in');
 assert.ok(!/\bskip\b\s*:/.test(code)&&!/\.skip\(/.test(code)&&!/\.todo\(/.test(code),'no test here may be skipped: a skipped test is not a pass');
 assert.ok(source.includes('932cdee7d47ff94adbf844ca27daca90bb932a30'),'the pinned candidate revision must be named');
 // The reader the consumption path uses refuses anything outside the vendored
 // root, so the hermetic property above is enforced, not merely intended.
 const refused=await createVendoredReader({})(siblingPath+'/README.md');
 assert.equal(refused.status,'unavailable');
 assert.equal(refused.text,undefined);
 assert.match(refused.reason,/specifier refused/);
 assert.equal((await createVendoredReader({})('./package.json')).status,'unavailable');
 // A traversal attempt through the vendored root is refused before any stat, and
 // no bytes come back either way.
 const traversal=await createVendoredReader({})(VENDORED_ROOT+'/../package.json');
 assert.equal(traversal.status,'unavailable');
 assert.equal(traversal.text,undefined);
 assert.match(traversal.reason,/specifier refused/);
});

// Gated real-checkout consumption was previously a silent skip: it ran only when a
// sibling OAIF directory happened to exist, so in continuous verification (where no
// OAIF checkout is provisioned) it reported nothing at all while the §26 extended plan
// still claimed seven consumed areas. That is a defect, not a pass.
//
// PR #811's remedy was "pinned digest + loud status" for a plan whose every root was
// absent at the pinned candidate. Vendoring the candidate bytes removes the ambient
// dependency that created the defect, so this test always runs and never branches on a
// sibling checkout. The retired-root classifier it introduced is kept and its honesty is
// asserted here three ways: the classifier vocabulary agrees with the pinned reference
// document, every retired root still classifies as retired, and no planned path sits on
// one. A plan that moved back onto a deleted root would flip `disposition` to
// BLOCKED_PENDING_APPROVAL and `complete` to false rather than pass silently.
test('the retired-root classifier agrees with the pinned reference and the vendored plan is not retired',async()=>{
 const planned=EXTENDED_CONSUMPTION_AREAS.flatMap(area=>area.artifacts);
 assert.ok(planned.length>20,'the §26 plan must stay enumerated, found '+planned.length);
 const reference=JSON.parse(readFileSync(trackedPath('docs/oaif-2.0.0-candidate-reference.json'),'utf8'));
 const absent=reference.retired_candidate_layout.absent_top_level_paths;
 assert.deepEqual([...RETIRED_LAYOUT_ROOTS],[...absent],'the classifier vocabulary and the pinned reference document drifted');
 for(const root of absent)assert.equal(candidateArtifactLayout(root+'/anything.yaml'),LAYOUT_RETIRED,'retired root escaped the classifier: '+root);
 assert.equal(candidateArtifactLayout(VENDORED_ROOT+'/schemas/baseline.schema.json'),LAYOUT_PINNED);
 for(const artifact of planned){
  assert.equal(artifact.layout,LAYOUT_PINNED,'a planned artifact sits on a retired root: '+artifact.path);
  assert.ok(!absent.includes(artifact.path.split('/')[0]),'planned path is under a retired root: '+artifact.path);
 }
 const report=await createOaifDeepConsumer({read:createVendoredReader({})}).consume();
 assert.equal(report.candidate_layout.planned_artifacts,planned.length);
 assert.equal(report.candidate_layout.retired_artifacts,0,'a vendored plan must not report retired artifacts');
 assert.equal(report.candidate_layout.disposition,'PINNED_CANDIDATE');
 assert.equal(report.candidate_layout.upstream_remeasure,'NOT_RUN');
 assert.equal(report.candidate_layout.re_plan_approval,'OWNER_DECISION_REQUIRED');
});

/* PRD-244 (audit 2026-12-24): this service reads YAML through the current
   generation (core/oaif200-yaml.mjs) but parses and canonicalises through the
   retired one (core/oaif2-canonical.mjs), so one deep-consumption record is
   produced across two independent implementations. Collapsing it onto a single
   declared generation is a contract-generation question that belongs to the OAIF
   2.0.0 split — the current generation publishes no strict JSON parser, so a
   local swap would invent one. What is unambiguous here is that the
   interleaving must not be silent: every document the service actually consumes
   is fed through both canonicalisers below and required to agree byte for byte.
   Parity is a review observation between two Studio implementations; it is not
   upstream agreement, admission, conformance or cutover. */
test('both canonical generations agree byte for byte on this service real inputs', () => {
 const jsonFiles=index.files.filter(row=>row.path.endsWith('.json')&&row.path!==VENDORED_ROOT+'/index.json'); const yamlFiles=index.files.filter(row=>row.path.endsWith('.yaml'));
 assert.ok(jsonFiles.length>=3,'the vendored JSON population is non-empty: '+jsonFiles.length);
 assert.ok(yamlFiles.length>=3,'the vendored YAML population is non-empty: '+yamlFiles.length);
 const compared=[];
 const documents=[
  ...jsonFiles.map(row=>({path:row.path,parse:()=>parseStrictJson(vendoredBytes(row.path).toString('utf8'))})),
  ...yamlFiles.map(row=>({path:row.path,parse:()=>parseControlledYaml(vendoredBytes(row.path).toString('utf8'))})),
 ];
 for(const {path,parse} of documents) {
  let value;
  try { value = parse(); } catch (error) {
   // A refusal must be the same refusal in both generations, never a silent pass.
   assert.throws(()=>parse(),'a document this service refuses keeps refusing: '+path);
   continue;
  }
  if(value===null||typeof value!=='object'||Array.isArray(value)) continue;
  const current=Buffer.from(canonicalBytes(value));
  const retired=Buffer.from(retiredCanonicalBytes(value));
  assert.deepEqual(retired,current,'the two canonicalisers diverge on '+path);
  compared.push(path);
 }
 assert.ok(compared.length>=jsonFiles.length,'every vendored JSON document reached the parity comparison: '+compared.length+' of '+jsonFiles.length);
});


