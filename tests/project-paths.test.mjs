/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {createPortableProjectPaths,parsePortableProjectPaths,validatePortableProjectPath,PORTABLE_PROJECT_PATHS_SCHEMA} from '../core/portable-project-paths.mjs';
import {runProjectPaths} from '../cli/project-paths.mjs';
test('PRJ-016 portable paths preserve spelling, order and deterministic round trip',()=>{
 const paths=['projects/Vehicle-A','projects/Vehicle-B','Reference_1'],report=createPortableProjectPaths(paths);
 assert.deepEqual(report,{schema:PORTABLE_PROJECT_PATHS_SCHEMA,paths});
 assert.deepEqual(parsePortableProjectPaths(JSON.stringify(report)),report);
 paths[0]='changed';assert.equal(report.paths[0],'projects/Vehicle-A');
});
test('PRJ-016 refuses nonportable or ambiguous declarations',()=>{
 for(const value of ['',null,'/absolute','../parent','a/../b','a//b','a/','a\\b','C:drive','a/CON.txt','a/LPT1','a.','a ','a:b','a/%2e','a/é','.hidden','a'.repeat(65)])assert.throws(()=>validatePortableProjectPath(value),undefined,String(value));
 for(const values of [[],['a','A'],['a','a/b'],['a/b','A'],Array(2),Array.from({length:9},(_,i)=>'p'+i)])assert.throws(()=>createPortableProjectPaths(values));
 assert.throws(()=>parsePortableProjectPaths('{"schema":"bad","paths":["a"]}'));
 assert.throws(()=>parsePortableProjectPaths(JSON.stringify({schema:PORTABLE_PROJECT_PATHS_SCHEMA,paths:['a'],extra:true})));
 assert.throws(()=>parsePortableProjectPaths(' '.repeat(4097)));
});
test('PRJ-016 CLI emits only admitted declarations or a refusal',()=>{
 let output='',errors='';const io={out:{write:s=>output+=s},err:{write:s=>errors+=s}};
 assert.equal(runProjectPaths(['projects/A','projects/B'],io),0);
 assert.deepEqual(JSON.parse(output).paths,['projects/A','projects/B']);
 output='';assert.equal(runProjectPaths(['projects/A','projects/a'],io),1);
 assert.equal(output,'');assert.match(errors,/Overlapping or duplicate/);
});
