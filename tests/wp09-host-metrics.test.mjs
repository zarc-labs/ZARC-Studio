// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import os from 'node:os';
import {readLinuxGpu,sampleLinuxProcess} from '../tools/wp09-host-metrics.mjs';

test('Linux GPU counters retain measured device values and mark missing/invalid values unavailable',{skip:os.platform()!=='linux'},()=>{
 const root=mkdtempSync(join(os.tmpdir(),'wp09-gpu-'));
 try{
  const path=join(root,'card0','device');mkdirSync(path,{recursive:true});
  for(const [name,value] of Object.entries({vendor:'0x1002',device:'0x1234',gpu_busy_percent:'37',mem_info_vram_used:'1048576',mem_info_vram_total:'8388608'}))writeFileSync(join(path,name),value);
  const a=readLinuxGpu(root);assert.equal(a.length,1);assert.equal(a[0].gpuBusyPercent,37);assert.equal(a[0].vramUsedBytes,1048576);assert.match(a[0].scope,/device-wide/);
  writeFileSync(join(path,'gpu_busy_percent'),'101');rmSync(join(path,'mem_info_vram_used'));
  const b=readLinuxGpu(root);assert.equal(b[0].gpuBusyPercent,null);assert.equal(b[0].vramUsedBytes,null);
  assert.deepEqual(readLinuxGpu(join(root,'absent')),[]);
 }finally{rmSync(root,{recursive:true,force:true});}
});
test('Linux process sampler returns process counters without assuming CPU tick rate',{skip:os.platform()!=='linux'},()=>{
 const value=sampleLinuxProcess(process.pid);assert.equal(value.pid,process.pid);assert.ok(value.rssBytes>0);assert.ok(value.userCpuTicks>=0);assert.ok(value.systemCpuTicks>=0);assert.equal(sampleLinuxProcess(-1),null);
});
