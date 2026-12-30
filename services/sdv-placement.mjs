// SPDX-License-Identifier: Apache-2.0
// Placement policy over the existing local deployment coordinator. Host only.
import {open} from 'node:fs/promises';
import {constants} from 'node:fs';
import {createHash,timingSafeEqual} from 'node:crypto';
import {isAbsolute} from 'node:path';
import {createServer as httpServer} from 'node:http';
import {createServer as httpsServer} from 'node:https';
import {LocalDeploymentCoordinator,LabSupervisor} from './service-orchestration.mjs';
const id=x=>typeof x==='string'&&/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(x);
const digest=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const positive=x=>Number.isSafeInteger(x)&&x>0;
const check=(ok,message)=>{if(!ok)throw Error(message);};
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const admittedTargets=new WeakSet();

async function verifyArtifact(path,expected){
  const file=await open(path,constants.O_RDONLY|(constants.O_NOFOLLOW??0));
  try{
    const stat=await file.stat();
    check(stat.isFile()&&stat.size>0&&stat.size<=1024*1024,'INVALID_ARTIFACT');
    const bytes=Buffer.alloc(stat.size);
    let offset=0;
    while(offset<bytes.length){
      const {bytesRead}=await file.read(bytes,offset,bytes.length-offset,offset);
      check(bytesRead>0,'TRUNCATED_ARTIFACT');offset+=bytesRead;
    }
    check((await file.read(Buffer.alloc(1),0,1,offset)).bytesRead===0&&sha(bytes)===expected,'ARTIFACT_MISMATCH');
  }finally{await file.close();}
}

// The host supplies a probe that obtains identity from the running target.
// The existing coordinator calls it before committing a deployment or rollback.
export function createProvisionedSdvTarget({id:targetId,kind,cpu,memoryMiB,capabilities,artifacts,
  supervisor,directory,workloads,observe,healthTimeoutMs=3000}){
  check(supervisor instanceof LabSupervisor&&typeof observe==='function','INVALID_HOST_CONFIG');
  const registry=new Map(artifacts.map(a=>[a.name+':'+a.version,a]));
  const coordinator=new LocalDeploymentCoordinator(supervisor,{directory,workloads,healthTimeoutMs,
    health:async({name,version,signal})=>{
      const a=registry.get(name+':'+version);
      if(!a)return false;
      await verifyArtifact(a.path,a.sha256);
      const o=await observe({name,version,profile:coordinator.profile(name,version),signal});
      return o?.healthy===true&&o.version===version&&o.sha256===a.sha256;
    }});
  const target={id:targetId,kind,cpu,memoryMiB,capabilities:[...capabilities],
    artifacts:artifacts.map(a=>({...a,requires:[...a.requires]})),coordinator};
  admittedTargets.add(target);
  return target;
}

