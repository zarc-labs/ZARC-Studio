// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {sourceLanguage,findSource,previewReplacement,parseCompilerDiagnostics,parseRecordedTrace,filterRecordedTrace,exportRecordedTrace,searchWorkspace,previewWorkspaceReplacement,applyWorkspaceReplacement,lineChange,generateSource,compareRecordedTraces,bindCompilerDiagnostics,sourceTokens,sourceSymbols,sourceCompletions,formatSourceWhitespace,conflictMarkers,summarizeRecordedTrace} from '../core/source-workbench.mjs';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

test('recognises common embedded source and configuration names', () => {
  for (const [name,language] of Object.entries({
    'src/main.c':'c','C:\\work\\main.CPP':'cpp','lib.rs':'rust','main.py':'python',
    'app.mjs':'javascript','app.ts':'typescript','start.S':'assembly',
    'a.json':'json','a.yaml':'yaml','a.xml':'xml','CMakeLists.txt':'cmake',
    'Kconfig.board':'kconfig','board.overlay':'devicetree','README':'text',
    'foo.constructor':'text'
  })) assert.equal(sourceLanguage(name),language);
});
test('literal source search and replacement preserve editor offsets and input', () => {
  const text='🚗 foo.* foo.*';
  assert.deepEqual(findSource(text,'foo.*'),[{start:3,end:8},{start:9,end:14}]);
  assert.deepEqual(previewReplacement(text,'foo.*','$&'),{count:2,text:'🚗 $& $&'});
  assert.equal(text,'🚗 foo.* foo.*');
  assert.deepEqual(findSource('aaaa','aa'),[{start:0,end:2},{start:2,end:4}]);
  assert.throws(()=>findSource('a',''),/Empty/);
  assert.throws(()=>findSource('a'.repeat(10001),'a'),/Too many/);
  assert.throws(()=>findSource('é'.repeat(1000001),'a'),/oversized/);
  assert.throws(()=>previewReplacement('a'.repeat(1000),'a','b'.repeat(4096)),/oversized/);
});
test('compiler diagnostics retain original log positions and optional column', () => {
  const log='building\nsrc/main.c:12:4: error: invalid type\r\nC:\\work\\a.cpp:7: warning: unused\nfinished';
  assert.deepEqual(parseCompilerDiagnostics(log),[
    {file:'src/main.c',line:12,column:4,severity:'error',message:'invalid type',logLine:2},
    {file:'C:\\work\\a.cpp',line:7,column:null,severity:'warning',message:'unused',logLine:3}
  ]);
  assert.throws(()=>parseCompilerDiagnostics('a:999999999999999999: error: x'),/integer range/);
  assert.deepEqual(parseCompilerDiagnostics('ordinary output'),[]);
});
const events=[
  {clock:'run-a',kind:'task',label:'start',timeUs:0},
  {clock:'run-a',kind:'network',label:'receive',timeUs:5},
  {clock:'run-a',kind:'task',label:'finish',timeUs:5}
];
const trace=events.map(e=>JSON.stringify(e)).join('\n');
test('recorded traces validate, filter, and round-trip without clock conversion', () => {
  assert.deepEqual(parseRecordedTrace(trace,'run-a'),events);
  assert.deepEqual(filterRecordedTrace(trace,'run-a',{startUs:5,kind:'task',contains:'fin'}),[events[2]]);
  assert.deepEqual(parseRecordedTrace(exportRecordedTrace(trace,'run-a',{endUs:0}),'run-a'),[events[0]]);
  assert.equal(exportRecordedTrace(trace,'run-a',{startUs:6}),'');
  assert.ok(Object.isFrozen(parseRecordedTrace(trace,'run-a')[0]));
});
test('invalid trace scope, unknown fields, time and size fail closed', () => {
  assert.throws(()=>parseRecordedTrace(trace,'run-b'),/Invalid trace/);
  assert.throws(()=>parseRecordedTrace(JSON.stringify({...events[0],unexpected:1}),'run-a'),/Invalid trace/);
  assert.throws(()=>parseRecordedTrace(events.slice().reverse().map(e=>JSON.stringify(e)).join('\n'),'run-a'),/Invalid trace/);
  assert.throws(()=>parseRecordedTrace(JSON.stringify({...events[0],timeUs:-1}),'run-a'),/Invalid trace/);
  assert.throws(()=>parseRecordedTrace(JSON.stringify({...events[0],timeUs:0.1}),'run-a'),/Invalid trace/);
  assert.throws(()=>parseRecordedTrace('null','run-a'),/Invalid trace/);
  assert.throws(()=>filterRecordedTrace(trace,'run-a',{startUs:5,endUs:4}),/Invalid trace window/);
});

