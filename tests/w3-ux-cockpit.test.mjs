// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import test from 'node:test';
import assert from 'node:assert/strict';
import {createConsoleLog,createNotificationCenter,parseTerminalLine,createTerminal,createMenuBarModel,deriveProjectProblems,summarizeProblems,createTestExplorer,MAX_TERMINAL_LINE} from '../lab/w3-ux-cockpit.mjs';
import {perspectiveIds,perspectiveDescriptor,perspectiveLayout} from '../lab/w3-ux-perspectives.mjs';
import {validateLayout} from '../studio/analysis.mjs';

// ----- workspace perspectives -----
test('exactly the 20 mission perspectives exist with admitted page bindings',()=>{
 assert.equal(perspectiveIds.length,20);
 const admitted=['vehicle','architecture','hardware','software','simulation','measurement','diagnostics','requirements','verification','project','assistant'];
 for(const id of perspectiveIds){
  const d=perspectiveDescriptor(id);
  assert.equal(d.id,id);
  assert.ok(admitted.includes(d.page),id+' page');
  assert.ok(d.tabs.includes(d.page),id+' tabs include page');
  assert.ok(d.tabs.every(t=>admitted.includes(t)),id+' admitted tabs');
  assert.equal(new Set(d.tabs).size,d.tabs.length,id+' unique tabs');
  if(d.secondary!==null){assert.ok(d.tabs.includes(d.secondary));assert.notEqual(d.secondary,d.page);}
  assert.ok(['explorer','inspector','monitor'].every(k=>typeof d.panels[k]==='boolean'));
  assert.ok(d.coverage.length>10);
 }
 // dedicated perspectives required by mission §37
 for(const required of ['vehicle-design','modeling-3d','electrical-architecture','network-architecture','software-architecture','source-development','simulation','scenario-development','adas-development','sensor-engineering','measurement','calibration','diagnostics','testing','requirements-engineering','traceability','runtime-monitoring','deployment','digital-twin-operation','reporting'])assert.ok(perspectiveIds.includes(required),required);
 assert.throws(()=>perspectiveDescriptor('nope'),RangeError);
 assert.throws(()=>perspectiveLayout('nope'),RangeError);
});

test('every perspective layout passes the admitted Studio layout validator unchanged',()=>{
 for(const id of perspectiveIds){
  const layout=perspectiveLayout(id);
  assert.equal(layout.version,1);
  const validated=validateLayout(structuredClone(layout));
  assert.deepEqual(validated,layout);
  assert.ok(Object.isFrozen(layout));
 }
});

// ----- console log -----
test('console log appends bounded entries, filters and exports deterministically',()=>{
 const log=createConsoleLog({capacity:3});
 const a=log.append({timestampMs:0,source:'Test',message:'first'});
 assert.equal(a.seq,1);assert.equal(a.level,'info');assert.equal(a.source,'test');
 log.append({timestampMs:1,level:'warn',source:'sim',message:'careful'});
 log.append({timestampMs:2,level:'error',source:'sim',message:'broken'});
 const c=log.append({timestampMs:3,level:'command',source:'terminal',message:'status'});
 assert.equal(c.seq,4);
 assert.equal(log.length,3);
 assert.deepEqual(log.list().map(e=>e.seq),[2,3,4]);
 assert.equal(log.list({level:'error'}).length,1);
 assert.equal(log.list({query:'BROKEN'}).length,1);
 assert.equal(log.list({query:'nothing'}).length,0);
 assert.throws(()=>log.list({level:'debug'}),RangeError);
 assert.throws(()=>log.list({query:5}),RangeError);
 const parsed=JSON.parse(log.exportJSON());
 assert.equal(parsed.version,1);assert.equal(parsed.entries.length,3);
 assert.equal(log.clear(),3);assert.equal(log.length,0);
});

test('console log refuses malformed entries',()=>{
 const log=createConsoleLog();
 for(const bad of [
  {timestampMs:-1,source:'x',message:'m'},
  {timestampMs:1.5,source:'x',message:'m'},
  {timestampMs:1,level:'trace',source:'x',message:'m'},
  {timestampMs:1,source:'',message:'m'},
  {timestampMs:1,source:'bad source!',message:'m'},
  {timestampMs:1,source:'x',message:'   '},
  {timestampMs:1,source:'x',message:42},
 ])assert.throws(()=>log.append(bad),RangeError);
 assert.throws(()=>createConsoleLog({capacity:0}),RangeError);
 assert.throws(()=>createConsoleLog({capacity:1.5}),RangeError);
});

