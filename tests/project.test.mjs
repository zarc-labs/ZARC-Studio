// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Project,template,validate,architectures,types} from '../lab/domain.mjs';
import {createWorkspaceProjectBinding,MAX_PROJECT_BYTES,createProject,createSessionLedger,parseProject,serializeProject,createProjectWorkspace,WORKSPACE_SCHEMA,MAX_WORKSPACE_PROJECTS,MAX_WORKSPACE_BYTES,createWorkspaceRecovery,WORKSPACE_RECOVERY_KEY,MAX_WORKSPACE_RECOVERY_BYTES,createP01NativeProject,parseP01DemandSchedule,P01_PROJECT_SCHEMA,P01_SCENARIO_SCHEMA,P01_SUSTAINED_SCHEMA,exportArchitectureSnapshot,parseArchitectureSnapshot,stageArchitectureRestore,resolveArchitectureRestore,MAX_ARCHITECTURE_SNAPSHOT_BYTES} from '../lab/project.mjs';
const fixture=()=>readFileSync(new URL('../examples/lab-project.json',import.meta.url),'utf8');
const vendor=()=>JSON.parse(readFileSync(new URL('../examples/lab-vendor.json',import.meta.url),'utf8'));
const base=()=>JSON.parse(serializeProject(createProject({name:'Defect base',kind:'EV',architecture:'distributed'})));
const configKeys=['version','name','kind','architecture','parameters','ecus','services','links','packages','scene','environment'];
test('every admitted kind and architecture combination creates a named project',()=>{
 for(const kind of Object.keys(types))for(const architecture of architectures){
  const project=createProject({name:'  '+kind+' '+architecture+'  ',kind,architecture});
  assert.equal(project.name,kind+' '+architecture);
  assert.equal(project.kind,kind);
  assert.equal(project.architecture,architecture);
  assert.equal(project.services.length,6);
  assert.ok(project.ecus.length>=1);
  assert.equal(validate(project),true);
 }
});
test('new project names are trimmed and bounded at 100 characters',()=>{
 assert.throws(()=>createProject({name:'   ',kind:'EV',architecture:'zonal'}),/1-100 characters/);
 assert.throws(()=>createProject({}),/1-100 characters/);
 assert.throws(()=>createProject({name:'a'.repeat(101),kind:'EV',architecture:'zonal'}),/1-100 characters/);
 assert.equal(createProject({name:'  '+ 'a'.repeat(100)+'  ',kind:'EV',architecture:'zonal'}).name,'a'.repeat(100));
 assert.throws(()=>createProject({name:'Fleet',kind:'Truck',architecture:'zonal'}),/kind or architecture/);
 assert.throws(()=>createProject({name:'Fleet',kind:'EV',architecture:'mesh'}),/kind or architecture/);
});
test('portable project import and workspace replacement refuse blank names without changing state',()=>{
 const valid=base(),w=createProjectWorkspace();
 w.add(serializeProject(valid));const before=w.exportText();
 for(const name of [' ','\t\n','\u00a0']){
  const invalid={...valid,name},text=JSON.stringify(invalid);
  assert.throws(()=>parseProject(text),/Project name must not be blank/);
  assert.throws(()=>serializeProject(invalid),/Project name must not be blank/);
  assert.throws(()=>w.replace(text),/Project name must not be blank/);
  assert.equal(w.exportText(),before);
 }
 assert.equal(parseProject(JSON.stringify({...valid,name:'  Existing name  '})).name,'  Existing name  ');
});
test('serialization is deterministic and preserves configuration metadata',()=>{
 const project=new Project(createProject({name:'Round trip',kind:'EV',architecture:'zonal'}));
 project.install(vendor());
 project.reposition('ecu-0',[0,0.9,0]);
 project.remove('ecu-2');
 project.assign('drive','ecu-0');
 project.updateService('pose','2.1.0');
 const snapshot=project.snapshot();
 const text=serializeProject(snapshot);
 assert.equal(serializeProject(snapshot),text);
 const parsed=parseProject(text);
 assert.deepEqual(parsed,snapshot);
 assert.equal(serializeProject(parsed),text);
 assert.deepEqual(Object.keys(parsed),configKeys);
 assert.equal(parsed.ecus.find(e=>e.id==='ecu-2').enabled,false);
 assert.deepEqual(parsed.ecus.find(e=>e.id==='ecu-0').xyz,[0,0.9,0]);
 assert.equal(parsed.services.find(s=>s.id==='drive').ecu,'ecu-0');
 assert.equal(parsed.services.find(s=>s.id==='pose').version,'2.1.0');
 const installed=parsed.packages[0];
 assert.equal(installed.id,'fictional.supplier');
 assert.equal(installed.protocol,'Fictional proprietary format (metadata only)');
 assert.equal(installed.license,'Synthetic example');
 assert.equal(installed.ecuTypes[0].id,'zone');
 assert.equal(installed.signals[0].schemaVersion,1);
});
test('only the admitted configuration travels with a project',()=>{
 const valid=base();
 const parsed=parseProject(JSON.stringify({...valid,report:{frames:[1],checks:{}},history:[{op:'edit'}],assets:[{id:'shell'}],provider:{timeMs:900}}));
 assert.deepEqual(Object.keys(parsed),configKeys);
 for(const key of ['report','history','assets','provider'])assert.equal(parsed[key],undefined,key);
});
test('unsupported versions and malformed documents are rejected',()=>{
 const valid=base();
 assert.throws(()=>parseProject(JSON.stringify({...valid,version:2})),/Unsupported project version/);
 assert.throws(()=>parseProject(JSON.stringify({...valid,version:'1'})),/Unsupported project version/);
 assert.throws(()=>parseProject('{oops'),/Malformed project JSON/);
 assert.throws(()=>parseProject('[]'),/must be a JSON object/);
 assert.throws(()=>parseProject('null'),/must be a JSON object/);
 assert.throws(()=>parseProject(42),/must be JSON text/);
});
test('invalid graphs and packages are reported explicitly',()=>{
 const dangling=base();
 dangling.links[0].to='missing';
 assert.throws(()=>parseProject(JSON.stringify(dangling)),/Invalid project document: Invalid link/);
 const hosting=base();
 hosting.services[0].ecu='missing';
 assert.throws(()=>parseProject(JSON.stringify(hosting)),/Invalid service/);
 const cycle=base();
 cycle.services[0].requires=['drive'];
 assert.throws(()=>parseProject(JSON.stringify(cycle)),/Dependency cycle/);
 const permissions=base();
 permissions.packages=[{apiVersion:1,id:'vendor.bad',version:'1.0.0',permissions:['network'],dependencies:[],capabilities:['signal-definitions'],signals:[]}];
 assert.throws(()=>parseProject(JSON.stringify(permissions)),/Invalid declarative package/);
 const fields=base();
 fields.packages=[{...vendor(),unexpected:true}];
 assert.throws(()=>parseProject(JSON.stringify(fields)),/Unsupported package field/);
 const copy=base();
 copy.packages=[];
 assert.equal(validate(JSON.parse(JSON.stringify(copy))),true,'mutations must start from an admitted document');
});
test('portable project import and workspace replacement refuse duplicate prerequisites',()=>{
 const valid=base(),w=createProjectWorkspace();
 w.add(serializeProject(valid));const before=w.exportText();
 const invalid=base();invalid.services.find(s=>s.id==='drive').requires=['motion','motion'];
 const text=JSON.stringify(invalid);
 for(const action of [()=>parseProject(text),()=>serializeProject(invalid),()=>w.replace(text)])
  assert.throws(action,/Duplicate service prerequisite: drive/);
 assert.equal(w.exportText(),before);
});
test('serialization refuses invalid hosted snapshots',()=>{
 assert.throws(()=>serializeProject({...base(),version:2}),/Invalid project document: Invalid project/);
 const dangling=base();
 dangling.links[0].to='missing';
 assert.throws(()=>serializeProject(dangling),/Invalid project document: Invalid link/);
});
test('the UTF-8 byte limit applies to import and export',()=>{
 const exact='x'.repeat(MAX_PROJECT_BYTES);
 assert.throws(()=>parseProject(exact),/Malformed project JSON/,'exactly 2,000,000 bytes must pass the size gate');
 assert.throws(()=>parseProject(exact+'x'),/2,000,000-byte UTF-8 limit/);
 const multibyte='é'.repeat(MAX_PROJECT_BYTES/2);
 assert.throws(()=>parseProject(multibyte),/Malformed project JSON/,'two bytes per character must be counted');
 assert.throws(()=>parseProject(multibyte+'é'),/2,000,000-byte UTF-8 limit/);
 const oversized=createProject({name:'Oversized',kind:'EV',architecture:'centralized'});
 oversized.ecus[0].capabilities=['simulation',...Array.from({length:300000},()=>'a')];
 assert.equal(validate(oversized),true);
 assert.throws(()=>serializeProject(oversized),/2,000,000-byte UTF-8 limit/);
});
test('the portable fixture is valid and stable under round trip',()=>{
 const text=fixture();
 const snapshot=parseProject(text);
 assert.equal(serializeProject(snapshot),text);
 assert.equal(snapshot.name,'Fleet reference vehicle');
 assert.equal(snapshot.kind,'EV');
 assert.equal(snapshot.architecture,'zonal');
 assert.equal(snapshot.ecus.find(e=>e.id==='ecu-2').enabled,false);
 assert.equal(snapshot.packages[0].id,'fictional.supplier');
 assert.equal(snapshot.services.find(s=>s.id==='pose').version,'2.1.0');
});
test('a template snapshot remains valid after creation',()=>{
 const project=createProject({name:'Template check',kind:'Commercial',architecture:'distributed'});
 assert.deepEqual(project.parameters,template('Commercial','distributed').parameters);
 assert.equal(project.links.length,5);
});
test('replacement ordering is separate from session identity',()=>{
 const ledger=createSessionLedger();
 const first=ledger.beginReplacement();
 assert.equal(ledger.session(),0,'A replacement request must not advance the session');
 assert.equal(ledger.isReplacement(first),true);
 const second=ledger.beginReplacement();
 assert.equal(ledger.isReplacement(first),false,'A newer replacement request supersedes the older one');
 assert.equal(ledger.isReplacement(second),true);
 assert.equal(ledger.session(),0);
 ledger.commit();
 assert.equal(ledger.session(),1,'Only a committed replacement advances the session');
});
test('reads bind their session generation and per-input request identity',()=>{
 const ledger=createSessionLedger();
 const vendor=ledger.beginRead('vendor'),assetA=ledger.beginRead('asset'),assetB=ledger.beginRead('asset');
 assert.equal(ledger.isRead(vendor),true);
 assert.equal(ledger.isRead(assetA),false,'A newer read of the same input supersedes the older one');
 assert.equal(ledger.isRead(assetB),true);
 ledger.commit();
 assert.equal(ledger.isRead(vendor),false,'A read begun before a replacement must not install afterwards');
 assert.equal(ledger.isRead(assetB),false);
 assert.equal(ledger.session(),1);
});
test('cancelling a replacement leaves current-session reads valid',()=>{
 const ledger=createSessionLedger();
 const vendor=ledger.beginRead('vendor');
 const cancelled=ledger.beginReplacement();
 assert.equal(ledger.isReplacement(cancelled),true);
 assert.equal(ledger.session(),0);
 assert.equal(ledger.isRead(vendor),true,'A cancelled or rejected replacement must not drop a current-session read');
});
test('a same-session edit supersedes pending replacements without advancing the session',()=>{
 const ledger=createSessionLedger();
 const open=ledger.beginReplacement(),vendor=ledger.beginRead('vendor'),edit=ledger.beginReplacement();
 assert.equal(ledger.isReplacement(open),false);
 assert.equal(ledger.isReplacement(edit),true);
 assert.equal(ledger.session(),0);
 assert.equal(ledger.isRead(vendor),true);
});

