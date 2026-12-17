// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* STUDIO-REV-000007: workspace persistence scope is declared once and Studio warns
   about the session state that declaration excludes. No browser is needed: the
   persisted document, the scope helper, the application wiring and the written
   documentation are all checked against the same declaration. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createProject,parseProject,serializeProject,createProjectWorkspace,createWorkspaceRecovery,
 WORKSPACE_SCHEMA,WORKSPACE_DOCUMENT_FIELDS,WORKSPACE_TRANSIENT_KEYS,WORKSPACE_SESSION_STATE_TRANSIENT,
 PROJECT_CONFIGURATION_FIELDS,describeUnsavedSessionState,workspaceScopeStatement} from '../lab/project.mjs';
import {readPortableWorkspaceFile,openWorkspaceStore} from '../services/storage.mjs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const app=read('studio/app.mjs'),html=read('index.html'),doc=read('docs/project-storage.md');
const sampleWorkspace=()=>{const w=createProjectWorkspace();
 for(const name of ['Alpha','Beta'])w.add(serializeProject(createProject({name,kind:'EV',architecture:'zonal'})));
 return w;};
/* Documents that try to smuggle session state into the persisted envelope. */
const carriers=[{notes:'review'},{sourceDocuments:[]},{captures:[]},{recordings:{frames:[1]}},{layout:{page:'vehicle'}},{viewpoints:[]}];
const withTransient=extra=>{const base=JSON.parse(sampleWorkspace().exportText());return JSON.stringify({...base,...extra})};

test('persisted declarations match the documents the codecs actually produce',()=>{
 const document=JSON.parse(sampleWorkspace().exportText());
 assert.deepEqual([...WORKSPACE_DOCUMENT_FIELDS],Object.keys(document));
 assert.equal(document.schema,WORKSPACE_SCHEMA);
 const configuration=parseProject(serializeProject(createProject({name:'Alpha',kind:'EV',architecture:'zonal'})));
 assert.deepEqual([...PROJECT_CONFIGURATION_FIELDS],Object.keys(configuration));
 for(const project of document.projects)assert.deepEqual(Object.keys(project),[...PROJECT_CONFIGURATION_FIELDS]);
 for(const fields of [WORKSPACE_DOCUMENT_FIELDS,PROJECT_CONFIGURATION_FIELDS,WORKSPACE_TRANSIENT_KEYS])assert.equal(Object.isFrozen(fields),true);
});

test('transient categories are unique, described and disjoint from persisted fields',()=>{
 const keys=WORKSPACE_SESSION_STATE_TRANSIENT.map(entry=>entry.key);
 assert.deepEqual([...WORKSPACE_TRANSIENT_KEYS],keys);
 assert.equal(new Set(keys).size,keys.length,'duplicate category: '+keys.join(','));
 assert.ok(keys.length>=12,'the audit gap named source text, notes, recordings, captures and layout');
 const persisted=new Set([...WORKSPACE_DOCUMENT_FIELDS,...PROJECT_CONFIGURATION_FIELDS]);
 for(const entry of WORKSPACE_SESSION_STATE_TRANSIENT){
  assert.match(entry.key,/^[a-z][A-Za-z0-9]*$/,entry.key);
  assert.ok(entry.label.trim().length>=3,entry.key+' needs a usable label');
  assert.ok(entry.retained.trim().length>=3,entry.key+' needs a retention statement');
  assert.notEqual(entry.label,entry.key,entry.key+' needs a prose label');
  assert.match(entry.label,/^[a-z]/,entry.key+' label is user-facing prose');
  assert.doesNotMatch(entry.label,/[A-Z]/,entry.key+' label must not restate the code symbol');
  assert.equal(persisted.has(entry.key),false,entry.key+' cannot be both persisted and transient');
 }
 for(const label of ['source','notes','record','capture','layout'])
  assert.ok(WORKSPACE_SESSION_STATE_TRANSIENT.some(entry=>entry.label.includes(label)),label+' category is missing');
});

test('workspace admission refuses documents that claim transient state, without partial change',async()=>{
 const w=sampleWorkspace(),before=w.exportText();
 for(const extra of carriers){
  assert.throws(()=>w.restore(withTransient(extra)),/workspace schema/);
  assert.equal(w.exportText(),before);
 }
 const root=await mkdtemp(join(tmpdir(),'zarc-scope-'));
 try{
  for(const extra of carriers){
   const path=join(root,'smuggled.json');
   await writeFile(path,withTransient(extra));
   await assert.rejects(readPortableWorkspaceFile(path),/Selected workspace file is invalid/);
  }
  const store=await openWorkspaceStore(root);
  try{
   const saved=await store.save(before,null);
   assert.deepEqual(Object.keys(saved.workspace),[...WORKSPACE_DOCUMENT_FIELDS]);
   assert.equal(saved.workspace.notes,undefined);
   await assert.rejects(store.save(withTransient({notes:'review'}),saved.sha256),/workspace schema/);
   const reopened=await store.read();
   assert.equal(reopened.state,'VALID');assert.equal(reopened.workspace.projects.length,2);
  }finally{await store.close()}
 }finally{await rm(root,{recursive:true,force:true})}
});

