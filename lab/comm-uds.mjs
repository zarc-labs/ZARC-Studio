/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// Virtual UDS diagnostic service simulator (ISO 14229-1 subset). In-process
// only; no physical ECU, no real diagnostic link. Every exchange is tagged
// simulated basis and virtual-only isolation. Documented subset; no
// conformance claim.
const check=(ok,msg)=>{if(!ok)throw new TypeError(msg);};
const copy=x=>JSON.parse(JSON.stringify(x));
export const BASIS='simulated';
export const ISOLATION='VIRTUAL-ONLY';

// UDS service IDs (subset).
export const UDS_SERVICES=Object.freeze({
 SESSION_CONTROL:0x10,ECU_RESET:0x11,SECURITY_ACCESS:0x27,
 TESTER_PRESENT:0x3E,TRANSFER_DATA:0x36,WRITE_DATA_BY_IDENTIFIER:0x2E,
 READ_DATA_BY_IDENTIFIER:0x22,IO_CONTROL:0x2F,ROUTINE_CONTROL:0x31,
 REQUEST_CONTROL_DTC:0x85,CONTROL_DTC_SETTING:0x86,
 RESPONSE:0x40+0x40, // 0x80 = positive response base
 NEGATIVE_RESPONSE:0x7F});

// Negative response codes (subset).
export const NRC=Object.freeze({
 GENERAL_REJECT:0x10,SERVICE_NOT_SUPPORTED:0x11,
 SUB_FUNCTION_NOT_SUPPORTED:0x12,INCORRECT_MIN_LENGTH:0x13,
 SECURITY_ACCESS_DENIED:0x24,REQUEST_OUT_OF_RANGE:0x31,
 RESPONSE_TOO_LONG:0x70,CONDITIONS_NOT_CORRECT:0x22,
 REQUEST_SEQUENCE_ERROR:0x24,REQUEST_LONG_RESPONSE:0x72,
 REQUEST_CORRECTLY_RECEIVED:0x78});

// Session control sub-functions.
export const SESSION_TYPES=Object.freeze({
 DEFAULT:0x01,PROGRAMMING:0x02,EXTENDED_DIAGNOSTIC:0x03});

// Security access seed/key lengths (virtual subset).
export const SECURITY_ALGORITHM=Object.freeze({
 LEVEL:0x01,SEED_LENGTH:4,KEY_LENGTH:4});

/** Encode a UDS request. */
export function encodeUdsRequest({serviceId,subFunction=null,data=null}){
 check(Number.isSafeInteger(serviceId)&&serviceId>=0&&serviceId<=0xff,'Invalid service ID');
 const bytes=[serviceId];
 if(subFunction!==null){
  check(Number.isSafeInteger(subFunction)&&subFunction>=0&&subFunction<=0xff,'Invalid sub-function');
  bytes.push(subFunction);
 }
 if(data instanceof Uint8Array){
  for(const b of data) bytes.push(b);
 }
 return Object.freeze({schema:'zarc-studio.uds-request/1',interpretation:'simulated UDS request',
  bytes:Object.freeze(bytes),serviceId,subFunction,data:data?copy(Array.from(data)):null});
}

/** Decode a UDS request from bytes. */
export function decodeUdsRequest(bytes){
 check(Array.isArray(bytes)&&bytes.length>=1,'Invalid UDS request bytes');
 const serviceId=bytes[0];
 const subFunction=bytes.length>1?bytes[1]:null;
 const data=bytes.length>2?bytes.slice(2):null;
 return Object.freeze({schema:'zarc-studio.uds-request/1',interpretation:'simulated UDS request',
  bytes:Object.freeze(copy(bytes)),serviceId,subFunction,data:data?Object.freeze(copy(data)):null});
}

/** Encode a positive response. */
export function encodePositiveResponse(serviceId,responseData){
 check(Number.isSafeInteger(serviceId)&&serviceId>=0&&serviceId<=0xff,'Invalid service ID');
 const bytes=[serviceId|0x40]; // positive response: service ID | 0x40
 if(responseData instanceof Uint8Array){
  for(const b of responseData) bytes.push(b);
 }
 return Object.freeze({schema:'zarc-studio.uds-response/1',interpretation:'simulated positive UDS response',
  bytes:Object.freeze(bytes),serviceId:serviceId|0x40});
}

/** Encode a negative response. */
export function encodeNegativeResponse(serviceId,nrc){
 check(Number.isSafeInteger(serviceId)&&serviceId>=0&&serviceId<=0xff,'Invalid service ID');
 check(Number.isSafeInteger(nrc)&&nrc>=0&&nrc<=0xff,'Invalid NRC');
 return Object.freeze({schema:'zarc-studio.uds-response/1',interpretation:'simulated negative UDS response',
  bytes:Object.freeze([UDS_SERVICES.NEGATIVE_RESPONSE,serviceId,nrc]),serviceId,nrc});
}

