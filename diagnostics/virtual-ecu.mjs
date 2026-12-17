/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// Executable synthetic bench only. No transport, commands, or device access.
const require=(ok,message)=>{if(!ok)throw new TypeError(message);};
const id=x=>typeof x==='string'&&/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(x);
const exact=(x,keys)=>x!==null&&typeof x==='object'&&Object.getPrototypeOf(x)===Object.prototype&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const temperature=x=>Number.isSafeInteger(x)&&x>=-40&&x<=215;
export function simulateDiagnosticBench(input){
 require(exact(input,['schema','datasetId','samples'])&&input.schema==='zarc-studio.synthetic-ecu/1'&&id(input.datasetId),'Invalid synthetic ECU configuration');
 require(Array.isArray(input.samples)&&input.samples.length>=1&&input.samples.length<=256,'Invalid sample population');
 const messages=[],faults=[];let previous=-1,active=null;
 for(const row of input.samples){
  require(exact(row,['timeMs','temperatureC','available'])&&Number.isSafeInteger(row.timeMs)&&row.timeMs>previous&&row.timeMs<=0xffffffff&&temperature(row.temperatureC)&&typeof row.available==='boolean','Invalid or unordered synthetic sample');
  previous=row.timeMs;
  if(!row.available){if(active){active.state='UNKNOWN';active=null;}}
  else if(row.temperatureC>=100){if(!active){active={id:'fault-'+faults.length,ecu:'synthetic-thermal',code:'LOCAL-HOT',state:'ACTIVE',freezeFrame:[{name:'temperature',value:row.temperatureC,unit:'C'}]};faults.push(active);}}
  else if(active){active.state='HISTORICAL';active=null;}
  messages.push({sequence:messages.length,timeMs:row.timeMs,ecu:'synthetic-thermal',label:row.available?'Synthetic temperature observed':'Synthetic observation unavailable'});
 }
 return {schema:'zarc-studio.synthetic-diagnostics/1',origin:'SYNTHETIC',datasetId:input.datasetId,ecus:[{id:'synthetic-thermal',label:'Educational thermal ECU model',state:input.samples.at(-1).available?'AVAILABLE':'UNAVAILABLE'}],definitions:[{code:'LOCAL-HOT',label:'Synthetic temperature at or above 100 C (not a vehicle threshold)'}],faults,messages};
}
// Passive interpretation of already recorded educational OBD parameter bytes.
// This function never generates requests, reads a bus or identifies a vehicle.
const definitions=Object.freeze({
 '04':{label:'Calculated engine load',unit:'percent',size:1,decode:a=>100*a[0]/255},
 '05':{label:'Coolant temperature',unit:'C',size:1,decode:a=>a[0]-40},
 '0C':{label:'Engine speed',unit:'rpm',size:2,decode:a=>(256*a[0]+a[1])/4},
 '0D':{label:'Vehicle speed',unit:'km/h',size:1,decode:a=>a[0]}
});
export function interpretRecordedObdSample(input){
 require(exact(input,['schema','origin','pid','bytes'])&&input.schema==='zarc-studio.recorded-obd-sample/1'&&input.origin==='RECORDED_UNVERIFIED'&&typeof input.pid==='string'&&/^[0-9A-F]{2}$/.test(input.pid),'Invalid recorded sample');
 require(Array.isArray(input.bytes)&&input.bytes.length>=1&&input.bytes.length<=8&&Array.from(input.bytes).every(x=>Number.isInteger(x)&&x>=0&&x<=255),'Invalid recorded bytes');
 const d=definitions[input.pid];
 const base={schema:'zarc-studio.obd-interpretation/1',origin:input.origin,pid:input.pid,bytes:[...input.bytes],acceptance:'NOT RUN',liveConnection:false};
 if(!d)return {...base,status:'UNSUPPORTED',value:null,unit:null,label:null};
 require(input.bytes.length===d.size,'Unexpected recorded parameter length');
 return {...base,status:'INTERPRETED',value:d.decode(input.bytes),unit:d.unit,label:d.label};
}
