#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2027 ZARC Labs
// Secure, offline React candidate launch. Native capabilities are not configured.
import {randomBytes,randomUUID} from 'node:crypto';
import {parseArgs} from 'node:util';
import {createWorkspaceServer} from '../../desktop/main.mjs';
const {values}=parseArgs({options:{port:{type:'string',default:'8760'}}});
const port=Number(values.port);
if(!Number.isInteger(port)||port<1||port>65535)throw Error('Use an explicit local port from 1 to 65535');
const scope=Object.freeze({workspaceId:randomUUID(),projectId:'offline-reference',sessionGeneration:0});
const deny=()=>{throw Error('Native provider not configured in offline React launch')};
const router=Object.freeze({profileIds:[],getScope:()=>scope,invoke:deny,observe:deny,recoverable:deny,recover:deny,hasPending:()=>false,close:()=>{}});
const host=await createWorkspaceServer({router,scope,token:randomBytes(32).toString('hex'),port,frontend:'next'});
console.log('ZARC Studio React workbench: '+host.url);
let stopping=false;
function stop(){if(stopping)return;stopping=true;host.close().catch(error=>{console.error(error.message);process.exitCode=1})}
process.on('SIGINT',stop);process.on('SIGTERM',stop);
