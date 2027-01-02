// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2027 ZARC Labs
// Mirror only informative example texts from the frozen source, with exact byte
// identities and context dependencies. This is not a second schema authority.
import {readFileSync,readdirSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {resolve,join} from 'node:path';
import {createHash} from 'node:crypto';
import {OAIF_RELEASE} from '../core/oaif-values.mjs';
if(!process.argv[2])throw new Error('Provide the frozen OAIF checkout path.');
const root=resolve(process.argv[2]),git=args=>execFileSync('git',['-C',root,...args],{encoding:'utf8'}).trim();
if(git(['rev-parse','HEAD'])!==OAIF_RELEASE.commit||git(['rev-parse','HEAD^{tree}'])!==OAIF_RELEASE.tree||git(['status','--porcelain']))throw new Error('Exact clean pinned OAIF checkout required.');
const release=JSON.parse(readFileSync(join(root,'release.json'),'utf8'));
const names=readdirSync(join(root,'contract')).filter(s=>s.endsWith('.example.json')).sort();
if(names.length!==12||names.some(name=>release.artifacts['contract/'+name]!=='informative'))throw new Error('Unexpected informative example inventory.');
const templates=Object.fromEntries(names.map(name=>{
 const raw=readFileSync(join(root,'contract',name)),text=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(raw);
 return [name,{source:'contract/'+name,sha256:createHash('sha256').update(raw).digest('hex'),text,library:['composition','interaction','representations'].some(kind=>name===kind+'.example.json')?'semantic-library.example.json':null}];
}));
console.log(JSON.stringify({oaif:OAIF_RELEASE,notice:readFileSync(join(root,'NOTICE'),'utf8'),license:'Apache-2.0 (repository LICENSE)',templates},null,2));
