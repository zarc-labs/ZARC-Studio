/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {
 createDataStore,restoreDataStore,
 DATA_PLATFORM_SCHEMA,DATA_RECORD_SCHEMA,DATA_EXPORT_SCHEMA,RECORD_KINDS,
 MAX_RECORDS,MAX_SERIES,MAX_DERIVED_FROM
} from '../lab/w3-data-platform.mjs';

const prov=(source,derivedFrom=[])=>({source,derivedFrom});
const fact=(store,id,statement='Measured claim',measured=true)=>store.put('engineering-fact',{id,recordedAtMs:1000,tags:['wave-w3'],data:{statement,measured},provenance:prov('lab fixture '+id)});

test('W3-DAT every admitted record kind round-trips and rejects unknown fields',()=>{
 const store=createDataStore();
 store.put('scenario',{id:'sc-1',recordedAtMs:0,tags:['p01'],data:{name:'P01 grant run',description:null,steps:[{tMs:0,action:'grant'},{tMs:10,action:'release'}]},provenance:prov('scenario author')});
 store.put('measurement',{id:'me-1',recordedAtMs:1,tags:[],data:{source:'bench',unit:'m/s',samples:[{tMs:0,value:0},{tMs:1,value:2.5}]},provenance:prov('measurement rig')});
 store.put('simulation-result',{id:'sim-1',recordedAtMs:2,tags:['sweep'],data:{model:'longitudinal',status:'complete',metrics:{speedMs:12.5,energyKwh:1.2}},provenance:prov('simulation run')});
 store.put('asset-metadata',{id:'as-1',recordedAtMs:3,tags:[],data:{assetId:'vehicle.glb',format:'glTF 2.0',bytes:4096,sha256:'a'.repeat(64)},provenance:prov('asset import')});
 store.put('requirement-metadata',{id:'rq-1',recordedAtMs:4,tags:[],data:{reqId:'S39-01',text:'Create project',status:'approved'},provenance:prov('requirement register')});
 store.put('test-evidence',{id:'ev-1',recordedAtMs:5,tags:['gate'],data:{testId:'w3-data-platform',result:'pass',evidence:'node --test green'},provenance:prov('test run')});
 fact(store,'ef-1');
 assert.equal(store.count(),7);
 for(const kind of RECORD_KINDS)assert.ok(store.list(kind).length>=1);
 assert.equal(store.get('sim-1').data.metrics.speedMs,12.5);
 assert.throws(()=>store.put('scenario',{id:'sc-2',recordedAtMs:0,tags:[],data:{name:'x',description:null,steps:[],extra:1},provenance:prov('s')}),/payload field/);
 assert.throws(()=>store.put('unknown-kind',{id:'x',recordedAtMs:0,tags:[],data:{},provenance:prov('s')}),/Unsupported record kind/);
 assert.throws(()=>store.put('test-evidence',{id:'ev-2',recordedAtMs:0,tags:[],data:{testId:'t',result:'maybe',evidence:'e'},provenance:prov('s')}),/test evidence/);
 assert.throws(()=>store.put('engineering-fact',{id:'ef-2',recordedAtMs:0,tags:[],data:{statement:'x',measured:'yes'},provenance:prov('s')}),/engineering fact/);
 assert.throws(()=>store.put('engineering-fact',{id:'ef-1',recordedAtMs:0,tags:[],data:{statement:'x',measured:true},provenance:prov('s')}),/Duplicate record id/);
 assert.throws(()=>store.put('engineering-fact',{id:'bad id!',recordedAtMs:0,tags:[],data:{statement:'x',measured:true},provenance:prov('s')}),/identifier/);
});

