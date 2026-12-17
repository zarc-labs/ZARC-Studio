// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* Bounded LSP client over stdio (mission §33, S33-04, W5 closure).

   This tooling module speaks the real LSP wire shape (Content-Length framed
   JSON-RPC 2.0) to the pinned in-repo native host `tools/native_development.py
   --lsp`. It is a bounded client on purpose:

   * One synchronous session: requests are framed and written to the server's
     stdin, stdin is closed, and the framed responses are parsed from stdout.
     The pinned host carries a persistent stream buffer, so pipelined frames
     are admitted; there is no persistent editor session claim.
   * Every bound is enforced client-side before anything is spawned: request
     count, framed message size, total output size and wall-clock timeout.
   * Only the pinned in-repo host is spoken to. Third-party language servers
     are out of admitted scope; the python executable is resolved from a fixed
     candidate list or an explicit absolute path.
   * The server's answers are only as deep as its lexical subset: keyword and
     identifier completion, declaration lookup and document symbols. Nothing
     here claims semantic analysis or IDE-grade language services.

   The module lives in tools/ (tooling layer) because it spawns a process via
   Node built-ins; the domain layer forbids those. */
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {isAbsolute} from 'node:path';

export const LSP_CLIENT='zarc-studio.bounded-lsp-client/1';
export const LSP_WORKER=fileURLToPath(new URL('./native_development.py',import.meta.url));

export const LSP_CLIENT_LIMITS=Object.freeze({
 REQUESTS:64,
 REQUEST_BYTES:256*1024,
 OUTPUT_BYTES:4*1024*1024,
 TIMEOUT_MS:30000,
});

const PYTHON_CANDIDATES=Object.freeze(['python3','python']);
const FORBIDDEN_KEYS=new Set(['__proto__','constructor','prototype']);

function boundedObject(value,path){
 if(value===null||typeof value!=='object'||Array.isArray(value))throw Error(path+' must be a plain object');
 for(const key of Object.keys(value)){
  if(FORBIDDEN_KEYS.has(key))throw Error(path+' must not carry the key '+key);
 }
 return value;
}

/* Resolve the python executable: an explicit absolute path is honoured,
   otherwise the fixed candidate list is probed with --version. Returns null
   when no candidate exists, so callers refuse instead of guessing. */
export function resolvePython({python=null}={}){
 if(python!==null){
  if(!isAbsolute(python))throw Error('An explicit python path must be absolute');
  const probe=spawnSync(python,['--version'],{stdio:'ignore',timeout:LSP_CLIENT_LIMITS.TIMEOUT_MS});
  if(probe.error||probe.status!==0)throw Error('The explicit python executable failed its version probe: '+python);
  return python;
 }
 for(const candidate of PYTHON_CANDIDATES){
  const probe=spawnSync(candidate,['--version'],{stdio:'ignore',timeout:LSP_CLIENT_LIMITS.TIMEOUT_MS});
  if(!probe.error&&probe.status===0)return candidate;
 }
 return null;
}

/* Frame one JSON-RPC message with its Content-Length header. */
export function frameMessage(message){
 boundedObject(message,'lsp message');
 if(message.jsonrpc!=='2.0')throw Error('lsp message must declare jsonrpc 2.0');
 const raw=Buffer.from(JSON.stringify(message),'utf8');
 if(raw.length>LSP_CLIENT_LIMITS.REQUEST_BYTES)throw Error('lsp message exceeds the '+LSP_CLIENT_LIMITS.REQUEST_BYTES+'-byte bound');
 return Buffer.concat([Buffer.from('Content-Length: '+raw.length+'\r\n\r\n','ascii'),raw]);
}

/* Parse consecutive framed messages from a stdout buffer. Malformed framing,
   a missing header or an over-bound stream is refused, never skipped. */
