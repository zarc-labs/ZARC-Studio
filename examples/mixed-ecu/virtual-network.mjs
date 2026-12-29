// SPDX-License-Identifier: Apache-2.0
// Portable virtual ECU network. TCP carries CAN/UART envelopes, UDP carries
// SOME/IP messages. These are virtual transports, not physical bus controllers.
import net from 'node:net';
import {Worker,isMainThread,parentPort,workerData} from 'node:worker_threads';
import dgram from 'node:dgram';
import {fork} from 'node:child_process';
import {createInterface} from 'node:readline';
import {mkdir,open,writeFile,rename,readFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {randomUUID} from 'node:crypto';
import {fileURLToPath,pathToFileURL} from 'node:url';

const HOST='127.0.0.1';
const ROLES=['gateway','powertrain','body','cockpit'];
const LINKS=new Set(['gateway:powertrain:CAN','powertrain:gateway:CAN',
  'gateway:body:UART','body:gateway:UART']);
const validRole=r=>ROLES.includes(r);
const send=(kind,data={})=>{if(process.connected)process.send({kind,...data});};
const log=(event,data={})=>send('log',{event,...data});
const check=(condition,message)=>{if(!condition)throw Error(message);};

// SOME/IP header: service ID, method ID, length, client ID, session ID,
// protocol version, interface version, message type and return code.
export function encodeSomeIp(sequence,speed,lamp){
  const payload=Buffer.alloc(5);payload.writeFloatBE(speed,0);payload[4]=lamp?1:0;
  const b=Buffer.alloc(16+payload.length);
  b.writeUInt16BE(0x1234,0);b.writeUInt16BE(0x8001,2);b.writeUInt32BE(8+payload.length,4);
  b.writeUInt16BE(1,8);b.writeUInt16BE(sequence%65535||1,10);
  b[12]=1;b[13]=1;b[14]=2;b[15]=0;payload.copy(b,16);return b;
}
export function decodeSomeIp(b){
  if(!Buffer.isBuffer(b)||b.length!==21||b.readUInt16BE(0)!==0x1234||
    b.readUInt16BE(2)!==0x8001||b.readUInt32BE(4)!==13||b[12]!==1||
    b[13]!==1||b[14]!==2||b[15]!==0||b[20]>1)throw Error('INVALID_SOMEIP');
  const speed=b.readFloatBE(16);if(!Number.isFinite(speed)||speed<0||speed>45)throw Error('INVALID_SPEED');
  return {sequence:b.readUInt16BE(10),speed,lamp:b[20]};
}
export function validControl(action,value){
  return (['speed','target'].includes(action)&&Number.isFinite(value)&&value>=0&&value<=45)||
    (['park','drive','door','fault'].includes(action)&&typeof value==='boolean')||
    (action==='replace'&&['primary','alternate'].includes(value));
}
function worker(role,port,vendor){
  check(validRole(role),'INVALID_ROLE');
  const tcp=net.connect({host:HOST,port}),udp=dgram.createSocket('udp4');
  let peers={},speed=0,target=0,parked=true,door=false,fault=false,lamp=0,state='BOOTING',counter=0;
  let compute=null,depth=0,peak=0;
  if(role==='powertrain'){
    compute=new Worker(new URL(import.meta.url),{workerData:{vendor}});
    compute.on('message',result=>{
      depth=Math.max(0,depth-1);speed=result.speed;
      can('gateway',2,speed,result.seq);
      emit('ipc-receive',{seq:result.seq,latencyMs:Date.now()-result.at,depth,peak});
      emit('control',{demand:result.demand,speed,safe:result.sleeping});
    });
    compute.on('error',e=>emit('ipc-error',{error:e.message}));
  }
  const emit=(event,data={})=>log(event,{role,vendor,...data});
  const wire=(to,bus,payload,seq)=>tcp.write(JSON.stringify({from:role,to,bus,payload,seq})+'\n');
  const can=(to,id,value,seq)=>{
    const b=Buffer.alloc(8);b.writeFloatBE(value,0);b[4]=id;
    wire(to,'CAN',{id:0x100+id,data:b.toString('hex')},seq);
  };
  const uart=(to,command,value,seq)=>{
    const bytes=Buffer.from(command+' '+Number(value).toFixed(4)+'\n','ascii');
    wire(to,'UART',{bytes:bytes.toString('hex')},seq);
  };
  const lifecycle=next=>{if(state!==next){state=next;emit('lifecycle',{state});
    emit('power-model',{watts:state==='SUSPENDED'?0.15:state==='STOPPED'?0:2.4,estimated:true});}};
  const receive=m=>{
    if(m.bus==='CAN'&&role==='powertrain'&&m.from==='gateway'){
      const b=Buffer.from(m.payload.data??'','hex');
      if(b.length!==8||m.payload.id!==0x101||b[4]!==1)throw Error('INVALID_CAN');
      const demand=b.readFloatBE(0);
      if(!Number.isFinite(demand)||demand<0||demand>45)throw Error('INVALID_DEMAND');
      const sleeping=demand===0&&m.payload.sleep===true;
      lifecycle(sleeping?'SUSPENDED':'ACTIVE');
      if(depth>=8){emit('ipc-full',{seq:m.seq,depth});return;}
      depth++;peak=Math.max(peak,depth);emit('ipc-send',{seq:m.seq,depth,peak});
      compute.postMessage({demand,sleeping,seq:m.seq,at:Date.now()});
    }else if(m.bus==='CAN'&&role==='gateway'&&m.from==='powertrain'){
      const b=Buffer.from(m.payload.data??'','hex');
      if(b.length!==8||m.payload.id!==0x102||b[4]!==2)throw Error('INVALID_CAN');
      speed=b.readFloatBE(0);
      if(!Number.isFinite(speed)||speed<0||speed>45)throw Error('INVALID_SPEED');
      uart('body','speed',speed,m.seq);
      if(peers.cockpit){const packet=encodeSomeIp(m.seq,speed,lamp);
        udp.send(packet,peers.cockpit,HOST,e=>{if(e)emit('transport-error',{bus:'SOME/IP',error:e.code});else emit('transport-send',{bus:'SOME/IP',seq:m.seq,bytes:packet.toString('hex')});});}
      emit('signal',{name:'vehicle.speed',value:speed,bus:'CAN',seq:m.seq});
    }else if(m.bus==='UART'&&role==='body'&&m.from==='gateway'){
      if(m.payload.command!=='speed'||!Number.isFinite(m.payload.value))throw Error('INVALID_UART');
      speed=m.payload.value;lifecycle(speed>0||door?'ACTIVE':'SUSPENDED');
      lamp=!fault&&(speed>0||door)?1:0;
      uart('gateway','lamp',lamp,m.seq);emit('signal',{name:'body.lamp',value:lamp,bus:'UART',seq:m.seq});
    }else if(m.bus==='UART'&&role==='gateway'&&m.from==='body'){
      if(m.payload.command!=='lamp'||![0,1].includes(m.payload.value))throw Error('INVALID_LAMP');
      lamp=m.payload.value;emit('signal',{name:'body.lamp',value:lamp,bus:'UART',seq:m.seq});
    }else if(m.bus==='UART'&&role==='body'&&m.from==='gateway'&&m.payload.command==='door'){
      // Door commands are handled below in the dedicated branch.
    }
  };
  // Body door and fault changes travel over UART as well.
  const receiveFrame=m=>{
    if(m.bus==='UART'){
      const bytes=Buffer.from(m.payload.bytes??'','hex');
      if(!bytes.length||bytes.length>64)throw Error('INVALID_UART_BYTES');
      const match=/^(speed|lamp|door|fault) (\d{1,2}\.\d{4})\n$/.exec(bytes.toString('ascii'));
      if(!match)throw Error('INVALID_UART_BYTES');
      const value=Number(match[2]);
      if(value>45||match[1]!=='speed'&&![0,1].includes(value))throw Error('INVALID_UART_VALUE');
      m={...m,payload:{command:match[1],value}};
    }
    if(role==='body'&&m.bus==='UART'&&m.from==='gateway'&&['door','fault'].includes(m.payload.command)){
      if(![0,1].includes(m.payload.value))throw Error('INVALID_BODY_INPUT');
      if(m.payload.command==='door')door=Boolean(m.payload.value);else fault=Boolean(m.payload.value);
      lifecycle(speed>0||door?'ACTIVE':'SUSPENDED');lamp=!fault&&(speed>0||door)?1:0;
      uart('gateway','lamp',lamp,m.seq);emit('signal',{name:'body.'+m.payload.command,value:m.payload.value,bus:'UART',seq:m.seq});
    }else receive(m);
  };
  tcp.on('connect',()=>{tcp.write(JSON.stringify({hello:role})+'\n');lifecycle('BOOTING');});
  const lines=createInterface({input:tcp});lines.on('error',()=>{});
  lines.on('line',line=>{try{receiveFrame(JSON.parse(line));}catch(e){emit('frame-rejected',{error:e.message});}});
  tcp.on('error',e=>emit('transport-error',{bus:'TCP',error:e.code}));
  tcp.on('close',()=>{compute?.terminate();try{udp.close();}catch{}process.exitCode=0;if(process.connected)process.disconnect();});
  udp.on('message',b=>{try{
    if(role!=='cockpit')throw Error('UNEXPECTED_UDP');
    const data=decodeSomeIp(b);lifecycle('ACTIVE');emit('signal',{name:'cockpit.vehicleSpeed',value:data.speed,lamp:data.lamp,bus:'SOME/IP',seq:data.sequence});
  }catch(e){emit('frame-rejected',{error:e.message});}});
  udp.on('error',e=>emit('transport-error',{bus:'UDP',error:e.code}));
  udp.bind(0,HOST,()=>{send('ready',{role,udpPort:udp.address().port});lifecycle('ACTIVE');});
  process.on('message',m=>{
    if(m.kind==='peers')peers=m.ports;
    if(m.kind==='tick'&&role==='gateway'){
      counter=m.seq;const b=Buffer.alloc(8);b.writeFloatBE(fault?0:target,0);b[4]=1;
      wire('powertrain','CAN',{id:0x101,data:b.toString('hex'),sleep:parked},counter);
      emit('tick',{seq:counter,target,parked});
    }
    if(m.kind==='control'&&role==='gateway'){
      const {action,value,seq}=m;if(!validControl(action,value))return;
      if(action==='speed'||action==='target'){target=value;parked=false;}
      if(action==='park'){parked=value;if(value)target=0;}
      if(action==='drive'){parked=!value;if(!value)target=0;}
      if(action==='fault'){fault=value;uart('body','fault',Number(value),seq);}
      if(action==='door'){uart('body','door',Number(value),seq);}
      emit('control-applied',{action,value,seq,parked,target});
    }
    if(m.kind==='stop'){lifecycle('STOPPED');compute?.terminate();tcp.end();setTimeout(()=>process.exit(0),250).unref();}
  });
}
export class VirtualNetwork{
  constructor(directory){
    this.directory=resolve(directory);this.sessionId=randomUUID();this.sequence=0;this.tick=0;
    this.rows=[];this.children=new Map();this.connections=new Map();this.ports={};
    this.vendor='primary';this.parked=true;this.publishing=false;this.stopping=false;this.queue=Promise.resolve();this.lastCommand=0;this.ack=null;
  }
  record(source,event,data={}){
    const row={sequence:++this.sequence,receivedMs:Date.now(),source,event,...data};
    this.rows.push(row);if(this.rows.length>1500)this.rows.shift();
    this.queue=this.queue.then(()=>this.archive.writeFile(JSON.stringify({sessionId:this.sessionId,...row})+'\n'));
    this.queue.catch(e=>{this.failure=e;});return row;
  }
  async start(){
    await mkdir(this.directory,{recursive:true});
    this.archive=await open(join(this.directory,this.sessionId+'.network.ndjson'),'wx');
    this.server=net.createServer(socket=>{
      let role=null;const lines=createInterface({input:socket});lines.on('error',()=>{});
      socket.on('error',e=>this.record(role??'broker','socket-error',{error:e.code}));
      socket.on('close',()=>{if(role&&this.connections.get(role)===socket)this.connections.delete(role);});
      lines.on('line',line=>{
        try{
          if(line.length>4096)throw Error('FRAME_TOO_LARGE');
          const m=JSON.parse(line);
          if(!role){check(validRole(m.hello)&&!this.connections.has(m.hello),'INVALID_HELLO');
            role=m.hello;this.connections.set(role,socket);this.record('broker','connected',{role});return;}
          check(m.from===role&&LINKS.has(role+':'+m.to+':'+m.bus)&&Number.isSafeInteger(m.seq),'INVALID_ROUTE');
          const target=this.connections.get(m.to);
          if(!target){this.record('broker','drop',{from:role,to:m.to,bus:m.bus,seq:m.seq});return;}
          target.write(JSON.stringify(m)+'\n');
          this.record('broker','forward',{from:role,to:m.to,bus:m.bus,seq:m.seq,payload:m.payload});
        }catch(e){this.record('broker','rejected',{error:e.message});socket.destroy();}
      });
    });
    await new Promise((ok,fail)=>{this.server.once('error',fail);this.server.listen(0,HOST,ok);});
    this.port=this.server.address().port;
    try{
      for(const role of ROLES)await this.launch(role,role==='powertrain'?this.vendor:'example');
      this.timer=setInterval(()=>{if(!this.stopping)this.children.get('gateway')?.send({kind:'tick',seq:++this.tick});},250);
      this.publishTimer=setInterval(()=>{this.publish().catch(e=>{this.failure=e;});},500);
      await this.publish();return this;
    }catch(e){await this.stop();throw e;}
  }
  async launch(role,vendor){
    const child=fork(fileURLToPath(import.meta.url),['--worker',role,String(this.port),vendor],
      {stdio:['ignore','pipe','pipe','ipc'],windowsHide:true});
    this.children.set(role,child);
    for(const [stream,name] of [[child.stdout,'stdout'],[child.stderr,'stderr']])
      createInterface({input:stream}).on('line',message=>this.record(role,name,{message:message.slice(0,8192)}));
    return new Promise((ok,fail)=>{
      const timeout=setTimeout(()=>{child.kill();fail(Error('ECU_BOOT_TIMEOUT:'+role));},10000);
      child.on('message',m=>{
        if(m.kind==='ready'){this.ports[role]=m.udpPort;clearTimeout(timeout);
          for(const c of this.children.values())if(c.connected)c.send({kind:'peers',ports:this.ports});
          this.record(role,'ready',{vendor,udpPort:m.udpPort});ok();}
        else if(m.kind==='log')this.record(role,m.event,Object.fromEntries(Object.entries(m).filter(([k])=>!['kind','event'].includes(k))));
      });
      child.once('error',e=>{clearTimeout(timeout);fail(e);});
      child.once('exit',(code,signal)=>{clearTimeout(timeout);this.record(role,'exit',{code,signal});
        if(this.children.get(role)===child)this.children.delete(role);
        fail(Error('ECU_EXIT:'+role));});
    });
  }
  async command(action,value){
    check(validControl(action,value),'INVALID_CONTROL');
    const seq=this.sequence+1;
    if(action==='replace'){
      check(this.parked,'PARK_BEFORE_REPLACEMENT');
      const old=this.children.get('powertrain');check(old,'ECU_NOT_RUNNING');
      await new Promise(ok=>{old.once('exit',ok);old.kill();});
      const socket=this.connections.get('powertrain');socket?.destroy();
      this.connections.delete('powertrain');this.vendor=value;
      await this.launch('powertrain',value);
      this.record('manager','supplier-replaced',{vendor:value,seq});
    }else{
      if(action==='park')this.parked=value;
      if(action==='drive')this.parked=!value;
      if(action==='speed'||action==='target')this.parked=false;
      const gateway=this.children.get('gateway');check(gateway?.connected,'GATEWAY_UNAVAILABLE');
      gateway.send({kind:'control',action,value,seq});
      this.record('manager','control-sent',{action,value,seq});
    }
  }
  async publish(){
    if(this.stopping||this.publishing)return;this.publishing=true;
    try{
    try{
      const c=JSON.parse(await readFile(join(this.directory,'network-commands.json'),'utf8'));
      if(c.schema==='zarc.virtual-network.command/1'&&c.sessionId===this.sessionId&&
        Number.isSafeInteger(c.sequence)&&c.sequence>this.lastCommand){
        this.lastCommand=c.sequence;
        try{await this.command(c.action,c.value);this.ack={sequence:c.sequence,status:'SENT'};}
        catch(e){this.ack={sequence:c.sequence,status:'REJECTED',error:e.message};}
      }
    }catch(e){if(e.code!=='ENOENT')this.record('manager','command-read-error',{error:e.message});}
    const snapshot={schema:'zarc.virtual-network/1',sessionId:this.sessionId,timestampMs:Date.now(),
      sequence:this.sequence,firstSequence:this.rows[0]?.sequence??this.sequence+1,
      roles:[...this.children.keys()],vendor:this.vendor,ack:this.ack,rows:this.rows,
      failure:this.failure?.message??null};
    const tmp=join(this.directory,'network-live.tmp');
    await writeFile(tmp,JSON.stringify(snapshot));await rename(tmp,join(this.directory,'network-live.json'));
    }finally{this.publishing=false;}
  }
  async stop(){
    if(this.stopping)return;this.stopping=true;clearInterval(this.timer);clearInterval(this.publishTimer);
    const children=[...this.children.values()];
    await Promise.all(children.map(c=>new Promise(ok=>{
      if(c.exitCode!==null||c.signalCode!==null)return ok();
      c.once('exit',ok);if(c.connected)c.send({kind:'stop'});else c.kill();
      const t=setTimeout(()=>c.kill(),2000);t.unref();
    })));
    for(const socket of this.connections.values())socket.destroy();
    if(this.server)await new Promise(ok=>this.server.close(ok));
    while(this.publishing)await new Promise(ok=>setTimeout(ok,20));
    const final={schema:'zarc.virtual-network/1',sessionId:this.sessionId,timestampMs:Date.now(),
      sequence:this.sequence,firstSequence:this.rows[0]?.sequence??this.sequence+1,
      roles:[],vendor:this.vendor,ack:this.ack,rows:this.rows,stopped:true,failure:this.failure?.message??null};
    const tmp=join(this.directory,'network-stopped.tmp');
    await writeFile(tmp,JSON.stringify(final));await rename(tmp,join(this.directory,'network-live.json'));
    await this.queue;await this.archive?.close();
  }
}
if(!isMainThread){
  let speed=0;
  parentPort.on('message',m=>{
    speed=m.sleeping?0:Math.max(0,Math.min(45,speed+(m.demand-speed)*(workerData.vendor==='alternate'?0.35:0.25)));
    parentPort.postMessage({...m,speed});
  });
}
export async function selfTest(directory){
  const lab=await new VirtualNetwork(directory).start(),checks=[];
  const wait=async(name,predicate,after=0)=>{
    const deadline=Date.now()+10000;
    while(Date.now()<deadline){
      if(lab.failure)throw lab.failure;
      if(lab.rows.some(r=>r.sequence>after&&predicate(r))){checks.push(name);return;}
      await new Promise(ok=>setTimeout(ok,50));
    }
    throw Error('TIMEOUT:'+name);
  };
  try{
    await writeFile(join(lab.directory,'network-commands.json'),JSON.stringify({
      schema:'zarc.virtual-network.command/1',sessionId:lab.sessionId,sequence:1,action:'speed',value:12
    }));
    const commandDeadline=Date.now()+10000;
    while(lab.ack?.sequence!==1&&Date.now()<commandDeadline)await new Promise(ok=>setTimeout(ok,50));
    check(lab.ack?.status==='SENT','FILE_CONTROL_FAILED');checks.push('Studio file control');
    await wait('CAN receive',r=>r.source==='broker'&&r.event==='forward'&&r.bus==='CAN'&&r.from==='powertrain');
    await wait('UART receive',r=>r.source==='broker'&&r.event==='forward'&&r.bus==='UART'&&r.from==='body');
    await wait('SOME/IP receive',r=>r.source==='cockpit'&&r.event==='signal'&&r.bus==='SOME/IP'&&r.value>0);
    await wait('thread IPC',r=>r.source==='powertrain'&&r.event==='ipc-receive');
    let mark=lab.sequence;await lab.command('fault',true);
    await wait('fault delivery',r=>r.source==='body'&&r.event==='signal'&&r.name==='body.fault',mark);
    await wait('safe demand',r=>r.source==='powertrain'&&r.event==='control'&&r.demand===0,mark);
    await lab.command('fault',false);await lab.command('park',true);
    mark=lab.sequence;
    await wait('powertrain suspend',r=>r.source==='powertrain'&&r.event==='lifecycle'&&r.state==='SUSPENDED',mark);
    await lab.command('door',true);
    await wait('door wake',r=>r.source==='body'&&r.event==='lifecycle'&&r.state==='ACTIVE',mark);
    mark=lab.sequence;await lab.command('replace','alternate');
    await wait('supplier replacement',r=>r.event==='supplier-replaced'&&r.vendor==='alternate',mark);
    await lab.command('speed',8);
    await wait('replacement traffic',r=>r.source==='powertrain'&&r.vendor==='alternate'&&r.event==='control'&&r.speed>0,mark);
    while(lab.publishing)await new Promise(ok=>setTimeout(ok,20));
    await lab.publish();
    const snapshot=JSON.parse(await readFile(join(lab.directory,'network-live.json'),'utf8'));
    const {NetworkLogView}=await import('../../studio/mission.mjs');
    const view=new NetworkLogView();view.accept(snapshot);
    check(view.view().buses['CAN']>0&&view.view().buses['UART']>0&&view.view().buses['SOME/IP']>0,'STUDIO_PROJECTION_FAILED');
    check(view.view().ipc?.latencyMs>=0,'IPC_PROJECTION_FAILED');
    checks.push('Studio live projection');
    return {sessionId:lab.sessionId,checks};
  }finally{await lab.stop();}
}
async function main(){
  const [mode,role,port,vendor]=process.argv.slice(2);
  if(mode==='--worker'){worker(role,Number(port),vendor);return;}
  if(mode==='--self-test'&&role){console.log(JSON.stringify(await selfTest(role),null,2));return;}
  if(mode!=='--dir'||!role)throw Error('Usage: node virtual-network.mjs --dir DIRECTORY');
  const lab=await new VirtualNetwork(role).start();
  console.log('Virtual ECU network active in '+lab.directory+' · session '+lab.sessionId);
  const stop=async()=>{await lab.stop();};process.once('SIGINT',stop);process.once('SIGTERM',stop);
}
if(isMainThread&&process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href)
  main().catch(e=>{console.error(e.message);process.exitCode=1;});
