// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,writeFileSync,rmSync,symlinkSync,unlinkSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {openNativeSession} from '../desktop/native-session.mjs';
const document={version:1,windows:[{id:'00000000-0000-0000-0000-000000000001',page:'software',bounds:{x:-100,y:0,width:900,height:700}}]};
function fixture(t){const root=mkdtempSync(join(tmpdir(),'zarc-native-'));t.after(()=>rmSync(root,{recursive:true,force:true}));return {root,store:openNativeSession(root),path:join(root,'zarc-native-windows-v1.json')};}
test('native session persists only validated display preferences across store instances',t=>{const {root,store,path}=fixture(t);assert.equal(store.read(),null);store.save(document);assert.deepEqual(openNativeSession(root).read(),document);const before=readFileSync(path,'utf8');assert.throws(()=>store.save({...document,token:'secret'}));assert.equal(readFileSync(path,'utf8'),before);store.save({version:1,windows:[]});assert.deepEqual(store.read(),{version:1,windows:[]});});
test('corrupt, oversized and linked session files refused',t=>{const {root,store,path}=fixture(t);writeFileSync(path,'not JSON');assert.throws(()=>store.read());writeFileSync(path,'x'.repeat(17000));assert.throws(()=>store.read());if(process.platform!=='win32'){unlinkSync(path);const target=join(root,'other');writeFileSync(target,JSON.stringify(document));symlinkSync(target,path);assert.throws(()=>store.read());}});
