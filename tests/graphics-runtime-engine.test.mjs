/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* STUDIO-REV-000008: the digital twin loads its 3D engine from node_modules at runtime, which is
 gitignored, so a bare `npm start` after a clean clone used to fall through to the graphics fallback
 with no mention of the skipped install step. These tests prove three things and no more: the
 runtime path literal cannot drift from the admitted dependency, the documented README commands
 exist and really lead to the served start path, and a missing engine now surfaces an explicit
 remedy instead of a silent fallback. They drive the real loader extracted from studio/app.mjs.
 They make NO rendering claim: nothing here executes WebGL or WebGPU. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync,mkdtempSync,mkdirSync,writeFileSync,copyFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname,resolve,join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {inspectGraphicsDependency,engineLiteral,parseEnginePath,remedy} from '../tools/graphics-dependency.mjs';
import {createI18n} from '../studio/i18n.mjs';
import {catalogs} from '../studio/i18n-catalogs.mjs';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const realRead=rel=>{try{return readFileSync(resolve(root,rel),'utf8')}catch{return null}};
const appSource=realRead('studio/app.mjs');

/* ---------- 1. the real checkout satisfies the wiring ---------- */

test('the runtime engine path, the admitted dependency and README agree on the real tree',()=>{
 // requireInstalled:false keeps this meaningful on a checkout nobody has installed: the declared
 // agreement must hold everywhere; file presence is the separate test below.
 const {facts,problems}=inspectGraphicsDependency({requireInstalled:false});
 assert.deepEqual(problems,[]);
 assert.equal(facts.enginePath,'../node_modules/babylonjs/babylon.js');
 assert.equal(facts.pkg,'babylonjs');
 assert.equal(facts.engineFile,'babylon.js');
 assert.deepEqual(facts.declaredNames,['babylonjs']);
 assert.equal(facts.declaredVersion,'7.54.3');
 assert.equal(facts.lockVersion,'7.54.3');
 assert.match(facts.resolved,/babylonjs-7\.54\.3\.tgz$/);
});

const installedHere=inspectGraphicsDependency({sections:['runtime']}).facts.installed;
test('the engine file the app loads really exists once the admitted dependency is installed',
 {skip:installedHere?false:remedy+' has not run in this checkout'},()=>{
 const {facts,problems}=inspectGraphicsDependency();
 assert.deepEqual(problems,[]);
 assert.equal(facts.installedVersion,facts.lockVersion);
 assert.equal(facts.engineFilePresent,true);
 assert.ok(existsSync(resolve(root,'node_modules/babylonjs/babylon.js')));
});

test('the engine remains untracked, so the documented install step is its only supplier',()=>{
 // This is the premise of the finding: nothing in the committed tree carries the file the app fetches.
 assert.match(realRead('.gitignore'),/^node_modules\/$/m);
 assert.equal(existsSync(resolve(root,'vendor/babylon.js')),false,'no vendored engine copy may mask the drift');
 assert.equal(existsSync(resolve(root,'lab/babylon.js')),false,'the engine must not be re-hosted inside the source tree');
});

test('the gate exits zero on the installed tree and is invocable as CI runs it',
 {skip:installedHere?false:remedy+' has not run in this checkout'},()=>{
 // verify.yml runs exactly these two commands through tools/ci-gate.sh; prove the exit contract here.
 const invocation=args=>{try{execFileSync(process.execPath,[join(root,'tools','graphics-dependency.mjs'),...args],
  {cwd:root,stdio:'pipe',encoding:'utf8'});return {code:0}}catch(error){return {code:error.status,output:String(error.stdout??'')+String(error.stderr??'')}}};
 const run=args=>invocation(['--check',...args]);
 const runtime=run(['runtime']);
 assert.equal(runtime.code,0,'CI must see the wiring gate pass on a provisioned checkout: '+String(runtime.output));
 const documentation=run(['documentation']);
 assert.equal(documentation.code,0,'CI must see the documentation gate pass: '+String(documentation.output));
 const usage=invocation([]);
 assert.equal(usage.code,2,'the gate refuses to run without --check rather than silently passing');
 assert.match(usage.output,/usage:/);
});

test('the gate exits non-zero on a clean checkout that skipped the install step',()=>{
 // A copied tree with no node_modules is exactly the bare-clone state the finding describes.
 const dir=mkdtempSync(join(tmpdir(),'zarc-graphics-gate-'));
 try{
  mkdirSync(join(dir,'tools'),{recursive:true});mkdirSync(join(dir,'studio'),{recursive:true});
  copyFileSync(join(root,'tools','graphics-dependency.mjs'),join(dir,'tools','graphics-dependency.mjs'));
  writeFileSync(join(dir,'.gitignore'),'node_modules/\n');
  writeFileSync(join(dir,'README.md'),readmeFor());
  writeFileSync(join(dir,'package.json'),JSON.stringify(manifest()));
  writeFileSync(join(dir,'package-lock.json'),JSON.stringify(lock()));
  writeFileSync(join(dir,'studio','app.mjs'),loader);
  let status=0,output='';
  try{execFileSync(process.execPath,[join(dir,'tools','graphics-dependency.mjs'),'--check'],{cwd:dir,stdio:'pipe',encoding:'utf8'})}
  catch(error){status=error.status;output=String(error.stdout??'')+String(error.stderr??'')}
  assert.equal(status,1,'a bare clone without the engine must fail the gate, not pass it');
  assert.match(output,new RegExp(remedy));
  assert.match(output,/not installed in this checkout/);
 }finally{rmSync(dir,{recursive:true,force:true})}
});

