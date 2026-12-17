// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* STUDIO-REV-000002: the package manifest must never advertise an entry that the
 admitted dependency inventory cannot run. Derives the rule from package.json,
 package-lock.json and the entry source instead of hard-coding the electron case,
 so any unbacked runtime that is not declared candidate-only is refused. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {dirname,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const readText=path=>readFileSync(resolve(root,path),'utf8');
const readJson=path=>JSON.parse(readText(path));
const manifest=readJson('package.json');
const lock=readJson('package-lock.json');
const catalog=readJson('architecture/reuse-catalog.json');
const stack=readJson('architecture/platform-stack.json');
const hostTools=new Set(['node','npm','npx','python','python3','bash','sh','git']);
const candidateKey=/(^|[-:])candidate([-:]|$)/;
const admittedNames=new Set([...Object.keys(manifest.dependencies||{}),
 ...Object.keys(lock.packages||{}).filter(p=>p.startsWith('node_modules/')&&!p.includes('/',14))]);

const segments=command=>command.split(/(?:&&|\|\||[;|])/).map(part=>part.trim()).filter(Boolean);
function commandRuntimes(command){
 const binaries=[];
 for(const segment of segments(command)){
  const tokens=segment.split(/\s+/);let index=0;
  while(index<tokens.length&&/^[A-Za-z_][A-Za-z0-9_]*=/.test(tokens[index]))index+=1;
  const token=tokens[index];if(!token)continue;
  if(/^[./]/.test(token)||token.includes('\\')||/\.(?:mjs|cjs|js|py|sh)$/.test(token)){if(!existsSync(resolve(root,token)))binaries.push(token);continue;}
  binaries.push(token.replace(/^[^/]*\//,''));
 }
 return binaries;
}
function bareSpecifiers(path){
 if(!existsSync(resolve(root,path)))return[];
 const source=readText(path);const found=new Set();
 for(const match of source.matchAll(/(?:\bfrom|\bimport|\brequire)\s*\(?\s*['"]([^'"]+)['"]/g)){
  const spec=match[1];
  if(spec.startsWith('.')||spec.startsWith('/')||spec.startsWith('node:'))continue;
  found.add(spec.startsWith('@')?spec.split('/').slice(0,2).join('/'):spec.split('/')[0]);
 }
 return [...found];
}
export function entrypointProblems(pkg,{admitted=admittedNames,exists=existsSync}= {}){
 const problems=[];const candidate=pkg.desktopCandidate;const product=pkg.productEntrypoint;const present=p=>exists(resolve(root,p));
 const listed=(block,field)=>block&&Array.isArray(block[field])?block[field]:[];
 for(const [key,command]of Object.entries(pkg.scripts||{})){
  for(const binary of commandRuntimes(command)){
   if(hostTools.has(binary)||admitted.has(binary))continue;
   const declared=!!candidate&&candidate.status==='candidate-only'&&candidateKey.test(key)&&listed(candidate,'scripts').includes(key);
   if(!declared)problems.push('script "'+key+'" runs '+binary+', which no admitted dependency provides, without a candidate-only declaration');
  }
 }
 if(typeof pkg.main==='string'){
  const unbacked=bareSpecifiers(pkg.main).filter(spec=>!admitted.has(spec));
  const declared=pkg.mainStatus==='candidate-only'&&!!candidate&&candidate.status==='candidate-only'&&candidate.module===pkg.main&&present(pkg.main);
  if(unbacked.length&&!declared)problems.push('main "'+pkg.main+'" imports '+unbacked.join(', ')+', which no admitted dependency provides, and is not declared candidate-only');
 }
 if(candidate){
  if(candidate.status!=='candidate-only')problems.push('desktopCandidate.status must be candidate-only');
  const runtimeAdmitted=admitted.has(candidate.runtime);
  if(candidate.runtimeAdmitted!==runtimeAdmitted)problems.push('desktopCandidate.runtimeAdmitted contradicts the dependency inventory for '+candidate.runtime);
  if(candidate.launchableFromCleanClone!==runtimeAdmitted)problems.push('desktopCandidate.launchableFromCleanClone contradicts the dependency inventory for '+candidate.runtime);
  if(!present(candidate.module))problems.push('desktopCandidate.module is missing: '+candidate.module);
  else if(!bareSpecifiers(candidate.module).includes(candidate.runtime))problems.push('desktopCandidate.runtime '+candidate.runtime+' is not imported by '+candidate.module);
  for(const key of listed(candidate,'scripts'))if(!(key in (pkg.scripts||{})))problems.push('desktopCandidate.scripts names no real script: '+key);
  for(const doc of listed(candidate,'documented'))if(!present(doc))problems.push('desktopCandidate.documented is missing: '+doc);
  if(!/admission/i.test(candidate.reason||'')||!candidate.blocker)problems.push('desktopCandidate must state the reason and the pending binary admission blocker');
 }
 if(!product)problems.push('package.json declares no productEntrypoint');
 else{
  for(const key of ['defaultScript','trustedHostScript'])if(!(product[key]in (pkg.scripts||{})))problems.push('productEntrypoint.'+key+' names no real script: '+product[key]);
  const start=(pkg.scripts||{})[product.defaultScript]||'';const url=product.url||'';
  const port=url.match(/:(\d+)\/?$/)?.[1];
  if(!/^http:\/\/127\.0\.0\.1$/.test(url.replace(/:\d+\/?$/,'')))problems.push('productEntrypoint.url is not loopback: '+url);
  if(!port||!start.includes(port)||!/127\.0\.0\.1/.test(start))problems.push('productEntrypoint.url does not match the loopback start command');
  for(const field of ['workspaceDocument','hostModule']){
   const path=product[field];
   if(!path)problems.push('productEntrypoint.'+field+' is missing');
   else if(!present(path))problems.push('productEntrypoint.'+field+' is missing on disk: '+path);
  }
  for(const path of listed(product,'documented'))if(!present(path))problems.push('productEntrypoint.documented is missing: '+path);
  if(product.hostModule!==undefined&&product.hostModule===(candidate||{}).module)problems.push('the candidate entry cannot also be the product host');
  for(const key of listed(product,'scripts'))if(!(key in (pkg.scripts||{})))problems.push('productEntrypoint.scripts names no real script: '+key);
 }
 return problems;
}

test('package.json declares no entry that the admitted dependency inventory cannot run',()=>{
 assert.deepEqual(entrypointProblems(manifest),[]);
});

test('a desktop script or main entry relabelled back to a product claim is refused',()=>{
 const reverted=JSON.parse(JSON.stringify(manifest));delete reverted.scripts['start:desktop-candidate'];
 reverted.scripts['start:desktop']=manifest.scripts['start:desktop-candidate'];
 assert.match(entrypointProblems(reverted).join('\n'),/start:desktop/);

 const silentMain=JSON.parse(JSON.stringify(manifest));delete silentMain.mainStatus;
 assert.match(entrypointProblems(silentMain).join('\n'),/main .*desktop\/native-shell\.mjs.*candidate-only/);
 const undeclaredMain=JSON.parse(JSON.stringify(manifest));delete undeclaredMain.desktopCandidate;
 assert.match(entrypointProblems(undeclaredMain).join('\n'),/main .*desktop\/native-shell\.mjs.*electron/);

 const admittedLie=JSON.parse(JSON.stringify(manifest));admittedLie.desktopCandidate.runtimeAdmitted=true;
 assert.match(entrypointProblems(admittedLie).join('\n'),/runtimeAdmitted contradicts the dependency inventory/);
 const launchLie=JSON.parse(JSON.stringify(manifest));launchLie.desktopCandidate.launchableFromCleanClone=true;
 assert.match(entrypointProblems(launchLie).join('\n'),/launchableFromCleanClone contradicts the dependency inventory/);

 const missingHost=JSON.parse(JSON.stringify(manifest));missingHost.productEntrypoint.hostModule='desktop/no-such-host.mjs';
 assert.match(entrypointProblems(missingHost).join('\n'),/productEntrypoint\.hostModule is missing on disk/);
 const noProduct=JSON.parse(JSON.stringify(manifest));delete noProduct.productEntrypoint;
 assert.match(entrypointProblems(noProduct).join('\n'),/no productEntrypoint/);
 const unlisted=JSON.parse(JSON.stringify(manifest));unlisted.desktopCandidate.scripts=[];
 assert.match(entrypointProblems(unlisted).join('\n'),/start:desktop-candidate/);

 const granted=entrypointProblems(manifest,{admitted:new Set([...admittedNames,'electron'])});
 assert.deepEqual(granted.filter(problem=>/start:desktop-candidate/.test(problem)),[]);
});

test('the documented product start path resolves on disk',()=>{
 const product=manifest.productEntrypoint;
 assert.equal(manifest.scripts[product.defaultScript],'python -m http.server 8760 --bind 127.0.0.1');
 assert.equal(product.url,'http://127.0.0.1:8760/');
 assert.equal(manifest.scripts[product.trustedHostScript],'node '+product.hostModule);
 assert.equal(stack.selection,'browser-node-loopback');
 assert.equal(stack.launch.script,manifest.scripts[product.trustedHostScript]);
 const page=readText(product.workspaceDocument);
 const served=[...page.matchAll(/<script[^>]*src="([^"]+\.mjs)"/g)].map(match=>match[1]);
 assert.ok(served.length,'the product workspace document serves no module entry');
 for(const module of served)assert.ok(existsSync(resolve(root,module)),'served module is missing: '+module);
 assert.equal(existsSync(resolve(root,stack.launch.renderer)),true);
});

test('electron stays uninstalled and the reviewed stack keeps it deferred',()=>{
 assert.equal('electron'in manifest.dependencies,false);
 assert.equal('electron'in (lock.packages||{}),false);
 assert.equal([...admittedNames].includes('electron'),false);
 const electron=(stack.candidates||[]).find(candidate=>candidate.id==='electron');
 assert.equal(electron.state,'deferred-candidate');
 assert.equal(stack.qualification.nativeFramework,'NOT_QUALIFIED');
 assert.equal(stack.qualification.productAcceptance,'NOT_RUN');
});

test('the retained native shell stays classified candidate-only in the review record',()=>{
 const entry=(catalog.components||[]).find(component=>component.id==='native-shell-candidate');
 assert.ok(entry,'the reuse catalog no longer records the native shell candidate');
 assert.equal(entry.decision,'retain-only');
 assert.deepEqual(entry.paths,['desktop/native-shell.mjs']);
 assert.ok(entry.tests.includes('tests/package-entrypoint-declaration.test.mjs'),
  'the reuse catalog entry must name this manifest review');
 assert.match(entry.rationale,/candidate-only/);
});

test('the project and desktop documentation state the product/candidate split',()=>{
 const staleDesktopCommand=/(?:npm run start:desktop(?!-candidate)|npm\s+run\s+start:desktop$)/m;
 for(const path of ['README.md','desktop/README.md']){
  const doc=readText(path);
  assert.ok(doc.includes('npm run start:desktop-candidate'),path+' does not name the candidate launch script');
  assert.doesNotMatch(doc,staleDesktopCommand,path+' still refers to the removed start:desktop script');
 }
 const readme=readText('README.md');
 assert.match(readme,/npm start/);
 assert.match(readme,/127\.0\.0\.1:8760/);
 assert.match(readme,/candidate/i);
 assert.match(readme,/admission/i);
 const desktop=readText('desktop/README.md');
 assert.match(desktop,/not installed/i);
 assert.match(desktop,/NOT_QUALIFIED|not qualified/i);
});
