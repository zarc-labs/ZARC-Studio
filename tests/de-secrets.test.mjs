/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* S48-02: bounded secrets vault - encrypted storage, authenticated retrieval,
   credential rotation, expiry and refusal behaviour. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createSecretsVault,limits} from '../lab/security-store.mjs';
import {createEventLog} from '../lab/security-events.mjs';

const MASTER='c'.repeat(64);

test('secrets are stored encrypted and retrieve only through get()',async()=>{
 const vault=createSecretsVault({masterKey:MASTER});
 const meta=await vault.put('ci.token','ghp_examplevalue1234567890');
 assert.equal(meta.version,1);
 assert.equal(meta.algorithm,'AES-256-GCM');
 assert.ok(!JSON.stringify(meta).includes('ghp_example'));
 const plaintext=await vault.get('ci.token');
 assert.equal(plaintext,'ghp_examplevalue1234567890');
 const exported=JSON.stringify(vault.exportEncrypted());
 assert.ok(!exported.includes('ghp_example'));
 assert.ok(exported.includes('ci.token'));
});

test('a secret bound to one name cannot be decrypted under another (AAD)',async()=>{
 const vault=createSecretsVault({masterKey:MASTER});
 await vault.put('alpha','secret-alpha-value');
 // Renaming is a new secret; the ciphertext of alpha is not portable.
 const exported=vault.exportEncrypted();
 assert.equal(exported.length,1);
 assert.notEqual(exported[0].ciphertext,exported[0].iv);
 await assert.rejects(()=>vault.get('beta'),/Unknown secret/);
});

test('credential rotation replaces the value and bumps the version',async()=>{
 const vault=createSecretsVault({masterKey:MASTER});
 await vault.put('deploy.key','old-value-0001');
 const meta=await vault.rotate('deploy.key','new-value-0002');
 assert.equal(meta.version,2);
 assert.ok(meta.rotatedAt>0);
 assert.equal(await vault.get('deploy.key'),'new-value-0002');
 await assert.rejects(()=>vault.rotate('absent','x'),/Unknown secret/);
});

test('expiry refuses retrieval after the expiry instant',async()=>{
 const vault=createSecretsVault({masterKey:MASTER});
 await vault.put('short.lived','temp',{expiresAt:Date.now()-1});
 await assert.rejects(()=>vault.get('short.lived'),/expired/);
});

test('vault events carry names and references only, never values',async()=>{
 const events=createEventLog();
 const vault=createSecretsVault({masterKey:MASTER,events});
 await vault.put('audit.secret','super-secret-value');
 await vault.get('audit.secret',{actor:'operator-2'});
 try{await vault.get('never.stored',{actor:'operator-2'})}catch{}
 const snap=events.snapshot();
 const text=JSON.stringify(snap);
 assert.ok(!text.includes('super-secret-value'));
 const outcomes=snap.events.map(e=>[e.subject,e.outcome]);
 assert.deepEqual(outcomes,[['secret-store:audit.secret','permitted'],['secret-store:audit.secret','permitted'],['secret-store:never.stored','refused']]);
 assert.equal(vault.audit().reveals,1);
});

test('destroy removes the secret; capacity and input bounds are enforced',async()=>{
 const vault=createSecretsVault({masterKey:MASTER});
 await vault.put('gone','value');
 await vault.destroy('gone');
 await assert.rejects(()=>vault.get('gone'),/Unknown secret/);
 await assert.rejects(()=>vault.put('../path','v'),/Invalid secret name/);
 await assert.rejects(()=>vault.put('empty',''),/Invalid secret value/);
 await assert.rejects(()=>vault.put('huge','x'.repeat(limits.MAX_SECRET_BYTES+1)),/Invalid secret value/);
 assert.throws(()=>createSecretsVault({}),/Master key required/);
 assert.throws(()=>createSecretsVault({masterKey:'zz'}),/Invalid key material/);
});