// ----- notification center -----
test('notification center tracks unread state, dismissal and bounded history',()=>{
 const center=createNotificationCenter({capacity:2});
 const first=center.push({timestampMs:0,message:'one'});
 center.push({timestampMs:1,level:'error',message:'two'});
 const third=center.push({timestampMs:2,level:'warn',message:'three'});
 assert.equal(center.length,2);
 assert.deepEqual(center.list().map(i=>i.id),[3,2]);
 assert.equal(center.unreadCount(),2);
 assert.equal(center.markRead(first.id),false);
 assert.equal(center.markRead(third.id),true);
 assert.equal(center.unreadCount(),1);
 assert.equal(center.markAllRead(),1);
 assert.equal(center.unreadCount(),0);
 assert.equal(center.dismiss(third.id),true);
 assert.equal(center.dismiss(third.id),false);
 assert.equal(center.clearRead(),1);
 assert.equal(center.length,0);
 assert.throws(()=>center.push({timestampMs:0,level:'debug',message:'x'}),RangeError);
 assert.throws(()=>center.push({timestampMs:0,message:''}),RangeError);
});

// ----- terminal -----
test('terminal line parsing trims, lowercases and bounds input',()=>{
 assert.deepEqual(parseTerminalLine('  Open  vehicle '),{command:'open',args:['vehicle']});
 assert.deepEqual(parseTerminalLine('echo hello world'),{command:'echo',args:['hello','world']});
 assert.throws(()=>parseTerminalLine('   '),RangeError);
 assert.throws(()=>parseTerminalLine('x'.repeat(MAX_TERMINAL_LINE+1)),RangeError);
 assert.throws(()=>parseTerminalLine(42),RangeError);
});

test('terminal dispatches registered commands, keeps bounded history and refuses unknown input',()=>{
 const seen=[];
 const terminal=createTerminal({commands:[
  {name:'Greet',help:'greet someone',run:args=>{seen.push(args);return 'hello '+args.join(' ');}},
  {name:'fail',run:()=>{throw Error('boom');}},
 ]});
 assert.deepEqual(terminal.commandNames(),['fail','greet']);
 assert.equal(terminal.commandHelp('Greet'),'greet someone');
 const result=terminal.execute('greet world');
 assert.deepEqual(result,{command:'greet',args:['world'],output:'hello world'});
 assert.deepEqual(seen,[['world']]);
 assert.throws(()=>terminal.execute('nope'),/unknown-command:nope/);
 assert.throws(()=>terminal.execute('fail'),/boom/);
 assert.deepEqual(terminal.history(),['greet world','nope','fail']);
 terminal.clearHistory();assert.deepEqual(terminal.history(),[]);
 assert.throws(()=>createTerminal({commands:[{name:'greet',run(){}},{name:'greet',run(){}}]}),RangeError);
 assert.throws(()=>createTerminal({commands:[{name:'x'}]}),RangeError);
 assert.throws(()=>createTerminal({commands:'no'}),RangeError);
});

// ----- menu bar model -----
test('menu bar keyboard navigation wraps menus and items and activates enabled items only',()=>{
 let activated=null;
 const model=createMenuBarModel({menus:[
  {id:'one',label:'One',items:[{id:'a',label:'A',run:()=>{activated='a';}},{id:'b',label:'B',enabled:false,run:()=>{activated='b';}}]},
  {id:'two',label:'Two',items:[{id:'c',label:'C',run:()=>{activated='c';}}]},
 ]});
 assert.deepEqual(model.menus(),[{id:'one',label:'One',itemCount:2},{id:'two',label:'Two',itemCount:1}]);
 model.open(0);assert.equal(model.openMenu,0);assert.equal(model.openItem,0);
 model.moveItem(1);assert.equal(model.openItem,1);
 assert.equal(model.activate(),false);assert.equal(activated,null);
 model.moveItem(1);assert.equal(model.openItem,0);
 assert.equal(model.activate(),true);assert.equal(activated,'a');assert.equal(model.openMenu,-1);
 model.nextMenu();assert.equal(model.openMenu,0);
 model.open(1);model.nextMenu();assert.equal(model.openMenu,0);
 model.prevMenu();assert.equal(model.openMenu,1);
 model.moveItem(-1);assert.equal(model.openItem,0);
 model.close();
 assert.throws(()=>model.moveItem(1),RangeError);
 assert.throws(()=>model.activate(),RangeError);
 assert.equal(model.itemAt(1,0).id,'c');assert.equal(model.itemAt(1,5),null);
 assert.throws(()=>model.open(7),RangeError);
 assert.throws(()=>createMenuBarModel({menus:[]}),RangeError);
 assert.throws(()=>createMenuBarModel({menus:[{id:'x',label:'X',items:[]}]}),RangeError);
});

