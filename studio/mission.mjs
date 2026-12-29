// SPDX-License-Identifier: Apache-2.0
// Local, deterministic demonstration orchestration. No physical or native claims.
import {VehicleLab,ECU_IDS,TRANSPORTS,VENDORS,compatible} from '../lab/vehicle-lifecycle.mjs';
import {composeArchitecture,DEVICES,USE_CASES,INPUT_RANGES} from '../lab/vehicle-composer.mjs';
import {configureBoard,executeBoard} from './mission-board.mjs';

const check=(condition,message)=>{if(!condition)throw Error(message);};
const copy=x=>JSON.parse(JSON.stringify(x));
const initial=()=>composeArchitecture({useCases:Object.keys(USE_CASES)});
const uint=(v,max)=>Number.isSafeInteger(v)&&v>=0&&v<=max;

export class Mission {
  constructor(lab=new VehicleLab({capacity:100000})){
    this.lab=lab;this.reset();
  }
  reset(){
    this.lab.stop();this.lab.clearAssembly();this.lab.configure(initial());
    this.commands=[];this.frames=[];this.events=[];this.faults={};this.delays={};
    this.pending=[];this.ipc=[];this.ipcStats={sent:0,received:0,full:0,peak:0,latencyMs:0};
    this.capacity=8;this.slots={active:'1.0.0',staged:null,previous:null,status:'IDLE'};
    this.diagnostics=[];this.session='default';this.results=[];this.road='dry';this.sensorFaults={};this.board=null;
    this.note('reset',{});return this.view();
  }
  note(kind,data){this.events.push({timeMs:this.lab.time,kind,...copy(data)});if(this.events.length>100000)this.events.shift();}
  command(type,args={}){
    check(typeof type==='string'&&args&&typeof args==='object'&&!Array.isArray(args),'Invalid command');
    check(this.commands.length<10000,'Session command limit reached; export and reset');
    const a=copy(args);
    switch(type){
      case 'start':this.lab.start();break;
      case 'drive':this.lab.drive(a.throttle??0.6);break;
      case 'target':this.lab.setTargetSpeed(a.speed);break;
      case 'board-attach':{
        check(this.lab.mode==='OFF','Power off before attaching a board');
        const board=configureBoard(a.board,a.bindings??{},a.program);
        check(Object.values(board.bindings).every(d=>this.lab.assembly?.devices.includes(d)),'Board device is not installed');
        this.board=board;this.lab.boardOutputs={};break;
      }
      case 'board-detach':
        check(this.lab.mode==='OFF','Power off before detaching a board');
        this.board=null;this.lab.boardOutputs={};break;
      case 'park':this.lab.park();break;
      case 'stop':this.lab.stop();break;
      case 'wake':this.lab.wake(a.ecu);break;
      case 'release':this.lab.release(a.ecu);break;
      case 'policy':this.lab.setPolicy(a.policy);break;
      case 'replace':
        this.lab.replace(a.ecu,a.vendor);break;
      case 'bus':
        this.lab.setFault(a.bus,a.enabled);break;
      case 'sensor':{
        check(Object.hasOwn(INPUT_RANGES,a.sensor)&&typeof a.enabled==='boolean','Invalid sensor fault');
        check(this.lab.assembly?.devices.includes(a.sensor),'Sensor not installed');
        if(a.enabled){this.lab.setDeviceInput(a.sensor,a.value);this.sensorFaults[a.sensor]=a.value;}
        else {delete this.sensorFaults[a.sensor];delete this.lab.deviceInputs[a.sensor];this.lab.record('peripheral',{device:a.sensor,message:'Sensor restored'});}
        this.note('sensor-fault',{...a});break;
      }
      case 'road':
        check(['dry','wet','rough'].includes(a.road),'Unknown road condition');this.road=a.road;this.lab.road=a.road;break;
      case 'delay':
        check(TRANSPORTS.includes(a.bus)&&uint(a.ms,5000),'Invalid message delay');
        this.delays[a.bus]=a.ms;this.lab.setDelay(a.bus,a.ms);break;
      case 'ipc-capacity':
        check(uint(a.capacity,64)&&a.capacity>0,'Invalid IPC capacity');
        check(!this.ipc.length,'Drain IPC queue before resizing');this.capacity=a.capacity;break;
      case 'ipc-send':
        check(this.lab.mode==='RUNNING','Start vehicle before sending IPC');
        for(let i=0;i<Math.min(64,Math.max(1,Number.isSafeInteger(a.count)?a.count:1));i++){
          if(this.ipc.length>=this.capacity){this.ipcStats.full++;this.note('ipc-full',{});continue;}
          const msg={sequence:++this.ipcStats.sent,source:'application-core',destination:'control-core',sentMs:this.lab.time};
          this.ipc.push(msg);this.ipcStats.peak=Math.max(this.ipcStats.peak,this.ipc.length);this.note('ipc-send',msg);
        }break;
      case 'ipc-drain':this.drainIpc();break;
      case 'configure':{
        check(this.lab.mode==='OFF','Power off before changing architecture');
        const plan=composeArchitecture(a.selection??{});
        check(!this.board||Object.values(this.board.bindings).every(d=>plan.devices.includes(d)),'Detach board before removing its devices');
        this.lab.configure(plan);break;
      }
      case 'ota-stage':
        check(typeof a.version==='string'&&/^\d+\.\d+\.\d+$/.test(a.version),'Use a semantic version');
        check(a.version!==this.slots.active,'Version already active');
        this.slots.staged=a.version;this.slots.status='STAGED';break;
      case 'ota-validate':
        check(this.slots.status==='STAGED','Stage an update first');
        check(typeof a.passed==='boolean','Validation result required');
        this.slots.status=a.passed?'VALIDATED':'REJECTED';break;
      case 'ota-activate':
        check(this.slots.status==='VALIDATED','Validate update first');
        this.slots.previous=this.slots.active;this.slots.active=this.slots.staged;
        this.slots.staged=null;this.slots.status='ACTIVE';break;
      case 'ota-health':
        check(this.slots.status==='ACTIVE'&&typeof a.passed==='boolean','No active update to assess');
        if(a.passed)this.slots.status='CONFIRMED';
        else {check(this.slots.previous,'No rollback image');const v=this.slots.active;this.slots.active=this.slots.previous;this.slots.previous=v;this.slots.status='ROLLED_BACK';}
        break;
      case 'diagnostic-session':
        check(['default','extended'].includes(a.session),'Unknown diagnostic session');this.session=a.session;break;
      case 'dtc-read':this.captureDtc();break;
      case 'tick':
        check(uint(a.steps??1,1000)&&(a.steps??1)>0,'Invalid step count');
        for(let i=0;i<(a.steps??1);i++)this.step();break;
      default:throw Error('Unknown command');
    }
    this.commands.push({type,args:a});this.note('command',{type,args:a});return this.view();
  }
  step(){
    if(this.board&&this.lab.mode!=='OFF'){
      const inputs={switch:this.lab.deviceInputs.switch??1,temperature:this.lab.deviceInputs.temperature??22};
      this.board=executeBoard(this.board,inputs);
      this.lab.boardOutputs=this.board.program==='lighting'?{lamp:this.board.output}:this.board.program==='climate'?{fan:this.board.output}:{};
      this.note('board-step',{board:this.board.board,output:this.board.output,steps:this.board.steps});
    }
    this.lab.tick();
    if(this.ipc.length)this.drainIpc(1);
    this.frames.push(this.lab.snapshot());
    if(this.frames.length>10000)this.frames.shift();
  }
  drainIpc(limit=64){
    for(let i=0;i<limit&&this.ipc.length;i++){
      const msg=this.ipc.shift(),latencyMs=this.lab.time-msg.sentMs;
      this.ipcStats.received++;this.ipcStats.latencyMs=latencyMs;
      this.note('ipc-receive',{...msg,latencyMs});
    }
  }
  captureDtc(){
    const codes=[...this.lab.faults].map(bus=>({code:'SIM-BUS-'+bus,status:'ACTIVE'}));
    for(const sensor of Object.keys(this.sensorFaults))codes.push({code:'SIM-SENSOR-'+sensor,status:'ACTIVE'});
    const snapshot={timeMs:this.lab.time,session:this.session,codes,vehicle:this.lab.snapshot()};
    this.diagnostics.push(snapshot);this.note('diagnostic-snapshot',{codes});return snapshot;
  }
  view(){
    return {vehicle:this.lab.snapshot(),road:this.road,ipc:{...this.ipcStats,depth:this.ipc.length,capacity:this.capacity},
      slots:copy(this.slots),board:copy(this.board),session:this.session,pending:this.lab.pending.length,diagnostics:copy(this.diagnostics.slice(-20)),
      events:copy(this.events.slice(-80)),results:copy(this.results)};
  }
  export(){
    return {schema:'zarc.studio.mission/1',scope:'SYNTHETIC_BEHAVIOURAL',commands:copy(this.commands),
      events:copy(this.events),frames:copy(this.frames),vehicleLog:this.lab.exportLog(),results:copy(this.results)};
  }
  replay(count=this.commands.length){
    check(uint(count,this.commands.length),'Invalid replay position');
    const commands=copy(this.commands.slice(0,count)),other=new Mission();
    for(const c of commands)other.command(c.type,c.args);
    return other;
  }
}

