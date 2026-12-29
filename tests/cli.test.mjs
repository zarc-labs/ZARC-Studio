// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdtempSync,writeFileSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {MAX_PROJECT_BYTES,parseProject} from '../lab/project.mjs';

const cli=fileURLToPath(new URL('../cli/main.mjs',import.meta.url));
const call=(...args)=>spawnSync(process.execPath,[cli,...args],{encoding:'utf8',timeout:15000});
const createArgs=['project','create','--name','Fleet CLI','--kind','EV','--architecture','zonal'];

test('CLI help is discoverable and unknown commands fail with a diagnostic',()=>{
  const help=call('--help');
  assert.equal(help.status,0,help.stderr);
  assert.match(help.stdout,/project create/);
  assert.match(help.stdout,/project validate/);
  const unknown=call('unknown');
  assert.equal(unknown.status,1);
  assert.equal(unknown.stdout,'');
  assert.match(unknown.stderr,/Unknown command/);
});

test('project creation reuses the admitted model and is reproducible',()=>{
  const first=call(...createArgs),second=call(...createArgs);
  assert.equal(first.status,0,first.stderr);
  assert.equal(second.status,0,second.stderr);
  assert.equal(first.stdout,second.stdout);
  const project=parseProject(first.stdout);
  assert.equal(project.name,'Fleet CLI');
  assert.equal(project.kind,'EV');
  assert.equal(project.architecture,'zonal');
});

test('invalid or ambiguous options are rejected without a project result',()=>{
  for (const args of [
    ['project','create','--name','Missing'],
    [...createArgs,'--name','Duplicate'],
    [...createArgs,'--extra','Unknown'],
    ['project','create','--name','Bad','--kind','Unknown','--architecture','zonal'],
  ]) {
    const result=call(...args);
    assert.equal(result.status,1,result.stderr);
    assert.equal(result.stdout,'');
    assert.match(result.stderr,/studio:/);
  }
});

test('validation reads a portable project without mutating its bytes',()=>{
  const dir=mkdtempSync(join(tmpdir(),'studio-cli-'));
  try {
    const created=call(...createArgs);
    assert.equal(created.status,0,created.stderr);
    const file=join(dir,'project.json');
    writeFileSync(file,created.stdout);
    const result=call('project','validate',file);
    assert.equal(result.status,0,result.stderr);
    assert.deepEqual(JSON.parse(result.stdout),{valid:true,version:1,name:'Fleet CLI',kind:'EV',architecture:'zonal',scope:'LOCAL CONFIGURATION ONLY'});
    assert.equal(readFileSync(file,'utf8'),created.stdout);
  } finally {rmSync(dir,{recursive:true,force:true});}
});

test('validation refuses invalid JSON, encoding, oversized and missing files',()=>{
  const dir=mkdtempSync(join(tmpdir(),'studio-cli-'));
  try {
    const file=join(dir,'bad.json');
    for (const [bytes,pattern] of [
      ['{bad',/Malformed project JSON/],
      [Buffer.from([0xff]),/utf-8/i],
      [Buffer.alloc(MAX_PROJECT_BYTES+1,0x20),/2,000,000-byte/],
    ]) {
      writeFileSync(file,bytes);
      const result=call('project','validate',file);
      assert.equal(result.status,1,result.stderr);
      assert.equal(result.stdout,'');
      assert.match(result.stderr,pattern);
    }
    const missing=call('project','validate',join(dir,'missing.json'));
    assert.equal(missing.status,1);
    assert.match(missing.stderr,/ENOENT/);
  } finally {rmSync(dir,{recursive:true,force:true});}
});

