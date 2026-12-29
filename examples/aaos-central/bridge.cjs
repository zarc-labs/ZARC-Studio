// SPDX-License-Identifier: Apache-2.0
// Local AAOS reference-emulator bridge. No network listener or shell interpolation.
'use strict';
const fs=require('node:fs/promises'),path=require('node:path');
const {execFile}=require('node:child_process'),{promisify}=require('node:util');
const {randomUUID}=require('node:crypto'),exec=promisify(execFile);
const PROPS=Object.freeze({
  speed:{id:'0x11600207',min:0,max:45,area:0},
  temperatureSet:{id:'0x15600503',min:16,max:30},
  headlights:{id:'0x11400e00',min:0,max:1,area:0,type:'int'}
});
const SERVICE='android.hardware.automotive.vehicle.IVehicle/default';
function parseFloatValue(text){
  if(typeof text!=='string'||/failed to|no property|permission denied|exception|status:\s*(?:UNAVAILABLE|ERROR|[12]\b)/i.test(text))return null;
  const match=text.match(/floatValues\s*[:=]\s*\[\s*(-?\d+(?:\.\d+)?(?:e[+-]?\d+)?)/i);
  if(!match)return null;const n=Number(match[1]);return Number.isFinite(n)?n:null;
}
function parseIntValue(text){
  if(typeof text!=='string'||/failed to|no property|permission denied|exception|status:\s*(?:UNAVAILABLE|ERROR|[12]\b)/i.test(text))return null;
  const match=text.match(/int32Values\s*[:=]\s*\[\s*(-?\d+)/i);
  return match?Number(match[1]):null;
}
function validateCommand(c,session,last){
  if(!c||c.schema!=='zarc.aaos.commands/1'||c.sessionId!==session||!Number.isSafeInteger(c.sequence)||c.sequence<=last||
    !Object.hasOwn(PROPS,c.property)||!Number.isFinite(c.value))return false;
  const p=PROPS[c.property];return c.value>=p.min&&c.value<=p.max&&(p.type!=='int'||Number.isInteger(c.value));
}
function parseArgs(args){
  const options={};for(let i=0;i<args.length;i++){
    const k=args[i];if(k==='--allow-writes'){options.write=true;continue;}
    if(!['--serial','--dir','--temp-area'].includes(k)||!args[i+1])throw Error('Use --serial emulator-N --dir PATH [--temp-area N] [--allow-writes]');
    options[k.slice(2)]=args[++i];
  }
  if(!/^emulator-\d+$/.test(options.serial??'')||!options.dir||!/^\d+$/.test(options['temp-area']??'1'))throw Error('A virtual emulator serial and dedicated directory are required');
  options.area=Number(options['temp-area']??1);if(!Number.isSafeInteger(options.area)||options.area<1||options.area>65535)throw Error('Invalid temperature area');
  return options;
}
async function main(){
  const o=parseArgs(process.argv.slice(2)),dir=path.resolve(o.dir),sessionId=randomUUID();
  const adb=async(...args)=>(await exec('adb',['-s',o.serial,...args],{timeout:8000,maxBuffer:1024*1024,windowsHide:true})).stdout.trim();
  const characteristics=await adb('shell','getprop','ro.build.characteristics');
  if(!characteristics.toLowerCase().includes('automotive'))throw Error('Selected emulator does not identify as automotive');
  const dump=async(...args)=>adb('shell','dumpsys',SERVICE,...args);
  const probe=await dump('--help');if(!probe.includes('--getWithArg')||!probe.includes('--set'))throw Error('Reference AIDL VHAL debug interface unavailable');
  await fs.mkdir(dir,{recursive:true});
  const telemetry=path.join(dir,'telemetry.json'),commands=path.join(dir,'commands.json');
  const initial={schema:'zarc.aaos.commands/1',sessionId,sequence:0,property:null,value:null};
  // Refuse to overwrite any existing bridge session.
  const commandFile=await fs.open(commands,'wx');await commandFile.writeFile(JSON.stringify(initial));await commandFile.close();
  const telemetryFile=await fs.open(telemetry,'wx');await telemetryFile.close();
  const saved=new Set();let last=0,ack=null,stopping=false;
  const area=p=>p.area??o.area;
  const read=async p=>(p.type==='int'?parseIntValue:parseFloatValue)(await dump('--getWithArg',p.id,'-a',String(area(p))));
  const restore=async()=>{for(const key of saved){const p=PROPS[key];try{const result=await dump('--restore-prop',p.id,'-a',String(area(p)));if(!/restored/i.test(result))throw Error(result.slice(0,200));}catch(e){console.error('Restore failed:',key,e.message);process.exitCode=1;}}};
  const stop=()=>{stopping=true;};process.on('SIGINT',stop);process.on('SIGTERM',stop);
  console.log('AAOS bridge active for',o.serial,'in',dir,'writes:',Boolean(o.write));
  try{
    while(!stopping){
      try{
        const command=JSON.parse(await fs.readFile(commands,'utf8'));
        if(validateCommand(command,sessionId,last)){
          last=command.sequence;const p=PROPS[command.property];
          try{
            if(!o.write)throw Error('Writes disabled');
            if(!saved.has(command.property)){
              const result=await dump('--save-prop',p.id,'-a',String(area(p)));
              if(!/saved/i.test(result))throw Error('Cannot save original property');
              saved.add(command.property);
            }
            const result=await dump('--set',p.id,'-a',String(area(p)),p.type==='int'?'-i':'-f',String(command.value));
            if(!/Set property:/i.test(result))throw Error('VHAL rejected property');
            ack={sequence:last,status:'APPLIED'};
          }catch(e){ack={sequence:last,status:'FAILED',error:String(e.message).slice(0,200)};}
        }
      }catch(e){if(!(e instanceof SyntaxError))console.error('Command read:',e.message);}
      const values={};
      for(const [key,p] of Object.entries(PROPS)){
        try{const value=await read(p);values[key]={value,status:value===null?'UNAVAILABLE':'AVAILABLE',area:area(p)};}
        catch(e){values[key]={value:null,status:'UNAVAILABLE',area:area(p)};}
      }
      const frame={schema:'zarc.aaos.telemetry/1',sessionId,serial:o.serial,source:'AAOS_REFERENCE_VHAL_DEBUG',
        timestampMs:Date.now(),writesEnabled:Boolean(o.write),properties:values,ack};
      await fs.writeFile(telemetry,JSON.stringify(frame));
      await new Promise(resolve=>setTimeout(resolve,1000));
    }
  }finally{await restore();}
}
module.exports={PROPS,parseFloatValue,parseIntValue,validateCommand,parseArgs};
if(require.main===module)main().catch(e=>{console.error(e.message);process.exitCode=1;});
