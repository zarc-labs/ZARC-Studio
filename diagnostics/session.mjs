/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// Virtual diagnostic session model (mission §32). A closed, deterministic
// state machine over an injected virtual diagnostic target. No transport, no
// device I/O, no external ECU programming: the "programming" session kind is
// a virtual equivalent that admits no write services at all. Every artifact
// carries an explicit information class; nothing here is measured on hardware.
const check=(ok,message)=>{if(!ok)throw new TypeError(message);};
const copy=value=>JSON.parse(JSON.stringify(value));
const plain=value=>value!==null&&typeof value==='object'&&Object.getPrototypeOf(value)===Object.prototype;
const fields=(value,keys)=>plain(value)&&Object.keys(value).length===keys.length&&keys.every(k=>Object.hasOwn(value,k));
const identifier=value=>typeof value==='string'&&/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(value);
const clock=value=>Number.isSafeInteger(value)&&value>=0&&value<=0xffffffff;

// Virtual session kinds. 'programming' mirrors the UDS session shape only;
// it never programs, flashes or writes to any external control unit.
export const SESSION_KINDS=Object.freeze(['default','extended','programming']);
export const SESSION_STATES=Object.freeze(['offline','active']);
export const INFORMATION_CLASSES=Object.freeze(['SYNTHETIC','SIMULATED','RECORDED','MEASURED']);

// Virtual response codes. Values mirror the shape of UDS negative response
// codes for honest vocabulary only; no conformance to ISO 14229 is claimed.
export const RESPONSE=Object.freeze({
 positive:0x00,
 serviceNotSupported:0x11,
 conditionsNotCorrect:0x22,
 requestSequenceError:0x24,
 requestOutOfRange:0x31,
 securityAccessDenied:0x33
});

// Virtual diagnostic services. Each service states what it admits and what it
// refuses, so a consumer never reads silence as availability.
export const VIRTUAL_SERVICES=Object.freeze(['session-control','read-fault-memory','clear-fault-memory','read-ecu-health','inspect-service-state']);

// UDS-style status bit vocabulary (virtual representation). Bit order follows
// the common SAE J1979/DTC status layout for readability only.
export const STATUS_BITS=Object.freeze([
 'testFailed','testFailedThisOperationCycle','pendingDTC','confirmedDTC',
 'testNotCompletedThisCycle','testFailedSinceClear','warningIndicatorRequested','testNotCompletedSinceClear'
]);
export function statusMaskToInterpretation(mask){
 check(Number.isSafeInteger(mask)&&mask>=0&&mask<=0xff,'Invalid diagnostic status mask');
 const bits=Object.fromEntries(STATUS_BITS.map((name,index)=>[name,Boolean(mask&(1<<index))]));
 const summary=bits.testFailed?(bits.confirmedDTC?'CONFIRMED_FAULT':'TEST_FAILED'):bits.pendingDTC?'PENDING_FAULT':'NO_FAULT_INDICATED';
 return copy({mask,bits,summary,interpretation:'Virtual UDS-style status interpretation; no ISO 14229 conformance claimed'});
}
export function interpretationToStatusMask(interpretation){
 check(plain(interpretation)&&plain(interpretation.bits),'Invalid status interpretation');
 let mask=0;
 STATUS_BITS.forEach((name,index)=>{check(typeof interpretation.bits[name]==='boolean','Invalid status bit '+name);if(interpretation.bits[name])mask|=1<<index;});
 check(Object.keys(interpretation.bits).length===STATUS_BITS.length,'Unknown status bit');
 return mask;
}

// The injected target is the virtual environment surface (diagnostics/
// injection.mjs). Closed shape: the session cannot reach anything else.
function targetShape(target){
 check(plain(target)&&fields(target,['listFaultMemory','clearFaultMemory','health']),'Invalid virtual diagnostic target');
 check(typeof target.listFaultMemory==='function'&&typeof target.clearFaultMemory==='function'&&typeof target.health==='function','Incomplete virtual diagnostic target');
 return target;
}

