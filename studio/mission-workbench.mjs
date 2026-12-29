// SPDX-License-Identifier: Apache-2.0
import {Mission,runSuite} from './mission.mjs';
import {USE_CASES,DEVICES,SUPPLIERS,ROLES,composeArchitecture} from '../lab/vehicle-composer.mjs';
import {ECU_IDS,TRANSPORTS,NETWORK_POLICIES} from '../lab/vehicle-lifecycle.mjs';
import {BOARDS,getNativeCapture,retainNativeCapture,clearNativeCapture,getLiveCapture,retainLiveCapture,clearLiveCapture} from './mission-board.mjs';
const copy={"vehicleDemonstrationWorkbench":"Vehicle demonstration workbench","localBehaviouralSimulationBusFramesIpcPower":"Local behavioural simulation. Bus frames, IPC, power, DTCs and OTA slots are modeled. Native firmware execution requires the trusted runtime workspace.","sensorValue":"Sensor value","delayMs":"Delay ms","targetMS":"Target m/s","powerPolicy":"Power policy","updateVersion":"Update version","virtualBoard":"Virtual board","firmwareModel":"Firmware model","commandPosition":"Command position","resetSession":"Reset session","ignitionOn":"Ignition on","step":"Step","ignitionOff":"Ignition off","setClosedLoopSpeed":"Set closed-loop speed","applyRoad":"Apply road","drivingSimulation":"Driving simulation","failBus":"Fail bus","restoreBus":"Restore bus","applyDelay":"Apply delay","injectSensorFault":"Inject sensor fault","restoreSensor":"Restore sensor","faultInjectionAndTransportDelay":"Fault injection and transport delay","applyPolicyWhileOff":"Apply policy while off","wakeEcu":"Wake ECU","releaseDemand":"Release demand","replaceSuspendedEcu":"Replace suspended ECU","supplierReplacementAndPartialNetworking":"Supplier replacement and partial networking","send12IpcMessages":"Send 12 IPC messages","drainIpc":"Drain IPC","modeledMulticoreIpc":"Modeled multicore IPC","installArchitectureWhileOff":"Install architecture while off","eEArchitectureBuilder":"E/E architecture builder","attachModelWhileOff":"Attach model while off","detachModel":"Detach model","openNativeEmulatorWorkspace":"Open native emulator workspace","nativeWorkspaceUnavailable":"Native workspace unavailable","nativeReferenceProfile":"Native reference profile","qemuZephyr":"QEMU / Zephyr","selectConnectedNativeProfile":"Select connected native profile","connectATrustedHostAdvertisingThisProfile":"Connect a trusted host advertising this profile first","nativeReferenceProfilesRunThroughTheExisting":"Native reference profiles run through the existing trusted host. Custom board models above execute behaviourally and cannot be deployed as native firmware.","virtualEcuDevelopment":"Virtual ECU development","healthPass":"Health pass","healthFailureRollback":"Health failure / rollback","otaABUpdateModel":"OTA A/B update model","extendedSession":"Extended session","defaultSession":"Default session","captureDtcSnapshot":"Capture DTC snapshot","returnToLive":"Return to live","recordedCommandReplay":"Recorded command replay","runVerificationSuite":"Run verification suite","exportSessionEvidence":"Export session evidence","exportVerificationEvidence":"Export verification evidence","runVerificationFirst":"Run verification first","verificationAndEvidence":"Verification and evidence","modeledConsumption":"Modeled consumption ","alwaysOnBaseline":" Always-on baseline ","liveStateAndModeledEnergy":"Live state and modeled energy","recentBusAndElectricalEvents":"Recent bus and electrical events","ipcUpdateAndCommandEvents":"IPC, update and command events","vehicleDemonstrationWorkbench61":"Vehicle demonstration workbench · ","replay":" · REPLAY","live":" · LIVE","whModeled":" Wh modeled · ","whAlwaysOnReference":" Wh always-on reference","mS":" m/s · ","whModeledSavedIpc":" Wh modeled saved · IPC ","openDemonstration":"Open demonstration","demonstrationSession":"Demonstration session · ","errors":{"INVALID_COMMAND":"Invalid command","SESSION_COMMAND_LIMIT_REACHED_EXPORT_AND_RESET":"Session command limit reached; export and reset","POWER_OFF_BEFORE_ATTACHING_A_BOARD":"Power off before attaching a board","BOARD_DEVICE_IS_NOT_INSTALLED":"Board device is not installed","POWER_OFF_BEFORE_DETACHING_A_BOARD":"Power off before detaching a board","INVALID_SENSOR_FAULT":"Invalid sensor fault","SENSOR_NOT_INSTALLED":"Sensor not installed","SENSOR_RESTORED":"Sensor restored","UNKNOWN_ROAD_CONDITION":"Unknown road condition","INVALID_MESSAGE_DELAY":"Invalid message delay","INVALID_IPC_CAPACITY":"Invalid IPC capacity","DRAIN_IPC_QUEUE_BEFORE_RESIZING":"Drain IPC queue before resizing","START_VEHICLE_BEFORE_SENDING_IPC":"Start vehicle before sending IPC","POWER_OFF_BEFORE_CHANGING_ARCHITECTURE":"Power off before changing architecture","DETACH_BOARD_BEFORE_REMOVING_ITS_DEVICES":"Detach board before removing its devices","USE_A_SEMANTIC_VERSION":"Use a semantic version","VERSION_ALREADY_ACTIVE":"Version already active","STAGE_AN_UPDATE_FIRST":"Stage an update first","VALIDATION_RESULT_REQUIRED":"Validation result required","VALIDATE_UPDATE_FIRST":"Validate update first","NO_ACTIVE_UPDATE_TO_ASSESS":"No active update to assess","NO_ROLLBACK_IMAGE":"No rollback image","UNKNOWN_DIAGNOSTIC_SESSION":"Unknown diagnostic session","INVALID_STEP_COUNT":"Invalid step count","UNKNOWN_COMMAND":"Unknown command","INVALID_REPLAY_POSITION":"Invalid replay position","VIRTUAL_BODY_CONTROLLER":"Virtual body controller","VIRTUAL_GATEWAY_CONTROLLER":"Virtual gateway controller","UNKNOWN_VIRTUAL_BOARD":"Unknown virtual board","INVALID_PIN_BINDING":"Invalid pin binding","UNKNOWN_FIRMWARE_MODEL":"Unknown firmware model","FIRMWARE_MODEL_REQUIRES_ADDITIONAL_PINS":"Firmware model requires additional pins","INVALID_NATIVE_CAPTURE":"The native capture is invalid.","INVALID_BOARD_CONFIGURATION":"Check the board devices, gain and offset."},"boardNames":{"virtual-body":"Virtual body controller","virtual-gateway":"Virtual gateway controller"},"configurableBoard":"Configure board behavior","boardInput":"Input device","boardOutput":"Output device","gain":"Gain","offset":"Offset","installConfiguration":"Install configuration while off","attachNativeCapture":"Attach completed native capture as lamp output","nativeCaptureUnavailable":"Run the p01 native profile in the trusted workspace first.","nativeReplayNotice":"Native capture playback uses recorded output at one sample per second. It does not execute new firmware.","deviceRole":"Device ECU","previewArchitecture":"Preview architecture","attachLiveCapture":"Attach provisional native output","liveCaptureUnavailable":"Start a p01 native run with live capture enabled first."};