const workspaceProject=name=>serializeProject(createProject({name,kind:'EV',architecture:'zonal'}));
test('PRJ-006 multi-project workspace selects, closes and round-trips independent configurations',()=>{
 const w=createProjectWorkspace();
 assert.equal(w.active(),null);assert.deepEqual(w.list(),[]);
 w.add(workspaceProject('Alpha'));w.add(workspaceProject('Beta'));
 assert.deepEqual(w.list().map(p=>p.name),['Alpha','Beta']);
 assert.equal(w.selected(),1);assert.equal(w.active().name,'Beta');
 const first=w.select(0);first.name='external mutation';
 assert.equal(w.active().name,'Alpha');
 const text=w.exportText(),restored=createProjectWorkspace();
 restored.restore(text);assert.equal(restored.exportText(),text);
 assert.equal(restored.active().name,'Alpha');assert.equal(restored.close().name,'Beta');
 assert.equal(restored.close(),null);assert.equal(restored.selected(),null);
 const empty=restored.exportText();restored.restore(empty);assert.equal(restored.exportText(),empty);
});
test('workspace duplicate, invalid graph, invalid selection and unsupported schema are transactional',()=>{
 const w=createProjectWorkspace();w.add(workspaceProject('Alpha'));w.add(workspaceProject('Beta'));
 const before=w.exportText();
 for(const [action,pattern] of [
  [()=>w.add(workspaceProject('ALPHA')),/name conflicts/],
  [()=>w.add('{bad'),/Malformed project/],
  [()=>w.select(-1),/Invalid workspace project selection/],
  [()=>w.select(1.5),/Invalid workspace project selection/],
  [()=>w.restore('{bad'),/Malformed workspace/],
  [()=>w.restore(JSON.stringify({schema:'unsupported',active:0,projects:[]})),/workspace schema/],
  [()=>w.restore(JSON.stringify({schema:WORKSPACE_SCHEMA,active:null,projects:[JSON.parse(workspaceProject('A'))]})),/Invalid active/],
  [()=>w.restore(JSON.stringify({schema:WORKSPACE_SCHEMA,active:0,projects:[]})),/Invalid active/],
  [()=>w.restore(JSON.stringify({schema:WORKSPACE_SCHEMA,active:0,projects:[JSON.parse(workspaceProject('A')),{version:1}]})),/Invalid project/],
  [()=>w.restore(JSON.stringify({...JSON.parse(before),token:'not workspace data'})),/workspace schema/],
  [()=>w.restore(JSON.stringify({...JSON.parse(before),projects:[JSON.parse(workspaceProject('Same')),JSON.parse(workspaceProject('same'))]})),/name conflicts/],
 ]){
  assert.throws(action,pattern);assert.equal(w.exportText(),before);
 }
});
test('workspace project-count and UTF-8 byte bounds refuse excess input without partial publication',()=>{
 const w=createProjectWorkspace();
 for(let i=0;i<MAX_WORKSPACE_PROJECTS;i++)w.add(workspaceProject('Project '+i));
 const before=w.exportText();
 assert.throws(()=>w.add(workspaceProject('Overflow')),/at most eight/);
 const tooMany={...JSON.parse(before),projects:[...JSON.parse(before).projects,JSON.parse(workspaceProject('Overflow'))]};
 assert.throws(()=>w.restore(JSON.stringify(tooMany)),/at most eight/);
 assert.throws(()=>w.restore('é'.repeat(MAX_WORKSPACE_BYTES/2+1)),/8,000,000-byte/);
 assert.equal(w.exportText(),before);
});
test('workspace export admits configuration only and refuses oversized individual projects',()=>{
 const w=createProjectWorkspace();
 const project=JSON.parse(workspaceProject('Portable'));
 w.add(JSON.stringify({...project,report:{frames:[1]},provider:{token:'not portable'},history:[1]}));
 const exported=JSON.parse(w.exportText());assert.deepEqual(Object.keys(exported.projects[0]),configKeys);
 assert.equal(exported.projects[0].report,undefined);
 const before=w.exportText(),oversized=createProject({name:'Too big',kind:'EV',architecture:'zonal'});
 oversized.ecus[0].capabilities.push(...Array(1000).fill('longcapability'));
 for(let i=0;i<299;i++)oversized.ecus[0].capabilities.push(...Array(1000).fill('longcapability'));
 assert.throws(()=>w.restore(JSON.stringify({schema:WORKSPACE_SCHEMA,active:0,projects:[oversized]})),/2,000,000-byte/);
 assert.equal(w.exportText(),before);
});

