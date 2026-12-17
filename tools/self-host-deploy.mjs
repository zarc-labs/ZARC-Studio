/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// Optional self-hosted deployment of a verified source distribution (PKG-020).
//
// Grounded in the existing offline-install evidence pattern
// (tools/verify-offline-install.sh): every deployed byte is verified against
// the deterministic distribution manifest and SHA256SUMS BEFORE the layout is
// materialised, the deployment records stage/exit-code evidence files, and a
// post-deployment verification pass re-checks every deployed file digest.
// There is no daemon, service registration, network fetch or platform claim:
// this materialises a verified static layout an operator can serve themselves.
import {createHash} from 'node:crypto';
import {existsSync,mkdirSync,readdirSync,readFileSync,writeFileSync,rmSync,statSync} from 'node:fs';
import {join,resolve,basename} from 'node:path';
import {pathToFileURL} from 'node:url';
import {parseArgs} from 'node:util';
import {normalizeEntryPath,readZip,verifyDistribution} from './w3-delivery-package.mjs';

const check=(ok,message)=>{if(!ok)throw Error(message);};
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const RECEIPT_SCHEMA='zarc-studio.self-host-deployment/1';

function latestDistribution(distDir){
 check(existsSync(distDir),'Distribution directory does not exist');
 const archives=readdirSync(distDir).filter(name=>name.endsWith('-source.zip')).sort();
 check(archives.length,'No source distribution found in the given directory');
 return archives.at(-1).slice(0,-'.zip'.length);
}

export function deployDistribution({distDir,deployRoot}){
 const dist=resolve(distDir),target=resolve(deployRoot);
 check(!existsSync(target)||!readdirSync(target).length,'Deployment root already exists and is not empty; refusing to overwrite an existing deployment');
 const base=latestDistribution(dist);
 const zip=readFileSync(join(dist,`${base}.zip`));
 const manifestText=readFileSync(join(dist,`${base}.manifest.json`),'utf8');
 const sums=readFileSync(join(dist,`${base}.SHA256SUMS.txt`),'utf8');
 // Verify before materialising anything.
 const verified=verifyDistribution({zip,manifestText});
 check(sums.split('\n').includes(`${verified.archiveSha256}  ${base}.zip`),'SHA256SUMS does not cover the archive');
 const manifest=JSON.parse(manifestText);
 const app=join(target,'app'),evidence=join(target,'evidence');
 mkdirSync(app,{recursive:true});
 mkdirSync(evidence,{recursive:true});
 const stage='extract';
 try{
  for(const entry of readZip(zip)){
   const rel=normalizeEntryPath(entry.path);
   const destination=join(app,rel);
   mkdirSync(join(app,...rel.split('/').slice(0,-1)),{recursive:true});
   writeFileSync(destination,entry.bytes);
  }
 }catch(error){rmSync(target,{recursive:true,force:true});throw error;}
 // Post-deployment verification: every deployed file must match the manifest.
 const byPath=new Map(manifest.files.map(record=>[record.path,record]));
 const deployed=[];
 const walk=rel=>{
  for(const name of readdirSync(join(app,rel)).sort()){
   const entry=rel?rel+'/'+name:name;
   if(statSync(join(app,entry)).isDirectory()){walk(entry);continue;}
   const bytes=readFileSync(join(app,entry));
   const record=byPath.get(entry);
   check(record&&record.sha256===sha(bytes)&&record.bytes===bytes.length,'Deployed file differs from the verified manifest: '+entry);
   deployed.push(entry);
  }
 };
 walk('');
 check(deployed.length===manifest.fileCount,'Deployed file count differs from the manifest');
 const receipt={schema:RECEIPT_SCHEMA,status:'DEPLOYED_VERIFIED',base,revision:manifest.revision,version:manifest.version,
  fileCount:deployed.length,archiveSha256:verified.archiveSha256,treeSha256:manifest.treeSha256,
  signing:manifest.signing,qualification:manifest.qualification,
  note:'Static verified layout only; no service registration, no platform or product acceptance claim.'};
 writeFileSync(join(evidence,'deployment-receipt.json'),JSON.stringify(receipt,null,2)+'\n');
 writeFileSync(join(evidence,'deployment-manifest.json'),manifestText);
 writeFileSync(join(evidence,'stage.txt'),'complete\n');
 writeFileSync(join(evidence,'exit-code.txt'),'0\n');
 writeFileSync(join(evidence,'archive-sha256.txt'),`${verified.archiveSha256}  ${base}.zip\n`);
 return receipt;
}

export function verifyDeployment({deployRoot}){
 const target=resolve(deployRoot);
 check(existsSync(join(target,'evidence/deployment-manifest.json')),'Deployment root holds no verified deployment');
 const manifestText=readFileSync(join(target,'evidence/deployment-manifest.json'),'utf8');
 const manifest=JSON.parse(manifestText);
 const app=join(target,'app');
 check(existsSync(app),'Deployment app directory is missing');
 const byPath=new Map(manifest.files.map(record=>[record.path,record]));
 const seen=new Set();
 const walk=rel=>{
  for(const name of readdirSync(join(app,rel)).sort()){
   const entry=rel?rel+'/'+name:name;
   if(statSync(join(app,entry)).isDirectory()){walk(entry);continue;}
   const bytes=readFileSync(join(app,entry));
   const record=byPath.get(entry);
   check(record&&record.sha256===sha(bytes)&&record.bytes===bytes.length,'Deployed file differs from the retained manifest: '+entry);
   seen.add(entry);
  }
 };
 walk('');
 check(seen.size===manifest.fileCount&&seen.size===byPath.size,'Deployed tree differs from the retained manifest coverage');
 return {schema:'zarc-studio.self-host-verification/1',verified:true,fileCount:seen.size,
  revision:manifest.revision,archiveSha256:manifest.archiveSha256,acceptance:'NOT RUN'};
}

if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
 try{
  const [command,...rest]=process.argv.slice(2);
  const values=parseArgs({args:rest,allowPositional:false,options:{dist:{type:'string'},root:{type:'string'}}}).values;
  const run=command==='deploy'?deployDistribution({distDir:values.dist,deployRoot:values.root})
   :command==='verify'?verifyDeployment({deployRoot:values.root})
   :(()=>{throw Error('Usage: deploy --dist DIST_DIR --root DEPLOY_ROOT | verify --root DEPLOY_ROOT');})();
  process.stdout.write(JSON.stringify(run,null,2)+'\n');
 }catch(error){process.stderr.write('Self-hosted deployment refused: '+String(error.message).replace(/[\x00-\x1f\x7f]/g,'?')+'\n');process.exitCode=1;}
}