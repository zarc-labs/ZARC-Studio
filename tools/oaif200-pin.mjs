/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* Reproducibly vendor the pinned OAIF 2.0.0 candidate surface into
   examples/oaif-2.0.0/ so the Studio candidate consumer never depends on a
   sibling checkout at run time.

   This is the ONLY writer of examples/oaif-2.0.0/. A hand-placed copy cannot be
   distinguished from a tampered one, so the tree is generated from git plumbing
   against one immutable revision and every file is recorded by three independent
   identities: its byte length, its SHA-256 (what a clone can recompute with no
   git at all) and its git blob id (what a clone WITH git can recompute, which
   also proves the bytes are what the object store holds).

   The blob id is verified by recomputing the SHA-1 of the git blob header and
   payload here rather than trusting `git cat-file` to be self-consistent: an
   object that git can name but whose bytes hash elsewhere is exactly the drift
   this tool exists to catch.

   Usage:
     node tools/oaif200-pin.mjs --repo <oaif-checkout> --revision <40-hex>
   Exits non-zero when the revision is not the frozen candidate revision, when a
   blob id does not match the table below, or when a byte count moves. Editing
   the table is a pin change; it is not what this tool is for.

   Read-only with respect to the OAIF checkout: every git invocation is
   `rev-parse` or `cat-file`, neither of which can write. */
import {PINNED_OAIF_REVISION} from '../core/oaif-revision.mjs';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdirSync,writeFileSync} from 'node:fs';
import {dirname,join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

export const PINNED_REVISION=PINNED_OAIF_REVISION;
export const ORIGIN_REPOSITORY='zarc-labs/OAIF';
export const CANDIDATE_VERSION='2.0.0';
export const STATE='FROZEN_REVIEW_CANDIDATE';
export const INDEX_SCHEMA='zarc-studio.oaif200-vendored-index/1';
export const VENDORED_ROOT='examples/oaif-2.0.0';

/* The vendored set, in three blocks totalling 43 files. All rows are measured
   from `git cat-file` at the pinned revision, never from a working tree.

   1. The 15 interface-contract documents (14 YAML + 1 JSON) plus the two schema
      documents the candidate engine needs: `interface.schema.json` for the
      closed key sets and `profiles.json` for the profile obligations.
   2. The 16 documents of the 2.0.0 binding, value, composition and catalogue
      surface that services/oaif-deep-consumer.mjs projects.
   3. The remaining 10 `schemas/*.json` documents, vendored as declared-surface
      references. Vendoring them is not schema interpretation: nothing here
      evaluates a JSON Schema (see docs/oaif-2.0.0-candidate-consumer.md for the
      blocked keywords). */
export const VENDORED=Object.freeze([
 /* --- 1. interface-contract documents and their two schema authorities --- */
 'examples/adaptive_provider.yaml|907|a1db3baf6f3567afd8ad8de4548aa49cf86ccf03',
 'examples/agent_catalog.yaml|671|e1189220d6faec66d00b3b847c6a8987441622cb',
 'examples/ai_perception.yaml|1482|1f5db42f047f1bb54e331b66abf4819dea77ba6d',
 'examples/bindings/observation.yaml|278|589d4ae5bf5044b04a6d1727f882855efbcb87db',
 'examples/embedded_speed.yaml|766|6b5378505dd2753ff68c608235166dc4afa4fbf8',
 'examples/external_observation.yaml|632|e9447783b75846bf6991816d43f6cce9843c4972',
 'examples/fleet_events.yaml|911|41ed762e439a560f91dee006217135f035026ca9',
 'examples/iot_offline.yaml|659|318ebd72fb2bf7d8c1c4c9d2285ef2555fe0f01d',
 'examples/robot_observation.yaml|1339|69db2b2477fbf7dd1769798c8705071a1cd03a9b',
 'examples/safety_observation.yaml|963|5e8e8f92f8a5726a44705a625c7f6318378e0503',
 'examples/simulator.yaml|1357|11201827360c7024094f3bd45f2c1dfa07451f7e',
 'examples/stateful_config.yaml|909|c2db0816a20df79a57393c41c15cf7ec17c222bb',
 'examples/structured_data.yaml|1103|414d70636908773626c3b3de0e550ee921e94092',
 'examples/temperature.json|347|4db1ecb07dc390c41fc940f7c3a8985e9f2befe4',
 'examples/temperature.yaml|246|bced6c9c0717f3d05d9f1e85f5b8d5f15a3b952c',
 'schemas/interface.schema.json|38583|53e52b7fd041218389be9629ee3d83718f5ec071',
 'schemas/profiles.json|1886|b70c2d87cb657cdce6e312b40bf35338e75f15a7',
 /* --- 2. the 2.0.0 binding, value and composition surface --- */
 'examples/temperature.binding.json|621|4cca9536bfe43bb8ae0b2d6f412e2c065fd4aa5a',
 'examples/bindings/observation.protobuf.plan.json|395|b69ebf74233f60a82ebff276398604d96e6520ea',
 'examples/bindings/models/asyncapi_event_u32.json|705|3b109b53875b896dc11d54999ef185671bdc227e',
 'examples/bindings/models/asyncapi_event_u32.plan.json|374|7f7a0a5c08f0647768459db405c9b581bc1a031b',
 'examples/bindings/models/dbc_signal_u32.plan.json|403|a478665a0ed70ec7904229c51c8c175c00f06a53',
 'examples/bindings/models/ifex_event_u32.plan.json|406|eed61d03abc3c35a3d49052b6795112ec7546de1',
 'examples/bindings/models/omg_idl_property_u32.plan.json|399|b5aa7ec824a08a1a1eb3f1272705967f822dbb3e',
 'examples/bindings/models/vss_sensor_u32.plan.json|393|b16f02d075ad68f8644a5f5204a96d8afe1a54c0',
 'examples/bindings/models/wit_property_u32.plan.json|405|522a76d3f62cfc181e5f87a5a3d389f58662a998',
 'examples/bindings/models/wot_property_u32.json|726|5a07de9be2220b73b41acf3770319e65ef04e34c',
 'examples/bindings/models/wot_property_u32.plan.json|384|e19ae912e1ae2d876b02fb55b40c1fdcc9ad5abb',
 'examples/bindings/models/yang_leaf_u32.plan.json|396|518146c5e23e2689f5e2e2d40083d1024616ca30',
 'examples/values/temperature.json|85|6f0bd50382061063b574c7ed369562bfd08a46d9',
 'examples/values/structured.json|269|019c81317680c53a92a4c144973ed19c9c93d094',
 'examples/compositions/mixed_system.json|1913|6004f3dae5eae96a23709fb55f63d4f56b4283cb',
 'bindings/catalog.json|58600|8b03b1a4934f86f7ec1c42e0a92cc4de545fc5c0',
 /* --- 3. the remaining published schema documents --- */
 'schemas/baseline.schema.json|2676|dd09d8f87a83a3766cc4f874264c965efc3fe343',
 'schemas/binding-catalog.schema.json|7005|45c5c1083d16cd94b92e4ef00a8caa174586c20a',
 'schemas/binding.schema.json|3670|a7137acdc10d3f89c7e74ca5db81530534baf1fc',
 'schemas/composition.schema.json|3406|599f86b60cee1078e54d9bb785328c52118bf9d0',
 'schemas/model-plan.schema.json|1837|6c69e3b8d1131190924f76a7a50271879decb7d9',
 'schemas/native-plan.schema.json|2317|ad9f3ac0a479bcc874bcc5c8ceb64aed89d74b55',
 'schemas/qualification.schema.json|5880|e912a9d35594fa126d886d46e92ecd38f3c29a50',
 'schemas/review-payload.schema.json|1947|d039401febe5046b1d1521e9988056972536200f',
 'schemas/value.schema.json|795|e8bbe9b6ab3510d9e46e4ccce1a796c79df2e19c',
 'schemas/wire-plan.schema.json|1977|e1b6fb00df28b896e2d6d1a4a2c981b6f1ccdee6',
].map(row=>{
 const [originPath,bytes,gitBlob]=row.split('|');
 return Object.freeze({originPath,bytes:Number(bytes),gitBlob});
}));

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
 if(revision!==PINNED_REVISION)throw Error('refusing revision '+revision+': this pin admits only '+PINNED_REVISION+' ('+STATE+' of OAIF '+CANDIDATE_VERSION+')');
 const text=git(repo,['rev-parse','--verify',revision+'^{commit}']).toString('utf8').trim();
 if(text!==revision)throw Error('revision '+revision+' does not resolve to itself in '+repo);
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
  candidate_version:CANDIDATE_VERSION,
  state:STATE,
  normative_admission:false,
  consumer_cutover:'NOT_AUTHORIZED',
  release_authorization:'NOT_GRANTED',
  status:'CANDIDATE_NOT_AUTHORIZED',
  /* Deliberately per-file only. There is no aggregate digest over this set: a
     single rolling digest makes one changed file appear as "the aggregate
     moved", which names nothing. One file is one row, so one change is one
     named row. */
  file_count:rows.length,
  files:rows.map(row=>({path:row.path,originPath:row.originPath,bytes:row.bytes,sha256:row.sha256,gitBlob:row.gitBlob})),
 },null,2)+'\n';
}