test('workspace replacement is isolated, validated and atomic',()=>{
 const w=createProjectWorkspace();
 assert.throws(()=>w.replace(workspaceProject('Empty')), /No active/);
 w.add(workspaceProject('Alpha'));w.add(workspaceProject('Beta'));w.select(0);
 const before=w.exportText();
 for(const invalid of [workspaceProject('BETA'),'{broken']){
  assert.throws(()=>w.replace(invalid));assert.equal(w.exportText(),before);
 }
 const replacement=w.replace(workspaceProject('Updated'));replacement.name='outside';
 assert.equal(w.active().name,'Updated');assert.equal(w.selected(),0);
 assert.equal(w.select(1).name,'Beta');
});

function recoveryStorage(){
 const values=new Map();
 return {getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,value),removeItem:key=>values.delete(key)};
}
test('workspace recovery is explicit, retains last copy on stop and refuses unclaimed overwrite',()=>{
 const storage=recoveryStorage(),recovery=createWorkspaceRecovery(storage),w=createProjectWorkspace();
 w.add(workspaceProject('Alpha'));
 assert.throws(()=>recovery.save(w.exportText()),/off/);
 assert.equal(storage.getItem(WORKSPACE_RECOVERY_KEY),null);
 recovery.enable(w.exportText());assert.equal(recovery.enabled(),true);
 w.add(workspaceProject('Beta'));recovery.save(w.exportText());recovery.stop();
 const retained=storage.getItem(WORKSPACE_RECOVERY_KEY);
 assert.equal(retained,w.exportText());assert.equal(recovery.restore(retained),retained);
 assert.throws(()=>recovery.enable(w.exportText()),/Retained/);
 recovery.discard(retained);assert.equal(storage.getItem(WORKSPACE_RECOVERY_KEY),null);
});
test('workspace recovery stops on observed competing writes and never deletes changed copies',()=>{
 const storage=recoveryStorage(),recovery=createWorkspaceRecovery(storage),w=createProjectWorkspace();
 w.add(workspaceProject('Alpha'));const prior=recovery.enable(w.exportText());
 w.add(workspaceProject('Beta'));storage.setItem(WORKSPACE_RECOVERY_KEY,w.exportText());
 assert.throws(()=>recovery.save(prior),/changed/);assert.equal(recovery.enabled(),false);
 assert.throws(()=>recovery.restore(prior),/changed/);assert.throws(()=>recovery.discard(prior),/changed/);
 assert.equal(storage.getItem(WORKSPACE_RECOVERY_KEY),w.exportText());
});
test('workspace recovery preserves prior valid bytes on validation, quota and UTF-8 limit errors',()=>{
 const storage=recoveryStorage(),recovery=createWorkspaceRecovery(storage),w=createProjectWorkspace();
 w.add(workspaceProject('Alpha'));const prior=recovery.enable(w.exportText());
 assert.throws(()=>recovery.save('{broken'),/Malformed workspace/);
 assert.equal(recovery.enabled(),false);assert.equal(recovery.retained(),prior);
 recovery.discard(prior);recovery.enable(w.exportText());
 assert.throws(()=>recovery.save('é'.repeat(MAX_WORKSPACE_RECOVERY_BYTES/2+1)),/2,000,000-byte/);
 assert.equal(recovery.retained(),prior);assert.equal(recovery.enabled(),false);
 recovery.discard(prior);recovery.enable(w.exportText());w.add(workspaceProject('Beta'));
 storage.setItem=()=>{throw Error('quota exceeded')};
 assert.throws(()=>recovery.save(w.exportText()),/quota/);assert.equal(recovery.enabled(),false);
 assert.equal(recovery.retained(),prior);
});

