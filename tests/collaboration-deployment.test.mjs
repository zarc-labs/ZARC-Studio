// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,readFile,writeFile,rename,rm,chmod} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {spawnSync} from 'node:child_process';
import {createServer as reserve} from 'node:net';
import {request,Agent} from 'node:https';
import {createHash} from 'node:crypto';
import {createProject,serializeProject} from '../lab/project.mjs';
import {openProjectStore} from '../services/storage.mjs';
import {provisionCollaborationProject,readCollaborationConfig,startConfiguredCollaboration} from '../cli/collaboration.mjs';

const hash=text=>createHash('sha256').update(text,'utf8').digest('hex');
const project=name=>serializeProject(createProject({name,kind:'EV',architecture:'zonal'}));
const member=(subject,role)=>({subject,role,team:null});
async function freePort(){
 const listener=reserve();
 await new Promise((resolve,reject)=>{listener.once('error',reject);listener.listen(0,'127.0.0.1',resolve);});
 const port=listener.address().port;
 await new Promise(resolve=>listener.close(resolve));return port;
}
function makeClient(origin,token,cert){
 const agent=new Agent({ca:cert,keepAlive:true});
 return {close:()=>agent.destroy(),call(action,body){
  const text=JSON.stringify(body);
  return new Promise((resolve,reject)=>{
   const req=request(origin+'/api/v1/collaboration/'+action,{agent,method:'POST',
    headers:{Authorization:'Bearer '+token,'Content-Type':'application/json','Content-Length':Buffer.byteLength(text)}},res=>{
    const chunks=[];res.on('data',x=>chunks.push(x));res.on('error',reject);
    res.on('end',()=>{try{resolve({status:res.statusCode,value:JSON.parse(Buffer.concat(chunks).toString())});}catch(error){reject(error);}});
   });
   req.on('error',reject);req.end(text);
  });
 }};
}
async function replaceRegistry(path,credentials){
 const next=path+'.next';
 await writeFile(next,JSON.stringify({version:1,credentials}),{mode:0o600,flag:'wx'});
 await rename(next,path);
}
test('configured TLS deployment: two real clients, anchored CAS, offline conflict, live rotation, revocation and restart',async t=>{
 if(spawnSync('openssl',['version']).status!==0){t.skip('OpenSSL unavailable for ephemeral TLS certificate');return;}
 const root=await mkdtemp(join(tmpdir(),'studio-collaboration-deploy-'));
 const clients=[];let host;
 try{
  const keyFile=join(root,'tls-key.pem'),certFile=join(root,'tls-cert.pem');
  const generated=spawnSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-days','1',
   '-subj','/CN=127.0.0.1','-addext','subjectAltName=IP:127.0.0.1','-keyout',keyFile,'-out',certFile],{encoding:'utf8'});
  assert.equal(generated.status,0,generated.stderr);
  if(process.platform!=='win32')await chmod(keyFile,0o600);
  const cert=await readFile(certFile),port=await freePort(),origin='https://127.0.0.1:'+port;
  const projects=[
   {id:'alpha',directory:join(root,'alpha'),initialMembers:[member('alice','administrator'),member('bob','contributor')]},
   {id:'beta',directory:join(root,'beta'),initialMembers:[member('bob','administrator')]}
  ];
  for(const item of projects){
   await mkdir(item.directory);
   const store=await openProjectStore(item.directory);
   try{await store.save(project(item.id),null);}finally{await store.close();}
   await provisionCollaborationProject(item);
  }
  const credentialsFile=join(root,'credentials.json'),configFile=join(root,'config.json');
  const tokenA='a'.repeat(64),tokenB='b'.repeat(64),rotated='c'.repeat(64);
  const record=(subject,token)=>({subject,tokenSha256:hash(token),expiresAt:Date.now()+3600000});
  await replaceRegistry(credentialsFile,[record('alice',tokenA),record('bob',tokenB)]);
  await writeFile(configFile,JSON.stringify({version:2,port,tls:{origin,bindAddress:'127.0.0.1',keyFile,certFile},
   projects,credentialsFile}),{mode:0o600,flag:'wx'});
  const config=await readCollaborationConfig(configFile);
  host=await startConfiguredCollaboration(config);
  const openClient=token=>{const c=makeClient(origin,token,cert);clients.push(c);return c;};
  const a=openClient(tokenA),b=openClient(tokenB),alpha={projectId:'alpha'},beta={projectId:'beta'};
  const ar=await a.call('workspace',alpha),br=await b.call('workspace',alpha);
  assert.equal(ar.status,200);assert.equal(br.status,200);
  assert.equal(ar.value.workflow.subject,'alice');assert.equal(br.value.workflow.subject,'bob');
  assert.equal(ar.value.workflow.revisionBinding,'ANCHORED');
  assert.equal(ar.value.snapshot.sha256,ar.value.workflow.currentRevision);
  assert.equal(ar.value.snapshot.sha256,br.value.snapshot.sha256);
  assert.equal((await a.call('workspace',beta)).status,403);
  const base=ar.value.snapshot.sha256;
  const edit=(operationId,name,expectedSequence=0,expectedSha256=base)=>({...alpha,operationId,expectedSequence,expectedSha256,text:project(name)});
  const pair=await Promise.all([a.call('commit-audited',edit('a1','A')),b.call('commit-audited',edit('b1','B'))]);
  assert.deepEqual(pair.map(x=>x.status).sort(),[200,409]);
  b.close();
  assert.equal((await b.call('commit-audited',edit('offline','Offline'))).status,409);
  const latest=(await b.call('workspace',alpha)).value;
  const retry=edit('resolved','Manually resolved',latest.workflow.sequence,latest.snapshot.sha256);
  assert.equal((await b.call('commit-audited',retry)).value.receipt.state,'COMMITTED');
  assert.equal((await b.call('commit-audited',retry)).value.repeated,true);
  assert.equal((await a.call('workspace',alpha)).value.snapshot.project.name,'Manually resolved');
  await replaceRegistry(credentialsFile,[record('alice',tokenA)]);
  assert.equal((await b.call('workspace',alpha)).status,403);
  assert.equal((await b.call('workspace',beta)).status,403);
  await replaceRegistry(credentialsFile,[record('alice',tokenA),record('bob',rotated)]);
  const fresh=openClient(rotated);
  assert.equal((await fresh.call('workspace',alpha)).status,200);
  assert.equal((await fresh.call('workspace',beta)).status,200);
  const sequence=(await a.call('workspace',alpha)).value.workflow.sequence;
  assert.equal((await a.call('event',{...alpha,request:{operationId:'revoke',expectedSequence:sequence,type:'membership',
   payload:{subject:'bob',role:null,team:null}}})).status,200);
  assert.equal((await fresh.call('workspace',alpha)).status,403);
  assert.equal((await fresh.call('workspace',beta)).value.snapshot.project.name,'beta');
  for(const c of clients)c.close();
  await host.close();host=null;
  host=await startConfiguredCollaboration(await readCollaborationConfig(configFile));
  const nextA=openClient(tokenA),nextB=openClient(rotated);
  assert.equal((await nextB.call('workspace',alpha)).status,403);
  assert.equal((await nextB.call('workspace',beta)).status,200);
  assert.equal((await nextA.call('workspace',alpha)).value.workflow.sequence,sequence+1);
 }finally{
  for(const c of clients)c.close();
  await host?.close().catch(()=>{});
  await rm(root,{recursive:true,force:true});
 }
});
