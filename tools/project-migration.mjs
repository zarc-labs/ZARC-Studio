/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// PRJ-014: explicit offline migration admission; no implicit downgrade or guessed legacy mapping.
// Schema-shape detection distinguishes the current 11-field configuration from
// the legacy 9-field configuration (no scene/environment) and migrates the
// legacy shape deterministically through the studio's own admission. Dry-run
// preview and bounded apply with written-digest verification are both exposed;
// incompatible sources are refused, never silently discarded.
import {createHash} from 'node:crypto';
import {openSync,readSync,closeSync,fstatSync,constants,writeFileSync} from 'node:fs';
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
const CURRENT_FIELDS=PROJECT_CONFIGURATION_FIELDS;
const LEGACY_FIELDS=PROJECT_CONFIGURATION_FIELDS.filter(field=>field!=='scene'&&field!=='environment');
// Shape-based schema/version detection: the document version field stays 1 in
// both shapes; the field set distinguishes them. Anything else is unknown.
function detectProjectSchema(document){
 if(!document||typeof document!=='object'||Array.isArray(document))return 'unknown';
 const keys=Object.keys(document);
 if(keys.length===CURRENT_FIELDS.length&&CURRENT_FIELDS.every(field=>Object.hasOwn(document,field)))return 'current-configuration/1';
 if(keys.length===LEGACY_FIELDS.length&&LEGACY_FIELDS.every(field=>Object.hasOwn(document,field)))return 'legacy-configuration/1';
 return 'unknown';
}
function migrateText(text,target){
 const source=JSON.parse(text);
 const shape=detectProjectSchema(source);
 if(shape==='current-configuration/1'){
  const migrated=registry.migrate(schema,source,target);
  const canonical=serializeProject(migrated.document);
  return {canonical,migrated,steps:migrated.applied,status:migrated.applied.length?'MIGRATION_PREVIEW':'VALIDATED_SAME_VERSION'};
 }
 if(shape==='legacy-configuration/1'){
  // Deterministic transformation: parseProject materializes the scene and
  // environment defaults through the studio's own admission, then the document
  // is canonicalised. No field is invented beyond those defaults.
  const migrated=parseProject(text);
  const canonical=serializeProject(migrated);
  return {canonical,migrated,steps:['materialize-scene-default','materialize-environment-default'],status:'MIGRATION_PREVIEW'};
 }
 throw Error('Unknown or missing project fields; refuse to discard data');
}
export function previewProjectMigration(text,target=1){
 if(typeof text!=='string'||Buffer.byteLength(text,'utf8')>MAX_PROJECT_BYTES)throw Error('Project migration input exceeds byte limit or is not text');
 if(!Number.isSafeInteger(target)||target<1)throw Error('Explicit positive target version required');
 if(target!==1)throw Error('Only target version 1 is admitted; no higher project schema exists');
 const {canonical,migrated,steps,status}=migrateText(text,target);
 return {schema:'zarc-studio.project-migration-preview/1',sourceSha256:hash(text),candidateSha256:hash(canonical),
  from:migrated.from??1,to:migrated.to??1,steps,configuration:parseProject(canonical),status,acceptance:'NOT RUN'};
}
// Bounded apply: preview first, refuse an existing output, write the canonical
// candidate and verify the written file digest against the preview candidate.
export function applyProjectMigration(text,outputPath,target=1){
 const preview=previewProjectMigration(text,target);
 if(typeof outputPath!=='string'||!outputPath)throw Error('Explicit output path required');
 const {canonical}=migrateText(text,target);
 try{writeFileSync(outputPath,canonical,{flag:'wx'})}
 catch(error){
  if(error.code==='EEXIST')throw Error('Output already exists; refuse to overwrite');
  throw error;
 }
 const written=readLocal(outputPath);
 parseProject(written);
 const writtenSha256=hash(written);
 if(writtenSha256!==preview.candidateSha256)throw Error('Migrated output digest does not match the preview candidate');
 return {...preview,schema:'zarc-studio.project-migration-result/1',outputPath,writtenSha256,verified:true};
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
  const apply=args[2]==='--apply';
  if(apply){
   if(args.length!==4||!/^[1-9]\d*$/.test(args[1]))throw Error('Usage: node tools/project-migration.mjs PROJECT_JSON TARGET_VERSION --apply OUTPUT_PATH');
   console.log(JSON.stringify(applyProjectMigration(readLocal(args[0]),args[3],Number(args[1])),null,2));
  }else{
   if(args.length!==2||!/^[1-9]\d*$/.test(args[1]))throw Error('Usage: node tools/project-migration.mjs PROJECT_JSON TARGET_VERSION [--apply OUTPUT_PATH]');
   console.log(JSON.stringify(previewProjectMigration(readLocal(args[0]),Number(args[1])),null,2));
  }
 }catch(e){console.error(e.message);process.exitCode=1}
}