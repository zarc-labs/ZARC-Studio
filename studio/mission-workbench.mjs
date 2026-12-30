import {mountProvenancePanel} from './provenance-panel.mjs';
// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import {mountLiveTopology} from './live-topology.mjs';
import {mountCausalInspector} from './causal-inspector.mjs';
import {mountRecoveryWorkbench} from './recovery-workbench.mjs';
import {mountCriticalityPanel} from './criticality-panel.mjs';
import {AaosBridgeSession} from './aaos-bridge-session.mjs';
import {mountVendorContractPanel} from './vendor-contract-ui.mjs';
import {mountFleetRollout} from './fleet-rollout-ui.mjs';
import {mountDemonstrationMode} from './demonstration-mode.mjs';
import {Mission,runSuite,runInstalledSuite,SCENARIOS,AaosDemo,AAOS_ROLES,admitAaosTelemetry,MIXED_PRESET,applyMixedPreset,MixedLogView,NetworkLogView,validNetworkControl} from './mission.mjs';
import {USE_CASES,DEVICES,SUPPLIERS,ROLES,composeArchitecture,INPUT_RANGES} from '../lab/vehicle-composer.mjs';
import {ECU_IDS,TRANSPORTS,NETWORK_POLICIES} from '../lab/vehicle-lifecycle.mjs';
import {BOARDS,getNativeCapture,retainNativeCapture,clearNativeCapture,getLiveCapture,retainLiveCapture,clearLiveCapture} from './mission-board.mjs';
import {FeatureRuntime} from './feature-runtime.mjs';
import {mountFeatureControls} from './feature-runtime-ui.mjs';
import {createDemo as createSyntheticObservations,scenarios as observationScenarios,filterRecords} from './synthetic-observability.mjs';
import {mountIncidentAssistance} from './incident-assistance-ui.mjs';
const copy={"vehicleDemonstrationWorkbench":"Vehicle demonstration workbench","localBehaviouralSimulationBusFramesIpcPower":"Local behavioural simulation. Bus frames, IPC, power, DTCs and OTA slots are modeled. Native firmware execution requires the trusted runtime workspace.","sensorValue":"Sensor value","delayMs":"Delay ms","targetMS":"Target m/s","powerPolicy":"Power policy","updateVersion":"Update version","virtualBoard":"Virtual board","firmwareModel":"Firmware model","commandPosition":"Command position","resetSession":"Reset session","ignitionOn":"Ignition on","step":"Step","ignitionOff":"Ignition off","setClosedLoopSpeed":"Set closed-loop speed","applyRoad":"Apply road","drivingSimulation":"Driving simulation","failBus":"Fail bus","restoreBus":"Restore bus","applyDelay":"Apply delay","injectSensorFault":"Inject sensor fault","restoreSensor":"Restore sensor","faultInjectionAndTransportDelay":"Fault injection and transport delay","applyPolicyWhileOff":"Apply policy while off","wakeEcu":"Wake ECU","releaseDemand":"Release demand","replaceSuspendedEcu":"Replace suspended ECU","supplierReplacementAndPartialNetworking":"Supplier replacement and partial networking","send12IpcMessages":"Send 12 IPC messages","drainIpc":"Drain IPC","modeledMulticoreIpc":"Modeled multicore IPC","installArchitectureWhileOff":"Install architecture while off","eEArchitectureBuilder":"E/E architecture builder","attachModelWhileOff":"Attach model while off","detachModel":"Detach model","openNativeEmulatorWorkspace":"Open native emulator workspace","nativeWorkspaceUnavailable":"Native workspace unavailable","nativeReferenceProfile":"Native reference profile","qemuZephyr":"QEMU / Zephyr","selectConnectedNativeProfile":"Select connected native profile","connectATrustedHostAdvertisingThisProfile":"Connect a trusted host advertising this profile first","nativeReferenceProfilesRunThroughTheExisting":"Native reference profiles run through the existing trusted host. Custom board models above execute behaviourally and cannot be deployed as native firmware.","virtualEcuDevelopment":"Virtual ECU development","healthPass":"Health pass","healthFailureRollback":"Health failure / rollback","otaABUpdateModel":"OTA A/B update model","extendedSession":"Extended session","defaultSession":"Default session","captureDtcSnapshot":"Capture DTC snapshot","returnToLive":"Return to live","recordedCommandReplay":"Recorded command replay","runVerificationSuite":"Run verification suite","exportSessionEvidence":"Export session evidence","exportVerificationEvidence":"Export verification evidence","runVerificationFirst":"Run verification first","verificationAndEvidence":"Verification and evidence","modeledConsumption":"Modeled consumption ","alwaysOnBaseline":" Always-on baseline ","liveStateAndModeledEnergy":"Live state and modeled energy","recentBusAndElectricalEvents":"Recent bus and electrical events","ipcUpdateAndCommandEvents":"IPC, update and command events","vehicleDemonstrationWorkbench61":"Vehicle demonstration workbench · ","replay":" · REPLAY","live":" · LIVE","whModeled":" Wh modeled · ","whAlwaysOnReference":" Wh always-on reference","mS":" m/s · ","whModeledSavedIpc":" Wh modeled saved · IPC ","openDemonstration":"Open demonstration","demonstrationSession":"Demonstration session · ","errors":{"INVALID_COMMAND":"Invalid command","SESSION_COMMAND_LIMIT_REACHED_EXPORT_AND_RESET":"Session command limit reached; export and reset","POWER_OFF_BEFORE_ATTACHING_A_BOARD":"Power off before attaching a board","BOARD_DEVICE_IS_NOT_INSTALLED":"Board device is not installed","POWER_OFF_BEFORE_DETACHING_A_BOARD":"Power off before detaching a board","INVALID_SENSOR_FAULT":"Invalid sensor fault","SENSOR_NOT_INSTALLED":"Sensor not installed","SENSOR_RESTORED":"Sensor restored","UNKNOWN_ROAD_CONDITION":"Unknown road condition","INVALID_MESSAGE_DELAY":"Invalid message delay","INVALID_IPC_CAPACITY":"Invalid IPC capacity","DRAIN_IPC_QUEUE_BEFORE_RESIZING":"Drain IPC queue before resizing","START_VEHICLE_BEFORE_SENDING_IPC":"Start vehicle before sending IPC","POWER_OFF_BEFORE_CHANGING_ARCHITECTURE":"Power off before changing architecture","DETACH_BOARD_BEFORE_REMOVING_ITS_DEVICES":"Detach board before removing its devices","USE_A_SEMANTIC_VERSION":"Use a semantic version","VERSION_ALREADY_ACTIVE":"Version already active","STAGE_AN_UPDATE_FIRST":"Stage an update first","VALIDATION_RESULT_REQUIRED":"Validation result required","VALIDATE_UPDATE_FIRST":"Validate update first","NO_ACTIVE_UPDATE_TO_ASSESS":"No active update to assess","NO_ROLLBACK_IMAGE":"No rollback image","UNKNOWN_DIAGNOSTIC_SESSION":"Unknown diagnostic session","INVALID_STEP_COUNT":"Invalid step count","UNKNOWN_COMMAND":"Unknown command","INVALID_REPLAY_POSITION":"Invalid replay position","VIRTUAL_BODY_CONTROLLER":"Virtual body controller","VIRTUAL_GATEWAY_CONTROLLER":"Virtual gateway controller","UNKNOWN_VIRTUAL_BOARD":"Unknown virtual board","INVALID_PIN_BINDING":"Invalid pin binding","UNKNOWN_FIRMWARE_MODEL":"Unknown firmware model","FIRMWARE_MODEL_REQUIRES_ADDITIONAL_PINS":"Firmware model requires additional pins","INVALID_NATIVE_CAPTURE":"The native capture is invalid.","INVALID_BOARD_CONFIGURATION":"Check the board devices, gain and offset."},"boardNames":{"virtual-body":"Virtual body controller","virtual-gateway":"Virtual gateway controller"},"configurableBoard":"Configure board behavior","boardInput":"Input device","boardOutput":"Output device","gain":"Gain","offset":"Offset","installConfiguration":"Install configuration while off","attachNativeCapture":"Attach completed native capture as lamp output","nativeCaptureUnavailable":"Run the p01 native profile in the trusted workspace first.","nativeReplayNotice":"Native capture playback uses recorded output at one sample per second. It does not execute new firmware.","deviceRole":"Device ECU","previewArchitecture":"Preview architecture","attachLiveCapture":"Attach provisional native output","liveCaptureUnavailable":"Start a p01 native run with live capture enabled first.","sensor":"Sensor","disconnectSensor":"Disconnect sensor","reconnectSensor":"Reconnect sensor","openDoor":"Open door","closeDoor":"Close door","verifyInstalled":"Run installed architecture regression","architectureCanvas":"Architecture canvas","proposed":"Proposed","signalScope":"Signal oscilloscope","busFilter":"Bus filter","allBuses":"All buses","signalFilter":"Signal filter","allSignals":"All signals","vehicleCockpit":"Vehicle cockpit","ecuConsole":"ECU lab console","evidenceTimeline":"Evidence timeline","applySensorInput":"Apply sensor input","scenario":"Scenario","runSelectedScenario":"Run selected scenario","scenarioRunner":"Scenario runner","energyMonitor":"Energy monitor","aaosArchitecture":"Android Automotive central ECU","aaosScope":"Separate behavioral architecture. AAOS is modeled until a local reference-emulator bridge is connected. ZARC and vendor firmware labels are independent.","temperatureSet":"HVAC target °C","currentTemperature":"Cabin temperature °C","aaosSource":"Property source","modeledSource":"Modeled vehicle","bridgeSource":"AAOS VHAL bridge","bridgeConnected":"Bridge connected","bridgeUnavailable":"Bridge unavailable or stale","bridgePickerUnavailable":"Directory access is unavailable in this browser","bridgeWritesDisabled":"Bridge writes are disabled","bridgePending":"Waiting for bridge acknowledgment","bridgeDisconnected":"Bridge disconnected","applyDeployment":"Apply firmware ownership while off","pause":"Pause","resume":"Resume","setTemperature":"Set HVAC target","park":"Park","connectBridge":"Connect local AAOS bridge directory","disconnectBridge":"Disconnect bridge","sendSpeedToAaas":"Send modeled speed to AAOS","sendTemperatureToAaos":"Send HVAC target to AAOS","centralZarc":"Enable modeled ZARC adapter on AAOS","forwardZarc":"Forward native ZARC lamp output to AAOS VHAL","attachZarcLive":"Attach live ZARC reference output","attachZarcRecorded":"Attach recorded ZARC reference output"};

