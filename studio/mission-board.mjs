// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// Behavioural board model. Native emulator profiles are launched by the trusted host separately.
export const BOARDS=Object.freeze({
  'virtual-body':{name:'VIRTUAL_BODY_CONTROLLER',pins:{temperature:'ADC',switch:'GPIO',fan:'PWM',lamp:'GPIO'},nativeProfile:null},
  'virtual-gateway':{name:'VIRTUAL_GATEWAY_CONTROLLER',pins:{voltage:'ADC',switch:'GPIO',lamp:'GPIO'},nativeProfile:null}
});
export function configureBoard(board,bindings,program,configuration={}){
  if(!Object.hasOwn(BOARDS,board))throw Error('UNKNOWN_VIRTUAL_BOARD');
  const pins=BOARDS[board].pins,used=new Set();
  for(const [pin,device] of Object.entries(bindings)){
    if(!Object.hasOwn(pins,pin)||!Object.hasOwn(pins,device)||pins[pin]!==pins[device]||used.has(device))throw Error('INVALID_PIN_BINDING');
    used.add(device);
  }
  if(program==='configurable'){
    const {input,output,gain,offset}=configuration;
    if(!used.has(input)||!used.has(output)||!['switch','temperature','voltage'].includes(input)||!['fan','lamp'].includes(output)||
       !Number.isFinite(gain)||Math.abs(gain)>10||!Number.isFinite(offset)||Math.abs(offset)>100)throw Error('INVALID_BOARD_CONFIGURATION');
    return {board,bindings:{...bindings},program,configuration:{input,output,gain,offset},output:null,steps:0};
  }
  if(!['lighting','climate','monitor'].includes(program))throw Error('UNKNOWN_FIRMWARE_MODEL');
  const required={lighting:['switch','lamp'],climate:['temperature','fan'],monitor:[]}[program];
  if(!required.every(x=>used.has(x)))throw Error('FIRMWARE_MODEL_REQUIRES_ADDITIONAL_PINS');
  return {board,bindings:{...bindings},program,output:null,steps:0};
}
export function executeBoard(board,inputs){
  if(!board)return null;
  const next=structuredClone(board),p=next.program;
  if(p==='native-live'){
    next.output=next.disconnected?null:next.capture.frames.at(-1).front_output;
  }else if(p==='native-capture'){
    const index=Math.floor(next.steps/10);
    next.output=index<next.capture.frames.length?next.capture.frames[index].front_output:null;
  }else if(p==='configurable'){
    const {input,gain,offset}=next.configuration;
    next.output=Math.max(0,Math.min(1,Number(inputs[input]??0)*gain+offset));
  }else next.output=p==='lighting'?Number(Boolean(inputs.switch)):p==='climate'?Math.max(0,Math.min(1,(inputs.temperature-20)/10)):null;
  next.steps++;return next;
}

// Completed host capture projection for explicit, deterministic replay.
let retainedCapture=null;
export function validateNativeCapture(capture){
  const sha=x=>typeof x==='string'&&/^[a-f0-9]{40}$/.test(x);
  const digest=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
  if(!capture||capture.profile!=='p01-native'||!['native-host','emulated'].includes(capture.mode)||
     !sha(capture.sourceRevision)||!sha(capture.studioRevision)||!digest(capture.providerSha256)||
     typeof capture.operationId!=='string'||!/^[A-Za-z0-9][A-Za-z0-9._:-]{0,95}$/.test(capture.operationId)||
     !Array.isArray(capture.frames)||capture.frames.length<1||capture.frames.length>32||
     !capture.frames.every((f,i)=>f.sequence===i+1&&f.logical_ms===(i+1)*1000&&[0,1].includes(f.front_output)))
    throw Error('INVALID_NATIVE_CAPTURE');
  return structuredClone(capture);
}
export function retainNativeCapture(report,operationId){
  if(report?.profile!=='p01-native'||report.acceptance!=='NOT RUN')return false;
  const {profile,mode,sourceRevision,studioRevision,providerSha256,frames}=report;
  const capture=validateNativeCapture({profile,mode,sourceRevision,studioRevision,providerSha256,operationId,
    frames:frames?.map(({sequence,logical_ms,front_output})=>({sequence,logical_ms,front_output}))});
  retainedCapture=capture;return true;
}
export function getNativeCapture(){return retainedCapture?structuredClone(retainedCapture):null;}
export function clearNativeCapture(){retainedCapture=null;}
export function attachNativeBoard(board,capture){
  configureBoard(board,{lamp:'lamp'},'monitor');
  return {board,bindings:{lamp:'lamp'},program:'native-capture',capture:validateNativeCapture(capture),output:null,steps:0};
}

let liveCapture=null;
export function validateLiveCapture(c){
  if(!c||typeof c.operationId!=='string'||!/^[A-Za-z0-9][A-Za-z0-9._:-]{0,95}$/.test(c.operationId)||
     typeof c.projectInputSha256!=='string'||!/^[a-f0-9]{64}$/.test(c.projectInputSha256)||
     !Array.isArray(c.frames)||c.frames.length<1||c.frames.length>32||
     !c.frames.every((f,i)=>f.sequence===i+1&&f.logical_ms===(i+1)*1000&&[0,1].includes(f.front_output)))
    throw Error('INVALID_LIVE_CAPTURE');
  return structuredClone(c);
}
export function retainLiveCapture(live,operationId){
  liveCapture=validateLiveCapture({operationId,projectInputSha256:live.projectInputSha256,
    frames:live.frames.map(({sequence,logical_ms,front_output})=>({sequence,logical_ms,front_output}))});
}
export function getLiveCapture(){return liveCapture?structuredClone(liveCapture):null;}
export function clearLiveCapture(){liveCapture=null;}
export function attachLiveBoard(board,capture){
  configureBoard(board,{lamp:'lamp'},'monitor');
  return {board,bindings:{lamp:'lamp'},program:'native-live',capture:validateLiveCapture(capture),output:null,steps:0};
}