// ----- problem explorer -----
const snapshot=({ecus,links=[],services=[]})=>({name:'Reference',kind:'sedan',architecture:'zonal',ecus,links,services});
test('problem derivation reports real configuration defects with stable ordering',()=>{
 const problems=deriveProjectProblems(snapshot({ecus:[
  {id:'ecu-1',name:'Front',enabled:true},
  {id:'ecu-1',name:'Rear',enabled:true},
  {id:'ecu-2',name:'front',enabled:false},
  {id:'ecu-3',name:'Solo',enabled:true},
  {id:'  ',name:'Blank',enabled:true},
 ],links:[
  {from:'ecu-1',to:'ecu-2',kind:'power'},
  {from:'ecu-1',to:'ecu-missing',kind:'network'},
 ],services:[{id:'s1',ecu:'ecu-gone'}]}));
 const keys=problems.map(p=>p.messageKey);
 assert.ok(keys.includes('problemDuplicateId'));
 assert.ok(keys.includes('problemDuplicateName'));
 assert.ok(keys.includes('problemUnknownEndpoint'));
 assert.ok(keys.includes('problemUnlinkedEcu'));
 assert.ok(keys.includes('problemDisabledLinked'));
 assert.ok(keys.includes('problemEmptyName'));
 assert.ok(keys.includes('problemUnknownServiceEcu'));
 const counts=summarizeProblems(problems);
 assert.ok(counts.error>=3);assert.ok(counts.warning>=2);
 const rank={error:0,warning:1,info:2};
 const sorted=[...problems].sort((a,b)=>rank[a.severity]-rank[b.severity]);
 assert.deepEqual(problems.map(p=>p.severity),sorted.map(p=>p.severity));
 assert.equal(summarizeProblems([]).error,0);
 assert.throws(()=>summarizeProblems([{severity:'fatal'}]),RangeError);
 assert.throws(()=>deriveProjectProblems({}),RangeError);
 assert.throws(()=>deriveProjectProblems(null),RangeError);
});

test('a clean configuration reports no problems',()=>{
 const problems=deriveProjectProblems(snapshot({ecus:[{id:'a',name:'A',enabled:true},{id:'b',name:'B',enabled:false}],links:[{from:'a',to:'b',kind:'power'}],services:[]}));
 assert.deepEqual(problems.map(p=>p.messageKey),['problemDisabledLinked']);
 assert.deepEqual(summarizeProblems(problems),{error:0,warning:0,info:1});
});

// ----- test explorer -----
test('test explorer records verified runs, aggregates and bounds history',()=>{
 const explorer=createTestExplorer({capacity:3});
 const run=explorer.recordRun({timestampMs:0,source:'scenario',scenario:'acceleration',status:'pass',details:[{testId:'t1',status:'pass'},{testId:'t2',status:'fail'},{testId:'t3',status:'pass'}]});
 assert.equal(run.seq,1);assert.equal(run.passed,2);assert.equal(run.failed,1);
 explorer.recordRun({timestampMs:1,source:'scenario',scenario:'brake',status:'fail',details:[]});
 explorer.recordRun({timestampMs:2,source:'scenario',scenario:'wet',status:'skipped',details:[{testId:'t4',status:'skipped'}]});
 assert.equal(explorer.list().length,3);
 assert.deepEqual(explorer.list()[0].scenario,'wet');
 const summary=explorer.summary();
 assert.deepEqual(summary,{runs:3,passed:2,failed:1,skipped:1});
 const evicted=createTestExplorer({capacity:2});
 for(let i=0;i<3;i++)evicted.recordRun({timestampMs:i,source:'scenario',scenario:'s'+i,status:'pass',details:[]});
 assert.deepEqual(evicted.list().map(r=>r.scenario),['s2','s1']);
 assert.equal(explorer.clear(),3);assert.equal(explorer.length,0);
 assert.throws(()=>explorer.recordRun({timestampMs:0,source:'s',scenario:'x',status:'maybe'}),RangeError);
 assert.throws(()=>explorer.recordRun({timestampMs:0,source:'s',scenario:'',status:'pass'}),RangeError);
 assert.throws(()=>explorer.recordRun({timestampMs:0,source:'s',scenario:'x',status:'pass',details:[{testId:'t',status:'weird'}]}),RangeError);
 assert.throws(()=>explorer.recordRun({timestampMs:0,source:'s',scenario:'x',status:'pass',details:'no'}),RangeError);
 const parsed=JSON.parse(createTestExplorer().exportJSON());
 assert.equal(parsed.version,1);assert.deepEqual(parsed.runs,[]);
});
// ----- S37-09/S37-10 perspective coverage must name shipped tooling -----
test('ADAS and sensor-engineering coverage notes name controllers that actually ship',async()=>{
 const {ADAS_CONTROLLER_IDS,createAdasController}=await import('../lab/adas-controllers.mjs');
 const adas=perspectiveDescriptor('adas-development').coverage;
 const sensor=perspectiveDescriptor('sensor-engineering').coverage;
 // The declared perception/planner/fusion/calibration tooling must exist.
 for(const id of ['obstacle-detection','localization','path-planning','trajectory-tracking','acc','aeb','fcw','sensor-fusion'])assert.ok(ADAS_CONTROLLER_IDS.includes(id),id+' ships');
 assert.match(adas,/obstacle detection/i);
 assert.match(adas,/path planning/i);
 assert.match(adas,/never CARLA-class qualification/);
 assert.match(sensor,/sensor-fusion controller/i);
 assert.match(sensor,/calibration-map tooling/i);
 assert.match(sensor,/never calibrated hardware sensor models/);
 // Both perspectives remain honest about their basis: illustrative fixtures.
 assert.match(adas,/Illustrative educational implementations/);
 assert.match(sensor,/Educational fixtures/);
 // The fusion controller is constructible through the admitted factory.
 assert.ok(createAdasController('sensor-fusion'));
});
