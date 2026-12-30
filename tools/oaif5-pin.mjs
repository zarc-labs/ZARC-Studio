/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* Reproducibly vendor the OAIF 6.0.0 release surface into examples/oaif-6.0.0/ so
   the Studio consumer never depends on a sibling checkout at run time.

   This is the ONLY writer of examples/oaif-6.0.0/. A hand-placed copy cannot be
   distinguished from a tampered one, so the tree is generated from git plumbing
   against one immutable commit object id and every file is recorded by three
   independent identities: its byte length, its SHA-256 (what a clone can
   recompute with no git at all) and its git blob id (what a clone WITH git can
   recompute, which also proves the bytes are what the object store holds).

   The blob id is verified by recomputing the SHA-1 of the git blob header and
   payload here rather than trusting `git cat-file` to be self-consistent: an
   object that git can name but whose bytes hash elsewhere is exactly the drift
   this tool exists to catch. The commit is additionally checked against its own
   tree object id, so a rewritten commit cannot pass with a valid-looking file.

   No upstream byte, digest, count or status word is typed into a record by hand:
   the identity axes come from core/oaif-revision.mjs (where each literal cites the
   upstream file it was read from) and the edition-6 block written into the pin
   below is parsed out of the vendored edition6/release.json and
   edition6/provenance.json bytes that this tool itself read from the pinned commit.

   Usage:
     node tools/oaif5-pin.mjs --repo <oaif-checkout> --revision <40-hex>
     node tools/oaif5-pin.mjs --repo <oaif-checkout> --revision <40-hex> --check
   Exits non-zero when the revision is not the pinned release, when the tree id
   does not match, when a blob id does not match the table below, or when a byte
   count moves. Editing the table is a pin change; it is not what this tool is for.

   Read-only with respect to the OAIF checkout: every git invocation is
   `rev-parse` or `cat-file`, neither of which can write. */