test('selected P01 native project export matches the fixed upstream contract',()=>{
 const sourceRevision='a'.repeat(40),scenario=parseP01DemandSchedule('1,0\r\n 0,1 ');
 const p=createP01NativeProject({name:'Demo',sourceRevision,scenario});
 assert.deepEqual(p,{schema:P01_PROJECT_SCHEMA,name:'Demo',source_commit:sourceRevision,nodes:[
  ...['front','rear','body','power'].map(role=>({role,provider:'renode',board:'nucleo_h743zi',firmware:'build/p01-network/'+role+'/zephyr/zephyr.elf'})),
  {role:'hpc',provider:'qemu',board:'arm64-virt',firmware:'build/p01-hpc/buildroot/images/Image',rootfs:'build/p01-hpc/buildroot/images/rootfs.ext4'}
 ],networks:[{id:'frontbus',protocol:'CAN FD',members:['front','body']},{id:'rearbus',protocol:'CAN FD',members:['rear','power']},{id:'p01switch',protocol:'Ethernet',members:['front','rear','hpc']}],
 scenario:{schema:P01_SCENARIO_SCHEMA,demands:[{front:1,rear:0},{front:0,rear:1}]}});
 scenario.demands[0].front=0;assert.equal(p.scenario.demands[0].front,1);
 p.nodes[0].firmware='changed';assert.notEqual(createP01NativeProject({name:'Demo',sourceRevision}).nodes[0].firmware,'changed');
 assert.equal(createP01NativeProject({name:'Demo',sourceRevision}).scenario,null);
});
test('native project demand schedules reject unsupported values and enforce upstream bounds',()=>{
 const base={name:'Demo',sourceRevision:'b'.repeat(40)};
 assert.equal(parseP01DemandSchedule('   '),null);
 for(const text of ['2,0','1,true','1,0\n\n0,1','1,0,1', '0,1\n'.repeat(3601)])assert.throws(()=>parseP01DemandSchedule(text));
 assert.equal(parseP01DemandSchedule('0,1\n'.repeat(32)).schema,P01_SCENARIO_SCHEMA);
 assert.equal(parseP01DemandSchedule('0,1\n'.repeat(33)).schema,P01_SUSTAINED_SCHEMA);
 const sustained=parseP01DemandSchedule('0,1\n'.repeat(3600));
 assert.equal(createP01NativeProject({...base,scenario:sustained}).scenario.demands.length,3600);
 for(const change of [{name:'é'},{name:' '},{name:'a'.repeat(81)},{sourceRevision:'abc'},{sourceRevision:'A'.repeat(40)},
  {scenario:{schema:P01_SCENARIO_SCHEMA,demands:[{front:true,rear:0}]}},
  {scenario:{schema:P01_SCENARIO_SCHEMA,demands:[{front:0,rear:1,extra:0}]}},
  {scenario:{schema:P01_SCENARIO_SCHEMA,demands:Array.from({length:33},()=>({front:1,rear:0}))}},
  {scenario:{...sustained,demands:[...sustained.demands,{front:0,rear:1}]}}])assert.throws(()=>createP01NativeProject({...base,...change}));
});

