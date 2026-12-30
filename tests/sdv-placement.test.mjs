// SPDX-License-Identifier: Apache-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash,randomBytes} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';
import {LabSupervisor} from '../services/service-orchestration.mjs';
import {createProvisionedSdvTarget,SdvPlacementController,serveSdvPlacementControl} from '../services/sdv-placement.mjs';

// Fixed local test process. Its reported digest is computed from the bytes read
// by the child, and the host checks the reporting PID against its supervisor.
const worker=`
const fs=require('node:fs'),crypto=require('node:crypto');
const [artifact,report,version]=process.argv.slice(1);
const bytes=fs.readFileSync(artifact);
fs.writeFileSync(report,JSON.stringify({pid:process.pid,version,
  sha256:crypto.createHash('sha256').update(bytes).digest('hex'),healthy:true}));
setInterval(()=>{},1000);
`;
const sha=b=>createHash('sha256').update(b).digest('hex');
async function fixture(){
  const root=await mkdtemp(join(tmpdir(),'zarc-placement-'));
  const artifacts=[],profiles=[],workloads={comfort:{}};
  for(const version of ['v1','v2','broken']){
    const bytes=Buffer.from('artifact-'+version),path=join(root,version+'.bin'),report=join(root,version+'.json');
    await writeFile(path,bytes);
    artifacts.push({name:'comfort',version,sha256:sha(bytes),path,cpu:1,memoryMiB:32,requires:['climate']});
    profiles.push({id:version,command:process.execPath,args:['-e',worker,path,report,version]});
    workloads.comfort[version]=version;
  }
  const supervisor=new LabSupervisor(profiles);
  const target=createProvisionedSdvTarget({id:'ecu-a',kind:'virtual',cpu:2,memoryMiB:128,
    capabilities:['climate'],artifacts,supervisor,directory:join(root,'journal'),workloads,
    observe:async({version,profile,signal})=>{
      if(version==='broken')return {healthy:false};
      while(!signal.aborted){
        try{
          const o=JSON.parse(await readFile(join(root,version+'.json'),'utf8'));
          if(supervisor.snapshot().some(p=>p.id===profile&&p.state==='RUNNING'&&p.pid===o.pid))return o;
        }catch{/* Wait for the process to publish its observation. */}
        await delay(10,undefined,{signal});
      }
      return null;
    }});
  await target.coordinator.recover();
  const controller=new SdvPlacementController([target],{authorize:({principal})=>principal==='operator'});
  const close=async()=>{await supervisor.close();await rm(root,{recursive:true,force:true});};
  return {root,artifacts,supervisor,target,controller,close};
}
const request=(requestId,version)=>({requestId,name:'comfort',version,kind:'virtual'});
test('placement, observed process deployment, idempotence and authorized rollback',async()=>{
  const f=await fixture(),c=f.controller;
  try{
    assert.equal((await c.plan('operator',request('r1','v1'))).selected,'ecu-a');
    assert.equal((await c.deploy('operator',request('r1','v1'))).result,'DEPLOYED');
    assert.equal((await c.deploy('operator',request('r1','v1'))).result,'DEPLOYED');
    assert.equal((await c.deploy('operator',request('r2','v2'))).result,'DEPLOYED');
    assert.equal((await c.rollback('operator',request('r3','v1'))).result,'DEPLOYED');
    const status=await c.status('operator');
    assert.equal(status.targets[0].desired.comfort,'v1');
    assert.ok(status.targets[0].processes.some(p=>p.id==='v1'&&p.state==='RUNNING'));
    assert.ok(status.events.some(e=>e.action==='rollback'));
    await assert.rejects(c.deploy('operator',request('r1','v2')),/REQUEST_CONFLICT/);
  }finally{await f.close();}
});
test('rejects unauthorized, incompatible, tampered and unprovisioned requests',async()=>{
  const f=await fixture(),c=f.controller;
  try{
    await assert.rejects(c.deploy('viewer',request('r1','v1')),/NOT_AUTHORIZED/);
    assert.equal((await c.plan('operator',{...request('r1','v1'),kind:'other'})).selected,null);
    await assert.rejects(c.deploy('operator',request('r1','unknown')),/NO_COMPATIBLE_TARGET/);
    await writeFile(f.artifacts[0].path,'tampered');
    await assert.rejects(c.deploy('operator',request('r1','v1')),/ARTIFACT_MISMATCH/);
    assert.ok(f.supervisor.snapshot().every(p=>p.state==='STOPPED'));
  }finally{await f.close();}
});
test('failed health restores previous running workload and records refusal',async()=>{
  const f=await fixture(),c=f.controller;
  try{
    await c.deploy('operator',request('r1','v1'));
    assert.equal((await c.deploy('operator',request('r2','broken'))).result,'ROLLED_BACK');
    assert.equal((await c.status('operator')).targets[0].desired.comfort,'v1');
    assert.ok(f.supervisor.snapshot().some(p=>p.id==='v1'&&p.state==='RUNNING'));
    await assert.rejects(c.rollback('operator',request('r3','v2')),/NO_PREVIOUS_DEPLOYMENT/);
    await assert.rejects(c.rollback('viewer',request('r4','v1')),/NOT_AUTHORIZED/);
  }finally{await f.close();}
});
test('authenticated control binds identity and refuses renderer-supplied authority',async()=>{
  const f=await fixture(),controller=f.controller,token=randomBytes(32).toString('hex'),
    viewer=randomBytes(32).toString('hex');
  let server;
  try{
    const config={controller,principals:[{subject:'operator',token},{subject:'viewer',token:viewer}]};
    await assert.rejects(serveSdvPlacementControl(config),/TLS_REQUIRED/);
    server=await serveSdvPlacementControl({...config,allowLoopbackHttp:true});
    const url='http://127.0.0.1:'+server.address().port+'/v1/placement/';
    const post=(route,key,body)=>fetch(url+route,{method:'POST',
      headers:{authorization:'Bearer '+key,'content-type':'application/json'},body:JSON.stringify(body)});
    assert.equal((await post('deploy','invalid',request('r1','v1'))).status,401);
    assert.equal((await post('deploy',viewer,request('r1','v1'))).status,403);
    assert.equal((await post('deploy',token,{...request('r1','v1'),principal:'operator'})).status,400);
    assert.equal((await (await post('deploy',token,request('r1','v1'))).json()).result,'DEPLOYED');
    const status=await fetch(url+'status',{headers:{authorization:'Bearer '+token}});
    assert.equal((await status.json()).targets[0].desired.comfort,'v1');
  }finally{if(server)await new Promise(r=>server.close(r));await f.close();}
});
