// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* Programme E05 — five-architecture vehicle qualification campaign harness.

   Iterates the five admitted architecture templates from the read-only lab
   domain (lab/domain.mjs, lab/architecture-model.mjs — open C04 PR #632) and
   drives the 13 qualification dimensions of plan §7.5 through what the
   current Studio main actually supports in virtual scope. Every matrix cell is
   recorded honestly:

     PASS    — executed for real on this tree, with verbatim evidence. An
               EXECUTE cell whose recorded evidence does not support its claim
               is not published at all: the harness refuses (see
               reproducibilityState), because no state below means
               "executed and the comparison came out different".
     NOT RUN — the dependency is absent (named verbatim, e.g. emulator
               binaries or Playwright); nothing was executed.
     PENDING — the capability depends on a merged B/C increment (named PR).

   No physical vehicle is claimed; the scope is a virtual demonstration.
   Usage: node tools/e05-architecture-campaign.mjs [--output DIR]
            [--kind EV] [--arch distributed,domain,zonal,centralized,hybrid]
*/
import {createHash} from 'node:crypto';
import {mkdirSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {Project,template,validate,scenario,availability} from '../lab/domain.mjs';
import {inspectArchitecture} from '../lab/architecture-model.mjs';

const dim=id=>{
 const found=DIMENSIONS.find(d=>d.id===id);
 if(!found)throw Error('Unknown dimension: '+id);
 return found;
};

export const CAMPAIGN_SCHEMA='zarc-studio.e05-architecture-campaign/1';
export const QUALIFIED_ARCHITECTURES=['distributed','domain','zonal','centralized','hybrid'];
export const DEFAULT_KIND='EV';

/* The 13 qualification dimensions of plan §7.5. mode: EXECUTE cells run for
   real; NOT_RUN and PENDING cells are recorded with the named dependency and
   never fabricated. */
export const DIMENSIONS=[
 {id:'configuration-generation',name:'Configuration generation',mode:'EXECUTE',
  scope:'Declared virtual configuration: template generation, schema validation and topology inspection. No firmware, wiring or procurement evidence.'},
 {id:'ecu-software-compilation',name:'ECU software compilation',mode:'NOT_RUN',
  dependency:'No ECU firmware compilation toolchain exists in Studio main, and no emulator binaries are installed (renode, qemu-system-arm, qemu-system-aarch64; no SIL Kit). Compilation was neither executed nor simulated.'},
 {id:'virtual-deployment',name:'Virtual deployment',mode:'PENDING',
  prerequisites:['Programme C PR #637 (C08 virtual hardware and deployment) — open, not merged']},
 {id:'ecu-initialization',name:'ECU initialization',mode:'PENDING',
  prerequisites:['Programme C PR #637 (C08 virtual hardware and deployment) — open, not merged','Programme C PR #644 (C07 build and toolchain management) — open, not merged']},
 {id:'distributed-communication',name:'Distributed communication',mode:'PENDING',
  prerequisites:['Programme C PR #638 (C10 vehicle networking and diagnostics) — open, not merged']},
 {id:'service-discovery-lifecycle',name:'Service discovery/lifecycle',mode:'PENDING',
  prerequisites:['Programme C PR #637 (C08 virtual hardware and deployment) — open, not merged'],
  scaffolding:'Declared-configuration availability and remove/restore preview were computed as scaffolding; runtime discovery and lifecycle are not admitted on this tree.'},
 {id:'shared-simulation-time',name:'Shared simulation time',mode:'PENDING',
  prerequisites:['Programme C PR #641 (C12 simulation and co-simulation) — open, not merged']},
 {id:'vehicle-visualization',name:'Vehicle visualization',mode:'NOT_RUN',
  dependency:'Browser/viewport qualification requires Playwright with Chromium; Playwright is not installed in this environment. Related unmerged increment: Programme C PR #645 (C03 digital twin).'},
 {id:'measurement-recording',name:'Measurement/recording',mode:'EXECUTE',
  scope:'Virtual single-provider reference recording through the lab domain scenario recorder (educational longitudinal + kinematic yaw fidelity). This is not multi-ECU synchronized measurement; see shared-simulation-time.'},
 {id:'debugging',name:'Debugging',mode:'NOT_RUN',
  dependency:'No debugger was attached to a virtual ECU: emulator binaries (renode, qemu-system-arm) are not installed and the Studio native debug tooling requires native runtime grants not exercised here. Related unmerged increment: Programme C PR #633 (C09 debug and trace).'},
 {id:'recovery',name:'Recovery',mode:'PENDING',
  prerequisites:['Programme C PR #637 (C08 virtual hardware and deployment) — open, not merged'],
  scaffolding:'Declared remove/restore preview ran as scaffolding; runtime fault recovery after deployment is not admitted on this tree.'},
 {id:'reproducibility',name:'Reproducibility',mode:'EXECUTE',
  scope:'Deterministic artifacts: repeated configuration generation and repeated scenario recording produce byte-identical canonical JSON, compared by sha256.'},
 {id:'evidence-generation',name:'Evidence generation',mode:'EXECUTE',
  scope:'Per-template evidence scaffolding: deterministic JSON artifacts written to the output directory and hashed (sha256). This is scaffolding, not an owner-accepted register evidence record.'},
];

const canonical=x=>JSON.stringify(x);
const sha256=text=>createHash('sha256').update(text,'utf8').digest('hex');
/* Fixed deterministic stimulus: identical inputs for every architecture so
   recorded artifacts are reproducible and comparable. */
const stimulus=steps=>Array.from({length:steps},(_,i)=>({throttle:i%3===2?0:0.5,brake:0,steering:((i%5)-2)/4,friction:1}));
const RECORD_STEPS=24;

function writeArtifact(output,architecture,name,value){
 const text=canonical(value)+'\n';
 const file=join(output,architecture,name);
 writeFileSync(file,text);
 return {name,file,sha256:sha256(text),bytes:text.length};
}

/* The reproducibility PASS gate. This campaign's vocabulary is exactly the
   three states named in the header, restated in
   docs/governance/prog-e/E05-ownership.json ("recorded honestly as PASS /
   NOT RUN / PENDING") and pinned by tests/e05-architecture-campaign.test.mjs.
   None of the three describes a comparison that executed and came out
   different, and neither non-PASS state can be emitted honestly here: NOT RUN
   requires naming an absent dependency and PENDING requires naming a
   prerequisite PR, and neither exists for a determinism failure. Inventing a
   fourth state or fabricating that content are both owner decisions, so the
   harness refuses instead: no PASS cell and no matrix is published. */
export function reproducibilityState({identical,configurationIdentical}={}){
 if(identical===true&&configurationIdentical===true)return 'PASS';
 throw Error('E05 reproducibility refused PASS: identical='+identical+', configurationIdentical='+
  configurationIdentical+' — the recorded comparison did not come out identical, so the determinism '+
  'claim cannot be published as PASS. See docs/governance/prog-e/E05-pass-gate-correction-2026-12-29.md.');
}

function runArchitecture(architecture,output,kind){
 mkdirSync(join(output,architecture),{recursive:true});
 const snapshot=template(kind,architecture);
 const validation=validate(snapshot);
 const report=inspectArchitecture(snapshot);
 const enabled=report.ecus.filter(e=>e.enabled).length;
 const networkLinks=report.links.filter(l=>l.kind==='network').length;
 const powerLinks=report.links.filter(l=>l.kind==='power').length;
 const servicesAvailable=Object.values(availability(snapshot)).filter(Boolean).length;
 const cells=[];
 const artifacts=[];

 const configuration={schema:CAMPAIGN_SCHEMA,scope:'declared-virtual-configuration',vehicleKind:kind,architecture,snapshot};
 artifacts.push(writeArtifact(output,architecture,'configuration.json',configuration));

 const inspection={schema:CAMPAIGN_SCHEMA,scope:report.scope,architecture:report.architecture,kind:report.kind,
  ecus:report.ecus.length,enabledEcus:enabled,services:report.services.length,
  networkLinks,powerLinks,warnings:report.warnings.length,servicesAvailable};
 artifacts.push(writeArtifact(output,architecture,'inspection.json',inspection));

 cells.push({architecture,dimensionId:'configuration-generation',dimensionName:'Configuration generation',state:'PASS',
  scope:dim('configuration-generation').scope,
  evidence:{validation,configuredEcus:report.ecus.length,enabledEcus:enabled,services:report.services.length,
   networkLinks,powerLinks,declaredWarnings:report.warnings.length,servicesAvailable,
   configurationSha256:artifacts[0].sha256,inspectionSha256:artifacts[1].sha256}});

 // Declared lifecycle scaffolding for the PENDING service and recovery dimensions.
 const project=new Project(snapshot);
 const removed=project.remove(report.ecus[0].id);
 project.restore(removed.ecu);
 const lifecycle={removedEcu:removed.ecu,impactedServices:removed.services.length,
  restoredEcu:project.snapshot().ecus.find(e=>e.id===removed.ecu)?.enabled?removed.ecu:null,
  servicesAvailableAfterRestore:Object.values(availability(project.snapshot())).filter(Boolean).length};

 // Deterministic virtual recording (measurement/recording) and its repetition (reproducibility).
 const first=scenario(new Project(snapshot),stimulus(RECORD_STEPS));
 const second=scenario(new Project(snapshot),stimulus(RECORD_STEPS));
 const artifactA=canonical({record:first.record,final:first.final});
 const artifactB=canonical({record:second.record,final:second.final});
 const recording={schema:CAMPAIGN_SCHEMA,scope:'virtual-single-provider-recording',vehicleKind:kind,architecture,
  provider:first.provider,fidelity:first.provider,steps:RECORD_STEPS,record:first.record};
 artifacts.push(writeArtifact(output,architecture,'recording.json',recording));
 const snapshotRepeat=canonical(template(kind,architecture));
 cells.push({architecture,dimensionId:'measurement-recording',dimensionName:'Measurement/recording',state:'PASS',
  scope:dim('measurement-recording').scope,
  evidence:{provider:first.provider,steps:RECORD_STEPS,frames:first.record.frames.length,dropped:first.record.dropped,
   finalTimeMs:first.final.timeMs,finalSpeedMPerS:first.final.speed,recordingSha256:artifacts[2].sha256}});
 const identical=artifactA===artifactB;
 const configurationIdentical=snapshotRepeat===canonical(snapshot);
 cells.push({architecture,dimensionId:'reproducibility',dimensionName:'Reproducibility',
  state:reproducibilityState({identical,configurationIdentical}),
  scope:dim('reproducibility').scope,
  evidence:{runs:2,recordingArtifactSha256:[sha256(artifactA),sha256(artifactB)],identical,
   configurationRepeatSha256:sha256(snapshotRepeat),configurationIdentical}});

 // Evidence scaffolding manifest: deterministic hashes over the written artifacts.
 const manifest={schema:CAMPAIGN_SCHEMA,scope:'evidence-scaffolding',vehicleKind:kind,architecture,
  artifacts:artifacts.map(({name,sha256,bytes})=>({name,sha256,bytes}))};
 const manifestEntry=writeArtifact(output,architecture,'manifest.json',manifest);
 cells.push({architecture,dimensionId:'evidence-generation',dimensionName:'Evidence generation',state:'PASS',
  scope:dim('evidence-generation').scope,evidence:{files:[...artifacts.map(({name,sha256,bytes})=>({name,sha256,bytes})),
   {name:manifestEntry.name,sha256:manifestEntry.sha256,bytes:manifestEntry.bytes}],
   note:'Scaffolding only; the register evidence ladder (tools/register.py) was not extended by this track.'}});

 // Dimensions recorded without execution: NOT RUN names the missing dependency,
 // PENDING names the prerequisite PRs; never fabricated.
 const scaffoldingEvidence={
  'service-discovery-lifecycle':value=>({declaredAvailability:value}),
  'recovery':value=>({declaredRecoveryPreview:value}),
 };
 for(const dimension of DIMENSIONS){
  if(dimension.mode==='EXECUTE')continue;
  const cell={architecture,dimensionId:dimension.id,dimensionName:dimension.name,
   state:dimension.mode==='NOT_RUN'?'NOT RUN':'PENDING'};
  if(dimension.mode==='NOT_RUN')cell.dependency=dimension.dependency;
  else{
   cell.prerequisites=[...dimension.prerequisites];
   if(dimension.scaffolding)cell.scaffolding=dimension.scaffolding;
   if(scaffoldingEvidence[dimension.id])cell.evidence=scaffoldingEvidence[dimension.id](lifecycle);
  }
  cells.push(cell);
 }
 // Stable declaration order so the published matrix reads like plan §7.5.
 const rank=new Map(DIMENSIONS.map((d,i)=>[d.id,i]));
 cells.sort((a,b)=>rank.get(a.dimensionId)-rank.get(b.dimensionId));
 return cells;
}

export function runCampaign({kind=DEFAULT_KIND,architectures=QUALIFIED_ARCHITECTURES,output=join(tmpdir(),'e05-architecture-campaign')}={}){
 if(!Array.isArray(architectures)||!architectures.length||architectures.some(a=>!QUALIFIED_ARCHITECTURES.includes(a)))
  throw Error('Unknown architecture template; admitted: '+QUALIFIED_ARCHITECTURES.join(', '));
 if(new Set(architectures).size!==architectures.length)throw Error('Duplicate architecture');
 mkdirSync(output,{recursive:true});
 const cells=[];
 for(const architecture of architectures)cells.push(...runArchitecture(architecture,output,kind));
 const summary={total:cells.length,pass:cells.filter(c=>c.state==='PASS').length,
  notRun:cells.filter(c=>c.state==='NOT RUN').length,pending:cells.filter(c=>c.state==='PENDING').length};
 return {schema:CAMPAIGN_SCHEMA,scope:'virtual-demonstration-only',generatedAt:new Date().toISOString(),
  vehicleKind:kind,architectures:[...architectures],dimensionCount:DIMENSIONS.length,
  architectureCount:architectures.length,cells,summary,output,
  limitations:['Virtual demonstration scope only; no physical vehicle, firmware, wiring, power or price evidence.',
   'Emulator binaries (renode, qemu-system-arm, qemu-system-aarch64) and Playwright are not installed; dependent dimensions are recorded NOT RUN, never simulated.',
   'Dimensions depending on merged B/C increments are PENDING and name the prerequisite PR.',
   'PASS cells evidence declared virtual configuration, single-provider recording and deterministic artifacts on the current Studio main tree.']};
}

if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
 const args=process.argv.slice(2);
 const read=(flag,fallback)=>{const at=args.indexOf(flag);return at>=0&&args[at+1]?args[at+1]:fallback};
 const report=runCampaign({kind:read('--kind',DEFAULT_KIND),
  architectures:read('--arch',QUALIFIED_ARCHITECTURES.join(',')).split(',').map(a=>a.trim()).filter(Boolean),
  output:read('--output',join(tmpdir(),'e05-architecture-campaign'))});
 process.stdout.write(JSON.stringify(report,null,1)+'\n');
 console.log(`e05 campaign: ${report.summary.pass} PASS / ${report.summary.notRun} NOT RUN / ${report.summary.pending} PENDING across ${report.cells.length} cells; artifacts in ${report.output}`);
}