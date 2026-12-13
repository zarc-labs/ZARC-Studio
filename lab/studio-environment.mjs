// Pinned local photographic asset; licence is specific to these admitted bytes.
export const bundledStudioEnvironment=Object.freeze({
 "id": "studio-small-03",
 "title": "Studio Small 03",
 "file": "studio_small_03_1k.hdr",
 "source": "https://polyhaven.com/a/studio_small_03",
 "author": "Greg Zaal / Poly Haven",
 "license": "CC0-1.0",
 "licenseSource": "https://polyhaven.com/license",
 "bytes": 1686299,
 "sha256": "30933d55e45f0795daf49f3cbefbe0e5ebcb821ee04fb0a2818c02ffc3938817",
 "width": 1024,
 "height": 512,
 "verification": "Primary publisher asset page credits Greg Zaal and confirms CC0; two independent public mirrors match the exact Git blob. The direct original CDN bytes were unavailable for comparison; attribution uses the primary publisher, not the second mirror's credit."
});
export async function readBundledStudioEnvironment({signal,fetcher=globalThis.fetch,subtle=globalThis.crypto?.subtle}={}){
 const m=bundledStudioEnvironment;
 if(typeof fetcher!=='function'||typeof subtle?.digest!=='function')throw Error('Local HDRI integrity check unavailable');
 const response=await fetcher(new URL('./assets/'+m.file,import.meta.url),{signal,credentials:'same-origin',redirect:'error'});
 if(!response.ok||!response.body)throw Error('Bundled studio HDRI unavailable');
 const expected=response.headers.get('content-length');if(expected!==null&&Number(expected)!==m.bytes)throw Error('Bundled studio HDRI length mismatch');
 const reader=response.body.getReader(),bytes=new Uint8Array(m.bytes);let offset=0;
 try{while(true){if(signal?.aborted)throw new DOMException('HDRI cancelled','AbortError');const {value,done}=await reader.read();if(done)break;if(offset+value.length>bytes.length)throw Error('Bundled studio HDRI exceeds pinned length');bytes.set(value,offset);offset+=value.length;}}finally{if(offset!==bytes.length)await reader.cancel().catch(()=>{});reader.releaseLock();}
 if(offset!==m.bytes)throw Error('Bundled studio HDRI length mismatch');
 const digest=Array.from(new Uint8Array(await subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
 if(signal?.aborted)throw new DOMException('HDRI cancelled','AbortError');
 if(digest!==m.sha256)throw Error('Bundled studio HDRI digest mismatch');
 return {bytes,metadata:{...m}};
}
