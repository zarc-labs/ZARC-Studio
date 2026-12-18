/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// WS3 runtime/diagnostics interop — genuine ZARC Python peers (mission §53
// runtime surface). Both peers are invoked as subprocesses against the
// read-only ZARC checkout with PYTHONPATH=src set EXPLICITLY in every
// environment (documented hazard: ZARC packages resolve only under src).
//
// Peer 1 — shared-memory mailbox: the admitted ZARC engineering.simulation.
// service_bridge.py serve_mailbox/MailboxAdapter exchange over a genuine
// multiprocessing.shared_memory mailbox with a loopback HTTP authority. The
// Node side owns no mailbox implementation; it spawns the ZARC peer driver.
//
// Peer 2 — MDF 4.10: Studio's tools/measurement_mdf.py dependency-free
// projection preflight (check) runs anywhere; the ZARC independent reader
// check (engineering.local_exchange.studio_mdf_peer) fails closed unless the
// pinned optional packages (asammdf==8.8.35, mdfreader==4.8.1) are
// provisioned and a ZARC-generated export folder is supplied.
//
// FAIL-CLOSED HONESTY (binding): a peer that is unavailable or unusable on
// this host is recorded as NOT RUN with the exact captured reason and a
// sha256 digest of its raw stderr — never faked, never silently skipped.
// Only an actually executed exchange may carry real_interop:true.

