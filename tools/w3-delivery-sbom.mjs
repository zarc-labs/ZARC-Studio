/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// W3-DELIVERY: software bill of materials (mission §50, S50-18).
//
// Derives a deterministic SBOM from the admitted dependency inventory:
// package-lock.json (the pinned lockfile npm ci installs from) and the root
// package.json license declaration. Output is sorted by component name and
// carries no run clock, so the same lockfile always yields the same document.
//
// The lockfile records name, version, resolved location and integrity for each
// package but no license field; licenses are therefore reported as
// UNDECLARED_IN_LOCKFILE rather than invented. The root package's Apache-2.0
// declaration is the only license this repository actually states.
//
// Usage:
//   node tools/w3-delivery-sbom.mjs            print the SBOM to stdout
//   node tools/w3-delivery-sbom.mjs --out FILE write the SBOM to FILE
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync} from 'node:fs';
import {dirname,resolve} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {parseArgs} from 'node:util';

const ROOT=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const sha256=text=>createHash('sha256').update(text).digest('hex');

export function buildSbom({lockText,packageText}){
 let lock,root;
 try{lock=JSON.parse(lockText);}catch{throw Error('package-lock.json is not valid JSON');}
 try{root=JSON.parse(packageText);}catch{throw Error('package.json is not valid JSON');}
 if(!lock||lock.lockfileVersion===undefined)throw Error('lockfile has no lockfileVersion');
 const packages=lock.packages;
 if(!packages||typeof packages!=='object')throw Error('lockfile has no packages map');
 const components=[];
 for(const [key,value]of Object.entries(packages)){
  if(!key.startsWith('node_modules/'))continue; // only installed dependency entries
  const name=key.slice('node_modules/'.length);
  if(!name||name.includes('/'))continue; // skip nested/aliased entries rather than guess
  const component={name,version:typeof value.version==='string'?value.version:'UNPINNED',license:'UNDECLARED_IN_LOCKFILE'};
  if(typeof value.resolved==='string')component.resolved=value.resolved;
  if(typeof value.integrity==='string')component.integrity=value.integrity;
  components.push(component);
 }
 components.sort((a,b)=>Buffer.compare(Buffer.from(a.name),Buffer.from(b.name)));
 const lockSha=sha256(lockText);
 return {
  schema:1,
  product:typeof root.name==='string'?root.name:'unknown',
  version:typeof root.version==='string'?root.version:'unknown',
  rootLicense:typeof root.license==='string'?root.license:'UNDECLARED',
  lockfileVersion:lock.lockfileVersion,
  lockfileSha256:lockSha,
  componentCount:components.length,
  generatedBy:'tools/w3-delivery-sbom.mjs',
  note:'Derived from the admitted package-lock.json inventory. The lockfile carries no license metadata, so dependency licenses are reported as undeclared, not assumed. No release or qualification claim.',
  components,
 };
}

export function sbomText(sbom){return JSON.stringify(sbom,null,2)+'\n';}

if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
 const {values:options}=parseArgs({options:{out:{type:'string'}},strict:true});
 try{
  const sbom=buildSbom({
   lockText:readFileSync(resolve(ROOT,'package-lock.json'),'utf8'),
   packageText:readFileSync(resolve(ROOT,'package.json'),'utf8'),
  });
  const text=sbomText(sbom);
  if(options.out){writeFileSync(resolve(options.out),text);console.log(`wrote ${options.out} (${sbom.componentCount} components)`);}
  else process.stdout.write(text);
 }catch(error){
  console.error(`w3-delivery-sbom: ${error.message}`);
  process.exitCode=1;
 }
}