// SPDX-License-Identifier: Apache-2.0
import {VehicleLab} from './vehicle-lifecycle.mjs';
import {RecoverySupervisor} from './recovery-supervisor.mjs';
export const SPEED_RECOVERY=Object.freeze({id:'speed-feed',source:'powertrain',destination:'gateway',
  bus:'CAN',signal:'vehicle.speed',action:'restore-can',timeoutMs:400,verifySamples:3,maxAttempts:3,retryMs:600});
/** Synthetic adapter. Never forwards control to a physical or native target. */
export class VehicleRecoveryDemo {
  constructor(){this.reset();}
  reset(){
    this.lab=new VehicleLab({capacity:100000});this.allowRecovery=true;this.cursor=0;
    this.supervisor=new RecoverySupervisor({sessionId:'synthetic-speed',policies:[SPEED_RECOVERY],
      requestRecovery:r=>{
        if(!this.allowRecovery||r.sessionId!=='synthetic-speed'||r.service!=='speed-feed'||r.action!=='restore-can')return false;
        this.lab.setFault('CAN',false);return true;
      }});
    this.lab.start();this.advance();return this.view();
  }
  inject(){this.lab.setFault('CAN',true);}
  advance(){
    this.lab.tick();
    const rows=this.lab.log.filter(r=>r.seq>this.cursor);
    this.cursor=this.lab.sequence;
    const observations=rows.filter(r=>r.kind==='frame'&&r.action==='RECEIVE'&&
      r.source===SPEED_RECOVERY.source&&r.destination===SPEED_RECOVERY.destination&&
      r.bus===SPEED_RECOVERY.bus&&r.signal===SPEED_RECOVERY.signal).map(r=>({
        sessionId:'synthetic-speed',service:SPEED_RECOVERY.id,source:r.source,destination:r.destination,
        bus:r.bus,signal:r.signal,sequence:r.seq,timeMs:r.timeMs}));
    this.supervisor.step(this.lab.time,observations);
    return this.view();
  }
  view(){return {origin:'SYNTHETIC',...this.supervisor.snapshot(),faults:[...this.lab.faults]};}
  export(){return {schema:'zarc.studio.synthetic-recovery/1',origin:'SYNTHETIC',
    policyAllowed:this.allowRecovery,supervisor:this.supervisor.export(),vehicle:this.lab.exportLog()};}
}
