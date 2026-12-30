// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// Local, deterministic demonstration orchestration. No physical or native claims.
import {VehicleLab,ECU_IDS,TRANSPORTS,VENDORS,compatible} from '../lab/vehicle-lifecycle.mjs';
import {composeArchitecture,validateAssembly,DEVICES,USE_CASES,INPUT_RANGES} from '../lab/vehicle-composer.mjs';
import {configureBoard,executeBoard,attachNativeBoard,attachLiveBoard,validateLiveCapture} from './mission-board.mjs';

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
    check(typeof type==='string'&&args&&typeof args==='object'&&!Array.isArray(args),'INVALID_COMMAND');
    check(this.commands.length<10000,'SESSION_COMMAND_LIMIT_REACHED_EXPORT_AND_RESET');
    const a=copy(args);
    switch(type){
      case 'start':this.lab.start();break;
      case 'drive':this.lab.drive(a.throttle??0.6);break;
      case 'target':this.lab.setTargetSpeed(a.speed);break;
      case 'board-attach':{
        check(this.lab.mode==='OFF','POWER_OFF_BEFORE_ATTACHING_A_BOARD');
        const board=configureBoard(a.board,a.bindings??{},a.program,a.configuration??{});
        check(Object.values(board.bindings).every(d=>this.lab.assembly?.devices.includes(d)),'BOARD_DEVICE_IS_NOT_INSTALLED');
        this.board=board;this.lab.boardOutputs={};break;
      }
      case 'native-live-attach':{
        check(this.lab.mode==='OFF','POWER_OFF_BEFORE_ATTACHING_A_BOARD');
        check(this.lab.assembly?.devices.includes('lamp'),'BOARD_DEVICE_IS_NOT_INSTALLED');
        this.board=attachLiveBoard(a.board,a.capture);this.lab.boardOutputs={};break;
      }
      case 'native-live-update':{
        check(this.board?.program==='native-live'&&!this.board.disconnected,'NO_LIVE_BOARD');
        const capture=validateLiveCapture(a.capture),previous=this.board.capture;
        check(capture.operationId===previous.operationId&&capture.projectInputSha256===previous.projectInputSha256&&
          capture.frames.length>=previous.frames.length&&previous.frames.every((f,i)=>JSON.stringify(f)===JSON.stringify(capture.frames[i])),
          'LIVE_CAPTURE_IDENTITY_OR_HISTORY_CHANGED');
        this.board.capture=capture;break;
      }
      case 'native-live-disconnect':
        check(this.board?.program==='native-live','NO_LIVE_BOARD');
        this.board.disconnected=true;this.lab.boardOutputs={};break;
      case 'native-attach':{
        check(this.lab.mode==='OFF','POWER_OFF_BEFORE_ATTACHING_A_BOARD');
        check(this.lab.assembly?.devices.includes('lamp'),'BOARD_DEVICE_IS_NOT_INSTALLED');
        this.board=attachNativeBoard(a.board,a.capture);this.lab.boardOutputs={};break;
      }
      case 'board-detach':
        check(this.lab.mode==='OFF','POWER_OFF_BEFORE_DETACHING_A_BOARD');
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
      case 'sensor-input':
        this.lab.setDeviceInput(a.sensor,a.value);break;
      case 'sensor-connection':
        this.lab.setDeviceConnected(a.sensor,a.connected);break;
      case 'door':{
        check(typeof a.open==='boolean'&&this.lab.assembly?.devices.includes('door'),'DOOR_NOT_INSTALLED');
        check(this.lab.mode!=='OFF'&&this.lab.mode!=='STARTING','START_VEHICLE_BEFORE_DOOR_EVENT');
        check(!this.lab.disconnectedDevices.has('door'),'DOOR_SENSOR_DISCONNECTED');
        this.lab.setDeviceInput('door',Number(a.open));
        if(a.open){this.lab.wake('body');}
        else if(this.lab.mode==='PARKED'&&this.lab.demands.has('body'))this.lab.release('body');
        this.note('door',{open:a.open});break;
      }
      case 'sensor':{
        check(Object.hasOwn(INPUT_RANGES,a.sensor)&&typeof a.enabled==='boolean','INVALID_SENSOR_FAULT');
        check(this.lab.assembly?.devices.includes(a.sensor),'SENSOR_NOT_INSTALLED');
        if(a.enabled){this.lab.setDeviceInput(a.sensor,a.value);this.sensorFaults[a.sensor]=a.value;}
        else {delete this.sensorFaults[a.sensor];delete this.lab.deviceInputs[a.sensor];this.lab.record('peripheral',{device:a.sensor,message:'SENSOR_RESTORED'});}
        this.note('sensor-fault',{...a});break;
      }
      case 'road':
        check(['dry','wet','rough'].includes(a.road),'UNKNOWN_ROAD_CONDITION');this.road=a.road;this.lab.road=a.road;break;
      case 'delay':
        check(TRANSPORTS.includes(a.bus)&&uint(a.ms,5000),'INVALID_MESSAGE_DELAY');
        this.delays[a.bus]=a.ms;this.lab.setDelay(a.bus,a.ms);break;
      case 'ipc-capacity':
        check(uint(a.capacity,64)&&a.capacity>0,'INVALID_IPC_CAPACITY');
        check(!this.ipc.length,'DRAIN_IPC_QUEUE_BEFORE_RESIZING');this.capacity=a.capacity;break;
      case 'ipc-send':
        check(this.lab.mode==='RUNNING','START_VEHICLE_BEFORE_SENDING_IPC');
        for(let i=0;i<Math.min(64,Math.max(1,Number.isSafeInteger(a.count)?a.count:1));i++){
          if(this.ipc.length>=this.capacity){this.ipcStats.full++;this.note('ipc-full',{});continue;}
          const msg={sequence:++this.ipcStats.sent,source:'application-core',destination:'control-core',sentMs:this.lab.time};
          this.ipc.push(msg);this.ipcStats.peak=Math.max(this.ipcStats.peak,this.ipc.length);this.note('ipc-send',msg);
        }break;
      case 'ipc-drain':this.drainIpc();break;
      case 'configure':{
        check(this.lab.mode==='OFF','POWER_OFF_BEFORE_CHANGING_ARCHITECTURE');
        const plan=composeArchitecture(a.selection??{});
        check(!this.board||Object.values(this.board.bindings).every(d=>plan.devices.includes(d)),'DETACH_BOARD_BEFORE_REMOVING_ITS_DEVICES');
        this.lab.configure(plan);break;
      }
      case 'feature-outputs':{
        check(a.outputs&&typeof a.outputs==='object'&&!Array.isArray(a.outputs)&&
          Object.entries(a.outputs).every(([k,v])=>['fan','lamp'].includes(k)&&(v===null||Number.isFinite(v)&&v>=0&&v<=1)),
          'INVALID_FEATURE_OUTPUTS');
        check(!this.board||Object.values(a.outputs).every(v=>v===null),'BOARD_OUTPUTS_ALREADY_OWNED');
        for(const [k,v] of Object.entries(a.outputs)){
          if(v===null)delete this.lab.boardOutputs[k];else this.lab.boardOutputs[k]=v;
        }
        break;
      }
      case 'ota-stage':
        check(typeof a.version==='string'&&/^\d+\.\d+\.\d+$/.test(a.version),'USE_A_SEMANTIC_VERSION');
        check(a.version!==this.slots.active,'VERSION_ALREADY_ACTIVE');
        this.slots.staged=a.version;this.slots.status='STAGED';break;
      case 'ota-validate':
        check(this.slots.status==='STAGED','STAGE_AN_UPDATE_FIRST');
        check(typeof a.passed==='boolean','VALIDATION_RESULT_REQUIRED');
        this.slots.status=a.passed?'VALIDATED':'REJECTED';break;
      case 'ota-activate':
        check(this.slots.status==='VALIDATED','VALIDATE_UPDATE_FIRST');
        this.slots.previous=this.slots.active;this.slots.active=this.slots.staged;
        this.slots.staged=null;this.slots.status='ACTIVE';break;
      case 'ota-health':
        check(this.slots.status==='ACTIVE'&&typeof a.passed==='boolean','NO_ACTIVE_UPDATE_TO_ASSESS');
        if(a.passed)this.slots.status='CONFIRMED';
        else {check(this.slots.previous,'NO_ROLLBACK_IMAGE');const v=this.slots.active;this.slots.active=this.slots.previous;this.slots.previous=v;this.slots.status='ROLLED_BACK';}
        break;
      case 'diagnostic-session':
        check(['default','extended'].includes(a.session),'UNKNOWN_DIAGNOSTIC_SESSION');this.session=a.session;break;
      case 'dtc-read':this.captureDtc();break;
      case 'tick':
        check(uint(a.steps??1,1000)&&(a.steps??1)>0,'INVALID_STEP_COUNT');
        for(let i=0;i<(a.steps??1);i++)this.step();break;
      default:throw Error('UNKNOWN_COMMAND');
    }
    this.commands.push({type,args:a});this.note('command',{type,args:a,logSequence:this.lab.sequence});return this.view();
  }
  step(){
    if(this.board&&this.lab.mode!=='OFF'){
      const inputs={switch:this.lab.deviceInputs.switch??1,temperature:this.lab.deviceInputs.temperature??22,voltage:this.lab.deviceInputs.voltage??12};
      const required=this.board.program==='climate'?'temperature':this.board.program==='lighting'?'switch':
        this.board.program==='configurable'?this.board.configuration.input:null;
      if(required&&this.lab.disconnectedDevices.has(required))this.board.output=null;
      else this.board=executeBoard(this.board,inputs);
      const output=this.board.program==='configurable'?this.board.configuration.output:
        ['lighting','native-capture','native-live'].includes(this.board.program)?'lamp':this.board.program==='climate'?'fan':null;
      if(output){delete this.lab.boardOutputs[output];if(this.board.output!==null)this.lab.boardOutputs[output]=this.board.output;}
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
    for(const sensor of this.lab.disconnectedDevices)codes.push({code:'SIM-DISCONNECTED-'+sensor,status:'ACTIVE'});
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
    check(uint(count,this.commands.length),'INVALID_REPLAY_POSITION');
    const commands=copy(this.commands.slice(0,count)),other=new Mission();
    for(const c of commands)other.command(c.type,c.args);
    return other;
  }
}

