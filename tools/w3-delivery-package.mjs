/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// W3-DELIVERY: deterministic source-distribution packaging (mission §49/§50).
//
// Builds a versioned, checksummed source distribution of the tracked tree:
//
//   zarc-studio-<version>-<revision12>-source.zip        (deflated ZIP, fixed DOS timestamps)
//   zarc-studio-<version>-<revision12>-source.manifest.json
//   zarc-studio-<version>-<revision12>-source.SHA256SUMS.txt
//
// The same tracked tree and revision always produce byte-identical output:
// entries are sorted by POSIX name, ZIP entries use the deflate method at a fixed
// level with a fixed 1980-01-01 timestamp, and no run clock, host name or path
// appears in the archive. This supports reproducible-build and rollback claims (keep
// the manifest and sums with each artifact); it is NOT a signed release and makes
// no installation or platform-qualification claim.
//
// WHY DEFLATE, AND WHAT THAT COSTS. Entries were stored uncompressed (method 0)
// because store output cannot vary between zlib builds. Measured: that choice made
// the published source archive 37260180 bytes for 36874376 bytes of essentially all
// text content, so the artifact was larger than the tree it carries. Deflate at a
// fixed level keeps the archive deterministic for a fixed toolchain, and the CI
// reproduction leg rebuilds it under the same pinned Node major, which is where the
// byte-for-byte comparison runs. RESIDUAL RISK, stated rather than hidden: deflate
// bit-for-bit stability is a property of the zlib build, so an archive rebuilt on a
// different Node/zlib pair can differ in bytes while remaining identical in content.
// The manifest is therefore the content authority: `treeSha256` is the digest of the
// per-entry path/SHA-256/size listing, computed over the decompressed bytes, and the
// `archiveSha256` is additionally recorded so a byte-level difference is visible
// instead of being silently tolerated.
//
// WHAT THE SOURCE ZIP IS AND IS NOT. `collectTrackedFiles` skips node_modules,
// so the archive is a SOURCE distribution: after unzipping, the app requires
// `npm ci` (network access to the pinned lockfile) before `studio/app.mjs` can
// load its one declared runtime dependency, babylonjs. It is deliberately NOT
// an offline-installable bundle — vendoring node_modules into a distributed
// artifact would ship third-party binaries outside the dependency admission
// review. The manifest states this in its `installRequirement` field so the
// claim travels with the artifact instead of only living in prose.
//
// Usage:
//   node tools/w3-delivery-package.mjs                 package the tracked tree into dist/
//   node tools/w3-delivery-package.mjs --out DIR       choose the output directory
//   node tools/w3-delivery-package.mjs --verify        re-verify the dist/ artifact for HEAD
//   node tools/w3-delivery-package.mjs --verify --rev REV [--version V]
//        select an explicit revision/version instead of the checked-out ones
//
// Selection is exact, never "newest". --verify resolves ONE artifact by its
// full source revision and version and cross-checks the manifest it reads; a
// directory with zero or several matching candidates is an error, not a tie to
// break. (Sorting the file names and taking the last one made the choice depend
// on version-string ordering and on unrelated files sitting next to the
// artifact, so a directory holding two revisions silently verified the wrong
// one.)
import {createHash} from 'node:crypto';
import {existsSync,mkdirSync,readdirSync,readFileSync,writeFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {join,resolve,dirname} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {parseArgs} from 'node:util';
import {deflateRawSync,inflateRawSync} from 'node:zlib';

const ROOT=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const PRODUCT='zarc-studio';
const ZIP_DOS_TIME=0; // 00:00:00
const ZIP_DOS_DATE=0x21; // 1980-01-01
// Fixed compression level: a level other than a constant would make the archive
// depend on the ambient environment instead of only on the input bytes.
const ZIP_DEFLATE_LEVEL=9;
const EXCLUDE_TOP=new Set(['dist','.git','node_modules','build','.ci-gates']);

const sha256=bytes=>createHash('sha256').update(bytes).digest('hex');

// Entry names are POSIX relative paths, whatever separator the host handed us.
// Windows backslash paths are normalised, never emitted; traversal, absolute
// paths, drive letters and control characters are refused outright.
export function normalizeEntryPath(input){
 if(typeof input!=='string'||!input.length)throw Error('Entry path must be a non-empty string');
 const posix=input.replaceAll('\\','/');
 if(posix.startsWith('/')||/^[A-Za-z]:/.test(posix))throw Error(`Refused absolute entry path: ${input}`);
 if(/[\x00-\x1f]/.test(posix))throw Error(`Refused control character in entry path: ${input}`);
 const parts=posix.split('/');
 if(parts.some(part=>part===''||part==='.'||part==='..'))throw Error(`Refused non-canonical entry path: ${input}`);
 if(parts.at(-1)==='')throw Error(`Refused directory entry path: ${input}`);
 return parts.join('/');
}

function excluded(path){
 const top=path.split('/')[0];
 return EXCLUDE_TOP.has(top);
}

// Collect the tracked files of a git worktree. git always reports POSIX
// separators; the result is sorted for determinism.
export function collectTrackedFiles(root=ROOT,{git='git'}={}){
 const result=spawnSync(git,['ls-files','-z'],{cwd:root,encoding:'buffer',maxBuffer:64*1024*1024});
 if(result.error)throw Error(`git ls-files failed: ${result.error.message}`);
 if(result.status!==0)throw Error(`git ls-files failed: ${String(result.stderr)}`);
 const names=result.stdout.toString('utf8').split('\0').filter(Boolean).map(normalizeEntryPath);
 const seen=new Set();
 const files=[];
 for(const name of names){
  if(excluded(name)||seen.has(name))continue;
  seen.add(name);
  files.push(name);
 }
 return files.sort();
}

const CRC_TABLE=(()=>{
 const table=new Uint32Array(256);
 for(let n=0;n<256;n+=1){
  let c=n;
  for(let k=0;k<8;k+=1)c=c&1?0xedb88320^(c>>>1):c>>>1;
  table[n]=c>>>0;
 }
 return table;
})();

export function crc32(bytes){
 let c=0xffffffff;
 for(let i=0;i<bytes.length;i+=1)c=CRC_TABLE[(c^bytes[i])&0xff]^(c>>>8);
 return (c^0xffffffff)>>>0;
}

function dosDateTime(){return {time:ZIP_DOS_TIME,date:ZIP_DOS_DATE};}

function localHeader(nameBytes,crc,storedSize,compressedSize,deflated){
 const header=Buffer.alloc(30);
 header.writeUInt32LE(0x04034b50,0);
 header.writeUInt16LE(20,4); // version needed: deflate/store, deflating not required
 header.writeUInt16LE(0,6); // flags
 header.writeUInt16LE(deflated?8:0,8); // method: 8 = deflate, 0 = store
 const {time,date}=dosDateTime();
 header.writeUInt16LE(time,10);
 header.writeUInt16LE(date,12);
 header.writeUInt32LE(crc,14);
 header.writeUInt32LE(compressedSize,18);
 header.writeUInt32LE(storedSize,22);
 header.writeUInt16LE(nameBytes.length,26);
 header.writeUInt16LE(0,28);
 return header;
}

function centralHeader(nameBytes,crc,storedSize,compressedSize,deflated,offset){
 const header=Buffer.alloc(46);
 header.writeUInt32LE(0x02014b50,0);
 header.writeUInt16LE(20,4); // version made by
 header.writeUInt16LE(20,6); // version needed
 header.writeUInt16LE(0,8);
 header.writeUInt16LE(deflated?8:0,10); // method: 8 = deflate, 0 = store
 const {time,date}=dosDateTime();
 header.writeUInt16LE(time,12);
 header.writeUInt16LE(date,14);
 header.writeUInt32LE(crc,16);
 header.writeUInt32LE(compressedSize,20);
 header.writeUInt32LE(storedSize,24);
 header.writeUInt16LE(nameBytes.length,28); // name length
 header.writeUInt16LE(0,30); // extra length
 header.writeUInt16LE(0,32); // comment length
 header.writeUInt16LE(0,32); // disk number
 header.writeUInt16LE(0,34); // internal attributes
 header.writeUInt32LE(0o644<<16,38); // external attributes: regular file 0644
 header.writeUInt32LE(offset,42);
 return header;
}

// Deterministic ZIP: deflate (method 8) at a fixed level, fixed timestamps,
// entries sorted by the byte order of their POSIX names. Compression output is a
// pure function of the input bytes and the fixed level for one zlib build, so the
// archive stays byte-identical across rebuilds on the same pinned toolchain; the
// Node major version is pinned in the workflows that build this artifact
// (`actions/setup-node` with `node-version: '22'` in
// .github/workflows/release-distribution.yml), which is the reproducibility
// precondition the archive now depends on. The per-entry CRC-32 and the manifest
// digests are computed over the UNCOMPRESSED bytes, so verification does not
// depend on zlib agreeing with itself: a changed payload is caught even if the
// compressed stream differs. Entries that deflate no smaller (or where the
// deflated stream would exceed the raw size) are stored with method 0, which is
// what the ZIP format prescribes for incompressible members and keeps the reader
// honest about both methods.
export function buildZip(entries){
 const sorted=[...entries].sort((a,b)=>Buffer.compare(Buffer.from(a.path,'utf8'),Buffer.from(b.path,'utf8')));
 const locals=[],centrals=[];
 let offset=0;
 for(const entry of sorted){
  const name=Buffer.from(entry.path,'utf8');
  if(name.length>0xffff)throw Error(`Entry name too long: ${entry.path}`);
  const data=Buffer.from(entry.bytes);
  const crc=crc32(data);
  const deflated=deflateRawSync(data,{level:ZIP_DEFLATE_LEVEL});
  const useDeflate=data.length>0&&deflated.length<data.length;
  const payload=useDeflate?deflated:data;
  const head=localHeader(name,crc,data.length,payload.length,useDeflate);
  locals.push(head,name,payload);
  centrals.push(centralHeader(name,crc,data.length,payload.length,useDeflate,offset),name);
  offset+=head.length+name.length+payload.length;
 }
 const central=Buffer.concat(centrals);
 const end=Buffer.alloc(22);
 end.writeUInt32LE(0x06054b50,0);
 end.writeUInt16LE(0,4);
 end.writeUInt16LE(0,6);
 end.writeUInt16LE(sorted.length,8);
 end.writeUInt16LE(sorted.length,10);
 end.writeUInt32LE(central.length,12);
 end.writeUInt32LE(offset,16);
 end.writeUInt16LE(0,20);
 return Buffer.concat([...locals,central,end]);
}

// Read a ZIP produced by buildZip — stored (method 0) or deflated (method 8)
// entries — and return its entries. Refuses traversal, non-canonical names and any
// other compression method.
export function readZip(bytes){
 if(bytes.length<22)throw Error('Truncated ZIP');
 let end=-1;
 for(let i=bytes.length-22;i>=0;i-=1){
  if(bytes.readUInt32LE(i)===0x06054b50){end=i;break;}
 }
 if(end<0)throw Error('ZIP end-of-central-directory record not found');
 const count=bytes.readUInt16LE(end+10);
 let pointer=bytes.readUInt32LE(end+16);
 const entries=[];
 for(let n=0;n<count;n+=1){
  if(bytes.readUInt32LE(pointer)!==0x02014b50)throw Error('Corrupt ZIP central directory');
  const method=bytes.readUInt16LE(pointer+10);
  if(method!==0&&method!==8)throw Error(`ZIP entry uses unsupported compression method ${method}`);
  const crc=bytes.readUInt32LE(pointer+16);
  const compressedSize=bytes.readUInt32LE(pointer+20);
  const size=bytes.readUInt32LE(pointer+24);
  const nameLength=bytes.readUInt16LE(pointer+28);
  const extraLength=bytes.readUInt16LE(pointer+30);
  const commentLength=bytes.readUInt16LE(pointer+32);
  const localOffset=bytes.readUInt32LE(pointer+42);
  const name=bytes.subarray(pointer+46,pointer+46+nameLength).toString('utf8');
  if(bytes.readUInt32LE(localOffset)!==0x04034b50)throw Error('Corrupt ZIP local header');
  const localMethod=bytes.readUInt16LE(localOffset+8);
  if(localMethod!==method)throw Error(`ZIP local header method ${localMethod} disagrees with the central directory for ${name}`);
  const localNameLength=bytes.readUInt16LE(localOffset+26);
  const localExtraLength=bytes.readUInt16LE(localOffset+28);
  const start=localOffset+30+localNameLength+localExtraLength;
  const stored=bytes.subarray(start,start+compressedSize);
  if(stored.length!==compressedSize)throw Error('Truncated ZIP entry data');
  let data=stored;
  if(method===8){
   data=inflateRawSync(stored);
   if(data.length!==size)throw Error(`ZIP entry length mismatch for ${name}`);
  }
  if(crc32(data)!==crc)throw Error(`ZIP CRC mismatch for ${name}`);
  entries.push({path:normalizeEntryPath(name),bytes:Buffer.from(data),crc});
  pointer+=46+nameLength+extraLength+commentLength;
 }
 return entries;
}

// Build the full distribution from an explicit file map. Pure and deterministic:
// the same inputs always yield the same archive bytes, manifest and sums.
export function buildDistribution({files,version,revision,product=PRODUCT}){
 if(!/^[a-z][a-z0-9.-]*$/.test(product))throw Error('Invalid product name');
 if(typeof version!=='string'||!version.length)throw Error('Version required');
 if(!/^[a-f0-9]{7,40}$/.test(revision))throw Error('Revision must be a git hash');
 const normalized=new Map();
 for(const [path,bytes]of Object.entries(files)){
  const entry=normalizeEntryPath(path);
  if(normalized.has(entry))throw Error(`Duplicate entry after normalisation: ${entry}`);
  normalized.set(entry,Buffer.from(bytes));
 }
 const records=[...normalized.keys()].sort().map(path=>{
  const bytes=normalized.get(path);
  return {path,bytes:bytes.length,sha256:sha256(bytes)};
 });
 const treeLines=records.map(record=>`${record.path} ${record.sha256} ${record.bytes}\n`).join('');
 const treeSha256=sha256(Buffer.from(treeLines,'utf8'));
 const zip=buildZip([...normalized].map(([path,bytes])=>({path,bytes})));
 const archiveSha256=sha256(zip);
 const archiveBytes=zip.length;
 const manifest={
  schema:1,
  product,
  version,
  channel:'source-distribution',
  revision,
  fileCount:records.length,
  totalBytes:records.reduce((total,record)=>total+record.bytes,0),
  compression:'deflate (ZIP method 8) at a fixed level; an entry whose deflated form is not smaller is stored (method 0)',
  deflateLevel:ZIP_DEFLATE_LEVEL,
  treeSha256,
  archiveBytes,
  archiveSha256,
  signing:'NOT_SIGNED',
  qualification:'NOT_RUN',
  offlineInstallable:false,
  installRequirement:'SOURCE DISTRIBUTION ONLY: the archive excludes node_modules, so the '
   +'packaged app cannot run straight from this zip. `npm ci` against the pinned lockfile '
   +'(network access to the registry) is required first, because studio/app.mjs loads '
   +'../node_modules/babylonjs/babylon.js. This artifact is not an offline-installable bundle '
   +'and makes no installation claim.',
  note:'Deterministic source distribution of the tracked tree. Reproducible for the same revision; not a signed release, not an offline-installable bundle and not a platform qualification.',
  files:records,
 };
 const manifestText=JSON.stringify(manifest,null,2)+'\n';
 const sums=[`${archiveSha256}  ${product}-${version}-${revision.slice(0,12)}-source.zip`,
  `${sha256(Buffer.from(manifestText,'utf8'))}  ${product}-${version}-${revision.slice(0,12)}-source.manifest.json`].join('\n')+'\n';
 return {zip,manifestText,sums,manifest,archiveSha256};
}

// Re-verify a built distribution: archive digest against the manifest, every
// entry digest against the manifest, and the manifest tree hash recomputed.
export function verifyDistribution({zip,manifestText}){
 const manifest=JSON.parse(manifestText);
 const archiveSha=sha256(zip);
 if(archiveSha!==manifest.archiveSha256)throw Error('Archive digest does not match the manifest');
 // Manifests written before the deflate change carry no archiveBytes field; when the
 // field is present the archive length must agree with it, so a manifest cannot
 // misreport the size of the bytes it describes.
 if(manifest.archiveBytes!==undefined&&manifest.archiveBytes!==zip.length)
  throw Error(`Archive length ${zip.length} does not match manifest archiveBytes ${manifest.archiveBytes}`);
 const entries=readZip(zip);
 if(entries.length!==manifest.fileCount)throw Error(`Entry count ${entries.length} does not match manifest ${manifest.fileCount}`);
 const byPath=new Map(manifest.files.map(record=>[record.path,record]));
 const seen=new Set();
 for(const entry of entries){
  const record=byPath.get(entry.path);
  if(!record)throw Error(`Archive entry missing from the manifest: ${entry.path}`);
  if(seen.has(entry.path))throw Error(`Duplicate archive entry: ${entry.path}`);
  seen.add(entry.path);
  const digest=sha256(entry.bytes);
  if(digest!==record.sha256||entry.bytes.length!==record.bytes)throw Error(`Entry digest mismatch: ${entry.path}`);
 }
 if(seen.size!==byPath.size)throw Error('Manifest lists entries missing from the archive');
 const treeLines=[...byPath.values()].sort((a,b)=>Buffer.compare(Buffer.from(a.path),Buffer.from(b.path)))
  .map(record=>`${record.path} ${record.sha256} ${record.bytes}\n`).join('');
 if(sha256(Buffer.from(treeLines,'utf8'))!==manifest.treeSha256)throw Error('Manifest tree hash mismatch');
 return {files:entries.length,treeSha256:manifest.treeSha256,archiveSha256:archiveSha};
}

function artifactBase(manifest){
 return `${manifest.product}-${manifest.version}-${manifest.revision.slice(0,12)}-source`;
}

function writeArtifacts(outDir,built){
 const base=artifactBase(built.manifest);
 mkdirSync(outDir,{recursive:true});
 writeFileSync(join(outDir,`${base}.zip`),built.zip);
 writeFileSync(join(outDir,`${base}.manifest.json`),built.manifestText);
 writeFileSync(join(outDir,`${base}.SHA256SUMS.txt`),built.sums);
 return {zip:join(outDir,`${base}.zip`),manifest:join(outDir,`${base}.manifest.json`),sums:join(outDir,`${base}.SHA256SUMS.txt`)};
}

export function packageRepository(root=ROOT,outDir=join(root,'dist')){
 const packageManifest=JSON.parse(readFileSync(join(root,'package.json'),'utf8'));
 const revision=spawnSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'});
 if(revision.status!==0)throw Error('git rev-parse HEAD failed; refusing to package without a revision');
 const files=collectTrackedFiles(root);
 if(!files.length)throw Error('No tracked files to package');
 const payloads=files.map(path=>[path,readFileSync(join(root,path))]);
 const built=buildDistribution({files:Object.fromEntries(payloads),version:packageManifest.version,revision:revision.stdout.trim()});
 return {built,paths:writeArtifacts(outDir,built)};
}

// Every source distribution in a directory, named by the identity its file name
// asserts. The product name is matched literally (escaped) so a caller-supplied
// product cannot widen the pattern. Sorted by base so the reported candidate set
// is stable across hosts.
export function listDistributions(outDir,{product=PRODUCT}={}){
 let names;
 try{names=readdirSync(outDir,{encoding:'utf8'})}
 catch(error){throw Error(`Cannot read the distribution directory ${outDir}: ${error.message}`)}
 const pattern=new RegExp(`^${product.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')}-(.+)-([0-9a-f]{12})-source\\.zip$`);
 const found=[];
 for(const name of names){
  const match=pattern.exec(name);
  if(!match)continue;
  found.push({base:name.slice(0,-'.zip'.length),version:match[1],revision12:match[2]});
 }
 return found.sort((a,b)=>a.base<b.base?-1:a.base>b.base?1:0);
}

export function verifyArtifact(outDir=join(ROOT,'dist'),{revision,version,product=PRODUCT,root=ROOT}={}){
 // Resolve the identity to verify. The default is the checked-out revision and
 // the declared version, both read from the repository rather than from the
 // directory contents: the artifact set is evidence to match, never the source
 // of the selection.
 if(!revision){
  const head=spawnSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'});
  if(head.status!==0)throw Error('Cannot read git HEAD; pass --rev explicitly instead of guessing an artifact');
  revision=head.stdout.trim();
 }
 if(!/^[a-f0-9]{7,40}$/.test(revision))throw Error(`--rev must be a full or abbreviated git hash, got ${JSON.stringify(revision)}`);
 const revision12=revision.slice(0,12);
 const candidates=listDistributions(outDir,{product});
 const byRevision=candidates.filter(candidate=>candidate.revision12===revision12);
 if(!byRevision.length)throw Error(`No ${product} source distribution for revision ${revision12} in ${outDir}. `
  +(candidates.length?`Present candidates: ${candidates.map(candidate=>candidate.base).join(', ')}.`:'The directory holds no source distribution.')
  +' Build it with: node tools/w3-delivery-package.mjs --out <dir>');
 let chosen;
 if(version!==undefined){
  // An explicitly requested version must select exactly one artifact.
  const exact=byRevision.filter(candidate=>candidate.version===version);
  if(exact.length!==1)throw Error(`Expected exactly one ${product} distribution for revision ${revision12} at version ${JSON.stringify(version)} in ${outDir}, found ${exact.length}: `
   +`${byRevision.map(candidate=>candidate.base).join(', ')}.`);
  chosen=exact[0];
 }else{
  // Without an explicit version the revision must identify one artifact on its
  // own. Several is ambiguity, and the repository's own version string is not
  // allowed to break that tie: that is name-order guessing wearing a costume.
  if(byRevision.length>1)throw Error(`Ambiguous source distribution: ${byRevision.length} artifacts in ${outDir} claim revision ${revision12} `
   +`(${byRevision.map(candidate=>candidate.base).join(', ')}). Pass --version to select one; refusing to choose by name order.`);
  chosen=byRevision[0];
  const declared=JSON.parse(readFileSync(join(root,'package.json'),'utf8')).version;
  if(chosen.version!==declared)throw Error(`The only distribution for revision ${revision12} declares version ${JSON.stringify(chosen.version)} `
   +`while the repository declares ${JSON.stringify(declared)}: ${chosen.base}. Pass --version to verify it deliberately.`);
 }
 const zipPath=join(outDir,`${chosen.base}.zip`);
 const manifestPath=join(outDir,`${chosen.base}.manifest.json`);
 const sumsPath=join(outDir,`${chosen.base}.SHA256SUMS.txt`);
 for(const [kind,path]of [['archive',zipPath],['manifest',manifestPath],['sums',sumsPath]]){
  if(!existsSync(path))throw Error(`Distribution ${kind} is missing for ${chosen.base}: expected ${path}`);
 }
 const zip=readFileSync(zipPath);
 const manifestText=readFileSync(manifestPath,'utf8');
 // The file name is only a label. The manifest must carry the same identity, and
 // the archive digest the sums record must be the archive actually on disk.
 const pinned=JSON.parse(manifestText);
 if(pinned.product!==product)throw Error(`Manifest product ${JSON.stringify(pinned.product)} is not ${product} for ${chosen.base}`);
 if(pinned.version!==chosen.version)throw Error(`Manifest version ${JSON.stringify(pinned.version)} does not match the selected version ${JSON.stringify(chosen.version)} for ${chosen.base}`);
 if(!pinned.revision||!pinned.revision.startsWith(revision12))
  throw Error(`Manifest revision ${JSON.stringify(pinned.revision)} does not match the selected revision ${revision} for ${chosen.base}`);
 if(revision.length===40&&pinned.revision!==revision)
  throw Error(`Manifest revision ${pinned.revision} is not the selected revision ${revision}`);
 const result=verifyDistribution({zip,manifestText});
 const sums=readFileSync(sumsPath,'utf8');
 const expected=`${result.archiveSha256}  ${chosen.base}.zip`;
 if(!sums.split('\n').includes(expected))throw Error('SHA256SUMS does not cover this archive');
 // The verification output restates the artifact's own install declaration, so a
 // green verify can never be read as "this zip runs offline".
 return {base:chosen.base,revision:pinned.revision,version:pinned.version,
  offlineInstallable:pinned.offlineInstallable,installRequirement:pinned.installRequirement,
  ...result};
}

if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
 const {values:options}=parseArgs({options:{out:{type:'string'},verify:{type:'boolean'},rev:{type:'string'},version:{type:'string'}},strict:true});
 try{
  if(options.verify){
   console.log(JSON.stringify(verifyArtifact(options.out?resolve(options.out):undefined,
    {revision:options.rev,version:options.version}),null,2));
  }else{
   if(options.rev||options.version)throw Error('--rev and --version apply to --verify only');
   const {built,paths}=packageRepository(ROOT,options.out?resolve(options.out):undefined);
   console.log(JSON.stringify({archive:paths.zip,manifest:paths.manifest,sums:paths.sums,
    files:built.manifest.fileCount,totalBytes:built.manifest.totalBytes,
    offlineInstallable:built.manifest.offlineInstallable,
    archiveSha256:built.archiveSha256,treeSha256:built.manifest.treeSha256},null,2));
  }
 }catch(error){
  console.error(`w3-delivery-package: ${error.message}`);
  process.exitCode=1;
 }
}