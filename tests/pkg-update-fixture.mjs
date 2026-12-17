/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// Shared fixtures for the packaging update-lifecycle tests. Fixture bytes are
// not a real installation; every root is a temporary virtual install root.
import {mkdirSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {generateSigningKeyPair} from '../tools/release-candidate-signing.mjs';
import {prepareCandidate} from '../tools/update-management.mjs';

export const REV1='a1'.repeat(20);
export const REV2='b2'.repeat(20);
export const FIXED_TIME='2026-12-17T00:00:00.000Z';

export function fixtureKey(){return generateSigningKeyPair();}

// A payload directory with deterministic contents for one revision.
export function makePayload(directory,revision,marker='fixture payload'){
 mkdirSync(directory,{recursive:true});
 mkdirSync(join(directory,'app'),{recursive:true});
 writeFileSync(join(directory,'build-id.txt'),revision+'\n');
 writeFileSync(join(directory,'app','entry.txt'),marker+' '+revision+'\n');
 return directory;
}

export async function candidate(payloadDirectory,revision,key){
 return prepareCandidate({payloadDirectory,revision,keyPem:key.privateKeyPem,issuedAt:FIXED_TIME});
}