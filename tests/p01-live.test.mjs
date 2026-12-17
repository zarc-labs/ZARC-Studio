// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import test from 'node:test';
import assert from 'node:assert/strict';
import {projectP01Live} from '../desktop/ipc.mjs';
const pin='a'.repeat(64);
function native(sequence){
 const z={adc:10,demand:1,output:1,seq:sequence};
 const e={demand:1,epoch:1,tx_seq:sequence,matched_zone_rx_seq:sequence};
 return {sequence,end_ms:sequence*1000,inputs:{front:{model_adc_input_uv:10},rear:{model_adc_input_uv:10}},
  outputs:{front:z,rear:{...z},body:e,power:{...e},hpc:{grant_observed:true,front_seq:sequence,rear_seq:sequence,bits:3}}};
}
const snapshot=frames=>({schema:'zarc.p01-live-observation/1',project_input_sha256:pin,requested_grants:2,frames,acceptance:'NOT RUN'});
test('provisional native grants advance without campaign digest',()=>{
 const first=projectP01Live(snapshot([native(1)]),pin);
 const second=projectP01Live(snapshot([native(1),native(2)]),pin,first);
 assert.equal(second.frames.length,2);
 assert.equal(second.frames[1].logical_ms,2000);
 assert.equal(second.frames[1].projectInputSha256,pin);
 assert.equal(Object.hasOwn(second.frames[1],'campaignSha256'),false);
 assert.equal(second.acceptance,'NOT RUN');
});
test('refuse foreign, reordered, rewritten and mismatched native observations',()=>{
 const first=projectP01Live(snapshot([native(1)]),pin);
 assert.throws(()=>projectP01Live(snapshot([native(1)]),'b'.repeat(64)));
 assert.throws(()=>projectP01Live(snapshot([native(2)]),pin));
 const changed=native(1);changed.inputs.front.model_adc_input_uv=11;
 assert.throws(()=>projectP01Live(snapshot([changed,native(2)]),pin,first));
 const bad=native(1);bad.outputs.hpc.bits=0;
 assert.throws(()=>projectP01Live(snapshot([bad]),pin));
});
