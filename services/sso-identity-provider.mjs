/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// COL-019 — SSO integration: loopback virtual identity-provider integration
// (owner decision 2026-12-17, decision 2).
//
// A LOCAL SYNTHETIC OIDC-STYLE PROVIDER for authorized virtual targets: an
// authorization-code flow (begin -> code -> token exchange -> id_token), token
// issuance and validation, and role mapping into the existing collaboration
// credential handling. NO production identity provider is integrated and no
// external identity assurance is claimed; the provider binds to loopback
// identities only and refuses every non-loopback registration.
//
// Fail-closed token validation: every malformed, forged, expired, misbound or
// wrongly-audience'd token comes back as {valid:false, code, reason}. Nothing
// in this module ever returns a valid result for a token it cannot fully check.

import {createHash,generateKeyPairSync,sign,verify} from 'node:crypto';
import {createConfiguredAuthenticator} from './collaboration-credentials.mjs';

export const SSO_SCHEMA = 'zarc-studio.synthetic-sso/1';

// Parity with the collaboration role vocabulary in services/collaboration-metadata.mjs;
// an id_token claim outside this set is never mapped into a collaboration credential.
export const COLLABORATION_ROLES = Object.freeze(['viewer', 'contributor', 'reviewer', 'administrator']);

export const SSO_LIMITS = Object.freeze({
  clients: 16,
  codeTtlMs: 60_000,
  tokenTtlMs: 3_600_000,
  idLength: 64,
  maxRolesPerToken: 4
});

// Loopback-only admission: the redirect registry and the issuer are synthetic.
const LOOPBACK_REDIRECT = /^http:\/\/127\.0\.0\.1(:\d+)?\/[A-Za-z0-9._\/-]*$/;
const LOOPBACK_ISSUER = /^https:\/\/sso\.loopback\.local\/?$/;

const fail = message => { throw new TypeError(message); };
const require = (ok, message) => { if (!ok) fail(message); };
const id = value => typeof value === 'string' && value.length <= SSO_LIMITS.idLength && /^[A-Za-z0-9][A-Za-z0-9._:-]*$/.test(value);
const hex = (value, length) => typeof value === 'string' && new RegExp('^[a-f0-9]{' + length + '}$').test(value);
const exact = (value, keys) => value !== null && typeof value === 'object' && !Array.isArray(value) &&
  Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));

const b64url = bytes => Buffer.from(bytes).toString('base64url');
const sha256 = value => createHash('sha256').update(value, 'utf8').digest('hex');

