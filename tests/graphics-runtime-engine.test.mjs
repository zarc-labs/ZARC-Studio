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
 const api=new Function('document','$','setTimeout','clearTimeout','__baseHref','globalThis','t',
  block.replace('import.meta.url','__baseHref')+'\nreturn {graphicsEnginePath,graphicsInstallCommand,graphicsEngineMessage,graphicsDegraded,loadBabylon};')(
  document,$,(fn,ms)=>{timers.push({fn,ms});return timers.length},()=>{},baseHref,{BABYLON},harnessT);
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
 assert.match(smoke,/startsWith\('3D unavailable · '\)/,'the smoke must recognise the explicit not-installed state');
 assert.match(smoke,/throw Error\('the admitted 3D engine is not installed[^']*'/,'and refuse it rather than recording a tolerable fallback');
 assert.match(smoke,/npm ci --ignore-scripts/,'the refusal must name the remedy');
 // The pre-existing genuine-fallback tolerance must not have been removed.
 assert.match(smoke,/if\(report\.renderer==='3D unavailable'\)\{assert\.equal\(await page\.locator\('#renderFallback'\)\.isVisible\(\),true\);report\.graphics='fallback only';\}/);
 assert.match(smoke,/assert\.match\(report\.renderer,\/WebGL\|WebGPU\/\)/);
});

test('the fallback element the degradation helper writes to exists in the served document',()=>{
 const page=realRead('index.html');
 const fallback=/<div id="renderFallback"[^>]*>([^<]*)</.exec(page);
 assert.ok(fallback,'index.html must carry the fallback element');
 assert.equal(fallback[1],genericFallback,'the authored fallback text the helper preserves must match the document');
 assert.doesNotMatch(page,/npm ci/,/the unrun app must not hard-code a remedy it cannot know/);
});