test('W3-DAT provenance is mandatory, bounded, checked and walkable',()=>{
 const store=createDataStore();
 fact(store,'origin-1','Origin claim');
 fact(store,'mid-1','Mid claim');
 store.put('measurement',{id:'leaf-1',recordedAtMs:2000,tags:[],data:{source:'derived bench',unit:'N',samples:[{tMs:0,value:1}]},provenance:prov('post-processing',['origin-1','mid-1'])});
 assert.throws(()=>store.put('engineering-fact',{id:'x',recordedAtMs:0,tags:[],data:{statement:'x',measured:true},provenance:prov('s',['ghost'])}),/unknown record/);
 assert.throws(()=>store.put('engineering-fact',{id:'y',recordedAtMs:0,tags:[],data:{statement:'x',measured:true}}),/provenance is required/);
 assert.throws(()=>store.put('engineering-fact',{id:'z',recordedAtMs:0,tags:[],data:{statement:'x',measured:true},provenance:{source:'s',derivedFrom:[],extra:1}}),/provenance field/);
 const chain=store.provenanceOf('leaf-1');
 assert.equal(chain.source,'post-processing');
 assert.deepEqual(chain.ancestors,['origin-1','mid-1']);
 assert.equal(store.provenanceOf('origin-1').ancestors.length,0);
 assert.throws(()=>store.provenanceOf('ghost'),/Unknown record/);
 const many=Array.from({length:MAX_DERIVED_FROM+1},(_,i)=>'o'+i);
 fact(store,'first');
 assert.throws(()=>store.put('engineering-fact',{id:'wide',recordedAtMs:0,tags:[],data:{statement:'x',measured:true},provenance:prov('s',many)}),/derivation limit/);
});

test('W3-DAT time-series channels enforce order, bounds and windows',()=>{
 const store=createDataStore();
 store.createSeries('speed','m/s');
 store.createSeries('torque','Nm');
 store.appendSample('speed',{tMs:0,value:0});
 store.appendSample('speed',{tMs:5,value:3});
 store.appendSample('speed',{tMs:5,value:3});
 assert.throws(()=>store.appendSample('speed',{tMs:4,value:1}),/backwards/);
 assert.throws(()=>store.appendSample('speed',{tMs:6,value:NaN}),/sample/);
 assert.throws(()=>store.appendSample('ghost',{tMs:0,value:1}),/Unknown series/);
 assert.throws(()=>store.createSeries('speed','m/s'),/Duplicate series/);
 const window=store.window('speed',0,5);
 assert.equal(window.unit,'m/s');
 assert.equal(window.samples.length,3);
 assert.equal(store.window('speed',6,10).samples.length,0);
 assert.throws(()=>store.window('speed',10,1),/window/);
 const bounded=createDataStore();
 bounded.createSeries('flood','Hz');
 for(let i=0;i<8192;i++)bounded.appendSample('flood',{tMs:i,value:i});
 assert.throws(()=>bounded.appendSample('flood',{tMs:8192,value:1}),/sample limit/);
});

test('W3-DAT search and index agree with stored records',()=>{
 const store=createDataStore();
 fact(store,'fact-alpha','Alpha stability claim');
 fact(store,'fact-beta','Beta braking claim',false);
 store.put('requirement-metadata',{id:'rq-alpha',recordedAtMs:0,tags:['lifecycle'],data:{reqId:'S39-10',text:'Project validation',status:'draft'},provenance:prov('register')});
 const hits=store.search('alpha');
 assert.deepEqual(hits.map(hit=>hit.id).sort(),['fact-alpha','rq-alpha']);
 assert.equal(store.search('ALPHA').length,2);
 assert.equal(store.search('braking',{kind:'requirement-metadata'}).length,0);
 assert.equal(store.search('braking').length,1);
 assert.throws(()=>store.search(''),/query/);
 const index=store.index();
 assert.equal(index.schema,DATA_PLATFORM_SCHEMA);
 assert.equal(index.records,3);
 assert.deepEqual(index.byKind,{'engineering-fact':2,'requirement-metadata':1});
 assert.deepEqual(index.tags,['lifecycle','wave-w3']);
 assert.deepEqual(store.checkIntegrity().byKind,index.byKind);
});