// Explicit upstream-format fixture only; not native execution.
function p01CampaignFixture(count=2){
 const roles=['front','rear','body','power','hpc'];
 const captures=Object.fromEntries(['hpc-evidence/hpc-uart.log','hpc-evidence/plant-hpc-uart.log','hpc-evidence/renode-console.log','hpc-evidence/plant-console.log','plant-evidence/hpc/grants.jsonl',...roles.slice(0,4).map(r=>'plant-evidence/hpc/'+r+'.uart')].map(p=>[p,'c'.repeat(64)]));
 const nodes=Object.fromEntries(roles.map(r=>[r,{capture:'AVAILABLE',boot_marker_observed:true}]));
 const frames=[],logical=[],endpoints=[];
 for(let sequence=1;sequence<=count;sequence++){
  const front={adc:100,demand:1,output:1,seq:sequence},rear={adc:200,demand:0,output:0,seq:sequence};
  const inputs={front:{model_adc_input_uv:1000},rear:{model_adc_input_uv:2000}},end_ms=sequence*1000;
  const edge=(demand)=>({demand,epoch:1,tx_seq:sequence,matched_zone_rx_seq:sequence});
  frames.push({sequence,end_ms,inputs,outputs:{front,rear,body:edge(1),power:edge(0),hpc:{grant_observed:true,front_seq:sequence,rear_seq:sequence,bits:1}}});
  logical.push({sequence,end_ms,inputs,hpc_bits:1,outputs:{front:{adc:100,demand:1,output:1},rear:{adc:200,demand:0,output:0}},edge_demands:{body:1,power:0}});
  for(const [zone,source,value] of [['front','body',1],['rear','power',0]])endpoints.push({sequence,logical_ms:end_ms,source,destination:zone,signal:'native demand',value,declared_protocol:'CAN FD',network:zone+'bus',hop:0,route:source+'-to-'+zone,actual_transport:'matched native CAN send/receive UART records',verification:'MATCHED_ENDPOINTS',epoch:1,tx_seq:sequence,rx_seq:sequence});
 }
 return {schema:'zarc.studio-p01-demo/1',source_commit:'a'.repeat(40),run_id:'b'.repeat(32),state:'COMPLETED',native_execution:'PASS_SCOPED',network_cleanup:'LOOPBACK_ONLY',acceptance:'NOT RUN',physical_timing:'NOT ASSERTED',source_authentication:'NOT VERIFIED',scenario:'P01_NETWORK_AND_CONFIGURED_DEMAND',scenario_sha256:'d'.repeat(64),
 observations:{captures,nodes,frame_count:count,logical_observations:logical,projection:{schema:'zarc.reference-studio/1',quality:'NATIVE_CAPTURE_MATCHED',transport_mode:'P01_NATIVE_UART_AND_PLANT_GRANTS',reverse_authority:false,acceptance:'NOT RUN',target_execution:'NOT CLAIMED',wire_execution:'NOT RUN',frames,steps:count,delivery:{capture_nodes:nodes},topology_basis:'P01_DECLARED_FIXTURE_NOT_WIRE_OBSERVATIONS',topology:{networks:[{id:'frontbus',protocol:'CAN FD',members:['front','body']},{id:'rearbus',protocol:'CAN FD',members:['rear','power']},{id:'p01switch',protocol:'Ethernet',members:['front','rear','hpc']}]},communication:{report:{schema:'zarc.p01-native-endpoint-observations/1',provider_campaign:'MATCHED_SELECTED_GRANTS',cross_clock_synchronization:'NOT ASSERTED',wire_execution:'NOT RUN',acceptance:'NOT RUN',observations:endpoints}}}}};
}

test('P01 CLI creates the fixed native project and admits bounded demand schedules',()=>{
 const dir=mkdtempSync(join(tmpdir(),'studio-p01-cli-'));
 try{
  const path=join(dir,'schedule.txt'),commit='a'.repeat(40);
  const blank=call('p01','create','Vehicle',commit);
  assert.equal(blank.status,0,blank.stderr);assert.equal(JSON.parse(blank.stdout).scenario,null);
  writeFileSync(path,'1,0\n0,1\n');
  const result=call('p01','create','Vehicle',commit,path);
  assert.equal(result.status,0,result.stderr);
  const project=JSON.parse(result.stdout);assert.equal(project.source_commit,commit);assert.equal(project.nodes.length,5);assert.equal(project.networks.length,3);
  assert.deepEqual(project.scenario.demands,[{front:1,rear:0},{front:0,rear:1}]);
  for(const bytes of ['2,0',Buffer.alloc(36001,32),Buffer.from([255])]){
   writeFileSync(path,bytes);const bad=call('p01','create','Vehicle',commit,path);assert.equal(bad.status,1);assert.equal(bad.stdout,'');
  }
  assert.equal(call('p01','create','Vehicle','bad').status,1);
 }finally{rmSync(dir,{recursive:true,force:true})}
});
test('P01 CLI inspects and compares exact pinned historical reports without claiming acceptance',()=>{
 const dir=mkdtempSync(join(tmpdir(),'studio-p01-report-'));
 try{
  const save=(name,report)=>{const path=join(dir,name),raw=JSON.stringify(report);writeFileSync(path,raw);return {path,raw,sha:createHash('sha256').update(raw).digest('hex')}};
  const first=p01CampaignFixture(),second=structuredClone(first);second.run_id='f'.repeat(32);
  second.observations.projection.frames[1].outputs.front.adc=110;
  second.observations.logical_observations[1].outputs.front.adc=110;
  const a=save('a.json',first),b=save('b.json',second),commit=first.source_commit;
  const inspected=call('p01','inspect',a.path,commit,a.sha);assert.equal(inspected.status,0,inspected.stderr);
  const summary=JSON.parse(inspected.stdout);assert.equal(summary.grantCount,2);assert.equal(summary.reportedMatchedEndpoints,4);
  assert.deepEqual(summary.zones.front,{outputGrants:2,demandGrants:2,adcMin:100,adcMax:100});assert.equal(summary.quality,'unverified');
  const compared=call('p01','compare',a.path,a.sha,b.path,b.sha,commit);assert.equal(compared.status,0,compared.stderr);
  const value=JSON.parse(compared.stdout);assert.equal(value.differingGrants,1);assert.equal(value.differences.reportedValues['outputs.front.adc'],1);
  assert.equal(value.differences.modelInputs['inputs.front.model_adc_input_uv'],0);assert.equal(value.acceptance,'NOT RUN');assert.equal(value.independentExecution,'NOT VERIFIED');
  const same=call('p01','compare',a.path,a.sha,a.path,a.sha,commit);assert.equal(same.status,1);assert.match(same.stderr,/distinct/);
  const changed=structuredClone(second);changed.scenario_sha256='0'.repeat(64);const c=save('c.json',changed);
  const mixed=call('p01','compare',a.path,a.sha,c.path,c.sha,commit);assert.equal(mixed.status,1);assert.match(mixed.stderr,/matching source/);
  const tampered=call('p01','inspect',b.path,commit,a.sha);assert.equal(tampered.status,1);assert.match(tampered.stderr,/digest mismatch/);
  const batch=join(dir,'batch.json');writeFileSync(batch,JSON.stringify({version:1,commands:[['p01','inspect',a.path,commit,a.sha]]}));
  const batched=call('batch','run',batch);assert.equal(batched.status,0,batched.stderr);assert.deepEqual(JSON.parse(batched.stdout).results[0].result,summary);
  assert.equal(readFileSync(a.path,'utf8'),a.raw);assert.equal(readFileSync(b.path,'utf8'),b.raw);
 }finally{rmSync(dir,{recursive:true,force:true})}
});

