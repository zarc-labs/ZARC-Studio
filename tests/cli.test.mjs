import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtempSync,writeFileSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {MAX_PROJECT_BYTES,parseProject} from '../lab/project.mjs';

const cli=fileURLToPath(new URL('../cli/main.mjs',import.meta.url));
const call=(...args)=>spawnSync(process.execPath,[cli,...args],{encoding:'utf8',timeout:15000});
const createArgs=['project','create','--name','Fleet CLI','--kind','EV','--architecture','zonal'];

test('CLI help is discoverable and unknown commands fail with a diagnostic',()=>{
  const help=call('--help');
  assert.equal(help.status,0,help.stderr);
  assert.match(help.stdout,/project create/);
  assert.match(help.stdout,/project validate/);
  const unknown=call('unknown');
  assert.equal(unknown.status,1);
  assert.equal(unknown.stdout,'');
  assert.match(unknown.stderr,/Unknown command/);
});

test('project creation reuses the admitted model and is reproducible',()=>{
  const first=call(...createArgs),second=call(...createArgs);
  assert.equal(first.status,0,first.stderr);
  assert.equal(second.status,0,second.stderr);
  assert.equal(first.stdout,second.stdout);
  const project=parseProject(first.stdout);
  assert.equal(project.name,'Fleet CLI');
  assert.equal(project.kind,'EV');
  assert.equal(project.architecture,'zonal');
});

test('invalid or ambiguous options are rejected without a project result',()=>{
  for (const args of [
    ['project','create','--name','Missing'],
    [...createArgs,'--name','Duplicate'],
    [...createArgs,'--extra','Unknown'],
    ['project','create','--name','Bad','--kind','Unknown','--architecture','zonal'],
  ]) {
    const result=call(...args);
    assert.equal(result.status,1,result.stderr);
    assert.equal(result.stdout,'');
    assert.match(result.stderr,/studio:/);
  }
});

test('validation reads a portable project without mutating its bytes',()=>{
  const dir=mkdtempSync(join(tmpdir(),'studio-cli-'));
  try {
    const created=call(...createArgs);
    assert.equal(created.status,0,created.stderr);
    const file=join(dir,'project.json');
    writeFileSync(file,created.stdout);
    const result=call('project','validate',file);
    assert.equal(result.status,0,result.stderr);
    assert.deepEqual(JSON.parse(result.stdout),{valid:true,version:1,name:'Fleet CLI',kind:'EV',architecture:'zonal',scope:'LOCAL CONFIGURATION ONLY'});
    assert.equal(readFileSync(file,'utf8'),created.stdout);
  } finally {rmSync(dir,{recursive:true,force:true});}
});

test('validation refuses invalid JSON, encoding, oversized and missing files',()=>{
  const dir=mkdtempSync(join(tmpdir(),'studio-cli-'));
  try {
    const file=join(dir,'bad.json');
    for (const [bytes,pattern] of [
      ['{bad',/Malformed project JSON/],
      [Buffer.from([0xff]),/utf-8/i],
      [Buffer.alloc(MAX_PROJECT_BYTES+1,0x20),/2,000,000-byte/],
    ]) {
      writeFileSync(file,bytes);
      const result=call('project','validate',file);
      assert.equal(result.status,1,result.stderr);
      assert.equal(result.stdout,'');
      assert.match(result.stderr,pattern);
    }
    const missing=call('project','validate',join(dir,'missing.json'));
    assert.equal(missing.status,1);
    assert.match(missing.stderr,/ENOENT/);
  } finally {rmSync(dir,{recursive:true,force:true});}
});
