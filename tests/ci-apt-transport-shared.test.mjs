/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// Shared bounded-apt gate. Every Studio CI leg that installs host packages called bare
// `sudo apt-get`, which sets no Acquire::http::Timeout, no per-attempt wall and no cumulative
// deadline: a runner whose mirror list stalls neither fails nor succeeds, it waits for the
// job's own bound to cancel it, and the leg's verdict is lost with it. The same shape was
// measured in the sibling ZARC repository at consolidated run 52682245390, where one index
// fetch printed nothing for 19m49s against a 20-minute job bound while the eleven legs that ran
// the identical step took 17-33 s. The transport now lives once in tools/ci-apt-run.sh, so it
// cannot quietly be bounded in one workflow and unbounded in another - the same repair class as
// tools/ci-provision-firmware-stack.sh and tools/ci-checkout-zarc-revision.sh.
//
// Nothing here makes a check less strict: a leg that still cannot install its packages fails,
// and it fails with the last attempt's output and the reason printed rather than swallowed.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync,readdirSync,mkdtempSync,mkdirSync,writeFileSync,chmodSync,rmSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

const repoRoot=fileURLToPath(new URL('..',import.meta.url));
const workflowDir=join(repoRoot,'.github','workflows');
const wrapper=join(repoRoot,'tools','ci-apt-run.sh');
// Each workflow that provisions host packages, and the package sets they must keep.
const CALLERS={
 'actual-native-workspace.yml':['install -y clangd gdb'],
 'linked-unit-campaign.yml':['install -y --no-install-recommends clang lld poppler-utils'],
 'native-grant.yml':['install -y --no-install-recommends bubblewrap apparmor-profiles apparmor-utils qemu-system-arm'],
 'runtime-bridge.yml':['install -y --no-install-recommends clang lld qemu-system-arm qemu-system-misc',
                      'install -y --no-install-recommends bubblewrap apparmor-profiles apparmor-utils qemu-system-arm'],
 'runtime-lockstep.yml':['install -y --no-install-recommends bubblewrap apparmor-profiles apparmor-utils qemu-system-arm'],
 'zarc-browser-cutover.yml':['install -y --no-install-recommends poppler-utils'],
};
// The bare forms this change replaced, kept here as the positive control: if the detector below
// cannot fire on them, an empty result would be a failed read rather than a clean tree.
const BARE_FORMS=[
 '          sudo apt-get update\n',
 '          sudo apt-get install -y clangd gdb\n',
];

const workflowFiles=()=>readdirSync(workflowDir).filter(name=>/\.ya?ml$/.test(name)).sort();
const bareHits=source=>source.split('\n').filter(line=>{
 const trimmed=line.trim();
 if(trimmed.startsWith('#')||trimmed.startsWith('name:')) return false;
 return /\bapt-get\s+(update|install)\b/.test(trimmed);
});

test('the detector fires on the bare forms it exists to refuse',()=>{
 for(const form of BARE_FORMS){
  assert.equal(bareHits(form).length,1,'the bare-apt detector is inert on '+JSON.stringify(form));
 }
 assert.equal(bareHits('          bash "$GITHUB_WORKSPACE/tools/ci-apt-run.sh" install -y jq\n').length,0,
  'a wrapper call must not be reported as bare apt');
});

