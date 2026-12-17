// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {discoverLocalPackages} from '../lab/package-discovery.mjs';

const alpha=JSON.stringify({apiVersion:1,id:'fictional.alpha',version:'1.0.0',permissions:[],
 dependencies:[],capabilities:['signal-definitions'],
 signals:[{id:'velocity',type:'number',unit:'m/s',schemaVersion:1}]});
const beta=JSON.stringify({apiVersion:1,id:'fictional.beta',version:'2.1.0',permissions:[],
 dependencies:[],capabilities:['signal-definitions'],license:'Commercial-Education-2.0',
 signals:[{id:'acceleration',type:'number',unit:'m/s²',schemaVersion:1}]});
const executable=JSON.stringify({apiVersion:1,id:'fictional.bad',version:'1.0.0',permissions:[],
 dependencies:[],capabilities:['executable-code'],signals:[]});
const corrupt='{not json';

function withDirectory(run){
 const root=mkdtempSync(join(tmpdir(),'zarc-discovery-'));
 try{run(root)}finally{rmSync(root,{recursive:true,force:true})}
}

test('offline local discovery admits validated manifests with licensing metadata',()=>{
 withDirectory(root=>{
  writeFileSync(join(root,'alpha.json'),alpha);
  writeFileSync(join(root,'beta.json'),beta);
  const result=discoverLocalPackages(root);
  assert.equal(result.origin,'local-directory');
  assert.equal(result.source,'local directory');
  assert.equal(result.admitted.length,2);
  assert.deepEqual(result.admitted.map(a=>a.id),['fictional.alpha','fictional.beta']);
  const [alphaRecord,betaRecord]=result.admitted;
  assert.equal(alphaRecord.license,null);
  assert.equal(alphaRecord.licenseDeclared,false);
  assert.equal(betaRecord.license,'Commercial-Education-2.0');
  assert.equal(betaRecord.licenseDeclared,true);
  assert.equal(betaRecord.version,'2.1.0');
  assert.ok(result.admitted.every(a=>a.admission==='MANIFEST_VALIDATED_ONLY'&&!a.signatureVerified&&!a.executable));
  assert.ok(Object.isFrozen(result.admitted));
  assert.deepEqual(result.rejected,[]);
 });
});

test('invalid and corrupt manifests are rejected with reasons, other files ignored',()=>{
 withDirectory(root=>{
  writeFileSync(join(root,'good.json'),alpha);
  writeFileSync(join(root,'bad.json'),executable);
  writeFileSync(join(root,'broken.json'),corrupt);
  writeFileSync(join(root,'notes.txt'),'ignored');
  const result=discoverLocalPackages(root);
  assert.equal(result.admitted.length,1);
  assert.equal(result.rejected.length,2);
  const reasons=result.rejected.map(r=>r.reason);
  assert.ok(reasons.some(r=>r.includes('executable capabilities not admitted')),JSON.stringify(reasons));
  assert.ok(reasons.some(r=>r.startsWith('Extension manifest: ')),JSON.stringify(reasons));
  assert.ok(result.rejected.every(r=>r.path.endsWith('.json')));
  assert.equal(discoverLocalPackages(root).rejected.length,result.rejected.length);
 });
});

test('deterministic ordering, source labels and boundary refusals',()=>{
 withDirectory(root=>{
  writeFileSync(join(root,'beta.json'),beta);
  writeFileSync(join(root,'alpha.json'),alpha);
  const first=discoverLocalPackages(root),second=discoverLocalPackages(root);
  assert.deepEqual(first,second);
  const labelled=discoverLocalPackages(root,{source:'private supplier vault'});
  assert.equal(labelled.source,'private supplier vault');
  assert.ok(labelled.admitted.every(a=>a.source==='private supplier vault'));
  assert.throws(()=>discoverLocalPackages(root,{mode:'network'}),/Unsupported discovery option/);
  assert.throws(()=>discoverLocalPackages(root,{source:''}),/Invalid discovery source label/);
  assert.throws(()=>discoverLocalPackages(join(root,'missing-directory')),/not readable/);
  assert.throws(()=>discoverLocalPackages(''),/declared local directory is required/);
 });
});