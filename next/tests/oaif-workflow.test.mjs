// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2027 ZARC Labs
import test from 'node:test';
import assert from 'node:assert/strict';
import {digestBytes} from '../../core/oaif-browser-admission.mjs';
import {OAIF_FAMILIES,OAIF_RELEASE,oaifScaffold,oaifDraftBytes,inspectOaifDeclaration,inspectHistoricalOaif,
 createOaifReviewSession,declarationPage,createProjectAssociation,readOaifFile} from '../src/oaif-workflow.mjs';

const encode=value=>oaifDraftBytes(JSON.stringify(value));
const library=oaifDraftBytes(oaifScaffold('semantic-library'));
const composition=encode({format:'oaif.typed-composition/1',id:'local.vehicle',version:'1.0.0',library:{id:'local.example',version:'1.0.0'},groups:[{id:'zone'}],
 components:[{id:'ecu',version:'1.0.0',ports:[{id:'sample',direction:'out',type:'uint16'}]}],instances:[{id:'controller',component:'ecu',version:'1.0.0',group:'zone'}],links:[]});

test('schema scaffolds expose all ten frozen OAIF document families',()=>{
 assert.equal(OAIF_RELEASE.version,'7.0.0');assert.equal(OAIF_FAMILIES.length,10);
 for(const family of OAIF_FAMILIES){const draft=JSON.parse(oaifScaffold(family.key));assert.equal(draft.format,family.format);assert(family.required.every(key=>Object.hasOwn(draft,key)));}
 assert.throws(()=>oaifScaffold('missing'));
});
test('local authored admission preserves bytes and distinguishes calculated from external pin',async()=>{
 const raw=oaifDraftBytes(oaifScaffold('semantic-library')+' ');
 const local=await inspectOaifDeclaration(raw,{mode:'draft'});
 assert.deepEqual(local.bytes,raw);assert.equal(local.pinMatched,false);assert.equal(local.sha256,await digestBytes(raw));
 const pinned=await inspectOaifDeclaration(raw,{pin:local.sha256});
 assert.equal(pinned.pinMatched,true);assert.equal(pinned.format,'oaif.semantic-library/1');
 await assert.rejects(inspectOaifDeclaration(raw,{pin:'0'.repeat(64)}),/SHA-256 mismatch/);
 await assert.rejects(inspectOaifDeclaration(raw),/supplied lowercase/);
});
test('OAIF 7 composition admission uses exact separate context; stale formats and malformed input are refused',async()=>{
 await assert.rejects(inspectOaifDeclaration(composition,{mode:'draft'}),/CONTEXT_REQUIRED/);
 const result=await inspectOaifDeclaration(composition,{mode:'draft',libraryBytes:library});
 assert.equal(result.contextDigests.libraryBytes,await digestBytes(library));
 await assert.rejects(inspectOaifDeclaration(library,{mode:'draft',libraryBytes:library}),/CONTEXT_UNEXPECTED/);
 await assert.rejects(inspectOaifDeclaration(encode({format:'oaif/3.0.0'}),{mode:'draft'}),/SCHEMA/);
 await assert.rejects(inspectOaifDeclaration(oaifDraftBytes('{"format":"oaif.semantic-library/1","format":"oaif.semantic-library/1"}'),{mode:'draft'}),/PARSE_REFUSE/);
 await assert.rejects(inspectHistoricalOaif(library,await digestBytes(library)),/invalid OAIF review record/);
});
test('a late completion cannot publish after clear or after newer declaration inspection',async()=>{
 const handles=[];
 const session=createOaifReviewSession(()=>new Promise((resolve,reject)=>handles.push({resolve,reject})));
 const earlier=session.run(library,{});session.clear();const newer=session.run(library,{});
 handles[1].resolve({kind:'new'});assert.deepEqual(await newer,{kind:'new'});
 handles[0].resolve({kind:'old'});assert.equal(await earlier,null);assert.deepEqual(session.result,{kind:'new'});
 const failed=session.run(library,{});session.clear();handles[2].reject(Error('obsolete failure'));assert.equal(await failed,null);assert.equal(session.result,null);
});
test('bounded declaration paging and project association preserve identity scope',async()=>{
 const page=declarationPage({entries:Array.from({length:110},(_,i)=>({id:'entry'+i})),empty:[]},'',20);
 assert.equal(page.page,2);assert.equal(page.rows.length,11);assert.deepEqual(declarationPage({entries:[{id:'alpha'},{id:'beta'}]},'beta').rows,[['entries[1]','{"id":"beta"}']]);
 const result=await inspectOaifDeclaration(library,{mode:'draft'});
 const snapshot={name:'Vehicle',ecus:[{id:'ecu1'}],services:[{id:'service1'}]};
 const association=await createProjectAssociation({result,snapshot,entityKind:'ecu',entityId:'ecu1',rationale:'operator review'});
 assert.equal(association.project.snapshotSha256,await digestBytes(encode(snapshot)));assert.equal(association.acceptance,'NOT RUN');assert.equal(association.declarationSha256,result.sha256);
 await assert.rejects(createProjectAssociation({result,snapshot,entityKind:'service',entityId:'ecu1',rationale:'wrong entity'}),/not present/);
 await assert.rejects(readOaifFile({size:1,arrayBuffer:async()=>new Uint8Array(2).buffer}),/size changed/);
});