import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {existsSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

export const INTEROP_SCHEMA='zarc-studio.demo-runtime-interop/1';
export const MAILBOX_SCHEMA='zarc-studio.demo-runtime-mailbox/1';
export const MDF_SCHEMA='zarc-studio.demo-runtime-mdf/1';
export const ZARC_PYTHONPATH='src';

// Documented ZARC estate resolution: ZARC_SOURCE wins, else the sibling
// checkout beside the Studio repository (the programme layout). An absent
// checkout is an explicit NOT-RUN reason, never a silent skip.
const REPO_ROOT=resolve(join(fileURLToPath(new URL('.',import.meta.url)),'..'));
export function resolveZarcRoot({env=process.env}={}){
 if(typeof env.ZARC_SOURCE==='string'&&env.ZARC_SOURCE.trim()!=='')return {root:resolve(env.ZARC_SOURCE.trim()),source:'environment'};
 const root=resolve(REPO_ROOT,'../../ZARC');
 return {root,source:'default-sibling'};
}

// The ZARC peer driver. It is written to a temporary directory OUTSIDE the
// read-only ZARC checkout, executed with cwd=<zarc root> and PYTHONPATH=src.
// Deterministic: one canonical JSON line on stdout, no wall-clock content.
const MAILBOX_DRIVER=`# WS3 demo runtime interop driver: bounded shared-memory mailbox exchange
# through the admitted ZARC service_bridge peer (read-only checkout).
import json
import threading
from multiprocessing import Event, Process
from multiprocessing.shared_memory import SharedMemory

from engineering.simulation.service_bridge import SIZE, MailboxAdapter, serve_mailbox
from engineering.simulation.service_web import ServiceHTTP


def main():
    memory = SharedMemory(create=True, size=SIZE)
    server = ServiceHTTP()
    port = server.server_port
    threading.Thread(target=server.serve_forever, daemon=True).start()
    request, response, ready, stop = Event(), Event(), Event(), Event()
    peer = Process(target=serve_mailbox, args=(memory.name, port, request, response, ready, stop))
    peer.start()
    if not ready.wait(10):
        raise RuntimeError('mailbox peer did not become ready')
    try:
        client = MailboxAdapter(memory, request, response, timeout=5)
        exchanges = []
        hello = client.reconnect()
        exchanges.append({'op': 'hello', 'ok': hello.get('ok') is True})
        register = client.request('register', service='demo-ws3-speed', major=1, minor=0)
        exchanges.append({'op': 'register', 'ok': register.get('ok') is True})
        discover = client.request('discover')
        exchanges.append({'op': 'discover', 'services': discover.get('services')})
        call = client.request('call', service='demo-ws3-speed', major=1, minor=0, method='echo', value=42)
        exchanges.append({'op': 'call', 'value': call.get('value')})
        subscribe = client.request('subscribe', service='demo-ws3-speed', major=1, minor=0, ttl=100)
        exchanges.append({'op': 'subscribe', 'ok': subscribe.get('ok') is True,
                          'subscription': subscribe.get('subscription')})
        publish = client.request('publish', service='demo-ws3-speed', major=1, minor=0, value=7)
        exchanges.append({'op': 'publish', 'ok': publish.get('ok') is True})
        poll = client.request('poll', subscription=subscribe['subscription']
                              if subscribe.get('subscription') is not None else 1)
        exchanges.append({'op': 'poll', 'events': len(poll.get('events', []))})
        print(json.dumps({'status': 'OK', 'mailbox': 'shared-memory',
                          'peer': 'engineering.simulation.service_bridge.serve_mailbox',
                          'exchanges': exchanges}, sort_keys=True))
    finally:
        stop.set()
        peer.join(10)
        server.shutdown()
        memory.close()
        memory.unlink()


if __name__ == '__main__':
    main()
`;

// Probe the pinned optional MDF packages exactly as the ZARC peer does.
const MDF_PACKAGE_PROBE=`import json
from importlib.metadata import version, PackageNotFoundError
result = {}
for name, pinned in (('asammdf', '8.8.35'), ('mdfreader', '4.8.1')):
    try:
        result[name] = {'installed': version(name), 'pinned': pinned, 'pinned_ok': version(name) == pinned}
    except PackageNotFoundError:
        result[name] = {'installed': None, 'pinned': pinned, 'pinned_ok': False}
print(json.dumps(result, sort_keys=True))
`;

const sha256=text=>createHash('sha256').update(String(text),'utf8').digest('hex');

// Deterministic reason capture: exception lines only (no temp paths, no pids),
// deduplicated in order. Raw stderr is host-volatile (pids, temp paths) and is
// deliberately NOT committed; a digest over the normalized reason text is
// recorded instead so the captured failure stays auditable and reproducible.
function captureReason(stderr){
 const text=typeof stderr==='string'?stderr:'';
 const lines=text.split(/\r?\n/).filter(line=>/^[A-Za-z_]*(Error|Exception)(?::|$)/.test(line.trim()));
 const unique=[...new Set(lines.map(line=>line.trim()))].slice(0,8);
 const reason=unique.length?unique.join(' | '):(text.trim()?'non-exception output; raw stderr not retained (host-volatile)':'no diagnostic output captured');
 return {reason,reason_digest:sha256(reason),raw_stderr_retained:false};
}

function runPython(python,args,{cwd,env=null,timeoutMs=30000}={}){
 const result=spawnSync(python,args,{cwd,env:env??process.env,timeout:timeoutMs,encoding:'utf8',windowsHide:true,maxBuffer:8*1024*1024});
 return {status:result.status,stdout:typeof result.stdout==='string'?result.stdout:'',stderr:typeof result.stderr==='string'?result.stderr:'',error:result.error?String(result.error.message):null};
}

// Explicit PYTHONPATH=src for every ZARC subprocess (documented hazard).
const zarcEnv=(extra={})=>({...process.env,PYTHONPATH:ZARC_PYTHONPATH,...extra});

export function pythonVersion(python='python'){
 const probe=runPython(python,['--version'],{timeoutMs:10000});
 const text=(probe.stdout||probe.stderr||'').trim();
 return probe.status===0?(text.replace(/^Python\s*/,'')||null):null;
}

// Peer 1: the shared-memory mailbox via ZARC service_bridge.py. Real
// cross-process exchange only when the peer actually runs; otherwise the
// exact fail-closed reason is recorded.
export function runSharedMemoryMailboxPeer({zarcRoot,python='python',timeoutMs=60000}={}){
 const base={schema:MAILBOX_SCHEMA,peer:'engineering.simulation.service_bridge.serve_mailbox',
  invocation:{python:'python driver (temporary directory outside the ZARC checkout)',pythonpath:ZARC_PYTHONPATH+' (set explicitly)',cwd:'ZARC checkout root'},
  honesty:{acceptance:'NOT RUN',physical_qualification:'NOT RUN'}};
 if(typeof zarcRoot!=='string'||!zarcRoot){
  return Object.freeze({...base,status:'NOT-RUN',real_interop:false,evidence_class:'NOT-RUN',
   reason:'no ZARC checkout root supplied; the mailbox peer runs against the read-only ZARC estate only',exchanges:null});
 }
 if(!existsSync(join(resolve(zarcRoot),'src','engineering','simulation','service_bridge.py'))){
  return Object.freeze({...base,status:'NOT-RUN',real_interop:false,evidence_class:'NOT-RUN',
   reason:'ZARC checkout not found at '+resolve(zarcRoot)+' (src/engineering/simulation/service_bridge.py absent); the mailbox peer is not faked',exchanges:null});
 }
 let directory=null;
 try{
  directory=mkdtempSync(join(tmpdir(),'demo-ws3-mailbox-'));
  const driver=join(directory,'demo_ws3_mailbox_peer.py');
  writeFileSync(driver,MAILBOX_DRIVER,'utf8');
  const run=runPython(python,[driver],{cwd:resolve(zarcRoot),env:zarcEnv(),timeoutMs});
  if(run.error)return Object.freeze({...base,status:'NOT-RUN',real_interop:false,evidence_class:'NOT-RUN',
   reason:'python peer could not be spawned: '+run.error,exchanges:null,reason_digest:sha256('python peer could not be spawned: '+run.error),raw_stderr_retained:false});
  if(run.status!==0){
   const {reason,reason_digest,raw_stderr_retained}=captureReason(run.stderr);
   return Object.freeze({...base,status:'NOT-RUN',real_interop:false,evidence_class:'NOT-RUN',
    reason,exchanges:null,reason_digest,raw_stderr_retained});
  }
  let payload;
  try{payload=JSON.parse(run.stdout);}catch{
   return Object.freeze({...base,status:'NOT-RUN',real_interop:false,evidence_class:'NOT-RUN',
    reason:'mailbox peer produced non-JSON output; treated as unusable',exchanges:null,reason_digest:sha256('mailbox peer produced non-JSON output; treated as unusable'),raw_stderr_retained:false});
  }
  if(payload.status!=='OK'||!Array.isArray(payload.exchanges)||payload.exchanges.length<5){
   return Object.freeze({...base,status:'NOT-RUN',real_interop:false,evidence_class:'NOT-RUN',
    reason:'mailbox peer did not complete the bounded exchange sequence',exchanges:payload.exchanges??null});
  }
  return Object.freeze({...base,status:'PASS',real_interop:true,evidence_class:'ZARC-PEER-REAL',
   reason:null,exchanges:payload.exchanges,
   detail:'Genuine cross-process exchange with the admitted ZARC service_bridge peer over a kernel-backed shared-memory mailbox (PYTHONPATH=src); simulated logical clock, no physical claims.'});
 }finally{
  if(directory)rmSync(directory,{recursive:true,force:true});
 }
}

// Peer 2: MDF 4.10. Studio's dependency-free projection preflight genuinely
// runs on any host; the ZARC independent reader check fails closed unless the
// pinned optional packages are provisioned and a ZARC export folder exists.
export function runMdfReaderCheck({studioRoot,fixturePath,zarcRoot=null,exportFolder=null,recordingPath=null,python='python'}={}){
 const base={schema:MDF_SCHEMA,honesty:{acceptance:'NOT RUN',conformance:'NOT ASSERTED',qualificationAsserted:false}};
 if(typeof studioRoot!=='string'||!studioRoot||typeof fixturePath!=='string'||!fixturePath){
  return Object.freeze({...base,status:'NOT-RUN',
   reason:'studio root and MDF fixture recording required',studio_projection_preflight:null,zarc_independent_reader:null});
 }
 const preflight=runPython(python,[join(studioRoot,'tools','measurement_mdf.py'),'check',fixturePath],
  // Studio's own tool: no PYTHONPATH injection (src belongs to the ZARC estate).
  {cwd:resolve(studioRoot),env:{...process.env,PYTHONPATH:''},timeoutMs:60000});
 let studioProjection;
 if(preflight.status===0){
  let parsed=null;
  try{parsed=JSON.parse(preflight.stdout);}catch{parsed=null;}
  studioProjection=parsed&&parsed.schema==='zarc-studio.mdf-exchange-check/1'
   ?Object.freeze({status:'PASS',detail:'Dependency-free projection preflight over the admitted Studio MDF fixture; no MDF file was written or read (mf4Written:false, writerDependency NOT RUN).',
     schema:parsed.schema,recording_sha256:parsed.recordingSha256,channelCount:parsed.channelCount,groups:parsed.groups.length,
     mf4_not_written:parsed.mf4Written===false,writerDependency:parsed.writerDependency})
   :Object.freeze({status:'NOT-RUN',reason:'Studio projection preflight produced an unexpected payload'});
 }else{
  const {reason,reason_digest,raw_stderr_retained}=captureReason(preflight.stderr);
  studioProjection=Object.freeze({status:'NOT-RUN',reason,reason_digest,raw_stderr_retained});
 }
 let zarcReader;
 if(typeof zarcRoot!=='string'||!zarcRoot){
  zarcReader=Object.freeze({status:'NOT-RUN',reason:'no ZARC checkout root supplied; the independent reader check runs against the read-only ZARC estate only',probe:null});
 }else if(!existsSync(join(resolve(zarcRoot),'src','engineering','local_exchange','studio_mdf_peer.py'))){
  zarcReader=Object.freeze({status:'NOT-RUN',reason:'ZARC checkout not found at '+resolve(zarcRoot)+' (src/engineering/local_exchange/studio_mdf_peer.py absent); the independent reader check is not faked',probe:null});
 }else{
  const probe=runPython(python,['-c',MDF_PACKAGE_PROBE],{cwd:resolve(zarcRoot),env:zarcEnv(),timeoutMs:20000});
  let packages=null;
  if(probe.status===0){try{packages=JSON.parse(probe.stdout);}catch{packages=null;}}
  if(!packages){
   const {reason,reason_digest,raw_stderr_retained}=captureReason(probe.stderr);
   zarcReader=Object.freeze({status:'NOT-RUN',reason,probe:null,reason_digest,raw_stderr_retained});
  }else if(!packages.asammdf.pinned_ok||!packages.mdfreader.pinned_ok){
   const missing=[['asammdf',packages.asammdf],['mdfreader',packages.mdfreader]]
    .filter(([,state])=>!state.pinned_ok)
    .map(([name,state])=>name+'=='+state.pinned+(state.installed===null?' is not installed':' (installed '+state.installed+', unpinned)'));
   zarcReader=Object.freeze({status:'NOT-RUN',
    reason:'Optional independent MDF reader/writer packages fail closed: '+missing.join('; ')+'. The ZARC studio_mdf_peer check requires the pinned provisioned packages; nothing is faked.',
    probe:packages});
  }else if(typeof exportFolder!=='string'||!exportFolder){
   zarcReader=Object.freeze({status:'NOT-RUN',
    reason:'pinned packages are provisioned but no ZARC local_exchange MDF export folder (zarc.studio-mdf-candidate manifest + measurement.mf4) was supplied on this host',
    probe:packages});
  }else if(typeof recordingPath!=='string'||!recordingPath){
   zarcReader=Object.freeze({status:'NOT-RUN',
    reason:'an MDF export folder was supplied without the sealed ZARC recording it was sealed from; the independent reader verifies that recording-to-MDF correspondence, so no substitute fixture is accepted',
    probe:packages});
  }else{
   const run=runPython(python,['-m','engineering.local_exchange.studio_mdf_peer',recordingPath,exportFolder],
    {cwd:resolve(zarcRoot),env:zarcEnv(),timeoutMs:120000});
   if(run.status===0){
    let parsed=null;
    try{parsed=JSON.parse(run.stdout);}catch{parsed=null;}
    zarcReader=parsed&&parsed.schema==='zarc.studio-mdf-peer-check/1'
     ?Object.freeze({status:'PASS',detail:'Independent pinned MDF reader re-read the ZARC-generated export; digest-verified.',result:parsed,probe:packages})
     :Object.freeze({status:'NOT-RUN',reason:'ZARC independent reader produced an unexpected payload',probe:packages});
   }else{
    const {reason,reason_digest,raw_stderr_retained}=captureReason(run.stderr);
    zarcReader=Object.freeze({status:'NOT-RUN',reason,probe:packages,reason_digest,raw_stderr_retained});
   }
  }
 }
 const overall=studioProjection.status==='PASS'&&zarcReader.status==='PASS'?'PASS':(studioProjection.status==='PASS'||zarcReader.status==='PASS')?'PARTIAL':'NOT-RUN';
 return Object.freeze({...base,status:overall,studio_projection_preflight:studioProjection,zarc_independent_reader:zarcReader});
}

// Combined deterministic host report for the Demo C runtime surface.
export function runZarcPeerInterop({zarcRoot=null,studioRoot=null,fixturePath='examples/measurement-mdf-fixture.json',python='python',env=process.env}={}){
 const resolved=zarcRoot??resolveZarcRoot({env}).root;
 const mailbox=runSharedMemoryMailboxPeer({zarcRoot:resolved,python});
 const mdf=runMdfReaderCheck({studioRoot:studioRoot??REPO_ROOT,fixturePath:resolve(studioRoot??REPO_ROOT,fixturePath),zarcRoot:resolved,python});
 return Object.freeze({
  schema:INTEROP_SCHEMA,
  surface:'WS3 runtime/diagnostics interop — ZARC Python peers (mission §53 runtime deployment surface)',
  host:{platform:process.platform,python_version:pythonVersion(python)},
  peers:{shared_memory_mailbox:mailbox,mdf_4_10_reader:mdf},
  honesty:{acceptance:'NOT RUN',basis:'virtual/simulated where executed; no physical or measured claims',physical_qualification:'NOT RUN'},
 });
}