/* ---------- 2. drift between the path and the dependency is refused ---------- */

const lock=(version='7.54.3')=>({lockfileVersion:3,packages:{'':{name:'zarc-studio',dependencies:{babylonjs:version}},
 'node_modules/babylonjs':{version,license:'Apache-2.0',resolved:'https://registry.npmjs.org/babylonjs/-/babylonjs-'+version+'.tgz'}}});
const manifest=(version='7.54.3',scripts={})=>({name:'zarc-studio',type:'module',
 scripts:{test:'node --test tests/*.test.mjs',start:'python -m http.server 8760 --bind 127.0.0.1',...scripts},dependencies:{babylonjs:version}});
const loaderFor=path=>"const graphicsEnginePath='"+path+"';\nscript.src=new URL(graphicsEnginePath,import.meta.url).href;";
const loader=loaderFor('../node_modules/babylonjs/babylon.js');
const readmeFor=(version='7.54.3')=>['Requires Node.js 22+.',
 '`'+remedy+'` installs the single admitted dependency (Babylon.js '+version+', Apache-2.0).',
 'Then `npm test`, `node tools/licence.mjs --check`. Start with `npm start` and open `http://127.0.0.1:8760/`.'].join('\n');

/* An in-memory tree keeps the fixtures fast and Windows-safe; read/exists are the tool's only probes. */
function tree(overrides={}){
 const files={'.gitignore':'node_modules/\n','studio/app.mjs':loader,'README.md':readmeFor(),
  'package.json':JSON.stringify(manifest()),'package-lock.json':JSON.stringify(lock()),
  'node_modules/babylonjs/package.json':JSON.stringify({name:'babylonjs',version:'7.54.3'}),
  'node_modules/babylonjs/babylon.js':'/*! babylon 7.54.3 */\n',...overrides};
 for(const [key,value]of Object.entries(files))if(value===null)delete files[key];
 return {read:rel=>(rel in files?files[rel]:null),exists:rel=>rel in files};
}
const problemsOf=(overrides={},options={})=>inspectGraphicsDependency({...tree(overrides),...options}).problems;
const joined=problems=>problems.join('\n');

test('an unreadable manifest fails loudly instead of crashing the gate',()=>{
 const problems=problemsOf({'package.json':'{ not json'});
 assert.match(joined(problems),/package\.json is missing or unreadable/);
 assert.match(joined(problems),/exactly one admitted dependency/);
 // The documentation section must still report, not throw, on the same broken input.
 assert.doesNotThrow(()=>inspectGraphicsDependency({...tree({'package.json':'{ not json'}),sections:['documentation']}));
});

test('a consistent fixture tree reports no problem',()=>{
 assert.deepEqual(problemsOf(),[]);
 assert.deepEqual(problemsOf({},{}),[]);
});

test('an installed dependency that does not provide the served file is refused',()=>{
 assert.match(joined(problemsOf({'node_modules/babylonjs/babylon.js':null})),
  /resolves to node_modules\/babylonjs\/babylon\.js, which the installed babylonjs 7\.54\.3 does not provide/);
});

test('the runtime path may not name a package the manifest does not admit',()=>{
 for(const path of ['../node_modules/three/build/three.module.js','../vendor/babylon.js']){
  const result=joined(problemsOf({'studio/app.mjs':loaderFor(path)}));
  assert.match(result,/admitted dependency|not a \.\.\/node_modules/,path);
 }
});

test('a missing admitted lock entry is refused even when installation is optional',()=>{
 const missing=lock();
 delete missing.packages['node_modules/babylonjs'];
 for(const requireInstalled of [true,false]){
  const problems=problemsOf({'package-lock.json':JSON.stringify(missing)},
   {requireInstalled,sections:['runtime']});
  assert.match(joined(problems),/package-lock\.json is missing the admitted dependency entry node_modules\/babylonjs/);
 }
});

test('a declared version the lockfile does not pin is refused',()=>{
 assert.match(joined(problemsOf({'package.json':JSON.stringify(manifest('8.1.0'))})),
  /version drift: package\.json declares babylonjs 8\.1\.0 but package-lock\.json pins 7\.54\.3/);
});

test('an installed engine older or newer than the lockfile is refused',()=>{
 assert.match(joined(problemsOf({'node_modules/babylonjs/package.json':JSON.stringify({name:'babylonjs',version:'7.40.0'})})),
  /installed drift: node_modules\/babylonjs\/package\.json reports 7\.40\.0/);
});

test('a lockfile entry that is not the admitted tarball or licence is refused',()=>{
 const relocated=lock();relocated.packages['node_modules/babylonjs'].resolved='https://registry.npmjs.org/other/-/other-7.54.3.tgz';
 assert.match(joined(problemsOf({'package-lock.json':JSON.stringify(relocated)})),/cannot be attributed to the admitted dependency/);
 const relicensed=lock();relicensed.packages['node_modules/babylonjs'].license='GPL-3.0-or-later';
 assert.match(joined(problemsOf({'package-lock.json':JSON.stringify(relicensed)})),/Apache-2\.0/);
});

