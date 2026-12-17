// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createSyntheticIdentityProvider,COLLABORATION_ROLES,createSsoAuthenticator} from '../services/sso-identity-provider.mjs';
import {createConfiguredAuthenticator} from '../services/collaboration-credentials.mjs';

const client={clientId:'studio-loopback',redirectUri:'http://127.0.0.1:8760/callback',allowedRoles:['viewer','contributor']};
const NONCE='c'.repeat(32);

const flow=(provider,{roles=['contributor'],subject='engineer-1',audience=client.clientId,now}={})=>{
 const auth=provider.beginAuthorization({clientId:client.clientId,redirectUri:client.redirectUri,subject,nonce:NONCE,requestedRoles:roles});
 assert.equal(auth.ok,true,auth.reason);
 const issued=provider.exchangeCode({code:auth.code,clientId:client.clientId});
 assert.equal(issued.ok,true,issued.reason);
 return provider.validateIdToken(issued.idToken,{audience});
};

test('the provider is a loopback synthetic identity provider, not a production IdP',()=>{
 const provider=createSyntheticIdentityProvider();
 assert.equal(provider.loopbackOnly,true);
 assert.equal(provider.productionIdentityProvider,false);
 assert.equal(provider.issuer,'https://sso.loopback.local');
 assert.throws(()=>createSyntheticIdentityProvider({issuer:'https://id.example.com'}),/production identity providers are not admitted/);
});

test('clients register on loopback redirects only',()=>{
 const provider=createSyntheticIdentityProvider();
 assert.equal(provider.registerClient(client).ok,true);
 assert.throws(()=>provider.registerClient({...client,redirectUri:'https://evil.example.com/cb'}),/external redirects are refused/);
 assert.throws(()=>provider.registerClient({...client,allowedRoles:['superuser']}),/collaboration roles/);
 assert.throws(()=>provider.registerClient(client),/duplicate clientId/);
});

test('the authorization-code flow issues and validates an id_token',()=>{
 const provider=createSyntheticIdentityProvider();
 provider.registerClient(client);
 const valid=flow(provider);
 assert.equal(valid.valid,true);
 assert.equal(valid.claims.sub,'engineer-1');
 assert.equal(valid.claims.aud,client.clientId);
 assert.deepEqual(valid.claims.roles,['contributor']);
 assert.equal(valid.claims.iss,'https://sso.loopback.local');
 // The code is single-use.
 const auth=provider.beginAuthorization({clientId:client.clientId,redirectUri:client.redirectUri,subject:'engineer-2',nonce:'d'.repeat(32),requestedRoles:['viewer']});
 assert.equal(provider.exchangeCode({code:auth.code,clientId:client.clientId}).ok,true);
 assert.equal(provider.exchangeCode({code:auth.code,clientId:client.clientId}).code,'CODE_CONSUMED');
});

