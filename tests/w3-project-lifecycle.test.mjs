/* SPDX-License-Identifier: Apache-2.0 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createProject,parseProject,serializeProject,createProjectWorkspace} from '../lab/project.mjs';
import {
 PROJECT_TEMPLATES,findProjectTemplate,createProjectFromTemplate,
 duplicateProject,createProjectManifest,serializeProjectManifest,parseProjectManifest,
 createProjectArchive,parseProjectArchive,checkProjectIntegrity,
 createRecentProjects,RECENT_PROJECTS_SCHEMA,MAX_RECENT_ENTRIES,
 resolveDependencies,detectMissingAssets,
 checkProjectCompatibility,SUPPORTED_PROJECT_VERSIONS,
 saveProjectAs,SAVE_AS_SCHEMA
} from '../lab/w3-project-lifecycle.mjs';

const asset=(id,expectedSha256=null,required=true)=>({id,kind:'model',label:'Asset '+id,expectedSha256,required});
const shaA='a'.repeat(64),shaB='b'.repeat(64);

test('W3-PRJ templates create admitted projects and refuse unknown ids',()=>{
 assert.equal(PROJECT_TEMPLATES.length,5);
 for(const template of PROJECT_TEMPLATES){
  const project=createProjectFromTemplate(template.id,{name:'Template '+template.id});
  assert.equal(project.kind,template.kind);
  assert.equal(project.architecture,template.architecture);
  assert.equal(project.version,1);
  assert.deepEqual(parseProjectManifest(serializeProjectManifest(createProjectManifest(project))).project,project);
 }
 assert.equal(findProjectTemplate('ev-zonal-reference').kind,'EV');
 for(const bad of ['','nope','EV-ZONAL',null,42])assert.throws(()=>createProjectFromTemplate(bad,{name:'X'}),/Unknown project template/);
 assert.throws(()=>createProjectFromTemplate('ev-zonal-reference',{name:''}),/Project name/);
});

test('W3-PRJ manifest round-trips canonically and fails closed on drift',()=>{
 const project=createProject({name:'Manifest fixture'});
 const manifest=createProjectManifest(project,[asset('assets/vehicle.glb',shaA),asset('assets/spec.pdf',null,false)]);
 const text=serializeProjectManifest(manifest);
 assert.equal(text,serializeProjectManifest(parseProjectManifest(text)));
 const restored=parseProjectManifest(text);
 assert.equal(restored.project.name,'Manifest fixture');
 assert.equal(restored.assets.length,2);
 assert.equal(restored.assets[1].required,false);
 // Exact-field admission: no smuggled fields, duplicates or bad checksums.
 assert.throws(()=>serializeProjectManifest({...manifest,schema:'zarc-studio.project-manifest/2'}),/Expected a project manifest/);
 assert.throws(()=>parseProjectManifest(JSON.stringify({...JSON.parse(text),extra:true})),/Unsupported project manifest field/);
 assert.throws(()=>parseProjectManifest(JSON.stringify({...JSON.parse(text),assets:[asset('a'),asset('a')]})),/Duplicate asset reference id/);
 assert.throws(()=>parseProjectManifest(JSON.stringify({...JSON.parse(text),assets:[{...asset('a'),expectedSha256:'A'.repeat(64)}]})),/checksum/);
 assert.throws(()=>parseProjectManifest(JSON.stringify({...JSON.parse(text),assets:[{...asset('a'),kind:'executable'}]})),/kind/);
 assert.throws(()=>createProjectManifest(project,[asset('a'),asset('a')]),/Duplicate asset reference id/);
 assert.throws(()=>serializeProjectManifest(createProjectManifest({...project,name:' '})),/name/i);
});

test('W3-PRJ duplication preserves edits under a new validated name',()=>{
 const project=createProject({name:'Original'});
 const edited=parseProject(serializeProject({...project,notes:undefined}));
 const copy=duplicateProject(edited,'Copy of original');
 assert.equal(copy.name,'Copy of original');
 assert.equal(copy.kind,project.kind);
 assert.notEqual(copy.name,project.name);
 assert.equal(serializeProject(copy),serializeProject({...edited,name:'Copy of original'}));
 for(const bad of ['','   ',null,'x'.repeat(101)])assert.throws(()=>duplicateProject(edited,bad),/Duplicate project name/);
 assert.throws(()=>duplicateProject({...edited,version:2},'Bad'),/Invalid/);
});

test('W3-PRJ recent registry is bounded, ordered, deduplicated and restorable',()=>{
 const registry=createRecentProjects();
 registry.record({name:'Alpha',kind:'EV',architecture:'zonal',openedSeq:1});
 registry.record({name:'Beta',kind:'ICE',architecture:'distributed',openedSeq:2});
 registry.record({name:' alpha ',kind:'EV',architecture:'zonal',openedSeq:3});
 assert.deepEqual(registry.list().map(entry=>entry.name),['alpha','Beta']);
 assert.throws(()=>registry.record({name:'Gamma',kind:'EV',architecture:'zonal',openedSeq:3}),/monotonically/);
 const small=createRecentProjects({limit:2});
 for(let i=1;i<=4;i++)small.record({name:'P'+i,kind:'EV',architecture:'zonal',openedSeq:i});
 assert.equal(small.list().length,2);
 assert.deepEqual(small.list().map(entry=>entry.name),['P4','P3']);
 const text=registry.exportText();
 assert.equal(JSON.parse(text).schema,RECENT_PROJECTS_SCHEMA);
 const fresh=createRecentProjects();
 assert.deepEqual(fresh.restore(text),registry.list());
 assert.throws(()=>fresh.restore(JSON.stringify({schema:RECENT_PROJECTS_SCHEMA,entries:[{name:'x',kind:'EV',architecture:'zonal',openedSeq:1}],extra:1})),/Unsupported recent-project registry field/);
 assert.throws(()=>fresh.restore(JSON.stringify({schema:RECENT_PROJECTS_SCHEMA,entries:[
  {name:'x',kind:'EV',architecture:'zonal',openedSeq:1,identity:'x'},
  {name:'X',kind:'EV',architecture:'zonal',openedSeq:2,identity:'x'}]})),/Duplicate recent-project entry/);
 assert.throws(()=>fresh.restore(JSON.stringify({schema:'other',entries:[]})),/schema/);
 assert.throws(()=>createRecentProjects({limit:0}),/limit/);
 registry.remove('Beta');
 assert.deepEqual(registry.list().map(entry=>entry.name),['alpha']);
 assert.throws(()=>registry.remove('Beta'),/not in the registry/);
 assert.ok(MAX_RECENT_ENTRIES>=16);
});

test('W3-PRJ dependency resolution reports resolved, missing and mismatched assets',()=>{
 const project=createProject({name:'Dependency fixture'});
 const manifest=createProjectManifest(project,[asset('assets/a.glb',shaA),asset('assets/b.glb',shaB),asset('assets/c.glb')]);
 const inventory=[{id:'assets/a.glb',sha256:shaA},{id:'assets/b.glb',sha256:'c'.repeat(64)},{id:'assets/c.glb',sha256:shaA}];
 const result=resolveDependencies(manifest,inventory);
 assert.equal(result.status,'INCOMPLETE');
 assert.deepEqual(result.resolved,['assets/a.glb','assets/c.glb']);
 assert.deepEqual(result.missing,[]);
 assert.deepEqual(result.mismatched,['assets/b.glb']);
 assert.deepEqual(result.order,manifest.assets.map(a=>a.id));
 assert.deepEqual(detectMissingAssets(manifest,inventory),[]);
 const complete=resolveDependencies(manifest,[{id:'assets/a.glb',sha256:shaA},{id:'assets/b.glb',sha256:shaB},{id:'assets/c.glb',sha256:shaA}]);
 assert.equal(complete.status,'RESOLVED');
 assert.deepEqual(complete.missing,[]);
 // No expected checksum means any inventory checksum satisfies the reference.
 assert.deepEqual(detectMissingAssets(manifest,[]),['assets/a.glb','assets/b.glb','assets/c.glb']);
 for(const bad of [[{id:'x',sha256:shaA},{id:'x',sha256:shaB}],[{id:'x',sha256:'no'}],[{id:'x'}],['str']])
  assert.throws(()=>resolveDependencies(manifest,bad));
});

test('W3-PRJ version compatibility admits version 1 and flags other versions',()=>{
 assert.deepEqual(SUPPORTED_PROJECT_VERSIONS,[1]);
 const project=createProject({name:'Compatibility'});
 const text=serializeProject(project);
 assert.deepEqual(checkProjectCompatibility(text),{compatible:true,version:1,action:'ADMITTED'});
 const future=JSON.stringify({...JSON.parse(text),version:2});
 assert.deepEqual(checkProjectCompatibility(future),{compatible:false,version:2,action:'MIGRATION_REVIEW_REQUIRED'});
 assert.throws(()=>checkProjectCompatibility('{'),/Malformed/);
 assert.throws(()=>checkProjectCompatibility('[]'),/JSON object/);
 assert.throws(()=>checkProjectCompatibility(JSON.stringify({...JSON.parse(text),ecus:[]})),/Invalid/);
});

test('W3-PRJ archives round-trip, restore fail-closed and integrity detects drift',()=>{
 const project=createProject({name:'Archive fixture'});
 const manifest=createProjectManifest(project,[asset('assets/a.glb',shaA)]);
 const archive=createProjectArchive(manifest,{note:'Frozen for review',archivedSeq:7});
 const restored=parseProjectArchive(archive);
 assert.equal(restored.manifest.project.name,'Archive fixture');
 assert.equal(restored.note,'Frozen for review');
 assert.equal(restored.archivedSeq,7);
 assert.deepEqual(checkProjectIntegrity(archive),{status:'INTACT',projectName:'Archive fixture',assetCount:1});
 // Whitespace and key-order drift fail closed; a manifest that no longer
 // re-admits is refused before any integrity claim is made. A self-consistent
 // rewrite with a different note is intact — integrity checks the document.
 const parsed=JSON.parse(archive);
 assert.equal(checkProjectIntegrity(JSON.stringify({...parsed,note:'Changed'})).status,'INTACT');
 assert.throws(()=>checkProjectIntegrity(JSON.stringify({note:parsed.note,schema:parsed.schema,manifest:parsed.manifest,archivedSeq:parsed.archivedSeq})),/drifted/);
 assert.throws(()=>checkProjectIntegrity(JSON.stringify({...parsed,manifest:{...parsed.manifest,assets:[{...parsed.manifest.assets[0],expectedSha256:'A'.repeat(64)}]}})),/checksum/);
 assert.throws(()=>checkProjectIntegrity(JSON.stringify({...parsed,manifest:{...parsed.manifest,assets:[{...parsed.manifest.assets[0],kind:'executable'}]}})),/kind/);
 assert.throws(()=>parseProjectArchive(JSON.stringify({...parsed,extra:true})),/Unsupported project archive field/);
 assert.throws(()=>parseProjectArchive(JSON.stringify({...parsed,schema:'zarc-studio.project-archive/2'})),/schema/);
 assert.throws(()=>parseProjectArchive(JSON.stringify({...parsed,archivedSeq:-1})),/sequence/);
 assert.throws(()=>createProjectArchive(manifest,{note:'x'.repeat(1001),archivedSeq:1}),/note/);
 assert.throws(()=>createProjectArchive(manifest,{archivedSeq:'7'}),/sequence/);
 // A pretty-printed archive is not canonical: restore parses it, integrity refuses it.
 const pretty=JSON.stringify(parsed,null,2);
 assert.equal(parseProjectArchive(pretty).manifest.project.name,'Archive fixture');
 assert.throws(()=>checkProjectIntegrity(pretty),/drifted/);
});
test('W3 save-as binds a new identity in one atomic operation',async()=>{
 const source=createProject({name:'Baseline',kind:'EV',architecture:'zonal'});
 const workspace=createProjectWorkspace();
 workspace.add(serializeProject(source));
 const before=workspace.exportText();
 const saved=[];
 const store={save:async(text,expected)=>{saved.push({text,expected});return {state:'VALID',sha256:shaB,changed:true}}};
 const result=await saveProjectAs({project:source,newName:'  Branch A  ',workspace,store});
 assert.equal(result.schema,SAVE_AS_SCHEMA);
 assert.equal(result.status,'SAVED');
 assert.equal(result.name,'Branch A');
 assert.equal(result.index,1);
 assert.equal(result.sha256,shaB);
 assert.equal(result.changed,true);
 assert.equal(result.projectCount,2);
 assert.equal(result.acceptance,'NOT RUN');
 assert.deepEqual(saved,[{text:workspace.exportText(),expected:null}]);
 assert.equal(workspace.list()[1].name,'Branch A');
 // Re-saving under a name the workspace already holds is refused, not merged.
 await assert.rejects(()=>saveProjectAs({project:source,newName:'Branch A',workspace,store}),/conflicts|name/i);
 assert.equal(workspace.list().length,2);
});

test('W3 save-as rolls the workspace back when the store refuses',async()=>{
 const source=createProject({name:'Baseline',kind:'EV',architecture:'zonal'});
 const workspace=createProjectWorkspace();
 workspace.add(serializeProject(source));
 const before=workspace.exportText();
 const refusing={save:async()=>{throw Error('Storage entry exceeds limit')}};
 await assert.rejects(()=>saveProjectAs({project:source,newName:'Branch B',workspace,store:refusing}),/Storage entry exceeds limit/);
 assert.equal(workspace.exportText(),before);
 assert.equal(workspace.list().length,1);
 // A store that does not report a valid document is refused and rolled back too.
 await assert.rejects(()=>saveProjectAs({project:source,newName:'Branch C',workspace,store:{save:async()=>({state:'CORRUPT',sha256:shaA,changed:true})}}),/valid document/);
 assert.equal(workspace.exportText(),before);
 await assert.rejects(()=>saveProjectAs({project:source,newName:'Branch D',workspace,store:{save:async()=>({state:'VALID',sha256:'nope',changed:true})}}),/checksum/);
 assert.equal(workspace.exportText(),before);
});

test('W3 save-as refuses an invalid name, a missing workspace or store',async()=>{
 const source=createProject({name:'Baseline',kind:'EV',architecture:'zonal'});
 const workspace=createProjectWorkspace();
 workspace.add(serializeProject(source));
 const before=workspace.exportText();
 const ok={save:async()=>({state:'VALID',sha256:shaA,changed:true})};
 await assert.rejects(()=>saveProjectAs({project:source,newName:'   ',workspace,store:ok}),/Duplicate project name/);
 assert.equal(workspace.exportText(),before);
 await assert.rejects(()=>saveProjectAs({project:source,newName:'Branch',store:ok}),/project workspace/);
 await assert.rejects(()=>saveProjectAs({project:source,newName:'Branch',workspace}),/document store/);
 // A name already held by the workspace is refused by the workspace rule.
 await assert.rejects(()=>saveProjectAs({project:source,newName:'Baseline',workspace,store:ok}),/Workspace|name/i);
 assert.equal(workspace.exportText(),before);
});
