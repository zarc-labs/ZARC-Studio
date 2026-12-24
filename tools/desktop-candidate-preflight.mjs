/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// DESKTOP CANDIDATE PREFLIGHT (PRD-281).
//
// WHAT THIS REPLACES. `package.json` script `start:desktop-candidate` was the bare
// command `electron .`. On a clean install that is a command-not-found with no
// explanation: `electron` is not an admitted dependency (dependencies are babylonjs
// only, devDependencies are empty and node_modules carries no electron directory),
// so the failure the operator sees is a shell error rather than the recorded
// blocker. The limitation itself was already disclosed honestly — README.md states
// the script "requires an operator-supplied Electron executable" and "cannot start
// from a clean clone", and package.json carries desktopCandidate.launchableFromCleanClone
// = false with its reason and blocker — so this is not a hidden claim. The defect was
// that the script never said any of that at the moment it mattered.
//
// WHAT THIS DOES. It probes for an Electron runtime in the order an operator can
// supply one, and either launches the shell with the repository root as the app
// argument (the behaviour `electron .` had, preserved when a runtime exists) or prints
// the declared blocker and exits non-zero. It never invents a runtime, never installs
// one, and never reports success for a launch that did not happen.
//
// WHAT IT DOES NOT CLAIM. A probe PASS is not an admission of the Electron runtime,
// not qualification of any platform, and not product acceptance: desktopCandidate
// reports status candidate-only, runtimeAdmitted false, qualification NOT_QUALIFIED.
// The module the candidate entry loads (`desktop/native-shell.mjs`) is exercised
// against the stub harness in tests/native-shell-lifecycle.test.mjs; this tool only
// answers "is there a runtime to launch, and if not, why not".
import {existsSync,readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {dirname,join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const ROOT=resolve(dirname(fileURLToPath(import.meta.url)),'..');

/* Every source an operator may supply the runtime through, in probe order. Each
   entry is checked with a caller-supplied environment and existence predicate so the
   probe is testable without a real Electron install. */
export function probeElectron({env=process.env,root=ROOT,platform=process.platform,exists=existsSync,which=lookupOnPath}={}){
 const candidate={};
 try{Object.assign(candidate,JSON.parse(readFileSync(join(root,'package.json'),'utf8')).desktopCandidate??{});}
 catch{candidate.status='unknown';}
 const steps=[];
 const override=env.ZARC_ELECTRON_PATH;
 if(override!==undefined&&override!==''){
  const ok=exists(override);
  steps.push({source:'ZARC_ELECTRON_PATH',path:override,found:ok});
  if(ok)return{available:true,source:'ZARC_ELECTRON_PATH',executable:override,appArgument:root,steps,candidate,argv:[]};
 }
 const local=join(root,'node_modules','.bin',platform==='win32'?'electron.cmd':'electron');
 const localPackage=join(root,'node_modules','electron');
 const localFound=exists(local)||exists(localPackage);
 steps.push({source:'node_modules (requires the runtime to be admitted first)',path:local,found:localFound});
 if(localFound)return{available:true,source:'node_modules',executable:local,appArgument:root,steps,candidate,argv:[]};
 const onPath=which(platform);
 steps.push({source:'PATH lookup for "electron"',path:onPath??null,found:Boolean(onPath)});
 if(onPath)return{available:true,source:'PATH',executable:onPath,appArgument:root,steps,candidate,argv:[]};
 return {available:false,source:null,executable:null,appArgument:root,steps,candidate};
}

function lookupOnPath(platform=process.platform){
 const finder=platform==='win32'?{command:'where',args:['electron']}:{command:'which',args:['electron']};
 const run=spawnSync(finder.command,finder.args,{encoding:'utf8'});
 if(run.status!==0)return null;
 const first=(run.stdout??'').split(/\r?\n/).map(line=>line.trim()).filter(Boolean)[0];
 return first??null;
}

export function blockerReport(probe){
 const candidate=probe.candidate??{};
 const lines=[];
 lines.push('start:desktop-candidate cannot launch: no Electron runtime is available from this checkout.');
 lines.push('');
 lines.push('This is the recorded blocker for the candidate shell, not a transient failure or a missing install step:');
 for(const [key,value]of [['status',candidate.status],['runtime',candidate.runtime],['runtimeAdmitted',candidate.runtimeAdmitted],['launchableFromCleanClone',candidate.launchableFromCleanClone],['qualification',candidate.qualification]])
  lines.push(`  ${key}: ${typeof value==='string'?value:JSON.stringify(value)}`);
 if(candidate.blocker)lines.push(`  blocker: ${candidate.blocker}`);
 if(candidate.reason)lines.push(`  reason: ${candidate.reason}`);
 lines.push('');
 lines.push('Probed, in order (none supplied an executable):');
 for(const step of probe.steps??[])lines.push(`  - ${step.source}: ${step.found?'FOUND':'absent'} (${step.path??'n/a'})`);
 lines.push('');
 lines.push('What you can do:');
 lines.push('  1. Run the product entry instead, which needs no Electron: `npm start`, then open the served loopback workspace; or the trusted loopback host with `npm run start:workspace`.');
 lines.push('  2. Supply an operator-reviewed Electron runtime and point the probe at it: ZARC_ELECTRON_PATH=/path/to/electron npm run start:desktop-candidate. The runtime must come from your own review; this tool will not install, download or admit one.');
 lines.push('  3. Exercise the shell module without a runtime against the stub harness: `node --test tests/native-shell-lifecycle.test.mjs`.');
 lines.push('');
 lines.push('Nothing was launched. The candidate shell is NOT_QUALIFIED and product acceptance is NOT RUN.');
 return lines.join('\n');
}

export function main({argv=process.argv.slice(2),env=process.env,spawn=spawnSync,log=console,probe=probeElectron}= {}){
 if(argv.includes('--help')||argv.includes('-h')){
  log.log('Usage: node tools/desktop-candidate-preflight.mjs [-- <args passed to the shell>]\n'+
   'Probes for an Electron runtime (ZARC_ELECTRON_PATH, then node_modules, then PATH), launches\n'+
   'desktop/native-shell.mjs with the repository root as the app argument when one is found, and\n'+
   'otherwise prints the declared blocker and exits 1. Never installs or admits a runtime.');
  return 0;
 }
 const probed=probe({env});
 const passthrough=argv.filter((value,index)=>index>argv.indexOf('--'));
 if(!probed.available){
  log.log(blockerReport(probed));
  return 1;
 }
 const run=spawn(probed.executable,[probed.appArgument,...passthrough],{stdio:'inherit'});
 if(run.error)log.log(`launch failed: ${run.error.message}`);
 if(run.signal)log.log(`the shell exited on signal ${run.signal}; no qualification or acceptance is implied.`);
 return typeof run.status==='number'?run.status:127;
}

// Only run when invoked directly, so the probe stays importable by tests.
if(process.argv[1]&&resolve(process.argv[1])===resolve(fileURLToPath(import.meta.url)))
 process.exitCode=main();
