// SPDX-License-Identifier: Apache-2.0
// Behavioural board model. Native emulator profiles are launched by the trusted host separately.
export const BOARDS=Object.freeze({
  'virtual-body':{name:'VIRTUAL_BODY_CONTROLLER',pins:{temperature:'ADC',switch:'GPIO',fan:'PWM',lamp:'GPIO'},nativeProfile:null},
  'virtual-gateway':{name:'VIRTUAL_GATEWAY_CONTROLLER',pins:{voltage:'ADC',switch:'GPIO',lamp:'GPIO'},nativeProfile:null}
});
export function configureBoard(board,bindings,program){
  if(!Object.hasOwn(BOARDS,board))throw Error('UNKNOWN_VIRTUAL_BOARD');
  const pins=BOARDS[board].pins,used=new Set();
  for(const [pin,device] of Object.entries(bindings)){
    if(!Object.hasOwn(pins,pin)||!Object.hasOwn(pins,device)||pins[pin]!==pins[device]||used.has(device))throw Error('INVALID_PIN_BINDING');
    used.add(device);
  }
  if(!['lighting','climate','monitor'].includes(program))throw Error('UNKNOWN_FIRMWARE_MODEL');
  const required={lighting:['switch','lamp'],climate:['temperature','fan'],monitor:[]}[program];
  if(!required.every(x=>used.has(x)))throw Error('FIRMWARE_MODEL_REQUIRES_ADDITIONAL_PINS');
  return {board,bindings:{...bindings},program,output:null,steps:0};
}
export function executeBoard(board,inputs){
  if(!board)return null;
  const next=structuredClone(board),p=next.program;
  next.output=p==='lighting'?Number(Boolean(inputs.switch)):p==='climate'?Math.max(0,Math.min(1,(inputs.temperature-20)/10)):null;
  next.steps++;return next;
}