// Each target owns a coordinator and its durable journal. The operator provisions
// profiles, immutable artifact files and the health probes. Requesters select IDs only.
export class SdvPlacementController{
  #targets=new Map();#queue=Promise.resolve();#events=[];#sequence=0;#authorize;
  constructor(targets,{authorize}={}){
    check(Array.isArray(targets)&&targets.length>0&&targets.length<=64&&typeof authorize==='function','INVALID_HOST_CONFIG');
    this.#authorize=authorize;
    const coordinators=new Set();
    for(const t of targets){
      check(t&&admittedTargets.has(t)&&id(t.id)&&id(t.kind)&&positive(t.cpu)&&positive(t.memoryMiB)&&
        Array.isArray(t.capabilities)&&t.capabilities.every(id)&&t.coordinator instanceof LocalDeploymentCoordinator&&
        !coordinators.has(t.coordinator)&&!this.#targets.has(t.id)&&Array.isArray(t.artifacts)&&t.artifacts.length<=256,
        'INVALID_TARGET');
      coordinators.add(t.coordinator);
      const artifacts=new Map();
      for(const a of t.artifacts){
        check(a&&id(a.name)&&id(a.version)&&digest(a.sha256)&&typeof a.path==='string'&&isAbsolute(a.path)&&
          positive(a.cpu)&&positive(a.memoryMiB)&&Array.isArray(a.requires)&&a.requires.every(id)&&
          !artifacts.has(a.name+':'+a.version),'INVALID_ARTIFACT_REGISTRY');
        t.coordinator.profile(a.name,a.version);
        artifacts.set(a.name+':'+a.version,Object.freeze({...a,requires:Object.freeze([...a.requires])}));
      }
      this.#targets.set(t.id,{id:t.id,kind:t.kind,cpu:t.cpu,memoryMiB:t.memoryMiB,
        capabilities:[...t.capabilities],coordinator:t.coordinator,artifacts});
    }
  }
  #run(fn){const next=this.#queue.then(fn);this.#queue=next.catch(()=>{});return next;}
  #permit(principal,action,name){
    check(id(principal)&&this.#authorize({principal,action,name})===true,'NOT_AUTHORIZED');
  }
  #record(kind,fields){
    this.#events.push({sequence:++this.#sequence,time:new Date().toISOString(),kind,...fields});
    if(this.#events.length>1024)this.#events.shift();
  }
  async #states(){
    const result=[];
    for(const t of this.#targets.values()){
      const state=await t.coordinator.exclusive((fs,path)=>t.coordinator.read(fs,path));
      result.push({target:t,state});
    }
    return result;
  }
  #plan(states,{name,version,kind}){
    check(id(name)&&id(version)&&id(kind),'INVALID_WORKLOAD');
    const running=states.filter(({state})=>Object.hasOwn(state.active,name));
    check(running.length<=1,'DUPLICATE_ACTIVE_WORKLOAD');
    const candidates=states.map(({target:t,state})=>{
      let cpu=t.cpu,memoryMiB=t.memoryMiB;
      for(const [n,v] of Object.entries(state.active)){
        const allocation=t.artifacts.get(n+':'+v);
        check(allocation,'UNKNOWN_ACTIVE_ALLOCATION');
        cpu-=allocation.cpu;memoryMiB-=allocation.memoryMiB;
      }
      const a=t.artifacts.get(name+':'+version),reasons=[];
      if(running.length&&running[0].target.id!==t.id)reasons.push('active-on-other-target');
      if(t.kind!==kind)reasons.push('target-kind');
      if(!a)reasons.push('not-provisioned');
      if(a){
        // Existing allocation is replaced in place by LocalDeploymentCoordinator.
        const old=state.active[name]&&t.artifacts.get(name+':'+state.active[name]);
        if(cpu+(old?.cpu??0)<a.cpu)reasons.push('cpu');
        if(memoryMiB+(old?.memoryMiB??0)<a.memoryMiB)reasons.push('memory');
        if(a.requires.some(c=>!t.capabilities.includes(c)))reasons.push('capability');
      }
      return {target:t.id,cpu,memoryMiB,reasons};
    }).sort((a,b)=>a.target<b.target?-1:a.target>b.target?1:0);
    return {selected:candidates.find(c=>!c.reasons.length)?.target??null,candidates};
  }
  plan(principal,request){
    return this.#run(async()=>{
      this.#permit(principal,'plan',request?.name);
      return this.#plan(await this.#states(),request??{});
    });
  }
  deploy(principal,request){return this.#deploy(principal,request,'deploy');}
  rollback(principal,request){return this.#deploy(principal,request,'rollback');}
  #deploy(principal,request,action){
    return this.#run(async()=>{
      const {requestId,name,version,kind}=request??{};
      check([requestId,name,version,kind].every(id),'INVALID_REQUEST');
      this.#permit(principal,action,name);
      const states=await this.#states();
      // Reusing a request ID on a different target must never start another deployment.
      for(const {target,state} of states){
        if(!Object.hasOwn(state.requests,requestId))continue;
        const prior=state.requests[requestId];
        check(prior.name===name&&prior.version===version,'REQUEST_CONFLICT');
        return {target:target.id,...prior};
      }
      const plan=this.#plan(states,{name,version,kind});
      this.#record('placement',{name,version,...plan});
      check(plan.selected,'NO_COMPATIBLE_TARGET');
      const {target:t,state}=states.find(s=>s.target.id===plan.selected);
      check(t.coordinator.ready,'RECOVERY_REQUIRED');
      if(action==='rollback'){
        check(state.active[name]&&state.active[name]!==version&&
          Object.values(state.requests).some(r=>r.name===name&&r.version===version&&r.result==='DEPLOYED'),
          'NO_PREVIOUS_DEPLOYMENT');
      }
      const a=t.artifacts.get(name+':'+version);
      await verifyArtifact(a.path,a.sha256);
      try{
        const result=await t.coordinator.deploy({requestId,name,version});
        this.#record(result.result,{target:t.id,name,version,sha256:a.sha256,action});
        return {target:t.id,...result};
      }catch(error){
        this.#record('FAILED',{target:t.id,name,version,action});throw error;
      }
    });
  }
  status(principal){
    return this.#run(async()=>{
      this.#permit(principal,'inspect','all');
      return {schema:'zarc.studio.sdv-placement/1',scope:'LOCAL_PROVISIONED_TARGETS',
        dropped:this.#sequence-this.#events.length,events:structuredClone(this.#events),
        targets:(await this.#states()).map(({target,state})=>({id:target.id,ready:target.coordinator.ready,
          desired:structuredClone(state.active),pending:structuredClone(state.pending),
          processes:target.coordinator.supervisor.snapshot()}))};
    });
  }
}

