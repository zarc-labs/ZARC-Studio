// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {cpSync,rmSync,mkdtempSync,mkdirSync,appendFileSync,readFileSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

const python=process.platform==='win32'?'python':'python3';
// Repo root from this module's URL, not the CWD (tests/ci-zarc-checkout-shared.test.mjs
// convention): the suite must pass when run from any working directory.
const repo=fileURLToPath(new URL('..',import.meta.url));
const run=(root,...args)=>spawnSync(python,[join(repo,'tools/architecture.py'),...args],{
 cwd:repo,encoding:'utf8',env:{...process.env,ZARC_STUDIO_ARCHITECTURE_ROOT:root},
});
/* A fixture is a byte copy of every covered tree plus the publication, so a
   single mutation is the only difference between it and this repository. */
const copyRoot=t=>{
 const root=mkdtempSync(join(tmpdir(),'zarc-architecture-'));
 t.after(()=>rmSync(root,{recursive:true,force:true,maxRetries:3}));
 const manifest=JSON.parse(readFileSync(join(repo,'architecture/boundaries.json'),'utf8'));
 const roots=new Set(['architecture',...manifest.layers.flatMap(layer=>layer.files.map(path=>path.split('/')[0]))]);
 for(const path of roots){try{cpSync(join(repo,path),join(root,path),{recursive:true})}catch(error){if(error.code!=='ENOENT')throw error}}
 mkdirSync(join(root,'docs'),{recursive:true});
 cpSync(join(repo,'docs/architecture-boundaries.md'),join(root,'docs/architecture-boundaries.md'));
 return root;
};
const source=path=>readFileSync(join(repo,path),'utf8');
const write=(root,path,text)=>writeFileSync(join(root,path),text);

test('self-test rejects every mutation class',()=>{
 const result=run(repo,'--self-test');
 assert.equal(result.status,0,result.stderr);
 assert.match(result.stdout,/^27 negative cases rejected$/m);
 /* The extractor also has to refuse to invent an edge out of text that only quotes an import form.
    Five positive guards back that -- comment lines, a live import beside a comment, block-comment
    release, an import quoted as data, and a statement split across lines -- and the count is pinned
    so a guard cannot be dropped while the negative half stays green. */
 assert.match(result.stdout,/^5 positive guards held$/m);
});