export function parseMessageStream(bytes,{outputBytes=LSP_CLIENT_LIMITS.OUTPUT_BYTES}={}){
 if(!Buffer.isBuffer(bytes))throw Error('parseMessageStream requires a Buffer');
 if(bytes.length>outputBytes)throw Error('lsp output exceeds the '+outputBytes+'-byte bound');
 const messages=[];
 let offset=0;
 while(offset<bytes.length){
  const windowEnd=Math.min(bytes.length,offset+8192+4);
  const localHeaderEnd=bytes.subarray(offset,windowEnd).indexOf('\r\n\r\n');
  if(localHeaderEnd<0)throw Error('lsp output contains an incomplete frame header');
  const headerEnd=offset+localHeaderEnd;
  if(headerEnd<0)throw Error('lsp output contains an incomplete frame header');
  const header=bytes.toString('ascii',offset,headerEnd);
  const lengths=header.split('\r\n').filter(line=>line.toLowerCase().startsWith('content-length:'));
  if(lengths.length!==1)throw Error('lsp frame carries an invalid Content-Length header');
  const size=Number(lengths[0].split(':').slice(1).join(':').trim());
  if(!Number.isInteger(size)||size<=0)throw Error('lsp frame declares an invalid Content-Length');
  const start=headerEnd+4;
  if(start+size>bytes.length)throw Error('lsp frame body is truncated');
  const value=JSON.parse(bytes.toString('utf8',start,start+size));
  boundedObject(value,'lsp response');
  if(value.jsonrpc!=='2.0')throw Error('lsp response must declare jsonrpc 2.0');
  messages.push(value);
  offset=start+size;
  if(messages.length>LSP_CLIENT_LIMITS.REQUESTS)throw Error('lsp output exceeds the message bound');
 }
 return messages;
}

/* Run one bounded session against the pinned native host. `requests` is an
   ordered list of JSON-RPC messages; the last should be {"method":"exit"}.
   Returns the process exit code and the parsed response list. */
export function runLspSession(requests,{python=null,timeoutMs=LSP_CLIENT_LIMITS.TIMEOUT_MS,cwd=null}={}){
 if(!Array.isArray(requests)||requests.length===0)throw Error('lsp session requires at least one request');
 if(requests.length>LSP_CLIENT_LIMITS.REQUESTS)throw Error('lsp session exceeds the '+LSP_CLIENT_LIMITS.REQUESTS+'-request bound');
 const frames=requests.map((request,index)=>frameMessage(request));
 const resolved=resolvePython({python});
 if(resolved===null)throw Error('No python executable found for the pinned LSP host');
 const result=spawnSync(resolved,['-I','-B',LSP_WORKER,'--lsp'],{
  input:Buffer.concat(frames),
  timeout:Number.isSafeInteger(timeoutMs)&&timeoutMs>0?timeoutMs:LSP_CLIENT_LIMITS.TIMEOUT_MS,
  maxBuffer:LSP_CLIENT_LIMITS.OUTPUT_BYTES,
  cwd:cwd===null?undefined:cwd,
  stdio:['pipe','pipe','pipe'],
  shell:false,
 });
 if(result.error)throw Error('lsp host could not be spawned: '+result.error.message);
 if(result.signal!==null)throw Error('lsp host terminated by signal '+result.signal);
 const messages=parseMessageStream(result.stdout);
 const responses={};
 for(const message of messages){
  if(message.id!==undefined&&message.id!==null)responses[String(message.id)]=message;
 }
 return {client:LSP_CLIENT,exitCode:result.status??null,messages,responses};
}

/* Request builders for the admitted method subset, so callers never hand-roll
   the wire shape. */
export const lspInitialize=id=>({jsonrpc:'2.0',id,method:'initialize',params:{capabilities:{},processId:null,rootUri:null}});
export const lspDidOpen=(uri,languageId,text)=>({jsonrpc:'2.0',method:'textDocument/didOpen',params:{textDocument:{uri,languageId,text}}});
export const lspDidClose=uri=>({jsonrpc:'2.0',method:'textDocument/didClose',params:{textDocument:{uri}}});
export const lspCompletion=(id,uri,line,character)=>({jsonrpc:'2.0',id,method:'textDocument/completion',params:{textDocument:{uri},position:{line,character}}});
export const lspDefinition=(id,uri,line,character)=>({jsonrpc:'2.0',id,method:'textDocument/definition',params:{textDocument:{uri},position:{line,character}}});
export const lspDocumentSymbol=(id,uri)=>({jsonrpc:'2.0',id,method:'textDocument/documentSymbol',params:{textDocument:{uri}}});
export const lspShutdown=id=>({jsonrpc:'2.0',id,method:'shutdown'});
export const lspExit=()=>({jsonrpc:'2.0',method:'exit'});