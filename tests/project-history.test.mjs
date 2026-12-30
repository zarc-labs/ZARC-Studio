/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {LIMITATIONS,listCommits,resolveRevision,materialiseRegister,runReadOnlyGit,runProjectHistory} from '../cli/project-history.mjs';

const REGISTER='requirements/register.json';
const CONTENT='{"requirements":[{"id":"R-1"}]}';

function fixture(){
 const root=mkdtempSync(join(tmpdir(),'studio-history-'));
 const git=(...args)=>execFileSync('git',['-C',root,...args],{encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
 mkdirSync(join(root,'requirements'),{recursive:true});
 writeFileSync(join(root,'requirements','register.json'),CONTENT);
 git('init','-q','-b','main');
 git('add',REGISTER);
 git('-c','user.name=Studio test','-c','user.email=studio@example.invalid','commit','-qm','fixture register');
 const oid=git('rev-parse','HEAD');
 return {root,git,oid};
}

test('a known revision materialises the exact register bytes with an honest reconstruction basis',()=>{
 const {root,git,oid}=fixture();
 try{
  const result=materialiseRegister(root,'register',oid);
  assert.equal(result.status,'present');
  assert.equal(result.content,CONTENT);
  assert.equal(result.byteLength,Buffer.byteLength(CONTENT,'utf8'));
  assert.equal(result.sha256,createHash('sha256').update(CONTENT,'utf8').digest('hex'));
  assert.equal(result.blobOid,git('rev-parse',oid+':'+REGISTER));
  assert.equal(result.resolvedOid,oid);
  assert.equal(result.register,'register');
  assert.equal(result.path,REGISTER);
  assert.equal(result.scope,'GIT HISTORY RECONSTRUCTION ONLY');
  assert.match(result.reconstructionBasis,/git blob at revision/);
  assert.equal(result.limitations,LIMITATIONS);
 }finally{rmSync(root,{recursive:true,force:true});}
});

/* A blob is an object, so byteLength and sha256 must be measurements OF THE
   OBJECT. Reading it through a decoded string makes them measurements of a
   reconstruction: execFileSync with encoding:'utf8' hands back a JS string, and
   bytes that are not valid UTF-8 decode to U+FFFD, which re-encodes to something
   longer than what git stored. Those two fields sit next to a `blobOid`, which is
   git's own name for the bytes (sha1 over "blob <len>" NUL + raw content), so a
   digest taken after the round-trip is labelled as the blob while describing a
   different sequence. This fixture commits exactly such a blob and uses git
   itself, through `hash-object`, as the independent oracle. */
test('register bytes that are not valid UTF-8 are measured as the blob, not as a re-encoding',()=>{
 const root=mkdtempSync(join(tmpdir(),'studio-history-binary-'));
 const raw=Buffer.concat([
  Buffer.from('{"requirements":[{"id":"R-','utf8'),
  Buffer.from([0xc3,0x28,0xa0,0xff,0xfe,0x00]),
  Buffer.from('"}]}','utf8')
 ]);
 const git=(...args)=>execFileSync('git',['-C',root,...args],{encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
 try{
  mkdirSync(join(root,'requirements'),{recursive:true});
  writeFileSync(join(root,'requirements','register.json'),raw);
  git('init','-q','-b','main');
  git('add',REGISTER);
  git('-c','user.name=Studio test','-c','user.email=studio@example.invalid','commit','-qm','register with ill-formed bytes');
  const oid=git('rev-parse','HEAD');
  const result=materialiseRegister(root,'register',oid);
  assert.equal(result.status,'present');
  // The label has to be git's answer for these bytes, computed by git.
  const realOid=git('hash-object','-t','blob','--',REGISTER);
  assert.match(realOid,/^[a-f0-9]{40}$/);
  assert.equal(result.blobOid,realOid);
  // ...and the stated definition has to agree with it: sha1 of the blob header
  // plus the raw bytes, with the header carrying the BYTE length.
  const header=Buffer.from('blob '+raw.length+'\u0000','utf8');
  assert.equal(createHash('sha1').update(Buffer.concat([header,raw])).digest('hex'),realOid);
  assert.equal(result.byteLength,raw.length);
  assert.equal(result.sha256,createHash('sha256').update(raw).digest('hex'));
  // The distinction this exists for. Without the assertion below the test passes
  // for an implementation that still hashes the round-trip, because a valid-UTF-8
  // register makes both answers identical.
  const roundTrip=Buffer.from(raw.toString('utf8'),'utf8');
  assert.notEqual(roundTrip.length,raw.length,'the fixture no longer separates the bytes from their re-encoding');
  assert.notEqual(result.sha256,createHash('sha256').update(roundTrip,'utf8').digest('hex'));
  assert.notEqual(result.byteLength,roundTrip.length);
  // content stays the printable rendering of the same object.
  assert.equal(result.content,raw.toString('utf8'));
  assert.equal(result.resolvedOid,oid);
 }finally{rmSync(root,{recursive:true,force:true});}
});

test('an absent revision and an absent path are reported absent, never synthesised',()=>{ const {root,oid}=fixture();
 try{
  const missingRevision=resolveRevision(root,'1111111111111111111111111111111111111111');
  assert.equal(missingRevision.status,'absent');
  assert.equal(missingRevision.resolvedOid,undefined);
  assert.equal(missingRevision.limitations,LIMITATIONS);
  // features.json was never committed, so it is absent at the real revision.
  const missingPath=materialiseRegister(root,'features',oid);
  assert.equal(missingPath.status,'absent');
  assert.equal(missingPath.register,'features');
  assert.equal(missingPath.path,'requirements/features.json');
  assert.equal(missingPath.content,undefined);
  assert.equal(missingPath.limitations,LIMITATIONS);
 }finally{rmSync(root,{recursive:true,force:true});}
});

test('list commits touching a path returns the git history for that path',()=>{
 const {root,oid}=fixture();
 try{
  const listed=listCommits(root,REGISTER);
  assert.equal(listed.commitCount,1);
  assert.equal(listed.commits[0].oid,oid);
  assert.equal(listed.path,REGISTER);
  assert.equal(listed.limitations,LIMITATIONS);
 }finally{rmSync(root,{recursive:true,force:true});}
});

// THE mutation guard: this single test turns red if the READ_ONLY_SUBCOMMANDS
// allowlist (or its enforcement) in cli/project-history.mjs is removed or widened.
test('a mutating git subcommand is refused before git is invoked',()=>{
 const {root}=fixture();
 try{
  assert.throws(()=>runReadOnlyGit(root,['checkout','-q','HEAD']),/read-only allowlist/);
  assert.throws(()=>runReadOnlyGit(root,['reset','--hard','HEAD']),/read-only allowlist/);
  assert.throws(()=>runReadOnlyGit(root,['gc','--prune=now']),/read-only allowlist/);
 }finally{rmSync(root,{recursive:true,force:true});}
});

test('absurd revisions and escaping paths are refused',()=>{
 const {root}=fixture();
 try{
  assert.throws(()=>resolveRevision(root,'--help'),/revision/);
  assert.throws(()=>resolveRevision(root,'x'.repeat(200)),/revision/);
  assert.throws(()=>listCommits(root,'../../etc/passwd'),/repository root/);
  assert.throws(()=>listCommits(root,'/etc/passwd'),/repository root/);
  assert.throws(()=>materialiseRegister(root,'../secrets','HEAD'),/admitted set/);
 }finally{rmSync(root,{recursive:true,force:true});}
});

test('standalone CLI entry writes JSON and refuses a bad command without success output',()=>{
 let out='',err='';
 const capture={out:{write:s=>out+=s},err:{write:s=>err+=s}};
 assert.equal(runProjectHistory(['resolve'],capture),1);
 assert.equal(out,'');
 assert.match(err,/Usage/);
});

/* The same entry point must be able to SUCCEED. Each subcommand used to forward
   one argument fewer than the exported reader takes, so every leg died in the
   validators and only the failure branch above was ever observed. The
   assertions below are the reported values, not a re-run of the library. */
test('the standalone entry point reaches each reader with its documented arguments',()=>{
 const {root,oid}=fixture();
 let out='',err='';
 const capture={out:{write:s=>out+=s},err:{write:s=>err+=s}};
 const run=(...args)=>{out='';err='';return runProjectHistory(args,capture);};
 try{
  assert.equal(run('resolve',root,oid),0,`resolve refused: ${err.trim()}`);
  const resolved=JSON.parse(out);
  assert.equal(resolved.status,'present');
  assert.equal(resolved.revision,oid);
  assert.equal(resolved.resolvedOid,oid);
  assert.equal(resolved.limitations,LIMITATIONS);

  assert.equal(run('log',root,REGISTER),0,`log refused: ${err.trim()}`);
  const listed=JSON.parse(out);
  assert.equal(listed.path,REGISTER);
  assert.equal(listed.commitCount,1);
  assert.equal(listed.commits[0].oid,oid);

  assert.equal(run('register',root,'register',oid),0,`register refused: ${err.trim()}`);
  const materialised=JSON.parse(out);
  assert.equal(materialised.status,'present');
  assert.equal(materialised.register,'register');
  assert.equal(materialised.content,CONTENT);
  assert.equal(materialised.sha256,createHash('sha256').update(CONTENT,'utf8').digest('hex'));

  // wrong arity still refuses, and refuses without writing a success document
  assert.equal(run('register',root,'register'),1);
  assert.equal(out,'');
  assert.match(err,/Usage/);
 }finally{rmSync(root,{recursive:true,force:true});}
});
