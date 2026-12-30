// SPDX-License-Identifier: Apache-2.0
import {spawn} from 'node:child_process';
import {EventEmitter} from 'node:events';

export class LabSupervisor extends EventEmitter {
  constructor(profiles,{maxRunning=4,stopTimeoutMs=2000}={}){
    super();
    if(!Number.isInteger(maxRunning)||maxRunning<1)throw Error('INVALID_CAPACITY');
    if(!Number.isInteger(stopTimeoutMs)||stopTimeoutMs<1)throw Error('INVALID_TIMEOUT');
    this.profiles=new Map();this.running=new Map();this.maxRunning=maxRunning;this.stopTimeoutMs=stopTimeoutMs;
    for(const p of profiles){
      if(!p||!/^[a-z][a-z0-9-]{0,63}$/.test(p.id)||this.profiles.has(p.id)||
        typeof p.command!=='string'||!p.command||!Array.isArray(p.args)||p.args.some(a=>typeof a!=='string')||
        (p.dependsOn!==undefined&&(!Array.isArray(p.dependsOn)||p.dependsOn.some(d=>typeof d!=='string'))))
        throw Error('INVALID_PROFILE');
      this.profiles.set(p.id,{...p,args:[...p.args],dependsOn:[...(p.dependsOn??[])]});
    }
    const visit=(id,path=new Set())=>{
      if(!this.profiles.has(id))throw Error('UNKNOWN_DEPENDENCY');
      if(path.has(id))throw Error('DEPENDENCY_CYCLE');
      const next=new Set(path);next.add(id);
      for(const d of this.profiles.get(id).dependsOn)visit(d,next);
    };
    for(const id of this.profiles.keys())visit(id);
  }
  snapshot(){
    return [...this.profiles.keys()].map(id=>({id,state:this.running.get(id)?.state??'STOPPED',
      pid:this.running.get(id)?.child.pid??null}));
  }
  event(id,state,extra={}){
    this.emit('event',{id,state,timeMs:Date.now(),...extra});
  }
  async start(id){
    const p=this.profiles.get(id);
    if(!p)throw Error('UNKNOWN_PROFILE');
    if(this.running.has(id))throw Error('ALREADY_RUNNING');
    if(p.dependsOn.some(d=>this.running.get(d)?.state!=='RUNNING'))throw Error('DEPENDENCY_NOT_RUNNING');
    if(this.running.size>=this.maxRunning)throw Error('CAPACITY_EXCEEDED');
    const child=spawn(p.command,p.args,{cwd:p.cwd,shell:false,windowsHide:true,stdio:['ignore','pipe','pipe']});
    const entry={child,state:'STARTING'};
    this.running.set(id,entry);this.event(id,'STARTING');
    for(const [stream,name] of [[child.stdout,'stdout'],[child.stderr,'stderr']])
      stream.on('data',data=>this.event(id,'OUTPUT',{stream:name,text:data.toString('utf8')}));
    entry.closed=new Promise(resolve=>{
      child.once('close',(code,signal)=>{
        this.running.delete(id);this.event(id,entry.state==='STOPPING'?'STOPPED':'EXITED',{code,signal});resolve();
        // Stop dependants after loss of a required process.
        for(const [other] of this.running){
          if(this.profiles.get(other).dependsOn.includes(id))void this.stop(other).catch(()=>{});
        }
      });
    });
    try{
      await new Promise((ok,fail)=>{child.once('spawn',ok);child.once('error',fail);});
      entry.state='RUNNING';this.event(id,'RUNNING',{pid:child.pid});return child.pid;
    }catch(e){this.event(id,'ERROR',{message:e.message});await entry.closed;throw e;}
  }
  async stop(id){
    const entry=this.running.get(id);if(!entry)return;
    for(const [other] of [...this.running])
      if(this.profiles.get(other).dependsOn.includes(id))await this.stop(other);
    if(entry.state==='STOPPING')return entry.closed;
    entry.state='STOPPING';this.event(id,'STOPPING');entry.child.kill();
    const timer=setTimeout(()=>entry.child.kill('SIGKILL'),this.stopTimeoutMs);
    try{await entry.closed;}finally{clearTimeout(timer);}
  }
  async close(){for(const id of [...this.running.keys()])await this.stop(id);}
}