export async function mountMissionWorkbench(host){
  document.addEventListener('zarc-native-capture',event=>{try{retainNativeCapture(event.detail.report,event.detail.operationId);}catch{clearNativeCapture();}});
  document.addEventListener('zarc-native-capture-clear',clearNativeCapture);
  const mission=new Mission(),el=(tag,text='')=>{const n=document.createElement(tag);n.textContent=text;return n;};
  const clearLive=()=>{
    clearLiveCapture();
    if(mission.board?.program==='native-live'&&!mission.board.disconnected){
      mission.command('native-live-disconnect');render();
    }
  };
  document.addEventListener('zarc-native-live',event=>{
    try{
      retainLiveCapture(event.detail.live,event.detail.operationId);
      const capture=getLiveCapture(),board=mission.board;
      if(board?.program==='native-live'&&!board.disconnected){
        if(board.capture.operationId!==capture.operationId){clearLive();return;}
        if(capture.frames.length>board.capture.frames.length){mission.command('native-live-update',{capture});render();}
      }
    }catch{clearLive();}
  });
  document.addEventListener('zarc-native-live-clear',clearLive);
  const panel=el('details'),title=el('summary',copy.vehicleDemonstrationWorkbench),scope=el('p',
    copy.localBehaviouralSimulationBusFramesIpcPower);
  panel.className='mission-workbench';
  const status=el('p','Ready');status.setAttribute('role','status');
  const controls=el('div'),groups=el('div'),summary=el('pre'),events=el('pre'),evidence=el('pre'),missionEvents=el('pre');
  controls.className=groups.className='view-tools';
  let timer=null,preview=null,position=0,widgets=[],suiteResults=null;
  const stop=()=>{if(timer!==null)clearInterval(timer);timer=null;};
  const button=(name,fn)=>{const b=el('button',name);b.type='button';b.onclick=()=>{try{fn();status.textContent='Ready';}catch(e){status.textContent=copy.errors[e.message]??e.message;}render();};return b;};
  const select=(label,items)=>{const wrap=el('label',label+' '),s=el('select');for(const [v,n] of items){const o=el('option',n);o.value=v;s.append(o);}wrap.append(s);return [wrap,s];};
  const input=(label,type,value,min,max)=>{const wrap=el('label',label+' '),n=el('input');n.type=type;n.value=String(value);if(min!==undefined)n.min=String(min);if(max!==undefined)n.max=String(max);wrap.append(n);return [wrap,n];};
  const cmd=(type,args)=>{preview=null;mission.command(type,args);};
  const play=()=>{if(timer!==null)return;timer=setInterval(()=>{try{cmd('tick');render();}catch(e){stop();status.textContent=copy.errors[e.message]??e.message;}},100);};
  const [ecuLabel,ecu]=select('ECU',ECU_IDS.map(x=>[x,x]));
  const [vendorLabel,vendor]=select('Supplier',Object.entries(SUPPLIERS).map(([k,v])=>[k,v.name]));
  const [busLabel,bus]=select('Bus',TRANSPORTS.map(x=>[x,x]));
  const [sensorLabel,sensor]=select('Sensor',[['speed','Speed'],['temperature','Temperature'],['switch','Switch'],['voltage','Voltage']]);
  const [valueLabel,value]=input(copy.sensorValue,'number',20);
  const [delayLabel,delay]=input(copy.delayMs,'number',500,0,5000);
  const [speedLabel,speed]=input(copy.targetMS,'number',12,0,45);
  const [roadLabel,road]=select('Road',[['dry','Dry'],['wet','Wet'],['rough','Rough']]);
  const [policyLabel,policy]=select(copy.powerPolicy,Object.entries(NETWORK_POLICIES).map(([k,v])=>[k,v.name]));
  const [versionLabel,version]=input(copy.updateVersion,'text',[2,0,0].join('.'));
  const [boardLabel,board]=select(copy.virtualBoard,Object.entries(BOARDS).map(([k])=>[k,copy.boardNames[k]]));
  const [programLabel,program]=select(copy.firmwareModel,[['lighting','Lighting'],['climate','Climate'],['monitor','Monitor']]);
  const [seekLabel,seek]=input(copy.commandPosition,'range',0,0,0);
  seek.oninput=()=>{try{stop();position=Number(seek.value);preview=mission.replay(position);render();}catch(e){status.textContent=copy.errors[e.message]??e.message;}};
  controls.append(button(copy.resetSession,()=>{stop();preview=null;mission.reset();}),
    button(copy.ignitionOn,()=>{cmd('start');play();}),button('Pause',stop),button('Resume',()=>{preview=null;play();}),
    button(copy.step,()=>{stop();cmd('tick');}),button('Park',()=>cmd('park')),button(copy.ignitionOff,()=>{stop();cmd('stop');}));
  function group(name,...children){const d=el('details'),h=el('summary',name);d.append(h,...children);groups.append(d);}
  const drive=el('div');drive.className='view-tools';drive.append(speedLabel,button(copy.setClosedLoopSpeed,()=>{cmd('drive');cmd('target',{speed:Number(speed.value)});play();}),roadLabel,button(copy.applyRoad,()=>cmd('road',{road:road.value})));
  group(copy.drivingSimulation,drive);
  const faults=el('div');faults.className='view-tools';faults.append(busLabel,
    button(copy.failBus,()=>cmd('bus',{bus:bus.value,enabled:true})),button(copy.restoreBus,()=>cmd('bus',{bus:bus.value,enabled:false})),
    delayLabel,button(copy.applyDelay,()=>cmd('delay',{bus:bus.value,ms:Number(delay.value)})),sensorLabel,valueLabel,
    button(copy.injectSensorFault,()=>cmd('sensor',{sensor:sensor.value,enabled:true,value:Number(value.value)})),
    button(copy.restoreSensor,()=>cmd('sensor',{sensor:sensor.value,enabled:false})));
  group(copy.faultInjectionAndTransportDelay,faults);
  const power=el('div');power.className='view-tools';power.append(policyLabel,button(copy.applyPolicyWhileOff,()=>cmd('policy',{policy:policy.value})),
    ecuLabel,button(copy.wakeEcu,()=>cmd('wake',{ecu:ecu.value})),button(copy.releaseDemand,()=>cmd('release',{ecu:ecu.value})),
    vendorLabel,button(copy.replaceSuspendedEcu,()=>cmd('replace',{ecu:ecu.value,vendor:vendor.value})));
  group(copy.supplierReplacementAndPartialNetworking,power);
  const ipc=el('div');ipc.append(button(copy.send12IpcMessages,()=>cmd('ipc-send',{count:12})),button(copy.drainIpc,()=>cmd('ipc-drain')));
  group(copy.modeledMulticoreIpc,ipc);
  const assembly=el('div'),checks={},devices={},roles={},previewPlan=el('pre');
  for(const [id,uc] of Object.entries(USE_CASES)){const label=el('label',uc.name+' '),n=el('input');n.type='checkbox';n.checked=true;label.append(n);assembly.append(label);checks[id]=n;}
  for(const [id,device] of Object.entries(DEVICES)){
    const label=el('label',device.name+' '),n=el('input');n.type='checkbox';label.append(n);assembly.append(label);
    const [roleLabel,role]=select(copy.deviceRole,ROLES.map(r=>[r,r]));role.value=device.role;assembly.append(roleLabel);devices[id]={check:n,role};
  }
  for(const role of ROLES){
    const row=el('div'),[vendorLabel,v]=select(role,Object.entries(SUPPLIERS).map(([k,s])=>[k,s.name])),
      [gainLabel,g]=input(copy.gain,'number',1,0,2),[offsetLabel,o]=input(copy.offset,'number',0,-10,10);
    row.append(vendorLabel,gainLabel,offsetLabel);assembly.append(row);roles[role]={vendor:v,gain:g,offset:o};
  }
  const selection=()=>({useCases:Object.keys(checks).filter(k=>checks[k].checked),
    devices:Object.keys(devices).filter(k=>devices[k].check.checked),
    deviceRoles:Object.fromEntries(Object.entries(devices).map(([k,v])=>[k,v.role.value])),
    suppliers:Object.fromEntries(Object.entries(roles).map(([k,v])=>[k,v.vendor.value])),
    tuning:Object.fromEntries(Object.entries(roles).map(([k,v])=>[k,{gain:Number(v.gain.value),offset:Number(v.offset.value)}]))});
  assembly.append(button(copy.previewArchitecture,()=>{previewPlan.textContent=JSON.stringify(composeArchitecture(selection()),null,2);}),
    button(copy.installArchitectureWhileOff,()=>cmd('configure',{selection:selection()})),previewPlan);
  group(copy.eEArchitectureBuilder,assembly);
  const boardControls=el('div');boardControls.append(boardLabel,programLabel,button(copy.attachModelWhileOff,()=>{
    const bindings=program.value==='lighting'?{switch:'switch',lamp:'lamp'}:program.value==='climate'?{temperature:'temperature',fan:'fan'}:{};
    cmd('board-attach',{board:board.value,program:program.value,bindings});
  }),button(copy.detachModel,()=>cmd('board-detach')),button(copy.openNativeEmulatorWorkspace,()=>{
    const nav=document.querySelector('#nav [data-page-id="simulation"]');if(!nav)throw Error(copy.nativeWorkspaceUnavailable);nav.click();
  }));
  const [nativeLabel,nativeProfile]=select(copy.nativeReferenceProfile,[['p01-native',copy.nativeReferenceProfile]]);
  const [inputDeviceLabel,inputDevice]=select(copy.boardInput,[['switch','Switch'],['temperature','Temperature'],['voltage','Voltage']]);
  const [outputDeviceLabel,outputDevice]=select(copy.boardOutput,[['lamp','Lamp'],['fan','Fan']]);
  const [gainLabel,gain]=input(copy.gain,'number',0.1,-10,10);
  const [offsetLabel,offset]=input(copy.offset,'number',0,-100,100);
  boardControls.append(inputDeviceLabel,outputDeviceLabel,gainLabel,offsetLabel,button(copy.installConfiguration,()=>{
    const input=inputDevice.value,output=outputDevice.value;
    cmd('board-attach',{board:board.value,program:'configurable',bindings:{[input]:input,[output]:output},
      configuration:{input,output,gain:Number(gain.value),offset:Number(offset.value)}});
  }),button(copy.attachNativeCapture,()=>{
    const capture=getNativeCapture();if(!capture)throw Error(copy.nativeCaptureUnavailable);
    cmd('native-attach',{board:board.value,capture});
  }),button(copy.attachLiveCapture,()=>{
    const capture=getLiveCapture();if(!capture)throw Error(copy.liveCaptureUnavailable);
    cmd('native-live-attach',{board:board.value,capture});
  }),el('p',copy.nativeReplayNotice));
  boardControls.append(nativeLabel,button(copy.selectConnectedNativeProfile,()=>{
    const select=document.getElementById('nativeProfile'),nav=document.querySelector('#nav [data-page-id="simulation"]');
    if(!select||select.disabled||![...select.options].some(o=>o.value===nativeProfile.value))throw Error(copy.connectATrustedHostAdvertisingThisProfile);
    nav?.click();select.value=nativeProfile.value;select.dispatchEvent(new Event('change'));
  }));
  boardControls.append(el('p',copy.nativeReferenceProfilesRunThroughTheExisting));
  group(copy.virtualEcuDevelopment,boardControls);
  const ota=el('div');ota.append(versionLabel,button('Stage',()=>cmd('ota-stage',{version:version.value})),
    button('Validate',()=>cmd('ota-validate',{passed:true})),button('Reject',()=>cmd('ota-validate',{passed:false})),
    button('Activate',()=>cmd('ota-activate')),button(copy.healthPass,()=>cmd('ota-health',{passed:true})),
    button(copy.healthFailureRollback,()=>cmd('ota-health',{passed:false})));
  group(copy.otaABUpdateModel,ota);
  const diag=el('div');diag.append(button(copy.extendedSession,()=>cmd('diagnostic-session',{session:'extended'})),
    button(copy.defaultSession,()=>cmd('diagnostic-session',{session:'default'})),button(copy.captureDtcSnapshot,()=>cmd('dtc-read')));
  group('Diagnostics',diag);
  const replay=el('div');replay.append(seekLabel,button(copy.returnToLive,()=>{preview=null;}));
  group(copy.recordedCommandReplay,replay);
  const download=()=>{const blob=new Blob([JSON.stringify(mission.export(),null,2)],{type:'application/json'});
    const url=URL.createObjectURL(blob),a=el('a');a.href=url;a.download='zarc-studio-mission.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
  const tests=el('div');tests.append(button(copy.runVerificationSuite,()=>{
    suiteResults=runSuite();evidence.textContent=JSON.stringify(suiteResults.map(({id,requirement,status,error})=>({id,requirement,status,error})),null,2);
  }),button(copy.exportSessionEvidence,download));
  tests.append(button(copy.exportVerificationEvidence,()=>{
    if(!suiteResults)throw Error(copy.runVerificationFirst);
    const url=URL.createObjectURL(new Blob([JSON.stringify(suiteResults)],{type:'application/json'})),a=el('a');
    a.href=url;a.download='zarc-demo-verification.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }));
  group(copy.verificationAndEvidence,tests,evidence);
  const energy=el('div'),actual=el('meter'),baseline=el('meter'),energyLabel=el('p');
  const svgNS='http://www.w3.org/2000/svg',chart=document.createElementNS(svgNS,'svg');
  chart.setAttribute('viewBox','0 0 300 90');chart.setAttribute('role','img');chart.setAttribute('aria-label',copy.modeledConsumption+copy.whAlwaysOnReference);
  const lines=['currentColor','gray'].map((color,i)=>{const line=document.createElementNS(svgNS,'polyline');
    line.setAttribute('fill','none');line.setAttribute('stroke',color);line.setAttribute('stroke-width','2');
    if(i)line.setAttribute('stroke-dasharray','4 3');chart.append(line);return line;});
  for(const meter of [actual,baseline]){meter.min=0;meter.max=1;meter.value=0;}
  energy.append(el('span',copy.modeledConsumption),actual,el('span',copy.alwaysOnBaseline),baseline,energyLabel,chart);
  panel.append(title,scope,controls,groups,status,el('h3',copy.liveStateAndModeledEnergy),energy,summary,
    el('h3',copy.recentBusAndElectricalEvents),events,el('h3',copy.ipcUpdateAndCommandEvents),evidenceEvents());
  function evidenceEvents(){return missionEvents;}
  host.insertBefore(panel,host.children[1]??null);
  function render(){
    const m=preview??mission,v=m.view(),s=v.vehicle;
    seek.max=String(mission.commands.length);if(!preview)seek.value=seek.max;
    title.textContent=copy.vehicleDemonstrationWorkbench61+s.mode+(preview?copy.replay:copy.live);
    summary.textContent=JSON.stringify({timeMs:s.timeMs,speed:s.speed,road:v.road,ecus:s.ecus.map(({id,state,vendor,voltage,current,power})=>({id,state,vendor,voltage,current,power})),
      energyWh:s.energyWh,alwaysOnWh:s.baselineWh,savedWh:s.savedWh,ipc:v.ipc,ota:v.slots,board:v.board,diagnostics:v.diagnostics.slice(-1)},null,2);
    events.textContent=JSON.stringify(m.lab.log.slice(-25),null,2);
    missionEvents.textContent=JSON.stringify(v.events.slice(-12),null,2);
    baseline.value=s.baselineWh>0?1:0;actual.value=s.baselineWh>0?Math.max(0,Math.min(1,s.energyWh/s.baselineWh)):0;
    energyLabel.textContent=s.energyWh.toFixed(5)+copy.whModeled+s.baselineWh.toFixed(5)+copy.whAlwaysOnReference;
    const samples=m.frames.slice(-120),max=Math.max(0.000001,...samples.map(f=>f.baselineWh));
    for(const [i,line] of lines.entries())line.setAttribute('points',samples.map((f,j)=>
      (samples.length<2?0:300*j/(samples.length-1))+','+(86-82*(i?f.baselineWh:f.energyWh)/max)).join(' '));
    let signals=null;
    for(const w of widgets){
      w.label.textContent=s.mode+' · '+s.speed.toFixed(2)+copy.mS+s.savedWh.toFixed(4)+copy.whModeledSavedIpc+v.ipc.depth+'/'+v.ipc.capacity;
      if(w.details.open){
        if(!signals){
          const latest=new Map();
          for(let i=m.lab.log.length-1;i>=Math.max(0,m.lab.log.length-1000);i--){
            const r=m.lab.log[i];if(r.kind==='frame'&&r.action==='RECEIVE'&&!latest.has(r.bus))latest.set(r.bus,r);
          }
          signals=JSON.stringify({frames:[...latest.values()],electrical:s.ecus.map(({id,voltage,current,power})=>({id,voltage,current,power}))},null,2);
        }
        w.data.textContent=signals;
      }
    }
  }
  for(const section of document.querySelectorAll('section[data-page]')){
    const widget=el('aside'),label=el('span'),open=button(copy.openDemonstration,()=>{host.open=true;panel.open=true;panel.scrollIntoView({block:'start'});});
    const details=el('details'),data=el('pre');details.append(el('summary',copy.recentBusAndElectricalEvents),data);
    details.ontoggle=()=>{if(details.open)render();};
    widget.className='view-tools';widget.append(el('strong',copy.demonstrationSession),label,open,details);section.prepend(widget);widgets.push({label,details,data});
  }
  render();return {stop};
}
