/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// PRD-281: the candidate launch script must state the recorded blocker instead of
// dying as a bare command-not-found. These tests pin the probe order, the content of
// the refusal, and that a real invocation from this checkout exits non-zero with that
// refusal. No Electron runtime is installed or downloaded here; the launch path is
// exercised against an injected probe and a recording spawner only.
import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {join,resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {probeElectron,blockerReport,main} from '../tools/desktop-candidate-preflight.mjs';

const ROOT=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const TOOL=join(ROOT,'tools','desktop-candidate-preflight.mjs');
const candidate=JSON.parse(readFileSync(join(ROOT,'package.json'),'utf8')).desktopCandidate;
/* Nothing exists, nothing is on PATH — the clean-clone state this repo is in. */
const none={env:{},platform:'linux',exists:()=>false,which:()=>null};

test('the probe reports the recorded candidate posture from package.json, not from prose',()=>{
 const probe=probeElectron(none);
 assert.equal(probe.available,false);
 assert.equal(probe.source,null);
 assert.equal(probe.candidate.status,'candidate-only');
 assert.equal(probe.candidate.runtimeAdmitted,false);
 assert.equal(probe.candidate.launchableFromCleanClone,false);
 assert.equal(probe.candidate.qualification,'NOT_QUALIFIED');
 assert.ok(probe.candidate.blocker&&probe.candidate.reason,'the manifest must carry the blocker and the reason');
 assert.equal(candidate.scripts.includes('start:desktop-candidate'),true);
});

test('the probe walks operator override, then node_modules, then PATH, and stops at the first hit',()=>{
 const probe=probeElectron(none);
 assert.deepEqual(probe.steps.map(step=>step.source),[
  'node_modules (requires the runtime to be admitted first)','PATH lookup for "electron"']);
 const override=probeElectron({env:{ZARC_ELECTRON_PATH:'/opt/reviewed/electron'},exists:(p)=>p==='/opt/reviewed/electron',which:()=>null});
 assert.equal(override.available,true);
 assert.equal(override.source,'ZARC_ELECTRON_PATH');
 assert.equal(override.executable,'/opt/reviewed/electron');
 // An override that names nothing is refused rather than silently skipped.
 const stale=probeElectron({env:{ZARC_ELECTRON_PATH:'/opt/gone/electron'},exists:()=>false,which:()=>null});
 assert.equal(stale.available,false);
 assert.equal(stale.steps[0].source,'ZARC_ELECTRON_PATH');
 assert.equal(stale.steps[0].found,false);
 const posix=(wanted)=>(p)=>p.split(/[\\/]/).slice(-wanted.split('/').length).join('/')===wanted;
 const installed=probeElectron({env:{},platform:'linux',exists:posix('node_modules/electron'),which:()=>null});
 assert.equal(installed.available,true);
 assert.equal(installed.source,'node_modules');
 const global=probeElectron({env:{},platform:'linux',exists:()=>false,which:()=>'/usr/local/bin/electron'});
 assert.equal(global.available,true);
 assert.equal(global.source,'PATH');
 assert.equal(global.executable,'/usr/local/bin/electron');
});

test('the refusal prints the blocker, the probe order, and the paths that do work',()=>{
 const report=blockerReport(probeElectron(none));
 for(const token of [candidate.blocker,candidate.reason,'start:desktop-candidate',
  'npm start','npm run start:workspace','ZARC_ELECTRON_PATH','NOT_QUALIFIED','NOT RUN',
  'tests/native-shell-lifecycle.test.mjs','Nothing was launched'])
  assert.ok(report.includes(token),`the refusal must name: ${token}`);
 assert.match(report,/Probed, in order/, 'the refusal must show what it looked for');
 assert.match(report,/runtimeAdmitted: false/);
 // It must not pretend a launch happened, and must not offer to fetch a runtime.
 assert.doesNotMatch(report,/npm (install|i) electron|installed Electron|launch complete/i);
});

test('main exits 1 with the blocker when no runtime is present, and never spawns',()=>{
 const lines=[];let spawned=0;
 const status=main({argv:[],env:{},log:{log:(line)=>lines.push(line)},
  probe:()=>probeElectron(none),spawn:()=>{spawned+=1;return {status:0};}});
 assert.equal(status,1,'the preflight must fail closed when the runtime is absent');
 assert.equal(spawned,0,'no process may be spawned without a runtime');
 assert.match(lines.join('\n'),/cannot launch: no Electron runtime is available/);
});

test('main launches the shell with the repository root when a runtime is found, and passes arguments through',()=>{
 const lines=[];const calls=[];
 const status=main({argv:['--','--choose-workspace'],env:{},log:{log:(line)=>lines.push(line)},
  probe:()=>({available:true,source:'ZARC_ELECTRON_PATH',executable:'/opt/reviewed/electron',appArgument:ROOT,steps:[],candidate:{}}),
  spawn:(command,args)=>{calls.push({command,args});return {status:7};}});
 assert.deepEqual(calls,[{command:'/opt/reviewed/electron',args:[ROOT,'--choose-workspace']}],
  'the runtime must be launched with the checkout root as the app argument, as `electron .` did');
 assert.equal(status,7,'the child exit status is the script exit status');
 assert.equal(lines.length,0,'a successful launch prints no refusal');
});

test('main reports a spawn failure and an unknown status instead of claiming success',()=>{
 const lines=[];
 const errored=main({argv:[],env:{},log:{log:(line)=>lines.push(line)},
  probe:()=>({available:true,executable:'/opt/reviewed/electron',appArgument:ROOT,steps:[],candidate:{}}),
  spawn:()=>({error:Error('ENOENT: no such file or directory')})});
 assert.equal(errored,127,'a spawn with no status must not report success');
 assert.match(lines.join('\n'),/launch failed: ENOENT/);
 const killed=main({argv:[],env:{},log:{log:(line)=>lines.push(line)},
  probe:()=>({available:true,executable:'/opt/reviewed/electron',appArgument:ROOT,steps:[],candidate:{}}),
  spawn:()=>({signal:'SIGKILL'})});
 assert.notEqual(killed,0,'a signal-killed shell must never report success');
 assert.equal(killed,127,'a child with no exit status is an unknown outcome, not a pass');
 assert.match(lines.join('\n'),/exited on signal SIGKILL/);
});

test('--help explains the probe and does not launch anything',()=>{
 const lines=[];let spawned=0;
 const status=main({argv:['--help'],env:{},log:{log:(line)=>lines.push(line)},
  probe:()=>{throw Error('help must not probe');},spawn:()=>{spawned+=1;return {status:0};}});
 assert.equal(status,0);
 assert.equal(spawned,0);
 assert.match(lines.join('\n'),/ZARC_ELECTRON_PATH/);
 assert.match(lines.join('\n'),/Never installs or admits a runtime/);
});

test('invoking the preflight from this checkout fails closed with the recorded blocker',()=>{
 const run=spawnSync(process.execPath,[TOOL],{
  encoding:'utf8',
  env:{...process.env,ZARC_ELECTRON_PATH:'',PATH:''},
 });
 assert.equal(run.status,1,`expected a non-zero preflight, got ${run.status}: ${run.stdout}${run.stderr}`);
 const out=run.stdout+run.stderr;
 assert.ok(out.includes(candidate.blocker),'the printed blocker must be the package.json blocker');
 assert.match(out,/Cannot start|cannot launch|NOT_QUALIFIED/);
 assert.ok(!/launch complete|shell started/i.test(out),'the refusal must not claim a launch');
});