export const SCENARIOS=Object.freeze({
  lifecycle:[['start'],['tick'],['drive',{throttle:0.8}],['tick',{steps:5}],['park'],['tick',{steps:30}]],
  recovery:[['start'],['tick'],['bus',{bus:'CAN',enabled:true}],['tick'],['dtc-read'],['bus',{bus:'CAN',enabled:false}],['tick'],['dtc-read']],
  replacement:[['start'],['tick'],['replace',{ecu:'infotainment',vendor:'alternate'}],['wake',{ecu:'infotainment'}],['tick']],
  ipc:[['start'],['tick'],['ipc-capacity',{capacity:2}],['ipc-send',{count:3}],['tick',{steps:2}]],
  update:[['ota-stage',{version:'2.0.0'}],['ota-validate',{passed:true}],['ota-activate'],['ota-health',{passed:false}]],
  transport:[['start'],['tick'],['delay',{bus:'CAN',ms:500}],['tick'],['tick',{steps:5}]],
  driving:[['start'],['tick'],['drive'],['target',{speed:12}],['road',{road:'wet'}],['tick',{steps:10}]],
  sensor:[['start'],['tick'],['drive'],['target',{speed:12}],['sensor',{sensor:'speed',enabled:true,value:45}],['tick'],['dtc-read'],['sensor',{sensor:'speed',enabled:false}],['dtc-read']],
  board:[['board-attach',{board:'virtual-body',program:'climate',bindings:{temperature:'temperature',fan:'fan'}}],['start'],['tick',{steps:3}]],
  architecture:[['configure',{selection:{useCases:['lighting','climate']}}],['start'],['tick']]
});
export function runSuite(){
  const checks={
    lifecycle:m=>m.lab.mode==='PARKED'&&m.lab.snapshot().savedWh>0,
    recovery:m=>m.diagnostics[0].codes.length>0&&m.diagnostics[1].codes.length===0,
    replacement:m=>m.lab.ecus.infotainment.vendor==='alternate'&&m.lab.ecus.infotainment.state==='ACTIVE',
    ipc:m=>m.ipcStats.full===1&&m.ipcStats.received===2,
    update:m=>m.slots.status==='ROLLED_BACK'&&m.slots.active==='1.0.0',
    transport:m=>m.lab.log.some(r=>r.kind==='frame'&&r.action==='QUEUED')&&m.lab.log.some(r=>r.kind==='frame'&&r.bus==='CAN'&&r.action==='RECEIVE'),
    driving:m=>m.lab.speed>0&&m.lab.targetSpeed===12&&m.lab.road==='wet',
    sensor:m=>m.diagnostics[0].codes.length===1&&m.diagnostics[1].codes.length===0&&m.lab.log.some(r=>r.kind==='control'&&r.observedSpeed===45&&r.throttle===0),
    board:m=>m.board?.steps===3&&m.lab.boardOutputs.fan===0.2,
    architecture:m=>m.lab.assembly.nodes.some(n=>n.id==='body')&&!m.lab.assembly.devices.includes('motor')
  };
  return Object.entries(SCENARIOS).map(([id,steps])=>{
    try{
      const m=new Mission();for(const [type,args] of steps)m.command(type,args);
      const replay=m.replay();
      const passed=checks[id](m)&&JSON.stringify(replay.view())===JSON.stringify(m.view());
      return {id,requirement:'DEMO-'+id.toUpperCase(),status:passed?'PASS':'FAIL',evidence:m.export()};
    }catch(error){return {id,status:'FAIL',error:error.message};}
  });
}
