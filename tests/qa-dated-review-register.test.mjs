/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// Currency gate for the dated review register under docs/qa/ (register row LEAD-078).
//
// WHY THIS EXISTS. docs/qa/2026-12-16-exact-main-review-register.json is a per-file inventory
// that was published to main and read by nothing: measured at badcf6eb, `git grep -ln
// exact-main-review-register -- tools tests .github` returns no consumer, while the same shape
// for a live register (oaif200-stale-reference-register) returns its scanner, its gate and its
// workflow. An unpoliced register that looks authoritative is worse than none, because the next
// agent cites it as coverage. It is not coverage: it is a metadata inventory of 799 paths at one
// revision, 15 of which had their bytes opened. Measured at badcf6eb, the tip this lane was based
// on, 555 of those rows describe bytes main no longer holds, 5 describe paths that are gone, and
// 2,261 of the 3,055 tracked files are not listed at all. The currency test below recomputes those
// figures against whatever HEAD is at run time and reports them as a diagnostic.
//
// WHAT THIS SUITE PINS. Two things, mirroring how ZARC treats its living register:
//   1. The artifact says within itself that it is historical - the revision it measured and the
//      rule that supersedes it - and this suite refuses any edit that removes or flips that.
//   2. Its recorded digests are recomputed from the git object store at the revision it names, so
//      the file cannot claim an identity the tree never carried, and so a re-publish of the
//      artifact is a deliberate act: its own SHA-256 is pinned in REGISTER_SHA256 below and any
//      byte change fails this suite until the pin is re-cut alongside it.
//
// WHAT IT CANNOT DETECT, stated plainly. The register is pinned against the tree AT ITS OWN
// BOUND REVISION, which is immutable, so a green run proves the snapshot was faithful to
// 306e9d80 and proves nothing about the present: it cannot show that the inventory still describes
// this repository, and re-cutting a dated snapshot on every fold was not adopted (see
// currency.superseding_rule.refresh_condition).
// The live HEAD-relative drift is therefore recomputed on every run: while HEAD is still the
// revision the artifact claims to have measured, the recorded numbers must reproduce exactly, and
// past that revision they are history and are reported as a diagnostic only - pinning them further
// would turn a dated snapshot into a per-commit ratchet. It also cannot detect a document or a person citing the file as current coverage:
// prose citations live outside this suite's reach (docs/repository-audit.md,
// docs/zarc-upstream-pin-census-2026-12-24.md and docs/governance/oaif-200-canonical-order-2026-12-19.md
// mention it and are owned by other lanes), and it cannot prove that any recorded digest was ever
// read by a human - the rows say METADATA_ONLY because that is what was measured.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync,existsSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {dirname,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const ROOT=resolve(dirname(fileURLToPath(import.meta.url)),'..');
export const REGISTER='docs/qa/2026-12-16-exact-main-review-register.json';
export const THIS_SUITE='tests/qa-dated-review-register.test.mjs';

// The published bytes of the register. Re-cutting the register means re-cutting this pin in the
// same commit, which is the point: the historical record cannot be edited in passing.
export const REGISTER_SHA256='2e8d539763509ab0099b3f6c30b48690198c0052e18f7e87374b8f4afed3e9ac';

const sha256=bytes=>createHash('sha256').update(bytes).digest('hex');
const git=(args,options={})=>execFileSync('git',['-C',ROOT,...args],
 {encoding:'utf8',maxBuffer:192<<20,...options});
const document=()=>JSON.parse(readFileSync(resolve(ROOT,REGISTER),'utf8'));

// Recursive blob listing of a revision: path -> {blob, mode}. One `ls-tree` per revision.
function treeAt(revision){
 const out=new Map();
 for(const line of git(['ls-tree','-r','--format=%(objecttype) %(objectmode) %(objectname) %(path)',revision]).split('\n')){
  if(!line)continue;
  const [type,mode,blob,...rest]=line.split(' ');
  if(type==='blob')out.set(rest.join(' '),{blob,mode});
 }
 return out;
}
// A non-zero exit is a real answer; a git that could not be started is a measurement failure.
function gitOk(args){
 try{return execFileSync('git',['-C',ROOT,...args],{stdio:'ignore'})===null||true}
 catch(error){
  if(typeof error.status==='number')return false;
  throw Error('git could not be executed to re-derive the dated register: '+error.message);
 }
}
const hasRevision=revision=>gitOk(['cat-file','-e',revision+'^{commit}']);
function requireRevision(revision,what){
 if(!hasRevision(revision)){
  throw Error(what+' '+revision+' is not a commit object in this checkout - a shallow clone '
   +'cannot re-derive a dated register, and refusing is correct: fetch the full history '
   +'(actions/checkout fetch-depth: 0, as .github/workflows/verify.yml does)');
 }
 return revision;
}

