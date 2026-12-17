/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {MeasurementSession,signalKey,exportMeasurementJSON} from '../lab/measurement.mjs';
import {buildArchive,openArchive,archiveCommand} from '../tools/measurement-archive.mjs';

test('durable offline archive rebuilds exact sequence, refuses gaps, overwrite and tampering',()=>{
 const root=mkdtempSync(join(tmpdir(),'zarc-archive-'));
 try{
  const identity={version:1,workspaceId:'workspace',projectId:'project',sessionGeneration:1,sessionId:'run-1',providerId:'synthetic-fixture',mode:'synthetic'};
  const provenance={providerVersion:'1.0.0',sourceRevision:null,artifactSha256:null,origin:'Synthetic fixture'};
  const d={namespace:'zarc',schemaVersion:1,localId:'a',sourceId:'ecu',clockDomain:'simulation',type:'number',unit:'V',min:0,max:10,staleAfterMs:10};
  const s=new MeasurementSession({identity,provenance,catalog:[d],capacity:2});
  const append=i=>s.append({version:1,identity,sequence:i,timestamp:{clockDomain:'simulation',timeMs:i*10},type:'signal',payload:{schema:'zarc-studio.measurement/1',signalKey:signalKey(d),quality:'valid',value:i}});
  append(0);append(1);const a=join(root,'a.json');writeFileSync(a,exportMeasurementJSON(s.export()));
  append(2);append(3);const b=join(root,'b.json');writeFileSync(b,exportMeasurementJSON(s.export()));
  const dir=join(root,'archive');assert.equal(buildArchive(dir,[a,b]).totalEvents,4);
  assert.deepEqual(openArchive(dir).page(1,2).events.map(e=>e.sequence),[1,2]);
  assert.equal(archiveCommand(['verify',dir]).verifiedIntegrity,true);
  assert.throws(()=>buildArchive(dir,[a]));
  const gap=join(root,'gap');assert.throws(()=>buildArchive(gap,[b]),/missed retained/);assert.throws(()=>openArchive(gap));
  const file=join(dir,'snapshot-000.json'),bytes=readFileSync(file);bytes[0]=0;writeFileSync(file,bytes);
  assert.throws(()=>openArchive(dir),/digest or length/);
 }finally{rmSync(root,{recursive:true,force:true});}
});