test('a second admitted dependency breaks the single-engine premise',()=>{
 const two=manifest();two.dependencies.three='0.1.0';
 assert.match(joined(problemsOf({'package.json':JSON.stringify(two)})),/exactly one admitted dependency, found 2/);
});

test('a missing, duplicated or malformed engine literal is refused',()=>{
 assert.match(joined(problemsOf({'studio/app.mjs':'const unrelated=1;'})),/exactly one const graphicsEnginePath/);
 assert.deepEqual(engineLiteral(loader).path,'../node_modules/babylonjs/babylon.js');
 assert.equal(engineLiteral(loader+"\nconst graphicsEnginePath='x';").problems.length,1,'two literals cannot both claim to be the runtime path');
 assert.match(joined(problemsOf({'studio/app.mjs':loader+"\nconst also=new URL('../node_modules/babylonjs/babylon.js',import.meta.url);"})),
  /appears more than once/,'a repeated literal means the checked string is not the only source');
 assert.equal(parseEnginePath('./vendor/babylon.js').pkg,null);
 assert.equal(parseEnginePath('../node_modules/babylonjs/../../secret.js').file,null);
});

test('a script src that bypasses the checked literal is refused',()=>{
 assert.match(joined(problemsOf({'studio/app.mjs':"const graphicsEnginePath='../node_modules/babylonjs/babylon.js';\nscript.src='/vendor/babylon.js';"})),
  /does not resolve the engine URL|not the checked graphicsEnginePath/);
 assert.match(joined(problemsOf({'studio/app.mjs':"script.src=new URL('../node_modules/babylonjs/babylon.js',import.meta.url).href;"})),
  /exactly one const graphicsEnginePath/);
 // The only fault here is a second assignment that ignores the literal, so nothing else can catch it.
 const second=loader+"\nscript.src='/vendor/babylon.js';";
 assert.match(joined(problemsOf({'studio/app.mjs':second})),/assigns script\.src from '\/vendor\/babylon\.js', which is not the checked graphicsEnginePath/);
});

test('an engine sourced from the network is refused',()=>{
 const cdn="const graphicsEnginePath='../node_modules/babylonjs/babylon.js';\nscript.src='https://cdn.babylonjs.com/babylon.js';";
 assert.match(joined(problemsOf({'studio/app.mjs':cdn})),/remote engine reference|not the checked graphicsEnginePath/);
 // A remote engine reference outside the assignment still breaks the local-only premise.
 assert.match(joined(problemsOf({'studio/app.mjs':loader+"\nconst mirror='https://cdn.babylonjs.com/babylon.js';"})),
  /remote engine reference/);
});

test('the engine URL must resolve against the module, not the document base',()=>{
 // baseURI resolves relative to the served page, so this silently changes the fetched location.
 const baseURI=loader.replace('import.meta.url','document.baseURI');
 const problems=joined(problemsOf({'studio/app.mjs':baseURI}));
 assert.match(problems,/does not resolve the engine URL from graphicsEnginePath against import\.meta\.url/);
});

test('the untracked-node_modules premise is itself checked',()=>{
 assert.match(joined(problemsOf({'.gitignore':'build/\n'})),/no longer ignores node_modules/);
});

test('an absent dependency is an explicit failure unless the install state is waived',()=>{
 const bare=tree({'node_modules/babylonjs/package.json':null,'node_modules/babylonjs/babylon.js':null});
 const strict=inspectGraphicsDependency({...bare});
 assert.match(joined(strict.problems),/not installed in this checkout/);
 assert.match(joined(strict.problems),new RegExp(remedy));
 const waived=inspectGraphicsDependency({...bare,requireInstalled:false});
 assert.deepEqual(waived.problems,[]);
 assert.equal(waived.facts.installed,false);
 assert.match(waived.facts.uninstalled,new RegExp(remedy));
});

/* ---------- 3. the documented commands really lead to a start path ---------- */

test('README must keep naming the install step that supplies the engine',()=>{
 assert.match(joined(problemsOf({'README.md':readmeFor().replace(remedy,'npm install')})),/does not state the install step/);
 assert.match(joined(problemsOf({'README.md':readmeFor('7.40.0')})),/does not name Babylon\.js 7\.54\.3/);
 assert.match(joined(problemsOf({'README.md':null})),/README\.md is missing/);
});

test('README commands must map onto real scripts and the served port',()=>{
 assert.match(joined(problemsOf({'package.json':JSON.stringify(manifest('7.54.3',{start:'python -m http.server 9100 --bind 127.0.0.1'}))})),
  /points at port 8760 but the "start" script serves 9100/);
 assert.match(joined(problemsOf({'package.json':JSON.stringify(manifest('7.54.3',{start:'python -m http.server 8760'}))})),
  /does not bind 127\.0\.0\.1/);
 assert.match(joined(problemsOf({'README.md':readmeFor()+' Run `npm run start:ghost`.'})),/npm run start:ghost.*does not declare/);
 assert.match(joined(problemsOf({'README.md':readmeFor().replace('`npm start`','`npm launch`')})),/npm launch/);
});

test('section selection attributes a failure to the right gate',()=>{
 const drifted=tree({'package-lock.json':JSON.stringify(lock('9.9.9'))});
 const docs=inspectGraphicsDependency({...drifted,sections:['documentation']});
 assert.deepEqual(docs.problems.filter(problem=>/version drift/.test(problem)),[],'runtime drift belongs to the runtime gate');
 const brokenDocs=tree({'README.md':'nothing useful'});
 const runtime=inspectGraphicsDependency({...brokenDocs,sections:['runtime']});
 assert.deepEqual(runtime.problems,[],'a stale README belongs to the documentation gate');
 assert.ok(inspectGraphicsDependency({...brokenDocs,sections:['documentation']}).problems.length>0);
});

