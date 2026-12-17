/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// Virtual DoIP entity identification and routing activation state machine,
// plus a minimal diagnostic-message routing layer. In-process only; no
// sockets. Documented subset of ISO 13400 behaviour; no conformance claim.
const check=(ok,msg)=>{if(!ok)throw new TypeError(msg);};
const txt=(x,max=96)=>typeof x==='string'&&x.length>0&&x.length<=max&&!/[\x00-\x1f\x7f]/.test(x);
const copy=x=>JSON.parse(JSON.stringify(x));
export const DOIP_STATES=Object.freeze(['default','identification','authenticated','routing-active','wrong-version']);
// Payload types per ISO 13400-2 / AUTOSAR DoIP (documented subset).
export const DOIP_PAYLOAD_TYPES=Object.freeze({GENERIC_NACK:0x0000,VEHICLE_IDENTIFICATION_REQUEST:0x0001,
 VEHICLE_IDENTIFICATION_REQUEST_WITH_EID:0x0002,VEHICLE_IDENTIFICATION_REQUEST_WITH_VIN:0x0003,
 VEHICLE_ANNOUNCEMENT:0x0004,ROUTING_ACTIVATION_REQUEST:0x0005,ROUTING_ACTIVATION_RESPONSE:0x0006,
 ENTITY_STATUS_REQUEST:0x0007,ENTITY_STATUS_RESPONSE:0x0008,ALIVE_CHECK_REQUEST:0x0009,ALIVE_CHECK_RESPONSE:0x000A,
 DIAGNOSTIC_POWER_MODE_REQUEST:0x000B,DIAGNOSTIC_POWER_MODE_RESPONSE:0x000C,
 DIAGNOSTIC_MESSAGE:0x8000,DIAGNOSTIC_POS_ACK:0x8001,DIAGNOSTIC_NEG_ACK:0x8002});
// Routing activation response codes per ISO 13400-2 Table 25 (subset).
export const ROUTING_ACTIVATION_CODES=Object.freeze({DENIED_UNKNOWN_SOURCE_ADDRESS:0x00,
 DENIED_ALL_SOCKETS_REGISTERED:0x01,DENIED_SA_MISMATCH:0x02,ROUTING_ACTIVATED:0x10});

// DoIP header: protocol version, inverse version, payload type, payload length.
export function encodeDoIpHeader({protocolVersion=2,payloadType,payload}){
 check(protocolVersion===2,'Only DoIP protocol version 2 is admitted');
 check(Object.values(DOIP_PAYLOAD_TYPES).includes(payloadType),'Unsupported DoIP payload type');
 check(payload instanceof Uint8Array&&payload.length<=4096,'Invalid DoIP payload');
 const bytes=new Uint8Array(8+payload.length);
 const view=new DataView(bytes.buffer);
 bytes[0]=protocolVersion;bytes[1]=255-protocolVersion;
 view.setUint16(2,payloadType);view.setUint32(4,payload.length);
 bytes.set(payload,8);
 return bytes;
}
export function decodeDoIpHeader(bytes){
 check(bytes instanceof Uint8Array&&bytes.length>=8,'Invalid DoIP header');
 const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
 const protocolVersion=bytes[0],inverse=bytes[1];
 check(protocolVersion===2&&inverse===253,'DoIP version or inverse check failed');
 const payloadType=view.getUint16(2),length=view.getUint32(4);
 check(8+length===bytes.length,'Declared payload length does not match');
 check(Object.values(DOIP_PAYLOAD_TYPES).includes(payloadType),'Unsupported DoIP payload type');
 return Object.freeze({protocolVersion,payloadType,payload:copy(Array.from(bytes.slice(8)))});
}

