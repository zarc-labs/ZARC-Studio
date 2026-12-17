// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {request, Agent} from 'node:http';
import {createCollaborationService} from '../services/collaboration.mjs';
import {createCollaborationHttpServer, createConfiguredAuthenticator} from '../services/collaboration-http.mjs';

const hash = text => createHash('sha256').update(text).digest('hex');
const tokens = {alice:'a'.repeat(64), bob:'b'.repeat(64), reviewer:'c'.repeat(64),
  viewer:'d'.repeat(64), outsider:'e'.repeat(64)};
function store(name) {
  let text = JSON.stringify({name});
  const read = () => ({state:'VALID', sha256:hash(text), project:JSON.parse(text)});
  return {async read() { return read(); }, async save(next, expected) {
    if (hash(text) !== expected) throw Error('Stale project revision: reload before writing');
    JSON.parse(next);
    const changed = text !== next;
    text = next;
    return {...read(), changed, durability:'TEST_FIXTURE'};
  }};
}
function client(origin, token) {
  const agent = new Agent({keepAlive:true});
  return {
    close:() => agent.destroy(),
    call(action, body, extraHeaders = {}) {
      return new Promise((resolve,reject) => {
        const data = JSON.stringify(body);
        const req = request(origin + '/api/v1/collaboration/' + action, {
          method:'POST', agent, headers:{'Content-Type':'application/json',
            'Content-Length':Buffer.byteLength(data), ...(token ? {Authorization:'Bearer ' + token} : {}),
            ...extraHeaders}
        }, res => {
          const chunks = [];
          res.on('data', chunk => chunks.push(chunk));
          res.on('end', () => resolve({status:res.statusCode, body:JSON.parse(Buffer.concat(chunks).toString())}));
          res.on('error',reject);
        });
        req.on('error',reject);
        req.end(data);
      });
    }
  };
}
async function fixture(t) {
  let time = 100;
  const auth = createConfiguredAuthenticator({
    credentials:Object.entries(tokens).map(([subject,token]) => ({subject,tokenSha256:hash(token),expiresAt:200})),
    now:() => time
  });
  const a = store('Shared'), b = store('Private');
  const service = createCollaborationService({enabled:true, authenticate:auth.authenticate, projects:[
    {id:'shared', store:a, members:[{subject:'alice',role:'administrator'},{subject:'bob',role:'contributor'},
      {subject:'reviewer',role:'reviewer'},{subject:'viewer',role:'viewer'}]},
    {id:'private', store:b, members:[{subject:'outsider',role:'administrator'}]}
  ]});
  const host = await createCollaborationHttpServer({enabled:true,service});
  const clients = Object.fromEntries([...Object.entries(tokens),['anonymous',null]]
    .map(([name,token]) => [name,client(host.origin,token)]));
  t.after(async () => {for (const c of Object.values(clients)) c.close(); await host.close();});
  return {clients, auth, advance:() => {time=200;}, a, b};
}

test('collaboration remains disabled without explicit authorization', async () => {
  assert.equal(createCollaborationService(),null);
  assert.equal(await createCollaborationHttpServer(),null);
  assert.throws(() => createCollaborationService({enabled:true}), /configuration/);
  const same = store('A');
  assert.throws(() => createCollaborationService({enabled:true,authenticate:()=>null,projects:[
    {id:'a',store:same,members:[{subject:'alice',role:'administrator'}]},
    {id:'b',store:same,members:[{subject:'alice',role:'administrator'}]}
  ]}), /project configuration/);
});

test('two independent HTTP clients contend; offline edit requires explicit conflict resolution', async t => {
  const {clients:{alice,bob}} = await fixture(t);
  const p = {projectId:'shared'};
  const a = await alice.call('read',p), b = await bob.call('read',p);
  assert.equal(a.status,200); assert.equal(b.status,200);
  assert.equal(a.body.sha256,b.body.sha256);
  const revision = a.body.sha256;
  const proposal = name => ({...p,expectedSha256:revision,text:JSON.stringify({name})});
  const results = await Promise.all([alice.call('commit',proposal('A')),bob.call('commit',proposal('B'))]);
  assert.deepEqual(results.map(x=>x.status).sort(),[200,409]);
  const winner = results.find(x=>x.status===200).body;
  assert.equal(winner.previousSha256,revision);
  assert.equal(winner.subject,results[0].status===200?'alice':'bob');
  assert.equal(winner.changed,true);
  assert.equal((await alice.call('read',p)).body.sha256,winner.sha256);

  // Simulate an offline edit created against the original base. Reconnect with
  // a fresh transport connection; stale data must not silently overwrite.
  bob.close();
  assert.equal((await bob.call('commit',proposal('Offline'))).status,409);
  const reloaded = await bob.call('read',p);
  const resolved = await bob.call('commit',{...p,expectedSha256:reloaded.body.sha256,
    text:JSON.stringify({name:'Manually resolved'})});
  assert.equal(resolved.status,200);
  assert.equal(resolved.body.subject,'bob');
  assert.equal(resolved.body.previousSha256,winner.sha256);
  assert.equal((await alice.call('read',p)).body.project.name,'Manually resolved');
});

test('server denies anonymous, wrong role, forged attribution, revoked membership and cross-project access', async t => {
  const {clients:{alice,bob,reviewer,viewer,outsider,anonymous},auth,advance,b} = await fixture(t);
  const p = {projectId:'shared'};
  assert.equal((await anonymous.call('read',p)).status,401);
  assert.equal((await outsider.call('read',p)).status,403);
  assert.equal((await outsider.call('read',{projectId:'unknown'})).status,403);
  assert.equal((await outsider.call('read',{projectId:'private'})).status,200);
  assert.equal((await alice.call('read',{projectId:'private'})).status,403);
  assert.equal((await alice.call('read',p,{Origin:'https://example.test'})).status,403);
  const base = (await alice.call('read',p)).body.sha256;
  const edit = {...p,expectedSha256:base,text:JSON.stringify({name:'Change'})};
  for (const c of [viewer,reviewer]) {
    assert.equal((await c.call('read',p)).status,200);
    assert.equal((await c.call('commit',edit)).status,403);
  }
  assert.equal((await bob.call('commit',{...edit,subject:'alice'})).status,400);
  assert.equal((await bob.call('revoke',{...p,subject:'alice'})).status,403);
  assert.equal((await alice.call('revoke',{...p,subject:'alice'})).status,400);
  assert.equal((await alice.call('revoke',{...p,subject:'bob'})).body.revoked,true);
  bob.close();
  assert.equal((await bob.call('read',p)).status,403);
  assert.equal((await bob.call('commit',edit)).status,403);
  assert.equal((await alice.call('commit',{...edit,projectId:'private'})).status,403);
  assert.equal((await b.read()).project.name,'Private');
  assert.equal((await alice.call('read',p)).body.sha256,base);
  assert.equal(auth.revoke(hash(tokens.viewer)),true);
  assert.equal((await viewer.call('read',p)).status,403);
  advance();
  assert.equal((await alice.call('read',p)).status,403);
});