test('no workflow calls apt-get without the bounded wrapper',()=>{
 const found=[];
 let routed=0;
 for(const name of workflowFiles()){
  const source=readFileSync(join(workflowDir,name),'utf8');
  for(const hit of bareHits(source)) found.push(name+': '+hit.trim().slice(0,90));
  routed+=(source.match(/tools\/ci-apt-run\.sh"?\s+(update|install)\b/g)||[]).length;
 }
 assert.deepEqual(found,[],'these steps call apt-get without the bounded wrapper');
 assert.ok(routed>=11,'expected at least the eleven routed call sites, saw '+routed);
 // The same class across the shared shell surface, not only the workflows: a recipe that
 // reinstalls bare apt inside tools/ would be invisible to the scan above.
 for(const name of readdirSync(join(repoRoot,'tools')).filter(n=>n.endsWith('.sh')).sort()){
  if(name==='ci-apt-run.sh') continue;
  const source=readFileSync(join(repoRoot,'tools',name),'utf8');
  assert.deepEqual(bareHits(source),[],'tools/'+name+' calls apt-get without the bounded wrapper');
 }
});

test('every named caller keeps its package set and reaches the wrapper',()=>{
 for(const [name,packages] of Object.entries(CALLERS)){
  const source=readFileSync(join(workflowDir,name),'utf8');
  assert.ok(/tools\/ci-apt-run\.sh/.test(source),name+' no longer routes apt through the wrapper');
  for(const command of packages){
   assert.ok(source.includes('ci-apt-run.sh" '+command),name+' lost the command: '+command);
   assert.ok(!source.includes('sudo apt-get '+command),'a bare copy of '+command+' survived in '+name);
  }
 }
});

test('the wrapper bounds each attempt and the whole step, and refuses to retry answers',()=>{
 assert.ok(existsSync(wrapper),'tools/ci-apt-run.sh is missing');
 const text=readFileSync(wrapper,'utf8');
 assert.match(text,/# SPDX-License-Identifier: Apache-2\.0/,'the wrapper lacks its SPDX header');
 assert.match(text,/set -euxo pipefail/,'the wrapper must fail fast and trace each attempt');
 for(const knob of ['APT_RUN_ATTEMPTS','APT_RUN_RETRY_DELAY','APT_RUN_ATTEMPT_TIMEOUT',
                    'APT_RUN_DEADLINE','APT_RUN_HTTP_TIMEOUT','APT_RUN_HTTP_RETRIES']){
  assert.ok(new RegExp(knob+':-\\d+').test(text),knob+' must keep a numeric default, not an unbounded value');
 }
 assert.match(text,/-o "Acquire::http::Timeout=/,'apt needs an http timeout, not only a wall');
 assert.match(text,/-o "Acquire::https::Timeout=/,'the mirrored indexes are served over https');
 assert.match(text,/-o "Acquire::Retries=/);
 assert.match(text,/timeout --preserve-status --kill-after=10 "\$ceiling"/,
  'each attempt needs its own ceiling inside the cumulative wall');
 assert.ok(text.includes('left=$(( deadline - elapsed ))'),
  'the cumulative wall must shorten the last attempt, not merely be printed');
 // "-" not ":-": an explicitly empty transport means "already root" and must stay empty.
 assert.match(text,/runner="\$\{APT_RUN_TRANSPORT-sudo\}"/,
  '":-" would restore sudo for a root caller and abort a container build');
 assert.ok(text.includes('${prefix[@]+"${prefix[@]}"} apt-get'),
  'an empty quoted word would become argv[0]');
 assert.match(text,/Unable to locate package/,'apt must not retry a definitive answer');
 assert.match(text,/not retried/);
 assert.match(text,/failed after \$attempts attempts/,'the last failure must be reported, not swallowed');
 // No apt-get may escape the wrapper inside the script itself.
 assert.deepEqual(bareHits(text).filter(line=>!/Acquire|echo|grep|usage/i.test(line)),[],
  'the wrapper must be the only place the bare command appears');
});

test('the default wall fits inside the tightest job bound that calls it',()=>{
 const text=readFileSync(wrapper,'utf8');
 const deadline=Number(text.match(/APT_RUN_DEADLINE:-(\d+)/)[1]);
 const attempt=Number(text.match(/APT_RUN_ATTEMPT_TIMEOUT:-(\d+)/)[1]);
 assert.ok(attempt<deadline,'a per-attempt ceiling of '+attempt+' cannot be governed by a '+deadline+'s wall');
 const bounds=[];
 for(const [name] of Object.entries(CALLERS)){
  const source=readFileSync(join(workflowDir,name),'utf8');
  for(const block of source.split(/\n(?= {2}\S)/)){
   if(!block.includes('tools/ci-apt-run.sh')) continue;
   const bound=block.match(/^ {4}timeout-minutes:\s*(\d+)/m);
   if(bound) bounds.push({name,minutes:Number(bound[1])});
  }
 }
 assert.ok(bounds.length>0,'no job declares a bound around a wrapper caller');
 const tightest=Math.min(...bounds.map(row=>row.minutes));
 assert.ok(deadline<=(tightest*60)/2,
  'the '+deadline+'s default apt wall exceeds half of the tightest calling job bound ('+
  tightest+' minutes); raise the bound too, do not just retry');
});

// Behaviour, not text: the three transport outcomes have to be distinguishable in the exit
// status and in how many times apt was actually called. Probed for capability rather than
// platform, because the stubs need a POSIX shell with coreutils timeout and mktemp.
const posixProvisioning=(()=>{
 const probe=spawnSync('bash',['-c','command -v timeout >/dev/null && command -v mktemp >/dev/null && echo ok'],
  {encoding:'utf8'});
 return probe.status===0 && probe.stdout.trim()==='ok';
})();

test('a stalled mirror fails inside its wall, an answer is not retried, a flake recovers',{
 skip: posixProvisioning ? false : 'needs a POSIX shell with coreutils timeout and mktemp',
},()=>{
 const dir=mkdtempSync(join(tmpdir(),'studio-apt-'));
 const bin=join(dir,'bin');
 mkdirSync(bin,{recursive:true});
 const log=join(dir,'calls.log');
 const flag=join(dir,'flaky.flag');
 writeFileSync(join(bin,'apt-get'),[
  '#!/usr/bin/env bash',
  'echo "stub-call $*" >> "'+log+'"',
  'case "${STUB_MODE:-healthy}" in',
  '  stall) sleep 60; echo unreachable; exit 0 ;;',
  '  answer) echo "E: Unable to locate package zarc-nonexistent-test-package"; exit 100 ;;',
  '  flaky)',
  '    if [ ! -f "'+flag+'" ]; then touch "'+flag+'"; echo "Temporary failure resolving archive.ubuntu.com"; exit 100; fi',
  '    echo recovered; exit 0 ;;',
  'esac',
  'exit 0',
  '',
 ].join('\n'),{encoding:'utf8'});
 chmodSync(join(bin,'apt-get'),0o755);
 const base={...process.env,PATH:bin+':'+process.env.PATH,STUB_LOG:log,
  APT_RUN_TRANSPORT:'',APT_RUN_ATTEMPTS:'2',APT_RUN_ATTEMPT_TIMEOUT:'2',
  APT_RUN_DEADLINE:'6',APT_RUN_RETRY_DELAY:'0'};
 const call=mode=>{
  writeFileSync(log,'',{encoding:'utf8'});
  rmSync(flag,{force:true});
  const started=Date.now();
  const run=spawnSync('bash',[wrapper,'install','-y','zarc-nonexistent-test-package'],
   {env:{...base,STUB_MODE:mode},encoding:'utf8'});
  return {rc:run.status,seconds:Math.round((Date.now()-started)/1000),
   calls:readFileSync(log,'utf8').trim().split('\n').filter(Boolean).length,err:run.stderr};
 };
 const stall=call('stall');
 assert.equal(stall.rc,1,'a stalled mirror must fail the step, not the job');
 assert.ok(stall.seconds<=5,'the bounded form ran '+stall.seconds+'s against a 6s wall');
 assert.equal(stall.calls,2,'the stall must be retried up to the cap');
 assert.match(stall.err,/failed after 2 attempts/);

 const answer=call('answer');
 assert.equal(answer.rc,100,'apt exit code must reach the caller intact');
 assert.equal(answer.calls,1,'an unresolvable package name is an answer, not a transport failure');
 assert.match(answer.err,/not retried/);

 const flaky=call('flaky');
 assert.equal(flaky.rc,0,'a transient resolver failure must recover');
 assert.equal(flaky.calls,2,'the retry must actually re-issue the request');
 assert.match(flaky.err,/succeeded on attempt 2/);

 rmSync(dir,{recursive:true,force:true});
});