// Virtual DoIP tester: identification then routing activation against a
// declared vehicle entity. Deterministic state transitions; every exchange is
// recorded with simulated basis labels.
export function createDoIpSession({testerAddress=0x00E0,vehicleVin='ZARC-VIRTUAL-00000000',entityLogicalAddress=0x0001}){
 check(txt(String(testerAddress))&&Number.isSafeInteger(testerAddress)&&testerAddress>0&&testerAddress<=0x0fff,'Invalid tester address');
 check(txt(vehicleVin,17)&&vehicleVin.length===17,'Invalid VIN');
 check(Number.isSafeInteger(entityLogicalAddress)&&entityLogicalAddress>0&&entityLogicalAddress<=0x0fff,'Invalid entity address');
 let state='default';const log=[];let sequence=0;
 function identify(){
  check(state==='default','Identification requires the default state');
  const request=encodeDoIpHeader({payloadType:DOIP_PAYLOAD_TYPES.VEHICLE_IDENTIFICATION_REQUEST,payload:new Uint8Array([testerAddress>>8,testerAddress&0xff])});
  const response=encodeDoIpHeader({payloadType:DOIP_PAYLOAD_TYPES.VEHICLE_ANNOUNCEMENT,payload:new TextEncoder().encode(vehicleVin)});
  state='identification';
  log.push(Object.freeze({schema:'zarc-studio.virtual-doip-event/1',interpretation:'simulated DoIP identification',sequence:sequence++,state,kind:'identification-request'}));
  state='authenticated';
  log.push(Object.freeze({schema:'zarc-studio.virtual-doip-event/1',interpretation:'simulated DoIP identification response',sequence:sequence++,state,kind:'vehicle-announcement',vin:vehicleVin}));
  return Object.freeze({schema:'zarc-studio.virtual-doip-identification/1',interpretation:'simulated DoIP identification exchange',
   request:copy(Array.from(request)),response:copy(Array.from(response)),state});
 }
 function activateRouting({sourceAddress=testerAddress,taType=0x00}){
  check(state==='authenticated','Routing activation requires an authenticated state');
  const payload=new Uint8Array(3);payload[0]=sourceAddress>>8;payload[1]=sourceAddress&0xff;payload[2]=taType;
  const request=encodeDoIpHeader({payloadType:DOIP_PAYLOAD_TYPES.ROUTING_ACTIVATION_REQUEST,payload});
  const responsePayload=new Uint8Array(6);
  const view=new DataView(responsePayload.buffer);
  view.setUint16(0,sourceAddress);view.setUint16(2,entityLogicalAddress);
  responsePayload[4]=ROUTING_ACTIVATION_CODES.ROUTING_ACTIVATED;responsePayload[5]=0x00;
  const response=encodeDoIpHeader({payloadType:DOIP_PAYLOAD_TYPES.ROUTING_ACTIVATION_RESPONSE,payload:responsePayload});
  state='routing-active';
  log.push(Object.freeze({schema:'zarc-studio.virtual-doip-event/1',interpretation:'simulated DoIP routing activation',sequence:sequence++,state,kind:'routing-activation',sourceAddress,responseCode:ROUTING_ACTIVATION_CODES.ROUTING_ACTIVATED}));
  return Object.freeze({schema:'zarc-studio.virtual-doip-routing/1',interpretation:'simulated DoIP routing activation exchange',
   request:copy(Array.from(request)),response:copy(Array.from(response)),state,
   decoded:decodeDoIpHeader(response)});
 }
 // Route a diagnostic payload to the virtual UDS handler. Only admitted in the
 // routing-active state; the handler is injected by the caller.
 function routeDiagnostic({payload,handler}){
  check(state==='routing-active','Diagnostic routing requires routing activation');
  check(typeof handler==='function','A diagnostic handler is required');
  const frame=encodeDoIpHeader({payloadType:DOIP_PAYLOAD_TYPES.DIAGNOSTIC_MESSAGE,payload});
  const result=handler(copy(Array.from(payload)));
  log.push(Object.freeze({schema:'zarc-studio.virtual-doip-event/1',interpretation:'simulated DoIP diagnostic routing',sequence:sequence++,state,kind:'diagnostic-message'}));
  return Object.freeze({schema:'zarc-studio.virtual-doip-diagnostic/1',interpretation:'simulated routed diagnostic exchange',
   request:copy(Array.from(frame)),response:result,state});
 }
 return Object.freeze({
  get state(){return state;},
  identify,activateRouting,routeDiagnostic,
  log:()=>copy(log),
 });
}