export function createSyntheticIdentityProvider({ issuer = 'https://sso.loopback.local', now = Date.now } = {}) {
  require(typeof now === 'function', 'a clock function is required');
  if (typeof issuer !== 'string' || !LOOPBACK_ISSUER.test(issuer))
    fail('the synthetic provider issuer must be the loopback identity https://sso.loopback.local; production identity providers are not admitted');
  // Keys are generated per environment and never committed; this provider holds
  // them in memory only and exports the public half for local validation.
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const publicKeyPem = publicKey.export({ type: 'spki', format: 'pem' });
  const clients = new Map();
  const codes = new Map();
  const accessTokens = new Map();
  let sequence = 0;
  // Opportunistic expiry sweep: `codes` and `accessTokens` would otherwise grow
  // without bound for the life of the process (unlike `clients`, which is capped
  // at SSO_LIMITS.clients). Each issuance drops entries the read path would
  // already reject; the read-path expiry checks remain the authority for any
  // entry not yet swept, so no observable refusal changes.
  const sweepExpired = (map, rejected) => {
    const time = now();
    for (const [key, entry] of map) if (rejected(entry, time)) map.delete(key);
  };

  return Object.freeze({
    schema: SSO_SCHEMA,
    loopbackOnly: true,
    productionIdentityProvider: false,
    issuer,
    publicKeyPem,

    registerClient({ clientId, redirectUri, allowedRoles } = {}) {
      if (!id(clientId)) fail('clientId must be a bounded identifier');
      if (typeof redirectUri !== 'string' || !LOOPBACK_REDIRECT.test(redirectUri))
        fail('redirectUri must be a loopback http://127.0.0.1 URL; external redirects are refused');
      if (!Array.isArray(allowedRoles) || !allowedRoles.length || allowedRoles.length > SSO_LIMITS.maxRolesPerToken ||
          !allowedRoles.every(role => COLLABORATION_ROLES.includes(role)) || new Set(allowedRoles).size !== allowedRoles.length)
        fail('allowedRoles must name distinct collaboration roles');
      if (clients.size >= SSO_LIMITS.clients && !clients.has(clientId)) fail('the client limit is exhausted');
      if (clients.has(clientId)) fail('duplicate clientId');
      clients.set(clientId, { clientId, redirectUri, allowedRoles: [...allowedRoles] });
      return { ok: true, clientId, redirectUri };
    },

    beginAuthorization({ clientId, redirectUri, subject, nonce, requestedRoles } = {}) {
      const client = clients.get(clientId);
      if (!client) return { ok: false, code: 'UNKNOWN_CLIENT', reason: 'unknown clientId' };
      if (typeof redirectUri !== 'string' || redirectUri !== client.redirectUri)
        return { ok: false, code: 'REDIRECT_MISMATCH', reason: 'redirectUri does not match the registered loopback redirect' };
      if (!id(subject)) return { ok: false, code: 'INVALID_SUBJECT', reason: 'subject must be a bounded identifier' };
      if (!hex(nonce, 32)) return { ok: false, code: 'INVALID_NONCE', reason: 'nonce must be a 32-hexadecimal single-use value' };
      if (!Array.isArray(requestedRoles) || !requestedRoles.length || !requestedRoles.every(role => client.allowedRoles.includes(role)))
        return { ok: false, code: 'ROLE_NOT_ADMITTED', reason: 'requestedRoles must be a subset of the client allowedRoles; role escalation is refused' };
      const code = sha256(clientId + ':' + subject + ':' + nonce + ':' + (sequence++)).slice(0, 32);
      sweepExpired(codes, (entry, time) => time > entry.expiresAt);
      codes.set(code, { clientId, subject, nonce, roles: [...requestedRoles], expiresAt: now() + SSO_LIMITS.codeTtlMs, consumed: false });
      return { ok: true, code, redirectUri, state: sha256(clientId + nonce).slice(0, 16), expiresAt: now() + SSO_LIMITS.codeTtlMs };
    },

    exchangeCode({ code, clientId } = {}) {
      const grant = codes.get(code);
      if (!grant || grant.clientId !== clientId) return { ok: false, code: 'INVALID_GRANT', reason: 'the authorization code is unknown or bound to another client' };
      if (grant.consumed) return { ok: false, code: 'CODE_CONSUMED', reason: 'the authorization code is single-use and was already exchanged' };
      if (now() > grant.expiresAt) return { ok: false, code: 'CODE_EXPIRED', reason: 'the authorization code expired before exchange' };
      grant.consumed = true;
      const issuedAt = now();
      const expiresAt = issuedAt + SSO_LIMITS.tokenTtlMs;
      const header = { alg: 'EdDSA', typ: 'JWT' };
      const claims = { iss: issuer, aud: clientId, sub: grant.subject, iat: issuedAt, exp: expiresAt, nonce: grant.nonce, roles: grant.roles };
      const signingInput = b64url(JSON.stringify(header)) + '.' + b64url(JSON.stringify(claims));
      const signature = sign(null, Buffer.from(signingInput, 'utf8'), privateKey).toString('base64url');
      // An opaque hexadecimal bearer token accompanies the id_token; it is the
      // value the existing collaboration credential registry can authenticate,
      // because that registry admits 64-hexadecimal tokens only.
      const accessToken = sha256(clientId + ':' + grant.subject + ':' + grant.nonce + ':' + issuedAt + ':' + (sequence++)).slice(0, 64);
      sweepExpired(accessTokens, (entry, time) => time >= entry.expiresAt);
      accessTokens.set(accessToken, { subject: grant.subject, clientId, expiresAt, roles: [...grant.roles] });
      return { ok: true, tokenType: 'Bearer', idToken: signingInput + '.' + signature, accessToken, expiresAt, roles: grant.roles };
    },

    validateIdToken(token, { audience } = {}) {
      if (typeof token !== 'string' || token.length > 4096) return { valid: false, code: 'MALFORMED_TOKEN', reason: 'the token is not a bounded string' };
      const parts = token.split('.');
      if (parts.length !== 3 || parts.some(part => !part)) return { valid: false, code: 'MALFORMED_TOKEN', reason: 'the token must carry exactly three segments' };
      let header, claims;
      try {
        header = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8'));
        claims = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
      } catch {
        return { valid: false, code: 'MALFORMED_TOKEN', reason: 'the token segments are not base64url JSON' };
      }
      if (!exact(header, ['alg', 'typ']) || header.alg !== 'EdDSA' || header.typ !== 'JWT')
        return { valid: false, code: 'UNSUPPORTED_ALGORITHM', reason: 'only EdDSA JWT tokens are admitted' };
      if (!exact(claims, ['iss', 'aud', 'sub', 'iat', 'exp', 'nonce', 'roles']))
        return { valid: false, code: 'INVALID_CLAIMS', reason: 'the token claims must carry exactly iss, aud, sub, iat, exp, nonce and roles' };
      if (!Buffer.from(parts[2], 'base64url').length || Buffer.from(parts[2], 'base64url').toString('base64url') !== parts[2])
        return { valid: false, code: 'MALFORMED_SIGNATURE', reason: 'the signature segment is not canonical base64url' };
      if (!verify(null, Buffer.from(parts[0] + '.' + parts[1], 'utf8'), publicKey, Buffer.from(parts[2], 'base64url')))
        return { valid: false, code: 'INVALID_SIGNATURE', reason: 'the token signature does not verify against the provider key' };
      if (claims.iss !== issuer) return { valid: false, code: 'ISSUER_MISMATCH', reason: 'the token issuer is not the loopback synthetic provider' };
      if (typeof audience !== 'string' || claims.aud !== audience)
        return { valid: false, code: 'AUDIENCE_MISMATCH', reason: 'the token audience does not match the validating audience' };
      if (!Number.isSafeInteger(claims.iat) || !Number.isSafeInteger(claims.exp) || claims.exp <= claims.iat)
        return { valid: false, code: 'INVALID_TIMESTAMPS', reason: 'the token timestamps are not an ordered integer pair' };
      const time = now();
      if (time < claims.iat) return { valid: false, code: 'NOT_YET_VALID', reason: 'the token is not valid before its issued-at time' };
      if (time >= claims.exp) return { valid: false, code: 'EXPIRED', reason: 'the token expired' };
      if (!hex(claims.nonce, 32)) return { valid: false, code: 'INVALID_NONCE', reason: 'the token nonce is not a 32-hexadecimal value' };
      if (!Array.isArray(claims.roles) || !claims.roles.length || !claims.roles.every(role => COLLABORATION_ROLES.includes(role)))
        return { valid: false, code: 'INVALID_ROLES', reason: 'the token roles are outside the collaboration role set' };
      if (!id(claims.sub)) return { valid: false, code: 'INVALID_SUBJECT', reason: 'the token subject is not a bounded identifier' };
      return { valid: true, claims: { ...claims, roles: [...claims.roles] } };
    },

    // Role mapping into the existing collaboration credential handling: a validated
    // id_token becomes one credential-registry record consumed by
    // createConfiguredAuthenticator from services/collaboration-credentials.mjs.
    // Role mapping into the existing collaboration credential handling: the
    // provider's opaque bearer token becomes one credential-registry record
    // consumed by createConfiguredAuthenticator from
    // services/collaboration-credentials.mjs, and the mapped collaboration role
    // must be a role the fully validated id_token itself carries — the mapping
    // never escalates and never mints a record for an unbound token.
    toCollaborationCredential(accessToken, validated, role) {
      if (typeof accessToken !== 'string' || !hex(accessToken, 64))
        return { ok: false, code: 'INVALID_BEARER_TOKEN', reason: 'the bearer token must be the 64-hexadecimal token issued at exchange' };
      if (!validated || validated.valid !== true)
        return { ok: false, code: 'UNVALIDATED_TOKEN', reason: 'a credential is mapped only from a fully validated id_token' };
      if (!COLLABORATION_ROLES.includes(role))
        return { ok: false, code: 'ROLE_NOT_MAPPED', reason: 'the requested role is outside the collaboration role set' };
      if (!validated.claims.roles.includes(role))
        return { ok: false, code: 'ROLE_NOT_MAPPED', reason: 'the token does not carry the requested role; mapping never escalates' };
      const grant = accessTokens.get(accessToken);
      if (!grant || grant.subject !== validated.claims.sub || grant.clientId !== validated.claims.aud)
        return { ok: false, code: 'TOKEN_NOT_BOUND', reason: 'the bearer token is not bound to the validated id_token subject and audience' };
      if (now() >= grant.expiresAt)
        return { ok: false, code: 'EXPIRED', reason: 'the bearer token expired before the credential was mapped' };
      return { ok: true, role, credential: { subject: grant.subject, tokenSha256: sha256(accessToken), expiresAt: grant.expiresAt } };
    },

    // Convenience: authenticate a bearer SSO token for one audience. Fail-closed —
    // anything but a fully valid, in-audience token returns null.
    authenticateBearer(token, { audience } = {}) {
      const result = this.validateIdToken(token, { audience });
      return result.valid ? result.claims.sub : null;
    }
  });
}

// Wire a validated synthetic provider into the existing credential authenticator so
// collaboration authorization consumes SSO-issued tokens without a second registry.
export function createSsoAuthenticator(provider, { audience, now = Date.now } = {}) {
  require(provider && typeof provider.validateIdToken === 'function', 'a synthetic identity provider is required');
  return Object.freeze({
    authenticate(token) {
      const result = provider.validateIdToken(token, { audience });
      return result.valid ? result.claims.sub : null;
    }
  });
}

export { createConfiguredAuthenticator };