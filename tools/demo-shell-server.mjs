/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// WS1 demo shell server (blueprint §B.1): serves the deterministic shell page
// and streams the demo-environment snapshot to the admitted Babylon 7.54.3
// renderer. Tooling layer: Node built-ins admitted; may import domain.
//
//   node tools/demo-shell-server.mjs [--port 8761]
//
// Explicit served-path allowlist (same discipline as tools/browser-smoke.mjs):
//   /                         generated shell HTML (CSP script-src 'self')
//   /studio/demo-shell.mjs    the shell module, byte-exact from disk
//   /node_modules/babylonjs/babylon.js  admitted UMD build, byte-exact from disk
//   /api/snapshot             deterministic bounded snapshot (computed once, cached)
//   /api/report               the full deterministic report (computed once, cached)
// Anything else answers 404 {"error":"path-not-admitted"} — no directory
// traversal, no filesystem listing, no dynamic route synthesis. The snapshot is
// computed through lab/demo-environment-core.mjs on first request and cached, so
// repeated reads are byte-identical; every payload carries SIMULATED /
// acceptance NOT RUN labels. Port 8761 by default (npm start uses 8760).
import {createServer} from 'node:http';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {createDemoEnvironment} from '../lab/demo-environment-core.mjs';
import {buildShellViewModel,SHELL_LABELS,DEMO_SHELL_SCHEMA} from '../studio/demo-shell.mjs';

const ROOT=fileURLToPath(new URL('../',import.meta.url));
export const SHELL_SERVER_DEFAULT_PORT=8761;
export const SHELL_ADMITTED_PATHS=Object.freeze(['/', '/studio/demo-shell.mjs', '/node_modules/babylonjs/babylon.js', '/api/snapshot', '/api/report']);

const SHELL_HTML='<!DOCTYPE html>\n'+
'<html lang="en">\n<head>\n<meta charset="utf-8">\n'+
'<meta http-equiv="Content-Security-Policy" content="default-src \'self\'; script-src \'self\'; style-src \'self\' \'unsafe-inline\'; img-src \'self\' data:;">\n'+
'<title>ZARC-Studio WS1 demo shell — SIMULATED / VIRTUAL-ONLY</title>\n'+
'<style>body{font-family:monospace;margin:2rem;background:#111;color:#eee}#demo-shell-canvas{width:90vw;height:60vh;border:1px solid #333}#demo-shell-status{margin-top:1rem;white-space:pre-wrap}</style>\n'+
'</head>\n<body>\n'+
'<h1>Integrated demo environment — Demo A (SIMULATED, VIRTUAL-ONLY, acceptance NOT RUN)</h1>\n'+
'<canvas id="demo-shell-canvas"></canvas>\n'+
'<div id="demo-shell-status">booting…</div>\n'+
'<script src="/node_modules/babylonjs/babylon.js"></script>\n'+
'<script type="module" src="/studio/demo-shell.mjs"></script>\n'+
'</body>\n</html>\n';

function snapshotOf(report){
 return JSON.stringify({
  schema:DEMO_SHELL_SCHEMA,
  labels:SHELL_LABELS,
  demo:report.demo,scenario:report.scenario,overall:report.overall,seed:report.seed,
  clock:{...report.clock},
  legs:report.legs.map(l=>({id:l.id,status:l.status})),
  stages:report.stages.map(s=>({stage:s.stage,status:s.status})),
  refusals:report.refusals.map(r=>({id:r.id,reason:r.reason})),
  trace:report.trace,
  runtimeSession:{sessionIds:report.session,runtimeEvidenceClass:'FIXTURE',realInterop:false,acceptance:'NOT RUN'}
 },null,2)+'\n';
}

