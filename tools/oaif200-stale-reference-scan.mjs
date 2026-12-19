#!/usr/bin/env node
/**
 * Generates or checks Studio's OAIF 2.0.0 stale-reference register.
 *
 * The register answers one question for every tracked file: does this file name an
 * OAIF revision or an OAIF top-level root that the frozen candidate does not carry,
 * and if so what is the disposition. It exists because two defects of the class
 * "a record implies reach the bytes do not have" (campaign residuals M11, M12) were
 * found by hand in this repository; a hand audit does not repeat.
 *
 * The scope is derived, not asserted: the revision set is read out of the pin and
 * reference records themselves plus the two constants that name a capture revision,
 * so the sweep moves when authority moves instead of freezing a list.
 *
 *   node tools/oaif200-stale-reference-scan.mjs --write
 *   node tools/oaif200-stale-reference-scan.mjs --check
 */
import {execFileSync} from 'node:child_process';
import {readFileSync,writeFileSync} from 'node:fs';
import {dirname,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const ROOT=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const REGISTER='docs/governance/oaif-2.0.0-stale-reference-register-2026-12-19.json';
const SCHEMA='zarc-studio.oaif200-stale-reference-register/1';

/* Files whose bytes are the thing under audit, not a statement about it. Each entry
   is an exclusion claim, so it names why the pattern is out of scope rather than
   quietly shrinking the count. */
const NOT_SWEPT=[
 {pattern:'examples/oaif-2.0.0/',reason:'vendored upstream bytes; they are the subject of the pin, not a Studio reference to it'},
 {pattern:'sdk/',reason:'generated mirror of core/, reproduced by tools/de-sdk-package.mjs'},
 {pattern:'node_modules/',reason:'third-party sources, untracked'},
 {pattern:'build/',reason:'generated output, untracked'},
 {pattern:'dist/',reason:'packaged output'},
];

/* `docs` is one of the ten OAIF paths the candidate deletes, but it is also a
   Studio-native root: string-matching it produced 101 spurious rows out of 226,
   because nearly every Studio doc, tool and test quotes `docs/` about its own tree.
   It is declared out of string scope rather than silently dropped, and the
   compensating control is positive: the register still carries the full ten-entry
   vocabulary from docs/oaif-2.0.0-candidate-reference.json, and
   tests/oaif200-stale-reference.test.mjs asserts `docs` remains listed there. */
const UNMATCHED_ROOTS=[{root:'docs',reason:'Studio-native root; matching it yields prose noise (101 of 226 rows measured), not OAIF references'}];

const DISPOSITIONS=['MIGRATED_CANDIDATE','PRESERVE_AUTHORIZED_PATH','BLOCKED_PENDING_APPROVAL','HISTORICAL_IMMUTABLE','UNCLASSIFIED'];

const json=relative=>JSON.parse(readFileSync(resolve(ROOT,relative),'utf8'));
const text=relative=>readFileSync(resolve(ROOT,relative),'utf8');
const tracked=()=>execFileSync('git',['-C',ROOT,'ls-files'],{encoding:'utf8'}).split('\n').filter(Boolean).sort();

function revisionSet(){
 const out=[];
 const add=(value,identity,source)=>{if(value)out.push({prefix:value.slice(0,8),full:value,identity,source})};
 const review=json('docs/oaif-review-pin.json');
 add(review.candidate_commit,'live authorized OAIF review candidate','docs/oaif-review-pin.json candidate_commit');
 const candidatePin=json('docs/oaif-2.0.0-candidate-pin.json');
 add(candidatePin.commit,'frozen OAIF 2.0.0 review candidate','docs/oaif-2.0.0-candidate-pin.json commit');
 const reference=json('docs/oaif-2.0.0-candidate-reference.json');
 add(reference.candidate_commit,'frozen OAIF 2.0.0 review candidate','docs/oaif-2.0.0-candidate-reference.json candidate_commit');
 add(reference.candidate_tree,'candidate tree object at the frozen commit','docs/oaif-2.0.0-candidate-reference.json candidate_tree');
 add(reference.upstream_integrity_record?.recorded_source_revision,'upstream integrity record source revision','docs/oaif-2.0.0-candidate-reference.json upstream_integrity_record.recorded_source_revision');
 add(reference.canonical_register?.commit,'canonical digest register commit','docs/oaif-2.0.0-candidate-reference.json canonical_register.commit');
 const xrepo=text('tools/xrepo-sdk-bindings.mjs').match(/PINNED_[A-Z_]*(?:COMMIT|REVISION)\s*=\s*'([0-9a-f]{7,40})'/);
 add(xrepo&&xrepo[1],'revision pinned by the cross-repo SDK binding surface','tools/xrepo-sdk-bindings.mjs pinned constant');
 const e03=text('docs/governance/prog-e/E03-track-report.md').match(/checkout at `([0-9a-f]{7,40})`/);
 add(e03&&e03[1],'revision the E03 §4 sibling-checkout capture was taken at','docs/governance/prog-e/E03-track-report.md §4');
 const byPrefix=new Map();
 for(const entry of out)if(!byPrefix.has(entry.prefix))byPrefix.set(entry.prefix,entry);
 return [...byPrefix.values()].sort((a,b)=>a.prefix.localeCompare(b.prefix));
}

const retiredRoots=()=>[...json('docs/oaif-2.0.0-candidate-reference.json').retired_candidate_layout.absent_top_level_paths].sort();
const matchedRoots=()=>{const skip=new Set(UNMATCHED_ROOTS.map(entry=>entry.root));return retiredRoots().filter(root=>!skip.has(root))};

/* A root counts as referenced only inside a quoted or backticked literal that starts
   with it, so a prose word or a Studio-native directory of the same name is silent. */
function rootHits(source,roots){
 const found=new Set();
 for(const root of roots){
  const shaped=new RegExp('[`"\']'+root.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'/','g');
  if(shaped.test(source))found.add(root);
 }
 return [...found].sort();
}

/* Path rules decide most rows. Where a rule would be a guess, the row is adjudicated
   explicitly with its reason, so the register records a decision instead of a glob. */
const ADJUDICED={
 'tests/zarc-contract-package.test.mjs':{disposition:'PRESERVE_AUTHORIZED_PATH',reason:'pins the LIVE authorized review pin at 9040bd3f0000dbefe908f42ac562205a54b2f9c0 by digest; its `candidates/0.1.0-candidate.1/manifest.json` string is a pinned literal inside that authorized-path proof, not a read of a checkout. Repointing it is the cutover act, which upstream records as NOT_AUTHORIZED'},
 'tools/oaif-conformance-hook.mjs':{disposition:'MIGRATED_CANDIDATE',reason:'candidate-era tool that names the frozen 2.0.0 revision and the retired `conformance/` root only as measured refusal facts: MEASURED_UPSTREAM_REVISIONS carries the candidate, the legacy pinned revision and OAIF main as re-read on 2026-12-19, and the reason strings state that upstream publishes no `conformance/` path so an absent sibling is reported as UNRESOLVED rather than degraded into a pass. It reads no retired root, its report is `acceptance:NOT RUN` with `conformance_claim:NONE`, and it gates nothing, so the hits are evidence of the opposite of stale consumption'},
};

function classify(path,hits){
 const adjudicated=ADJUDICED[path];
 if(adjudicated)return {...adjudicated,basis:'explicit adjudication'};
 const isRecord=/^(docs\/governance\/|evidence\/|docs\/audit|requirements\/)/.test(path);
 const isCandidate=/^(core\/oaif200|services\/oaif-deep-consumer\.mjs|tools\/oaif200-|docs\/oaif-2\.0\.0-candidate|tests\/oaif200-|tests\/oaif-deep-consumer\.test\.mjs|tests\/zarc-oaif-200-reference\.test\.mjs)/.test(path);
 const isAuthority=path==='docs/oaif-review-pin.json'||path==='docs/oaif-review-manifest.json';
 const isLegacySurface=/^(studio\/oaif-consumer\.mjs|tools\/xrepo-sdk-bindings\.mjs|tools\/oaif-consume\.mjs|tools\/oaif-consumer-source\.mjs|tests\/xrepo-|tests\/e03-)/.test(path);
 if(isAuthority)return {disposition:'PRESERVE_AUTHORIZED_PATH',reason:'the live authorized OAIF pin and manifest; editing either is the cutover decision',basis:'rule'};
 if(isLegacySurface)return {disposition:'BLOCKED_PENDING_APPROVAL',reason:'pre-2.0.0 consumption surface that reads a retired root; retiring or retargeting it is Milestone B and an owner decision',basis:'rule'};
 if(isCandidate)return {disposition:'MIGRATED_CANDIDATE',reason:'part of the additive 2.0.0 candidate path; it names the frozen revision deliberately and supersedes nothing',basis:'rule'};
 if(isRecord)return {disposition:'HISTORICAL_IMMUTABLE',reason:'dated governance/evidence capture, kept verbatim for the revision it was taken at',basis:'rule'};
 /* A file that names a retired root but is none of the above has to be adjudicated by
    a person, so it stays UNCLASSIFIED and the gate fails rather than guessing. */
 if(hits.roots.length)return {disposition:'UNCLASSIFIED',reason:'names a retired OAIF root and matches no rule; adjudicate it explicitly',basis:'none'};
 return {disposition:'HISTORICAL_IMMUTABLE',reason:'names an OAIF revision in a dated record',basis:'rule'};
}

export function build(){
 const revisions=revisionSet();
 const allRoots=retiredRoots();
 const roots=matchedRoots();
 const files=tracked();
 const rows=[];
 let swept=0;
 for(const path of files){
  if(NOT_SWEPT.some(entry=>path.startsWith(entry.pattern)))continue;
  swept+=1;
  let source;
  try{source=readFileSync(resolve(ROOT,path),'utf8')}catch{continue}
  const revisionHits=revisions.filter(entry=>source.includes(entry.prefix)||source.includes(entry.full)).map(entry=>entry.prefix).sort();
  const rootHitsList=rootHits(source,roots);
  if(!revisionHits.length&&!rootHitsList.length)continue;
  rows.push({path,revisions:revisionHits,retired_roots:rootHitsList,disposition:classify(path,{roots:rootHitsList,revisions:revisionHits})});
 }
 rows.sort((a,b)=>a.path.localeCompare(b.path));
 const counts={};
 for(const d of DISPOSITIONS)counts[d]=rows.filter(row=>row.disposition.disposition===d).length;
 const unaccounted=rows.filter(row=>!DISPOSITIONS.includes(row.disposition.disposition));
 if(unaccounted.length)throw new Error('rows outside the disposition vocabulary: '+unaccounted.map(row=>row.path).join(', '));
 if(Object.values(counts).reduce((a,b)=>a+b,0)!==rows.length)throw new Error('disposition tally '+Object.values(counts).reduce((a,b)=>a+b,0)+' disagrees with '+rows.length+' rows');
 return {
  schema:SCHEMA,
  generated_by:'tools/oaif200-stale-reference-scan.mjs',
  candidate_commit:revisions.find(entry=>entry.identity.startsWith('frozen OAIF 2.0.0'))?.full??null,
  note:'Studio-side register of tracked files that name an OAIF revision or an OAIF top-level root the frozen candidate does not carry. The cross-repo authority for the migration decision stays ZARC docs/governance/oaif-2.0.0-stale-reference-inventory-2026-12-19.json; this file records Studio scope only and references that register rather than duplicating its rows.',
  sweep_scope:{
   tracked_paths_swept:swept,
   tracked_paths_total:files.length,
   rows_with_hits:rows.length,
   not_swept:NOT_SWEPT,
   roots_not_string_matched:UNMATCHED_ROOTS,
   retired_roots:allRoots,
   roots_string_matched:roots,
   revision_prefixes:revisions,
  },
  disposition_vocabulary:DISPOSITIONS,
  counts,
  rows,
 };
}

const render=value=>JSON.stringify(value,null,1)+'\n';

const isMain=process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url);
if(isMain){
const args=process.argv.slice(2);
if(args.includes('--check')){
 const current=render(build());
 let committed;
 try{committed=readFileSync(resolve(ROOT,REGISTER),'utf8')}catch{
  console.error('register absent: '+REGISTER);process.exit(2);
 }
 if(committed!==current){console.error('register drift: run node tools/oaif200-stale-reference-scan.mjs --write');process.exit(1)}
 const unclassified=JSON.parse(current).counts.UNCLASSIFIED;
 if(unclassified){console.error(unclassified+' unclassified rows; adjudicate them, do not regenerate past them');process.exit(1)}
 console.log('register current: '+JSON.parse(current).rows.length+' rows, 0 unclassified');
 process.exit(0);
}
if(args.includes('--write')){
 writeFileSync(resolve(ROOT,REGISTER),render(build()));
 console.log('wrote '+REGISTER);
 process.exit(0);
}
console.log(render(build()));
}
