// SPDX-License-Identifier: Apache-2.0
// Observation-driven recovery policy. Transport authority belongs to the adapter.
const requireValue=(ok,message)=>{if(!ok)throw new TypeError(message);};
const identifier=x=>typeof x==='string'&&/^[A-Za-z0-9][A-Za-z0-9._:-]{0,95}$/.test(x);
const positive=(x,max)=>Number.isSafeInteger(x)&&x>0&&x<=max;
const clone=x=>JSON.parse(JSON.stringify(x));
export class RecoverySupervisor {
  constructor({sessionId,policies,requestRecovery,capacity=2000}) {
    requireValue(identifier(sessionId)&&Array.isArray(policies)&&policies.length>0&&policies.length<=128&&
      typeof requestRecovery==='function'&&positive(capacity,100000),'Invalid recovery configuration');
    this.sessionId=sessionId;this.requestRecovery=requestRecovery;this.capacity=capacity;
    this.services=new Map();this.events=[];this.dropped=0;this.now=0;this.sequence=0;
    for(const p of policies){
      requireValue(p&&[p.id,p.source,p.destination,p.bus,p.signal,p.action].every(identifier)&&
        !this.services.has(p.id)&&positive(p.timeoutMs,60000)&&positive(p.verifySamples,100)&&
        positive(p.maxAttempts,20)&&positive(p.retryMs,60000),'Invalid recovery policy');
      this.services.set(p.id,{policy:{...p},state:'WAITING',lastTime:null,lastSequence:-1,
        attempts:0,attemptTime:null,verified:0,detectedAt:null,recoveredAt:null});
    }
  }
  record(kind,details){
    const event={sequence:++this.sequence,timeMs:this.now,kind,...details};
    this.events.push(event);if(this.events.length>this.capacity){this.events.shift();this.dropped++;}
  }
  transition(s,state,reason){
    if(s.state===state)return;
    const previous=s.state;s.state=state;
    this.record('transition',{service:s.policy.id,previous,state,reason});
  }
  step(now,observations=[]){
    requireValue(Number.isSafeInteger(now)&&now>=this.now&&Array.isArray(observations)&&
      observations.length<=100000,'Invalid observation step');
    this.now=now;
    for(const o of observations){
      const s=this.services.get(o?.service);
      if(!s||o.sessionId!==this.sessionId||o.source!==s.policy.source||o.destination!==s.policy.destination||
        o.bus!==s.policy.bus||o.signal!==s.policy.signal||!Number.isSafeInteger(o.sequence)||o.sequence<=s.lastSequence||
        !Number.isSafeInteger(o.timeMs)||o.timeMs<0||o.timeMs>now||
        (s.lastTime!==null&&o.timeMs<s.lastTime)){
        this.record('observation-rejected',{service:identifier(o?.service)?o.service:null});continue;
      }
      if(s.lastTime!==null&&o.timeMs-s.lastTime>=s.policy.timeoutMs)s.verified=0;
      s.lastSequence=o.sequence;s.lastTime=o.timeMs;
      this.record('observation',{service:s.policy.id,sourceSequence:o.sequence,observedMs:o.timeMs});
      if(now-o.timeMs>=s.policy.timeoutMs)continue;
      if(s.state==='WAITING'){this.transition(s,'HEALTHY','first-fresh-observation');continue;}
      if(s.state==='VERIFYING'&&o.timeMs>s.attemptTime){
        s.verified++;
        if(s.verified>=s.policy.verifySamples){
          s.recoveredAt=now;this.transition(s,'HEALTHY','fresh-data-verified');
          this.record('recovered',{service:s.policy.id,detectedAtMs:s.detectedAt,
            recoveryMs:s.detectedAt===null?null:now-s.detectedAt,attempts:s.attempts});
          s.attempts=0;s.detectedAt=null;
        }
      }
    }
    for(const s of this.services.values()){
      const p=s.policy;
      if(s.state==='FAILED')continue;
      if((s.state==='HEALTHY'||s.state==='WAITING')&&
        now-(s.lastTime??0)>=p.timeoutMs){
        s.detectedAt=now;s.verified=0;this.transition(s,'DEGRADED','data-timeout');
      }
      if(s.state==='DEGRADED'||s.state==='VERIFYING'&&now-s.attemptTime>=p.retryMs){
        if(s.attempts>=p.maxAttempts){this.transition(s,'FAILED','attempt-limit');continue;}
        if(s.attemptTime!==null&&now-s.attemptTime<p.retryMs)continue;
        s.attempts++;s.attemptTime=now;s.verified=0;
        this.transition(s,'RECOVERING','authorized-request');
        let accepted=false;
        try{accepted=this.requestRecovery({sessionId:this.sessionId,service:p.id,action:p.action,
          attempt:s.attempts,timeMs:now})===true;}catch{}
        this.record('request',{service:p.id,action:p.action,attempt:s.attempts,accepted});
        if(accepted)this.transition(s,'VERIFYING','request-accepted');
        else if(s.attempts>=p.maxAttempts)this.transition(s,'FAILED','request-denied');
        else this.transition(s,'DEGRADED','request-denied');
      }
      if(s.state==='VERIFYING'&&s.lastTime!==null&&now-s.lastTime>=p.timeoutMs)s.verified=0;
    }
    return this.snapshot();
  }
  snapshot(){return {sessionId:this.sessionId,timeMs:this.now,services:[...this.services.values()].map(s=>({
    id:s.policy.id,state:s.state,lastTime:s.lastTime,attempts:s.attempts,verified:s.verified,
    detectedAt:s.detectedAt,recoveredAt:s.recoveredAt})),dropped:this.dropped};}
  export(){return {schema:'zarc.studio.recovery/1',...this.snapshot(),
    policies:[...this.services.values()].map(s=>({...s.policy})),events:clone(this.events)};}
}