// Blob sizes and blob contents in one batch process each, so the suite costs four git spawns.
function sizesOf(blobs){
 const sizes=new Map();
 const unique=[...new Set(blobs)];
 if(!unique.length)return sizes;
 const out=git(['cat-file','--batch-check=%(objectname) %(objectsize)'],{input:unique.join('\n')});
 for(const line of out.split('\n')){
  if(!line)continue;
  const [sha,size]=line.split(' ');
  // `--batch-check` answers "<oid> missing" for an absent object, so the second field is only a
  // size when it parses as one; an absent blob must fall through to the caller's "not an object".
  if(!/^[0-9a-f]{40}$/.test(sha)||!/^\d+$/.test(String(size)))continue;
  sizes.set(sha,Number(size));
 }
 return sizes;
}
function contentsOf(blobs){
 const digests=new Map();
 const unique=[...new Set(blobs)];
 if(!unique.length)return digests;
 const raw=git(['cat-file','--batch'],{input:unique.join('\n'),encoding:null});
 let cursor=0;
 for(const want of unique){
  const end=raw.indexOf(0x0a,cursor);
  if(end<0)break;
  const header=raw.subarray(cursor,end).toString('utf8').trim().split(' ');
  cursor=end+1;
  if(header[1]!=='blob'){digests.set(want,null);continue}
  const size=Number(header[2]);
  const body=raw.subarray(cursor,cursor+size);
  cursor+=size+1; // the record is followed by a newline separator
  digests.set(want,sha256(body));
 }
 return digests;
}

const cache=new Map();
const memo=(key,build)=>{if(!cache.has(key))cache.set(key,build());return cache.get(key)};
const boundRevision=()=>document().source_commit;
const boundTree=()=>memo('bound',()=>{
 const revision=requireRevision(boundRevision(),'the register bound revision');
 return treeAt(revision);
});
const headTree=()=>memo('head',()=>treeAt('HEAD'));
const boundEvidenceRegister=()=>memo('evidence',()=>
 JSON.parse(git(['show',boundRevision()+':requirements/evidence.json'])));
const artifactBytes=()=>memo('bytes',()=>readFileSync(resolve(ROOT,REGISTER)));

// ---------------------------------------------------------------- pure checkers
// Each checker returns an array of problems and never touches the repository, so the negative
// controls below can feed it a perturbed copy of the record instead of mutating a tracked file.

export function checkArtifactPin(bytes,pinned){
 return sha256(bytes)===pinned?[]
  :['dated register bytes changed without re-cutting REGISTER_SHA256 in '+THIS_SUITE
   +' (published '+pinned+', on disk '+sha256(bytes)+') - edit the artifact only as part of an '
   +'intentional re-publish, with the pin updated in the same commit'];
}

