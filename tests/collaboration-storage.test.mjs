// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, mkdir, rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createProject, serializeProject} from '../lab/project.mjs';
import {openProjectStore} from '../services/storage.mjs';
import {createCollaborationService} from '../services/collaboration.mjs';

const project = name => serializeProject(createProject({name,kind:'EV',architecture:'zonal'}));

test('collaboration adapter delegates validation, CAS, backups and recovery to the actual project store', async () => {
  const root = await mkdtemp(join(tmpdir(),'studio-collaboration-'));
  let store, other, reopened;
  try {
    const a = join(root,'a'), b = join(root,'b');
    await mkdir(a); await mkdir(b);
    store = await openProjectStore(a);
    other = await openProjectStore(b);
    const base = await store.save(project('Shared'),null);
    const privateBase = await other.save(project('Private'),null);
    const subjects = new Map([['test-admin','alice'],['test-writer','bob'],['test-other','carol']]);
    const service = createCollaborationService({enabled:true,authenticate:token=>subjects.get(token),
      projects:[
        {id:'a',store,members:[{subject:'alice',role:'administrator'},{subject:'bob',role:'contributor'}]},
        {id:'b',store:other,members:[{subject:'carol',role:'administrator'}]}
      ]});
    assert.equal((await service.read('test-admin','a')).sha256,base.sha256);
    await assert.rejects(service.commit('test-writer','a',{expectedSha256:base.sha256,text:'{broken'}));
    assert.equal((await store.read()).sha256,base.sha256);
    const results = await Promise.allSettled([
      service.commit('test-admin','a',{expectedSha256:base.sha256,text:project('First')}),
      service.commit('test-writer','a',{expectedSha256:base.sha256,text:project('Second')})
    ]);
    assert.equal(results[0].status,'fulfilled');
    assert.equal(results[1].status,'rejected');
    assert.equal(results[1].reason.code,'CONFLICT');
    const latest = results[0].value;
    assert.equal(latest.subject,'alice');
    assert.equal(latest.previousSha256,base.sha256);
    assert.equal((await store.read()).sha256,latest.sha256);
    await assert.rejects(service.read('test-admin','b'),{code:'ACCESS_DENIED'});
    assert.equal((await other.read()).sha256,privateBase.sha256);
    await service.revoke('test-admin','a','bob');
    await assert.rejects(service.read('test-writer','a'),{code:'ACCESS_DENIED'});
    await store.close(); store=null;
    reopened=await openProjectStore(a);
    assert.equal((await reopened.read()).sha256,latest.sha256);
    const restored=await reopened.restorePrevious(latest.sha256);
    assert.equal(restored.sha256,base.sha256);
  } finally {
    try { await reopened?.close(); }
    finally { try { await store?.close(); } finally {
      try { await other?.close(); } finally { await rm(root,{recursive:true,force:true}); }
    }}
  }
});