export function createDiagnosticSession({sessionId,target,informationClass='SIMULATED'}){
 check(identifier(sessionId),'Invalid session identifier');
 const virtual=targetShape(target);
 check(INFORMATION_CLASSES.includes(informationClass),'Invalid information class');
 let kind='default',state='offline',sequence=0,previousClock=-1;
 const log=[];
 const admitted={
  'session-control':'Always admitted; drives the virtual session state machine.',
  'read-fault-memory':'Requires an active session.',
  'clear-fault-memory':'Requires an active extended or programming session; virtual counter reset only.',
  'read-ecu-health':'Requires an active session.',
  'inspect-service-state':'Always admitted.'
 };
 function refusal(service,reason){return {schema:'zarc-studio.virtual-diagnostic-response/1',informationClass,sessionId,service,sequence:sequence++,response:reason.code,reason:reason.text,writeAuthority:false,acceptance:'NOT RUN'};}
 function request(service,params,timeMs){
  check(clock(timeMs),'Explicit caller-declared clock time required');
  check(timeMs>=previousClock,'Session clock moved backwards');
  previousClock=timeMs;
  const record={service,params:params===undefined?null:params,timeMs,sequence};
  sequence++;
  log.length<256||log.shift();
  log.push(copy({request:record}));
  // An unsupported service is always refused explicitly; it never throws and
  // never depends on the session state, so silence is never read as refusal.
  if(!VIRTUAL_SERVICES.includes(service))return refusal(service,{code:RESPONSE.serviceNotSupported,text:'Unsupported virtual diagnostic service'});
  let response;
  if(service==='inspect-service-state'){
   response={schema:'zarc-studio.virtual-service-state/1',informationClass,sessionId,service,response:RESPONSE.positive,kind,state,admittedServices:Object.fromEntries(VIRTUAL_SERVICES.map(s=>[s,admitted[s]])),writeAuthority:false,acceptance:'NOT RUN'};
  }else if(service==='session-control'){
   check(fields(params,['action'])||fields(params,['action','kind'])&&['start','stop','set-kind'].includes(params.action),'Invalid session-control action');
   check(params.action!=='set-kind'||SESSION_KINDS.includes(params.kind),'Unknown session kind');
   check(params.action==='set-kind'||!Object.hasOwn(params,'kind'),'session-control kind is only valid for set-kind');
   if(params.action==='start'){
    if(state==='active')response=refusal(service,{code:RESPONSE.requestSequenceError,text:'Session already active'});
    else{state='active';response={schema:'zarc-studio.virtual-diagnostic-response/1',informationClass,sessionId,service,sequence:sequence-1,response:RESPONSE.positive,state,kind,writeAuthority:false,acceptance:'NOT RUN'};}
   }else if(params.action==='stop'){
    if(state==='offline')response=refusal(service,{code:RESPONSE.requestSequenceError,text:'Session already offline'});
    else{state='offline';response={schema:'zarc-studio.virtual-diagnostic-response/1',informationClass,sessionId,service,sequence:sequence-1,response:RESPONSE.positive,state,kind,writeAuthority:false,acceptance:'NOT RUN'};}
   }else{
    check(SESSION_KINDS.includes(params.kind),'Unknown session kind');
    if(state!=='active')response=refusal(service,{code:RESPONSE.conditionsNotCorrect,text:'Session kind changes require an active session'});
    else if(params.kind===kind)response=refusal(service,{code:RESPONSE.requestOutOfRange,text:'Session kind unchanged'});
    else if(kind==='programming')response=refusal(service,{code:RESPONSE.securityAccessDenied,text:'Programming-equivalent virtual session cannot be left'});
    else if(kind==='extended'&&params.kind!=='programming')response=refusal(service,{code:RESPONSE.requestSequenceError,text:'Extended sessions only escalate to the programming-equivalent kind'});
    else{kind=params.kind;response={schema:'zarc-studio.virtual-diagnostic-response/1',informationClass,sessionId,service,sequence:sequence-1,response:RESPONSE.positive,state,kind,writeAuthority:false,acceptance:'NOT RUN',note:kind==='programming'?'Virtual programming-equivalent session; no external ECU programming exists.':'Virtual session kind transition'};}
   }
  }else if(state!=='active'){
   response=refusal(service,{code:RESPONSE.conditionsNotCorrect,text:'Service requires an active session'});
  }else if(service==='read-fault-memory'){
   response={schema:'zarc-studio.virtual-diagnostic-response/1',informationClass,sessionId,service,sequence:sequence-1,response:RESPONSE.positive,faultMemory:copy(virtual.listFaultMemory()),writeAuthority:false,acceptance:'NOT RUN'};
  }else if(service==='read-ecu-health'){
   response={schema:'zarc-studio.virtual-diagnostic-response/1',informationClass,sessionId,service,sequence:sequence-1,response:RESPONSE.positive,health:copy(virtual.health()),writeAuthority:false,acceptance:'NOT RUN'};
  }else if(service==='clear-fault-memory'){
   if(kind==='default')response=refusal(service,{code:RESPONSE.securityAccessDenied,text:'Clearing fault memory requires an extended or programming-equivalent virtual session'});
   else response={schema:'zarc-studio.virtual-diagnostic-response/1',informationClass,sessionId,service,sequence:sequence-1,response:RESPONSE.positive,cleared:copy(virtual.clearFaultMemory()),writeAuthority:false,acceptance:'NOT RUN',note:'Virtual counter reset inside the virtual environment only'};
  }else{
   response=refusal(service,{code:RESPONSE.serviceNotSupported,text:'Unsupported virtual diagnostic service'});
  }
  return copy(response);
 }
 return Object.freeze({
  request,
  get kind(){return kind;},
  get state(){return state;},
  get requestLog(){return copy(log);},
  sessionId
 });
}