/* ---------- 4. the real loader: no silent fallback when the engine is absent ---------- */

const genericFallback='3D rendering unavailable. All component information remains accessible in the explorer and inspector.';
const baseHref='http://127.0.0.1:8760/studio/app.mjs';

/* One contiguous slice of studio/app.mjs: the path literal, the explicit message, the degradation
 helper and loadBabylon itself. import.meta.url is illegal inside new Function, so exactly that one
 token is renamed and nothing else in the slice changes. setTimeout/clearTimeout and globalThis are
 injected so the 30 s watchdog and the engine global are observable rather than real.
 `t` is injected too, and it is the REAL catalog helper rather than a stub: PRD-258 (S2-39) made the
 degraded status line catalog-bound (`$('renderState').textContent=t('renderUnavailable')`), and that
 call lives inside this slice. studio/app.mjs:51 defines `t` as `i18n.t`, so the harness binds the same
 createI18n over the same catalogs; an unregistered key would surface as the key text and fail the
 assertions below instead of passing on a fabricated string. */
const harnessI18n=createI18n({storage:null,preferredLanguages:['en']});
const harnessT=(key,params)=>harnessI18n.t(key,params);
/* LEAD-040: the hooks on the success path are painted from paintRenderState, which also reads `i18n`
   (for the {fps} pattern) and RENDER_TIER_KEYS. Both are module bindings outside the extracted slice,
   so they are injected instead of being left to resolve as stray globals: `i18n` is the same
   createI18n the harness binds `t` from, and the tier map is read back out of studio/app.mjs itself —
   a renamed or unparseable tier literal fails the count assertion in the lifecycle test below rather
   than silently widening the harness. rendererStatus/graphicsUnavailable are injected as writable
   bindings too, so each call gets its own graphics state and cannot inherit another test's leftovers. */
const renderTierKeysLiteral=/const RENDER_TIER_KEYS=(\{[^}]*\})/.exec(appSource)?.[1]??'';
const renderTierKeys=Object.fromEntries([...renderTierKeysLiteral.matchAll(/'([^']+)':'([^']+)'/g)].map(m=>[m[1],m[2]]));
function graphicsModule({BABYLON=undefined}={}){
 const start=appSource.indexOf('const graphicsEnginePath='),end=appSource.indexOf('function ensureGraphics(){');
 assert.ok(start>=0&&end>start,'the graphics loader block must exist in studio/app.mjs');
 const block=appSource.slice(start,end);
 assert.ok(block.includes('function loadBabylon()')&&block.includes('function graphicsDegraded('),'the block must carry the loader and the degradation helper');
 assert.equal(block.split('import.meta.url').length-1,1,'exactly one import.meta.url use is expected in the loader block');
 const nodes=new Map();
 const $=id=>{if(!nodes.has(id))nodes.set(id,{textContent:'',hidden:true,dataset:{}});return nodes.get(id)};
 const scripts=[],timers=[];
 const document={createElement:()=>{const script={src:'',async:false,onload:null,onerror:null,remove(){script.removed=true}};return script},
  head:{append(script){scripts.push(script)}}};
 const api=new Function('document','$','setTimeout','clearTimeout','__baseHref','globalThis','t','i18n','RENDER_TIER_KEYS','rendererStatus','graphicsUnavailable',
  block.replace('import.meta.url','__baseHref')+'\nreturn {graphicsEnginePath,graphicsInstallCommand,graphicsEngineMessage,graphicsDegraded,loadBabylon,renderStatusLine,renderTelemetryLine,paintRenderHooks,paintRenderState,reportRenderStatus};')(
  document,$,(fn,ms)=>{timers.push({fn,ms});return timers.length},()=>{},baseHref,{BABYLON},harnessT,harnessI18n,renderTierKeys,undefined,false);
 return {api,$,nodes,scripts,timers};
}

test('the degradation heading resolves a real catalog key, never a bracketed fallback',()=>{
 // Non-vacuity for the two assertions below: i18n.t returns "[key]" for an unknown key, so comparing a
 // node against a catalog lookup alone could pass on a rename. Pin the copy and the harness binding.
 assert.equal(catalogs.en.renderUnavailable,'3D preview unavailable',
  'the English degradation copy moved; update this pin and the PRD-258 note together');
 assert.equal(harnessT('renderUnavailable'),catalogs.en.renderUnavailable,
  'the injected harness t must be the same catalog binding studio/app.mjs:51 uses, not a stub');
});

test('the loader fetches exactly the file the admitted dependency provides',()=>{
 const {api,scripts}=graphicsModule();
 const pending=api.loadBabylon();
 assert.equal(scripts.length,1,'the loader appends one script element');
 assert.equal(scripts[0].src,new URL('../node_modules/babylonjs/babylon.js',baseHref).href);
 assert.equal(scripts[0].src,baseHref.replace('studio/app.mjs','node_modules/babylonjs/babylon.js'));
 assert.equal(scripts[0].async,true);
 assert.equal(api.graphicsEnginePath,'../node_modules/babylonjs/babylon.js');
 void pending.catch(()=>{});
});

