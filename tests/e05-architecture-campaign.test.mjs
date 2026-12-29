// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* Bounded smoke for the Programme E05 five-architecture qualification campaign.
   Only a two-template subset runs, so the suite stays fast; the full 5×13
   campaign is executed and published by tools/e05-architecture-campaign.mjs. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {runCampaign,DIMENSIONS,QUALIFIED_ARCHITECTURES,CAMPAIGN_SCHEMA,reproducibilityState} from '../tools/e05-architecture-campaign.mjs';

const SUBSET=['zonal','centralized'];
const fresh=()=>mkdtempSync(join(tmpdir(),'e05-campaign-'));
const STATES=new Set(['PASS','NOT RUN','PENDING']);
const EXECUTED=DIMENSIONS.filter(d=>d.mode==='EXECUTE').map(d=>d.id);

test('the campaign declares five architectures and thirteen dimensions',()=>{
 assert.equal(QUALIFIED_ARCHITECTURES.length,5);
 assert.equal(new Set(QUALIFIED_ARCHITECTURES).size,5);
 assert.equal(DIMENSIONS.length,13);
 assert.equal(new Set(DIMENSIONS.map(d=>d.id)).size,13);
 for(const d of DIMENSIONS){
  assert.ok(['EXECUTE','NOT_RUN','PENDING'].includes(d.mode),d.id);
  if(d.mode==='NOT_RUN')assert.match(d.dependency,/\S/,d.id+' must name the missing dependency');
  if(d.mode==='PENDING')assert.ok(d.prerequisites.length&&d.prerequisites.every(p=>/#\d+/.test(p)),d.id+' must name prerequisite PRs');
 }
});

test('a bounded campaign records one honest cell per template × dimension',()=>{
 const report=runCampaign({architectures:SUBSET,output:fresh()});
 assert.equal(report.schema,CAMPAIGN_SCHEMA);
 assert.equal(report.scope,'virtual-demonstration-only');
 assert.equal(report.cells.length,SUBSET.length*DIMENSIONS.length);
 assert.equal(report.dimensionCount,13);
 assert.equal(report.summary.total,report.cells.length);
 assert.equal(report.summary.pass,report.cells.filter(c=>c.state==='PASS').length);
 assert.equal(report.summary.notRun,report.cells.filter(c=>c.state==='NOT RUN').length);
 assert.equal(report.summary.pending,report.cells.filter(c=>c.state==='PENDING').length);
 for(const cell of report.cells){
  assert.ok(STATES.has(cell.state),cell.dimensionId+' has an honest state');
  assert.ok(SUBSET.includes(cell.architecture));
  if(cell.state==='PASS')assert.ok(cell.evidence&&Object.keys(cell.evidence).length>0,cell.dimensionId+' PASS carries verbatim evidence');
  if(cell.state==='NOT RUN')assert.match(cell.dependency,/\S/,cell.dimensionId+' NOT RUN names the missing dependency');
  if(cell.state==='PENDING')assert.ok(cell.prerequisites.every(p=>/#\d+/.test(p)),cell.dimensionId+' PENDING names prerequisite PRs');
 }
 for(const id of EXECUTED)for(const architecture of SUBSET){
  const cell=report.cells.find(c=>c.architecture===architecture&&c.dimensionId===id);
  assert.equal(cell.state,'PASS',architecture+' '+id+' executes on the current tree');
 }
});

test('NOT RUN cells name absent binaries and PENDING cells name open PRs',()=>{
 const report=runCampaign({architectures:SUBSET,output:fresh()});
 const compilation=report.cells.find(c=>c.dimensionId==='ecu-software-compilation');
 assert.equal(compilation.state,'NOT RUN');
 assert.match(compilation.dependency,/renode/);
 assert.match(compilation.dependency,/qemu-system-arm/);
 const visualization=report.cells.find(c=>c.dimensionId==='vehicle-visualization');
 assert.equal(visualization.state,'NOT RUN');
 assert.match(visualization.dependency,/Playwright/);
 const debugging=report.cells.find(c=>c.dimensionId==='debugging');
 assert.equal(debugging.state,'NOT RUN');
 assert.match(debugging.dependency,/renode/);
 const deployment=report.cells.find(c=>c.dimensionId==='virtual-deployment');
 assert.equal(deployment.state,'PENDING');
 assert.ok(deployment.prerequisites.some(p=>/#637/.test(p)));
 const simulation=report.cells.find(c=>c.dimensionId==='shared-simulation-time');
 assert.ok(simulation.prerequisites.some(p=>/#641/.test(p)));
});

test('executed dimensions produce byte-reproducible artifacts across runs',()=>{
 const first=runCampaign({architectures:SUBSET,output:fresh()});
 const second=runCampaign({architectures:SUBSET,output:fresh()});
 for(const architecture of SUBSET){
  const a=JSON.parse(readFileSync(join(first.output,architecture,'manifest.json'),'utf8'));
  const b=JSON.parse(readFileSync(join(second.output,architecture,'manifest.json'),'utf8'));
  assert.deepEqual(a.artifacts,b.artifacts,architecture+' artifacts are deterministic');
  const cellA=first.cells.find(c=>c.architecture===architecture&&c.dimensionId==='reproducibility');
  const cellB=second.cells.find(c=>c.architecture===architecture&&c.dimensionId==='reproducibility');
  assert.equal(cellA.state,'PASS');
  assert.equal(cellA.evidence.identical,true);
  assert.equal(cellA.evidence.recordingArtifactSha256[0],cellA.evidence.recordingArtifactSha256[1]);
  assert.deepEqual(cellA.evidence.recordingArtifactSha256,cellB.evidence.recordingArtifactSha256);
 }
});

test('the campaign refuses unadmitted architectures and duplicates',()=>{
 assert.throws(()=>runCampaign({architectures:['distributed','segmented'],output:fresh()}),/Unknown architecture template/);
 assert.throws(()=>runCampaign({architectures:['zonal','zonal'],output:fresh()}),/Duplicate architecture/);
 assert.throws(()=>runCampaign({architectures:[],output:fresh()}),/Unknown architecture template/);
});

/* The defect these two tests pin: the harness used to write state:'PASS' for the
   reproducibility dimension as a literal while recording the determinism
   comparison beside it, so a non-identical run still published PASS and still
   fed summary.pass. The gate is now the only producer of that cell's state, and
   the vocabulary is unchanged (PASS / NOT RUN / PENDING): an executed comparison
   that came out different publishes no PASS and no matrix, because neither
   remaining state can be named honestly — NOT RUN must name an absent dependency
   and PENDING must name a prerequisite PR, and a determinism failure has neither. */
test('a determinism comparison that is not identical can never yield PASS',()=>{
 for(const evidence of [
  {identical:false,configurationIdentical:true},
  {identical:true,configurationIdentical:false},
  {identical:false,configurationIdentical:false},
  {identical:undefined,configurationIdentical:undefined},
  {identical:'true',configurationIdentical:true},
 ])assert.throws(()=>reproducibilityState(evidence),/refused PASS/,JSON.stringify(evidence)+' cannot publish PASS');
 // The refusal adds no state word: the declared set stays exactly the three
 // honest states, and no FAIL relabelling of the executed-but-different cell
 // exists in it.
 assert.deepEqual([...STATES].sort(),['NOT RUN','PASS','PENDING']);
});

test('an identical comparison is the only thing that carries the reproducibility PASS',()=>{
 assert.equal(reproducibilityState({identical:true,configurationIdentical:true}),'PASS');
 const report=runCampaign({architectures:SUBSET,output:fresh()});
 for(const architecture of SUBSET){
  const cell=report.cells.find(c=>c.architecture===architecture&&c.dimensionId==='reproducibility');
  assert.equal(cell.evidence.identical,true,architecture+' recording comparison came out identical');
  assert.equal(cell.evidence.configurationIdentical,true,architecture+' configuration comparison came out identical');
  assert.equal(cell.state,'PASS',architecture+' PASS is the gate applied to those two literals');
 }
});