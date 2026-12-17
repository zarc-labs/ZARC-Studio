// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import test from 'node:test';
import assert from 'node:assert/strict';
import {admitModelProfile,checkModelScope,checkModelResponse} from '../core/assistant-model-admission.mjs';
const endpoint='http://127.0.0.1:11434/v1/chat/completions';
const profile={schema:'zarc.studio.model-admission/1',providerId:'fixture',model:'fixture-model',modelRevision:'fixture-model-v1',endpoint,processingRegion:'operator-local',dataRightsRef:'review/data-1',evaluationRef:'review/eval-1',reviewRef:'review/approval-1',retention:'operator-controlled',expiresAt:2000,tasks:['document-search'],contextKinds:['document']};
const config={mode:'local',endpoint,model:profile.model,now:1000};
test('exact versioned model profile, immutable scope and response identity',()=>{
 const p=admitModelProfile(profile,config);
 assert.notEqual(p.tasks,profile.tasks);assert.ok(Object.isFrozen(p.tasks));
 checkModelScope(p,{task:'document-search',context:[{kind:'document'}]},1001);
 checkModelResponse(p,'fixture-model-v1',1001);
 assert.throws(()=>checkModelResponse(p,'different',1001));
 assert.throws(()=>checkModelResponse(p,'fixture-model-v1',2000));
 assert.throws(()=>checkModelScope(p,{task:'document-search',context:[{kind:'source'}]},1001));
 assert.throws(()=>checkModelScope(p,{task:'source-proposal',context:[]},1001));
 assert.throws(()=>checkModelScope(p,{task:'document-search',context:[]},2000));
});
test('refuse missing identity, unbounded validity, unknown fields and mismatched endpoint',()=>{
 for(const delta of [{modelRevision:''},{reviewRef:''},{expiresAt:1000},{expiresAt:1000+367*86400000},{extra:true},{endpoint:'https://example.org/v1/chat/completions'},{tasks:['unknown']},{contextKinds:['document','document']},{dataRightsRef:'password=x'}])assert.throws(()=>admitModelProfile({...profile,...delta},config));
});
test('cloud region and operator-attested retention required',()=>{
 const endpoint='https://example.org/v1/chat/completions',c={...config,mode:'cloud',endpoint};
 const p={...profile,endpoint,processingRegion:'DE',retention:'no-provider-retention-operator-attested'};
 assert.equal(admitModelProfile(p,c).processingRegion,'DE');
 assert.throws(()=>admitModelProfile({...p,processingRegion:'operator-local'},c));
 assert.throws(()=>admitModelProfile({...p,retention:'unknown'},c));
});