test('the opt-in recovery copy stays configuration-only and disables itself on refusal',()=>{
 const values=new Map();
 const recovery=createWorkspaceRecovery({getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,value),removeItem:key=>values.delete(key)});
 assert.throws(()=>recovery.enable(withTransient({recordings:{frames:[1]}})),/workspace schema/);
 assert.equal(recovery.enabled(),false);
 assert.equal(recovery.retained(),null);
 recovery.enable(sampleWorkspace().exportText());
 assert.equal(recovery.enabled(),true);
 assert.deepEqual(Object.keys(JSON.parse(recovery.retained())),[...WORKSPACE_DOCUMENT_FIELDS]);
 recovery.stop();
});

test('a saved project handoff cannot carry transient fields either',async()=>{
 const {createWorkspaceProjectBinding}=await import('../lab/project.mjs');
 const stored=JSON.parse(sampleWorkspace().exportText());
 let submitted=null;
 const transport={read:async()=>({state:'VALID',sha256:'a'.repeat(64),workspace:stored}),
  save:async(_sha,value)=>{submitted=value;return {state:'VALID',sha256:'b'.repeat(64),workspace:value}}};
 const binding=createWorkspaceProjectBinding(transport);
 const loaded=await binding.load();
 const edited={...loaded,notes:'do not persist',captures:[{id:'c1'}],layout:{page:'vehicle'}};
 await binding.save(edited);
 assert.deepEqual(Object.keys(submitted),[...WORKSPACE_DOCUMENT_FIELDS],'the saved envelope keeps the declared members only');
 assert.deepEqual(Object.keys(submitted.projects[submitted.active]),[...PROJECT_CONFIGURATION_FIELDS],'the saved project keeps configuration fields only');
 assert.equal(submitted.projects[submitted.active].notes,undefined);
 assert.equal(submitted.projects[submitted.active].captures,undefined);
 assert.equal(submitted.projects[submitted.active].layout,undefined);
});

test('unsaved-state warning tracks clean and dirty transitions through the declaration',()=>{
 const clean=describeUnsavedSessionState([]);
 assert.deepEqual([...clean.keys],[]);assert.deepEqual([...clean.labels],[]);assert.equal(clean.message,'');
 const one=describeUnsavedSessionState(['projectNotes']);
 assert.deepEqual([...one.keys],['projectNotes']);
 assert.equal(one.message,'Not retained after restart: project notes. Export or explicitly save each one before closing.');
 const many=describeUnsavedSessionState(['presentationLayout','projectNotes','signalCaptures']);
 assert.deepEqual([...many.keys],['projectNotes','signalCaptures','presentationLayout'],'declaration order, not arrival order');
 assert.deepEqual([...many.labels],['project notes','reference signal captures','workspace layout and panels']);
 assert.equal(describeUnsavedSessionState(['projectNotes','projectNotes']).keys.length,1);
 assert.throws(()=>describeUnsavedSessionState(['secrets']),/Undeclared session state: secrets/);
 assert.throws(()=>describeUnsavedSessionState('projectNotes'),/must be a list/);
 assert.equal(Object.isFrozen(one),true);assert.equal(Object.isFrozen(one.keys),true);assert.equal(Object.isFrozen(one.labels),true);
});

test('the scope statement names persisted fields and every transient category',()=>{
 const statement=workspaceScopeStatement();
 for(const field of WORKSPACE_DOCUMENT_FIELDS)assert.ok(statement.includes('{ '+WORKSPACE_DOCUMENT_FIELDS.join(', ')+' }'),field);
 for(const entry of WORKSPACE_SESSION_STATE_TRANSIENT)assert.ok(statement.includes(entry.label),entry.key);
 assert.match(statement,new RegExp('limited to the '+PROJECT_CONFIGURATION_FIELDS.length+' admitted configuration fields'));
 assert.match(statement,/They never carry:/);
 assert.match(statement,/off until you enable them/);
});

test('Studio renders the warning and the scope statement from the declaration',()=>{
 assert.match(app,/describeUnsavedSessionState,workspaceScopeStatement\} from '\.\.\/lab\/project\.mjs'/,'the app reads the declaration');
 const warning=/function renderSessionStateWarning\(\)\{[\s\S]*?\n\}/.exec(app);
 assert.ok(warning,'renderSessionStateWarning is defined');
 assert.match(warning[0],/\$\('sessionScopeWarning'\),message=unsavedSessionState\(\)\.message/);
 assert.match(warning[0],/\$\('persistenceScope'\),statement=workspaceScopeStatement\(\)/);
 assert.match(app,/\$\('dirtyState'\)\.textContent=dirty\?'Configuration not exported':'Configuration retained or exported';renderSessionStateWarning\(\);/,'the warning refreshes with the project render');
 assert.match(app,/for\(const eventType of \['input','change','click'\]\)document\.addEventListener\(eventType,refreshSessionState\)/,'the warning follows real edits');
 for(const id of ['sessionScopeWarning','persistenceScope'])assert.ok(app.includes("$('"+id+"')"),id+' is bound in app.mjs');
 const banner=/<span id="sessionScopeWarning"[^>]*>/.exec(html);
 assert.ok(banner,'the banner element exists in the shell');
 assert.match(banner[0],/role="alert"/,'assertive so the loss is announced');
 assert.match(banner[0],/class="field-error"/,'reuses the existing warning idiom, no new CSS');
 assert.ok(html.includes('id="persistenceScope" class="hint"'),'scope hint reuses the hint idiom');
 assert.match(html,/<footer>[\s\S]*sessionScopeWarning[\s\S]*<\/footer>/,'visible on every perspective');
});