test('shared editor handoff preserves other projects and rejects stale storage revision',async()=>{
 const store=createProjectWorkspace();store.add(serializeProject(createProject({name:'One'})));store.add(serializeProject(createProject({name:'Two'})));
 let text=store.exportText(),revision='a'.repeat(64),saves=0;
 const response=()=>({state:'VALID',sha256:revision,workspace:JSON.parse(text)});
 const transport={read:async()=>response(),save:async(expected,document)=>{
  if(expected!==revision)throw Error('stale');text=JSON.stringify(document);revision=String(++saves).padStart(64,'0');return response()
 }};
 const first=createWorkspaceProjectBinding(transport),second=createWorkspaceProjectBinding(transport);
 const a=await first.load(),b=await second.load();assert.equal(a.name,'Two');assert.equal(b.name,'Two');
 await first.save({...a,name:'Edited'});assert.equal(JSON.parse(text).projects[0].name,'One');
 assert.equal(JSON.parse(text).projects[1].name,'Edited');assert.equal(JSON.parse(text).active,1);
 await assert.rejects(second.save({...b,name:'Other edit'}),/stale/);assert.equal(second.state(),null);
 const latest=await second.load();assert.equal(latest.name,'Edited');second.invalidate();await assert.rejects(second.save(latest));
});

