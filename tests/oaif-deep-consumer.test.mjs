/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// Extended OAIF draft consumption tests (mission §26). Fixtures mirror the
// shapes the OAIF repository genuinely publishes (verified against the
// sibling checkout); every result is REVIEW_ONLY / NON-NORMATIVE because OAIF
// draft contract approval is PENDING. A gated real-checkout test runs only
// when a sibling OAIF checkout is resolvable.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {stat} from 'node:fs/promises';
import {dirname,relative,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {EXTENDED_CONSUMPTION_AREAS,DEEP_SCHEMA,CONTRACT_APPROVAL,createOaifDeepConsumer} from '../services/oaif-deep-consumer.mjs';
import {compareRevisions,analyzeContractPair,COMPARISON_SCHEMA} from '../services/oaif-compatibility.mjs';

const side=revisions=>({contract:'draft.oaif.observation-envelope/1',revisions:revisions.map(revision=>({revision,digest:'a'.repeat(64),representations:['parsed-json'],offered:[],required:[]}))});

// Fixture documents mirror the declared shapes of the real OAIF artifacts.
const fixtures=()=>{
 const idl=name=>({['idl/'+name+'.json']:{format:'oaif.'+name+'/1',status:'REVIEW_ONLY',normative_admission:false,types:[{id:'flag',kind:'boolean'}]}});
 const idlNames=['draft-capability-model-v1','draft-common-outcome-model-v1','draft-dependency-model-v1','draft-floating-point-model-v1','draft-namespace-model-v1','draft-observation-envelope-v1','draft-observation-provenance-v1','draft-physical-quantity-model-v1','draft-portable-type-model-v1','draft-portable-type-model-v2','draft-versioning-policy-v1'];
 return Object.assign({},
  ...idlNames.map(idl),
  {
   'test-vectors/draft-portable-type-model-v1.json':{format:'oaif.portable-type-vectors/1',status:'REVIEW_ONLY',vectors:[{id:'boolean-true',type:'flag',value:true,expected:true}]},
   'test-vectors/draft-structured-type-model-v2.json':{format:'oaif.structured-type-vectors/1',status:'REVIEW_ONLY',values:[{id:'text-empty',type:'label',value:'',expected:true}],serialization:[{id:'frame-order',type:'frame',value:{},canonical:'{}'}],rejected:[{id:'duplicate',type:'frame',raw:'{}'}]},
   'test-vectors/draft-numeric-v1.json':{contract:'draft.oaif.numeric-scaling/1',revision:'1.0.0',status:'REVIEW_ONLY',vectors:[{id:'zero',operation:'scale',args:[0,1,1],status:'OK',value:0}]},
   'test-vectors/draft-binary32-v1.json':{contract:'draft.oaif.binary32-conversion/1',revision:'1.0.0',status:'REVIEW_ONLY',vectors:[{id:'zero',bits:0,status:'OK',value:0}]},
   'test-vectors/draft-envelope-json-v1.json':{contract:'draft.oaif.envelope-json/1',revision:'1.0.0',status:'REVIEW_ONLY',vectors:[{id:'valid',record:{contract:'draft.oaif.observation-envelope/1'},canonical:'{}'}],rejected:['bad']},
   'test-vectors/d04-epoch-stream-v1.json':{contract:'draft.oaif.observation-stream/1',revision:'1.0.0',status:'REVIEW_ONLY',normative_admission:false,vectors:[{id:'valid-single',expected:{status:'ACCEPTED',record_count:1},document:{contract:'draft.oaif.observation-stream/1',producer:'lab.producer',stream:'stream.a',records:[{}]}}]},
   'test-vectors/d04-observation-provenance-v1.json':{contract:'draft.oaif.observation-envelope-extension/1',revision:'1.0.0',status:'REVIEW_ONLY',normative_admission:false,vectors:[{id:'valid-minimal',expected:{status:'VALID_ENVELOPE_EXTENSION'},record:{contract:'draft.oaif.observation-envelope-extension/1',producer:'producer.a'}}]},
   'test-vectors/d06-negotiation-vectors-v1.json':{format:'oaif.d06-negotiation-vectors/1',status:'REVIEW_ONLY',normative_admission:false,
    negotiation_vectors:[{id:'compatible-cross-profile',provider:{profile:{id:'alpha.telemetry',revision:'1.0.0'},offers:['sampling']},consumer:{profile:{id:'beta.controller',revision:'2.1.0'},needs:[{id:'sampling'}],representations:['parsed-json'],budget:{memory_bytes:8192}},expected:{status:'OK',selected:[{id:'sampling',version:'1.0.0',representations:['parsed-json']}],closure:['alpha.telemetry@1.0.0','beta.controller@2.1.0']}}],
    selection_vectors:[{id:'selection-expands',profile:{id:'alpha.telemetry',revision:'1.0.0'},requested:['filtering'],expected:{status:'OK',selected:[{id:'filtering'}]}}],
    composition_vectors:[{id:'composition-transitive',refs:[{id:'beta.controller',revision:'2.1.0'}],expected:{status:'OK',closure:['alpha.telemetry@1.0.0','beta.controller@2.1.0']}}]},
   'test-vectors/draft-negotiated-admission-v1.json':{contract:'draft.oaif.negotiated-admission/1',revision:'1.0.0',status:'REVIEW_ONLY',digest:'a'.repeat(64),vectors:[{id:'exact',left:side(['1.0.0']),right:side(['1.0.0']),expected:'OK'}]},
   'test-vectors/draft-dependency-model-v1.json':{format:'oaif.dependency-vectors/1',status:'REVIEW_ONLY',vectors:[{id:'highest-exact',roots:[{contract:'app',revisions:['1.0.0'],features:[]}],expected:{status:'OK',selection:[['core','2.0.0','json',[],[]]]}}]},
   'test-vectors/draft-floating-point-model-v1.json':{format:'oaif.floating-point-vectors/1',status:'REVIEW_ONLY',vectors:[{id:'half-pos-zero',operation:'inspect',args:['binary16','0000'],expected:{status:'OK',kind:'zero',negative:false}}]},
   'test-vectors/draft-physical-quantity-model-v1.json':{format:'oaif.physical-quantity-vectors/1',status:'REVIEW_ONLY',vectors:[{id:'length-exact',input:{source:'m',target:'cm',availability:'available',value:{numerator:'3',denominator:'2'},output:{kind:'rational'}},expected:{status:'OK',value:{numerator:'150',denominator:'1'}}}]},
   'test-vectors/draft-semantic-integration-v1.json':{format:'oaif.semantic-integration-vectors/1',status:'REVIEW_ONLY',vectors:[{id:'speed',quantity:{source:'km-per-h',target:'m-per-s',availability:'available',value:{numerator:'90',denominator:'1'},output:{kind:'rational'}},format:'binary32',rounding:'exact',expected:{quantity_status:'OK'}}]},
   'test-vectors/d05-service-lifecycle-v1.json':{contract:'draft.oaif.d05-governed-communication/1',revision:'1.0.0',status:'REVIEW_ONLY',description:'Fixture governed-communication vectors; synthetic in-memory, no transport or wire protocol.',source_commit:'a'.repeat(40),
    compatibility:[{id:'compat-same-identity',left:{id:'contract.a',revision:'1.0.0'},right:{id:'contract.a',revision:'1.0.0'},expected:'COMPATIBLE'}],
    channels:[{id:'session-lifecycle',contract:{id:'contract.a',revision:'1.0.0'},mode:'request-response',steps:[{call:{method:'begin',args:{request_id:'r1',deadline:10}},expected:{status:'OK'}}]}]},
   'test-vectors/d05-discovery-refusals-v1.json':{contract:'draft.oaif.d05-service-discovery/1',revision:'1.0.0',status:'REVIEW_ONLY',source_commit:'b'.repeat(40),
    registrations:[{id:'register-ok',row:{service:'svc.a',contract:'contract.a',revision:'1.0.0',available:true,dependencies:[]},rows:[],expected:{status:'REGISTERED'}}],
    discovery:[{id:'discover-unknown-service',rows:[],query:{service:'svc.a',contract:'contract.a',revision:'1.0.0'},expected:{status:'UNKNOWN_SERVICE'}}],
    resolution:[{id:'resolve-available',rows:[{service:'svc.a',contract:'contract.a',revision:'1.0.0',available:true,dependencies:[]}],target:{service:'svc.a',contract:'contract.a',revision:'1.0.0'},expected:{status:'AVAILABLE'}}]},
  });
};

const planPaths=EXTENDED_CONSUMPTION_AREAS.flatMap(area=>area.artifacts.map(artifact=>artifact.path));
const reader=documents=>async path=>Object.hasOwn(documents,path)
 ?{status:'available',text:JSON.stringify(documents[path])}
 :{status:'unavailable',reason:'fixture artifact absent: '+path};
const consume=(documents=fixtures())=>createOaifDeepConsumer({read:reader(documents)}).consume();

test('the extended plan covers the §26 capability areas over draft artifacts only',()=>{
 assert.ok(Object.isFrozen(EXTENDED_CONSUMPTION_AREAS));
 const areas=EXTENDED_CONSUMPTION_AREAS.map(area=>area.area);
 assert.deepEqual(areas,['semantic-models','data-type-management','contract-validation','version-negotiation','compatibility-analysis','service-contract-vectors','semantic-integration']);
 assert.equal(new Set(planPaths).size,planPaths.length);
 for(const path of planPaths)assert.ok(Object.hasOwn(fixtures(),path),'missing fixture for '+path);
 for(const area of EXTENDED_CONSUMPTION_AREAS){
  assert.match(area.mission,/^S26-\d\d$/);
  assert.ok(area.artifacts.length>0);
  for(const artifact of area.artifacts){
   assert.match(artifact.path,/^[A-Za-z0-9._/-]+$/);
   assert.ok(!artifact.path.startsWith('/')&&!artifact.path.split('/').includes('..'));
  }
 }
});

test('the extended draft surface is consumed read-only with no admission claim',async()=>{
 const report=await consume();
 assert.equal(report.schema,DEEP_SCHEMA);
 assert.equal(report.scope,'READ_ONLY_CONSUMPTION');
 assert.equal(report.contract_approval,CONTRACT_APPROVAL);
 assert.equal(report.contract_approval,'PENDING');
 assert.equal(report.normative_admission,false);
 assert.equal(report.review_only,true);
 assert.equal(report.acceptance,'NOT RUN');
 assert.equal(report.semantic_equivalence,'NOT ESTABLISHED');
 assert.equal(report.conformance,'NOT RUN');
 assert.equal(report.totals.areas,7);
 assert.equal(report.totals.areas_consumed,7);
 assert.equal(report.totals.artifacts,planPaths.length);
 assert.equal(report.totals.artifacts_consumed,planPaths.length);
 assert.equal(report.totals.artifacts_refused,0);
 assert.ok(report.totals.rows>0);
 for(const artifact of report.areas.flatMap(area=>area.artifacts)){
  assert.equal(artifact.status,'consumed');
  assert.match(artifact.digest,/^[a-f0-9]{64}$/);
  assert.equal(artifact.rows.length,artifact.row_count);
 }
 assert.deepEqual(await consume(),report);
});

test('a malformed draft document is refused, never passed through',async()=>{
 const documents=fixtures();
 documents['test-vectors/draft-numeric-v1.json'].status='APPROVED';
 const report=await consume(documents);
 const numeric=report.areas.find(area=>area.area==='data-type-management').artifacts.find(artifact=>artifact.path==='test-vectors/draft-numeric-v1.json');
 assert.equal(numeric.status,'refused');
 assert.match(numeric.reason,/REVIEW_ONLY/);
});

test('an absent checkout skips every area with the explicit reason',async()=>{
 const reason='OAIF checkout not found';
 const report=await createOaifDeepConsumer({read:async()=>({status:'unavailable',reason})}).consume();
 assert.equal(report.totals.areas_consumed,0);
 assert.equal(report.totals.areas_skipped,7);
 assert.equal(report.totals.artifacts_skipped,planPaths.length);
 for(const area of report.areas)assert.equal(area.status,'skipped');
});

test('Studio-side draft revision comparison is non-normative Studio logic',()=>{
 assert.equal(compareRevisions('1.0.0','1.0.0'),0);
 assert.equal(compareRevisions('1.0.0','2.1.0'),-1);
 assert.equal(compareRevisions('2.0.0','1.9.9'),1);
 assert.equal(compareRevisions('1.0','1.0.0'),null);
 const pair=analyzeContractPair(side(['2.0.0','1.0.0']),side(['1.0.0']));
 assert.equal(pair.schema,COMPARISON_SCHEMA);
 assert.equal(pair.normative,false);
 assert.equal(pair.contract_match,true);
 assert.deepEqual(pair.common_revisions,['1.0.0']);
 assert.equal(pair.digest_matches,1);
 assert.equal(pair.first_revision_order,'LEFT_NEWER');
 assert.equal(pair.acceptance,'NOT RUN');
 const bad=analyzeContractPair(null,side(['1.0.0']));
 assert.equal(bad.usable,false);
});

// Gated real-checkout consumption: runs only when a sibling OAIF checkout is
// resolvable (OAIF_STUDIO_ROOT or the documented ../../OAIF default). This is
// REVIEW_ONLY evidence about draft artifacts, never a conformance claim. The
// reader is local and bounded: tools/oaif-consumer-source.mjs is being fixed
// by a parallel workstream, so this test does not couple to it (the
// integration contract is documented in the W2-RUNTIME findings).
const repositoryRoot=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const realRoot=resolve(repositoryRoot,(process.env.OAIF_STUDIO_ROOT??'../../OAIF').trim());
const siblingReader=async specifier=>{
 const target=resolve(realRoot,specifier);
 const inside=relative(realRoot,target);
 if(inside.startsWith('..'))return {status:'unavailable',reason:'path leaves the checkout: '+specifier};
 try{
  const information=await stat(target);
  if(!information.isFile())return {status:'unavailable',reason:'not a regular file: '+specifier};
  const {readFile}=await import('node:fs/promises');
  return {status:'available',text:await readFile(target,'utf8')};
 }catch{return {status:'unavailable',reason:'artifact not present: '+specifier};}
};
test('the real sibling OAIF checkout consumes every extended artifact (REVIEW_ONLY)',{skip:!(await stat(realRoot).then(s=>s.isDirectory(),()=>false))},async()=>{
 const report=await createOaifDeepConsumer({read:siblingReader}).consume();
 assert.equal(report.totals.areas_consumed,7,'extended OAIF artifacts incomplete: '+JSON.stringify(report.totals));
 assert.equal(report.totals.artifacts_refused,0);
 assert.equal(report.normative_admission,false);
});