export function checkSelfDeclaration(doc,suitePath=THIS_SUITE){
 const problems=[];
 const say=message=>problems.push(message);
 if(doc.snapshot_status!=='HISTORICAL_IMMUTABLE'){
  say('snapshot_status must stay HISTORICAL_IMMUTABLE, got '+JSON.stringify(doc.snapshot_status));
 }
 if(doc.scope!=='REVIEW_INPUT_NOT_ACCEPTANCE')say('scope no longer says REVIEW_INPUT_NOT_ACCEPTANCE: '+doc.scope);
 if(doc.summary?.semantic_review_complete!==false)say('summary.semantic_review_complete must stay false');
 if(doc.summary?.authority!=='DRAFT')say('summary.authority must stay DRAFT, got '+doc.summary?.authority);
 const currency=doc.currency;
 if(!currency||typeof currency!=='object'||Array.isArray(currency))return ['currency block is absent: the artifact no longer states its own currency'];
 if(currency.schema!=='studio.dated-review-register-currency/1')say('currency.schema drifted: '+currency.schema);
 if(currency.bound_to_revision!==doc.source_commit)say('currency.bound_to_revision '+currency.bound_to_revision+' is not the source_commit '+doc.source_commit+' the digests describe');
 if(!/^[0-9a-f]{40}$/.test(String(currency.bound_to_revision)))say('currency.bound_to_revision is not a full commit id');
 if(currency.bound_to_date!==doc.date)say('currency.bound_to_date '+currency.bound_to_date+' is not the register date '+doc.date);
 if(typeof currency.is_current_coverage_record!=='boolean')say('currency.is_current_coverage_record must be a boolean');
 if(!/^[ -~]{120,}$/.test(String(currency.what_this_record_is)))say('currency.what_this_record_is must be one readable ASCII sentence of at least 120 characters');
 for(const needle of [String(doc.files.length),String(doc.summary.content_accessed)]){
  if(!String(currency.what_this_record_is).includes(needle)){
   say('currency.what_this_record_is omits '+needle+', so it no longer states the counts it describes');
  }
 }
 if(!Array.isArray(currency.what_it_is_not)||currency.what_it_is_not.filter(t=>typeof t==='string'&&t.length>20).length<3){
  say('currency.what_it_is_not must enumerate at least three uses the record refuses');
 }
 const rule=currency.superseding_rule;
 if(!rule||typeof rule!=='object')return [...problems,'currency.superseding_rule is absent: the artifact states no rule that supersedes it'];
 if(!String(rule.applies_to).includes('bound_to_revision'))say('superseding_rule.applies_to must key off bound_to_revision');
 if(String(rule.authority_at_other_revisions).length<80)say('superseding_rule.authority_at_other_revisions must name where current authority actually lives');
 if(String(rule.refresh_condition).length<60)say('superseding_rule.refresh_condition must say what a re-publish has to re-measure');
 if(rule.enforced_by!==suitePath)say('superseding_rule.enforced_by must name the suite that polices it: expected '+suitePath+', got '+JSON.stringify(rule.enforced_by));
 if(!existsSync(resolve(ROOT,suitePath)))say('superseding_rule.enforced_by points at a file that is not in the tree: '+rule.enforced_by);
 if(!Array.isArray(rule.refuses)||rule.refuses.length<3)say('superseding_rule.refuses must enumerate the conditions this suite refuses');
 const drift=currency.drift_measured_at_declaration;
 if(!drift||typeof drift!=='object')return [...problems,'currency.drift_measured_at_declaration is absent: the staleness was never measured'];
 if(!/^[0-9a-f]{40}$/.test(String(drift.measured_at_revision)))say('drift.measured_at_revision must be a full commit id');
 if(!/^\d{4}-\d{2}-\d{2}$/.test(String(drift.measured_on)))say('drift.measured_on must be an ISO date');
 for(const field of ['tracked_blobs_at_measured_revision','rows_still_matching_at_measured_revision',
  'rows_changed_at_measured_revision','rows_absent_at_measured_revision','blobs_at_measured_revision_not_listed_here']){
  if(!Number.isInteger(drift[field])||drift[field]<0)say('drift.'+field+' must be a non-negative integer, got '+JSON.stringify(drift[field]));
 }
 if(!String(drift.re_measure).includes(suitePath))say('drift.re_measure must name the suite that recomputes it');
 return problems;
}

export function checkCurrencyClaim(doc,{bound,head,headRevision}){
 const problems=[];
 const listed=new Set(doc.files.map(row=>row[0]));
 let rows_changed=0,rows_absent=0;
 for(const row of doc.files){
  const entry=head.get(row[0]);
  if(entry===undefined)rows_absent++;
  else if(entry.blob!==row[1])rows_changed++;
 }
 let unlisted=0;
 for(const path of head.keys())if(!listed.has(path))unlisted++;
 const drift={rows_still_matching:doc.files.length-rows_changed-rows_absent,rows_changed,rows_absent,
  unlisted,tracked_at_head:head.size,measured_at_revision:headRevision};
 if(rows_changed+rows_absent+unlisted>0&&doc.currency?.is_current_coverage_record!==false){
  problems.push('the register claims current coverage while the checked-out tree differs from its bound '
   +'revision '+doc.source_commit+': '+rows_changed+' rows changed, '+rows_absent+' rows absent, '
   +unlisted+' tracked blobs unlisted - set currency.is_current_coverage_record back to false, '
   +'or re-cut the inventory at the revision being cited');
 }
 // The recorded drift is a measurement, so it is pinned only against the revision it names. When
 // HEAD IS that revision the numbers must reproduce exactly; when HEAD has moved on they are
 // history, and asserting them here would turn a dated record into a per-commit ratchet.
 const recorded=doc.currency?.drift_measured_at_declaration;
 if(recorded&&recorded.measured_at_revision===headRevision){
  for(const [field,value] of [['tracked_blobs_at_measured_revision',drift.tracked_at_head],
   ['rows_still_matching_at_measured_revision',drift.rows_still_matching],
   ['rows_changed_at_measured_revision',drift.rows_changed],
   ['rows_absent_at_measured_revision',drift.rows_absent],
   ['blobs_at_measured_revision_not_listed_here',drift.unlisted]]){
   if(recorded[field]!==value){
    problems.push('drift_measured_at_declaration.'+field+' is '+recorded[field]+' but HEAD is the very '
     +'revision it claims to measure ('+headRevision.slice(0,12)+') and the live count is '+value);
   }
  }
 }
 return {problems,drift};
}

