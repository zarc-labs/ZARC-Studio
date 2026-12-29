// SPDX-License-Identifier: Apache-2.0
// Linux gateway example. Configure the UART baud and raw mode before launch.
import {createReadStream,createWriteStream} from 'node:fs';
import {mkdir,readFile,writeFile,rename} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {createInterface} from 'node:readline';
const [uart,out,...flags]=process.argv.slice(2);
if(flags.some(f=>!['--controls','--follow-aaos'].includes(f))||flags.includes('--follow-aaos')&&!flags.includes('--controls'))throw Error('INVALID_FLAG');
if(!uart||!out){process.stderr.write('Usage: node linux-gateway.mjs UART_PATH OUTPUT_DIR\n');process.exit(1);}
await mkdir(resolve(out),{recursive:true});
const linux=createWriteStream(join(out,'linux.log'),{flags:'a'});
const zephyr=createWriteStream(join(out,'zephyr.log'),{flags:'a'});
const input=createReadStream(uart),output=createWriteStream(uart,{flags:'r+'});
const log=(event,data={})=>linux.write(JSON.stringify({time:new Date().toISOString(),event,...data})+'\n');
for(const stream of [linux,zephyr,input,output])stream.on('error',e=>{
  process.stderr.write('Gateway stream failed: '+e.code+'\n');process.exitCode=1;stop();
});
let stopping=false;
function stop(){if(stopping)return;stopping=true;input.destroy();output.end();linux.end();zephyr.end();process.stdin.destroy();}
createInterface({input}).on('line',line=>{if(!stopping)zephyr.write(line+'\n');});
const cli=createInterface({input:process.stdin,terminal:false});
cli.on('line',line=>{
  const match=/^(SPEED|DOOR|FAULT) (\d{1,2})$/.exec(line.trim().toUpperCase());
  if(!match){log('command-rejected');return;}
  const value=Number(match[2]),action=match[1];
  if(value>(action==='SPEED'?45:1)){log('command-rejected');return;}
  log('uart-send',{action,value});output.write(action+' '+value+'\n');
});
log('gateway-started',{transport:'UART',firmware:'LINUX_EXAMPLE'});
process.once('SIGINT',stop);process.once('SIGTERM',stop);

if(flags.includes('--controls')){
  let session=null,last=0,busy=false;
  const poll=async()=>{
    if(busy||stopping)return;busy=true;
    try{
      const snapshot=JSON.parse(await readFile(join(out,'ecu-logs.json'),'utf8'));
      const c=JSON.parse(await readFile(join(out,'mixed-commands.json'),'utf8'));
      if(snapshot.schema!=='zarc.mixed-ecu.logs/1'||c.sessionId!==snapshot.sessionId)return;
      if(session!==c.sessionId){session=c.sessionId;last=0;}
      if(c.schema!=='zarc.mixed-ecu.command/1'||!Number.isSafeInteger(c.sequence)||c.sequence<=last)return;
      last=c.sequence;
      const valid=(c.action==='speed'&&Number.isInteger(c.value)&&c.value>=0&&c.value<=45)||
        (['door','fault'].includes(c.action)&&typeof c.value==='boolean');
      if(valid){
        const line=c.action.toUpperCase()+' '+Number(c.value);
        log('uart-send',{action:c.action,value:c.value});output.write(line+'\\n');
      }
      const ack={sessionId:session,sequence:last,status:valid?'QUEUED':'REJECTED'};
      const tmp=join(out,'mixed-ack.tmp');await writeFile(tmp,JSON.stringify(ack));await rename(tmp,join(out,'mixed-ack.json'));
    }catch(e){if(e.code!=='ENOENT')log('control-poll-error');}
    finally{busy=false;}
  };
  const timer=setInterval(poll,500);
  process.once('SIGINT',()=>clearInterval(timer));process.once('SIGTERM',()=>clearInterval(timer));
  cli.once('close',()=>clearInterval(timer));
}

if(flags.includes('--follow-aaos')){
  let lastSpeed=null,busy=false;
  const follow=async()=>{
    if(busy||stopping)return;busy=true;
    try{
      const frame=JSON.parse(await readFile(join(out,'telemetry.json'),'utf8'));
      const speed=frame.properties?.speed;
      if(frame.schema!=='zarc.aaos.telemetry/1'||frame.source!=='AAOS_REFERENCE_VHAL_DEBUG'||
        !/^emulator-\d+$/.test(frame.serial??'')||!Number.isSafeInteger(frame.timestampMs)||
        Math.abs(Date.now()-frame.timestampMs)>15000||speed?.status!=='AVAILABLE'||
        !Number.isFinite(speed.value)||speed.value<0||speed.value>45){lastSpeed=null;return;}
      const value=Math.round(speed.value);
      if(value!==lastSpeed){
        output.write('SPEED '+value+'\n');log('aaos-speed-forwarded',{value,serial:frame.serial,sessionId:frame.sessionId});
        lastSpeed=value;
      }
    }catch{lastSpeed=null;}
    finally{busy=false;}
  };
  const timer=setInterval(follow,1000);
  process.once('SIGINT',()=>clearInterval(timer));process.once('SIGTERM',()=>clearInterval(timer));
  cli.once('close',()=>clearInterval(timer));
}
