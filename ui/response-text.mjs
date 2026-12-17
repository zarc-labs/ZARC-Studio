/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// Shared bounded UTF-8 response reader for local host transports.
export async function readResponseText(response,limit,limitMessage='Host response exceeds contract limit'){
 const length=response.headers.get('content-length');
 if(length!==null&&(!/^\d+$/.test(length)||Number(length)>limit)){
  if(response.body)void response.body.cancel().catch(()=>{});
  throw Error(limitMessage);
 }
 const reader=response.body?.getReader();
 if(!reader)throw Error('Host response body unavailable');
 const decoder=new TextDecoder('utf-8',{fatal:true});let size=0,text='';
 try{
  while(true){
   const {done,value}=await reader.read();
   if(done)break;
   size+=value.byteLength;
   if(size>limit)throw Error(limitMessage);
   text+=decoder.decode(value,{stream:true});
  }
  return text+decoder.decode();
 }catch(error){
  // Cancellation is best effort; never replace the original refusal or wait
  // indefinitely for the producer's cancellation callback.
  void reader.cancel().catch(()=>{});
  throw error;
 }finally{reader.releaseLock();}
}