export function checkBoundTreeDigests(doc,{tree,sizes}){
 const problems=[];
 const listed=new Set();
 for(const row of doc.files){
  const [path,blob,bytes,mode,,scope]=row;
  if(!Array.isArray(row)||row.length!==6){problems.push('row is not a 6-column array: '+JSON.stringify(row));continue}
  if(listed.has(path)){problems.push('duplicate row for '+path);continue}
  listed.add(path);
  if(!/^[0-9a-f]{40}$/.test(String(blob)))problems.push(path+': recorded git blob is not a 40-hex id: '+blob);
  if(!/^[0-7]{6}$/.test(String(mode)))problems.push(path+': recorded mode is not an octal file mode: '+mode);
  if(!Number.isInteger(bytes)||bytes<0)problems.push(path+': recorded byte count is not a non-negative integer: '+bytes);
  if(!['METADATA_ONLY','EXACT_SOURCE_DIGEST_CHECK_ONLY','CONTENT_ACCESSED_TARGETED_REVIEW'].includes(scope)){
   problems.push(path+': unknown review_scope '+JSON.stringify(scope)+' implies an unstated kind of review');
  }
  const entry=tree.get(path);
  if(!entry){problems.push(path+': the register lists a path the bound tree does not carry');continue}
  if(entry.blob!==blob)problems.push('recorded digest drift: '+path+' claims blob '+blob+' but the bound tree carries '+entry.blob);
  if(entry.mode!==mode)problems.push(path+' claims mode '+mode+' but the bound tree carries '+entry.mode);
  const size=sizes.get(blob);
  if(size===undefined)problems.push(path+': blob '+blob+' is not an object in this checkout');
  else if(size!==bytes)problems.push(path+' claims '+bytes+' bytes but blob '+blob.slice(0,12)+' holds '+size);
 }
 for(const [path,entry] of tree){
  if(!listed.has(path))problems.push('incomplete inventory: the bound tree carries '+path+' ('+entry.blob+') and the register lists no row for it');
 }
 // Internal tallies, so the file cannot inflate what it observed.
 if(doc.summary.tracked!==doc.files.length)problems.push('summary.tracked '+doc.summary.tracked+' against '+doc.files.length+' rows');
 const total=doc.files.reduce((sum,row)=>sum+(Number.isInteger(row[2])?row[2]:0),0);
 if(doc.summary.bytes!==total)problems.push('summary.bytes '+doc.summary.bytes+' against '+total+' summed from the rows');
 const scopeTally={},deltaTally={};
 for(const row of doc.files){scopeTally[row[5]]=(scopeTally[row[5]]||0)+1;deltaTally[row[4]]=(deltaTally[row[4]]||0)+1}
 if((scopeTally.CONTENT_ACCESSED_TARGETED_REVIEW||0)!==doc.summary.content_accessed){
  problems.push('summary.content_accessed '+doc.summary.content_accessed+' against '
   +(scopeTally.CONTENT_ACCESSED_TARGETED_REVIEW||0)+' rows labelled CONTENT_ACCESSED_TARGETED_REVIEW');
 }
 if((scopeTally.EXACT_SOURCE_DIGEST_CHECK_ONLY||0)!==doc.summary.digest_only){
  problems.push('summary.digest_only '+doc.summary.digest_only+' against '
   +(scopeTally.EXACT_SOURCE_DIGEST_CHECK_ONLY||0)+' rows labelled EXACT_SOURCE_DIGEST_CHECK_ONLY');
 }
 for(const [field,column] of [['added','ADDED'],['changed','CHANGED'],['unchanged','UNCHANGED'],['removed','REMOVED']]){
  if((deltaTally[column]||0)!==doc.summary[field]){
   problems.push('summary.'+field+' '+doc.summary[field]+' against '+(deltaTally[column]||0)+' rows delta-labelled '+column);
  }
 }
 if(doc.summary.removed!==doc.removed_paths.length){
  problems.push('summary.removed '+doc.summary.removed+' against '+doc.removed_paths.length+' entries in removed_paths');
 }
 if(new Set(doc.file_columns).size!==doc.file_columns.length)problems.push('file_columns repeats a column name');
 for(const column of ['path','git_blob','bytes','mode','review_scope']){
  if(!doc.file_columns.includes(column))problems.push('file_columns does not declare '+column);
 }
 return problems;
}