// Local deployment coordinator for operator-provisioned profiles. This API never
// accepts executable paths from a deployment request.
export class LocalDeploymentCoordinator {
  constructor(supervisor,{directory,workloads,health,healthTimeoutMs=3000}={}){
    if(!(supervisor instanceof LabSupervisor)||typeof directory!=='string'||!directory||
       typeof health!=='function'||!Number.isSafeInteger(healthTimeoutMs)||healthTimeoutMs<1||
       !workloads||typeof workloads!=='object')throw Error('INVALID_COORDINATOR');
    this.supervisor=supervisor;this.directory=directory;this.health=health;
    this.timeout=healthTimeoutMs;this.busy=false;this.ready=false;
    this.workloads=new Map();const used=new Set();
    for(const [name,versions] of Object.entries(workloads)){
      if(!/^[a-z][a-z0-9-]{0,63}$/.test(name)||!versions||typeof versions!=='object')throw Error('INVALID_WORKLOAD');
      const map=new Map();
      for(const [version,profile] of Object.entries(versions)){
        if(!/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(version)||!supervisor.profiles.has(profile)||used.has(profile))
          throw Error('INVALID_WORKLOAD_PROFILE');
        used.add(profile);map.set(version,profile);
      }
      if(!map.size)throw Error('EMPTY_WORKLOAD');
      this.workloads.set(name,map);
    }
    if(!this.workloads.size)throw Error('EMPTY_WORKLOAD');
  }
  profile(name,version){
    const p=this.workloads.get(name)?.get(version);
    if(!p)throw Error('UNKNOWN_WORKLOAD_VERSION');
    return p;
  }
  async exclusive(fn){
    if(this.busy)throw Error('DEPLOYMENT_BUSY');
    this.busy=true;let lock;
    try{
      const fs=await import('node:fs/promises'),path=await import('node:path');
      await fs.mkdir(this.directory,{recursive:true});
      lock=await fs.open(path.join(this.directory,'.coordinator-lock'),'wx');
      return await fn(fs,path);
    }finally{
      try{if(lock){await lock.close();const fs=await import('node:fs/promises'),path=await import('node:path');
        await fs.unlink(path.join(this.directory,'.coordinator-lock'));}}finally{this.busy=false;}
    }
  }
  async read(fs,path){
    let state;
    try{state=JSON.parse(await fs.readFile(path.join(this.directory,'deployment.json'),'utf8'));}
    catch(e){if(e.code==='ENOENT')return {schema:1,active:{},pending:null,requests:{}};throw e;}
    if(!state||state.schema!==1||!state.active||!state.requests||!Object.hasOwn(state,'pending'))throw Error('INVALID_DEPLOYMENT_STATE');
    for(const [name,version] of Object.entries(state.active))this.profile(name,version);
    if(state.pending){this.profile(state.pending.name,state.pending.version);
      if(state.pending.previous!==null)this.profile(state.pending.name,state.pending.previous);}
    return state;
  }
  async save(fs,path,state){
    const temp=path.join(this.directory,'deployment.tmp'),dest=path.join(this.directory,'deployment.json');
    const f=await fs.open(temp,'w');
    try{await f.writeFile(JSON.stringify(state));await f.sync();}finally{await f.close();}
    await fs.rename(temp,dest);
  }
  async healthy(name,version){
    const abort=new AbortController();let timer;
    try{
      const timeout=new Promise((_,reject)=>{timer=setTimeout(()=>{abort.abort();reject(Error('HEALTH_TIMEOUT'));},this.timeout);});
      const ok=await Promise.race([Promise.resolve().then(()=>this.health({name,version,signal:abort.signal})),timeout]);
      if(ok!==true)throw Error('HEALTH_FAILED');
      if(!this.supervisor.snapshot().some(p=>p.id===this.profile(name,version)&&p.state==='RUNNING'))throw Error('PROCESS_EXITED');
    }finally{clearTimeout(timer);abort.abort();}
  }
  async recover(){
    return this.exclusive(async(fs,path)=>{
      const state=await this.read(fs,path);
      // Reconstruct only processes owned by this supervisor. Operators must
      // terminate orphan processes before restarting the coordinator.
      for(const versions of this.workloads.values())for(const p of versions.values())await this.supervisor.stop(p);
      if(state.pending){
        const {name,version,previous,requestId}=state.pending;
        state.requests[requestId]={name,version,result:'INTERRUPTED'};
        if(previous===null)delete state.active[name];else state.active[name]=previous;
        state.pending=null;await this.save(fs,path,state);
      }
      try{
        for(const [name,version] of Object.entries(state.active)){
          await this.supervisor.start(this.profile(name,version));await this.healthy(name,version);
        }
      }catch(e){this.ready=false;throw e;}
      this.ready=true;return structuredClone(state);
    });
  }
  async deploy({requestId,name,version}){
    if(!this.ready)throw Error('RECOVERY_REQUIRED');
    if(typeof requestId!=='string'||!/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(requestId))throw Error('INVALID_REQUEST_ID');
    const profile=this.profile(name,version);
    return this.exclusive(async(fs,path)=>{
      const state=await this.read(fs,path);
      if(state.pending)throw Error('RECOVERY_REQUIRED');
      if(Object.hasOwn(state.requests,requestId)){
        const prior=state.requests[requestId];
        if(prior.name!==name||prior.version!==version)throw Error('REQUEST_CONFLICT');
        return structuredClone(prior);
      }
      if(Object.keys(state.requests).length>=4096)throw Error('REQUEST_LEDGER_FULL');
      const previous=Object.hasOwn(state.active,name)?state.active[name]:null;
      if(previous===version){
        const result={name,version,result:'ALREADY_ACTIVE'};state.requests[requestId]=result;
        await this.save(fs,path,state);return result;
      }
      state.pending={requestId,name,version,previous};await this.save(fs,path,state);
      try{
        if(previous!==null)await this.supervisor.stop(this.profile(name,previous));
        await this.supervisor.start(profile);await this.healthy(name,version);
        state.active[name]=version;state.requests[requestId]={name,version,result:'DEPLOYED'};
      }catch(e){
        await this.supervisor.stop(profile);
        try{
          if(previous!==null){await this.supervisor.start(this.profile(name,previous));await this.healthy(name,previous);}
          state.requests[requestId]={name,version,result:'ROLLED_BACK',reason:e.message};
        }catch(restoreError){
          this.ready=false;throw Error('ROLLBACK_FAILED: '+restoreError.message);
        }
      }
      state.pending=null;
      try{await this.save(fs,path,state);}catch(e){this.ready=false;throw e;}
      return structuredClone(state.requests[requestId]);
    });
  }
}


