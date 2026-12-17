// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* Presentation-only worker lifecycle for admitted local geometry. */
import {parseAssetAndDigest,assetLimits} from './gltf.mjs';
const fail=message=>{throw Error(message);};
/** A single local worker owns one admitted import. Abort/timeout terminate it.
 * Main-thread fallback is explicit when the platform has no Worker constructor. */
export async function processLocalAsset(bytes,{signal,describeOnly=false}={}){
 if(!(bytes instanceof Uint8Array)||bytes.byteLength<20||bytes.byteLength>assetLimits.bytes||typeof describeOnly!=='boolean')fail('Invalid local asset request');
 const cancelled=()=>new DOMException('Asset processing cancelled','AbortError');
 if(signal?.aborted)throw cancelled();
 if(typeof Worker!=='function'){
  const output=await parseAssetAndDigest(bytes,{describeOnly,signal});
  if(signal?.aborted)throw cancelled();
  return {...output,execution:'MAIN_THREAD_FALLBACK'};
 }
 return new Promise((resolve,reject)=>{
  let worker=null,timer=null,settled=false;
  const finish=(error,value)=>{if(settled)return;settled=true;clearTimeout(timer);signal?.removeEventListener('abort',abort);if(worker){worker.onmessage=worker.onerror=worker.onmessageerror=null;worker.terminate();}if(error)reject(error);else resolve(value);};
  const abort=()=>finish(cancelled());
  try{
   worker=new Worker(new URL('./asset-worker.mjs',import.meta.url),{type:'module'});
   worker.onmessage=event=>{const message=event.data;if(message?.kind==='error'){finish(Error(String(message.message??'Asset worker failed').slice(0,512)));return;}const output=message?.output;if(message?.kind!=='result'||!output||typeof output.value!=='object'||output.value===null||output.byteLength!==bytes.byteLength||!/^[a-f0-9]{64}$/.test(output.sha256)){finish(Error('Invalid local asset worker result'));return;}finish(null,{...output,execution:'LOCAL_WORKER'});};
   worker.onerror=()=>finish(Error('Local asset worker unavailable'));
   worker.onmessageerror=()=>finish(Error('Local asset worker result could not be decoded'));
   signal?.addEventListener('abort',abort,{once:true});if(signal?.aborted){abort();return;}
   timer=setTimeout(()=>finish(Error('Local asset processing timed out')),60000);
   const transferable=bytes.slice();worker.postMessage({bytes:transferable,describeOnly},[transferable.buffer]);
  }catch(e){finish(e);}
 });
}