test('workspace replacement is explicit and refuses stale snapshots atomically',()=>{
  const docs=[{name:'a.c',text:'int a;'},{name:'b.c',text:'int b;'}];
  assert.equal(searchWorkspace(docs,'int').length,2);
  const p=previewWorkspaceReplacement(docs,'int','long');
  assert.equal(docs[0].text,'int a;');
  assert.deepEqual(applyWorkspaceReplacement(docs,p),[{name:'a.c',text:'long a;'},{name:'b.c',text:'long b;'}]);
  assert.throws(()=>applyWorkspaceReplacement([{...docs[0],text:'changed'},docs[1]],p),/Stale/);
  assert.throws(()=>searchWorkspace([docs[0],docs[0]],'int'),/identity/);
});
test('line changes and source templates preserve repeatability and safe identifiers',()=>{
  assert.deepEqual(lineChange('a\nb\nc','a\nx\nc'),{startLine:2,removed:['b'],added:['x']});
  assert.deepEqual(lineChange('a','a'),{startLine:2,removed:[],added:[]});
  const generated=generateSource('c-component','engine');
  assert.deepEqual(generated,generateSource('c-component','engine'));
  assert.equal(generated.templateVersion,1);
  assert.match(generated.files['engine.h'],/ENGINE_H/);
  assert.throws(()=>generateSource('c-component','../escape'),/identifier/);
  assert.throws(()=>generateSource('constructor','safe'),/Unknown/);
});
test('trace comparison reports positional time and content differences',()=>{
  assert.deepEqual(compareRecordedTraces(trace,trace,'run-a').changes,[]);
  const modified=events.map((e,i)=>JSON.stringify(i===2?{...e,timeUs:7}:e)).join('\n');
  const diff=compareRecordedTraces(trace,modified,'run-a');
  assert.equal(diff.changes[0].deltaUs,2);
  assert.equal(diff.changes[0].index,2);
  assert.throws(()=>compareRecordedTraces(trace,trace,'other'),/Invalid trace/);
});

const buildTool=fileURLToPath(new URL('../tools/source_build.py',import.meta.url));
// Windows installs the interpreter as `python`; `python3` there is a Microsoft
// Store alias that exits non-zero when no Python was installed from the Store.
const python=process.platform==='win32'?'python':'python3';
test('operator CLI discovers installed tools and requires explicit build authorization',()=>{
  const discovery=spawnSync(python,[buildTool,'discover'],{encoding:'utf8',timeout:15000});
  assert.equal(discovery.status,0,discovery.stderr);
  const tools=JSON.parse(discovery.stdout);
  assert.equal(typeof tools.gcc.available,'boolean');
  assert.equal(typeof tools.gdb.available,'boolean');
  const denied=spawnSync(python,[buildTool,'build-fixture','--compiler','gcc','--variant','debug'],{encoding:'utf8',timeout:15000});
  assert.notEqual(denied.status,0);
});
test('available native compiler produces real fixed-fixture provenance',t=>{
  const discovery=spawnSync(python,[buildTool,'discover'],{encoding:'utf8',timeout:15000});
  assert.equal(discovery.status,0,discovery.stderr);
  const tools=JSON.parse(discovery.stdout);
  const compiler=tools.gcc.available?'gcc':tools.clang.available?'clang':null;
  if(!compiler){t.skip('No admitted host C compiler installed');return}
  for(const variant of ['debug','release']){
    const result=spawnSync(python,[buildTool,'build-fixture','--compiler',compiler,'--variant',variant,'--authorize-local-compiler'],{encoding:'utf8',timeout:45000});
    assert.equal(result.status,0,result.stderr);
    const evidence=JSON.parse(result.stdout);
    assert.equal(evidence.variant,variant);
    assert.match(evidence.artifactSha256,/^[a-f0-9]{64}$/);
    assert.ok(evidence.artifactBytes>0);
    assert.equal(evidence.acceptance,'NOT RUN');
  }
});

