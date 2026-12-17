/* SPDX-License-Identifier: Apache-2.0
 * SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
 * PRJ-016: portable directory declarations only. Never resolves or opens files. */
export const PORTABLE_PROJECT_PATHS_SCHEMA='zarc-studio.project-directory-paths/1';
const MAX_PATHS=8,MAX_LENGTH=240,MAX_SEGMENTS=12,MAX_SEGMENT=64;
const reserved=/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i;
export function validatePortableProjectPath(value){
 if(typeof value!=='string'||value.length<1||value.length>MAX_LENGTH)throw Error('Invalid portable project directory path length');
 const segments=value.split('/');
 if(segments.length>MAX_SEGMENTS||segments.some(s=>s.length>MAX_SEGMENT||! /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(s)||s.endsWith('.')||reserved.test(s)))throw Error('Invalid portable project directory segment');
 return value;
}
export function createPortableProjectPaths(paths){
 if(!Array.isArray(paths)||paths.length<1||paths.length>MAX_PATHS)throw Error('Expected 1–8 project directory paths');
 const admitted=[],folded=[];
 for(const raw of paths){
  const path=validatePortableProjectPath(raw),key=path.toLowerCase();
  if(folded.some(p=>p===key||p.startsWith(key+'/')||key.startsWith(p+'/')))throw Error('Overlapping or duplicate portable project directories');
  admitted.push(path);folded.push(key);
 }
 return {schema:PORTABLE_PROJECT_PATHS_SCHEMA,paths:admitted};
}
export function parsePortableProjectPaths(text){
 if(typeof text!=='string'||text.length>4096)throw Error('Invalid portable project paths document size');
 let value;try{value=JSON.parse(text)}catch{throw Error('Malformed portable project paths JSON')}
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).length!==2||value.schema!==PORTABLE_PROJECT_PATHS_SCHEMA||!Object.hasOwn(value,'paths'))throw Error('Unsupported portable project paths document');
 return createPortableProjectPaths(value.paths);
}
