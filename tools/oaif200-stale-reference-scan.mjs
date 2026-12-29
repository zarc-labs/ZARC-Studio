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
 /* The vendoring of the live release is upstream bytes under the same discipline and the same tool contract
    (`tools/oaif5-pin.mjs` is its only writer). It also settles a false class on its own: three of
    these paths matched `conformance/`, which is on the 2.0.0 candidate's absent-top-level list but
    is LIVE at the release -- `examples/oaif-6.0.0/conformance/` ships `manifest.json` and `vectors/`
    -- so scoring vendored release bytes as a stale reference to a retired layout would be the
    register claiming Studio must migrate a path the authority itself publishes. */
 {pattern:'examples/oaif-6.0.0/',reason:'vendored upstream bytes of the release Studio consumes; they are the subject of the pin, not a Studio reference to it'},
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
 /* The cross-repo binding module was retired with the 2.0.0 consumption island, but the revision it
    pinned is still a retired identity every tracked path is scored against, so it may not simply
    leave the vocabulary: the derived set would shrink from seven prefixes to six and the sweep would
    stop seeing d5e841f8 references. Its value is read from the dated acceptance record instead, which
    carries the same object id (measured: evidence/xrepo-sdk-bindings-20261217.json pinned_revision
    equals the constant the retired module stated). A dated record is a legitimate source for a
    revision here — that is what the `identity` field is for — and the read stays fail-closed rather
    than optional, because a silently missing prefix reads exactly like a clean sweep. */
 const xrepo=json('evidence/xrepo-sdk-bindings-20261217.json');
 add(xrepo.pinned_revision,'revision pinned by the cross-repo SDK binding surface (module retired; value carried by its dated acceptance record)','evidence/xrepo-sdk-bindings-20261217.json pinned_revision');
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
 'tests/wp13-paired-product.test.mjs':{disposition:'PRESERVE_AUTHORIZED_PATH',reason:'a WP13 paired acceptance suite reading the pinned release carrier through its readVendorText call on conformance/manifest.json at tests/wp13-paired-product.test.mjs:395. The `conformance` root is retired in the Studio 2.0.0 layout but is a root the pinned release itself ships, and the suite grades published corpus status against those bytes; retargeting the string would point the acceptance at a revision the authority does not pin. Not a legacy read path and not a migration candidate.'},
 'tests/zarc-contract-package.test.mjs':{disposition:'PRESERVE_AUTHORIZED_PATH',reason:'pins the LIVE authorized review pin at 9040bd3f0000dbefe908f42ac562205a54b2f9c0 by digest; its `candidates/0.1.0-candidate.1/manifest.json` string is a pinned literal inside that authorized-path proof, not a read of a checkout. Repointing it is the cutover act, which upstream records as NOT_AUTHORIZED'},
 'docs/test-command-mapping.md':{disposition:'PRESERVE_AUTHORIZED_PATH',reason:'prose, not a reader: the single shaped match is at docs/test-command-mapping.md:208, where the entry records why eight register rows were classified rather than migrated — the release tree ships conformance/manifest.json and conformance/vectors/. The document is the account of this register\'s own adjudication, so deleting those two quoted paths would remove the evidence for the dispositions it states and would make the register claim a reasoning it no longer prints. No code path in the file resolves the root. Same footing as the tests/wp13-paired-product.test.mjs row: retired in the Studio 2.0.0 layout, live in the pinned release, therefore authorized to be named. Not a legacy read path and not a migration candidate.'},
 'tools/oaif-conformance-hook.mjs':{disposition:'BLOCKED_PENDING_APPROVAL',reason:'reads a retired root at runtime rather than only naming it: listConformanceChecks resolves join(root,"conformance") and readdirSyncs it against the sibling OAIF checkout. Its own header, measured 2026-12-19, records that neither OAIF upstream main ad1c3413 nor the frozen candidate 932cdee7 publishes conformance/ while the legacy d5e841f8 does. The competing reading in PR #816 classes it MIGRATED_CANDIDATE because the string the scanner matched is refusal prose and the report carries acceptance:NOT RUN and conformance_claim:NONE; that is rejected here because those are statements about consequence, not about whether the root is opened -- a tool whose purpose is to enumerate a root the candidate does not publish is a legacy surface, so retiring or retargeting it is Milestone B and an owner decision. Recorded as a disagreement, not a silent overwrite: if the owner prefers #816 reading, change this row and not the hook'},
 'lab/oaif-review-inspection.mjs':{disposition:'BLOCKED_PENDING_APPROVAL',reason:'pre-2.0.0 surface kept for the identity it checks: its header states the target identity it enforces "is NOT the 2.0.0 candidate authority" and names 932cdee7 only in that prose, with no retired-root literal. It is not part of the additive candidate path, so it is not MIGRATED_CANDIDATE; retiring or retargeting it is Milestone B and an owner decision'},
 'docs/oaif-2-0-0-consumer-pin.json':{disposition:'MIGRATED_CANDIDATE',reason:'Studio derived consumer pin for the frozen 2.0.0 candidate, added by PR #810 and read by tests/oaif2-canonical.test.mjs. core/oaif2-pin.mjs (relocated from oaif2/pin.mjs by PR #820 into the covered core layer) records it as a derived restatement of the single authority at ZARC docs/governance/oaif-2-0-0-candidate-pin.json, never a second independent authority. The supersession of record-keeping is stated in docs/oaif-2.0.0-candidate-reference.json legacy_pin_defect.superseded_by, NOT by editing docs/oaif-review-pin.json: that file is listed under pre_existing_audited in docs/governance/prog-c/C10-ownership.json, its sha256 02e6bb82 is pinned by four in-repo sites, and an intermediate revision of PR #810 added a superseded_by key to it that made the audit record and the authority file contradict each other. Reverted 2026-12-19, so this row names no admission and no authorized cutover'},
 /* These four were absorbed as HISTORICAL_IMMUTABLE by the old revision-only catch-all
    even though none of them is a dated capture; the citations are what the files say. */
 'tools/oaif-model-map.mjs':{disposition:'MIGRATED_CANDIDATE',reason:'live mapping tool that pins the candidate on purpose: export const PINNED_CANDIDATE_COMMIT=PINNED_OAIF_REVISION at line 42, the revision arriving by import from ../core/oaif-revision.mjs at line 16 rather than as its own literal, and its LAYOUT STATUS block (line 36) names the candidate tree 69285762 as the reference the plan was retargeted onto. It plans no retired path, which the register test pins separately, so it is neither historical nor blocked'},
 'tools/oaif-200-rule.mjs':{disposition:'MIGRATED_CANDIDATE',reason:'implements the two OAIF 2.0.0 candidate rules the shared vector set exercises; its header declares the authority of the rule text as upstream zarc-labs/OAIF commit 932cdee7 / tree 69285762 and specification/core.md:26. Candidate-path code by both name and cited authority'},
 /* core/canonical-order.mjs was untracked when this register was cut (it entered the tree from PR
    #826, added by 15419343), so it was never classified. It is not covered by the isCandidate rule:
    that rule names the candidate modules by the `oaif200`/`oaif2-` prefixes, and this module carries
    neither -- it is named for the clause it implements, not for the revision. Adjudicated explicitly
    rather than by widening the rule, because widening it to "any core/ module that cites a revision"
    would also admit a future stale core pin, which is the exact case the fail-closed path exists to
    catch. Measured 2026-12-19: it names 932cdee7 and 69285762 only in its header authority block
    (lines 8-9), cites them as recorded by docs/oaif-2.0.0-candidate-pin.json, and reads no retired
    root. It is live candidate-path code: 11 tracked non-test modules across lab/, runtime/,
    services/, studio/ and tools/ import it by a from-edge (3 more test suites do too), and
    tests/oaif200-canonical-order.test.mjs holds it to the published C-02 code-point digest while
    refusing the code-unit one. So the revisions are the authority it implements, not a stale pin it
    should have moved off. */
 'core/canonical-order.mjs':{disposition:'MIGRATED_CANDIDATE',reason:'shared implementation of specification/core.md:26 for every Studio canonical serialiser that emits digest-bearing bytes; names 932cdee7 / tree 69285762 in its header authority block (lines 8-9) as recorded by docs/oaif-2.0.0-candidate-pin.json, reads no retired root, and is imported by a from-edge from 11 tracked non-test modules in lab/, runtime/, services/, studio/ and tools/'},
 'tests/oaif-model-map.test.mjs':{disposition:'MIGRATED_CANDIDATE',reason:'tests the candidate path itself: line 67 asserts the candidate reference document records candidate_commit 932cdee7d47ff94adbf844ca27daca90bb932a30, so the revision appears as the value under test rather than as a stale pin'},
 'tests/zarc-oaif-200-format-tokens.test.mjs':{disposition:'MIGRATED_CANDIDATE',reason:'the Studio consumer leg of the shared D-15 format-token fixture: CANDIDATE_COMMIT=932cdee7d47ff94adbf844ca27daca90bb932a30 at line 51 is the revision it copies the steward fixture from, and line 71 asserts the fixture authority tree 69285762bd0720a38ba51d8f2b89a501153d3cf2, so both revisions appear as the values under test rather than as stale pins. It reads no retired root; the coverage record it derives stays CANDIDATE_NOT_AUTHORIZED'},
 /* core/oaif-revision.mjs entered the tree from 23240210 (PRD-351, "give the pinned OAIF revision one
    textual home") in this fix wave, so it was unclassified when this register was cut. The
    isCandidate prefix rule does not reach it: the module is named for what it holds rather than for
    the revision, which is the same shape core/canonical-order.mjs records above, and widening that
    rule to "any core/ module that cites a revision" would admit a future stale core pin -- the exact
    case this fail-closed path exists to catch. Measured 2026-12-24 at this revision: it exports only
    OAIF_UPSTREAM_REPOSITORY and PINNED_OAIF_REVISION (932cdee7d47ff94adbf844ca27daca90bb932a30, which
    revisionSet() already carries as the frozen 2.0.0 candidate), names no retired root (its row reads
    retired_roots: []), and is imported by a from-edge from 9 tracked non-test modules
    (core/oaif2-pin, services/oaif-deep-consumer, studio/oaif-consumer, tools/oaif-200-rule,
    tools/oaif-conformance-hook, tools/oaif-consumer-source, tools/oaif-model-map, tools/oaif200-pin,
    tools/xrepo-sdk-bindings); tests/e03-oaif-consumer.test.mjs:573
    reads both constants and :593 names the path explicitly inside its own scan, so the single home is
    held from both directions. The same commit moved the literal out of core/oaif2-pin.mjs,
    tools/oaif200-pin.mjs and tools/oaif-model-map.mjs, which is why this sweep now finds 46 rows where
    the register cut found 47: the first two dropped off it entirely and the third now matches only the
    candidate tree 69285762 it names in prose, so this module is the sole path that states the revision.
    The reading therefore matches tools/oaif-model-map.mjs: live code that
    pins the candidate on purpose, not a stale pin to retire. Adjudicating it claims no admission --
    authority stays with zarc-labs/ZARC docs/governance/oaif-2-0-0-candidate-pin.json, the module
    carries no status, verdict or reviewer, and cutover remains unauthorized. */
 'core/oaif-revision.mjs':{disposition:'MIGRATED_CANDIDATE',reason:'the single textual home of the pinned candidate revision, added by 23240210 after this register was cut: it exports OAIF_UPSTREAM_REPOSITORY and PINNED_OAIF_REVISION=932cdee7d47ff94adbf844ca27daca90bb932a30 and nothing that decides anything, names no retired root, is imported by a from-edge from 9 tracked non-test modules (core/oaif2-pin, services/oaif-deep-consumer, studio/oaif-consumer, tools/oaif-200-rule, tools/oaif-conformance-hook, tools/oaif-consumer-source, tools/oaif-model-map, tools/oaif200-pin, tools/xrepo-sdk-bindings), and tests/e03-oaif-consumer.test.mjs:573 is the single-home test whose :593 scan exempts this path by name'},
 'docs/vendor-neutrality-assessment.md':{disposition:'HISTORICAL_IMMUTABLE',reason:'a dated capture kept verbatim: its opening line is "Formal assessment produced 2026-12-16" and it states it is an assessment of the current tree, not a certification, and makes no owner-acceptance claim. It lives outside docs/governance/, so it is adjudicated here rather than folded into the record-path rule'},
};

