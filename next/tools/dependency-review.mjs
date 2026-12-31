// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2026 ZARC Labs
// Mechanical candidate supply-path inventory only. Never mints an OWNER record.
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {resolve} from "node:path";
import {fileURLToPath,pathToFileURL} from "node:url";
const sha=bytes=>createHash("sha256").update(bytes).digest("hex");
const exact=/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;
const integrity=/^sha512-[A-Za-z0-9+/]{86}==$/;
const object=value=>value!==null&&typeof value==="object"&&!Array.isArray(value);
const sorted=value=>JSON.stringify(Object.entries(value??{}).sort(([a],[b])=>a.localeCompare(b)));
export function inspectCandidateDependencies(manifestBytes,lockBytes){
 const manifest=JSON.parse(manifestBytes),lock=JSON.parse(lockBytes),findings=[],packages=[];
 const add=(code,path)=>findings.push({code,path});
 if(!object(manifest)||!object(lock)||lock.lockfileVersion!==3||!object(lock.packages)||!object(lock.packages[""]))throw Error("Expected npm lockfile v3 and manifest objects");
 const root=lock.packages[""];
 if(root.name!==manifest.name||root.version!==manifest.version||lock.name!==manifest.name||lock.version!==manifest.version)add("ROOT_IDENTITY_MISMATCH","");
 for(const scope of ["dependencies","devDependencies"]){
  if(sorted(root[scope])!==sorted(manifest[scope]))add("DECLARATION_MISMATCH",scope);
  for(const [name,version] of Object.entries(manifest[scope]??{})){
   if(!exact.test(version)||lock.packages["node_modules/"+name]?.version!==version)add("DIRECT_VERSION_NOT_EXACT",name);
  }
 }
 for(const [path,pkg] of Object.entries(lock.packages)){
  if(!path)continue;
  if(!path.startsWith("node_modules/")||!object(pkg)||pkg.link||typeof pkg.version!=="string"||!exact.test(pkg.version)){add("UNADMITTED_PACKAGE_SHAPE",path);continue}
  let source="MISSING_OR_UNADMITTED";
  try{
   const url=new URL(pkg.resolved);
   if(url.protocol==="https:"&&url.hostname==="registry.npmjs.org"&&!url.port&&!url.username&&!url.password&&!url.search&&!url.hash&&url.pathname.endsWith(".tgz"))source="NPM_REGISTRY_HTTPS";
  }catch{}
  if(source!=="NPM_REGISTRY_HTTPS")add("MISSING_OR_UNADMITTED_TARBALL",path);
  if(typeof pkg.integrity!=="string"||!integrity.test(pkg.integrity))add("MISSING_OR_INVALID_SHA512",path);
  packages.push({path,version:pkg.version,source,integrity:integrity.test(pkg.integrity??"")?"SHA512_DECLARED":"MISSING_OR_INVALID",license:typeof pkg.license==="string"?pkg.license:null,dev:pkg.dev===true,optional:pkg.optional===true,installScript:pkg.hasInstallScript===true});
 }
 return {schema:"zarc-studio.candidate-dependency-review/1",manifestSha256:sha(manifestBytes),lockSha256:sha(lockBytes),direct:{runtime:manifest.dependencies??{},development:manifest.devDependencies??{}},packages,findings,
  mechanicalIntegrity:findings.length?"INCOMPLETE":"DECLARATIONS_PRESENT",ownerDecision:"NOT_SUPPLIED",
  acceptance:"NOT RUN",limitations:"Mechanical lock inventory only. Does not fetch or verify tarball bytes, scan vulnerabilities, decide licenses, authenticate an owner or approve dependency admission."};
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
 try{
  const args=process.argv.slice(2);
  if(args.length>1)throw Error("Usage: node next/tools/dependency-review.mjs [candidate-directory]");
  const dir=args[0]?resolve(args[0]):fileURLToPath(new URL("../",import.meta.url));
  const result=inspectCandidateDependencies(readFileSync(resolve(dir,"package.json")),readFileSync(resolve(dir,"package-lock.json")));
  console.log(JSON.stringify(result,null,2));process.exitCode=result.findings.length?1:0;
 }catch(error){console.error(String(error));process.exitCode=2}
}