export async function createDemoShellServer({port=SHELL_SERVER_DEFAULT_PORT,host='127.0.0.1',report=null}={}){
 let cachedReport=report;
 let cachedViewModel=null;
 let cachedSnapshot=null;
 let cachedFullReport=null;
 const ensureReport=async()=>{
  if(!cachedReport){
   const environment=createDemoEnvironment({seed:7});
   cachedReport=await environment.run();
  }
  if(cachedSnapshot===null){
   cachedSnapshot=snapshotOf(cachedReport);
   cachedFullReport=JSON.stringify(cachedReport,null,2)+'\n';
   cachedViewModel=buildShellViewModel(cachedReport);
  }
  return cachedReport;
 };
 const server=createServer(async(req,res)=>{
  const pathname=(req.url??'/').split('?')[0];
  if(req.method!=='GET'&&req.method!=='HEAD'){res.writeHead(405,{'content-type':'application/json'});res.end(JSON.stringify({error:'method-not-admitted'}));return;}
  try{
   if(!SHELL_ADMITTED_PATHS.includes(pathname)){res.writeHead(404,{'content-type':'application/json'});res.end(JSON.stringify({error:'path-not-admitted',pathname}));return;}
   if(pathname==='/'){res.writeHead(200,{'content-type':'text/html; charset=utf-8'});res.end(SHELL_HTML);return;}
   if(pathname==='/studio/demo-shell.mjs'){res.writeHead(200,{'content-type':'text/javascript; charset=utf-8'});res.end(readFileSync(resolve(ROOT,'studio/demo-shell.mjs')));return;}
   if(pathname==='/node_modules/babylonjs/babylon.js'){res.writeHead(200,{'content-type':'text/javascript; charset=utf-8'});res.end(readFileSync(resolve(ROOT,'node_modules/babylonjs/babylon.js')));return;}
   if(pathname==='/api/snapshot'){await ensureReport();res.writeHead(200,{'content-type':'application/json; charset=utf-8'});res.end(cachedSnapshot);return;}
   if(pathname==='/api/report'){await ensureReport();res.writeHead(200,{'content-type':'application/json; charset=utf-8'});res.end(cachedFullReport);return;}
   res.writeHead(500,{'content-type':'application/json'});res.end(JSON.stringify({error:'unexpected'}));
  }catch(error){
   res.writeHead(500,{'content-type':'application/json'});res.end(JSON.stringify({error:String(error)}));
  }
 });
 // A port conflict must reject, not raise an unhandled 'error' event on the
 // server (same discipline as services/collaboration-http.mjs and
 // services/sim-loopback-transport.mjs).
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(port,host,resolve);});
 return {server,url:'http://'+host+':'+server.address().port,close:()=>new Promise(r=>server.close(r)),admittedPaths:SHELL_ADMITTED_PATHS,
  peekViewModel:()=>cachedViewModel};
}

if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
 const argv=process.argv.slice(2);
 let port=SHELL_SERVER_DEFAULT_PORT;
 for(let i=0;i<argv.length;i++){
  if(argv[i]==='--help'||argv[i]==='-h'){console.log('Usage: node tools/demo-shell-server.mjs [--port 8761]');process.exit(0);}
  const [key,value]=argv[i].startsWith('--')&&(argv[i].includes('=')?[argv[i].slice(0,argv[i].indexOf('=')),argv[i].slice(argv[i].indexOf('=')+1)]:[argv[i],null]);
  if(key==='--port'){port=Number(value??argv[++i]);if(!Number.isSafeInteger(port)||port<1||port>65535)throw Error('Port must be 1..65535');}
  else throw Error('Unknown argument: '+argv[i]);
 }
 let handle;
 try{handle=await createDemoShellServer({port});}
 catch(error){console.error('WS1 demo shell server failed to start on port '+port+': '+String(error));process.exit(1);}
 console.log('WS1 demo shell serving '+handle.url+' — SIMULATED / VIRTUAL-ONLY / acceptance NOT RUN. Admitted paths: '+SHELL_ADMITTED_PATHS.join(', '));
 const shutdown=()=>{handle.close().then(()=>process.exit(0));};
 process.on('SIGINT',shutdown);process.on('SIGTERM',shutdown);
}