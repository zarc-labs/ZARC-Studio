// SPDX-License-Identifier: Apache-2.0
// SOME/IP base header codec for complete, unsegmented messages.
export function encodeMessage({service,method,client=0,session=1,interfaceVersion=1,type=0,returnCode=0,payload=Buffer.alloc(0)}){
  for(const [n,v,max] of [['service',service,65535],['method',method,65535],['client',client,65535],
    ['session',session,65535],['interfaceVersion',interfaceVersion,255],['type',type,255],['returnCode',returnCode,255]])
    if(!Number.isInteger(v)||v<0||v>max)throw Error('INVALID_'+n);
  if(![0,1,2,128,129].includes(type)||!Buffer.isBuffer(payload)||payload.length>65491)throw Error('INVALID_MESSAGE');
  const b=Buffer.alloc(16+payload.length);
  b.writeUInt16BE(service,0);b.writeUInt16BE(method,2);b.writeUInt32BE(8+payload.length,4);
  b.writeUInt16BE(client,8);b.writeUInt16BE(session,10);b[12]=1;b[13]=interfaceVersion;b[14]=type;b[15]=returnCode;
  payload.copy(b,16);return b;
}
export function decodeMessage(b){
  if(!Buffer.isBuffer(b)||b.length<16||b.readUInt32BE(4)!==b.length-8||b[12]!==1||
    ![0,1,2,128,129].includes(b[14]))throw Error('INVALID_MESSAGE');
  return {service:b.readUInt16BE(0),method:b.readUInt16BE(2),client:b.readUInt16BE(8),
    session:b.readUInt16BE(10),interfaceVersion:b[13],type:b[14],returnCode:b[15],payload:Buffer.from(b.subarray(16))};
}