export const SCENARIOS=Object.freeze({
  braking:[['start'],['tick'],['sensor',{sensor:'brakePressure',enabled:true,value:80}],['tick']],
  door:[['start'],['tick'],['park'],['tick',{steps:25}],['door',{open:true}],['tick'],['door',{open:false}],['tick',{steps:6}]],
  disconnect:[['start'],['tick'],['drive'],['target',{speed:12}],['sensor-connection',{sensor:'speed',connected:false}],['tick'],['dtc-read'],['sensor-connection',{sensor:'speed',connected:true}],['tick'],['dtc-read']],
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
export function runSuite(ids=Object.keys(SCENARIOS)){
  const checks={
    braking:m=>m.lab.log.some(r=>r.kind==='frame'&&r.action==='RECEIVE'&&r.signal==='brake.pressure'&&r.value===80),
    door:m=>m.lab.log.some(r=>r.kind==='lifecycle'&&r.ecu==='body'&&r.to==='WAKING')&&m.lab.ecus.body.state==='SUSPENDED',
    disconnect:m=>m.diagnostics[0].codes.some(c=>c.code==='SIM-DISCONNECTED-speed')&&m.diagnostics[1].codes.length===0&&m.lab.log.some(r=>r.kind==='control'&&r.observedSpeed===null&&r.throttle===0),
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
  return Object.entries(SCENARIOS).filter(([id])=>ids.includes(id)).map(([id,steps])=>{
    try{
      const m=new Mission();for(const [type,args] of steps)m.command(type,args);
      const replay=m.replay();
      const passed=checks[id](m)&&JSON.stringify(replay.view())===JSON.stringify(m.view());
      return {id,requirement:'DEMO-'+id.toUpperCase(),status:passed?'PASS':'FAIL',evidence:m.export()};
    }catch(error){return {id,status:'FAIL',error:error.message};}
  });
}

export function runInstalledSuite(plan){
  try{
    const assembly=validateAssembly(plan),m=new Mission();
    m.command('configure',{selection:assembly.selection});m.command('start');m.command('tick');
    for(const node of assembly.nodes)if(node.id!=='gateway')m.command('wake',{ecu:node.id});
    m.command('tick',{steps:2});
    const rows=m.lab.log,missing=assembly.links.filter(l=>!rows.some(r=>r.kind==='frame'&&r.action==='RECEIVE'&&
      r.bus===l.bus&&r.source===l.source&&r.destination===l.destination&&r.signal===l.signal));
    return [{id:'installed-compatibility',requirement:'DEMO-SUPPLIER-COMPATIBILITY',status:missing.length?'FAIL':'PASS',
      evidence:{selection:assembly.selection,missingLinks:missing,events:rows.filter(r=>r.kind==='frame').slice(-100)}}];
  }catch(error){return [{id:'installed-compatibility',status:'FAIL',error:error.message}];}
}

/** Separate AAOS central-compute demonstration. Firmware labels describe the
 * modeled deployment, and do not imply that Android or ZARC is running here. */
export const AAOS_ROLES=Object.freeze({gateway:'ZARC',powertrain:'VENDOR',body:'ZARC',infotainment:'AAOS'});
export function admitAaosTelemetry(frame,now=Date.now()){
  const range=(p,min,max)=>p&&['AVAILABLE','UNAVAILABLE'].includes(p.status)&&Number.isSafeInteger(p.area)&&
    (p.status==='UNAVAILABLE'?p.value===null:Number.isFinite(p.value)&&p.value>=min&&p.value<=max);
  if(!frame||frame.schema!=='zarc.aaos.telemetry/1'||typeof frame.sessionId!=='string'||
    !/^[a-f0-9-]{36}$/.test(frame.sessionId)||!/^emulator-\d+$/.test(frame.serial??'')||
    frame.source!=='AAOS_REFERENCE_VHAL_DEBUG'||!Number.isSafeInteger(frame.timestampMs)||
    Math.abs(now-frame.timestampMs)>15000||typeof frame.writesEnabled!=='boolean'||
    !range(frame.properties?.speed,0,45)||!range(frame.properties?.temperatureSet,16,30)||!range(frame.properties?.headlights,0,2)||
    !(frame.ack===null||frame.ack&&Number.isSafeInteger(frame.ack.sequence)&&['APPLIED','FAILED'].includes(frame.ack.status)))
    throw Error('INVALID_AAOS_TELEMETRY');
  return copy(frame);
}
export class AaosDemo{
  constructor(){this.reset();}
  reset(){
    this.mission=new Mission();this.implementations={...AAOS_ROLES};this.targetTemperature=21;
    this.events=[];this.properties={};this.external=null;this.useExternal=false;this.centralZarc=false;this.sequence=0;this.lastLogSequence=0;
  }
  implementation(role,kind){
    check(this.mission.lab.mode==='OFF'&&Object.hasOwn(AAOS_ROLES,role)&&
      (role==='infotainment'?kind==='AAOS':['ZARC','VENDOR'].includes(kind)),'INVALID_AAOS_DEPLOYMENT');
    this.implementations[role]=kind;
  }
  attachZarc(capture,live=false){
    check(this.implementations.body==='ZARC','BODY_ZARC_REQUIRED');
    this.mission.command(live?'native-live-attach':'native-attach',{board:'virtual-body',capture});
    this.event('native-zarc-attachment',{live});
  }
  setCentralZarc(enabled){check(this.mission.lab.mode==='OFF'&&typeof enabled==='boolean','INVALID_AAOS_DEPLOYMENT');this.centralZarc=enabled;}
  event(kind,data){this.events.push({sequence:++this.sequence,timeMs:this.mission.lab.time,kind,...copy(data)});if(this.events.length>10000)this.events.shift();}
  start(){
    this.mission.command('start');this.mission.command('tick');
    this.mission.command('wake',{ecu:'infotainment'});this.mission.command('tick');
    this.event('central-ready',{implementation:'AAOS_MODEL',boundary:'VHAL_MODEL'});this.project();
  }
  drive(speed){this.mission.command('drive');this.mission.command('target',{speed});}
  park(){this.mission.command('park');this.mission.command('wake',{ecu:'infotainment'});this.project();}
  stop(){this.mission.command('stop');this.project();}
  temperature(value){
    check(Number.isFinite(value)&&value>=16&&value<=30,'INVALID_TEMPERATURE_SET');
    this.targetTemperature=value;this.event('property-request',{property:'HVAC_TEMPERATURE_SET',value,origin:'STUDIO'});
    this.project();
  }
  externalFrame(frame){const next=admitAaosTelemetry(frame);if(this.external?.timestampMs!==next.timestampMs)this.event('bridge-telemetry',{sessionId:next.sessionId,serial:next.serial,properties:next.properties});this.external=next;}
  selectExternal(enabled){if(this.useExternal&&!enabled)this.mission.command('sensor',{sensor:'speed',enabled:false});this.useExternal=Boolean(enabled);this.event('source-selection',{external:this.useExternal});}
  step(){
    const lab=this.mission.lab;
    if(this.useExternal){
      const ext=this.external&&admitAaosTelemetry(this.external);
      if(!ext||ext.properties.speed.status!=='AVAILABLE'||ext.properties.temperatureSet.status!=='AVAILABLE')throw Error('AAOS_EXTERNAL_UNAVAILABLE');
      if(ext.properties.speed.status==='AVAILABLE')this.mission.command('sensor-input',{sensor:'speed',value:ext.properties.speed.value});
      if(ext.properties.temperatureSet.status==='AVAILABLE')this.targetTemperature=ext.properties.temperatureSet.value;
    }
    const current=lab.deviceInputs.temperature??(22+2*Math.sin(lab.time/5000));
    const fan=Math.max(0,Math.min(1,Math.abs(current-this.targetTemperature)/8));
    lab.boardOutputs.fan=fan;this.mission.command('tick');
    const traffic=[];
    for(let i=lab.log.length-1;i>=0&&lab.log[i].seq>this.lastLogSequence;i--){
      const row=lab.log[i];if(row.kind==='frame'&&row.action==='RECEIVE')traffic.push(row);
    }
    for(const row of traffic.reverse()){
      this.event('ecu-traffic',{source:row.source,destination:row.destination,bus:row.bus,signal:row.signal,value:row.value,
        sourceFirmware:this.implementations[row.source],destinationFirmware:this.implementations[row.destination]});
    }
    this.lastLogSequence=lab.sequence;this.project(fan);
  }
  project(fan=0){
    const lab=this.mission.lab,ready=lab.mode!=='OFF';
    const values={PERF_VEHICLE_SPEED:ready?(lab.deviceInputs.speed??lab.speed):null,
      HVAC_TEMPERATURE_SET:ready?this.targetTemperature:null,HVAC_FAN_SPEED:ready?Math.round(fan*5):null,
      HEADLIGHTS_STATE:ready?(lab.boardOutputs.lamp??null):null};
    for(const [property,value] of Object.entries(values))if(this.properties[property]!==value){
      this.properties[property]=value;{
      this.event('vhal-property',{property,value,origin:'AAOS_MODEL',status:value===null?'UNAVAILABLE':'AVAILABLE'});
      if(this.centralZarc)this.event('zarc-adapter',{property,value,origin:'AAOS_MODEL'});
    }
    }
  }
  view(){return {implementations:{...this.implementations},centralZarc:this.centralZarc,vehicle:this.mission.view().vehicle,
    properties:{...this.properties},external:this.external?copy(this.external):null,useExternal:this.useExternal,events:copy(this.events.slice(-40))};}
  export(){return {schema:'zarc.aaos.central-demo/1',scope:'BEHAVIOURAL_WITH_OPTIONAL_VHAL_BRIDGE',
    implementations:{...this.implementations},centralZarc:this.centralZarc,properties:{...this.properties},events:copy(this.events),
    external:this.external?copy(this.external):null,mission:this.mission.export()};}
}

/** Predefined heterogeneous SDV demonstration. Platform labels describe deployment
 * intent. Only the optional external collector establishes observed log sources. */
export const MIXED_PRESET=Object.freeze({
  id:'aaos-linux-zephyr',name:'Android Automotive + Linux + Zephyr',
  roles:Object.freeze({
    infotainment:{platform:'AAOS',firmware:'VENDOR'},
    gateway:{platform:'LINUX',firmware:'ZARC'},
    body:{platform:'ZEPHYR',firmware:'ZARC'},
    powertrain:{platform:'ZEPHYR',firmware:'VENDOR'}
  })
});
export function applyMixedPreset(demo){
  check(demo instanceof AaosDemo&&demo.mission.lab.mode==='OFF','POWER_OFF_BEFORE_CHANGING_ARCHITECTURE');
  demo.reset();
  for(const [role,config] of Object.entries(MIXED_PRESET.roles))
    demo.implementation(role,role==='infotainment'?'AAOS':config.firmware);
  return demo.view();
}
const LOG_SOURCES=['AAOS','LINUX','ZEPHYR'];
/** Admit only fresh collector snapshots. Keep observed rows for this browser
 * session; the collector's NDJSON archive is the full capture. */
export class MixedLogView{
  constructor(){this.reset();}
  reset(){this.sessionId=null;this.sequence=0;this.rows=[];this.sources={};this.gaps=0;}
  accept(s,now=Date.now()){
    check(s&&s.schema==='zarc.mixed-ecu.logs/1'&&typeof s.sessionId==='string'&&
      /^[a-f0-9-]{36}$/.test(s.sessionId)&&Number.isSafeInteger(s.timestampMs)&&
      Math.abs(now-s.timestampMs)<=15000&&Number.isSafeInteger(s.sequence)&&s.sequence>=0&&
      Number.isSafeInteger(s.firstSequence)&&s.firstSequence>=1&&s.sources&&typeof s.sources==='object'&&
      !Array.isArray(s.sources)&&Object.entries(s.sources).every(([k,v])=>LOG_SOURCES.includes(k)&&
        ['CONNECTED','WAITING','STOPPED','ERROR'].includes(v))&&Array.isArray(s.rows)&&s.rows.length<=2000,
      'INVALID_LOG_SNAPSHOT');
    let seq=s.firstSequence-1;
    for(const r of s.rows)check(r&&LOG_SOURCES.includes(r.source)&&Number.isSafeInteger(r.sequence)&&
      r.sequence===++seq&&Number.isSafeInteger(r.receivedMs)&&typeof r.message==='string'&&
      r.message.length<=8192&&typeof r.truncated==='boolean','INVALID_LOG_ROW');
    check(seq===s.sequence,'INVALID_LOG_SEQUENCE');
    if(this.sessionId!==s.sessionId){this.reset();this.sessionId=s.sessionId;}
    check(s.sequence>=this.sequence,'LOG_SEQUENCE_REGRESSION');
    if(s.firstSequence>this.sequence+1)this.gaps+=s.firstSequence-this.sequence-1;
    for(const r of s.rows)if(r.sequence>this.sequence)this.rows.push(copy(r));
    if(this.rows.length>10000){this.gaps+=this.rows.length-10000;this.rows.splice(0,this.rows.length-10000);}
    this.sequence=s.sequence;this.sources={...s.sources};return this.view();
  }
  view(source='ALL'){return {sessionId:this.sessionId,sequence:this.sequence,sources:{...this.sources},
    omitted:this.gaps,rows:copy(this.rows.filter(r=>source==='ALL'||r.source===source).slice(-100))};}
  signals(){
    for(let i=this.rows.length-1;i>=0;i--){
      const r=this.rows[i];if(r.source!=='ZEPHYR')continue;
      try{
        const v=JSON.parse(r.message);
        if(v.event==='body-state'&&[v.speed,v.door,v.fault,v.lamp].every(Number.isFinite)&&
          ['ACTIVE','SLEEP'].includes(v.powerState))return {receivedMs:r.receivedMs,sequence:r.sequence,...v};
      }catch{}
    }
    return null;
  }
  export(){return {schema:'zarc.mixed-ecu.observed/1',sessionId:this.sessionId,sequence:this.sequence,
    sources:{...this.sources},omitted:this.gaps,rows:copy(this.rows)};}
}

/** Read-only projection of the portable multi-process lab's observed events. */
export class NetworkLogView{
  constructor(){this.reset();}
  reset(){this.sessionId=null;this.sequence=0;this.rows=[];this.omitted=0;this.snapshot=null;}
  accept(s,now=Date.now()){
    check(s&&s.schema==='zarc.virtual-network/1'&&typeof s.sessionId==='string'&&
      /^[a-f0-9-]{36}$/.test(s.sessionId)&&Number.isSafeInteger(s.timestampMs)&&
      Math.abs(now-s.timestampMs)<=15000&&Number.isSafeInteger(s.sequence)&&s.sequence>=0&&
      Number.isSafeInteger(s.firstSequence)&&s.firstSequence>=1&&Array.isArray(s.rows)&&s.rows.length<=1500&&
      Array.isArray(s.roles)&&s.roles.every(r=>['gateway','powertrain','body','cockpit'].includes(r))&&
      ['primary','alternate'].includes(s.vendor),'INVALID_NETWORK_SNAPSHOT');
    let seq=s.firstSequence-1;
    for(const r of s.rows)check(r&&r.sequence===++seq&&Number.isSafeInteger(r.receivedMs)&&
      ['gateway','powertrain','body','cockpit','broker','manager'].includes(r.source)&&
      typeof r.event==='string','INVALID_NETWORK_ROW');
    check(seq===s.sequence,'INVALID_NETWORK_SEQUENCE');
    if(this.sessionId!==s.sessionId){this.reset();this.sessionId=s.sessionId;}
    check(s.sequence>=this.sequence,'NETWORK_SEQUENCE_REGRESSION');
    if(s.firstSequence>this.sequence+1)this.omitted+=s.firstSequence-this.sequence-1;
    for(const r of s.rows)if(r.sequence>this.sequence)this.rows.push(copy(r));
    if(this.rows.length>10000){this.omitted+=this.rows.length-10000;this.rows.splice(0,this.rows.length-10000);}
    this.sequence=s.sequence;this.snapshot=copy({...s,rows:[]});return this.view();
  }
  view(source='ALL'){
    const latest={},buses={};let ipc=null;
    for(const r of this.rows){
      if(r.event==='lifecycle'||r.event==='power-model'||r.event==='signal'||r.event==='control')latest[r.source+':'+r.event]=r;
      if(r.event==='forward'||r.event==='transport-send'||r.event==='signal'){
        const bus=r.bus??'UNKNOWN';buses[bus]=(buses[bus]??0)+1;
      }
      if(r.event==='ipc-receive')ipc=r;
    }
    return {sessionId:this.sessionId,sequence:this.sequence,omitted:this.omitted,roles:this.snapshot?.roles??[],
      vendor:this.snapshot?.vendor??null,ack:this.snapshot?.ack??null,failure:this.snapshot?.failure??null,
      latest,buses,ipc,rows:this.rows.filter(r=>source==='ALL'||r.source===source).slice(-100)};
  }
  export(){return {schema:'zarc.virtual-network.observed/1',...this.view(),rows:copy(this.rows)};}
}
export function validNetworkControl(action,value){
  return (['speed','target'].includes(action)&&Number.isFinite(value)&&value>=0&&value<=45)||
    (['park','drive','door','fault'].includes(action)&&typeof value==='boolean')||
    (action==='replace'&&['primary','alternate'].includes(value));
}

export const {analyzeFleet,generateFleetDemo,mountFleetIntelligence}=(()=>{
// Local synthetic fleet analytics. Observations are supplied by the caller.
const MAX_ROWS=50000;
const id=x=>typeof x==='string'&&/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(x);
const check=(v,m)=>{if(!v)throw new TypeError(m);};
const keys=['vehicle','hardware','version','phase','fault','timeMs','observed'];
const valid=r=>r!==null&&typeof r==='object'&&!Array.isArray(r)&&
  Object.keys(r).length===keys.length&&keys.every(k=>Object.hasOwn(r,k))&&
  [r.vehicle,r.hardware,r.version].every(id)&&['baseline','candidate'].includes(r.phase)&&
  (r.fault===null||id(r.fault))&&Number.isSafeInteger(r.timeMs)&&r.timeMs>=0&&typeof r.observed==='boolean';

function analyzeFleet(rows,{fault,minSample=10,maxRateIncrease=0}={}){
  check(Array.isArray(rows)&&rows.length<=MAX_ROWS,'Invalid observation population');
  check(id(fault)&&Number.isSafeInteger(minSample)&&minSample>=1&&minSample<=MAX_ROWS&&
    Number.isFinite(maxRateIncrease)&&maxRateIncrease>=0&&maxRateIncrease<=1,'Invalid analysis policy');
  const seen=new Set(),vehicles=new Map(),groups=new Map(),discovery=new Map();
  let missing=0;
  for(const r of rows){
    check(valid(r),'Invalid observation');
    const key=JSON.stringify([r.vehicle,r.phase]);
    check(!seen.has(key),'Duplicate vehicle and phase');
    seen.add(key);
    const identity=JSON.stringify([r.hardware,r.version]);
    if(vehicles.has(r.vehicle))check(vehicles.get(r.vehicle)===identity,'Conflicting vehicle identity');
    vehicles.set(r.vehicle,identity);
    const group=JSON.stringify([r.hardware,r.version,r.phase]);
    if(!groups.has(group))groups.set(group,{hardware:r.hardware,version:r.version,phase:r.phase,total:0,observed:0,affected:0});
    const g=groups.get(group);g.total++;
    if(!r.observed){missing++;continue;}
    g.observed++;if(r.fault===fault)g.affected++;
    if(r.fault!==null){
      if(!discovery.has(r.fault))discovery.set(r.fault,{fault:r.fault,vehicles:new Set(),baseline:0,candidate:0});
      const d=discovery.get(r.fault);d.vehicles.add(r.vehicle);d[r.phase]++;
    }
  }
  const cohorts=[...groups.values()].sort((a,b)=>JSON.stringify([a.hardware,a.version,a.phase]).localeCompare(JSON.stringify([b.hardware,b.version,b.phase]),'en'))
    .map(g=>({...g,rate:g.observed?g.affected/g.observed:null}));
  const comparisons=[];
  for(const baseline of cohorts.filter(g=>g.phase==='baseline')){
    const candidate=cohorts.find(g=>g.phase==='candidate'&&g.hardware===baseline.hardware&&g.version===baseline.version);
    if(!candidate)continue;
    const sufficient=baseline.observed>=minSample&&candidate.observed>=minSample&&baseline.total===baseline.observed&&candidate.total===candidate.observed;
    const delta=baseline.rate===null||candidate.rate===null?null:candidate.rate-baseline.rate;
    comparisons.push({hardware:baseline.hardware,version:baseline.version,delta,
      verdict:!sufficient?'INSUFFICIENT_DATA':delta<=maxRateIncrease?'WITHIN_THRESHOLD':'REGRESSION'});
  }
  return {schema:'zarc-studio.fleet-analysis/1',origin:'CALLER_SUPPLIED',fault,policy:{minSample,maxRateIncrease},
    vehicles:vehicles.size,missing,cohorts,comparisons,
    recurringFaults:[...discovery.values()].filter(d=>d.vehicles.size>=2).map(d=>({fault:d.fault,vehicles:d.vehicles.size,baseline:d.baseline,candidate:d.candidate}))
      .sort((a,b)=>b.vehicles-a.vehicles||(a.fault<b.fault?-1:a.fault>b.fault?1:0)).slice(0,100),
    interpretation:'Descriptive cohort comparison only. Vehicle counts use one observation per phase. No causal or deployment approval is inferred.'};
}

// Paired synthetic vehicles keep hardware and version fixed. A candidate phase
// represents a proposed configuration on the same simulated population.
function generateFleetDemo(count=100,fix=false){
  check(Number.isSafeInteger(count)&&count>=20&&count<=10000&&typeof fix==='boolean','Invalid demo settings');
  const rows=[];
  for(let i=0;i<count;i++){
    const common={vehicle:'vehicle-'+i,hardware:i%2?'zone-b':'zone-a',version:'1.0.0'};
    const faulty=i%2===0&&i%5===0;
    rows.push({...common,phase:'baseline',fault:faulty?'signal-timeout':null,timeMs:0,observed:true});
    rows.push({...common,phase:'candidate',fault:faulty&&(!fix||i%20===0)?'signal-timeout':null,timeMs:1000,observed:true});
  }
  return rows;
}

function mountFleetIntelligence(host){
  check(host&&typeof host.append==='function','Invalid fleet panel host');
  const el=(tag,text='')=>{const n=document.createElement(tag);n.textContent=text;return n;};
  const panel=el('details'),title=el('summary','Fleet intelligence · synthetic lab');
  const note=el('p','Compare fault rates by hardware and version using simulated cohorts. Results are descriptive.');
  const label=el('label','Vehicles '),count=el('input');count.type='number';count.min='20';count.max='10000';count.value='100';label.append(count);
  const fixLabel=el('label','Apply staged candidate fix '),fix=el('input');fix.type='checkbox';fix.checked=true;fixLabel.append(fix);
  const status=el('p'),output=el('pre');status.setAttribute('role','status');output.tabIndex=0;
  const run=el('button','Compare cohorts');run.type='button';
  let report=null;
  run.onclick=()=>{try{report=analyzeFleet(generateFleetDemo(Number(count.value),fix.checked),{fault:'signal-timeout'});
    report.origin='SYNTHETIC';output.textContent=JSON.stringify(report,null,2);status.textContent='Comparison complete';save.disabled=false;
  }catch(e){report=null;output.textContent='';status.textContent=e.message;save.disabled=true;}};
  const save=el('button','Export comparison');save.type='button';save.disabled=true;
  save.onclick=()=>{if(!report)return;const url=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:'application/json'}));
    const a=el('a');a.href=url;a.download='fleet-comparison.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
  panel.append(title,note,label,fixLabel,run,save,status,output);host.append(panel);
  return panel;
}

return {analyzeFleet,generateFleetDemo,mountFleetIntelligence};
})();

