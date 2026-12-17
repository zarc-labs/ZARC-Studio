// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import test from 'node:test';
import assert from 'node:assert/strict';
import {parseDrmClient,collectDrmClients,sampleProcessDrm,drmEngineDeltas} from '../tools/wp09-drm-clients.mjs';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import os from 'node:os';
const fixture=(id=7,busy=1000000,device='0000:03:00.0')=>['drm-driver: amdgpu','drm-client-id: '+id,'drm-pdev: '+device,'drm-engine-gfx: '+busy+' ns','drm-engine-capacity-gfx: 2','drm-resident-vram: 2 MiB','drm-memory-vram: 999 KiB','drm-shared-vram: 512 KiB','drm-total-gtt: 10 KiB','drm-client-name: DO NOT RETAIN','pos: 0'].join('\n');
test('DRM counters respect units, aliases, and privacy',()=>{
 const p=parseDrmClient(fixture());assert.equal(p.driver,'amdgpu');assert.deepEqual(p.engines,[{name:'gfx',busyNs:1000000,capacity:2}]);assert.deepEqual(p.memory,[{kind:'resident',region:'vram',bytes:2097152},{kind:'shared',region:'vram',bytes:524288},{kind:'total',region:'gtt',bytes:10240}]);
 assert.ok(!JSON.stringify(p).includes('DO NOT RETAIN'));assert.equal(parseDrmClient('ordinary file'),null);assert.equal(parseDrmClient(fixture()+'\ndrm-client-id: 9'),null);assert.equal(parseDrmClient(fixture().replace('amdgpu','bad driver')),null);
 assert.equal(parseDrmClient(fixture().replace('1000000 ns','1000000 ticks')).engines.length,0);
 assert.equal(parseDrmClient(fixture().replace('2 MiB','999999999999999999999 MiB')).memory[0].bytes,1022976);
});
test('deduplicate shared file descriptors without aggregating memory regions',()=>{
 const rows=collectDrmClients([{pid:42,text:fixture()},{pid:42,text:fixture()},{pid:43,text:fixture()},{pid:43,text:fixture(7,1000000,'0000:04:00.0')},{pid:0,text:fixture(8)}]);
 assert.equal(rows.length,2);assert.deepEqual(rows[0].pids,[42,43]);assert.deepEqual(rows[1].pids,[43]);
 const before={elapsedMs:100,clients:rows},after={elapsedMs:200,clients:collectDrmClients([{pid:42,text:fixture(7,101000000)}])};
 const delta=drmEngineDeltas(before,after);assert.equal(delta.length,1);assert.equal(delta[0].busyDeltaNs,100000000);assert.equal(delta[0].normalizedEnginePercent,50);
 assert.deepEqual(drmEngineDeltas(null,after),[]);assert.deepEqual(drmEngineDeltas(after,before),[]);
 assert.deepEqual(drmEngineDeltas(before,{elapsedMs:200,clients:collectDrmClients([{pid:99,text:fixture(7,101000000)}])}),[]);
 assert.deepEqual(drmEngineDeltas(after,{elapsedMs:300,clients:rows}),[]);
 const noCapacity={elapsedMs:200,clients:collectDrmClients([{pid:42,text:fixture(7,101000000).replace('drm-engine-capacity-gfx: 2','')}])};
 assert.equal(drmEngineDeltas(before,noCapacity)[0].normalizedEnginePercent,null);
});
test('fdinfo scan is bounded to explicitly selected PIDs',{skip:os.platform()!=='linux'},()=>{
 const root=mkdtempSync(join(os.tmpdir(),'wp09-drm-'));
 try{for(const pid of [42,43]){const dir=join(root,String(pid),'fdinfo');mkdirSync(dir,{recursive:true});writeFileSync(join(dir,'4'),fixture(pid));writeFileSync(join(dir,'5'),'ordinary file');}
 const sample=sampleProcessDrm([42,99],{root,clock:()=>100});assert.equal(sample.status,'MEASURED_DRM_CLIENT_COUNTERS');assert.deepEqual(sample.clients.map(x=>x.pids),[[42]]);assert.deepEqual(sample.unavailable,[99]);assert.equal(sample.scanDurationMs,0);
 assert.throws(()=>sampleProcessDrm([0],{root}));assert.throws(()=>sampleProcessDrm(Array(129).fill(42),{root}));assert.equal(sampleProcessDrm([99],{root}).status,'NOT MEASURABLE');
 }finally{rmSync(root,{recursive:true,force:true});}
});