// Authenticated control-plane adapter for an explicitly provisioned coordinator.
// Network listeners are opt-in. Non-loopback listeners require TLS.
export async function serveDeploymentControl({coordinator,principals,host='127.0.0.1',port=0,
  tls=null,allowLoopbackHttp=false,audit=()=>{}}={}){
  if(!(coordinator instanceof LocalDeploymentCoordinator)||!Array.isArray(principals)||!principals.length||
     !Number.isInteger(port)||port<0||port>65535||typeof audit!=='function')throw Error('INVALID_CONTROL_CONFIG');
  if(!tls&&!(allowLoopbackHttp&&host==='127.0.0.1'))throw Error('TLS_REQUIRED');
  if(tls&&(!tls.key||!tls.cert))throw Error('TLS_REQUIRED');
  const {createHash,timingSafeEqual}=await import('node:crypto');
  const hash=s=>createHash('sha256').update(s).digest();
  const identities=principals.map(p=>{
    if(!p||typeof p.subject!=='string'||!/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(p.subject)||
       !['viewer','operator','admin'].includes(p.role)||typeof p.token!=='string'||p.token.length<32||p.token.length>512)
      throw Error('INVALID_PRINCIPAL');
    return {subject:p.subject,role:p.role,digest:hash(p.token)};
  });
  if(new Set(identities.map(p=>p.digest.toString('hex'))).size!==identities.length)throw Error('DUPLICATE_CREDENTIAL');
  const handler=async(req,res)=>{
    const send=(status,body)=>{res.writeHead(status,{'content-type':'application/json','cache-control':'no-store',
      'x-content-type-options':'nosniff'});res.end(JSON.stringify(body));};
    const auth=req.headers.authorization;
    const token=typeof auth==='string'&&/^Bearer [^ ]{32,512}$/.test(auth)?auth.slice(7):'';
    const candidate=hash(token);
    const actor=identities.find(p=>timingSafeEqual(p.digest,candidate));
    if(!actor){send(401,{error:'UNAUTHORIZED'});return;}
    const route=req.url,allowed=req.method==='GET'&&route==='/v1/status'||
      req.method==='POST'&&route==='/v1/deploy'&&['operator','admin'].includes(actor.role)||
      req.method==='POST'&&route==='/v1/recover'&&actor.role==='admin';
    if(!allowed){send(403,{error:'FORBIDDEN'});return;}
    try{
      let result;
      if(route==='/v1/status'){
        result=await coordinator.exclusive(async(fs,path)=>({
          state:await coordinator.read(fs,path),processes:coordinator.supervisor.snapshot(),ready:coordinator.ready}));
      }else if(route==='/v1/recover'){
        result=await coordinator.recover();
      }else{
        const chunks=[];let size=0;
        for await(const chunk of req){size+=chunk.length;if(size>4096)throw Error('BODY_TOO_LARGE');chunks.push(chunk);}
        let body;
        try{body=JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{throw Error('INVALID_REQUEST');}
        if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).length!==3||
           !['requestId','name','version'].every(k=>typeof body[k]==='string'&&body[k].length<=64))
          throw Error('INVALID_REQUEST');
        result=await coordinator.deploy(body);
      }
      try{audit({subject:actor.subject,route,result:'OK'});}catch{}
      send(200,result);
    }catch(e){
      const known=['DEPLOYMENT_BUSY','RECOVERY_REQUIRED','UNKNOWN_WORKLOAD_VERSION','INVALID_REQUEST',
        'INVALID_REQUEST_ID','REQUEST_CONFLICT','REQUEST_LEDGER_FULL','BODY_TOO_LARGE'];
      const code=known.includes(e.message)?e.message:'CONTROL_FAILED';
      try{audit({subject:actor.subject,route,result:code});}catch{}
      send(code==='DEPLOYMENT_BUSY'||code==='REQUEST_CONFLICT'?409:400,{error:code});
    }
  };
  const server=tls?(await import('node:https')).createServer(tls,handler):(await import('node:http')).createServer(handler);
  server.requestTimeout=10000;server.headersTimeout=10000;server.maxHeadersCount=32;
  await new Promise((ok,fail)=>{server.once('error',fail);server.listen(port,host,()=>{server.off('error',fail);ok();});});
  return server;
}


 // Local zone failover for supervisor-owned processes. A stopped process is
 // fenced before its replacement starts. Hardware fencing is outside this lab.
