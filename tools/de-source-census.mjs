/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* S02-06: cross-repository source census. Walks every Git repository under a
   root directory and counts files and lines per language, including Python,
   HTML and CSS which sit outside the Studio production-module catalog scope.
   Vendored trees (node_modules), Git internals and build output are excluded.
   Read-only; writes one JSON census snapshot. */
import {readdirSync,readFileSync,statSync,mkdirSync,writeFileSync} from 'node:fs';
import {join,resolve,extname} from 'node:path';
import {spawnSync} from 'node:child_process';

const LANGUAGES={
 '.mjs':'javascript','.js':'javascript','.cjs':'javascript','.jsx':'javascript',
 '.py':'python','.html':'html','.htm':'html','.css':'css','.json':'json',
 '.md':'markdown','.csv':'csv','.yml':'yaml','.yaml':'yaml','.ts':'typescript','.tsx':'typescript',
 '.sh':'shell','.ps1':'powershell','.xml':'xml','.dbc':'dbc','.fmu':'fmu-archive','.usd':'usd','.usda':'usd',
};
const SKIP_DIRS=new Set(['node_modules','.git','build','dist','__pycache__','.ci-gates','evidence']);
const MAX_FILE=2_000_000;

export function censusRepository(root){
 const per={};
 let files=0,lines=0,skipped=0;
 const walk=dir=>{
  for(const entry of readdirSync(dir,{withFileTypes:true})){
   if(entry.name.startsWith('.')&&entry.name!=='.github')continue;
   const path=join(dir,entry.name);
   if(entry.isDirectory()){if(!SKIP_DIRS.has(entry.name))walk(path);continue}
   if(!entry.isFile())continue;
   const ext=extname(entry.name).toLowerCase();
   const lang=LANGUAGES[ext];
   if(!lang){skipped++;continue}
   let st;try{st=statSync(path)}catch{skipped++;continue}
   if(st.size>MAX_FILE){skipped++;continue}
   let text;try{text=readFileSync(path,'utf8')}catch{skipped++;continue}
   const count=text.split('\n').length-(text.endsWith('\n')?1:0);
   const bucket=per[lang]??={files:0,lines:0};
   bucket.files++;bucket.lines+=count;files++;lines+=count;
  }
 };
 walk(root);
 return {repository:root.split(/[\\/]/).pop(),files,lines,unclassifiedFiles:skipped,languages:per};
}

function gitRepos(root){
 const out=[];
 for(const entry of readdirSync(root,{withFileTypes:true})){
  const dir=join(root,entry.name);
  let isRepo=false;
  try{isRepo=statSync(join(dir,'.git')).isFile()||statSync(join(dir,'.git')).isDirectory()}catch{continue}
  out.push(dir);
 }
 return out.sort();
}

function main(){
 const root=resolve(process.argv[2]??'C:/workspace');
 const out=process.argv[3]?resolve(process.argv[3]):null;
 const repos=gitRepos(root).map(dir=>{
  const head=spawnSync('git',['-C',dir,'rev-parse','HEAD'],{encoding:'utf8'});
  return {...censusRepository(dir),head:head.status===0?head.stdout.trim():null};
 });
 const totals={};
 for(const r of repos)for(const [lang,c] of Object.entries(r.languages)){
  const b=totals[lang]??={files:0,lines:0};b.files+=c.files;b.lines+=c.lines;
 }
 const census={schema:1,generated:new Date().toISOString(),generator:'tools/de-source-census.mjs',root:root.replaceAll('\\','/'),
  exclusions:[...SKIP_DIRS],repositories:repos,totals:Object.fromEntries(Object.entries(totals).sort())};
 const text=JSON.stringify(census,null,2)+'\n';
 if(out){mkdirSync(join(out,'..'),{recursive:true});writeFileSync(out,text);console.log(`censused ${repos.length} repositories -> ${out}`);}
 else process.stdout.write(text);
}

if(process.argv[1]&&resolve(process.argv[1]).endsWith('de-source-census.mjs'))main();