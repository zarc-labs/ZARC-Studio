/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// W3-DELIVERY: deterministic packaging, checksum and path-portability regressions.
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdirSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve,dirname} from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {
 normalizeEntryPath,crc32,buildZip,readZip,buildDistribution,verifyDistribution,
 listDistributions,verifyArtifact,
} from '../tools/w3-delivery-package.mjs';

const ROOT=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const REV='d2e62032a65d893a10f2d5e3d04d0a9f773b13c6';
const PKG_VERSION=JSON.parse(readFileSync(join(ROOT,'package.json'),'utf8')).version;
const HEAD_REV=spawnSync('git',['rev-parse','HEAD'],{cwd:ROOT,encoding:'utf8'}).stdout.trim();

const sampleFiles=()=>({
 'README.md':Buffer.from('# studio\n'),
 'docs/guide.md':Buffer.from('guide\n'),
 'tools/tool.mjs':Buffer.from('export const a=1;\n'),
});

test('normalizeEntryPath converts Windows separators and refuses unsafe names',()=>{
 assert.equal(normalizeEntryPath('docs\\guide.md'),'docs/guide.md');
 assert.equal(normalizeEntryPath('a/b/c.mjs'),'a/b/c.mjs');
 for(const bad of ['','/etc/passwd','C:/windows/x','..','../escape','a/../b','a//b','a/./b','bad\u0000name','dir/']){
  assert.throws(()=>normalizeEntryPath(bad),/Refused|non-empty/,`must refuse ${JSON.stringify(bad)}`);
 }
});

test('crc32 matches the standard check value',()=>{
 assert.equal(crc32(Buffer.from('123456789')).toString(16),'cbf43926');
});

/* Compression regressions (PRD-372). The published source archive was stored
   uncompressed, which made the artifact larger than the tree it carries: measured
   37260180 bytes on the release and 39874650 bytes rebuilt at this revision against
   39491841 content bytes. Entries are now deflated at a fixed level, so the archive
   must be smaller than its content, must still round-trip through readZip, and must
   state its own method in the manifest. An incompressible entry must fall back to
   store rather than inflate the archive. */
test('buildZip deflates compressible entries and the archive is smaller than its content',()=>{
 const text=Buffer.from('repeated source line\n'.repeat(4000),'utf8');
 const zip=buildZip([{path:'big.txt',bytes:text}]);
 assert.ok(zip.length<text.length/4,`deflated archive ${zip.length} should be far below content ${text.length}`);
 assert.equal(zip.readUInt16LE(8),8,'the first local header must declare method 8 (deflate)');
 const [entry]=readZip(zip);
 assert.equal(entry.path,'big.txt');
 assert.ok(entry.bytes.equals(text),'a deflated entry must decompress to the exact original bytes');
});

test('an entry that cannot shrink falls back to store and still round-trips',()=>{
 // Deflate adds a header and an adler trailer, so one byte and zero bytes are the
 // two inputs whose deflated form is provably not smaller. Deterministic, unlike a
 // pseudo-random buffer that a codec could still compress.
 const one=Buffer.from('x');
 const zip=buildZip([{path:'tiny.txt',bytes:one},{path:'empty.txt',bytes:Buffer.alloc(0)}]);
 assert.equal(zip.readUInt16LE(8),0,'an entry that does not shrink must be stored (method 0)');
 const entries=readZip(zip);
 assert.equal(entries.length,2);
 const byPath=new Map(entries.map(entry=>[entry.path,entry.bytes]));
 assert.ok(byPath.get('tiny.txt').equals(one));
 assert.equal(byPath.get('empty.txt').length,0);
});

test('readZip refuses a method it does not implement and a local header that lies',()=>{
 const zip=buildZip([{path:'a.txt',bytes:Buffer.from('a'.repeat(200))}]);
 // Locate the central directory header, whose method field sits at +10 from its signature.
 const central=(()=>{
  for(let i=zip.length-4;i>=0;i-=1)if(zip.readUInt32LE(i)===0x02014b50)return i;
  throw Error('no central directory header found in the built archive');
 })();
 const tampered=Buffer.from(zip);
 tampered.writeUInt16LE(12,central+10); // bzip2 — a method this reader must not silently accept
 assert.throws(()=>readZip(tampered),/unsupported compression method 12/);
 const lying=Buffer.from(zip);
 lying.writeUInt16LE(0,8); // local header claims store while the central directory says deflate
 assert.throws(()=>readZip(lying),/local header method 0 disagrees with the central directory/);
});