export function classify(path,hits){
 const adjudicated=ADJUDICED[path];
 if(adjudicated)return {...adjudicated,basis:'explicit adjudication'};
 const isRecord=/^(docs\/governance\/|evidence\/|docs\/audit|requirements\/)/.test(path);
 /* `core/oaif2-` replaces the `oaif2/` directory alternative: PR #820 relocated those
    candidate modules into the covered core layer, and a rule that only named the old
    prefix would have left every moved module UNCLASSIFIED.
    `core/canonical-order.mjs` is added for the same reason: PR #825/#826 landed it as
    Studio's shared implementation of the `specification/core.md:26` member order, its
    header names the frozen candidate commit and tree as the rule authority, and it
    supersedes nothing. Measured 2026-12-19, leaving it out made the gate fail on a
    landed candidate module rather than on drift. */
 const isCandidate=/^(core\/oaif200|core\/canonical-order\.mjs|core\/oaif2-|services\/oaif-deep-consumer\.mjs|tools\/oaif200-|docs\/oaif-2\.0\.0-candidate|tests\/oaif200-|tests\/oaif2-|tests\/fixtures\/oaif-?200\/|tests\/oaif-deep-consumer\.test\.mjs|tests\/zarc-oaif-200-reference\.test\.mjs)/.test(path);
 const isAuthority=path==='docs/oaif-review-pin.json'||path==='docs/oaif-review-manifest.json';
 /* The live-release counterparts of `isAuthority`, given their own limb instead of widening that one:
    `docs/oaif-6.0.0-release-pin.json` records the vendored tree against commit f449a2425 / tree
    0209f4d6e with a per-file byte count, SHA-256 and blob id, and `tools/oaif5-pin.mjs` is the ONLY
    writer of that tree and carries the same `conformance/` paths with their digests. The three
    surfaces added by the release consumer wave join the list on the same measured ground:
    `tools/oaif5-authority.mjs:236` pushes `conformance/manifest.json` into the carrier,
    `studio/oaif5-authority.mjs:383` is that carrier's own generated payload row, and
    `tests/oaif5-conformance.test.mjs:74` reads the same path off disk to recompute the digest the
    carrier claims. All five name `conformance/` because the release HAS that root, so their reason
    is not the candidate-era "editing it is the cutover decision" but "editing it is a re-vendor
    act" — a different decision with a different owner, stated separately rather than folded into a
    shared string. Enumerated path by path rather than by an `oaif5` prefix on purpose: a prefix
    would admit the next release-era file that turns up a stale candidate pin, which is the exact case the
    fail-closed limb below exists to catch. */
 const isReleaseAuthority=[
  'docs/oaif-6.0.0-release-pin.json',
  'tools/oaif5-pin.mjs',
  'tools/oaif5-authority.mjs',
  'studio/oaif5-authority.mjs',
  'tests/oaif5-conformance.test.mjs',
 ].includes(path);
 const isLegacySurface=/^(studio\/oaif-consumer\.mjs|tools\/xrepo-sdk-bindings\.mjs|tools\/oaif-consume\.mjs|tools\/oaif-consumer-source\.mjs|tests\/xrepo-|tests\/e03-)/.test(path);
 if(isAuthority)return {disposition:'PRESERVE_AUTHORIZED_PATH',reason:'the live authorized OAIF pin and manifest; editing either is the cutover decision',basis:'rule'};
 if(isReleaseAuthority)return {disposition:'PRESERVE_AUTHORIZED_PATH',reason:'a release-pin or vendored-reading surface for the live release: it names the release\'s own roots, and editing it is a re-vendor act against an immutable commit rather than a layout migration',basis:'rule'};
 if(isLegacySurface)return {disposition:'BLOCKED_PENDING_APPROVAL',reason:'pre-2.0.0 consumption surface that reads a retired root; retiring or retargeting it is Milestone B and an owner decision',basis:'rule'};
 if(isCandidate)return {disposition:'MIGRATED_CANDIDATE',reason:'part of the additive 2.0.0 candidate path; it names the frozen revision deliberately and supersedes nothing',basis:'rule'};
 if(isRecord)return {disposition:'HISTORICAL_IMMUTABLE',reason:'dated governance/evidence capture, kept verbatim for the revision it was taken at',basis:'rule'};
 /* A file that names a retired root but is none of the above has to be adjudicated by
    a person, so it stays UNCLASSIFIED and the gate fails rather than guessing. */
 if(hits.roots.length)return {disposition:'UNCLASSIFIED',reason:'names a retired OAIF root and matches no rule; adjudicate it explicitly',basis:'none'};
 /* "Dated record" is only true of a path that is itself a dated record. Before this
    rule was tightened, 0 rows outside the record prefixes reached it, so a live module
    or pin naming a revision was absorbed into HISTORICAL_IMMUTABLE by default -- the
    first four such files merged after the register was cut were labelled historical
    while being read by current code. Fail closed instead: a person states what it is. */
 if(isRecord)return {disposition:'HISTORICAL_IMMUTABLE',reason:'names an OAIF revision in a dated record',basis:'rule'};
 return {disposition:'UNCLASSIFIED',reason:'names an OAIF revision from a path that is neither a record location nor a rule; adjudicate it explicitly',basis:'none'};
}