test('a present BABYLON global short-circuits the load',async()=>{
 const {api,scripts,timers}=graphicsModule({BABYLON:{Version:'7.54.3'}});
 assert.equal(await api.loadBabylon(),undefined);
 assert.deepEqual(scripts,[],'an already-loaded engine must not be fetched twice');
 assert.deepEqual(timers,[]);
});

test('an unfetchable engine rejects with an explicit not-installed cause',async()=>{
 const {api,scripts}=graphicsModule();
 const pending=api.loadBabylon();
 assert.ok(typeof scripts[0].onerror==='function','the loader must handle a fetch failure');
 scripts[0].onerror();
 const failure=await pending.then(()=>null,error=>error);
 assert.ok(failure,'loadBabylon must reject when the engine cannot be fetched');
 assert.equal(failure.engineMissing,true,'a fetch failure must be distinguishable from a renderer failure');
 assert.match(failure.message,/not installed/);
 assert.match(failure.message,new RegExp(remedy));
 assert.match(failure.message,/babylonjs\/babylon\.js/);
 assert.equal(scripts[0].removed,true,'the failed engine script must not linger in the document');
});

test('the watchdog timeout is not misreported as a missing dependency',async()=>{
 const {api,timers}=graphicsModule();
 const pending=api.loadBabylon();
 assert.equal(timers.length,1,'the loader keeps a bounded watchdog');
 assert.equal(timers[0].ms,30000);
 timers[0].fn();
 const failure=await pending.then(()=>null,error=>error);
 assert.equal(failure.engineMissing,undefined);
 assert.match(failure.message,/timed out/);
});

test('a degraded renderer with the engine present stays a generic failure',async()=>{
 const {api,scripts}=graphicsModule();
 const pending=api.loadBabylon();
 scripts[0].onload();            // engine file arrived but never defined the global
 const failure=await pending.then(()=>null,error=>error);
 assert.equal(failure.engineMissing,undefined,'a loaded-but-broken engine is not a dependency problem');
 assert.match(failure.message,/unavailable/);
});

test('a missing dependency produces the explicit message, not the silent fallback',()=>{
 const {api,nodes,$}=graphicsModule();
 $('renderFallback').textContent=genericFallback;
 $('renderState').textContent='Initializing renderer';
 api.graphicsDegraded({engineMissing:true});
 const fallback=nodes.get('renderFallback');
 assert.equal(fallback.hidden,false,'the fallback panel must be shown');
 assert.notEqual(fallback.textContent,genericFallback,'the silent fallback text must be replaced');
 assert.match(fallback.textContent,new RegExp(remedy),'the message must name the exact remedy');
 assert.match(fallback.textContent,/not installed/);
 assert.match(fallback.textContent,/babylonjs\/babylon\.js/);
 assert.match(fallback.textContent,/README/,'the message must point at the documented step');
 // PRD-258 (S2-39) moved #renderState from a raw record to one catalog sentence, so the degraded heading
 // is t('renderUnavailable') here and the remedy lives on the fallback panel asserted above. The
 // catalog-bound shape is also pinned by tests/next-studio.test.mjs:220; this keeps it honest for the
 // dependency case specifically: a renamed key renders "[renderUnavailable]" and fails below.
 assert.equal(nodes.get('renderState').textContent,catalogs.en.renderUnavailable,
  'the degraded status line must be the catalog sentence, not the raw telemetry record');
 assert.equal(nodes.get('renderDetails').hidden,true,'the raw telemetry disclosure stays hidden while the renderer is degraded');
 assert.equal(fallback.dataset.authored,genericFallback,'the authored text is retained for other failures');
 // The remedy must be the documented command, not an invented one.
 assert.match(realRead('README.md'),new RegExp('`'+remedy.replace(/ /g,'\\ ')+'`'));
 assert.match(api.graphicsEngineMessage('../node_modules/babylonjs/babylon.js'),new RegExp(remedy));
});

test('a non-dependency failure keeps the honest generic fallback text',()=>{
 const {api,nodes,$}=graphicsModule();
 $('renderFallback').textContent=genericFallback;
 api.graphicsDegraded(new Error('Local graphics library unavailable'));
 assert.equal(nodes.get('renderFallback').textContent,genericFallback,'a WebGL failure must not be mislabelled as a missing dependency');
 assert.equal(nodes.get('renderState').textContent,catalogs.en.renderUnavailable,'the status line stays the catalog sentence in both degradation paths');
 assert.equal(nodes.get('renderFallback').hidden,false);
});

test('the real ensureGraphics catch routes through the degradation helper',()=>{
 const catchStart=appSource.indexOf('catch(e){if(appClosed)return;graphicsFailed=true');
 assert.ok(catchStart>0,'the graphics catch block must keep its failure bookkeeping');
 const window=appSource.slice(catchStart,catchStart+320);
 assert.match(window,/graphicsDegraded\(e\)/,'the catch must delegate the degradation to the tested helper');
 assert.match(window,/performance\.mark\('studio-renderer-unavailable'\)/);
 assert.match(window,/throw e;/,'the failure must stay observable to the caller');
 assert.doesNotMatch(window,/\$\('renderFallback'\)\.hidden|\$\('renderState'\)\.textContent=/,
  'the failure state must not be written directly, bypassing the helper');
});