export function checkEvidenceBindings(doc,{tree,digests,evidenceRegister}){
 const problems=[];
 const check=doc.evidence_source_digest_check;
 if(!check||!Array.isArray(check.checks))return ['evidence_source_digest_check is missing its checks array'];
 if(!/sha-?256/i.test(String(check.method))){
  problems.push('evidence_source_digest_check.method must state the digest algorithm it used, got '+JSON.stringify(check.method));
 }
 const records=new Map((evidenceRegister.records??[]).map(record=>[record.verification_id,record]));
 const seen=new Set();
 let fullyMatching=0,staleRecords=0;
 for(const entry of check.checks){
  const id=entry.verification_id;
  if(seen.has(id))problems.push('duplicate evidence check for '+id);
  seen.add(id);
  const record=records.get(id);
  if(!record){problems.push(id+': the evidence register at the bound revision carries no such verification_id');continue}
  const claimed=record.source?.files??{};
  let stale=false;
  if(!Array.isArray(entry.source_files)||!entry.source_files.length){problems.push(id+': no source files checked');continue}
  for(const row of entry.source_files){
   const entryAtBound=tree.get(row.path);
   if(!entryAtBound){problems.push(id+' '+row.path+': the bound tree does not carry this source path');continue}
   const computed=digests.get(entryAtBound.blob);
   if(computed===null||computed===undefined){problems.push(id+' '+row.path+': the bound blob is not readable as an object');continue}
   if(row.actual!==computed)problems.push('recorded digest drift: '+id+' '+row.path+' reports actual '+row.actual+' but the bound tree holds '+computed);
   if(row.expected!==claimed[row.path]){
    problems.push(id+' '+row.path+': expected '+row.expected+' is not what requirements/evidence.json at the bound revision binds ('+claimed[row.path]+')');
   }
   const derived=row.expected===row.actual?'MATCH':'STALE';
   if(row.state!==derived)problems.push(id+' '+row.path+': state '+row.state+' contradicts expected vs actual, which is '+derived);
   if(row.state==='STALE')stale=true;
  }
  if(stale)staleRecords++;else fullyMatching++;
 }
 for(const id of records.keys())if(!seen.has(id))problems.push('the evidence register at the bound revision carries '+id+', which the register never digest-checked');
 if(check.checks.length!==doc.summary.evidence_records)problems.push('summary.evidence_records '+doc.summary.evidence_records+' against '+check.checks.length+' checks');
 if(fullyMatching!==doc.summary.source_digest_matches)problems.push('summary.source_digest_matches '+doc.summary.source_digest_matches+' against '+fullyMatching+' checks whose rows all MATCH');
 if(staleRecords!==doc.summary.stale_evidence_records)problems.push('summary.stale_evidence_records '+doc.summary.stale_evidence_records+' against '+staleRecords+' checks holding a STALE row');
 return problems;
}

// ---------------------------------------------------------------- the suite
test('the dated register is tracked and is not silently removed or relocated',()=>{
 const tracked=git(['ls-files']).split('\n').filter(Boolean);
 assert.ok(tracked.includes(REGISTER),REGISTER+' is not tracked; the row asks that it stay published as a historical record, not be deleted');
 assert.ok(REGISTER.startsWith('docs/qa/'),'the dated register lives outside docs/qa/');
 assert.ok(existsSync(resolve(ROOT,THIS_SUITE)),'the artifact names an enforcing suite that is not on disk');
});

