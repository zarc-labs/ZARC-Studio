/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// Demo C campaign CLI (mission §53): runs the SDV development lifecycle
// campaign headless and writes the honest evidence report.
//
//   node tools/demo-c-campaign.mjs --out <path.json> [--transport=loopback|bridge]
//
// Default transport is the documented loopback FIXTURE: the report is tagged
// evidence_class:'FIXTURE', real_interop:false, and per mission §25 is a
// development test, never evidence of real runtime integration.
//
// --transport=bridge selects the real-upstream bridge path. It requires a
// Linux host, ZARC_SOURCE (absolute clean checkout) and ZARC_COMMIT (40-hex
// pin) in the environment; on any other host it fails closed with the bridge
// reason and the campaign records the native execution as NOT RUN.
import {writeFileSync} from 'node:fs';
import {runDemoCCampaign,NATIVE_BUILD_COMMAND} from '../services/demo-c-campaign.mjs';
import {createLoopbackTransport} from '../services/runtime-loopback-transport.mjs';

function usage(){
 return 'usage: node tools/demo-c-campaign.mjs --out <path.json> [--transport=loopback|bridge]\n'+
  'bridge transport requires ZARC_SOURCE + ZARC_COMMIT on Linux; native command: '+NATIVE_BUILD_COMMAND;
}

const args=process.argv.slice(2);
const flag=name=>{
 const inline=args.find(arg=>arg.startsWith('--'+name+'='));
 if(inline)return inline.slice(name.length+3);
 const index=args.indexOf('--'+name);
 return index>=0&&index+1<args.length?args[index+1]:undefined;
};
const out=flag('out');
const transportName=flag('transport')??'loopback';
if(!out||!['loopback','bridge'].includes(transportName)){
 console.error(usage());
 process.exitCode=2;
}else{
 try{
  let transport;
  if(transportName==='loopback'){
   transport=createLoopbackTransport();
  }else{
   const {createBridgeTransport}=await import('../services/runtime-bridge-transport.mjs');
   const source=process.env.ZARC_SOURCE,commit=process.env.ZARC_COMMIT;
   if(!source||!/^[a-f0-9]{40}$/.test(commit??'')){
    console.error('bridge transport requires ZARC_SOURCE and a 40-hex ZARC_COMMIT; native execution stays NOT RUN. '+usage());
    process.exitCode=2;
   }else{
    transport=createBridgeTransport({source,commit,profile:'native-service',output:process.env.ZARC_RUNTIME_OUTPUT??'.',timeout:Number(process.env.ZARC_RUNTIME_TIMEOUT??120)});
   }
  }
  if(transport){
   const report=await runDemoCCampaign({transport});
   writeFileSync(out,JSON.stringify(report,null,2)+'\n','utf8');
   console.log(JSON.stringify({schema:report.schema,campaign:report.campaign,evidence_class:report.evidence_class,real_interop:report.real_interop,
    stages:report.stages.length,trace_rows:report.trace.length,acceptance:report.acceptance,
    native_upstream_execution:report.native_upstream_execution,out},null,2));
   process.exitCode=report.stages.every(stage=>stage.status==='PASS')?0:1;
  }
 }catch(error){
  console.error('demo C campaign failed: '+(error instanceof Error?error.message:String(error)));
  process.exitCode=1;
 }
}