import {
 OAIF_UPSTREAM_REPOSITORY, OAIF_RELEASE, PINNED_OAIF_REVISION, PINNED_OAIF_TREE,
 OAIF_INTERFACE_FORMAT, OAIF_CANONICAL_PROFILE, OAIF_CANONICAL_PROFILE_VERSION, OAIF_SCHEMA_ID_BASE,
} from '../core/oaif-revision.mjs';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {dirname,join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

export const PINNED_REVISION = PINNED_OAIF_REVISION;
export const PINNED_TREE = PINNED_OAIF_TREE;
export const ORIGIN_REPOSITORY = OAIF_UPSTREAM_REPOSITORY;
export const RELEASE_VERSION = OAIF_RELEASE;
export const STATE = 'RELEASED_BYTES_UNDER_CANDIDATE_RIGHTS';
export const INDEX_SCHEMA = 'zarc-studio.oaif600-vendored-index/1';
export const PIN_SCHEMA = 'zarc-studio.oaif600-release-pin/1';
export const VENDORED_ROOT = 'examples/oaif-6.0.0';
export const PIN_RECORD = 'docs/oaif-6.0.0-release-pin.json';
/** The edition6 paths the release state is derived from, chosen by upstream's own
    classification: edition6/release.json `artifacts` marks exactly these two rows as
    `control`. The vendored table below carries four more edition6 paths — the bytes
    Studio embeds inline — but their state is not derived from them. */
export const EDITION_RECORDS = Object.freeze(['edition6/release.json','edition6/provenance.json']);

/* The vendored set: 84 files / 406,655 bytes, in five blocks. All rows are
   measured from `git ls-tree` at the pinned commit, never from a working tree.

   1. The conformance corpus the Studio runner scores: `conformance/manifest.json`
      plus all 35 vectors (22 OAIF-CAN-* accept, 13 OAIF-REF-* refuse). Measured at
      this commit those 36 blobs are byte-identical to the ones vendored at the
      previous release, which is why the profile axis stays at 4.0.0.
   2. The upstream example documents the corpus reads through its
      `tracked_file` input mode, plus the whole declared-interface example set the
      review surface projects.
   3. The 12 published schema documents. Vendoring them is not schema
      interpretation: nothing here evaluates a JSON Schema, and the `$id` family
      under OAIF_SCHEMA_ID_BASE is a namespace, not a path into this tree.
   4. The normative text and rights surface: `specification/core.md` (format
      token, read-dialect ceilings, canonicalisation rule, placement law),
      `grammar/identity-token-model.md` (why the tokens are not the release),
      the binding register and projections, the upstream status classification
      and enforcement map, and upstream `VERSION`, `LICENSE` and `NOTICE` so the
      vendored bytes travel with their own attribution. Two rows moved on the way to
      this commit: `VERSION` between the releases (5.0.0 -> 6.0.0) and
      `specification/core.md` between the superseded pin and this one (blob
      7df66d63c… -> adbef9e5b…, 54543 -> 54493 bytes — an upstream link deletion, no
      token change). Two more rows join this block at the present pin:
      `specification/review-values.md` and `specification/requirements.md`. They are
      not bytes a Studio surface executes — they are the two documents that the
      vendored `specification/core.md` links to by name at three sites (lines 29 and
      88 cite `review-values.md`, line 109 cites `requirements.md`), and until now
      those were the only unresolved relative links anywhere in the mirror. Vendoring
      them closes the gap with the release's own bytes rather than with a shim, and
      each is recorded by blob, length and SHA-256 like every other row. Measured
      before adding them: neither file contains a single Markdown link, so closing
      three opens no fourth (tests/oaif600-vendored-links.test.mjs re-derives that
      fact from the tree on every run, in both directions).
   5. The edition-6 records Studio actually ships bytes for. Two are the control
      records, named by upstream's own `artifacts` classification rather than by a
      path glob: `edition6/release.json` states the bundle format, the publication
      state, the open decisions and the class of every other edition6 path, and
      `edition6/provenance.json` states the rights decision and each dependency
      revision. The other four are the normative and demo payloads embedded inline in
      `studio/oaif5-zonal-lab.mjs` — `bundle.schema.json` and `LANGUAGE.md` (both
      class `normative` upstream, and the two Edition 6 contract bytes that CHANGED at
      this commit) plus `genesis-zonal.json` and `migrated-temperature.json` (the
      reference bundle and its migration the workbench replays). Before this pin those
      four were embedded by the workbench and absent from the pin, which is exactly how
      a stale embedded copy went unnoticed: nothing compared the two. Any path whose
      bytes Studio ships is now pinned by path, blob and length. Edition 6 paths Studio
      does NOT embed — `example-leaves.json`, `cases.json`, `result.schema.json`, the
      remaining informative records — stay out: vendoring bytes no Studio surface reads
      would add weight without closing a gap, and their upstream classification is
      already recoverable from the vendored `edition6/release.json`. */
export const VENDORED = Object.freeze([
 'LICENSE|11349|349cd42133645709a52eade61afa34f82dbee9b8',
 'NOTICE|543|0f3a670725703aef00f02b7daf64f7d050b04fee',
 'VERSION|6|09b254e90c61ed28bb68a54752cf04f6a736a7d3',
 'bindings/catalog.json|12183|3346c145ee8eb5d0a74bbd9e398dc3376ae8a212',
 'bindings/projections.json|52156|c527cbe6b8944be784f034857d781c5579fad999',
 'conformance/manifest.json|7622|379f81a18c838fdb0978c766e49c0424c81477a7',
 'conformance/vectors/OAIF-CAN-001.json|588|1edc902f70597e1e720249eda73e45799aee7bd7',
 'conformance/vectors/OAIF-CAN-002.json|825|1fa6e6c254bd8280d04f1e1917504349cfeeeeba',
 'conformance/vectors/OAIF-CAN-003.json|748|7d3139683f50c2b49171d4bc9b71d3333ac1899f',
 'conformance/vectors/OAIF-CAN-004.json|763|5a24fb5f825070a6b0ee4b79956e5d9df3399058',
 'conformance/vectors/OAIF-CAN-005.json|625|7eaa4ce7e5d9c86d0f6e9821a0558058aa58e8df',
 'conformance/vectors/OAIF-CAN-006.json|625|d8d40aeee415dd20713edacc4bf045ddddc860bd',
 'conformance/vectors/OAIF-CAN-007.json|628|c539487017e4b9c9c8a2285bceb92e2b94d26d37',
 'conformance/vectors/OAIF-CAN-008.json|665|d4e9cfc3637ec1e3ec70804f6a87b0afed1164b7',
 'conformance/vectors/OAIF-CAN-009.json|659|492c0d0987dc08734c98b35e547cd7e798463024',
 'conformance/vectors/OAIF-CAN-010.json|710|fa73affe4964d5874fced26ebec1f05582527ed1',
 'conformance/vectors/OAIF-CAN-011.json|763|5e724104ff9011a49f2abdbd606c633b57958673',
 'conformance/vectors/OAIF-CAN-012.json|847|5c0bae6336fb83d8a93d4330e6b6c2d0b4255c12',
 'conformance/vectors/OAIF-CAN-013.json|766|46a0509d89332c97b3162b31a29c625706c41cb3',
 'conformance/vectors/OAIF-CAN-014.json|788|8f52c8be9de430b82ab51e082966bf762303c247',
 'conformance/vectors/OAIF-CAN-015.json|849|3655514bbebffab1983de2336f6ba4cc19fea0a7',
 'conformance/vectors/OAIF-CAN-016.json|740|f017e80df954ea0e72873badf448e643240beb23',
 'conformance/vectors/OAIF-CAN-017.json|1492|4129354989332d147cbbdaca23a11be73037ac21',
 'conformance/vectors/OAIF-CAN-018.json|1383|062c0c6662cb8a69a07458b03ccc4d5ef4c1012a',
 'conformance/vectors/OAIF-CAN-019.json|2277|3ed4053786b9179e3f0f56b8afc8e5e675d52b08',
 'conformance/vectors/OAIF-CAN-020.json|4945|f89f32cbfc5369f598381df18e180eaaefd54ed5',
 'conformance/vectors/OAIF-CAN-021.json|1603|72f38122f8449cb3672022746ba09ef606e4df29',
 'conformance/vectors/OAIF-CAN-022.json|3029|16fea95d97a4746c5c82d7f8791f8d9ea4efe7ea',
 'conformance/vectors/OAIF-REF-001.json|578|47651316b043743b2e3be941e2d29b92450470e5',
 'conformance/vectors/OAIF-REF-002.json|662|dafd315118b79e8d1ba0dd50caac55e85093fce9',
 'conformance/vectors/OAIF-REF-003.json|648|bc85650ab159ae43993b4e2a1dd041e41aaee700',
 'conformance/vectors/OAIF-REF-004.json|676|c6c6852834e091ae4e63c6df50a21714a43461fb',
 'conformance/vectors/OAIF-REF-005.json|645|cc228fe3eeba678fdc62c2818bb11132efe8895f',
 'conformance/vectors/OAIF-REF-006.json|685|f632e35aa9379edb860ccd73b7d760892e8af053',
 'conformance/vectors/OAIF-REF-007.json|637|819ea5cfc444d13935da85c87c6912b3db8ad305',
 'conformance/vectors/OAIF-REF-008.json|621|1c9ef607dfe9c41de6ad69cbce55d9d799aa70b1',
 'conformance/vectors/OAIF-REF-009.json|606|3482ebfe4020993cde2796345a5d679be41c63c1',
 'conformance/vectors/OAIF-REF-010.json|634|9b1729f5f14546b65622755d009ef113f662e9e5',
 'conformance/vectors/OAIF-REF-011.json|651|878c78f9a90dd18dcc6591d41a97f9feaae90d18',
 'conformance/vectors/OAIF-REF-012.json|625|a095759a78ffec512782332d657f9f16be0fbcec',
 'conformance/vectors/OAIF-REF-013.json|1334|cd98b1ff0276a846240ea97abe61dde12b828819',
 'edition6/LANGUAGE.md|8965|cc1b30f2bc158f200ba7d2cd2fd5a1b884a71a9e',
 'edition6/bundle.schema.json|60597|f92a4d8bb96bdc4303cf2cd8b7002fc59bbffe8f',
 'edition6/genesis-zonal.json|25288|83e8a3d5bf16ad705ac4ff8dd81f36a819704eb9',
 'edition6/migrated-temperature.json|457|a7e719cc3e201d8eaddcff61db14e0bb6a6a53d8',
 'edition6/provenance.json|3467|f871db39e5bc1e1a22e0d4589c5aa451fc34c496',
 'edition6/release.json|1937|3869a4c4eac2d2e740e708253474c2d08832a4e4',
 'examples/adaptive_provider.yaml|907|738beaba1e9b3c54bf50da9eb21b1af244cb60d7',
 'examples/agent_catalog.yaml|671|0b800bb2d368e1b9d8b5d2da893adb3b02082eb2',
 'examples/ai_perception.yaml|1482|fdeb59a28d1492b4cb64c4c3f93a18ba41ec9931',
 'examples/compositions/mixed_system.json|1913|1dd289960b16ab1c975b26ad6e0611c0831942dc',
 'examples/embedded_speed.yaml|766|985149cfc2bff74f567b0a78d7d750ffe7ce5d79',
 'examples/external_observation.yaml|632|ea00107d0b09929cd3982a440ef56cb9b09e31ef',
 'examples/fleet_events.yaml|911|fb78eae20f8bb7269acb0544be0bd8048a2bf300',
 'examples/iot_offline.yaml|659|131dd82329a24fcd2f544a16817c51593e67b0ec',
 'examples/observation.yaml|269|abc776e579971fea943ef9e8fe7b3f3d1e8f8d2c',
 'examples/robot_observation.yaml|1339|45cc91d0b711433ad412a0183d539a7e890f46de',
 'examples/safety_observation.yaml|963|5c1d3b47a57fa86a22adda5a37dac9723772dbb6',
 'examples/simulator.yaml|1357|cf5e82d981749a3d5bc69dba0505d3c735603ff1',
 'examples/stateful_config.yaml|909|969ae24746acceeaf2160d3f8c37434f3fbdf874',
 'examples/structured_data.yaml|1103|7b4edc4bc77b39d5b5277584d3b029e71ab42445',
 'examples/temperature.binding.json|621|565362cc3ee35ab6a267e9533f2fcdc8ee8ec93f',
 'examples/temperature.json|347|01f11f4fcf8a16147f255df024b854e764cff2a3',
 'examples/temperature.yaml|246|095357f9e61f5ed7c2b371be1065238e7e2c940a',
 'examples/values/structured.json|269|7d43d56f6eb78cba1d00700aefd26a8996885568',
 'examples/values/temperature.json|85|ba6563bf1276891482a94a879dbd9ad826db6d98',
 'governance/artifact-status.json|7493|c2a589e2276053b3b2c200b4139dd3a01b896676',
 'governance/enforcement.json|2855|8d23c17697d688279aa0e2b8f52e18f1ddbdacac',
 'grammar/identity-token-model.md|456|28f6f708573fa58282365af9d55d6a5487d25649',
 'schemas/baseline.schema.json|1710|3d109a6ba24a0a17e3b6c715d6ec069979649d39',
 'schemas/binding-catalog.schema.json|12762|80043411537e933a741b723470e93b3d5cf2fc37',
 'schemas/binding.schema.json|4519|9a3332923c59b421c45bcf2fe8d6740211e94f92',
 'schemas/composition.schema.json|4396|c81f36efa5712f9342f0f806be97d130b65d34fd',
 'schemas/interface.schema.json|47319|47b73d4df854162223ae813f19f1a7bab9ece229',
 'schemas/profiles.json|2741|d8159b928522e755c3d3900b979ed38796d757b8',
 'schemas/profiles.schema.json|5944|8d414be6b0bd50ae067e4f5719b04137ca202856',
 'schemas/projections.schema.json|3323|9190264b2edb598921d714f9df55f713f592e741',
 'schemas/release-gates.schema.json|1384|030efbc271a232dadac705fce48ec7477b05a0d9',
 'schemas/review-payload.schema.json|1731|4fcca1e7cdad3f5901143c04c1c034a14d8727ee',
 'schemas/value.schema.json|2871|88b0335cc428536f7e2cd5de13fd90cf19860efd',
 'schemas/wire-plan.schema.json|7004|1bfd4043176038e0cbf277d3acdf2f18a5c93454',
 'specification/core.md|54493|adbef9e5b2207fd841ea85ecaf32c7b5885439d3',
 'specification/requirements.md|1844|655579b5e8c776365624df809e579da6d6e46b79',
 'specification/review-values.md|8471|3db829078e1aa0d05a2c298603b33901493abe53',
].map(row=>{
 const [originPath,bytes,gitBlob]=row.split('|');
 return Object.freeze({originPath,bytes:Number(bytes),gitBlob});
}));

/** Upstream paths whose bytes the browser-side corpus runner executes directly. */
export const CORPUS_ROOTS = Object.freeze(['conformance/manifest.json','conformance/vectors/']);
/** The `tracked_file` sources the corpus names, measured from the manifest. */
export const CORPUS_SOURCES = Object.freeze([
 'examples/temperature.json','examples/values/structured.json','examples/temperature.binding.json',
 'examples/compositions/mixed_system.json','examples/observation.yaml','examples/embedded_speed.yaml',
]);

/**
 * Derive the edition-6 release state from the two control records this tool
 * vendored. Every value is read out of the upstream bytes; none of it is typed
 * here, and the tool refuses to run when the control rows drift from the
 * classification in edition6/release.json. Upstream's own words for the state of
 * this edition are `publication:"blocked"` with the independent-review, rights
 * and owner decisions `pending`; Studio records that, and nothing makes it greener.
 * @param {Map<string,Uint8Array>} bytes measured payloads keyed by upstream path
 */
export function deriveEdition6(bytes){
 for(const path of EDITION_RECORDS)if(!bytes.has(path))throw Error('edition control record missing from the vendored set: '+path);
 const release=JSON.parse(Buffer.from(bytes.get('edition6/release.json')).toString('utf8'));
 const provenance=JSON.parse(Buffer.from(bytes.get('edition6/provenance.json')).toString('utf8'));
 if(release.version!==RELEASE_VERSION)throw Error('edition6/release.json version '+release.version+' disagrees with the release axis '+RELEASE_VERSION);
 const classes=new Map();
 for(const [path,cls] of Object.entries(release.artifacts??{}))classes.set(path,cls);
 const control=[...classes].filter(([,cls])=>cls==='control').map(([path])=>path).sort();
 const wanted=[...EDITION_RECORDS].sort();
 if(control.join('|')!==wanted.join('|'))throw Error('the vendored control set does not match upstream classification: recorded '+wanted.join('|')+', upstream classifies '+control.join('|')+' as control');
 const tally={};
 for(const cls of classes.values())tally[cls]=(tally[cls]??0)+1;
 return {
  source_records:[...EDITION_RECORDS],
  format:release.format,
  version:release.version,
  proposed_tag:release.proposedTag,
  publication:release.publication,
  decisions:{...release.decisions},
  source_baseline:release.sourceBaseline,
  dependencies:{...release.dependencies},
  artifact_count:classes.size,
  artifact_classification:tally,
  control_artifacts:control,
  rights_decision:provenance.rightsDecision,
  provenance_scope:provenance.scope,
  /* `distributed:false` on a reference is upstream saying its bytes are not in
     this release; a Studio reader must not infer a vendored dependency. */
  reference_distribution:Object.fromEntries(Object.entries(provenance.references??{}).map(([k,v])=>[k,v.distributed])),
  note:'Read from the vendored edition6 control records, not restated. publication "blocked" and the pending decisions are upstream states at the pinned commit; Studio vendoring them neither advances nor implies them.',
 };
}

const sha1=bytes=>createHash('sha1').update(bytes).digest('hex');
const sha256=bytes=>createHash('sha256').update(bytes).digest('hex');

/** The git blob id of `bytes`, computed from the blob header, not from git. */
export function gitBlobId(bytes){
 const header=new TextEncoder().encode('blob '+bytes.length+'\0');
 const joined=new Uint8Array(header.length+bytes.length);
 joined.set(header,0);joined.set(bytes,header.length);
 return sha1(joined);
}

function git(repo,args){
 return execFileSync('git',['-C',repo,...args],{encoding:null,maxBuffer:64<<20});
}

/**
 * Read and verify every vendored file at `revision`.
 * @returns {{entries:Array,bytes:Map<string,Uint8Array>}}
 */
export function collectPinnedFiles({repo,revision}){
 if(!/^[0-9a-f]{40}$/.test(String(revision||'')))throw Error('a 40-hex revision is required');
 if(revision!==PINNED_REVISION)throw Error('refusing revision '+revision+': this pin admits only '+PINNED_REVISION+' (OAIF release '+RELEASE_VERSION+')');
 const commit=git(repo,['rev-parse','--verify',revision+'^{commit}']).toString('utf8').trim();
 if(commit!==revision)throw Error('revision '+revision+' does not resolve to itself in '+repo);
 const tree=git(repo,['rev-parse','--verify',revision+'^{tree}']).toString('utf8').trim();
 if(tree!==PINNED_TREE)throw Error('tree mismatch at '+revision+': checkout holds '+tree+', the pin records '+PINNED_TREE);
 const entries=[];
 const bytes=new Map();
 for(const {originPath,bytes:expectedBytes,gitBlob} of VENDORED){
  let claimed;
  try{claimed=git(repo,['rev-parse',revision+':'+originPath]).toString('utf8').trim()}
  catch{throw Error('path is absent at the pinned revision: '+originPath)}
  if(claimed!==gitBlob)throw Error('blob mismatch for '+originPath+': revision holds '+claimed+', the pin records '+gitBlob);
  const payload=git(repo,['cat-file','blob',gitBlob]);
  const view=new Uint8Array(payload.buffer,payload.byteOffset,payload.byteLength);
  if(view.length!==expectedBytes)throw Error('byte count moved for '+originPath+': '+view.length+' recorded '+expectedBytes);
  if(gitBlobId(view)!==gitBlob)throw Error('content does not hash to its blob id for '+originPath);
  entries.push(Object.freeze({
   /* `path` is the Studio repository-relative destination, which mirrors the
      upstream tree under the vendored root; `originPath` is the upstream path
      it came from. Keeping both means a reader never has to infer the layout. */
   path:VENDORED_ROOT+'/'+originPath,
   originPath,
   bytes:view.length,
   sha256:sha256(view),
   gitBlob,
  }));
  bytes.set(originPath,view);
 }
 if(entries.length!==VENDORED.length)throw Error('vendored set is incomplete: '+entries.length);
 for(const source of CORPUS_SOURCES)if(!bytes.has(source))throw Error('corpus source missing from the vendored set: '+source);
 return {entries,bytes};
}

/**
 * The index document. Deterministic: rows sorted by repository-relative path,
 * a fixed key order per row, two-space indentation and one trailing newline.
 */
export function buildIndex({revision,files}){
 const rows=[...files].sort((a,b)=>a.path<b.path?-1:a.path>b.path?1:0);
 if(!rows.length)throw Error('an empty vendored index is never written');
 return JSON.stringify({
  schema:INDEX_SCHEMA,
  origin_repository:ORIGIN_REPOSITORY,
  revision,
  tree:PINNED_TREE,
  release_version:RELEASE_VERSION,
  interface_format:OAIF_INTERFACE_FORMAT,
  canonical_profile:OAIF_CANONICAL_PROFILE,
  canonical_profile_version:OAIF_CANONICAL_PROFILE_VERSION,
  schema_id_namespace:OAIF_SCHEMA_ID_BASE,
  state:STATE,
  normative_admission:false,
  consumer_cutover:'NOT_AUTHORIZED',
  release_authorization:'NOT_GRANTED',
  qualification:'NOT_RUN',
  status:'RELEASE_BYTES_NOT_AUTHORIZED_FOR_CUTOVER',
  /* Deliberately per-file only. There is no aggregate digest over this set: a
     single rolling digest makes one changed file appear as "the aggregate
     moved", which names nothing. One file is one row, so one change is one
     named row. */
  file_count:rows.length,
  files:rows.map(row=>({path:row.path,originPath:row.originPath,bytes:row.bytes,sha256:row.sha256,gitBlob:row.gitBlob})),
 },null,2)+'\n';
}

/** The release pin record: the same rows plus the axes and the open gates. */
export function buildPinRecord({revision,files,bytes}){
 const rows=[...files].sort((a,b)=>a.path<b.path?-1:a.path>b.path?1:0);
 return JSON.stringify({
  schema:PIN_SCHEMA,
  origin_repository:ORIGIN_REPOSITORY,
  commit:revision,
  tree:PINNED_TREE,
  release_version:RELEASE_VERSION,
  /* Three independent axes, recorded apart because upstream keeps them apart.
     Collapsing them is the error this record exists to prevent. */
  interface_format:OAIF_INTERFACE_FORMAT,
  grammar_note:'Edition 5.0.0 admits oaif/3.0.0 for interface documents and 4.0.0 for the binding and review record grammars (grammar/identity-token-model.md at the pinned commit). Neither token is the release version.',
  canonical_profile:OAIF_CANONICAL_PROFILE,
  canonical_profile_version:OAIF_CANONICAL_PROFILE_VERSION,
  schema_id_namespace:OAIF_SCHEMA_ID_BASE,
  schema_id_note:'The published $id family lives under /schemas/4/ while the on-disk directory is the flat schemas/; an $id is a namespace, never a file path in this tree.',
  /* The new edition axis, derived from vendored bytes by deriveEdition6(). It is
     deliberately a sibling of the four unchanged axes, not a replacement: at
     release 6.0.0 the interface token is still oaif/3.0.0, the canonical profile
     is still oaif-canonical-json/1 at 4.0.0 and the schema $id namespace is
     still /schemas/4/. oaif/6.0.0 is the edition-6 bundle format, a different
     surface, and the only format token on this axis that publication covers. */
  edition6:deriveEdition6(bytes),
  read_dialect:{
   max_source_bytes:1048576, max_nesting_levels:48, max_parsed_nodes:50000,
   source:'specification/core.md section 2 at the pinned commit',
   note:'Authoring-tool ingress limits, not vehicle runtime limits.',
  },
  vendored_root:VENDORED_ROOT,
  vendored_index:VENDORED_ROOT+'/index.json',
  integrity:'per-file SHA-256 and byte count only; no aggregate digest is recorded, so one changed file names itself',
  file_count:rows.length,
  files:rows.map(row=>({path:row.path,originPath:row.originPath,bytes:row.bytes,sha256:row.sha256,gitBlob:row.gitBlob})),
  /* The owner decision to drop backward compatibility is an engineering
     direction. It clears no right, admits no contract and authorises no
     release, so every gate below stays where upstream left it. */
  normative_admission:false,
  consumer_cutover:'NOT_AUTHORIZED',
  release_authorization:'NOT_GRANTED',
  rights_clearance:'NOT_RECORDED',
  independent_review:'NOT_RUN',
  qualification:'NOT_RUN',
  reviewer:'NOT_RECORDED',
  review_date:'NOT_RECORDED',
  limitations:'Vendored release bytes with a Studio-side digest pin. Nothing here is a review, an approval, an admission or a qualification; the upstream status of these artefacts at the pinned commit is PROPOSED / REVIEW ONLY / NON-NORMATIVE for the conformance corpus.',
 },null,2)+'\n';
}

const REPOSITORY_ROOT=resolve(dirname(fileURLToPath(import.meta.url)),'..');

export function main({argv=process.argv.slice(2),out=REPOSITORY_ROOT}={}){
 const options={};
 for(let i=0;i<argv.length;i++){
  if(argv[i]==='--repo')options.repo=resolve(argv[++i]??'');
  else if(argv[i]==='--revision')options.revision=(argv[++i]??'').trim();
  else if(argv[i]==='--out')options.out=resolve(argv[++i]??'');
  else if(argv[i]==='--check')options.check=true;
  else throw Error('unknown argument '+argv[i]+' — usage: --repo <oaif-checkout> --revision <40-hex> [--out <studio-root>] [--check]');
 }
 if(!options.repo||!options.revision)throw Error('usage: node tools/oaif5-pin.mjs --repo <oaif-checkout> --revision <40-hex>');
 const {entries,bytes}=collectPinnedFiles({repo:options.repo,revision:options.revision});
 const root=options.out??REPOSITORY_ROOT;
 const index=buildIndex({revision:options.revision,files:entries});
 const pin=buildPinRecord({revision:options.revision,files:entries,bytes});
 if(options.check){
  /* Verification without writing: a clone proves the recorded bytes still
     reproduce from the files on disk, and that both records are current. */
  for(const row of entries){
   const local=new Uint8Array(readFileSync(join(root,row.path)));
   if(local.length!==row.bytes)throw Error('tracked byte count moved for '+row.path);
   if(sha256(local)!==row.sha256)throw Error('tracked bytes do not match the pin for '+row.path);
   if(gitBlobId(local)!==row.gitBlob)throw Error('tracked content is not the pinned blob for '+row.path);
  }
  if(readFileSync(join(root,VENDORED_ROOT,'index.json'),'utf8')!==index)throw Error('the vendored index is stale: re-run without --check');
  if(readFileSync(join(root,PIN_RECORD),'utf8')!==pin)throw Error('the release pin record is stale: re-run without --check');
  return {fileCount:entries.length,root,revision:options.revision,checked:true};
 }
 for(const entry of entries){
  const destination=join(root,entry.path);
  /* The index and the tree must agree by construction, not by convention. */
  if(resolve(destination)!==resolve(join(root,VENDORED_ROOT,entry.originPath)))throw Error('vendored path escapes its root: '+entry.path);
  mkdirSync(dirname(destination),{recursive:true});
  writeFileSync(destination,bytes.get(entry.originPath));
 }
 mkdirSync(join(root,'docs'),{recursive:true});
 writeFileSync(join(root,VENDORED_ROOT,'index.json'),index);
 writeFileSync(join(root,PIN_RECORD),pin);
 return {fileCount:entries.length,root,revision:options.revision};
}

if(process.argv[1]&&resolve(process.argv[1])===resolve(fileURLToPath(import.meta.url))){
 try{
  const {fileCount,revision,checked}=main();
  console.log((checked?'verified ':'vendored ')+fileCount+' files from '+ORIGIN_REPOSITORY+' '+revision+' under '+VENDORED_ROOT+'/');
 }catch(error){
  console.error('oaif5-pin: '+error.message);
  process.exitCode=1;
 }
}