test('architecture snapshot is a configuration-only deterministic round trip',()=>{
 const p=new Project(),before=p.snapshot();p.reposition('ecu-0',[1,2,3]);const after=p.snapshot();
 const text=exportArchitectureSnapshot({...after,scratch:'exclude',token:'exclude'});
 assert.equal(text,exportArchitectureSnapshot(after));assert.deepEqual(parseArchitectureSnapshot(text),after);
 assert.deepEqual(Object.keys(JSON.parse(text)),['schema','configuration']);
 const stage=stageArchitectureRestore(before,parseArchitectureSnapshot(text),'project-a');
 assert.ok(Object.isFrozen(stage));assert.deepEqual(resolveArchitectureRestore(stage,before,'project-a'),after);
});
test('architecture snapshot rejects invalid inputs and foreign project labels',()=>{
 const p=new Project(),before=p.snapshot();
 assert.throws(()=>parseArchitectureSnapshot('{}'),/Unsupported architecture snapshot/);
 assert.throws(()=>parseArchitectureSnapshot(' '.repeat(MAX_ARCHITECTURE_SNAPSHOT_BYTES+1)),/oversized/);
 assert.throws(()=>parseArchitectureSnapshot(JSON.stringify({schema:'zarc-studio.architecture-snapshot/1',configuration:{}})),/Invalid project/);
 assert.throws(()=>stageArchitectureRestore(before,{...before,name:'Different'},'p'),/name and vehicle kind/);
 assert.throws(()=>stageArchitectureRestore(before,before,'p'),/already matches/);
});
test('snapshot review binds exact configuration and active project, restore is reversible',()=>{
 const p=new Project(),before=p.snapshot();p.reposition('ecu-0',[1,2,3]);const after=p.snapshot();p.undo();
 const stage=stageArchitectureRestore(before,after,'project-a');
 assert.throws(()=>resolveArchitectureRestore(stage,before,'project-b'),/stale/);
 const changed={...before,parameters:{...before.parameters,mass:2000}};
 assert.throws(()=>resolveArchitectureRestore(stage,changed,'project-a'),/stale/);
 assert.deepEqual(p.snapshot(),before);p.load(resolveArchitectureRestore(stage,p.snapshot(),'project-a'));
 assert.deepEqual(p.snapshot(),after);assert.equal(p.undo(),true);assert.deepEqual(p.snapshot(),before);assert.equal(p.redo(),true);assert.deepEqual(p.snapshot(),after);
});
