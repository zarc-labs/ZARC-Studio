// SPDX-License-Identifier: Apache-2.0
// Wire contract for the development UART gateway. Values are modeled, not safety signals.
export function encodeCommand(action,value){
  if(action==='speed'&&Number.isInteger(value)&&value>=0&&value<=45)return 'SPEED '+value+'\n';
  if(['door','fault'].includes(action)&&typeof value==='boolean')return action.toUpperCase()+' '+Number(value)+'\n';
  return null;
}
export function readFreshSpeed(frame,now=Date.now(),maxAgeMs=15000){
  if(!frame||frame.schema!=='zarc.aaos.telemetry/1'||frame.source!=='AAOS_REFERENCE_VHAL_DEBUG'||
    !/^emulator-\d+$/.test(frame.serial??'')||!Number.isSafeInteger(frame.timestampMs)||
    !Number.isFinite(now)||!Number.isFinite(maxAgeMs)||maxAgeMs<0||
    Math.abs(now-frame.timestampMs)>maxAgeMs)return null;
  const speed=frame.properties?.speed;
  return speed?.status==='AVAILABLE'&&Number.isFinite(speed.value)&&speed.value>=0&&speed.value<=45
    ?Math.round(speed.value):null;
}