test('the manifest states the compression it used and verify cross-checks the archive length',()=>{
 const built=buildDistribution({files:{
  'README.md':Buffer.from('# studio\n'),
  'docs/guide.md':Buffer.from('guide\n'),
  'docs/long.md':Buffer.from('a deterministic source line\n'.repeat(5000)),
 },version:PKG_VERSION,revision:REV});
 assert.match(built.manifest.compression,/deflate \(ZIP method 8\)/);
 assert.equal(built.manifest.deflateLevel,9,'the level must be a fixed constant, not ambient');
 assert.equal(built.manifest.archiveBytes,built.zip.length);
 assert.ok(built.manifest.totalBytes>built.manifest.archiveBytes,
  'a text-dominated tree must archive smaller than its content: '
  +`${built.manifest.archiveBytes} bytes of archive for ${built.manifest.totalBytes} bytes of content`);
 assert.doesNotThrow(()=>verifyDistribution({zip:built.zip,manifestText:built.manifestText}));
 const liar=JSON.parse(built.manifestText);liar.archiveBytes=built.zip.length+1;
 assert.throws(()=>verifyDistribution({zip:built.zip,manifestText:JSON.stringify(liar,null,2)+'\n'}),
  /Archive length .* does not match manifest archiveBytes/);
 // A manifest written before the deflate change carries no archiveBytes field; the
 // verifier must still accept it rather than retroactively failing a published artifact.
 const legacy=JSON.parse(built.manifestText);delete legacy.archiveBytes;
 assert.doesNotThrow(()=>verifyDistribution({zip:built.zip,manifestText:JSON.stringify(legacy,null,2)+'\n'}));
});

test('buildZip round-trips entries and never emits backslash names',()=>{
 const zip=buildZip([
  {path:'z.txt',bytes:Buffer.from('z')},
  {path:'a/b.txt',bytes:Buffer.from('b')},
 ]);
 const entries=readZip(zip);
 assert.deepEqual(entries.map(entry=>entry.path),['a/b.txt','z.txt']);
 assert.equal(entries[0].bytes.toString(),'b');
 assert.equal(entries[1].bytes.toString(),'z');
 for(const entry of entries)assert.ok(!entry.path.includes('\\'));
});

test('buildDistribution is deterministic for identical inputs',()=>{
 const first=buildDistribution({files:sampleFiles(),version:'0.3.0-draft',revision:REV});
 const second=buildDistribution({files:sampleFiles(),version:'0.3.0-draft',revision:REV});
 assert.equal(first.archiveSha256,second.archiveSha256);
 assert.equal(first.manifestText,second.manifestText);
 assert.equal(first.sums,second.sums);
});

test('a different revision changes the manifest and sums but not the file payload',()=>{
 const other=buildDistribution({files:sampleFiles(),version:'0.3.0-draft',revision:'0000000000000000000000000000000000000000'});
 const base=buildDistribution({files:sampleFiles(),version:'0.3.0-draft',revision:REV});
 // The revision is distribution metadata, not file content: identical tracked
 // bytes produce an identical archive, and each manifest pins its own revision.
 assert.equal(other.archiveSha256,base.archiveSha256);
 assert.notEqual(other.manifestText,base.manifestText);
 assert.notEqual(other.sums,base.sums);
 assert.ok(other.manifestText.includes('000000000000'));
 assert.ok(base.manifestText.includes(REV.slice(0,12)));
 assert.equal(other.manifest.revision,'0000000000000000000000000000000000000000');
});

test('buildDistribution refuses bad version and revision',()=>{
 assert.throws(()=>buildDistribution({files:sampleFiles(),version:'',revision:REV}),/Version/);
 assert.throws(()=>buildDistribution({files:sampleFiles(),version:'1.0.0',revision:'not-a-hash'}),/revision/i);
});