test('token validation fails closed on every forged, expired or misbound token',()=>{
 const provider=createSyntheticIdentityProvider();
 provider.registerClient(client);
 // Expired token: one provider, an explicit clock, issued then aged past expiry.
 let clock=1_000_000;
 const timed=createSyntheticIdentityProvider({now:()=>clock});
 timed.registerClient(client);
 const aged=latestToken(timed);
 assert.equal(timed.validateIdToken(aged,{audience:client.clientId}).valid,true);
 clock+=3_700_000;
 assert.equal(timed.validateIdToken(aged,{audience:client.clientId}).code,'EXPIRED');
 // Wrong audience.
 assert.equal(provider.validateIdToken(latestToken(provider),{audience:'another-client'}).code,'AUDIENCE_MISMATCH');
 // Tampered payload: flip a role bit in the claims segment.
 const token=latestToken(provider);
 const parts=token.split('.');
 const claims=JSON.parse(Buffer.from(parts[1],'base64url').toString('utf8'));
 claims.roles=['administrator'];
 parts[1]=Buffer.from(JSON.stringify(claims)).toString('base64url');
 assert.equal(provider.validateIdToken(parts.join('.'),{audience:client.clientId}).code,'INVALID_SIGNATURE');
 // Malformed inputs never throw and never validate.
 for(const bad of ['', 'a.b', 'a.b.c.d', '!!!.???.***']){
  assert.equal(provider.validateIdToken(bad,{audience:client.clientId}).valid,false);
 }
 // Unknown client and redirect mismatch are refused before any code exists.
 assert.equal(provider.beginAuthorization({clientId:'ghost',redirectUri:client.redirectUri,subject:'x',nonce:NONCE,requestedRoles:['viewer']}).code,'UNKNOWN_CLIENT');
 assert.equal(provider.beginAuthorization({clientId:client.clientId,redirectUri:'http://127.0.0.1:9/elsewhere',subject:'x',nonce:NONCE,requestedRoles:['viewer']}).code,'REDIRECT_MISMATCH');
 // Role escalation in the authorization request is refused.
 assert.equal(provider.beginAuthorization({clientId:client.clientId,redirectUri:client.redirectUri,subject:'x',nonce:NONCE,requestedRoles:['administrator']}).code,'ROLE_NOT_ADMITTED');
 // An expired authorization code is refused at exchange.
 let codeClock=5_000_000;
 const codeProvider=createSyntheticIdentityProvider({now:()=>codeClock});
 codeProvider.registerClient(client);
 const grant=codeProvider.beginAuthorization({clientId:client.clientId,redirectUri:client.redirectUri,subject:'x',nonce:NONCE,requestedRoles:['viewer']});
 codeClock+=61_000;
 assert.equal(codeProvider.exchangeCode({code:grant.code,clientId:client.clientId}).code,'CODE_EXPIRED');
});
function latestToken(provider){
 const auth=provider.beginAuthorization({clientId:client.clientId,redirectUri:client.redirectUri,subject:'tamper-check',nonce:'e'.repeat(32),requestedRoles:['contributor']});
 return provider.exchangeCode({code:auth.code,clientId:client.clientId}).idToken;
}

test('role mapping feeds the existing collaboration credential handling without escalation',()=>{
 const provider=createSyntheticIdentityProvider();
 provider.registerClient(client);
 const auth=provider.beginAuthorization({clientId:client.clientId,redirectUri:client.redirectUri,subject:'engineer-1',nonce:NONCE,requestedRoles:['viewer']});
 const issued=provider.exchangeCode({code:auth.code,clientId:client.clientId});
 const validated=provider.validateIdToken(issued.idToken,{audience:client.clientId});
 assert.equal(validated.valid,true);
 // The token carries viewer only; mapping administrator is refused.
 const escalated=provider.toCollaborationCredential(issued.accessToken,validated,'administrator');
 assert.equal(escalated.ok,false);
 assert.match(escalated.reason,/never escalates/);
 const mapped=provider.toCollaborationCredential(issued.accessToken,validated,'viewer');
 assert.equal(mapped.ok,true);
 assert.equal(mapped.role,'viewer');
 // The mapped record authenticates the opaque bearer token through the existing
 // credential registry path.
 const authenticator=createConfiguredAuthenticator({credentials:[mapped.credential]});
 assert.equal(authenticator.authenticate(issued.accessToken),'engineer-1');
 assert.equal(authenticator.authenticate('f'.repeat(64)),null);
 // An unbound or malformed bearer token is refused, never mapped.
 assert.equal(provider.toCollaborationCredential('f'.repeat(64),validated,'viewer').code,'TOKEN_NOT_BOUND');
 assert.equal(provider.toCollaborationCredential('short',validated,'viewer').code,'INVALID_BEARER_TOKEN');
 assert.equal(provider.toCollaborationCredential(issued.accessToken,null,'viewer').code,'UNVALIDATED_TOKEN');
});

test('the bearer authenticator is fail-closed for anything but a fully valid token',()=>{
 const provider=createSyntheticIdentityProvider();
 provider.registerClient(client);
 const gateway=createSsoAuthenticator(provider,{audience:client.clientId});
 const valid=flow(provider);
 const auth=provider.beginAuthorization({clientId:client.clientId,redirectUri:client.redirectUri,subject:'bearer-1',nonce:'a'.repeat(32),requestedRoles:['viewer']});
 const token=provider.exchangeCode({code:auth.code,clientId:client.clientId}).idToken;
 assert.equal(gateway.authenticate(token),'bearer-1');
 assert.equal(gateway.authenticate('not-a-token'),null);
 assert.equal(gateway.authenticate(token.slice(0,-2)+'xx'),null);
 assert.throws(()=>createSsoAuthenticator(null),/synthetic identity provider/);
 assert.ok(COLLABORATION_ROLES.includes('reviewer'));
});