test('W3-DAT export is canonical, deterministic and re-imports fail-closed',()=>{
 const store=createDataStore();
 fact(store,'rt-1','Round-trip claim');
 store.put('measurement',{id:'rt-2',recordedAtMs:5,tags:['x'],data:{source:'rig',unit:'V',samples:[{tMs:0,value:11.8}]},provenance:prov('rig',['rt-1'])});
 store.createSeries('channel-1','V');
 store.appendSample('channel-1',{tMs:0,value:11.8});
 const text=store.exportText();
 assert.equal(text,store.exportText());
 assert.equal(JSON.parse(text).schema,DATA_EXPORT_SCHEMA);
 assert.equal(JSON.parse(text).platform,DATA_PLATFORM_SCHEMA);
 assert.equal(JSON.parse(text).records[0].schema,DATA_RECORD_SCHEMA);
 const restored=restoreDataStore(text);
 assert.equal(restored.exportText(),text);
 assert.deepEqual(restored.index(),store.index());
 assert.equal(restored.checkIntegrity().status,'INTACT');
 const parsed=JSON.parse(text);
 assert.throws(()=>restoreDataStore(JSON.stringify({...parsed,schema:'zarc-studio.data-export/2'})),/schema/);
 assert.throws(()=>restoreDataStore(JSON.stringify({...parsed,extra:true})),/field/);
 assert.throws(()=>restoreDataStore(JSON.stringify({...parsed,records:[{...parsed.records[0],kind:'scenario'}]})),/payload field/);
 // Provenance to a record removed from the export fails closed.
 assert.throws(()=>restoreDataStore(JSON.stringify({...parsed,records:[parsed.records[1]]})),/unknown record/);
 // Tampered sample time order fails closed on re-import.
 const reordered=JSON.parse(text);
 reordered.series[0].samples.push({tMs:-1,value:0});
 assert.throws(()=>restoreDataStore(JSON.stringify(reordered)),/backwards/);
 assert.throws(()=>restoreDataStore('{'),/Malformed/);
});

test('W3-DAT retention review delegates to the admitted policy and never deletes',()=>{
 const store=createDataStore();
 const DAY=86400000;
 fact(store,'old-fact','Old claim');
 store.put('test-evidence',{id:'old-evidence',recordedAtMs:0,tags:[],data:{testId:'t',result:'pass',evidence:'e'},provenance:prov('run')});
 const expired={data_class:'engineering-facts',minimum_days:1,retention_days:30,maximum_days:90,approval_ref:'GOV-1'};
 const plan=store.retentionPlan({nowMs:40*DAY,rules:[expired]});
 const byId=Object.fromEntries(plan.map(row=>[row.id,row]));
 assert.equal(byId['old-fact'].decision,'DISPOSAL_CANDIDATE');
 assert.equal(byId['old-fact'].reason,'EXPIRED');
 // Test evidence is required evidence, so it is never a disposal candidate.
 assert.equal(byId['old-evidence'].decision,'RETAIN');
 assert.equal(byId['old-evidence'].reason,'REQUIRED_EVIDENCE');
 const fresh=store.retentionPlan({nowMs:1000,rules:[expired]});
 assert.ok(fresh.every(row=>row.reason==='NOT_EXPIRED'||row.decision==='RETAIN'));
 const held=store.retentionPlan({nowMs:40*DAY,rules:[]});
 assert.equal(held.find(row=>row.id==='old-fact').reason,'POLICY_UNAVAILABLE');
 assert.equal(held.find(row=>row.id==='old-evidence').reason,'REQUIRED_EVIDENCE');
 assert.throws(()=>store.retentionPlan({nowMs:-1,rules:[]}),/time/);
 assert.throws(()=>store.retentionPlan({nowMs:0,rules:[expired,{...expired}]}),/Duplicate retention rule class/);
 // The store keeps every record regardless of the review outcome.
 assert.equal(store.count(),2);
 assert.equal(store.get('old-fact').data.statement,'Old claim');
});

test('W3-DAT store bounds reject oversized inventories',()=>{
 const store=createDataStore();
 for(let i=0;i<MAX_RECORDS;i++)fact(store,'bulk-'+i,'Bounded claim '+i);
 assert.equal(store.count(),MAX_RECORDS);
 assert.throws(()=>fact(store,'bulk-'+MAX_RECORDS,'Over limit'),/limit/);
 const seriesStore=createDataStore();
 for(let i=0;i<MAX_SERIES;i++)seriesStore.createSeries('s'+i,'Hz');
 assert.throws(()=>seriesStore.createSeries('s'+MAX_SERIES,'Hz'),/Series limit/);
});