test('lexical assistance reports exact UTF-16 ranges, declarations and completions',()=>{
  const text='// 🚗\nclass Engine { const torque = 42; }';
  const tokens=sourceTokens(text,'javascript');
  assert.equal(tokens[0].kind,'comment');
  for(const token of tokens)assert.equal(text.slice(token.start,token.end),token.value);
  assert.deepEqual(sourceSymbols(text,'javascript').map(s=>s.name),['Engine','torque']);
  assert.deepEqual(sourceCompletions(text,'javascript','tor'),['torque']);
  assert.ok(sourceCompletions(text,'javascript','ret').includes('return'));
  assert.throws(()=>sourceTokens('x '.repeat(10001),'c'),/Too many/);
});
test('whitespace formatting and conflict inspection are literal and do not resolve merges',()=>{
  assert.equal(formatSourceWhitespace('  a  \r\n\tb\t\n'),'  a\r\n\tb\n');
  assert.deepEqual(conflictMarkers('<<<<<<< ours\nx\n=======\ny\n>>>>>>> theirs').map(m=>m.line),[1,3,5]);
  assert.deepEqual(conflictMarkers('  =======\n=======x'),[]);
});
test('recorded timeline summary preserves evidence boundary',()=>{
  const summary=summarizeRecordedTrace(trace,'run-a');
  assert.equal(summary.count,3);
  assert.equal(summary.durationUs,5);
  assert.equal(summary.timestampAccuracy,'UNKNOWN');
  assert.deepEqual(summary.kinds,[{kind:'network',count:1},{kind:'task',count:2}]);
  assert.equal(summarizeRecordedTrace('','run-a').durationUs,null);
});

test('native rebuild comparison measures the actual object hashes',t=>{
  const discovery=spawnSync(python,[buildTool,'discover'],{encoding:'utf8',timeout:15000});
  assert.equal(discovery.status,0,discovery.stderr);
  const tools=JSON.parse(discovery.stdout);
  const compiler=tools.gcc.available?'gcc':tools.clang.available?'clang':null;
  if(!compiler){t.skip('No admitted host C compiler installed');return}
  const run=spawnSync(python,[buildTool,'verify-fixture','--compiler',compiler,'--variant','release','--authorize-local-compiler'],{encoding:'utf8',timeout:85000});
  assert.equal(run.status,0,run.stderr);
  const data=JSON.parse(run.stdout);
  assert.equal(data.identicalObject,data.first.artifactSha256===data.second.artifactSha256);
});
test('fixed GDB demo requires explicit local debug authorization',()=>{
  const denied=spawnSync(python,[buildTool,'debug-fixture','--compiler','gcc'],{encoding:'utf8',timeout:15000});
  assert.notEqual(denied.status,0);
});
test('explicit opt-in actual GDB test on a local fixed fixture',t=>{
  if(process.env.ZARC_TEST_LOCAL_GDB!=='1'){t.skip('Explicit local GDB authorization not enabled');return}
  const run=spawnSync(python,[buildTool,'debug-fixture','--compiler','gcc','--authorize-local-debug'],{encoding:'utf8',timeout:85000});
  assert.equal(run.status,0,run.stderr);
  const result=JSON.parse(run.stdout);
  assert.equal(result.observedValue,41);
  assert.equal(result.normalExit,true);
  assert.equal(result.physicalHardware,false);
});


test('retained compiler diagnostics bind exact imported lines without basename guessing',()=>{
 const docs=[{name:'main.c',text:'int a;\r\n🚗 bad;\r\n'},{name:'other.c',text:'line'}];
 const log='main.c:2:5: error: bad\n/path/main.c:2: error: foreign\nother.c:3: warning: missing\nmain.c:3: note: end';
 const result=bindCompilerDiagnostics(docs,log);
 assert.deepEqual(result.map(d=>d.binding),['line-only','unresolved','out-of-range','line-only']);
 assert.equal(docs[0].text.slice(result[0].start,result[0].end),'🚗 bad;');
 assert.equal(result[1].documentIndex,null);assert.equal(result[2].start,null);assert.equal(result[3].start,result[3].end);
 assert.throws(()=>bindCompilerDiagnostics([...docs,docs[0]],log),/Invalid document identity/);
});