test('the documented smoke run refuses a skipped install instead of accepting the fallback',()=>{
 // tools/browser-smoke.mjs is what `npm run smoke` executes after the start path in the README.
 const smoke=realRead('tools/browser-smoke.mjs');
 // LEAD-040: these branches were keyed off the localised sentences '3D unavailable · ' and
 // '3D unavailable', which PRD-258 stopped the app from writing, so the STUDIO-REV-000008 refusal could
 // never fire and this pin proved the text of a dead branch. Both are keyed off the machine hooks now.
 assert.match(smoke,/report\.engineMissing\)throw Error\('the admitted 3D engine is not installed[^']*'/,
  'the smoke must recognise the explicit not-installed state and refuse it, not record a tolerable fallback');
 assert.match(smoke,/npm ci --ignore-scripts/,'the refusal must name the remedy');
 // The pre-existing genuine-fallback tolerance must not have been removed.
 assert.match(smoke,/if\(report\.rendererState==='unavailable'\)\{assert\.equal\(await page\.locator\('#renderFallback'\)\.isVisible\(\),true\);report\.graphics='fallback only';\}/);
 // The load-bearing engine assertion: the same regex, still unconditional in the initialised branch,
 // and now fed by the non-localised hook. Losing any of the three would be weakening the instrument.
 assert.match(smoke,/assert\.match\(report\.renderer,\/WebGL\|WebGPU\/\)/);
 assert.match(smoke,/report\.renderer=await page\.locator\('#renderState'\)\.getAttribute\('data-engine'\)/,
  'the backend must be read from the machine hook, never from a localised status sentence');
 // Neither branch may key renderer state off user-facing copy again (prose about the retired literals in
 // the instrument's comments is allowed; a comparison against them is not).
 assert.doesNotMatch(smoke,/startsWith\('3D unavailable|report\.renderer===|report\.rendererStatusLine===|includes\('3D unavailable/,
  'no branch may match a localised render sentence');
 // And the wait must gate on a terminal state, not on the absence of a string the app no longer writes.
 assert.match(smoke,/waitForFunction\(\(\)=>\['idle','running','unavailable'\]\.includes\(document\.querySelector\('#renderState'\)\.dataset\.renderState\)/,
  'the smoke must wait for a terminal renderer state');
 assert.doesNotMatch(smoke,/Initializing renderer/,'the retired initializing literal must not gate the wait');
});

/* LEAD-044, the part this lane can hold without touching tools/: the retired sentence is only
   safely replaceable because the lifecycle it stood for is mirrored in machine state. That makes the
   wait list in tools/browser-smoke.mjs load-bearing for every instrument that copies it, so pin it
   against the app instead of against prose: the states an instrument may wait for must be exactly the
   terminal states studio/app.mjs paints. A new non-terminal or terminal state, or a wait list that
   drops 'unavailable' (which is the genuine-fallback path the smoke tolerates), fails here rather
   than as an unexplained 60s timeout on a Chromium leg. The two instruments still waiting on the
   retired literal — tools/accessibility-browser.mjs:63 and tools/r3b-demo-browser-verification.mjs:75
   — are outside this lane's ownership and are reported CROSS-LANE; this pin is what they must be
   converted to.
   CORRECTION, same wave: the tools lane named by the lead made that conversion, and the loop below now holds
   both of them to this list in the same commit that converts them. The paragraph above is kept as the record
   of why the pin existed before either instrument read it. */
test('the terminal renderer states an instrument waits on are exactly the states the app paints',()=>{
 // Read only the FIRST argument of each paintRenderHooks call: the later arguments carry unrelated
 // quoted words ('renderUnavailable', 'true', 'false') that are not lifecycle states.
 const painted=new Set();
 const needle='paintRenderHooks(';
 for(let i=appSource.indexOf(needle);i>=0;i=appSource.indexOf(needle,i+needle.length)){
  let depth=0,j=i+needle.length;
  for(;j<appSource.length;j++){const c=appSource[j];
   if(c==='('||c==='['||c==='{')depth++;
   else if(c===')'||c===']'||c==='}'){if(depth===0)break;depth--;}
   else if(c===','&&depth===0)break;}
  for(const q of appSource.slice(i+needle.length,j).matchAll(/'([a-z]+)'/g)) painted.add(q[1]);
 }
 const states=[...painted].filter((s)=>s!=='initializing').sort();
 assert.deepEqual(states,['idle','running','unavailable'],
  'the app must paint exactly the three terminal states the instruments wait for, plus initializing');
 assert.match(appSource,/paintRenderHooks\('initializing'/,'the non-terminal initializing state must stay distinguishable from a terminal one');
 const smoke=realRead('tools/browser-smoke.mjs');
 const waited=/waitForFunction\(\(\)=>\[([^\]]*)\]\.includes\(document\.querySelector\('#renderState'\)\.dataset\.renderState\)/.exec(smoke);
 assert.ok(waited,'the smoke must wait on the machine state list, not on text');
 const listed=waited[1].split(',').map((s)=>s.trim().replace(/^'|'$/g,'')).sort();
 assert.deepEqual(listed,[...states].sort(),
  'the smoke waits on '+JSON.stringify(listed)+' but the app paints '+JSON.stringify([...states].sort()));
 // LEAD-044, the two instruments converted onto this list by the tools lane: the same list is load-bearing
 // for them, so an app lifecycle change must not leave either waiting on a state that no longer exists. That
 // is exactly how both came to wait on a sentence the app stopped writing — nothing tied their wait to the
 // lifecycle, so the drift was silent. A converted instrument that drops a state fails here, legibly.
 const instrumentWait=/waitForFunction\(\(\)=>\[([^\]]*)\]\.includes\(document\.querySelector\('#renderState'\)\??\.dataset\.renderState\)/;
 for(const instrument of ['tools/accessibility-browser.mjs','tools/r3b-demo-browser-verification.mjs']){
  const source=realRead(instrument);
  assert.ok(source,instrument+' must be present for the instrument wait pin');
  const waitedOn=instrumentWait.exec(source);
  assert.ok(waitedOn,instrument+' must wait on the terminal data-render-state list, not on the absence of a localised sentence');
  const waits=waitedOn[1].split(',').map((s)=>s.trim().replace(/^'|'$/g,'')).sort();
  assert.deepEqual(waits,[...states].sort(),
   instrument+' waits on '+JSON.stringify(waits)+' but the app paints '+JSON.stringify([...states].sort()));
  assert.doesNotMatch(source,/Initializing renderer/,instrument+' must not wait on the retired initializing literal');
  assert.doesNotMatch(source,/startsWith\('3D unavailable|includes\('3D unavailable/,
   instrument+' must not key a branch off a localised render sentence');
 }
});

/* LEAD-044, the other half of the conversion: waiting for a terminal state only helps if the instrument then
   asserts on that state. A wait that lands on the machine hook and still compares prose is the original defect
   with a longer timeout — the retired r3b assertion passed on "Starting the 3D preview" because that sentence
   contains "3D". These pins hold the three reads the proven tools/browser-smoke.mjs form depends on. */
test('the converted instruments read the renderer off the machine hooks and refuse off the machine flag',()=>{
 const accessibility=realRead('tools/accessibility-browser.mjs');
 const r3b=realRead('tools/r3b-demo-browser-verification.mjs');
 for(const [name,source] of [['tools/accessibility-browser.mjs',accessibility],['tools/r3b-demo-browser-verification.mjs',r3b]]){
  assert.ok(source,name+' must be present for the machine-hook pin');
  assert.match(source,/getAttribute\('data-engine'\)/,
   name+' must read the backend off the data-engine hook, never off a localised status sentence');
  assert.match(source,/getAttribute\('data-render-state'\)/,
   name+' must record the lifecycle off the data-render-state hook');
  assert.match(source,/getAttribute\('data-engine-missing'\)==='true'/,
   name+' must key the skipped-install refusal off data-engine-missing, not off the localised refusal prefix');
 }
 assert.match(r3b,/report\.engineMissing\)throw Error\('the admitted 3D engine is not installed[^']*'/,
  'the r3b instrument must refuse a skipped install outright, as the smoke does');
 assert.match(r3b,/npm ci --ignore-scripts/,'the r3b refusal must name the remedy');
 // The retired form was a prose match on a variable that no longer exists; losing it must not be silent.
 assert.doesNotMatch(r3b,/assert\.match\(renderState,\/WebGL\|WebGPU\|renderer\|3D\//,
  'the r3b renderer leg must not claim a backend out of a localised sentence again');
 assert.match(r3b,/assert\.match\(renderEngine,\/WebGL\|WebGPU\/,/,
  'the r3b backend assertion must run on the data-engine hook with the smoke\'s regex');
 assert.match(accessibility,/assert\.equal\(report\.engineMissing,false,'the admitted 3D engine is not installed[^']*'/,
  'the accessibility instrument must record the skipped install as a FAIL finding rather than scanning an unrendered page silently');
 assert.match(accessibility,/npm ci --ignore-scripts/,'the accessibility refusal must name the remedy');
});

test('the browser instruments take their origin from the environment and keep the documented default',()=>{
 // LEAD-045. A browser instrument that hard-codes one loopback port cannot run concurrently with itself, and
 // the collision reads as a product defect: the wave-6 studio.browser lane lost a byte-match leg to another
 // lane's server on the same port. Two things must hold together, and this pins both — no instrument may bind
 // a bare literal origin, and the DEFAULT must stay the documented loopback port, because
 // .github/workflows/lab-browser.yml starts `node tools/serve.mjs 8760` and
 // tests/dev-server-compression.test.mjs:216 pins that literal (it is what keeps the smoke's Content-Encoding
 // assertion live). The natural long-term home for this leg is that census file, which this lane does not own;
 // it lands here because tests/graphics-runtime-engine.test.mjs is the only gate this lane may extend.
 const shared=['tools/browser-smoke.mjs','tools/accessibility-browser.mjs'];
 // LEAD-045 (wave 9). Measured at badcf6eb, these six instruments still hard-pinned
 // http://127.0.0.1:8760 with no override, which is exactly the collision this census exists to
 // prevent: a parallel lane serving its own worktree on the shared port turns a harness condition
 // into a byte-match "product defect". They now read the same two knobs, keep the same documented
 // default, publish the origin they used, and answer an unreachable server with the remedy.
 const converted=['tools/replay-browser-smoke.mjs','tools/visualization-qualification.mjs',
  'tools/wp09-asset-worker-browser.mjs','tools/wp09-browser-benchmark.mjs',
  'tools/wp09-virtual-browser.mjs','tools/wp09-windowed-browser.mjs'];
 for(const instrument of [...shared,...converted,'tools/r3b-demo-browser-verification.mjs']){
  const source=realRead(instrument);
  assert.ok(source,instrument+' must be present for the origin pin');
  assert.match(source,/process\.env\.ZARC_STUDIO_ORIGIN/,instrument+' must take the origin from ZARC_STUDIO_ORIGIN');
  assert.match(source,/process\.env\.ZARC_STUDIO_PORT/,instrument+' must take the loopback port from ZARC_STUDIO_PORT');
  assert.doesNotMatch(source,/const origin='http:/,instrument+' must not hard-code its origin again');
  assert.match(source,/\borigin,/,instrument+' must record the origin the run actually used in its report');
  assert.match(source,/index\.html; serve THIS checkout|the loopback static server did not come up at/,
   instrument+' must answer an unreachable server with the origin and the remedy, not an opaque fetch stack');
 }
 // The CI-driven instruments require a server that is already running, so their default is load-bearing
 // for the pinned workflow leg and may not drift away from the documented port.
 for(const instrument of [...shared,'tools/replay-browser-smoke.mjs','tools/visualization-qualification.mjs']){
  const source=realRead(instrument);
  assert.match(source,/'http:\/\/127\.0\.0\.1:8760'/,instrument+' must keep the documented loopback origin as its default');
 }
 // r3b self-hosts, so it takes an OS-assigned loopback port when the operator names none. The census that
 // forbids numeric .listen()/.bind() covers tests/**; this is the tools-side counterpart, listening on 0.
 const r3b=realRead('tools/r3b-demo-browser-verification.mjs');
 assert.match(r3b,/process\.env\.R3B_ORIGIN/,'the existing --origin/R3B_ORIGIN contract must survive');
 assert.match(r3b,/\.listen\(0,'127\.0\.0\.1'/,'the self-hosted port must be OS-assigned, never a fixed literal');
 assert.doesNotMatch(r3b,/'http\.server','\d+'/,'the self-started server must not be pinned to a hard-coded port');
 assert.match(r3b,/assert\.ok\(originPort,/,
  'a self-hosted origin must carry an explicit port before a server is started on it');
});

test('the renderer lifecycle is mirrored on non-localised machine hooks',()=>{
 assert.equal(Object.keys(renderTierKeys).length,4,'the injected tier map must still cover the four advertised tiers');
 // Degraded with the engine installed: terminal, no backend claimed, and NOT the dependency refusal.
 const {api,nodes}=graphicsModule();
 api.graphicsDegraded(new Error('Local graphics library unavailable'));
 const degraded=nodes.get('renderState');
 assert.equal(degraded.dataset.renderState,'unavailable','degradation is a terminal state an instrument may wait on');
 assert.equal(degraded.dataset.engine,'','a degraded renderer must not claim a backend it does not have');
 assert.equal(degraded.dataset.engineMissing,'false','a WebGL failure must not be mislabelled as the dependency refusal');
 // STUDIO-REV-000008: the uninstalled engine stays distinguishable without reading any user-facing copy.
 const {api:refusal,nodes:refusalNodes}=graphicsModule();
 refusal.graphicsDegraded({engineMissing:true});
 assert.equal(refusalNodes.get('renderState').dataset.renderState,'unavailable');
 assert.equal(refusalNodes.get('renderState').dataset.engineMissing,'true','the skipped-install refusal must be machine-visible');
 // The hooks carry no localised text in any locale, which is exactly why the instrument reads them.
 assert.doesNotMatch(String(degraded.dataset.renderState),/预览|Vorschau|プレビュー/,'the hook is state, not copy');
});

test('a live renderer paints the backend token on the hook while the sentence stays catalog copy',()=>{
 const {api,nodes}=graphicsModule();
 api.reportRenderStatus({backend:'WebGL2',idle:true,fps:0,qualityTier:'software-minimum',configuration:'2',requestedAvailable:true,detail:'low'});
 const state=nodes.get('renderState');
 assert.equal(state.dataset.renderState,'idle','an initialised-but-idle renderer is terminal for the instrument');
 assert.equal(state.dataset.engine,'WebGL2','the browser instruments read the backend off this hook');
 assert.equal(Object.hasOwn(state.dataset,'engineMissing'),false,'a live renderer must not carry the refusal flag');
 assert.doesNotMatch(state.textContent,/WebGL|WebGPU/,'the visible sentence stays human copy, never the raw record');
 api.reportRenderStatus({backend:'WebGL2',idle:false,fps:60,qualityTier:'standard-engineering',configuration:'balanced',requestedAvailable:true,detail:'high'});
 assert.equal(state.dataset.renderState,'running','drawing frames is a distinct terminal state from idle');
 assert.equal(state.dataset.engine,'WebGL2');
 // A status that reports no backend must not invent one: the instrument assertion then fails loudly.
 api.reportRenderStatus({idle:false,fps:30,qualityTier:'standard-engineering',configuration:'balanced',requestedAvailable:true});
 assert.equal(nodes.get('renderState').dataset.engine,'','an absent backend token stays absent rather than being guessed');
});

test('the fallback element the degradation helper writes to exists in the served document',()=>{
 const page=realRead('index.html');
 const fallback=/<div id="renderFallback"[^>]*>([^<]*)</.exec(page);
 assert.ok(fallback,'index.html must carry the fallback element');
 assert.equal(fallback[1],genericFallback,'the authored fallback text the helper preserves must match the document');
 assert.doesNotMatch(page,/npm ci/,/the unrun app must not hard-code a remedy it cannot know/);
});
