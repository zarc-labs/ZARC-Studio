// WS1 demo-environment CLI tests: the headless runner must exit 0 only on an
// overall PASS run, write the deterministic report artifact, regenerate it
// byte-identically, and record honest refusals for sibling demos and the
// Linux-only bridge transport instead of faking a run.
import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {readFileSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {resolve,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {parseArguments} from '../tools/demo-environment.mjs';

const ROOT=fileURLToPath(new URL('../',import.meta.url));
const CLI=join(ROOT,'tools','demo-environment.mjs');

const runCli=(args)=>spawnSync(process.execPath,[CLI,...args],{cwd:ROOT,encoding:'utf8',timeout:120000});

test('argument parsing admits exactly the documented flags',()=>{
 assert.deepEqual(parseArguments([]),{demo:'a',out:null,seed:7,transport:'loopback',help:false});
 assert.equal(parseArguments(['--demo=all']).demo,'all');
 assert.equal(parseArguments(['--seed','42']).seed,42);
 assert.equal(parseArguments(['--transport','bridge']).transport,'bridge');
 assert.throws(()=>parseArguments(['--demo=z']),/Unknown demo/);
 assert.throws(()=>parseArguments(['--transport','wireless']),/Unknown transport/);
 assert.throws(()=>parseArguments(['--seed','nan']),/uint32/);
 assert.throws(()=>parseArguments(['--nope']),/Unknown argument/);
});

test('the full Demo A run exits 0 and writes a 20-leg PASS report',()=>{
 const dir=mkdtempSync(join(tmpdir(),'ws1-demo-a-'));
 try{
  const out=join(dir,'report.json');
  const result=runCli(['--demo=a','--out',out]);
  assert.equal(result.status,0,result.stderr);
  const summary=JSON.parse(result.stdout);
  assert.equal(summary.schema,'zarc-studio.demo-environment-report/1');
  assert.equal(summary.demo,'a');
  assert.equal(summary.overall,'PASS');
  assert.equal(summary.legs,20);
  assert.equal(summary.passed,17);
  assert.equal(summary.partial,3);
  assert.equal(summary.refusals,2);
  assert.equal(summary.seed,7);
  const written=readFileSync(out,'utf8');
  assert.equal(written.endsWith('}\n'),true,'the artifact ends with a newline');
  const report=JSON.parse(written);
  assert.equal(report.acceptance,'NOT RUN');
  assert.equal(report.informationClass,'SIMULATED');
  const digest=createHash('sha256').update(written).digest('hex');
  assert.equal(digest,summary.reportSha256,'the summary hash matches the written artifact bytes');
 }finally{rmSync(dir,{recursive:true,force:true});}
});

test('two CLI runs regenerate the report byte-identically (SHA-256 match)',()=>{
 const dir=mkdtempSync(join(tmpdir(),'ws1-demo-a-det-'));
 try{
  const first=runCli(['--demo=a','--out',join(dir,'r1.json')]);
  const second=runCli(['--demo=a','--out',join(dir,'r2.json')]);
  assert.equal(first.status,0,first.stderr);
  assert.equal(second.status,0,second.stderr);
  const a=JSON.parse(first.stdout),b=JSON.parse(second.stdout);
  assert.equal(a.reportSha256,b.reportSha256,'the written artifact hash is identical across runs');
  assert.equal(readFileSync(join(dir,'r1.json'),'utf8'),readFileSync(join(dir,'r2.json'),'utf8'));
 }finally{rmSync(dir,{recursive:true,force:true});}
});

test('sibling demos record an honest refusal and exit non-zero',()=>{
 for(const demo of ['b','c','d','e']){
  const result=runCli(['--demo='+demo]);
  assert.equal(result.status,1,'demo '+demo+' must not pretend to run');
  const refusal=JSON.parse(result.stdout);
  assert.equal(refusal.overall,'REFUSED');
  assert.equal(refusal.refusals[0].id,'demo-'+demo);
  assert.match(refusal.refusals[0].reason,/owned by workstream WS[234]/);
 }
});

test('the bridge transport is refused with its Linux/CI reason',()=>{
 const result=runCli(['--transport=bridge']);
 assert.equal(result.status,1);
 const refusal=JSON.parse(result.stdout);
 assert.equal(refusal.overall,'REFUSED');
 assert.equal(refusal.refusals[0].id,'transport-bridge');
 assert.match(refusal.refusals[0].reason,/Linux/);
});

test('--demo=all runs A and records the four sibling refusals',()=>{
 const dir=mkdtempSync(join(tmpdir(),'ws1-demo-a-all-'));
 try{
  const result=runCli(['--demo=all','--out',join(dir,'r.json')]);
  assert.equal(result.status,0,result.stderr);
  const summary=JSON.parse(result.stdout);
  assert.equal(summary.overall,'PASS');
  assert.equal(summary.refusals,6,'kernel refusals (2) plus the four sibling-demo refusals are all reported');
 }finally{rmSync(dir,{recursive:true,force:true});}
});

test('--help exits 0 without running the environment',()=>{
 const result=runCli(['--help']);
 assert.equal(result.status,0);
 assert.match(result.stdout,/Usage: node tools\/demo-environment.mjs/);
});