export async function mountMissionWorkbench(host){
  document.addEventListener('zarc-native-capture',event=>{try{retainNativeCapture(event.detail.report,event.detail.operationId);}catch{clearNativeCapture();}});
  document.addEventListener('zarc-native-capture-clear',clearNativeCapture);
  const mission=new Mission(),features=new FeatureRuntime(mission),el=(tag,text='')=>{const n=document.createElement(tag);n.textContent=text;return n;};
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
  const provenance=mountProvenancePanel(panel);
  const status=el('p','Ready');status.setAttribute('role','status');
  const controls=el('div'),groups=el('div'),summary=el('pre'),events=el('pre'),evidence=el('pre'),missionEvents=el('pre');
  controls.className=groups.className='view-tools';
  let timer=null,preview=null,position=0,widgets=[],suiteResults=null;
  const stop=()=>{if(timer!==null)clearInterval(timer);timer=null;};
  const button=(name,fn)=>{const b=el('button',name);b.type='button';b.onclick=()=>{try{fn();status.textContent='Ready';}catch(e){status.textContent=copy.errors[e.message]??e.message;}render();};return b;};
  const select=(label,items)=>{const wrap=el('label',label+' '),s=el('select');s.setAttribute('aria-label',label);for(const [v,n] of items){const o=el('option',n);o.value=v;s.append(o);}wrap.append(s);return [wrap,s];};
  const input=(label,type,value,min,max)=>{const wrap=el('label',label+' '),n=el('input');n.setAttribute('aria-label',label);n.type=type;n.value=String(value);if(min!==undefined)n.min=String(min);if(max!==undefined)n.max=String(max);wrap.append(n);return [wrap,n];};
  const cmd=(type,args)=>{
    preview=null;
    if(type==='stop'||type==='board-attach'||type==='native-attach'||type==='native-live-attach'||type==='configure')features.clear();
    if(type==='tick'&&features.active.size)features.step();else mission.command(type,args);
  };
  const play=()=>{if(timer!==null)return;let bootTicks=0;timer=setInterval(()=>{try{if(mission.lab.mode==='STARTING'&&bootTicks++<6){render();return;}cmd('tick');render();}catch(e){stop();status.textContent=copy.errors[e.message]??e.message;}},100);};
  const [ecuLabel,ecu]=select('ECU',ECU_IDS.map(x=>[x,x]));
  const [vendorLabel,vendor]=select('Supplier',Object.entries(SUPPLIERS).map(([k,v])=>[k,v.name]));
  const [busLabel,bus]=select('Bus',TRANSPORTS.map(x=>[x,x]));
  const [sensorLabel,sensor]=select(copy.sensor,Object.keys(INPUT_RANGES).map(k=>[k,DEVICES[k].name]));
  const [valueLabel,value]=input(copy.sensorValue,'number',20);
  const sensorRange=()=>{const [min,max]=INPUT_RANGES[sensor.value];value.min=String(min);value.max=String(max);
    value.step=['switch','door'].includes(sensor.value)?'1':'0.1';value.value=String(Math.max(min,Math.min(max,Number(value.value))));};
  sensor.onchange=sensorRange;sensorRange();
  const [delayLabel,delay]=input(copy.delayMs,'number',500,0,5000);
  const [speedLabel,speed]=input(copy.targetMS,'number',12,0,45);
  const [roadLabel,road]=select('Road',[['dry','Dry'],['wet','Wet'],['rough','Rough']]);
  const [policyLabel,policy]=select(copy.powerPolicy,Object.entries(NETWORK_POLICIES).map(([k,v])=>[k,v.name]));
  const [versionLabel,version]=input(copy.updateVersion,'text',[2,0,0].join('.'));
  const [boardLabel,board]=select(copy.virtualBoard,Object.entries(BOARDS).map(([k])=>[k,copy.boardNames[k]]));
  const [programLabel,program]=select(copy.firmwareModel,[['lighting','Lighting'],['climate','Climate'],['monitor','Monitor']]);
  const [seekLabel,seek]=input(copy.commandPosition,'range',0,0,0);
  seek.oninput=()=>{try{stop();position=Number(seek.value);preview=mission.replay(position);render();}catch(e){status.textContent=copy.errors[e.message]??e.message;}};
  controls.append(button(copy.resetSession,()=>{stop();preview=null;features.clear();mission.reset();provenance.reset();}),
    button(copy.ignitionOn,()=>{cmd('start');play();}),button('Pause',stop),button('Resume',()=>{preview=null;play();}),
    button(copy.step,()=>{stop();cmd('tick');}),button('Park',()=>cmd('park')),button(copy.ignitionOff,()=>{stop();cmd('stop');}));
  const featureControls=mountFeatureControls(groups,features,()=>{preview=null;render();});
  function group(name,...children){const d=el('details'),h=el('summary',name);d.append(h,...children);groups.append(d);return d;}
  const drive=el('div');drive.className='view-tools';drive.append(speedLabel,button(copy.setClosedLoopSpeed,()=>{cmd('drive');cmd('target',{speed:Number(speed.value)});play();}),roadLabel,button(copy.applyRoad,()=>cmd('road',{road:road.value})));
  group(copy.drivingSimulation,drive);
  mountIncidentAssistance(groups,mission,render);
  const faults=el('div');faults.className='view-tools';faults.append(busLabel,
    button(copy.failBus,()=>cmd('bus',{bus:bus.value,enabled:true})),button(copy.restoreBus,()=>cmd('bus',{bus:bus.value,enabled:false})),
    delayLabel,button(copy.applyDelay,()=>cmd('delay',{bus:bus.value,ms:Number(delay.value)})),sensorLabel,valueLabel,
    button(copy.injectSensorFault,()=>cmd('sensor',{sensor:sensor.value,enabled:true,value:Number(value.value)})),
    button(copy.restoreSensor,()=>cmd('sensor',{sensor:sensor.value,enabled:false})),
    button(copy.applySensorInput,()=>cmd('sensor-input',{sensor:sensor.value,value:Number(value.value)})),
    button(copy.disconnectSensor,()=>cmd('sensor-connection',{sensor:sensor.value,connected:false})),
    button(copy.reconnectSensor,()=>cmd('sensor-connection',{sensor:sensor.value,connected:true})));
  group(copy.faultInjectionAndTransportDelay,faults);
  const power=el('div');power.className='view-tools';power.append(policyLabel,button(copy.applyPolicyWhileOff,()=>cmd('policy',{policy:policy.value})),
    ecuLabel,button(copy.wakeEcu,()=>cmd('wake',{ecu:ecu.value})),button(copy.releaseDemand,()=>cmd('release',{ecu:ecu.value})),
    vendorLabel,button(copy.replaceSuspendedEcu,()=>{cmd('replace',{ecu:ecu.value,vendor:vendor.value});verifyInstalled();}),
    button(copy.openDoor,()=>cmd('door',{open:true})),button(copy.closeDoor,()=>cmd('door',{open:false})));
  group(copy.supplierReplacementAndPartialNetworking,power);
  const ipc=el('div');ipc.append(button(copy.send12IpcMessages,()=>cmd('ipc-send',{count:12})),button(copy.drainIpc,()=>cmd('ipc-drain')));
  group(copy.modeledMulticoreIpc,ipc);
  let draftPlan=null,architectureGroup=null;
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
  assembly.append(button(copy.previewArchitecture,()=>{draftPlan=composeArchitecture(selection());previewPlan.textContent=JSON.stringify(draftPlan,null,2);render();}),
    button(copy.installArchitectureWhileOff,()=>{cmd('configure',{selection:selection()});draftPlan=null;}),previewPlan);
  architectureGroup=group(copy.eEArchitectureBuilder,assembly);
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
  const download=()=>{const blob=new Blob([JSON.stringify(provenance.exportEvidence(mission.export()),null,2)],{type:'application/json'});
    const url=URL.createObjectURL(blob),a=el('a');a.href=url;a.download='zarc-studio-mission.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
  function verifyInstalled(){
    suiteResults=runInstalledSuite(mission.lab.assembly);
    evidence.textContent=JSON.stringify(suiteResults,null,2);
  }
  const [scenarioLabel,scenario]=select(copy.scenario,Object.keys(SCENARIOS).map(id=>[id,id]));
  const tests=el('div');tests.append(scenarioLabel,button(copy.runSelectedScenario,()=>{
    suiteResults=runSuite([scenario.value]);evidence.textContent=JSON.stringify(suiteResults,null,2);
  }),button(copy.runVerificationSuite,()=>{
    suiteResults=runSuite();evidence.textContent=JSON.stringify(suiteResults.map(({id,requirement,status,error})=>({id,requirement,status,error})),null,2);
  }),button(copy.verifyInstalled,verifyInstalled),button(copy.exportSessionEvidence,download));
  tests.append(button(copy.exportVerificationEvidence,()=>{
    if(!suiteResults)throw Error(copy.runVerificationFirst);
    const url=URL.createObjectURL(new Blob([JSON.stringify(suiteResults)],{type:'application/json'})),a=el('a');
    a.href=url;a.download='zarc-demo-verification.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }));
  group(copy.scenarioRunner,tests,evidence);
  const svgNSViews='http://www.w3.org/2000/svg';
  const svgEl=(tag,attrs={})=>{const n=document.createElementNS(svgNSViews,tag);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,String(v));return n;};
  const topology=svgEl('svg',{viewBox:'0 0 640 360',role:'img','aria-label':copy.architectureCanvas});
  const topologyInfo=el('pre'),topologyGroup=group(copy.architectureCanvas,topology,topologyInfo);
  const positions={gateway:[320,45],powertrain:[105,180],body:[320,290],infotainment:[535,180]};
  let topologyKey='',nodeViews=new Map(),linkViews=[];
  function drawTopology(plan,rows,vehicle){
    if(!plan){topologyKey='';topology.replaceChildren();topologyInfo.textContent='';return;}
    const key=JSON.stringify([plan.nodes.map(n=>n.id),plan.links]);
    if(key!==topologyKey){
      topologyKey=key;topology.replaceChildren();nodeViews=new Map();linkViews=[];
      for(const [i,l] of plan.links.entries()){
        const path=svgEl('path',{fill:'none',stroke:'currentColor','stroke-width':1.5,opacity:0.65});
        const label=svgEl('text',{'font-size':10,fill:'currentColor','text-anchor':'middle'});
        topology.append(path,label);linkViews.push({l,path,label,i});
      }
      for(const node of plan.nodes){
        const g=svgEl('g',{tabindex:0,role:'button','aria-label':node.id,style:'cursor:move;touch-action:none'});
        const rect=svgEl('rect',{x:-55,y:-20,width:110,height:40,rx:8,stroke:'currentColor',fill:'#263647'});
        const label=svgEl('text',{'text-anchor':'middle',y:-2,fill:'white','font-size':12});label.textContent=node.id;
        const state=svgEl('text',{'text-anchor':'middle',y:12,fill:'white','font-size':10});
        g.append(rect,label,state);topology.append(g);nodeViews.set(node.id,{g,state});
        let drag=null;
        g.addEventListener('pointerdown',e=>{drag={x:e.clientX,y:e.clientY};g.setPointerCapture(e.pointerId);});
        g.addEventListener('pointermove',e=>{if(!drag)return;
          const point=new DOMPoint(e.clientX,e.clientY).matrixTransform(topology.getScreenCTM().inverse());
          positions[node.id]=[Math.max(58,Math.min(582,point.x)),Math.max(23,Math.min(337,point.y))];placeTopology();});
        const finish=e=>{if(!drag)return;const click=Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<4;drag=null;
          if(click){architectureGroup.open=true;roles[node.id]?.vendor.focus();}};
        g.addEventListener('pointerup',finish);g.addEventListener('pointercancel',()=>{drag=null;});
        g.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();architectureGroup.open=true;roles[node.id]?.vendor.focus();}});
      }
    }
    function place(){placeTopology();}
    place();
    for(const [id,n] of nodeViews){const e=vehicle.ecus.find(x=>x.id===id);n.state.textContent=e?.state??copy.proposed;}
    for(const link of linkViews){
      const r=rows.slice(-2000).findLast(r=>r.kind==='frame'&&r.action==='RECEIVE'&&r.bus===link.l.bus&&r.source===link.l.source&&r.destination===link.l.destination&&r.signal===link.l.signal);
      link.path.setAttribute('stroke',r?'#16a34a':'currentColor');
      link.label.textContent=link.l.bus+' '+(r?String(r.value):link.l.signal);
    }
    topologyInfo.textContent=JSON.stringify({peripherals:plan.peripherals,controllers:plan.nodes,links:plan.links},null,2);
  }
  function placeTopology(){
    for(const [id,n] of nodeViews){const [x,y]=positions[id]??[320,180];n.g.setAttribute('transform','translate('+x+' '+y+')');}
    for(const {l,path,label,i} of linkViews){
      const [x,y]=positions[l.source]??[320,180],[xx,yy]=positions[l.destination]??[320,180];
      const mx=(x+xx)/2+(i%3-1)*15,my=(y+yy)/2+(i%3-1)*18;
      path.setAttribute('d','M '+x+' '+y+' Q '+mx+' '+my+' '+xx+' '+yy);
      label.setAttribute('x',mx);label.setAttribute('y',my-4);
    }
  }
  topologyGroup.ontoggle=()=>{if(topologyGroup.open)render();};
  const scopeChart=svgEl('svg',{viewBox:'0 0 640 200',role:'img','aria-label':copy.signalScope});
  const scopeLegend=el('pre'),scopeTraffic=el('pre');
  const [scopeBusLabel,scopeBus]=select(copy.busFilter,[[ '*',copy.allBuses],...TRANSPORTS.map(b=>[b,b])]);
  const [scopeSignalLabel,scopeSignal]=select(copy.signalFilter,[['*',copy.allSignals]]);
  const scopeGroup=group(copy.signalScope,scopeBusLabel,scopeSignalLabel,scopeChart,scopeLegend,scopeTraffic);
  scopeGroup.ontoggle=()=>{if(scopeGroup.open)render();};scopeBus.onchange=scopeSignal.onchange=()=>render();
  function drawScope(rows,now){
    const frames=rows.slice(-2000).filter(r=>r.kind==='frame'&&r.action==='RECEIVE'&&r.timeMs>=now-5000&&
      (scopeBus.value==='*'||r.bus===scopeBus.value));
    const keys=[...new Set(frames.map(r=>r.bus+' · '+r.signal))].sort(),chosen=scopeSignal.value;
    const available=['*',...keys];
    if([...scopeSignal.options].map(o=>o.value).join('|')!==available.join('|')){
      scopeSignal.replaceChildren(...available.map(k=>new Option(k==='*'?copy.allSignals:k,k)));
      scopeSignal.value=available.includes(chosen)?chosen:'*';
    }
    const selected=keys.filter(k=>scopeSignal.value==='*'||scopeSignal.value===k).slice(0,8);
    const colors=['#16a34a','#2563eb','#d97706','#9333ea','#dc2626','#0891b2','#64748b','#db2777'];
    scopeChart.replaceChildren(svgEl('path',{d:'M 25 10 V 180 H 630',stroke:'currentColor',fill:'none',opacity:0.5}));
    const legend=[];
    for(const [i,key] of selected.entries()){
      const values=frames.filter(r=>r.bus+' · '+r.signal===key&&Number.isFinite(r.value));
      if(!values.length)continue;
      const lo=Math.min(0,...values.map(r=>r.value)),hi=Math.max(lo+1,...values.map(r=>r.value));
      const points=values.map(r=>[25+605*(r.timeMs-(now-5000))/5000,180-160*(r.value-lo)/(hi-lo)]);
      scopeChart.append(svgEl('polyline',{points:points.map(p=>p.join(',')).join(' '),fill:'none',stroke:colors[i],'stroke-width':2}));
      legend.push(colors[i]+' · '+key+' · '+lo+'–'+hi);
    }
    scopeLegend.textContent=legend.join('\n');scopeTraffic.textContent=JSON.stringify(frames.slice(-20),null,2);
  }
  const cockpit=el('div'),ecuConsole=el('pre');
  const cockpitGroup=group(copy.vehicleCockpit,cockpit),ecuGroup=group(copy.ecuConsole,ecuConsole);
  cockpitGroup.ontoggle=ecuGroup.ontoggle=()=>{render();};
  const timelineRows=el('div'),timelineGroup=group(copy.evidenceTimeline,timelineRows);
  mountCausalInspector(timelineGroup,{getMission:()=>mission,seekTo:p=>{stop();position=p;preview=mission.replay(p);render();}});
  timelineGroup.ontoggle=()=>{if(timelineGroup.open)render();};
  function drawTimeline(m){
    timelineRows.replaceChildren();
    if(suiteResults)timelineRows.append(el('pre',JSON.stringify(suiteResults.map(({id,requirement,status})=>({id,requirement,status})),null,2)));
    let commandIndex=m.commands.length;
    const commands=m.events.filter(e=>e.kind==='command');
    const logs=m.lab.log.slice(-60).map(e=>({event:e,position:Math.max(0,commands.findIndex(c=>c.logSequence>=e.seq))}));
    const rows=[];
    for(let i=m.events.length-1;i>=0&&rows.length<30;i--){
      const e=m.events[i];if(e.kind==='command')commandIndex--;
      rows.push({event:e,position:Math.max(0,commandIndex)});
    }
    rows.push(...logs);rows.sort((a,b)=>b.event.timeMs-a.event.timeMs);rows.splice(40);
    for(const row of rows){
      const b=el('button',row.event.timeMs+' ms · '+row.event.kind);b.type='button';
      b.onclick=()=>{stop();position=Math.min(mission.commands.length,row.position+1);preview=mission.replay(position);render();};
      timelineRows.append(b);
    }
  }
  const aaos=new AaosDemo(),aaosControls=el('div'),aaosView=el('pre'),aaosStatus=el('p');
  aaosStatus.setAttribute('role','status');
  const bridge=new AaosBridgeSession({admit:admitAaosTelemetry});
  let aaosTimer=null,bridgeTimer=null,bridgeFrame=null,forwarding=false,lastForwarded=null;
  const [aaosSpeedLabel,aaosSpeed]=input(copy.targetMS,'number',12,0,45);
  const [aaosTempLabel,aaosTemp]=input(copy.temperatureSet,'number',21,16,30);
  const [aaosCurrentLabel,aaosCurrent]=input(copy.currentTemperature,'number',24,-40,85);
  const [externalLabel,external]=select(copy.aaosSource,[[0,copy.modeledSource],[1,copy.bridgeSource]]);
  const forwardZarc=el('input');forwardZarc.type='checkbox';
  const forwardLabel=el('label',copy.forwardZarc+' ');forwardLabel.append(forwardZarc);aaosControls.append(forwardLabel);
  const deployment={};
  const centralZarc=el('input');centralZarc.type='checkbox';
  const centralLabel=el('label',copy.centralZarc+' ');centralLabel.append(centralZarc);aaosControls.append(centralLabel);
  for(const [role,kind] of Object.entries(AAOS_ROLES)){
    const [label,control]=select(role,role==='infotainment'?[[kind,kind]]:[['ZARC','ZARC'],['VENDOR','VENDOR']]);
    control.value=kind;deployment[role]=control;aaosControls.append(label);
  }
  function showAaos(){
    aaosView.textContent=JSON.stringify({...aaos.view(),bridge:bridgeFrame?{
      serial:bridgeFrame.serial,source:bridgeFrame.source,properties:bridgeFrame.properties,
      ack:bridgeFrame.ack,writesEnabled:bridgeFrame.writesEnabled,session:bridge.view().state,result:bridge.lastResult,pending:bridge.pending}:null,
      traffic:aaos.mission.lab.log.slice(-1000).filter(r=>r.kind==='frame'&&r.action==='RECEIVE').slice(-12)},null,2);
  }
  function pauseAaos(){if(aaosTimer!==null)clearInterval(aaosTimer);aaosTimer=null;}
  function playAaos(){if(aaosTimer!==null)return;aaosTimer=setInterval(()=>{
    try{aaos.step();showAaos();forwardNative();}catch(e){pauseAaos();aaosStatus.textContent=copy.errors[e.message]??e.message;}
  },100);}
  function forwardNative(){
    const board=aaos.mission.board,value=aaos.mission.lab.boardOutputs.lamp;
    if(!forwardZarc.checked||forwarding||!bridgeFrame?.writesEnabled||bridge.state!=='CONNECTED'||!['native-live','native-capture'].includes(board?.program)||
      ![0,1].includes(value)||lastForwarded===value )return;
    forwarding=true;sendBridge('headlights',value).then(()=>{lastForwarded=value;}).catch(e=>{
      forwardZarc.checked=false;aaosStatus.textContent=String(e.message);
    }).finally(()=>{forwarding=false;});
  }
  document.addEventListener('zarc-native-live',()=>{
    const board=aaos.mission.board,capture=getLiveCapture();
    if(board?.program==='native-live'&&!board.disconnected&&capture){
      try{aaos.mission.command('native-live-update',{capture});}catch{aaos.mission.command('native-live-disconnect');}
    }
  });
  document.addEventListener('zarc-native-live-clear',()=>{
    const board=aaos.mission.board;if(board?.program==='native-live'&&!board.disconnected)aaos.mission.command('native-live-disconnect');
  });
  const aaosButton=(label,fn)=>{const b=el('button',label);b.type='button';b.onclick=async()=>{
    try{await fn();showAaos();}catch(e){aaosStatus.textContent=copy.errors[e.message]??e.message;}
  };return b;};
  async function pollBridge(){
    try{
      const state=await bridge.poll();
      bridgeFrame=state.frame;
      if(bridgeFrame){aaos.externalFrame(bridgeFrame);aaosStatus.textContent=copy.bridgeConnected+' · '+bridgeFrame.serial+' · '+state.state;}
    }catch(e){
      bridgeFrame=null;aaos.external=null;
      if(aaos.useExternal)pauseAaos();
      forwardZarc.checked=false;aaosStatus.textContent=copy.bridgeUnavailable;
    }finally{showAaos();}
  }
  async function connectBridge(){
    if(typeof window.showDirectoryPicker!=='function')throw Error(copy.bridgePickerUnavailable);
    const dir=await window.showDirectoryPicker({mode:'readwrite'});
    await dir.getFileHandle('commands.json');
    if(bridgeTimer!==null)clearInterval(bridgeTimer);
    bridgeFrame=null;lastForwarded=null;
    try{await bridge.connect(dir);await pollBridge();bridgeTimer=setInterval(pollBridge,1000);}
    catch(e){bridge.disconnect();throw e;}
  }
  function disconnectBridge(){
    if(bridgeTimer!==null)clearInterval(bridgeTimer);bridgeTimer=null;bridge.disconnect();
    bridgeFrame=null;forwardZarc.checked=false;lastForwarded=null;
    aaos.external=null;aaos.selectExternal(false);external.value='0';pauseAaos();aaosStatus.textContent=copy.bridgeDisconnected;
  }
  async function sendBridge(property,value){
    const state=await bridge.send(property,value);
    aaosStatus.textContent=copy.bridgePending+' · '+state.pending.sequence;
  }
  external.onchange=()=>{try{
    if(external.value==='1'&&!bridgeFrame)throw Error(copy.bridgeUnavailable);
    if(external.value==='1')admitAaosTelemetry(bridgeFrame);
    aaos.selectExternal(external.value==='1');showAaos();
  }catch(e){external.value='0';aaosStatus.textContent=copy.bridgeUnavailable;}};
  aaosControls.append(aaosButton(copy.applyDeployment,()=>{
    for(const [role,c] of Object.entries(deployment))aaos.implementation(role,c.value);
    aaos.setCentralZarc(centralZarc.checked);
  }),aaosButton(copy.ignitionOn,()=>{aaos.start();playAaos();}),aaosButton(copy.pause, pauseAaos),
    aaosButton(copy.resume,playAaos),aaosSpeedLabel,aaosButton(copy.setClosedLoopSpeed,()=>{aaos.drive(Number(aaosSpeed.value));playAaos();}),
    aaosTempLabel,aaosButton(copy.setTemperature,()=>aaos.temperature(Number(aaosTemp.value))),
    aaosCurrentLabel,aaosButton(copy.applySensorInput,()=>aaos.mission.command('sensor-input',{sensor:'temperature',value:Number(aaosCurrent.value)})),
    aaosButton(copy.park,()=>aaos.park()),aaosButton(copy.ignitionOff,()=>{pauseAaos();aaos.stop();}),
    aaosButton(copy.resetSession,()=>{pauseAaos();aaos.reset();external.value='0';centralZarc.checked=false;for(const [role,control] of Object.entries(deployment))control.value=AAOS_ROLES[role];}),externalLabel,
    aaosButton(copy.attachZarcLive,()=>{const capture=getLiveCapture();if(!capture)throw Error(copy.liveCaptureUnavailable);aaos.attachZarc(capture,true);lastForwarded=null;}),
    aaosButton(copy.attachZarcRecorded,()=>{const capture=getNativeCapture();if(!capture)throw Error(copy.nativeCaptureUnavailable);aaos.attachZarc(capture);lastForwarded=null;}),
    aaosButton(copy.connectBridge,connectBridge),aaosButton(copy.disconnectBridge,disconnectBridge),
    aaosButton(copy.sendSpeedToAaas,()=>sendBridge('speed',aaos.mission.lab.speed)),
    aaosButton(copy.sendTemperatureToAaos,()=>sendBridge('temperatureSet',aaos.targetTemperature)),
    aaosButton(copy.exportSessionEvidence,()=>{
      const url=URL.createObjectURL(new Blob([JSON.stringify(aaos.export(),null,2)],{type:'application/json'})),a=el('a');
      a.href=url;a.download='zarc-aaos-central-demo.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
    }));
  group(copy.aaosArchitecture,el('p',copy.aaosScope),aaosControls,aaosStatus,aaosView);showAaos();


  const obsStatus=el('p','Disconnected'),obsView=el('pre'),obsRowsView=el('pre');
  obsStatus.setAttribute('role','status');
  const [obsSourceLabel,obsSource]=input('Source filter','text','');
  const [obsLevelLabel,obsLevel]=select('Severity',[['ALL','All'],...['TRACE','DEBUG','INFO','WARN','ERROR','FATAL','UNKNOWN'].map(x=>[x,x])]);
  let obsDir=null,obsTimer=null,obsBusy=false,obsFresh=false,obsSession=null,obsSequence=0,obsOmitted=0,obsRows=[],obsSummary=null;
  function showObservability(){
    const filter=obsSource.value.trim(),level=obsLevel.value||'ALL';
    obsView.textContent=JSON.stringify({...obsSummary,sessionId:obsSession,sequence:obsSequence,omitted:obsOmitted,fresh:obsFresh},null,2);
    obsRowsView.textContent=JSON.stringify(obsRows.filter(r=>(!filter||r.sourceId===filter)&&(level==='ALL'||r.severity===level)).slice(-100),null,2);
  }
  async function pollObservability(){
    if(!obsDir||obsBusy)return;
    const dir=obsDir;obsBusy=true;
    try{
      const h=await dir.getFileHandle('observability-live.json');
      const s=JSON.parse(await (await h.getFile()).text());
      if(dir!==obsDir)return;
      if(s.schema!=='zarc.observability.live/1'||typeof s.sessionId!=='string'||
        !/^[a-f0-9-]{36}$/.test(s.sessionId)||!Number.isSafeInteger(s.timestampMs)||
        Math.abs(Date.now()-s.timestampMs)>15000||!Number.isSafeInteger(s.sequence)||
        !Number.isSafeInteger(s.firstSequence)||!Array.isArray(s.rows)||s.rows.length>500||
        !s.sources||typeof s.sources!=='object')throw Error('Invalid or stale collector snapshot');
      let n=s.firstSequence-1;
      for(const r of s.rows)if(!r||r.sequence!==++n||typeof r.sourceId!=='string'||
        typeof r.format!=='string'||typeof r.severity!=='string'||typeof r.message!=='string'||
        r.message.length>16384)throw Error('Invalid collector event');
      if(n!==s.sequence)throw Error('Invalid collector sequence');
      if(obsSession!==s.sessionId){obsSession=s.sessionId;obsSequence=0;obsOmitted=0;obsRows=[];}
      if(s.sequence<obsSequence)throw Error('Collector sequence regressed');
      if(s.firstSequence>obsSequence+1)obsOmitted+=s.firstSequence-obsSequence-1;
      for(const r of s.rows)if(r.sequence>obsSequence)obsRows.push(r);
      if(obsRows.length>10000){obsOmitted+=obsRows.length-10000;obsRows.splice(0,obsRows.length-10000);}
      obsSequence=s.sequence;obsFresh=!s.stopped&&!s.failure;obsSummary={sources:s.sources,failure:s.failure??null};
      obsStatus.textContent=obsFresh?'Collector connected':'Collector stopped or failed';
    }catch(e){if(dir===obsDir){obsFresh=false;obsStatus.textContent=e.message;}}
    finally{obsBusy=false;showObservability();render();}
  }
  async function connectObservability(){
    if(typeof window.showDirectoryPicker!=='function')throw Error('Directory picker unavailable');
    const dir=await window.showDirectoryPicker({mode:'read'});await dir.getFileHandle('observability-live.json');
    if(obsTimer!==null)clearInterval(obsTimer);
    obsDir=dir;obsSession=null;obsSequence=0;obsOmitted=0;obsRows=[];
    await pollObservability();obsTimer=setInterval(pollObservability,1000);
  }
  function disconnectObservability(){
    if(obsTimer!==null)clearInterval(obsTimer);
    obsTimer=null;obsDir=null;obsFresh=false;obsStatus.textContent='Disconnected';showObservability();
  }
  const obsAction=(label,fn)=>{const b=el('button',label);b.type='button';b.onclick=async()=>{
    try{await fn();showObservability();}catch(e){obsStatus.textContent=e.message;}
  };return b;};
  obsSource.oninput=showObservability;obsLevel.onchange=showObservability;
  group('Live ECU observability',
    el('p','Connect the local collector directory to view source-tagged native or recorded logs. Unknown formats remain visible as text.'),
    obsAction('Connect log collector',connectObservability),obsAction('Disconnect collector',disconnectObservability),
    obsSourceLabel,obsLevelLabel,obsStatus,obsView,obsRowsView,
    obsAction('Export observed logs',()=>{
      const blob=new Blob([JSON.stringify({schema:'zarc.observability.observed/1',sessionId:obsSession,
        omitted:obsOmitted,sourceStatus:obsSummary,rows:obsRows},null,2)],{type:'application/json'});
      const url=URL.createObjectURL(blob),a=el('a');a.href=url;a.download='ecu-observability.json';a.click();
      setTimeout(()=>URL.revokeObjectURL(url),1000);
    }));
  showObservability();

  // Synthetic observations stay separate from the live collector and its evidence.
  let synthetic=createSyntheticObservations(),syntheticStep=0;
  const syntheticView=el('pre'),syntheticStatus=el('p'),syntheticAction=(label,fn)=>{
    const b=el('button',label);b.type='button';b.onclick=()=>{
      try{fn();}catch(e){syntheticStatus.textContent=e.message;}
      syntheticView.textContent=JSON.stringify(filterRecords(synthetic.snapshot()),null,2);
    };return b;
  };
  const nextSynthetic=syntheticAction('Advance synthetic scenario',()=>{
    if(syntheticStep<observationScenarios.length)synthetic.run(observationScenarios[syntheticStep++]);
    syntheticStatus.textContent=syntheticStep+'/'+observationScenarios.length;
  });
  group('Synthetic ECU observations',el('p','Synthetic reference data. No native ECU source is connected.'),
    nextSynthetic,syntheticAction('Reset synthetic scenario',()=>{
      synthetic=createSyntheticObservations();syntheticStep=0;syntheticStatus.textContent='0';
    }),syntheticStatus,syntheticView);

  const networkLogs=new NetworkLogView(),networkStatus=el('p','Disconnected'),networkView=el('pre');
  networkStatus.setAttribute('role','status');
  const [networkFilterLabel,networkFilter]=select('Virtual ECU log source',
    ['ALL','gateway','powertrain','body','cockpit','broker','manager'].map(x=>[x,x]));
  const [networkSpeedLabel,networkSpeed]=input('Virtual speed target (m/s)','number',12,0,45);
  let networkDir=null,networkTimer=null,networkBusy=false,networkFresh=false,networkSeq=0;
  let networkSummary=null;
  function showNetwork(){
    const view=networkLogs.view(networkFilter.value||'ALL');
    networkSummary={sessionId:view.sessionId,sequence:view.sequence,roles:view.roles,vendor:view.vendor,
      buses:view.buses,latest:view.latest,ipc:view.ipc,omitted:view.omitted,fresh:networkFresh};
    networkView.textContent=JSON.stringify({...networkSummary,ack:view.ack,logs:view.rows},null,2);
  }
  async function pollNetwork(){
    if(!networkDir||networkBusy)return;
    const dir=networkDir;networkBusy=true;
    try{
      const h=await dir.getFileHandle('network-live.json'),file=await h.getFile();
      const frame=JSON.parse(await file.text());
      if(dir!==networkDir)return;
      networkLogs.accept(frame);networkFresh=!frame.failure&&!frame.stopped&&frame.roles.length===4;
      networkStatus.textContent=networkFresh?'Live virtual network · '+frame.roles.join(', '):'Network stopped or unavailable'+(frame.failure?' · '+frame.failure:'');
    }catch(e){if(dir===networkDir){networkFresh=false;networkStatus.textContent='Network feed unavailable · '+e.message;}}
    finally{networkBusy=false;showNetwork();render();}
  }
  async function connectNetwork(){
    if(typeof window.showDirectoryPicker!=='function')throw Error('Directory picker unavailable');
    const dir=await window.showDirectoryPicker({mode:'readwrite'});
    await dir.getFileHandle('network-live.json');
    if(networkTimer!==null)clearInterval(networkTimer);
    networkDir=dir;networkLogs.reset();networkSeq=0;networkFresh=false;
    await pollNetwork();networkTimer=setInterval(pollNetwork,1000);
  }
  function disconnectNetwork(){
    if(networkTimer!==null)clearInterval(networkTimer);
    networkTimer=null;networkDir=null;networkFresh=false;
    networkStatus.textContent='Disconnected';showNetwork();
  }
  async function sendNetwork(action,value){
    if(!networkDir||!networkFresh||!networkLogs.sessionId)throw Error('Connect a fresh network first');
    if(!validNetworkControl(action,value))throw Error('Invalid network control');
    const view=networkLogs.view();
    const h=await networkDir.getFileHandle('network-commands.json',{create:true});
    let prior=null;try{prior=JSON.parse(await (await h.getFile()).text());}catch{}
    if(prior?.sessionId===networkLogs.sessionId){
      if(view.ack?.sequence!==prior.sequence)throw Error('Wait for network acknowledgment');
      networkSeq=Math.max(networkSeq,prior.sequence);
    }
    const sequence=++networkSeq,stream=await h.createWritable();
    try{
      await stream.write(JSON.stringify({schema:'zarc.virtual-network.command/1',sessionId:networkLogs.sessionId,sequence,action,value}));
      await stream.close();
    }catch(e){await stream.abort().catch(()=>{});throw e;}
    networkStatus.textContent='Command submitted · inspect acknowledgment and ECU events';
  }
  function networkAction(label,fn){
    const b=el('button',label);b.type='button';b.onclick=async()=>{
      try{await fn();showNetwork();}catch(e){networkStatus.textContent=e.message;}
    };return b;
  }
  networkFilter.value='ALL';networkFilter.onchange=showNetwork;
  group('Live virtual ECU network',
    el('p','Start the portable network locally, then connect its output directory. TCP carries virtual CAN and UART frames, UDP carries SOME/IP messages, and the powertrain uses thread IPC. This lab runs example processes.'),
    networkAction('Connect and control virtual network',connectNetwork),networkAction('Disconnect network',disconnectNetwork),
    networkSpeedLabel,networkAction('Set live speed',()=>sendNetwork('speed',Number(networkSpeed.value))),
    networkAction('Park live vehicle',()=>sendNetwork('park',true)),
    networkAction('Drive live vehicle',()=>sendNetwork('drive',true)),
    networkAction('Open live door',()=>sendNetwork('door',true)),
    networkAction('Close live door',()=>sendNetwork('door',false)),
    networkAction('Inject live fault',()=>sendNetwork('fault',true)),
    networkAction('Recover live fault',()=>sendNetwork('fault',false)),
    networkAction('Replace with alternate powertrain',()=>sendNetwork('replace','alternate')),
    networkAction('Restore primary powertrain',()=>sendNetwork('replace','primary')),
    networkFilterLabel,networkStatus,networkView,networkAction('Export observed network evidence',()=>{
      const blob=new Blob([JSON.stringify(networkLogs.export(),null,2)],{type:'application/json'});
      const url=URL.createObjectURL(blob),a=el('a');a.href=url;a.download='virtual-network-evidence.json';a.click();
      setTimeout(()=>URL.revokeObjectURL(url),1000);
    }));
  showNetwork();


  const mixedLogs=new MixedLogView(),mixedStatus=el('p','Disconnected'),mixedView=el('pre');
  mixedStatus.setAttribute('role','status');
  const [mixedFilterLabel,mixedFilter]=select('Log source',[['ALL','All ECUs'],['AAOS','Android Automotive'],['LINUX','Linux'],['ZEPHYR','Zephyr']]);
  let mixedDir=null,mixedTimer=null,mixedBusy=false,mixedFresh=false,mixedWritable=false,mixedSequence=0,mixedAck=null;
  function showMixed(){
    mixedView.textContent=JSON.stringify({...mixedLogs.view(mixedFilter.value),fresh:mixedFresh,ack:mixedAck,signals:mixedLogs.signals()},null,2);
  }
  async function pollMixed(){
    if(!mixedDir||mixedBusy)return;
    const dir=mixedDir;mixedBusy=true;
    try{
      const handle=await dir.getFileHandle('ecu-logs.json'),file=await handle.getFile();
      const data=JSON.parse(await file.text());
      if(dir!==mixedDir)return;
      mixedLogs.accept(data);mixedFresh=true;
      try{const h=await dir.getFileHandle('mixed-ack.json');mixedAck=JSON.parse(await (await h.getFile()).text());}catch{mixedAck=null;}
      mixedStatus.textContent='Live collector · '+Object.entries(mixedLogs.sources).map(([k,v])=>k+' '+v).join(' · ');
    }catch(e){if(dir===mixedDir){mixedFresh=false;mixedStatus.textContent='Collector unavailable or stale · '+e.message;}}
    finally{mixedBusy=false;showMixed();render();}
  }
  async function connectMixed(writable=false){
    if(typeof window.showDirectoryPicker!=='function')throw Error('Directory picker unavailable');
    const dir=await window.showDirectoryPicker({mode:writable?'readwrite':'read'});
    await dir.getFileHandle('ecu-logs.json');
    if(mixedTimer!==null)clearInterval(mixedTimer);
    mixedDir=dir;mixedWritable=writable;mixedSequence=0;mixedLogs.reset();await pollMixed();mixedTimer=setInterval(pollMixed,1000);
  }
  function disconnectMixed(){
    if(mixedTimer!==null)clearInterval(mixedTimer);
    mixedTimer=null;mixedDir=null;mixedFresh=false;mixedWritable=false;mixedStatus.textContent='Disconnected';showMixed();
  }
  async function sendMixed(action,value){
    if(!mixedDir||!mixedWritable||!mixedFresh||!mixedLogs.sessionId)throw Error('Connect collector with controls first');
    const handle=await mixedDir.getFileHandle('mixed-commands.json',{create:true});
    let prior=null;try{prior=JSON.parse(await (await handle.getFile()).text());}catch{}
    if(prior?.sessionId===mixedLogs.sessionId){
      let ack;try{const h=await mixedDir.getFileHandle('mixed-ack.json');ack=JSON.parse(await (await h.getFile()).text());}catch{}
      if(ack?.sessionId!==prior.sessionId||ack.sequence!==prior.sequence)throw Error('Wait for command acknowledgment');
      mixedSequence=Math.max(mixedSequence,prior.sequence);
    }
    const sequence=++mixedSequence,stream=await handle.createWritable();
    try{
      await stream.write(JSON.stringify({schema:'zarc.mixed-ecu.command/1',sessionId:mixedLogs.sessionId,sequence,action,value}));
      await stream.close();
    }catch(e){await stream.abort().catch(()=>{});throw e;}
    mixedStatus.textContent='Command submitted · inspect gateway acknowledgment and Zephyr state';
  }
  function exportMixed(){
    const blob=new Blob([JSON.stringify({preset:MIXED_PRESET,observed:mixedLogs.export(),fresh:mixedFresh,
      model:aaos.export()},null,2)],{type:'application/json'});
    const url=URL.createObjectURL(blob),a=el('a');a.href=url;a.download='mixed-platform-evidence.json';a.click();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  function mixedAction(label,fn){
    const b=el('button',label);b.type='button';b.onclick=async()=>{
      try{await fn();showAaos();showMixed();}catch(e){mixedStatus.textContent=e.message;}
    };return b;
  }
  mixedFilter.value='ALL';mixedFilter.onchange=showMixed;
  group('Android Automotive + Linux + Zephyr · predefined configuration',
    el('p','Deployment intent: AAOS cockpit, Linux gateway and Zephyr body/powertrain. Connect the local collector for actual ECU logs. Vehicle controls below use the behavioral model unless a VHAL bridge is connected.'),
    mixedAction('Load mixed-platform preset',()=>{
      pauseAaos();applyMixedPreset(aaos);centralZarc.checked=false;
      for(const [role,c] of Object.entries(deployment))c.value=role==='infotainment'?'AAOS':MIXED_PRESET.roles[role].firmware;
    }),
    mixedAction('Start preset vehicle',()=>{aaos.start();playAaos();}),
    mixedAction('Drive preset vehicle',()=>{aaos.drive(Number(aaosSpeed.value));playAaos();}),
    mixedAction('Park preset vehicle',()=>aaos.park()),
    mixedAction('Stop preset vehicle',()=>{pauseAaos();aaos.stop();}),
    mixedAction('Connect live ECU logs',()=>connectMixed(false)),
    mixedAction('Connect logs and enable gateway controls',()=>connectMixed(true)),mixedAction('Disconnect logs',disconnectMixed),
    mixedAction('Send live speed to UART gateway',()=>sendMixed('speed',Number(aaosSpeed.value))),
    mixedAction('Send live door open',()=>sendMixed('door',true)),
    mixedAction('Send live door close',()=>sendMixed('door',false)),
    mixedAction('Inject live sensor fault',()=>sendMixed('fault',true)),
    mixedAction('Recover live sensor',()=>sendMixed('fault',false)),
    mixedFilterLabel,mixedStatus,mixedView,mixedAction('Export mixed evidence',exportMixed),
    mixedAction('Run demonstration scenarios',()=>{
      const results=runSuite();mixedStatus.textContent=results.map(r=>r.id+': '+r.status).join(' · ');
    }),
    mixedAction('Disconnect speed sensor',()=>aaos.mission.command('sensor-connection',{sensor:'speed',connected:false})),
    mixedAction('Restore speed sensor',()=>aaos.mission.command('sensor-connection',{sensor:'speed',connected:true})),
    mixedAction('Open door',()=>aaos.mission.command('door',{open:true})),
    mixedAction('Close door',()=>aaos.mission.command('door',{open:false})),
    mixedAction('Run installed compatibility checks',()=>{
      mixedStatus.textContent=runInstalledSuite(aaos.mission.lab.assembly).map(r=>r.id+': '+r.status).join(' · ');
    }));
  showMixed();

  const energy=el('div'),actual=el('meter'),baseline=el('meter'),energyLabel=el('p');
  const svgNS='http://www.w3.org/2000/svg',chart=document.createElementNS(svgNS,'svg');
  chart.setAttribute('viewBox','0 0 300 90');chart.setAttribute('role','img');chart.setAttribute('aria-label',copy.modeledConsumption+copy.whAlwaysOnReference);
  const lines=['currentColor','gray'].map((color,i)=>{const line=document.createElementNS(svgNS,'polyline');
    line.setAttribute('fill','none');line.setAttribute('stroke',color);line.setAttribute('stroke-width','2');
    if(i)line.setAttribute('stroke-dasharray','4 3');chart.append(line);return line;});
  for(const meter of [actual,baseline]){meter.min=0;meter.max=1;meter.value=0;}
  energy.append(el('span',copy.modeledConsumption),actual,el('span',copy.alwaysOnBaseline),baseline,energyLabel,chart);
  group(copy.energyMonitor,energy);
  panel.append(title,scope,controls,groups,status,el('h3',copy.liveStateAndModeledEnergy),summary,
    el('h3',copy.recentBusAndElectricalEvents),events,el('h3',copy.ipcUpdateAndCommandEvents),evidenceEvents());
  mountDemonstrationMode(panel);
  function evidenceEvents(){return missionEvents;}
  mountCriticalityPanel(panel);
  mountRecoveryWorkbench(panel);
  mountVendorContractPanel(panel,()=>mission.view().vehicle);
  host.insertBefore(panel,host.children[1]??null);
  const liveTopology=mountLiveTopology(groups,{onSelect:id=>{if(id!=='all')ecu.value=id;}});
  ecu.addEventListener('change',()=>liveTopology.select(ecu.value));
  mountFleetRollout(panel);
  function render(){
    featureControls.show();
    const m=preview??mission,v=m.view(),s=v.vehicle;
    provenance.update(v,Boolean(preview));
    seek.max=String(mission.commands.length);if(!preview)seek.value=seek.max;
    title.textContent=copy.vehicleDemonstrationWorkbench61+s.mode+(preview?copy.replay:copy.live);
    summary.textContent=JSON.stringify({timeMs:s.timeMs,speed:s.speed,road:v.road,ecus:s.ecus.map(({id,state,vendor,voltage,current,power})=>({id,state,vendor,voltage,current,power})),
      energyWh:s.energyWh,alwaysOnWh:s.baselineWh,savedWh:s.savedWh,ipc:v.ipc,ota:v.slots,board:v.board,diagnostics:v.diagnostics.slice(-1)},null,2);
    events.textContent=JSON.stringify(m.lab.log.slice(-25),null,2);
    missionEvents.textContent=JSON.stringify(v.events.slice(-12),null,2);
    baseline.value=s.baselineWh>0?1:0;actual.value=s.baselineWh>0?Math.max(0,Math.min(1,s.energyWh/s.baselineWh)):0;
    energyLabel.textContent=s.energyWh.toFixed(5)+copy.whModeled+s.baselineWh.toFixed(5)+copy.whAlwaysOnReference;
    const rows=m.lab.log;
    liveTopology.update({vehicle:s,events:rows,network:networkLogs.view(),mixed:mixedLogs.view(),
      networkFresh,mixedFresh,replay:Boolean(preview)});
    if(topologyGroup.open)drawTopology(draftPlan??m.lab.assembly,draftPlan?[]:rows,draftPlan?{ecus:[]}:s);
    if(scopeGroup.open)drawScope(rows,s.timeMs);
    if(cockpitGroup.open){
      const cards=el('div');cards.className='vehicle-live-cards';
      for(const ecu of s.ecus){
        const card=el('article');card.className='vehicle-live-card';
        card.append(el('strong',ecu.id+' · '+ecu.state),el('span',ecu.voltage+' V · '+ecu.current+' A · '+ecu.power+' W'));
        cards.append(card);
      }
      const trace=el('pre',JSON.stringify({mode:s.mode,speed:s.speed,throttle:s.throttle,
        bootAndLifecycle:rows.slice(-100).filter(r=>r.kind==='lifecycle'),actuators:rows.filter(r=>r.kind==='peripheral'&&['lamp','fan','motor','display'].includes(r.destination)).slice(-8)},null,2));
      cockpit.replaceChildren(cards,trace);
    }
    if(ecuGroup.open)ecuConsole.textContent=JSON.stringify({board:v.board,ipc:v.ipc,events:v.events.filter(e=>e.kind.startsWith('ipc')||e.kind.startsWith('board')).slice(-15)},null,2);
    if(timelineGroup.open)drawTimeline(m);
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
        w.data.textContent=JSON.stringify({modeled:JSON.parse(signals),observed:mixedLogs.view(),signals:mixedLogs.signals(),collectorFresh:mixedFresh,virtualNetwork:networkSummary,observability:{...obsSummary,fresh:obsFresh,sequence:obsSequence,omitted:obsOmitted,logs:obsRows.slice(-12)}},null,2);
      }
    }
  }
  for(const section of document.querySelectorAll('section[data-page]')){
    const widget=el('aside'),label=el('span'),open=button(copy.openDemonstration,()=>{host.open=true;panel.open=true;panel.scrollIntoView({block:'start'});});
    const details=el('details'),data=el('pre');details.append(el('summary',copy.recentBusAndElectricalEvents),data);
    details.ontoggle=()=>{if(details.open)render();};
    widget.className='view-tools';widget.append(el('strong',copy.demonstrationSession),label,open,details);section.prepend(widget);widgets.push({label,details,data});
  }
  render();return {stop:()=>{stop();pauseAaos();disconnectMixed();disconnectNetwork();disconnectObservability();}};
}