test('recipient delivery preview refuses invalid pins, duplicate names, malformed or oversized input',()=>{
 const dir=mkdtempSync(join(tmpdir(),'studio-delivery-preview-'));
 try{
  const path=join(dir,'delivery.json'),source='a'.repeat(64);
  for(const [bytes,pattern] of [
   [Buffer.from('{"schema":"x","schema":"y"}'),/Duplicate JSON member/],
   [Buffer.from('{"outer":{"key":1,"\\u006bey":2}}'),/Duplicate JSON member/],
   [Buffer.from('{bad'),/JSON|property name/i],
   [Buffer.from([0xff]),/utf-8/i],
   [Buffer.from('{}'),/refused by the published contract/],
   [Buffer.alloc(2*1024*1024+1,0x20),/2 MiB/]
  ]){
   writeFileSync(path,bytes);
   const pin=createHash('sha256').update(bytes).digest('hex');
   const result=call('delivery','preview',path,pin,source);
   assert.equal(result.status,1,result.stderr);
   assert.equal(result.stdout,'');
   assert.match(result.stderr,pattern);
   assert.deepEqual(readFileSync(path),bytes);
  }
  writeFileSync(path,'{}');
  for(const pin of ['bad','b'.repeat(64)]){
   const result=call('delivery','preview',path,pin,source);
   assert.equal(result.status,1,result.stderr);
   assert.equal(result.stdout,'');
   assert.match(result.stderr,/SHA-256/);
  }
 }finally{rmSync(dir,{recursive:true,force:true});}
});

/* The published `source symbols` command is the reachable end of the lexical
   scan's final-token boundary: a C source whose last two tokens are a type
   keyword and an identifier used to abort the CLI with
   `studio: Cannot read properties of undefined (reading 'kind')` and status 1.
   A truncated file is ordinary input for an outline command, so the command must
   answer with a symbol list rather than a crash. */
test('source symbols answers a file that ends mid-declaration instead of crashing',()=>{
 const dir=mkdtempSync(join(tmpdir(),'studio-source-symbols-'));
 try{
  for(const [name,text] of [['tail-truncated.c','unsigned long g_counter\n'],['tail-keyword.c','static void\n'],['call-at-eof.c','int boot(\n']]){
   const path=join(dir,name);
   writeFileSync(path,text);
   const result=call('source','symbols',path);
   assert.equal(result.status,0,`${name}: ${result.stderr}`);
   const parsed=JSON.parse(result.stdout);
   assert.equal(parsed.scope,'LEXICAL ONLY');
   assert.equal(parsed.language,'c');
   assert.ok(Array.isArray(parsed.symbols),name+' returned no symbol list');
  }
  assert.deepEqual(JSON.parse(call('source','symbols',join(dir,'tail-truncated.c')).stdout).symbols,[]);
  // The third case must still report the call whose `(` IS the last token,
  // proving the boundary fix did not stop scanning one token early.
  assert.deepEqual(JSON.parse(call('source','symbols',join(dir,'call-at-eof.c')).stdout).symbols.map(s=>[s.name,s.kind]),[['boot','function']]);
 }finally{rmSync(dir,{recursive:true,force:true});}
});
