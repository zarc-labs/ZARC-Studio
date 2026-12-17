/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {measurementReport} from '../lab/measurement-analysis.mjs';
import {MeasurementSession,signalKey} from '../lab/measurement.mjs';

test('measurement reports accept valid notes but refuse missing annotation slots',()=>{
 const identity={version:1,workspaceId:'workspace',projectId:'project',sessionGeneration:1,sessionId:'run-1',providerId:'synthetic-fixture',mode:'synthetic'};
 const provenance={providerVersion:'1.0.0',sourceRevision:null,artifactSha256:null,origin:'Synthetic fixture'};
 const d={namespace:'zarc',schemaVersion:1,localId:'a',sourceId:'ecu',clockDomain:'simulation',type:'number',unit:'V',min:0,max:10,staleAfterMs:10};
 const s=new MeasurementSession({identity,provenance,catalog:[d],capacity:2});
 s.append({version:1,identity,sequence:0,timestamp:{clockDomain:'simulation',timeMs:0},type:'signal',payload:{schema:'zarc-studio.measurement/1',signalKey:signalKey(d),quality:'valid',value:1}});
 const record=s.export(),note={id:'note-1',sequence:0,text:'Synthetic note'};
 assert.equal(measurementReport(record,[note]).annotations[0].text,note.text);
 assert.deepEqual(measurementReport(record).annotations,[]);
 const sparse=Array(2);sparse[0]=note;
 for(const invalid of [Array(1),sparse,[undefined],[null]])assert.throws(()=>measurementReport(record,invalid),/Invalid or duplicate annotation/);
});
