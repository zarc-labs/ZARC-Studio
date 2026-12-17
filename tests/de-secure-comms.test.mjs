/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* S48-10: the secure-communication surface is enforced, not just documented.
   Verifies against the real transport in services/collaboration-http.mjs:
   TLS 1.3-only handshakes, HSTS on every TLS response, credential
   revocation over the live transport, bounded request bodies, and the
   loopback-only non-browser construction of the plain local server. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {spawnSync} from 'node:child_process';
import {createServer as reserve} from 'node:net';
import {request as httpRequest} from 'node:http';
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
  const server=reserve();
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
  const port=server.address().port;
  await new Promise(resolve=>server.close(resolve));
  return port;
}
function tlsClient(origin,token,cert,agentOptions={}){
  const agent=new Agent({ca:cert,keepAlive:true,...agentOptions});
  return {close:()=>agent.destroy(),call(path,body=null,headers={}){
    return new Promise((resolve,reject)=>{
      const data=body===null?null:JSON.stringify(body);
      const req=request(origin+path,{agent,method:data===null?'GET':'POST',headers:{
        ...(token?{Authorization:'Bearer '+token}:{}),
        ...(data===null?{}:{'Content-Type':'application/json','Content-Length':Buffer.byteLength(data)}),...headers
      }},res=>{
        const chunks=[];res.on('data',x=>chunks.push(x));res.on('end',()=>{
          resolve({status:res.statusCode,text:Buffer.concat(chunks).toString(),headers:res.headers});
        });res.on('error',reject);
      });req.on('error',reject);req.end(data??undefined);
    });
  }};
}
function localClient(origin,token,headers={}){
  const body=JSON.stringify({projectId:'alpha'});
  return new Promise((resolve,reject)=>{
    const req=httpRequest(origin+'/api/v1/collaboration/read',{method:'POST',headers:{
      'Content-Type':'application/json','Content-Length':Buffer.byteLength(body),
      'Authorization':'Bearer '+token,...headers}},res=>{
      const chunks=[];res.on('data',x=>chunks.push(x));res.on('end',()=>{
        resolve({status:res.statusCode,text:Buffer.concat(chunks).toString()});
      });res.on('error',reject);
    });req.on('error',reject);req.end(body);
  });
}

test('the TLS collaboration transport enforces TLS 1.3, HSTS, bounded bodies and credential revocation',async t=>{
  if(spawnSync('openssl',['version']).status!==0){t.skip('OpenSSL unavailable for ephemeral TLS test certificate');return;}
  const root=await mkdtemp(join(tmpdir(),'studio-secure-comms-'));
  let store,metadataStore,host;const clients=[];
  try{
    const keyFile=join(root,'test-key.pem'),certFile=join(root,'test-cert.pem');
    const generated=spawnSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-days','1',
      '-subj','/CN=127.0.0.1','-addext','subjectAltName=IP:127.0.0.1','-keyout',keyFile,'-out',certFile],{encoding:'utf8'});
    assert.equal(generated.status,0,generated.stderr);
    const key=await readFile(keyFile),cert=await readFile(certFile);
    store=await openProjectStore(root);metadataStore=await openCollaborationMetadataStore(root);
    await store.save(config('Shared'),null);
    const members=[{subject:'a',role:'administrator',team:null}];
    await metadataStore.save(serializeCollaborationMetadata(newCollaborationMetadata('alpha',members)),null);
    const token='a'.repeat(64);
    const auth=createConfiguredAuthenticator({credentials:[{subject:'a',tokenSha256:hash(token),expiresAt:1000}],now:()=>100});
    const service=createCollaborationService({enabled:true,authenticate:auth.authenticate,now:()=>100,projects:[{id:'alpha',store,metadataStore,members}]});
    const port=await freePort(),origin='https://127.0.0.1:'+port;
    host=await createCollaborationHttpServer({enabled:true,service,port,tls:{key,cert,origin,bindAddress:'127.0.0.1'}});
    const a=tlsClient(origin,token,cert);clients.push(a);
    const api='/api/v1/collaboration/',p={projectId:'alpha'};

    // TLS 1.3 is the minimum version: an older handshake must fail outright.
    const legacy=tlsClient(origin,token,cert,{maxVersion:'TLSv1.2'});clients.push(legacy);
    await assert.rejects(legacy.call(api+'read',p),/protocol|EPROTO|unsupported|alert/i);
    const tls13=await a.call(api+'read',p);
    assert.equal(tls13.status,200);

    // Every TLS response pins the HTTPS upgrade.
    assert.equal(tls13.headers['strict-transport-security'],'max-age=31536000');
    const anonymous=tlsClient(origin,null,cert);clients.push(anonymous);
    const page=await anonymous.call('/');
    assert.equal(page.status,200);
    assert.equal(page.headers['strict-transport-security'],'max-age=31536000');

    // Bodies beyond the documented bound are refused before any service call.
    const oversized={...p,operationId:'big',expectedSequence:0,expectedSha256:'0'.repeat(64),text:'x'.repeat(5_000_000)};
    assert.equal((await a.call(api+'commit-audited',oversized)).status,400);

    // A revoked credential loses access immediately over the live transport.
    assert.equal((await a.call(api+'read',p)).status,200);
    auth.revoke(hash(token));
    assert.equal((await a.call(api+'read',p)).status,403);
  }finally{
    for(const c of clients)c.close();await host?.close().catch(()=>{});
    await metadataStore?.close().catch(()=>{});await store?.close().catch(()=>{});await rm(root,{recursive:true,force:true});
  }
});

test('the plain local collaboration transport stays loopback-only and non-browser by construction',async()=>{
  const root=await mkdtemp(join(tmpdir(),'studio-secure-comms-local-'));
  let store,metadataStore,host;
  try{
    store=await openProjectStore(root);metadataStore=await openCollaborationMetadataStore(root);
    await store.save(config('Shared'),null);
    const members=[{subject:'a',role:'administrator',team:null}];
    await metadataStore.save(serializeCollaborationMetadata(newCollaborationMetadata('alpha',members)),null);
    const token='b'.repeat(64);
    const auth=createConfiguredAuthenticator({credentials:[{subject:'a',tokenSha256:hash(token),expiresAt:1000}],now:()=>100});
    const service=createCollaborationService({enabled:true,authenticate:auth.authenticate,now:()=>100,projects:[{id:'alpha',store,metadataStore,members}]});
    const port=await freePort();
    host=await createCollaborationHttpServer({enabled:true,service,port,tls:null});
    assert.equal(host.origin,'http://127.0.0.1:'+port);
    // A browser-style request (Origin or Sec-Fetch-Site present) is refused.
    assert.equal((await localClient(host.origin,token,{Origin:'null'})).status,403);
    assert.equal((await localClient(host.origin,token,{'Sec-Fetch-Site':'same-origin'})).status,403);
    // A non-browser local client with the credential still reaches the service.
    assert.equal((await localClient(host.origin,token,{})).status,200);
  }finally{
    await host?.close().catch(()=>{});
    await metadataStore?.close().catch(()=>{});await store?.close().catch(()=>{});await rm(root,{recursive:true,force:true});
  }
});