test('buildDistribution refuses duplicate entries after separator normalisation',()=>{
 assert.throws(()=>buildDistribution({files:{'a/b.txt':'x','a\\b.txt':'y'},version:'1.0.0',revision:REV}),/Duplicate/);
});

test('verifyDistribution accepts a clean build and rejects tampering',()=>{
 const built=buildDistribution({files:sampleFiles(),version:'0.3.0-draft',revision:REV});
 const result=verifyDistribution({zip:built.zip,manifestText:built.manifestText});
 assert.equal(result.files,3);
 assert.equal(result.treeSha256,built.manifest.treeSha256);

 const tampered=Buffer.from(built.zip);
 // Flip a byte inside the first entry payload region (after the first local header).
 tampered[40]^=0xff;
 assert.throws(()=>verifyDistribution({zip:tampered,manifestText:built.manifestText}),/CRC|digest/i);
});

test('packaging the real tracked tree verifies end to end, is deterministic across processes and states its install requirement',()=>{
 const script=join(ROOT,'tools','w3-delivery-package.mjs');
 const outputs=[];
 const summaries=[];
 try{
  for(let run=0;run<2;run+=1){
   const out=mkdtempSync(join(tmpdir(),'w3-package-'));
   outputs.push(out);
   const result=spawnSync(process.execPath,[script,'--out',out],{cwd:ROOT,encoding:'utf8'});
   assert.equal(result.status,0,result.stderr);
   const summary=JSON.parse(result.stdout);
   assert.ok(summary.files>500);
   // L7 honesty: the source-zip build must say it is not offline-installable.
   assert.equal(summary.offlineInstallable,false,'the source zip must not claim offline installability');
   const zip=readFileSync(summary.archive);
   const manifestText=readFileSync(summary.manifest,'utf8');
   assert.match(manifestText,/"offlineInstallable": false/);
   assert.match(manifestText,/installRequirement/,'the manifest must carry the install requirement with the artifact');
   assert.match(manifestText,/node_modules/,'the manifest must name the node_modules exclusion');
   assert.match(manifestText,/npm ci/,'the manifest must state the npm ci prerequisite for studio/app.mjs');
   const verified=verifyDistribution({zip,manifestText});
   assert.equal(verified.files,summary.files);
   const sums=readFileSync(summary.sums,'utf8');
   assert.ok(sums.includes(`${summary.archiveSha256}  `));
   const check=spawnSync(process.execPath,[script,'--verify','--out',out],{cwd:ROOT,encoding:'utf8'});
   assert.equal(check.status,0,check.stderr);
   const verifiedCli=JSON.parse(check.stdout);
   assert.equal(verifiedCli.archiveSha256,summary.archiveSha256);
   // A green --verify must restate the limitation, so it can never be read as
   // "this zip runs offline".
   assert.equal(verifiedCli.offlineInstallable,false);
   assert.match(verifiedCli.installRequirement,/npm ci/);
   summaries.push(summary);
  }
  assert.equal(summaries[1].archiveSha256,summaries[0].archiveSha256);
  assert.equal(summaries[1].treeSha256,summaries[0].treeSha256);
 }finally{
  for(const out of outputs)rmSync(out,{recursive:true,force:true});
 }
});

/* ---------------- L7: --verify selects exactly, never by name order ---------------- */
// Place a synthetic distribution in a directory under its canonical artifact
// names, mirroring writeArtifacts: identity is asserted through the file names,
// the manifest and the sums record.
function placeDistribution(outDir,{version,revision}){
 const built=buildDistribution({files:sampleFiles(),version,revision});
 const base=`zarc-studio-${version}-${revision.slice(0,12)}-source`;
 mkdirSync(outDir,{recursive:true});
 writeFileSync(join(outDir,`${base}.zip`),built.zip);
 writeFileSync(join(outDir,`${base}.manifest.json`),built.manifestText);
 writeFileSync(join(outDir,`${base}.SHA256SUMS.txt`),built.sums);
 return base;
}