/** Virtual UDS ECU simulator with session, security, and DTC state. */
export function createVirtualEcu({
 vin='ZARC-VIRTUAL-00000000',
 supportedServices=[UDS_SERVICES.SESSION_CONTROL,UDS_SERVICES.SECURITY_ACCESS,
  UDS_SERVICES.TESTER_PRESENT,UDS_SERVICES.READ_DATA_BY_IDENTIFIER,
  UDS_SERVICES.CLEAR_DIAGNOSTIC_INFORMATION],
 securityLevel=0x01,
 dtcList=[],
 dataByIdentifier=new Map()
}){
 check(typeof vin==='string'&&vin.length>0,'Invalid VIN');
 check(Array.isArray(supportedServices),'Invalid supported services list');
 check(Number.isSafeInteger(securityLevel)&&securityLevel>=0,'Invalid security level');
 check(Array.isArray(dtcList),'Invalid DTC list');

 let currentSession=SESSION_TYPES.DEFAULT;
 let securityUnlocked=false;
 let seed=0x12345678;
 const log=[];
 let sequence=0;

 function handleRequest(requestBytes){
  check(Array.isArray(requestBytes)&&requestBytes.length>=1,'Invalid request bytes');
  const req=decodeUdsRequest(requestBytes);
  const {serviceId,subFunction,data}=req;

  // Check if service is supported.
  if(!supportedServices.includes(serviceId)){
   return encodeNegativeResponse(serviceId,NRC.SERVICE_NOT_SUPPORTED);
  }

  log.push(Object.freeze({schema:'zarc-studio.uds-event/1',interpretation:'simulated UDS request received',
   sequence:sequence++,serviceId,subFunction}));

  let response;
  switch(serviceId){
   case UDS_SERVICES.SESSION_CONTROL:{
    const sessionType=subFunction;
    if(sessionType===null||!Object.values(SESSION_TYPES).includes(sessionType)){
     response=encodeNegativeResponse(serviceId,NRC.SUB_FUNCTION_NOT_SUPPORTED);
     break;
    }
    if(sessionType===SESSION_TYPES.PROGRAMMING&&!securityUnlocked){
     response=encodeNegativeResponse(serviceId,NRC.SECURITY_ACCESS_DENIED);
     break;
    }
    currentSession=sessionType;
    response=encodePositiveResponse(serviceId,new Uint8Array([
     0x04, // session parameter record: timing parameters (high byte)
     currentSession,0x00,0x19,0x01,0xf4 // P2max, P2*max, session
    ]));
    log.push(Object.freeze({schema:'zarc-studio.uds-event/1',interpretation:'simulated session change',
     sequence:sequence++,session:currentSession}));
    break;
   }
   case UDS_SERVICES.ECU_RESET:{
    if(!securityUnlocked){
     response=encodeNegativeResponse(serviceId,NRC.SECURITY_ACCESS_DENIED);
     break;
    }
    currentSession=SESSION_TYPES.DEFAULT;
    securityUnlocked=false;
    response=encodePositiveResponse(serviceId,new Uint8Array([subFunction||0x01]));
    break;
   }
   case UDS_SERVICES.SECURITY_ACCESS:{
    const level=subFunction;
    if(level===null){
     response=encodeNegativeResponse(serviceId,NRC.SUB_FUNCTION_NOT_SUPPORTED);
     break;
    }
    // Odd level = send seed, even level = send key.
    if(level%2===1){
     // Send seed.
     securityUnlocked=false;
     const seedBytes=new Uint8Array(SECURITY_ALGORITHM.SEED_LENGTH);
     new DataView(seedBytes.buffer).setUint32(0,seed);
     response=encodePositiveResponse(serviceId,seedBytes);
     log.push(Object.freeze({schema:'zarc-studio.uds-event/1',interpretation:'simulated security seed sent',
      sequence:sequence++,seed}));
    }else{
     // Verify key (virtual: accept any key for simulation).
     securityUnlocked=true;
     response=encodePositiveResponse(serviceId,new Uint8Array(0));
     log.push(Object.freeze({schema:'zarc-studio.uds-event/1',interpretation:'simulated security access unlocked',
      sequence:sequence++,unlocked:true}));
    }
    break;
   }
   case UDS_SERVICES.TESTER_PRESENT:{
    // Just echo back with sub-function.
    response=encodePositiveResponse(serviceId,new Uint8Array([subFunction||0x00]));
    break;
   }
   case UDS_SERVICES.READ_DATA_BY_IDENTIFIER:{
    if(!data||data.length<2){
     response=encodeNegativeResponse(serviceId,NRC.INCORRECT_MIN_LENGTH);
     break;
    }
    const identifier=(data[0]<<8)|data[1];
    const record=dataByIdentifier.get(identifier);
    if(record===undefined){
     response=encodeNegativeResponse(serviceId,NRC.REQUEST_OUT_OF_RANGE);
     break;
    }
    const responseData=new Uint8Array(record);
    response=encodePositiveResponse(serviceId,responseData);
    break;
   }
   case 0x14: // ClearDiagnosticInformation
    if(!securityUnlocked){
     response=encodeNegativeResponse(serviceId,NRC.SECURITY_ACCESS_DENIED);
     break;
    }
    response=encodePositiveResponse(serviceId,new Uint8Array(0));
    break;
   default:
    response=encodeNegativeResponse(serviceId,NRC.SERVICE_NOT_SUPPORTED);
  }

  log.push(Object.freeze({schema:'zarc-studio.uds-event/1',interpretation:'simulated UDS response sent',
   sequence:sequence++,serviceId,responseBytes:copy(response.bytes)}));

  return response;
 }

 function getDtcList(){
  return Object.freeze({schema:'zarc-studio.uds-dtc-list/1',interpretation:'simulated DTC list',
   dtcList:copy(dtcList),count:dtcList.length});
 }

 function clearDtcList(){
  dtcList.length=0;
  return Object.freeze({schema:'zarc-studio.uds-dtc-clear/1',interpretation:'simulated DTC list cleared',
   cleared:true});
 }

 return Object.freeze({
  get session(){return currentSession;},
  get securityUnlocked(){return securityUnlocked;},
  get vin(){return vin;},
  handleRequest,
  getDtcList,
  clearDtcList,
  log:()=>copy(log),
  supportedServices:copy(supportedServices),
 });
}