test('every declared category has a real flag and the loss guard keeps its coverage',()=>{
 const flags=/function sessionStateFlags\(\)\{[\s\S]*?return \{([\s\S]*?)\};\}/.exec(app);
 assert.ok(flags,'sessionStateFlags is defined and returns one object');
 const observed=[...flags[1].matchAll(/([a-z][A-Za-z0-9]*):/g)].map(m=>m[1]);
 assert.deepEqual([...new Set(observed)].sort(),[...WORKSPACE_TRANSIENT_KEYS].sort(),'flags and declaration must agree exactly');
 assert.equal(observed.length,new Set(observed).size,'duplicate flag');
 const loss=/const SESSION_LOSS_KEYS=Object\.freeze\(\[([^\]]+)\]\)/.exec(app);
 assert.ok(loss,'SESSION_LOSS_KEYS is declared');
 const lossKeys=[...loss[1].matchAll(/'([^']+)'/g)].map(m=>m[1]);
 assert.equal(new Set(lossKeys).size,lossKeys.length,'duplicate loss key');
 for(const key of lossKeys)assert.ok(WORKSPACE_TRANSIENT_KEYS.includes(key),key+' must be declared to gate a prompt');
 assert.deepEqual(lossKeys.slice().sort(),['activeOperations','calibrationDocuments','engineeringAnnotations','measurementToolState','mediaRecordings','otherProjectScratch','projectConfiguration','projectNotes','requirementsDrafts','scenarioDefinitions','scratchSourceDocuments','signalCaptures','triggerWindows','twinWorkingModel'].sort(),
  'close, switch and reload prompts must keep covering every signal the unload guard historically checked');
 assert.match(app,/addEventListener\('beforeunload',event=>\{if\(hasUnsavedSessionState\(\)\)/,'reload guard reads the shared predicate');
 assert.match(app,/function hasUnsavedSessionState\(\)\{return unsavedSessionState\(\{forLoss:true\}\)\.keys\.length>0\}/);
});

test('loss prompts state the concrete categories at risk',()=>{
 assert.match(app,/sessionRiskNotice\(\)\+' Export any work you need first\.'/,'workspace install prompt');
 assert.match(app,/confirm\(t\('confirmCloseProject'\)\+' '\+sessionRiskNotice\(\)\)/,'project close prompt');
 assert.match(app,/confirm\(t\('confirmReplaceProject'\)\+' '\+sessionRiskNotice\(\)\)/,'stored project replacement prompt');
 const notice=/function sessionRiskNotice\(\)\{[\s\S]*?\n\}/.exec(app);
 assert.ok(notice,'sessionRiskNotice is defined');
 assert.match(notice[0],/unsavedSessionState\(\{forLoss:true\}\)/,'prompt uses the loss subset, not the whole declaration');
 assert.match(notice[0],/'Nothing unsaved is at risk in this session\.'/,'clean state is not over-claimed');
});

test('documentation states exactly the scope the code declares',()=>{
 assert.match(read('README.md'),/Reopening a project restores validated configurations, not session work[\s\S]{0,400}docs\/project-storage\.md#session-state-and-restart/,'the README points users at the scope');
 const section=/## Session state and restart\n([\s\S]*?)(?=\n## |$)/.exec(doc);
 assert.ok(section,'docs/project-storage.md declares the session-state scope');
 assert.match(section[0],/`WORKSPACE_SESSION_STATE_TRANSIENT`/,'documentation is tied to the declaration symbol');
 assert.match(section[0],/`WORKSPACE_DOCUMENT_FIELDS`/);
 assert.match(section[1],/`schema`, `active` and\s+`projects`/,'the persisted members are named');
 for(const key of WORKSPACE_TRANSIENT_KEYS)assert.ok(section[1].includes('`'+key+'`'),key+' is undocumented');
 for(const field of WORKSPACE_DOCUMENT_FIELDS)assert.ok(section[1].includes('`'+field+'`'),field+' is undocumented');
 for(const [key,field] of Object.entries({projectConfiguration:'project configuration',scratchSourceDocuments:'source text',projectNotes:'notes',signalCaptures:'captures',presentationLayout:'layout'}))
  assert.match(section[1],new RegExp(field,'i'),key+' gap is not stated in plain words');
 assert.match(section[1],/does not restore/,'the restart behaviour is stated plainly');
 assert.match(section[1],/opt-in/,'the recovery exception is stated');
});