export class ZoneRecoveryController {
  constructor(supervisor,{zones,probe,maxAttempts=3,probeTimeoutMs=1000}={}){
    if(!(supervisor instanceof LabSupervisor)||!Array.isArray(zones)||!zones.length||
       typeof probe!=='function'||!Number.isSafeInteger(maxAttempts)||maxAttempts<1||maxAttempts>10||
       !Number.isSafeInteger(probeTimeoutMs)||probeTimeoutMs<1)throw Error('INVALID_RECOVERY_CONFIG');
    this.supervisor=supervisor;this.probe=probe;this.maxAttempts=maxAttempts;this.timeout=probeTimeoutMs;
    this.zones=new Map();this.history=[];this.busy=false;this.timer=null;
    const used=new Set();
    for(const z of zones){
      if(!z||typeof z.id!=='string'||!/^[a-z][a-z0-9-]{0,63}$/.test(z.id)||this.zones.has(z.id)||
         !Array.isArray(z.profiles)||z.profiles.length<2||z.profiles.some(p=>!supervisor.profiles.has(p)||used.has(p))||
         new Set(z.profiles).size!==z.profiles.length)throw Error('INVALID_ZONE');
      for(const p of z.profiles)used.add(p);
      this.zones.set(z.id,{profiles:[...z.profiles],active:null,state:'DEGRADED',attempts:0});
    }
  }
  record(zone,state,profile,reason){
    this.history.push({sequence:this.sequence=(this.sequence??0)+1,zone,state,profile,reason});
    if(this.history.length>256)this.history.shift();
  }
  snapshot(){return structuredClone({zones:[...this.zones].map(([id,z])=>({id,...z})),events:this.history});}
  async healthy(zone,profile){
    if(!this.supervisor.snapshot().some(p=>p.id===profile&&p.state==='RUNNING'))return false;
    const abort=new AbortController();let timer;
    try{
      const timeout=new Promise(resolve=>{timer=setTimeout(()=>{abort.abort();resolve(false);},this.timeout);});
      const ok=await Promise.race([Promise.resolve().then(()=>this.probe({zone,profile,signal:abort.signal})).catch(()=>false),timeout]);
      return ok===true&&this.supervisor.snapshot().some(p=>p.id===profile&&p.state==='RUNNING');
    }finally{clearTimeout(timer);abort.abort();}
  }
  async poll(){
    if(this.busy)throw Error('RECOVERY_BUSY');this.busy=true;
    try{
      for(const [id,z] of this.zones){
        if(z.active&&await this.healthy(id,z.active)){z.attempts=0;continue;}
        if(z.active){
          this.record(id,'DEGRADED',z.active,'health-lost');z.state='DEGRADED';
          await this.supervisor.stop(z.active);z.active=null;
        }
        // Fence every candidate owned by this controller before starting one.
        for(const p of z.profiles)await this.supervisor.stop(p);
        if(z.attempts>=this.maxAttempts){z.state='UNAVAILABLE';continue;}
        const candidate=z.profiles[z.attempts%z.profiles.length];z.attempts++;
        this.record(id,'STARTING',candidate,'recovery-attempt');
        try{
          await this.supervisor.start(candidate);
          if(!await this.healthy(id,candidate))throw Error('UNHEALTHY');
          z.active=candidate;z.state='HEALTHY';z.attempts=0;
          this.record(id,'HEALTHY',candidate,'probe-passed');
        }catch{
          await this.supervisor.stop(candidate);
          z.state=z.attempts>=this.maxAttempts?'UNAVAILABLE':'DEGRADED';
          this.record(id,z.state,candidate,'probe-or-start-failed');
        }
      }
      return this.snapshot();
    }finally{this.busy=false;}
  }
  monitor(intervalMs=1000){
    if(!Number.isSafeInteger(intervalMs)||intervalMs<10||this.timer)throw Error('INVALID_MONITOR');
    this.timer=setInterval(()=>{if(!this.busy)void this.poll().catch(()=>this.record('*','UNAVAILABLE',null,'monitor-error'));},intervalMs);
    return ()=>{clearInterval(this.timer);this.timer=null;};
  }
  async close(){
    if(this.timer){clearInterval(this.timer);this.timer=null;}
    if(this.busy)throw Error('RECOVERY_BUSY');
    for(const z of this.zones.values()){for(const p of z.profiles)await this.supervisor.stop(p);z.active=null;z.state='DEGRADED';}
  }
}