// Explicit opt-in control plane. Network callers authenticate to a host-owned
// identity; the controller independently authorizes each operation.
export async function serveSdvPlacementControl({controller,principals,tls=null,
  host='127.0.0.1',port=0,allowLoopbackHttp=false}={}){
  check(controller instanceof SdvPlacementController&&Array.isArray(principals)&&principals.length>0&&
    principals.length<=64&&Number.isSafeInteger(port)&&port>=0&&port<=65535,'INVALID_CONTROL_CONFIG');
  check(tls?.key&&tls?.cert||allowLoopbackHttp&&host==='127.0.0.1'&&!tls,'TLS_REQUIRED');
  const credentials=principals.map(p=>{
    check(p&&id(p.subject)&&typeof p.token==='string'&&p.token.length>=32&&p.token.length<=512&&
      [...p.token].every(c=>c.charCodeAt(0)>32),'INVALID_CREDENTIAL');
    return {subject:p.subject,hash:createHash('sha256').update(p.token).digest()};
  });
  check(new Set(credentials.map(c=>c.hash.toString('hex'))).size===credentials.length,'DUPLICATE_CREDENTIAL');
  const server=(tls?httpsServer:httpServer)(...(tls?[tls]:[]),async(req,res)=>{
    const reply=(status,data)=>{res.writeHead(status,{'content-type':'application/json','cache-control':'no-store',
      'x-content-type-options':'nosniff'});res.end(JSON.stringify(data));};
    const auth=req.headers.authorization;
    const token=typeof auth==='string'&&/^Bearer [^ ]{32,512}$/.test(auth)?auth.slice(7):'';
    const hash=createHash('sha256').update(token).digest();
    const actor=credentials.find(c=>timingSafeEqual(c.hash,hash));
    if(!actor){reply(401,{error:'UNAUTHORIZED'});return;}
    if(req.method==='GET'&&req.url==='/v1/placement/status'){
      try{reply(200,await controller.status(actor.subject));}catch{reply(403,{error:'NOT_AUTHORIZED'});}return;
    }
    const operation={'/v1/placement/plan':'plan','/v1/placement/deploy':'deploy',
      '/v1/placement/rollback':'rollback'}[req.url];
    if(req.method!=='POST'||!['plan','deploy','rollback'].includes(operation)){reply(404,{error:'NOT_FOUND'});return;}
    try{
      let size=0;const chunks=[];
      for await(const chunk of req){size+=chunk.length;check(size<=4096,'INVALID_REQUEST');chunks.push(chunk);}
      const body=JSON.parse(Buffer.concat(chunks).toString('utf8'));
      const keys=operation==='plan'?['name','version','kind']:['requestId','name','version','kind'];
      check(body&&!Array.isArray(body)&&Object.keys(body).length===keys.length&&keys.every(k=>id(body[k])),
        'INVALID_REQUEST');
      reply(200,await controller[operation](actor.subject,body));
    }catch(error){
      const code=['NOT_AUTHORIZED','INVALID_REQUEST','NO_COMPATIBLE_TARGET','REQUEST_CONFLICT',
        'NO_PREVIOUS_DEPLOYMENT','RECOVERY_REQUIRED','ARTIFACT_MISMATCH'].includes(error.message)?error.message:'CONTROL_FAILED';
      reply(code==='NOT_AUTHORIZED'?403:400,{error:code});
    }
  });
  server.requestTimeout=10000;server.headersTimeout=10000;server.maxHeadersCount=32;
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(port,host,()=>{
    server.off('error',reject);resolve();});});
  return server;
}