const REPOSITORY_ROOT=resolve(dirname(fileURLToPath(import.meta.url)),'..');

export function main({argv=process.argv.slice(2),out=REPOSITORY_ROOT}={}){
 const options={};
 for(let i=0;i<argv.length;i++){
  if(argv[i]==='--repo')options.repo=resolve(argv[++i]??'');
  else if(argv[i]==='--revision')options.revision=(argv[++i]??'').trim();
  else if(argv[i]==='--out')options.out=resolve(argv[++i]??'');
  else throw Error('unknown argument '+argv[i]+' — usage: --repo <oaif-checkout> --revision <40-hex> [--out <studio-root>]');
 }
 if(!options.repo||!options.revision)throw Error('usage: node tools/oaif200-pin.mjs --repo <oaif-checkout> --revision <40-hex>');
 const {entries,bytes}=collectPinnedFiles({repo:options.repo,revision:options.revision});
 const root=options.out??REPOSITORY_ROOT;
 for(const entry of entries){
  const destination=join(root,entry.path);
  /* The index and the tree must agree by construction, not by convention. */
  if(resolve(destination)!==resolve(join(root,VENDORED_ROOT,entry.originPath)))throw Error('vendored path escapes its root: '+entry.path);
  mkdirSync(dirname(destination),{recursive:true});
  writeFileSync(destination,bytes.get(entry.originPath));
 }
 writeFileSync(join(root,VENDORED_ROOT,'index.json'),buildIndex({revision:options.revision,files:entries}));
 return {fileCount:entries.length,root,revision:options.revision};
}

if(process.argv[1]&&resolve(process.argv[1])===resolve(fileURLToPath(import.meta.url))){
 try{
  const {fileCount,revision}=main();
  console.log('vendored '+fileCount+' files from '+ORIGIN_REPOSITORY+' '+revision+' under '+VENDORED_ROOT+'/');
 }catch(error){
  console.error('oaif200-pin: '+error.message);
  process.exitCode=1;
 }
}
