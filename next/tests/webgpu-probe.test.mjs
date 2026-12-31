// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2026 ZARC Labs
import test from "node:test";
import assert from "node:assert/strict";
import {probeWebGPU} from "../src/webgpu-probe.ts";
test("no adapter or API never claims physical qualification",async()=>{
 for(const gpu of [undefined,{requestAdapter:async()=>null}]){
  const r=await probeWebGPU(gpu);assert.equal(r.status,"UNAVAILABLE");assert.equal(r.hardwareQualification,"NOT_RUN");
 }
});
function fixture(values){
 const destroyed=[],calls=[];
 const buffer=(role)=>({destroy:()=>destroyed.push(role),mapAsync:async()=>{},getMappedRange:()=>new Uint32Array(values).buffer,unmap:()=>calls.push("unmap")});
 const pass={setPipeline(){},setBindGroup(){},dispatchWorkgroups(n){calls.push(n)},end(){}};
 const device={destroy:()=>destroyed.push("device"),createBuffer:desc=>buffer(desc.usage),createShaderModule:()=>({}),createComputePipelineAsync:async()=>({getBindGroupLayout:()=>({})}),createBindGroup:()=>({}),createCommandEncoder:()=>({beginComputePass:()=>pass,copyBufferToBuffer(){},finish:()=>({})}),queue:{submit:()=>calls.push("submit")}};
 return {gpu:{requestAdapter:async()=>({info:{isFallbackAdapter:true},requestDevice:async()=>device})},destroyed,calls};
}
test("readback must match independently known values; software status is retained",async()=>{
 for(const values of [[7,10,13,16],[7,10,0,16]]){
  const f=fixture(values),r=await probeWebGPU(f.gpu);assert.equal(r.status,values[2]===13?"FUNCTIONAL_PASS":"FAIL");assert.equal(r.reportedFallback,true);assert.equal(r.hardwareQualification,"NOT_RUN");assert.deepEqual(f.destroyed,[132,9,"device"]);assert.deepEqual(f.calls,[1,"submit","unmap"]);
 }
});
test("probe timeout never produces a pass",async()=>{
 const r=await probeWebGPU({requestAdapter:()=>new Promise(()=>{})},5);assert.equal(r.status,"FAIL");assert.match(r.detail,/timed out/);
});
