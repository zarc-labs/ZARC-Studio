// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {spawnSync} from 'node:child_process';
import {createServer as reserve} from 'node:net';
import {request,Agent} from 'node:https';
import {createHash} from 'node:crypto';
import {createProject,serializeProject} from '../lab/project.mjs';
import {openProjectStore,openCollaborationMetadataStore} from '../services/storage.mjs';
import {newCollaborationMetadata,serializeCollaborationMetadata} from '../services/collaboration-metadata.mjs';
import {createCollaborationService} from '../services/collaboration.mjs';
import {createConfiguredAuthenticator,createCollaborationHttpServer} from '../services/collaboration-http.mjs';

const hash=text=>createHash('sha256').update(text).digest('hex');
const config=name=>serializeProject(createProject({name,kind:'EV',architecture:'zonal'}));
async function freePort(){
 const server=reserve();await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
 const port=server.address().port;await new Promise(resolve=>server.close(resolve));return port;
}
function client(origin,token,cert){
 const agent=new Agent({ca:cert,keepAlive:true});
 return {close:()=>agent.destroy(),call(path,body=null,headers={}){
  return new Promise((resolve,reject)=>{
   const data=body===null?null:JSON.stringify(body);
   const req=request(origin+path,{agent,method:data===null?'GET':'POST',headers:{
    ...(token?{Authorization:'Bearer '+token}:{}),
    ...(data===null?{}:{'Content-Type':'application/json','Content-Length':Buffer.byteLength(data)}),...headers
   }},res=>{
    const chunks=[];res.on('data',x=>chunks.push(x));res.on('end',()=>{
     const text=Buffer.concat(chunks).toString();resolve({status:res.statusCode,text,headers:res.headers});
    });res.on('error',reject);
   });req.on('error',reject);req.end(data??undefined);
  });
 }};
}
test('independent verified TLS clients contend for an audited project revision and cannot cross the authority boundary',async t=>{
 if(spawnSync('openssl',['version']).status!==0){t.skip('OpenSSL unavailable for ephemeral TLS test certificate');return;}
 const root=await mkdtemp(join(tmpdir(),'studio-collaboration-tls-'));
 let store,metadataStore,host;const clients=[];
 try{
  const keyFile=join(root,'test-key.pem'),certFile=join(root,'test-cert.pem');
  const generated=spawnSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-days','1',
   '-subj','/CN=127.0.0.1','-addext','subjectAltName=IP:127.0.0.1','-keyout',keyFile,'-out',certFile],{encoding:'utf8'});
  assert.equal(generated.status,0,generated.stderr);
  const key=await readFile(keyFile),cert=await readFile(certFile);
  store=await openProjectStore(root);metadataStore=await openCollaborationMetadataStore(root);
  const initial=await store.save(config('Shared'),null);
  const members=[{subject:'a',role:'administrator',team:null},{subject:'b',role:'contributor',team:null}];
  await metadataStore.save(serializeCollaborationMetadata(newCollaborationMetadata('alpha',members)),null);
  const tokens={a:'a'.repeat(64),b:'b'.repeat(64)};
  const auth=createConfiguredAuthenticator({credentials:Object.entries(tokens).map(([subject,token])=>({subject,tokenSha256:hash(token),expiresAt:1000})),now:()=>100});
  const service=createCollaborationService({enabled:true,authenticate:auth.authenticate,now:()=>100,projects:[{id:'alpha',store,metadataStore,members}]});
  const port=await freePort(),origin='https://127.0.0.1:'+port;
  host=await createCollaborationHttpServer({enabled:true,service,port,tls:{key,cert,origin,bindAddress:'127.0.0.1'}});
  const a=client(origin,tokens.a,cert),b=client(origin,tokens.b,cert),anonymous=client(origin,null,cert);clients.push(a,b,anonymous);
  const api='/api/v1/collaboration/',p={projectId:'alpha'};
  const page=await anonymous.call('/');
  assert.equal(page.status,200);assert.match(page.text,/Engineering collaboration/);
  assert.match(page.headers['content-security-policy'],/frame-ancestors 'none'/);
  for(const path of ['/collaboration.mjs','/client.mjs','/collaboration.css','/lab/project.mjs','/lab/domain.mjs','/lab/architecture-model.mjs','/core/source-workbench.mjs'])
   assert.equal((await anonymous.call(path)).status,200,path);
  assert.equal((await anonymous.call(api+'read',p)).status,401);
  assert.equal((await a.call(api+'read',p,{Origin:'https://elsewhere.test','Sec-Fetch-Site':'cross-site'})).status,403);
  const same={'Origin':origin,'Sec-Fetch-Site':'same-origin'};
  assert.equal((await a.call(api+'read',p,same)).status,200);
  assert.equal((await b.call(api+'read',{projectId:'other'})).status,403);
  assert.equal((await a.call('/api/v1/invoke',p)).status,404);
  const payload=(operationId,name)=>({...p,operationId,expectedSequence:0,expectedSha256:initial.sha256,text:config(name)});
  const results=await Promise.all([a.call(api+'commit-audited',payload('a1','First'),same),b.call(api+'commit-audited',payload('b1','Second'))]);
  assert.deepEqual(results.map(x=>x.status).sort(),[200,409]);
  const receipt=JSON.parse(results.find(x=>x.status===200).text).receipt;
  assert.equal(receipt.state,'COMMITTED');assert.equal((await store.read()).sha256,receipt.targetSha256);
  const workflow=JSON.parse((await a.call(api+'workflow',p)).text);
  assert.equal(workflow.sequence,2);
  assert.equal((await a.call(api+'event',{...p,request:{operationId:'revocation',expectedSequence:2,type:'membership',payload:{subject:'b',role:null,team:null}}})).status,200);
  assert.equal((await b.call(api+'workflow',p)).status,403);
 }finally{
  for(const c of clients)c.close();await host?.close().catch(()=>{});
  await metadataStore?.close().catch(()=>{});await store?.close().catch(()=>{});await rm(root,{recursive:true,force:true});
 }
});
