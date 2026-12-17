// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* Trusted local, one-request asset parser worker. No remote resource loading. */
import {parseAssetAndDigest} from './gltf.mjs';
let used=false;
self.onmessage=async event=>{
 if(used)return;used=true;
 try{
  const {bytes,describeOnly}=event.data??{};
  const output=await parseAssetAndDigest(bytes,{describeOnly});
  self.postMessage({kind:'result',output});
 }catch(e){self.postMessage({kind:'error',message:String(e?.message??e).slice(0,512)});}
};
