// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* Explicit local fixture verification. Uses existing Playwright test tooling. */
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {mkdtemp,readFile,rm,writeFile,mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {execFileSync} from 'node:child_process';
import {createHash,X509Certificate} from 'node:crypto';
import {createServer} from 'node:net';
import {createProject,serializeProject} from '../lab/project.mjs';
import {newDraft,changeDraft} from '../requirements/draft-model.mjs';
import {openProjectStore} from '../services/storage.mjs';
import {provisionCollaborationProject,startConfiguredCollaboration} from '../cli/collaboration.mjs';
const root=await mkdtemp(join(tmpdir(),'studio-collaboration-browser-'));
let host,browser;const errors=[],checks=[];
const check=name=>{checks.push(name);console.log('PASS '+name);};
const hash=text=>createHash('sha256').update(text).digest('hex');
async function port(){const s=createServer();await new Promise((ok,no)=>{s.once('error',no);s.listen(0,'127.0.0.1',ok);});const p=s.address().port;await new Promise(ok=>s.close(ok));return p;}
try{
 const keyFile=join(root,'key.pem'),certFile=join(root,'cert.pem');
 execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-days','1','-subj','/CN=127.0.0.1',
  '-addext','subjectAltName=IP:127.0.0.1','-keyout',keyFile,'-out',certFile],{stdio:'ignore'});
 const cert=await readFile(certFile),pin=createHash('sha256').update(new X509Certificate(cert).publicKey.export({type:'spki',format:'der'})).digest('base64');
 const directory=join(root,'project');await mkdir(directory);
 const project={id:'alpha',directory,initialMembers:[{subject:'alice',role:'administrator',team:null},{subject:'bob',role:'contributor',team:null}]};
 const store=await openProjectStore(directory);try{await store.save(serializeProject(createProject({name:'Shared',kind:'EV',architecture:'zonal'})),null);}finally{await store.close();}
 await provisionCollaborationProject(project);
 const credentialsFile=join(root,'credentials.json'),tokens={alice:'a'.repeat(64),bob:'b'.repeat(64)};
 await writeFile(credentialsFile,JSON.stringify({version:1,credentials:Object.entries(tokens).map(([subject,token])=>({subject,tokenSha256:hash(token),expiresAt:Date.now()+3600000}))}),{mode:0o600});
 const p=await port(),origin='https://127.0.0.1:'+p;
 host=await startConfiguredCollaboration({version:2,port:p,tls:{origin,bindAddress:'127.0.0.1',keyFile,certFile},projects:[project],credentialsFile});
 browser=await chromium.launch({headless:true,executablePath:process.env.WP08_CHROMIUM||undefined,
  args:['--disable-dev-shm-usage','--ignore-certificate-errors-spki-list='+pin]});
 async function session(subject){
  const context=await browser.newContext({viewport:{width:1440,height:1000},acceptDownloads:true,serviceWorkers:'block'});
  await context.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
  const page=await context.newPage();page.setDefaultTimeout(10000);page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
  await page.goto(origin);assert.equal(await page.locator('#artifactPanel').isVisible(),false);
  await page.locator('#projectId').fill('alpha');await page.locator('#token').fill(tokens[subject]);await page.locator('#connect').click();
  await page.locator('#artifactPanel').waitFor({state:'visible'});assert.equal(await page.locator('#token').inputValue(),'');
  assert.match(await page.locator('#identity').textContent(),new RegExp(subject));return page;
 }
 const a=await session('alice'),b=await session('bob');check('two independent browser contexts; explicit authenticated connect');
 const click=async(page,id)=>page.locator('#'+id).click();
 const fill=async(page,id,value)=>page.locator('#'+id).fill(value);
 const select=async(page,id,value)=>page.locator('#'+id).selectOption(value);
 const status=async(page,pattern)=>page.waitForFunction(pattern=>new RegExp(pattern).test(document.querySelector('#status').textContent),pattern);
 const submit=async(page)=>{await click(page,'sendQueue');await status(page,'operation\\(s\\) confirmed');};
 const refresh=async(page)=>{
  const response=page.waitForResponse(r=>r.url()===origin+'/api/v1/collaboration/workspace'&&r.request().method()==='POST');
  await click(page,'refresh');const value=await (await response).json();
  await page.waitForFunction(sequence=>document.querySelector('#revision').textContent.endsWith('activity sequence '+sequence),value.workflow.sequence);
  await status(page,'refreshed|New engineering activity');
 };
 async function publish(page,id,kind,text){await fill(page,'artifactId',id);await select(page,'artifactKind',kind);await click(page,'newArtifact');
  await page.locator('#artifactFile').setInputFiles({name:id,mimeType:'text/plain',buffer:Buffer.from(text)});await status(page,'Document imported locally');
  await click(page,'queueArtifact');await status(page,'Document queued');await submit(page);}
 await publish(a,'main.c','source','/* shared source version 1 */');
 await refresh(b);await select(b,'sharedArtifact','main.c');await click(b,'loadArtifact');await status(b,'Shared version loaded');
 assert.equal(await b.locator('#artifactText').inputValue(),'/* shared source version 1 */');check('source import, explicit publication and independent client retrieval');
 await select(a,'sharedArtifact','main.c');await click(a,'loadArtifact');await status(a,'Shared version loaded');
 await fill(a,'artifactText','/* version 2 */');await click(a,'compareArtifact');assert.match(await a.locator('#artifactDiff').textContent(),/version 2/);
 await fill(b,'artifactText','/* offline candidate */');await click(b,'queueArtifact');await status(b,'Document queued');
 await click(a,'queueArtifact');await status(a,'Document queued');await submit(a);
 await click(b,'sendQueue');await status(b,'Conflict');assert.match(await b.locator('#queueSummary').textContent(),/artifact-publish/);
 await click(b,'clearQueue');await status(b,'Outbox discarded');await click(b,'compareArtifact');assert.match(await b.locator('#artifactDiff').textContent(),/version 2/);
 await click(b,'adoptArtifact');await status(b,'Document base explicitly updated');await click(b,'queueArtifact');await status(b,'Document queued');await submit(b);
 await refresh(a);await select(a,'sharedArtifact','main.c');await select(a,'artifactHistory','1');await click(a,'compareArtifactHistory');
 assert.match(await a.locator('#artifactDiff').textContent(),/offline candidate/);
 const sourceDownload=a.waitForEvent('download');await click(a,'downloadArtifact');const downloaded=await sourceDownload;
 assert.equal(await readFile(await downloaded.path(),'utf8'),'/* offline candidate */');check('source history, stale offline conflict, explicit rebase and download');
 const draft=changeDraft(newDraft(),{type:'add',record:{id:'PRQ-001',kind:'software',statement:'Review declared behavior',acceptance:'Document review',parent:null,links:[]}});
 await publish(a,'requirements.json','requirements',JSON.stringify(draft));await refresh(b);
 async function action(page,type,fields){await select(page,'action',type);for(const [id,value] of Object.entries(fields)){
  const el=page.locator('#field-'+id);if(await el.evaluate(e=>e.tagName)==='SELECT')await el.selectOption(value);else await el.fill(value);}
  await click(page,'queueEvent');await status(page,'Workflow action queued');await submit(page);}
 const target={targetKind:'requirement',targetId:'PRQ-001',artifactId:'requirements.json'};
 await action(b,'comment',{...target,text:'Independent requirement discussion'});
 await action(b,'propose',{proposalId:'P1',...target,summary:'Review requirement',proposedText:'Candidate engineering change'});
 await action(b,'request-review',{proposalId:'P1',reviewer:'alice'});await refresh(a);
 await action(a,'review',{proposalId:'P1',decision:'APPROVED',reason:'Engineering assessment only'});
 assert.match(await a.locator('#workflowState').textContent(),/VERSION_BOUND/);assert.match(await a.locator('#workflowState').textContent(),/NOT SAFETY CERTIFICATION/);
 await action(a,'comment',{targetKind:'component',targetId:'ecu-0',artifactId:'',text:'Component annotation'});
 check('validated native requirement draft, bound discussion, independent review and component annotation');
 await refresh(b);await select(b,'presenceKind','requirement');await fill(b,'presenceId','PRQ-001');await fill(b,'presenceArtifact','requirements.json');
 await click(b,'publishPresence');await b.waitForFunction(()=>document.querySelector('#presenceState').textContent.includes('PRQ-001'));
 await click(a,'readPresence');await a.waitForFunction(()=>document.querySelector('#presenceState').textContent.includes('bob'));
 await click(b,'clearPresence');await b.waitForFunction(()=>document.querySelector('#presenceState').textContent==='[]');
 await action(a,'assign',{taskId:'T1',assignee:'bob',...target,summary:'Check requirement'});await refresh(b);
 await action(b,'task-state',{taskId:'T1',state:'DONE'});await refresh(a);
 await action(a,'snapshot',{snapshotId:'S1',label:'Project snapshot'});await select(a,'snapshot','S1');await click(a,'compareSnapshot');
 assert.match(await a.locator('#sourceDiff').textContent(),/architecture/);check('bound shared selection, tasks and configuration snapshot comparison');
 const pkg=a.waitForEvent('download');await click(a,'exportProject');const json=JSON.parse(await readFile(await (await pkg).path(),'utf8'));
 assert.equal(json.projectId,'alpha');assert.equal(json.metadata.events.filter(e=>e.type==='artifact-publish').length,4);
 await action(a,'membership',{subject:'bob',role:'REVOKE',team:''});await click(b,'refresh');await b.locator('#artifactPanel').waitFor({state:'hidden'});
 assert.equal(await b.locator('#artifactText').inputValue(),'');assert.equal(await b.locator('#token').inputValue(),'');
 assert.deepEqual(errors,[]);check('portable export, revoked access, cleared document data and zero page errors');
 console.log(JSON.stringify({checks,passed:checks.length,errors,browser:browser.version()}));
}finally{await browser?.close();await host?.close();await rm(root,{recursive:true,force:true});}