test('the bound revision is a real commit in this history and an ancestor of HEAD',()=>{
 const revision=requireRevision(boundRevision(),'the register bound revision');
 assert.match(revision,/^[0-9a-f]{40}$/);
 // An absent object is a measurement failure, never a skip: tests/de-sdk-surface.test.mjs:157
 // applies the same rule to the sdk mirror revision.
 assert.ok(gitOk(['merge-base','--is-ancestor',revision,'HEAD']),
  'the bound revision '+revision+' is not an ancestor of HEAD, so this register describes an unrelated history');
});

test('the artifact states within itself that it is a historical snapshot with a superseding rule',()=>{
 const doc=document();
 const problems=checkSelfDeclaration(doc);
 assert.deepEqual(problems,[],'the dated register no longer declares its own historical status:\n '+problems.join('\n '));
 assert.equal(doc.currency.is_current_coverage_record,false,'a dated snapshot must not present itself as current coverage');
});

test('every recorded blob digest, mode and size matches the tree at the bound revision',()=>{
 const doc=document();
 const tree=boundTree();
 const sizes=sizesOf(doc.files.map(row=>row[1]));
 const problems=checkBoundTreeDigests(doc,{tree,sizes});
 assert.deepEqual(problems,[],'the dated register does not reproduce from the tree it names ('
  +doc.source_commit.slice(0,12)+'):\n '+problems.slice(0,20).join('\n ')
  +(problems.length>20?'\n ...and '+(problems.length-20)+' more':''));
 assert.equal(tree.size,doc.files.length,'the bound tree and the register disagree on how many blobs exist');
});

test('the evidence source digests reproduce from the bound tree and the evidence register',()=>{
 const doc=document();
 const tree=boundTree();
 const needed=[...new Set(doc.evidence_source_digest_check.checks
  .flatMap(check=>check.source_files.map(row=>tree.get(row.path)?.blob).filter(Boolean)))];
 const digests=contentsOf(needed);
 const problems=checkEvidenceBindings(doc,{tree,digests,evidenceRegister:boundEvidenceRegister()});
 assert.deepEqual(problems,[],'the evidence digest check in the dated register does not reproduce:\n '+problems.join('\n '));
 // The register records four stale bindings; a run in which none are stale means the sweep broke,
 // not that the debt closed, because requirements/evidence.json was reconciled after this snapshot.
 assert.equal(doc.summary.stale_evidence_records,4,'this snapshot recorded four stale evidence bindings');
});

test('the register bytes are pinned so a re-publish is a deliberate act',()=>{
 const problems=checkArtifactPin(artifactBytes(),REGISTER_SHA256);
 assert.deepEqual(problems,[],problems.join('\n '));
});

test('a currency claim is refused while the checked-out tree drifts from the bound revision',(t)=>{
 const doc=document();
 const headRevision=git(['rev-parse','HEAD']).trim();
 const {problems,drift}=checkCurrencyClaim(doc,{bound:boundTree(),head:headTree(),headRevision});
 assert.deepEqual(problems,[],'the historical declaration contradicts the measured tree:\n '+problems.join('\n '));
 // The recorded drift is pinned only while HEAD is the revision it claims to measure; past that
 // revision it is history and is reported as a diagnostic, because pinning it would turn a dated
 // record into a per-commit ratchet that goes red on any commit touching a listed file.
 t.diagnostic('drift of '+REGISTER+' from the checked-out tree at '+headRevision+': '
  +drift.rows_still_matching+' rows still match, '+drift.rows_changed+' changed, '
  +drift.rows_absent+' absent, '+drift.unlisted+' tracked blobs are not listed at all '
  +'('+drift.tracked_at_head+' blobs at HEAD vs '+boundTree().size+' at the bound revision)');
 const recorded=doc.currency.drift_measured_at_declaration;
 t.diagnostic('drift recorded at declaration ('+recorded.measured_at_revision.slice(0,12)+'): '
  +[recorded.rows_still_matching_at_measured_revision,recorded.rows_changed_at_measured_revision,
   recorded.rows_absent_at_measured_revision,recorded.blobs_at_measured_revision_not_listed_here].join('/'));
 assert.ok(drift.rows_changed+drift.rows_absent+drift.unlisted>0,
  'the bound tree now equals HEAD, which the artifact is allowed to note but not required to');
});

