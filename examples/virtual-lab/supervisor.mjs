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
