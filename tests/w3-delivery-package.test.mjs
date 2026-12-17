/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// W3-DELIVERY: deterministic packaging, checksum and path-portability regressions.
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve,dirname} from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {
 normalizeEntryPath,crc32,buildZip,readZip,buildDistribution,verifyDistribution,
} from '../tools/w3-delivery-package.mjs';

const ROOT=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const REV='d2e62032a65d893a10f2d5e3d04d0a9f773b13c6';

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

test('packaging the real tracked tree verifies end to end and is deterministic across processes',()=>{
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
   const zip=readFileSync(summary.archive);
   const manifestText=readFileSync(summary.manifest,'utf8');
   const verified=verifyDistribution({zip,manifestText});
   assert.equal(verified.files,summary.files);
   const sums=readFileSync(summary.sums,'utf8');
   assert.ok(sums.includes(`${summary.archiveSha256}  `));
   const check=spawnSync(process.execPath,[script,'--verify','--out',out],{cwd:ROOT,encoding:'utf8'});
   assert.equal(check.status,0,check.stderr);
   const verifiedCli=JSON.parse(check.stdout);
   assert.equal(verifiedCli.archiveSha256,summary.archiveSha256);
   summaries.push(summary);
  }
  assert.equal(summaries[1].archiveSha256,summaries[0].archiveSha256);
  assert.equal(summaries[1].treeSha256,summaries[0].treeSha256);
 }finally{
  for(const out of outputs)rmSync(out,{recursive:true,force:true});
 }
});