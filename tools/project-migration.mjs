/* SPDX-License-Identifier: Apache-2.0 */
// PRJ-014: explicit offline migration admission; no implicit downgrade or guessed legacy mapping.
import {createHash} from 'node:crypto';
import {openSync,readSync,closeSync,fstatSync,constants} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {SchemaRegistry} from '../core/schema.mjs';
import {parseProject,serializeProject,MAX_PROJECT_BYTES,PROJECT_CONFIGURATION_FIELDS} from '../lab/project.mjs';
const schema='studio-project';
const hash=text=>createHash('sha256').update(text,'utf8').digest('hex');
const registry=new SchemaRegistry();
registry.register(schema,1,{validate(document){
 try{
  if(!document||typeof document!=='object'||Array.isArray(document)||Object.keys(document).length!==PROJECT_CONFIGURATION_FIELDS.length||!PROJECT_CONFIGURATION_FIELDS.every(k=>Object.hasOwn(document,k)))return 'Unknown or missing project fields; refuse to discard data';
  parseProject(JSON.stringify(document));return true;
 }catch(error){return error.message}
}});
export function previewProjectMigration(text,target){
 if(typeof text!=='string'||Buffer.byteLength(text,'utf8')>MAX_PROJECT_BYTES)throw Error('Project migration input exceeds byte limit or is not text');
 if(!Number.isSafeInteger(target)||target<1)throw Error('Explicit positive target version required');
 const source=JSON.parse(text);
 const migrated=registry.migrate(schema,source,target);
 const canonical=serializeProject(migrated.document);
 return {schema:'zarc-studio.project-migration-preview/1',sourceSha256:hash(text),candidateSha256:hash(canonical),from:migrated.from,to:migrated.to,steps:migrated.applied,configuration:parseProject(canonical),status:migrated.applied.length?'MIGRATION_PREVIEW':'VALIDATED_SAME_VERSION',acceptance:'NOT RUN'};
}
function readLocal(path){
 const fd=openSync(path,constants.O_RDONLY|(constants.O_NONBLOCK??0));
 try{
  if(!fstatSync(fd).isFile())throw Error('Expected regular input file');
  const bytes=Buffer.alloc(MAX_PROJECT_BYTES+1);let n=0;
  while(n<bytes.length){const count=readSync(fd,bytes,n,bytes.length-n,null);if(!count)break;n+=count}
  if(n>MAX_PROJECT_BYTES)throw Error('Input exceeds byte limit');
  return new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes.subarray(0,n));
 }finally{closeSync(fd)}
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
 try{
  const args=process.argv.slice(2);
  if(args.length!==2||!/^[1-9]\d*$/.test(args[1]))throw Error('Usage: node tools/project-migration.mjs PROJECT_JSON TARGET_VERSION');
  console.log(JSON.stringify(previewProjectMigration(readLocal(args[0]),Number(args[1])),null,2));
 }catch(e){console.error(e.message);process.exitCode=1}
}