test('listDistributions names every artifact by the version and revision its file name asserts',()=>{
 const out=mkdtempSync(join(tmpdir(),'w3-list-'));
 try{
  const base=placeDistribution(out,{version:'0.3.0-draft',revision:REV});
  const found=listDistributions(out);
  assert.deepEqual(found,[{base,version:'0.3.0-draft',revision12:REV.slice(0,12)}]);
 }finally{rmSync(out,{recursive:true,force:true})}
});

test('verify resolves the artifact bound to HEAD even when another name sorts later',()=>{
 // The bug this pins: taking the lexically last *-source.zip verified whatever
 // unrelated artifact happened to sort after the real one. The decoy below is
 // such an artifact: a different revision whose version sorts higher.
 const out=mkdtempSync(join(tmpdir(),'w3-lex-'));
 try{
  const real=placeDistribution(out,{version:PKG_VERSION,revision:HEAD_REV});
  const decoy=placeDistribution(out,{version:'999.0.0-decoy',revision:REV});
  assert.ok(decoy>real,'the decoy must sort after the HEAD artifact; otherwise this test pins nothing');
  const result=verifyArtifact(out);
  assert.equal(result.base,real,'--verify must resolve the HEAD-bound artifact, not the last name');
  assert.equal(result.revision,HEAD_REV);
  assert.equal(result.version,PKG_VERSION);
 }finally{rmSync(out,{recursive:true,force:true})}
});

test('verify can be bound to an explicit revision and version pair',()=>{
 const out=mkdtempSync(join(tmpdir(),'w3-bind-'));
 try{
  placeDistribution(out,{version:PKG_VERSION,revision:HEAD_REV});
  const other=placeDistribution(out,{version:'0.3.0-draft',revision:REV});
  const result=verifyArtifact(out,{revision:REV,version:'0.3.0-draft'});
  assert.equal(result.base,other);
  assert.equal(result.revision,REV);
  assert.match(result.installRequirement,/npm ci/,'explicit selection must still restate the install requirement');
  assert.throws(()=>verifyArtifact(out,{revision:'0'.repeat(40)}),/No zarc-studio source distribution/);
 }finally{rmSync(out,{recursive:true,force:true})}
});

test('verify refuses to break an ambiguity by name order and demands an explicit version',()=>{
 const out=mkdtempSync(join(tmpdir(),'w3-amb-'));
 try{
  placeDistribution(out,{version:PKG_VERSION,revision:HEAD_REV});
  const second=placeDistribution(out,{version:'999.0.0-sibling',revision:HEAD_REV});
  assert.throws(()=>verifyArtifact(out),/Ambiguous source distribution/);
  assert.equal(verifyArtifact(out,{version:'999.0.0-sibling'}).base,second);
  // A version outside this revision must not be guessed around either.
  assert.throws(()=>verifyArtifact(out,{version:'4.5.6-absent'}),/found 0/);
 }finally{rmSync(out,{recursive:true,force:true})}
});

test('verify rejects tampering and a file name that lies about its manifest',()=>{
 const out=mkdtempSync(join(tmpdir(),'w3-tamper-'));
 try{
  const base=placeDistribution(out,{version:PKG_VERSION,revision:HEAD_REV});
  const zipPath=join(out,`${base}.zip`);
  const zip=readFileSync(zipPath);
  zip[30]^=0xff;
  writeFileSync(zipPath,zip);
  assert.throws(()=>verifyArtifact(out),/Archive digest does not match the manifest/);
 }finally{rmSync(out,{recursive:true,force:true})}
 // A zip named for HEAD whose manifest pins another revision is a mismatch, not
 // a candidate: the file name is a label, the manifest is the identity.
 const liar=mkdtempSync(join(tmpdir(),'w3-liar-'));
 try{
  const built=buildDistribution({files:sampleFiles(),version:PKG_VERSION,revision:REV});
  const base=`zarc-studio-${PKG_VERSION}-${HEAD_REV.slice(0,12)}-source`;
  writeFileSync(join(liar,`${base}.zip`),built.zip);
  writeFileSync(join(liar,`${base}.manifest.json`),built.manifestText);
  writeFileSync(join(liar,`${base}.SHA256SUMS.txt`),built.sums);
  assert.throws(()=>verifyArtifact(liar),/does not match the selected revision/);
 }finally{rmSync(liar,{recursive:true,force:true})}
});