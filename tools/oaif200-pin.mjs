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
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdirSync,writeFileSync} from 'node:fs';
import {dirname,join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

export const PINNED_REVISION='932cdee7d47ff94adbf844ca27daca90bb932a30';
export const ORIGIN_REPOSITORY='zarc-labs/OAIF';
export const CANDIDATE_VERSION='2.0.0';
export const STATE='FROZEN_REVIEW_CANDIDATE';
export const INDEX_SCHEMA='zarc-studio.oaif200-vendored-index/1';
export const VENDORED_ROOT='examples/oaif-2.0.0';

/* path -> {gitBlob, bytes}. The 15 interface-contract documents plus the two
   schema documents the consumer needs: `interface.schema.json` for the closed
   key sets and `profiles.json` for the profile obligations. Measured from
   `git cat-file` at the pinned revision, never from a working tree. */
export const VENDORED=Object.freeze([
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
