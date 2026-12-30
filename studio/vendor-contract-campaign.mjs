// SPDX-License-Identifier: Apache-2.0
// Independent synthetic provider adapters for a versioned consumer contract.
export const CONTRACT=Object.freeze({id:'vehicle.speed',version:1,unit:'m/s',max:45,maxAgeMs:300});
export const PROVIDERS=Object.freeze({
  decimal:Object.freeze({id:'decimal',version:'1.0.0',contract:1,unit:'dm/s'}),
  milli:Object.freeze({id:'milli',version:'2.0.0',contract:1,unit:'mm/s'}),
  incompatible:Object.freeze({id:'incompatible',version:'1.0.0',contract:2,unit:'km/h'})
});
// Provider implementations use independent wire representations.
export function decimalProvider({sequence,timeMs,speed}){
  return {sequence,timeMs,decimetresPerSecond:Math.round(speed*10)};
}
export function milliProvider({sequence,timeMs,speed}){
  const millimetresPerSecond=Math.round(speed*1000);
  return {counter:sequence,stamp:timeMs,velocityMmS:millimetresPerSecond};
}
const assert=(ok,code)=>{if(!ok)throw new Error(code);};
export function admitProvider(id){
  const p=PROVIDERS[id];
  assert(p&&p.contract===CONTRACT.version,'INCOMPATIBLE_CONTRACT_VERSION');
  assert((id==='decimal'&&p.unit==='dm/s')||(id==='milli'&&p.unit==='mm/s'),'UNSUPPORTED_PROVIDER_ENCODING');
  return p;
}
export function decodeProvider(id,packet){
  const p=admitProvider(id);
  assert(packet&&typeof packet==='object','INVALID_PACKET');
  const [sequence,timeMs,speed]=id==='decimal'
    ?[packet.sequence,packet.timeMs,packet.decimetresPerSecond/10]
    :[packet.counter,packet.stamp,packet.velocityMmS/1000];
  const raw=id==='decimal'?packet.decimetresPerSecond:packet.velocityMmS;
  assert(Number.isSafeInteger(raw)&&Number.isSafeInteger(sequence)&&sequence>=0&&Number.isSafeInteger(timeMs)&&timeMs>=0,'INVALID_PACKET');
  assert(Number.isFinite(speed)&&speed>=0&&speed<=CONTRACT.max,'SPEED_OUT_OF_RANGE');
  return {contract:CONTRACT.id,version:p.contract,unit:CONTRACT.unit,sequence,timeMs,speed};
}
// Consumer is unchanged when an adapter is replaced. Freshness and monotonic
// sequence checks apply at the consumer boundary, including across switches.
export class SpeedConsumer{
  constructor(){this.last=null;this.samples=0;this.rejections=0;}
  receive(sample,now){
    assert(sample?.contract===CONTRACT.id&&sample.version===CONTRACT.version&&sample.unit===CONTRACT.unit,'CONSUMER_CONTRACT_MISMATCH');
    assert(Number.isSafeInteger(now)&&Number.isSafeInteger(sample.timeMs)&&sample.timeMs<=now&&now-sample.timeMs<=CONTRACT.maxAgeMs,'STALE_OR_FUTURE_SAMPLE');
    assert(Number.isSafeInteger(sample.sequence)&&sample.sequence>=0&&(!this.last||sample.sequence>this.last.sequence),'NON_MONOTONIC_SEQUENCE');
    assert(!this.last||sample.timeMs>=this.last.timeMs,'NON_MONOTONIC_TIME');
    assert(Number.isFinite(sample.speed)&&sample.speed>=0&&sample.speed<=CONTRACT.max,'SPEED_OUT_OF_RANGE');
    this.last={...sample};this.samples++;return this.snapshot();
  }
  snapshot(){return {last:this.last?{...this.last}:null,samples:this.samples,rejections:this.rejections};}
}
export class ProviderSession{
  constructor(id='decimal'){admitProvider(id);this.provider=id;this.consumer=new SpeedConsumer();this.events=[];this.sequence=0;}
  switchProvider(id){
    const from=this.provider;
    try{admitProvider(id);this.provider=id;this.events.push({kind:'switch',from,to:id,status:'ACCEPTED'});}
    catch(e){this.events.push({kind:'switch',from,to:id,status:'REJECTED',reason:e.message});throw e;}
  }
  sample(speed,timeMs){
    const input={speed,timeMs,sequence:++this.sequence};
    try{
      assert(Number.isFinite(speed)&&speed>=0&&speed<=CONTRACT.max,'SPEED_OUT_OF_RANGE');
      const packet=this.provider==='decimal'?decimalProvider(input):milliProvider(input);
      const decoded=decodeProvider(this.provider,packet);
      this.consumer.receive(decoded,timeMs);
      this.events.push({kind:'sample',provider:this.provider,version:PROVIDERS[this.provider].version,packet,decoded,status:'ACCEPTED'});
    }catch(e){this.consumer.rejections++;this.events.push({kind:'sample',provider:this.provider,status:'REJECTED',reason:e.message});throw e;}
    return this.report();
  }
  report(){return {schema:'zarc.studio.provider-contract/1',origin:'SYNTHETIC',contract:{...CONTRACT},
    active:this.provider,consumer:this.consumer.snapshot(),events:this.events.map(e=>JSON.parse(JSON.stringify(e)))};}
}
export function runProviderContractCampaign(){
  const session=new ProviderSession();
  const vectors=[0,5.2,12.4,45];
  const checks=[];
  for(const provider of ['decimal','milli']){
    session.switchProvider(provider);
    for(const speed of vectors){
      session.sample(speed,session.sequence*100);
      const actual=session.consumer.last.speed;
      checks.push({provider,speed,actual,pass:Math.abs(actual-speed)<1e-9});
    }
  }
  let rejected=false;try{session.switchProvider('incompatible');}catch(e){rejected=e.message==='INCOMPATIBLE_CONTRACT_VERSION';}
  checks.push({check:'incompatible-provider-rejected',pass:rejected&&session.provider==='milli'});
  return {...session.report(),checks,verdict:checks.every(c=>c.pass)?'PASS':'FAIL'};
}