// Negative controls, run against in-memory copies. The repository is never mutated here, the same
// discipline tests/generated-surface-drift.test.mjs applies to its injected strandings.
test('the gates refuse a perturbed digest, a flipped currency claim and an unreported edit',()=>{
 const doc=document();
 const tree=boundTree(),head=headTree();
 const sizes=sizesOf(doc.files.map(row=>row[1]));
 const needed=[...new Set(doc.evidence_source_digest_check.checks
  .flatMap(check=>check.source_files.map(row=>tree.get(row.path)?.blob).filter(Boolean)))];
 const digests=contentsOf(needed);
 const evidenceRegister=boundEvidenceRegister();
 const clean=path=>assert.deepEqual(path==='digest'?checkBoundTreeDigests(doc,{tree,sizes})
  :path==='evidence'?checkEvidenceBindings(doc,{tree,digests,evidenceRegister})
  :checkSelfDeclaration(doc),[],'the unmodified record must pass '+path);
 clean('digest');clean('evidence');clean('self');

 const perturbedDigest=structuredClone(doc);
 perturbedDigest.files[0][1]='f'.repeat(40);
 assert.ok(checkBoundTreeDigests(perturbedDigest,{tree,sizes})
  .some(problem=>problem.includes('recorded digest drift')&&problem.includes(perturbedDigest.files[0][0])),
  'a flipped blob digest passed the digest gate');

 const perturbedSize=structuredClone(doc);
 perturbedSize.files[3][2]=perturbedSize.files[3][2]+1;
 assert.ok(checkBoundTreeDigests(perturbedSize,{tree,sizes}).some(problem=>problem.includes('claims')&&problem.includes('holds')),
  'a bumped byte count passed the digest gate');

 const droppedRow=structuredClone(doc);
 const removedRow=droppedRow.files.pop();
 const found=checkBoundTreeDigests(droppedRow,{tree,sizes});
 assert.ok(found.some(problem=>problem.includes('incomplete inventory')&&problem.includes(removedRow[0])),
  'deleting a row passed the completeness gate');

 const relabelled=structuredClone(doc);
 relabelled.files[0][5]='CONTENT_ACCESSED_TARGETED_REVIEW';
 assert.ok(checkBoundTreeDigests(relabelled,{tree,sizes}).some(problem=>problem.includes('content_accessed')),
  're-labelling a metadata-only row as content-reviewed passed the tally gate');

 const staleRow=structuredClone(doc);
 const row=staleRow.evidence_source_digest_check.checks[0].source_files[0];
 row.actual=row.expected.split('').map((c,i)=>i===0?(c==='a'?'b':'a'):c).join('');
 assert.ok(checkEvidenceBindings(staleRow,{tree,digests,evidenceRegister})
  .some(problem=>problem.includes('recorded digest drift')),
  'a rewritten evidence actual-digest passed the binding gate');

 const contradictedState=structuredClone(doc);
 contradictedState.evidence_source_digest_check.checks[0].source_files[0].state='STALE';
 assert.ok(checkEvidenceBindings(contradictedState,{tree,digests,evidenceRegister})
  .some(problem=>problem.includes('contradicts expected vs actual')),
  'a state field that contradicts its own digests passed the binding gate');

 const claiming=structuredClone(doc);
 claiming.currency.is_current_coverage_record=true;
 assert.deepEqual(checkCurrencyClaim(doc,{bound:tree,head,headRevision:git(['rev-parse','HEAD']).trim()}).problems,[],
  'the honest declaration must pass the currency gate');
 const headRevision=git(['rev-parse','HEAD']).trim();
 assert.equal(checkCurrencyClaim(claiming,{bound:tree,head,headRevision}).problems.length,1,
  'flipping is_current_coverage_record to true while HEAD drifts from the bound revision was accepted');

 const unhooked=structuredClone(doc);
 delete unhooked.currency.superseding_rule.enforced_by;
 assert.ok(checkSelfDeclaration(unhooked).some(problem=>problem.includes('enforced_by')),
  'a register that stops naming its policing suite was accepted');
 assert.ok(checkSelfDeclaration({...structuredClone(doc),currency:undefined})
  .some(problem=>problem.includes('currency block is absent')),'deleting the currency block was accepted');

 assert.deepEqual(checkArtifactPin(Buffer.from(readFileSync(resolve(ROOT,REGISTER),'utf8')+'X'),REGISTER_SHA256).length,1,
  'one appended byte slipped past the artifact pin');
});