export function build(){
 const revisions=revisionSet();
 const allRoots=retiredRoots();
 const roots=matchedRoots();
 const files=tracked();
 const rows=[];
 let swept=0;
 /* Paths git lists that the sweep could not open. Named, never dropped. */
 const unread=[];
 for(const path of files){
  if(NOT_SWEPT.some(entry=>path.startsWith(entry.pattern)))continue;
  let source;
  try{source=readFileSync(resolve(ROOT,path),'utf8')}catch(error){unread.push(path+' ('+(error?.code??error)+')');continue}
  /* The counter follows the read. It used to sit above it, so a tracked path that
     could not be opened was counted in `tracked_paths_swept` AND absent from `rows`:
     the register then claimed coverage of a file it never looked at, which is the
     failure class this register exists to close ("a record implies reach the bytes
     do not have"). `git ls-files` answers from the INDEX, so deleting a tracked file
     without unstaging it is enough to produce one. */
  swept+=1;
  const revisionHits=revisions.filter(entry=>source.includes(entry.prefix)||source.includes(entry.full)).map(entry=>entry.prefix).sort();
  const rootHitsList=rootHits(source,roots);
  if(!revisionHits.length&&!rootHitsList.length)continue;
  rows.push({path,revisions:revisionHits,retired_roots:rootHitsList,disposition:classify(path,{roots:rootHitsList,revisions:revisionHits})});
 }
 /* Fail closed rather than publish a coverage number that is an intention. This is
    the only place the shortfall can be caught: `--check` byte-compares a rebuild
    against the committed register, and a rebuild of the same unreadable tree skips
    the same path, so the two sides agree and a silently incomplete sweep looks
    exactly like a clean one. */
 if(unread.length)throw new Error('the sweep is not complete: git lists '+unread.length+' tracked path(s) that could not be read, so they can be neither scored nor counted: '+unread.slice(0,10).join(', ')+(unread.length>10?', and '+(unread.length-10)+' more':''));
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