test('the manifest, the import graph and the publication agree with this repository',()=>{
 const result=run(repo);
 assert.equal(result.status,0,result.stderr);
 /* The counts are read from the publication instead of being typed here, because the
    admitted layers are filled in by several owners in parallel. The tool still decides
    legality; this assertion only refuses a summary that disagrees with its own document. */
 const publication=readFileSync(join(repo,'docs/architecture-boundaries.md'),'utf8');
 const layers=(publication.match(/^\| [a-z][a-z0-9-]+ \| \d+ \|/gm)||[]).length;
 const members=publication.match(/^- `[^`]+` imports: (.*)$/gm)||[];
 const edges=members.reduce((total,line)=>{
  const targets=line.slice(line.indexOf(' imports: ')+10).trim();
  return total+(targets==='none'?0:targets.split(', ').length);
 },0);
 assert.ok(layers>0&&members.length>0,'the publication must classify files');
 assert.match(result.stdout,new RegExp(`^${layers} layers, ${members.length} classified files, ${edges} edges; publication consistent$`,'m'));
});

/* The manifest is hand-maintained, so its own claims about the tree are a drift class
   of their own: a layer naming a module the consolidated frontend no longer has, and a
   _planned entry whose file has in fact been written. Both must fail the gate here. */
const editManifest=(root,mutate)=>{
 const manifest=JSON.parse(readFileSync(join(root,'architecture/boundaries.json'),'utf8'));
 mutate(manifest);
 write(root,'architecture/boundaries.json',JSON.stringify(manifest,null,2)+'\n');
};

test('a concrete file a layer declares but the tree does not have is rejected',t=>{
 const root=copyRoot(t);
 /* The audited defect, reproduced: four frontend modules named by the ui layer that
    the composition root studio/app.mjs replaced. */
 editManifest(root,manifest=>{
  manifest.layers.find(layer=>layer.id==='ui').files=['ui/shell.mjs','ui/commands.mjs','ui/panels.mjs','ui/themes.mjs'];
 });
 const result=run(root);
 assert.notEqual(result.status,0);
 assert.match(result.stderr,/layer ui pattern 'ui\/shell\.mjs' does not exist on disk/);
});

test('a wildcard layer pattern with no file behind it is rejected',t=>{
 const root=copyRoot(t);
 editManifest(root,manifest=>{
  manifest.layers.find(layer=>layer.id==='core').files=['core-archived/*.mjs'];
 });
 const result=run(root);
 assert.notEqual(result.status,0);
 assert.match(result.stderr,/layer core pattern 'core-archived\/\*\.mjs' matches no file on disk/);
});

test('a planned file that has appeared on disk is rejected',t=>{
 const root=copyRoot(t);
 write(root,'services/workspace.mjs','export const workspace=true;\n');
 const result=run(root);
 assert.notEqual(result.status,0);
 assert.match(result.stderr,/_planned entry 'services\/workspace\.mjs' exists on disk; declare it in a layer instead/);
});

test('a relative import the source layer does not declare is rejected',t=>{
 const root=copyRoot(t);
 write(root,'core/bus.mjs',"import {validate} from '../lab/domain.mjs';\n");
 const result=run(root);
 assert.notEqual(result.status,0);
 assert.match(result.stderr,/core\/bus\.mjs \(core\) imports lab\/domain\.mjs \(domain\), which core may not import/);
});

test('a file added to a covered tree without a layer is rejected',t=>{
 const root=copyRoot(t);
 write(root,'lab/loose.mjs','export const loose=true;\n');
 const result=run(root);
 assert.notEqual(result.status,0);
 assert.match(result.stderr,/lab\/loose\.mjs belongs to no layer/);
});

test('a Node built-in imported outside the tooling layers is rejected',t=>{
 const root=copyRoot(t);
 write(root,'core/clock.mjs',"import {readFileSync} from 'node:fs';\n"+source('core/clock.mjs'));
 const result=run(root);
 assert.notEqual(result.status,0);
 assert.match(result.stderr,/core\/clock\.mjs imports the Node built-in node:fs outside the tooling layers/);
});

test('a bare specifier admitted for another file is rejected here',t=>{
 const root=copyRoot(t);
 write(root,'studio/app.mjs',"import {Engine} from 'babylonjs';\n"+source('studio/app.mjs'));
 const result=run(root);
 assert.notEqual(result.status,0);
 assert.match(result.stderr,/studio\/app\.mjs imports bare specifier babylonjs that is not admitted for it/);
});

test('an import cycle is rejected',t=>{
 const root=copyRoot(t);
 write(root,'core/errors.mjs',"import {Bus} from './bus.mjs';\n"+source('core/errors.mjs'));
 const result=run(root);
 assert.notEqual(result.status,0);
 /* The walk reaches the fixture cycle through cli/main.mjs -> lab/measurement.mjs ->
    core/contracts.mjs -> core/errors.mjs, so this also pins that the tool names a
    cycle from its lexicographically first member rather than from the node it
    entered, which any unrelated import elsewhere in the tree would rotate. */
 assert.match(result.stderr,/import cycle: core\/bus\.mjs -> core\/errors\.mjs -> core\/bus\.mjs/);
});

test('a hand-edited publication is rejected as stale',t=>{
 const root=copyRoot(t);
 appendFileSync(join(root,'docs/architecture-boundaries.md'),'\nhand edit\n');
 const result=run(root);
 assert.notEqual(result.status,0);
 assert.match(result.stderr,/docs\/architecture-boundaries\.md is stale: run python tools\/architecture\.py --generate/);
});

test('generating the publication from an invalid graph is refused',t=>{
 const root=copyRoot(t);
 write(root,'lab/loose.mjs','export const loose=true;\n');
 const result=run(root,'--generate');
 assert.notEqual(result.status,0);
 assert.match(result.stderr,/belongs to no layer/);
 assert.match(result.stderr,/refusing to publish an invalid graph/);
});

test('ARC-002 reuse catalog classifies all production modules deterministically',()=>{
 const runCatalog=(...args)=>spawnSync(python,[join(repo,'tools/reuse_catalog.py'),...args],{cwd:repo,encoding:'utf8'});
 const first=runCatalog(), second=runCatalog();
 assert.equal(first.status,0,first.stderr);
 assert.equal(second.status,0,second.stderr);
 assert.equal(first.stdout,second.stdout);
 const summary=JSON.parse(first.stdout);
 assert.ok(summary.components>0&&summary.classified_modules>0);
 const negative=runCatalog('--self-test');
 assert.equal(negative.status,0,negative.stderr);
 assert.match(negative.stdout,/^8 negative catalog cases rejected$/m);
});

test('ARC-003 and ARC-004 review is reproducible and does not qualify a native platform',()=>{
 const runStack=(...args)=>spawnSync(python,[join(repo,'tools/platform-stack.py'),...args],{cwd:repo,encoding:'utf8'});
 const first=runStack(), second=runStack();
 assert.equal(first.status,0,first.stderr);
 assert.equal(second.status,0,second.stderr);
 assert.equal(first.stdout,second.stdout);
 const report=JSON.parse(first.stdout);
 assert.equal(report.selection,'browser-node-loopback');
 assert.equal(report.launch.script,'node desktop/main.mjs');
 assert.ok(report.lockedPackages>0);
 assert.equal(report.qualification.nativeFramework,'NOT_QUALIFIED');
 assert.equal(report.qualification.hostMatrix,'NOT_QUALIFIED');
 assert.equal(report.qualification.productAcceptance,'NOT_RUN');
 assert.ok(Object.values(report.inputSha256).every(digest=>/^[a-f0-9]{64}$/.test(digest)));
 const negative=runStack('--self-test');
 assert.equal(negative.status,0,negative.stderr);
 assert.match(negative.stdout,/^13 negative platform stack cases rejected$/m);
});

test('standards applicability registry covers the directive and refuses unsupported claims',()=>{
 const run=(...args)=>spawnSync(python,[join(repo,'tools/standards_applicability.py'),...args],{cwd:repo,encoding:'utf8'});
 const a=run(), b=run();
 assert.equal(a.status,0,a.stderr); assert.equal(b.status,0,b.stderr);
 assert.equal(a.stdout,b.stdout);
 const report=JSON.parse(a.stdout);
 assert.equal(report.standardsCount,35); assert.equal(report.workItemCount,5);
 assert.equal(report.records.length,40); assert.equal(report.formalConformance,'NOT_ASSESSED');
 assert.equal(report.independentCertification,'NOT_ASSESSED');
 const r=JSON.parse(run('--id','STD-030').stdout).records[0];
 assert.equal(r.capabilities.roundTrip,'LIMITED_PROFILE'); assert.equal(r.internalVerification,'TEST_REFERENCES_ONLY');
 assert.notEqual(run('--id','STD-999').status,0);
 const neg=run('--self-test'); assert.equal(neg.status,0,neg.stderr);
 assert.match(neg.stdout,/^15 negative standards register cases rejected$/m);
});

/* PRD-248: the gate enumerates `dir/*.mjs` one level below each covered root, so a module nested
   deeper was never classified and never import-checked while the run still reported a consistent
   publication. Measured at 0ae79303: 955 classified depth-1 modules, and outside that set six test
   modules under tests/ plus two Electron preload scripts whose suffix the graph never parses.
   `--scope-report` re-derives the excluded set from the tree, and the pins below make it a declared
   scope: the census cannot silently grow, nothing outside tests/ may join it, and the last leg
   proves the report is live by writing a new nested module into a fixture copy. */
const RECORDED_NESTED=[
 'tests/e2e/e2e-dom.mjs',
 'tests/e2e/random-ee-architecture.test.mjs',
 'tests/e2e/ui-features-e2e.test.mjs',
 'tests/e2e/ux-stability-modern.test.mjs',
 'tests/e2e/virtual-simulation-lab.test.mjs',
 'tests/integration/agent12-synthetic-exchange.test.mjs',
];
const RECORDED_JS_FAMILY=[
 'desktop/native-document-preload.cjs',
 'desktop/native-workspace-preload.cjs',
];
const scopeReport=root=>{
 const result=run(root,'--scope-report');
 assert.equal(result.status,0,result.stderr);
 return JSON.parse(result.stdout);
};

test('the layering gate states its depth-1 scope and the modules it does not reach',()=>{
 const report=scopeReport(repo);
 assert.equal(report.schema,'zarc-studio.architecture-scope/1');
 assert.equal(report.enumeration.depth,1,'the enumeration is one level deep and must say so');
 assert.equal(report.enumeration.suffix,'.mjs');
 assert.equal(report.enumeration.roots.length,14,'the covered roots must be named, not assumed');
 // A floor, never an equality: 955 is the measured classification at the recorded revision and the
 // count only grows as modules are claimed. A census that sees zero enforced files is a failure.
 assert.ok(report.enforcedFileCount>=955,
  'expected the measured 955+ classified modules, the report says '+report.enforcedFileCount);
 assert.deepEqual(report.nestedModulesUnenforced,RECORDED_NESTED,
  'the set of nested modules the gate does not check changed: re-measure and record it, or claim the '
  +'new module in architecture/boundaries.json (an owner-recorded surface)');
 assert.deepEqual(report.jsFamilyUnenforced,RECORDED_JS_FAMILY,
  'the JS-family files outside the .mjs enumeration changed');
 // The declared gap stays a test-side gap: no production module may hide below a covered root.
 for(const path of report.nestedModulesUnenforced)assert.match(path,/^tests\//,
  path+' is a production module outside the enumerated set and must be layer-claimed');
 assert.match(report.limits,/does not certify/,
  'the scope report must state its own limits rather than read as a clearance');
 assert.match(report.limits,/not an approval/);
});

test('the scope report is a live census and grows the moment a nested module appears',t=>{
 // Positive control. If the excluded set were a hardcoded string the gate would rot silently, so
 // this writes a new nested module into a byte copy of the covered trees and demands that the
 // report notices it, and that the enforced count and every recorded entry are otherwise unchanged.
 const root=copyRoot(t);
 const before=scopeReport(root);
 assert.deepEqual(before.nestedModulesUnenforced,RECORDED_NESTED);
 write(root,'tests/e2e/scope-probe.test.mjs',
  '/* fixture: proves the depth-1 enumeration misses nested modules */\n');
 const after=scopeReport(root);
 assert.deepEqual(after.nestedModulesUnenforced,[...RECORDED_NESTED,'tests/e2e/scope-probe.test.mjs'].sort(),
  'a newly nested module must appear in the excluded set immediately');
 assert.equal(after.enforcedFileCount,before.enforcedFileCount,
  'a nested module must not be counted as classified while it belongs to no layer');
 // The same module at depth 1 lands INSIDE the enumeration instead, which is what makes this a
 // control and not a tautology: the breadth of the glob is the variable, not the file's content.
 write(root,'tests/scope-probe-depth1.mjs','/* fixture */\n');
 const deep=scopeReport(root);
 assert.equal(deep.enforcedFileCount,before.enforcedFileCount+1,
  'a depth-1 module under a covered root must be enumerated by the gate');
 assert.ok(!deep.nestedModulesUnenforced.includes('tests/scope-probe-depth1.mjs'),
  'a depth-1 module must not be reported as outside the gate');
});
