/* SPDX-License-Identifier: MIT */
/* W5 closure (mission §33, S33-04): bounded LSP client over stdio speaking the
   real LSP wire shape to the pinned in-repo native host
   (tools/native_development.py --lsp). These tests are also the server smoke
   test: a full initialize -> open -> query -> shutdown -> exit session runs for
   real through the repo test harness. No external language server is involved
   and no semantic-analysis depth is claimed beyond the lexical subset. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {
 LSP_CLIENT,LSP_CLIENT_LIMITS,LSP_WORKER,
 resolvePython,frameMessage,parseMessageStream,runLspSession,
 lspInitialize,lspDidOpen,lspDidClose,lspCompletion,lspDefinition,lspDocumentSymbol,lspShutdown,lspExit,
} from '../tools/w3-lsp-client.mjs';

const PYTHON_SOURCE=['def alpha(first, second):','    return first + second','','class Beta:','    gamma = 1',''].join('\n');
const URI='file:///bounded/test_document.py';

const session=options=>runLspSession([
 lspInitialize(1),
 lspDidOpen(URI,'python',PYTHON_SOURCE),
 lspCompletion(2,URI,1,11),
 lspDocumentSymbol(3,URI),
 lspDefinition(4,URI,0,9),
 lspCompletion(5,URI,2,0),
 lspShutdown(6),
 lspExit(),
],options);

test('the client frames and parses the real LSP wire shape',()=>{
 const framed=frameMessage(lspInitialize(1));
 assert.match(framed.toString('ascii',0,30),/^Content-Length: \d+\r\n\r\n/);
 const parsed=parseMessageStream(framed);
 assert.equal(parsed.length,1);
 assert.equal(parsed[0].method,'initialize');
 assert.throws(()=>frameMessage({jsonrpc:'1.0',id:1}),/jsonrpc 2.0/);
 assert.throws(()=>frameMessage(JSON.parse('{"jsonrpc":"2.0","id":1,"__proto__":null}')),/must not carry the key/);
 assert.throws(()=>parseMessageStream(Buffer.from('no header here')),/incomplete frame header/);
 assert.throws(()=>parseMessageStream(Buffer.from('Content-Length: 999\r\n\r\n{}')),/truncated/);
 assert.ok(LSP_WORKER.endsWith('native_development.py'));
});

test('a full bounded session runs against the pinned native host',()=>{
 const python=resolvePython();
 if(python===null){
  // Honest skip: this host has no python interpreter; the session cannot run.
  console.log('de-lsp-client: no python executable found; server session skipped');
  return;
 }
 const result=session();
 assert.equal(result.client,LSP_CLIENT);
 assert.equal(result.exitCode,0,'the server must exit cleanly on exit');
 const initialize=result.responses['1'];
 assert.equal(initialize.result.serverInfo.name,'zarc-bounded-lsp');
 assert.ok(initialize.result.capabilities.completionProvider);
 // Completion after 'return ' (empty prefix, line 1) offers keywords and words.
 const completion=result.responses['2'].result;
 assert.ok(Array.isArray(completion.items));
 const labels=completion.items.map(item=>item.label);
 assert.ok(labels.includes('first'));
 assert.ok(labels.includes('return'));
 assert.ok(labels.includes('def'));
 // Document symbols cover the lexical declarations only.
 const symbols=result.responses['3'].result;
 const names=symbols.map(symbol=>symbol.name);
 assert.ok(names.includes('alpha'));
 assert.ok(names.includes('Beta'));
 assert.ok(symbols.every(symbol=>[12,5,3].includes(symbol.kind)));
 // Definition of 'alpha' at the end of its declaration name resolves to line 0.
 const locations=result.responses['4'].result;
 assert.ok(locations.length>=1);
 assert.equal(locations[0].range.start.line,0);
 assert.equal(locations[0].range.start.character,4);
 // An empty-prefix completion stays within the server's 128-item bound.
 assert.ok(result.responses['5'].result.items.length<=128);
 assert.equal(result.responses['6'].result,null);
});

test('protocol violations are reported, not silently ignored',()=>{
 const python=resolvePython();
 if(python===null){console.log('de-lsp-client: no python executable found; refusal session skipped');return;}
 const result=runLspSession([
  lspInitialize(1),
  lspDidOpen('file:///bad.txt','text','hello'),
  lspCompletion(2,'file:///never-opened.c',0,0),
  lspShutdown(3),
  lspExit(),
 ]);
 assert.equal(result.exitCode,0);
 // didOpen carries no id; the refusal is reported against the null id.
 const refusals=result.messages.filter(message=>message.error);
 assert.ok(refusals.length>=2,'unsupported language and unopened document must be refused');
 assert.ok(refusals.some(message=>/Unsupported language id/.test(message.error.message)));
 assert.ok(refusals.some(message=>/Document is not open/.test(message.error.message)));
});

test('the client closes a dead server cleanly and refuses unbounded sessions',()=>{
 // Closing stdin before any request: the server must terminate on EOF, not loop.
 const python=resolvePython();
 if(python===null){console.log('de-lsp-client: no python executable found; EOF session skipped');return;}
 const result=runLspSession([lspShutdown(1)]);
 assert.equal(result.exitCode,0);
 assert.equal(result.responses['1'].result,null);
 assert.throws(()=>runLspSession([]),/at least one request/);
 assert.throws(()=>runLspSession(Array.from({length:LSP_CLIENT_LIMITS.REQUESTS+1},(_,i)=>lspInitialize(i))),/request bound/);
 assert.throws(()=>resolvePython({python:'relative/python.exe'}),/must be absolute/);
});

test('didClose releases the document so later queries are refused',()=>{
 const python=resolvePython();
 if(python===null){console.log('de-lsp-client: no python executable found; close session skipped');return;}
 const result=runLspSession([
  lspInitialize(1),
  lspDidOpen(URI,'python',PYTHON_SOURCE),
  lspDidClose(URI),
  lspDocumentSymbol(2,URI),
  lspExit(),
 ]);
 assert.equal(result.exitCode,0);
 const refusal=result.messages.find(message=>message.error&&/Document is not open/.test(message.error.message));
 assert.ok(refusal,'closing the document must invalidate later queries');
});