// SPDX-License-Identifier: Apache-2.0
// A directory handle is an operator-granted local capability, never a network endpoint.
import { PROPS, validateCommand } from '../core/aaos-commands.mjs';

export class AaosBridgeSession {
  constructor({admit, now=Date.now}={}) {
    if(typeof admit!=='function') throw Error('ADMISSION_REQUIRED');
    this.admit=admit;this.now=now;this.generation=0;this.disconnect();
  }
  disconnect() {
    this.generation++;this.dir=null;this.frame=null;this.pending=null;
    this.state='DISCONNECTED';this.lastResult=null;this.lastTimestamp=-1;
    this.sessionId=null;this.serial=null;this.sequence=0;this.busy=false;this.writing=false;this.requiresReconnect=false;
  }
  async connect(dir) {
    this.disconnect();const generation=this.generation;
    this.dir=dir;this.state='CONNECTING';
    try {await this.poll();if(generation!==this.generation||!this.frame)throw Error('BRIDGE_UNAVAILABLE');}
    catch(e){if(generation===this.generation)this.disconnect();throw e;}
    return this.view();
  }
  view(){return {state:this.state,frame:this.frame,pending:this.pending,lastResult:this.lastResult};}
  async poll() {
    if(this.requiresReconnect)throw Error('BRIDGE_RECONNECT_REQUIRED');
    if(!this.dir||this.busy||this.writing)return this.view();
    const dir=this.dir,generation=this.generation;this.busy=true;
    try {
      const handle=await dir.getFileHandle('telemetry.json');
      const file=await handle.getFile();
      if(file.size>65536)throw Error('TELEMETRY_TOO_LARGE');
      const frame=this.admit(JSON.parse(await file.text()),this.now());
      if(generation!==this.generation)return this.view();
      if(this.sessionId&&(frame.sessionId!==this.sessionId||frame.serial!==this.serial)){
        this.requiresReconnect=true;throw Error('BRIDGE_IDENTITY_CHANGED_RECONNECT');
      }
      if(frame.timestampMs<this.lastTimestamp)throw Error('BRIDGE_TIMESTAMP_REGRESSION');
      if(frame.timestampMs>this.now()+1000)throw Error('BRIDGE_FUTURE_TIMESTAMP');
      this.sessionId=frame.sessionId;this.serial=frame.serial;this.lastTimestamp=frame.timestampMs;
      this.frame=frame;
      if(this.pending&&frame.ack?.sequence===this.pending.sequence){
        this.lastResult={...this.pending,status:frame.ack.status,error:frame.ack.error??null};
        this.pending=null;
      }else if(this.pending&&frame.ack?.sequence>this.pending.sequence){
        this.lastResult={...this.pending,status:'UNKNOWN',error:'ACK_SEQUENCE_ADVANCED'};this.pending=null;
      }else if(this.pending&&this.now()-this.pending.submittedMs>30000){
        this.lastResult={...this.pending,status:'UNKNOWN',error:'ACK_TIMEOUT'};this.pending=null;this.requiresReconnect=true;
        throw Error('BRIDGE_ACK_TIMEOUT_RECONNECT');
      }
      this.sequence=Math.max(this.sequence,frame.ack?.sequence??0);
      this.state=this.pending?'PENDING':frame.writesEnabled?'CONNECTED':'READ_ONLY';
      return this.view();
    }catch(e){
      if(generation===this.generation){
        this.frame=null;this.state='UNAVAILABLE';
        if(this.pending){this.lastResult={...this.pending,status:'UNKNOWN',error:e.message};this.pending=null;}
      }
      throw e;
    }finally{if(generation===this.generation)this.busy=false;}
  }
  async send(property,value) {
    if(!this.dir||!this.frame||!this.frame.writesEnabled||this.state!=='CONNECTED'||this.writing||this.busy)
      throw Error('BRIDGE_NOT_WRITABLE');
    this.admit(this.frame,this.now());
    const dir=this.dir,generation=this.generation,sessionId=this.sessionId;
    const sequence=this.sequence+1;
    const command={schema:'zarc.aaos.commands/1',sessionId,sequence,property,value};
    if(!Object.hasOwn(PROPS,property)||!validateCommand(command,sessionId,this.sequence))throw Error('INVALID_BRIDGE_COMMAND');
    this.writing=true;
    try{
      const handle=await dir.getFileHandle('commands.json'),file=await handle.getFile();
      if(file.size>65536)throw Error('COMMAND_TOO_LARGE');
      const existing=JSON.parse(await file.text());
      if(existing.schema!=='zarc.aaos.commands/1'||existing.sessionId!==sessionId||
        !Number.isSafeInteger(existing.sequence)||existing.sequence<0||existing.sequence>this.sequence)
        throw Error('COMMAND_WRITER_CONFLICT');
      if(generation!==this.generation)throw Error('BRIDGE_DISCONNECTED');
      const stream=await handle.createWritable();
      try{
        if(generation!==this.generation)throw Error('BRIDGE_DISCONNECTED');
        await stream.write(JSON.stringify(command));await stream.close();
      }catch(e){await stream.abort().catch(()=>{});throw e;}
      if(generation!==this.generation)throw Error('BRIDGE_DISCONNECTED');
      this.sequence=sequence;this.pending={sequence,property,value,submittedMs:this.now()};
      this.state='PENDING';return this.view();
    }finally{if(generation===this.generation)this.writing=false;}
  }
}
