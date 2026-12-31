// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2026 ZARC Labs
export type ProbeReport={status:"UNAVAILABLE"|"FAIL"|"FUNCTIONAL_PASS";observedAt:string;reportedFallback:boolean|null;values:number[];detail:string;hardwareQualification:"NOT_RUN"};
/** Independent functional compute/readback only; an adapter can be virtual or software. */
export async function probeWebGPU(gpu:GPU|undefined, timeoutMs=10000):Promise<ProbeReport>{
 const report:ProbeReport={status:"UNAVAILABLE",observedAt:new Date().toISOString(),reportedFallback:null,values:[],detail:"WebGPU API unavailable",hardwareQualification:"NOT_RUN"};
 if(!gpu)return report;
 let device:GPUDevice|undefined,storage:GPUBuffer|undefined,readback:GPUBuffer|undefined,expired=false,timer:ReturnType<typeof setTimeout>|undefined;
 const operation=async()=>{
  const adapter=await gpu.requestAdapter({powerPreference:"high-performance"});
  if(expired)return;
  if(!adapter){report.detail="No WebGPU adapter admitted";return}
  const reported=adapter as unknown as {info?:{isFallbackAdapter?:boolean};isFallbackAdapter?:boolean};
  report.reportedFallback=reported.info?.isFallbackAdapter??reported.isFallbackAdapter??null;
  const acquired=await adapter.requestDevice();
  if(expired){acquired.destroy();return}
  device=acquired;
  storage=device.createBuffer({size:16,usage:128|4,mappedAtCreation:false});
  readback=device.createBuffer({size:16,usage:1|8,mappedAtCreation:false});
  const shader=device.createShaderModule({code:"@group(0) @binding(0) var<storage, read_write> output: array<u32>; @compute @workgroup_size(4) fn main(@builtin(global_invocation_id) id: vec3<u32>) { output[id.x] = 7u + id.x * 3u; }"});
  const pipeline=await device.createComputePipelineAsync({layout:"auto",compute:{module:shader,entryPoint:"main"}});
  if(expired)return;
  const group=device.createBindGroup({layout:pipeline.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer:storage}}]});
  const encoder=device.createCommandEncoder(),pass=encoder.beginComputePass();
  pass.setPipeline(pipeline);pass.setBindGroup(0,group);pass.dispatchWorkgroups(1);pass.end();
  encoder.copyBufferToBuffer(storage,0,readback,0,16);device.queue.submit([encoder.finish()]);
  await readback.mapAsync(1);
  if(expired)return;
  report.values=Array.from(new Uint32Array(readback.getMappedRange()));readback.unmap();
  report.status=report.values.length===4&&report.values.every((v,i)=>v===7+i*3)?"FUNCTIONAL_PASS":"FAIL";
  report.detail=report.status==="FUNCTIONAL_PASS"?"Compute and readback matched the expected vector":"Readback mismatch";
 };
 try{await Promise.race([operation(),new Promise<never>((_,reject)=>{timer=setTimeout(()=>reject(Error("WebGPU probe timed out")),timeoutMs)})])}
 catch(e){report.status="FAIL";report.detail=String(e)}
 finally{expired=true;if(timer!==undefined)clearTimeout(timer);storage?.destroy();readback?.destroy();device?.destroy()}
 return {...report,values:[...report.values]};
}
