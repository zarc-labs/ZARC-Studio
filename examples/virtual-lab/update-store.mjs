// SPDX-License-Identifier: Apache-2.0
import {createHash,verify} from 'node:crypto';
import {mkdir,readFile,writeFile,rename,open} from 'node:fs/promises';
import {join,resolve} from 'node:path';

const digest=b=>createHash('sha256').update(b).digest('hex');
const validHash=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);
export function signingBytes(m){
  if(!m||typeof m.version!=='string'||!/^[a-zA-Z0-9._-]{1,80}$/.test(m.version)||
    typeof m.target!=='string'||!/^[a-z][a-z0-9-]{0,63}$/.test(m.target)||
    !validHash(m.sha256)||!Number.isSafeInteger(m.size)||m.size<1)throw Error('INVALID_MANIFEST');
  return Buffer.from(JSON.stringify({version:m.version,target:m.target,sha256:m.sha256,size:m.size}));
}
// Local single-writer staging store. The caller supplies a trusted public key and health probe.
export class UpdateStore{
  constructor(directory,publicKey,target){this.dir=resolve(directory);this.key=publicKey;this.target=target;this.busy=false;}
  async exclusive(fn){
    if(this.busy)throw Error('UPDATE_BUSY');
    this.busy=true;let lock;
    try{
      await mkdir(this.dir,{recursive:true});
      lock=await open(join(this.dir,'.update-lock'),'wx');
      return await fn();
    }finally{
      try{if(lock){await lock.close();const {unlink}=await import('node:fs/promises');await unlink(join(this.dir,'.update-lock'));}}finally{this.busy=false;}
    }
  }
  async state(){
    try{return JSON.parse(await readFile(join(this.dir,'state.json'),'utf8'));}
    catch(e){if(e.code==='ENOENT')return {active:null,previous:null,staged:null};throw e;}
  }
  async save(state){
    const temp=join(this.dir,'state.tmp');
    await writeFile(temp,JSON.stringify(state));await rename(temp,join(this.dir,'state.json'));
  }
  async stage(manifest,bytes,signature){
    return this.exclusive(async()=>{
      const signed=signingBytes(manifest);
      if(manifest.target!==this.target)throw Error('TARGET_MISMATCH');
      if(!Buffer.isBuffer(bytes)||bytes.length!==manifest.size||digest(bytes)!==manifest.sha256)throw Error('DIGEST_MISMATCH');
      if(!verify(null,signed,this.key,signature))throw Error('BAD_SIGNATURE');
      const path=join(this.dir,manifest.sha256+'.image');
      await writeFile(path,bytes);
      const state=await this.state();state.staged={...JSON.parse(signed.toString()),signature:Buffer.from(signature).toString('base64')};
      await this.save(state);return state;
    });
  }
  async verifyImage(m){
    const signed=signingBytes(m);
    if(m.target!==this.target||!verify(null,signed,this.key,Buffer.from(m.signature,'base64')))throw Error('BAD_SIGNATURE');
    const path=join(this.dir,m.sha256+'.image'),bytes=await readFile(path);
    if(bytes.length!==m.size||digest(bytes)!==m.sha256)throw Error('DIGEST_MISMATCH');
    return path;
  }
  async activate(health){
    return this.exclusive(async()=>{
      const state=await this.state(),m=state.staged;
      if(!m)throw Error('NOT_STAGED');
      const signed=signingBytes(m);
      if(m.target!==this.target||!verify(null,signed,this.key,Buffer.from(m.signature,'base64')))throw Error('BAD_SIGNATURE');
      const path=join(this.dir,m.sha256+'.image'),bytes=await readFile(path);
      if(bytes.length!==m.size||digest(bytes)!==m.sha256)throw Error('DIGEST_MISMATCH');
      // Health must test the candidate before the active pointer changes.
      if(await health({manifest:m,path})!==true)throw Error('HEALTH_CHECK_FAILED');
      await this.verifyImage(m);
      const next={active:m,previous:state.active,staged:null};await this.save(next);return next;
    });
  }
  async rollback(){
    return this.exclusive(async()=>{
      const state=await this.state();if(!state.previous)throw Error('NO_PREVIOUS');
      await this.verifyImage(state.previous);
      const next={active:state.previous,previous:state.active,staged:null};await this.save(next);return next;
    });
  }
}
