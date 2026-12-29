// SPDX-License-Identifier: Apache-2.0
import {Mission,runSuite} from '../lab/mission.mjs';
import {USE_CASES,DEVICES,SUPPLIERS} from '../lab/vehicle-composer.mjs';
import {ECU_IDS,TRANSPORTS,NETWORK_POLICIES} from '../lab/vehicle-lifecycle.mjs';
import {BOARDS} from '../lab/mission-board.mjs';

export function mountMissionWorkbench(host){
  const mission=new Mission(),el=(tag,text='')=>{const n=document.createElement(tag);n.textContent=text;return n;};
  const panel=el('details'),title=el('summary','Vehicle demonstration workbench'),scope=el('p',
    'Local behavioural simulation. Bus frames, IPC, power, DTCs and OTA slots are modeled. Native firmware execution requires the trusted runtime workspace.');
  panel.className='mission-workbench';
  const status=el('p','Ready');status.setAttribute('role','status');
  const controls=el('div'),groups=el('div'),summary=el('pre'),events=el('pre'),evidence=el('pre'),missionEvents=el('pre');
  controls.className=groups.className='view-tools';
  let timer=null,preview=null,position=0,widgets=[],suiteResults=null;
  const stop=()=>{if(timer!==null)clearInterval(timer);timer=null;};
  const button=(name,fn)=>{const b=el('button',name);b.type='button';b.onclick=()=>{try{fn();status.textContent='Ready';}catch(e){status.textContent=e.message;}render();};return b;};
  const select=(label,items)=>{const wrap=el('label',label+' '),s=el('select');for(const [v,n] of items){const o=el('option',n);o.value=v;s.append(o);}wrap.append(s);return [wrap,s];};
  const input=(label,type,value,min,max)=>{const wrap=el('label',label+' '),n=el('input');n.type=type;n.value=String(value);if(min!==undefined)n.min=String(min);if(max!==undefined)n.max=String(max);wrap.append(n);return [wrap,n];};
  const cmd=(type,args)=>{preview=null;mission.command(type,args);};
  const play=()=>{if(timer!==null)return;timer=setInterval(()=>{try{cmd('tick');render();}catch(e){stop();status.textContent=e.message;}},100);};
  const [ecuLabel,ecu]=select('ECU',ECU_IDS.map(x=>[x,x]));
  const [vendorLabel,vendor]=select('Supplier',Object.entries(SUPPLIERS).map(([k,v])=>[k,v.name]));
  const [busLabel,bus]=select('Bus',TRANSPORTS.map(x=>[x,x]));
  const [sensorLabel,sensor]=select('Sensor',[['speed','Speed'],['temperature','Temperature'],['switch','Switch'],['voltage','Voltage']]);
  const [valueLabel,value]=input('Sensor value','number',20);
  const [delayLabel,delay]=input('Delay ms','number',500,0,5000);
  const [speedLabel,speed]=input('Target m/s','number',12,0,45);
  const [roadLabel,road]=select('Road',[['dry','Dry'],['wet','Wet'],['rough','Rough']]);
  const [policyLabel,policy]=select('Power policy',Object.entries(NETWORK_POLICIES).map(([k,v])=>[k,v.name]));
  const [versionLabel,version]=input('Update version','text','2.0.0');
  const [boardLabel,board]=select('Virtual board',Object.entries(BOARDS).map(([k,v])=>[k,v.name]));
  const [programLabel,program]=select('Firmware model',[['lighting','Lighting'],['climate','Climate'],['monitor','Monitor']]);
  const [seekLabel,seek]=input('Command position','range',0,0,0);
  seek.oninput=()=>{try{stop();position=Number(seek.value);preview=mission.replay(position);render();}catch(e){status.textContent=e.message;}};
  controls.append(button('Reset session',()=>{stop();preview=null;mission.reset();}),
    button('Ignition on',()=>{cmd('start');play();}),button('Pause',stop),button('Resume',()=>{preview=null;play();}),
    button('Step',()=>{stop();cmd('tick');}),button('Park',()=>cmd('park')),button('Ignition off',()=>{stop();cmd('stop');}));
  function group(name,...children){const d=el('details'),h=el('summary',name);d.append(h,...children);groups.append(d);}
  const drive=el('div');drive.className='view-tools';drive.append(speedLabel,button('Set closed-loop speed',()=>{cmd('drive');cmd('target',{speed:Number(speed.value)});play();}),roadLabel,button('Apply road',()=>cmd('road',{road:road.value})));
  group('Driving simulation',drive);
  const faults=el('div');faults.className='view-tools';faults.append(busLabel,
    button('Fail bus',()=>cmd('bus',{bus:bus.value,enabled:true})),button('Restore bus',()=>cmd('bus',{bus:bus.value,enabled:false})),
    delayLabel,button('Apply delay',()=>cmd('delay',{bus:bus.value,ms:Number(delay.value)})),sensorLabel,valueLabel,
    button('Inject sensor fault',()=>cmd('sensor',{sensor:sensor.value,enabled:true,value:Number(value.value)})),
    button('Restore sensor',()=>cmd('sensor',{sensor:sensor.value,enabled:false})));
  group('Fault injection and transport delay',faults);
  const power=el('div');power.className='view-tools';power.append(policyLabel,button('Apply policy while off',()=>cmd('policy',{policy:policy.value})),
    ecuLabel,button('Wake ECU',()=>cmd('wake',{ecu:ecu.value})),button('Release demand',()=>cmd('release',{ecu:ecu.value})),
    vendorLabel,button('Replace suspended ECU',()=>cmd('replace',{ecu:ecu.value,vendor:vendor.value})));
  group('Supplier replacement and partial networking',power);
  const ipc=el('div');ipc.append(button('Send 12 IPC messages',()=>cmd('ipc-send',{count:12})),button('Drain IPC',()=>cmd('ipc-drain')));
  group('Modeled multicore IPC',ipc);
  const assembly=el('div'),checks={};
  for(const [id,uc] of Object.entries(USE_CASES)){const label=el('label',uc.name+' '),n=el('input');n.type='checkbox';n.checked=true;label.append(n);assembly.append(label);checks[id]=n;}
  assembly.append(button('Install architecture while off',()=>cmd('configure',{selection:{useCases:Object.keys(checks).filter(k=>checks[k].checked)}})));
  group('E/E architecture builder',assembly);
  const boardControls=el('div');boardControls.append(boardLabel,programLabel,button('Attach model while off',()=>{
    const bindings=program.value==='lighting'?{switch:'switch',lamp:'lamp'}:program.value==='climate'?{temperature:'temperature',fan:'fan'}:{};
    cmd('board-attach',{board:board.value,program:program.value,bindings});
  }),button('Detach model',()=>cmd('board-detach')),button('Open native emulator workspace',()=>{
    const nav=document.querySelector('#nav [data-page-id="simulation"]');if(!nav)throw Error('Native workspace unavailable');nav.click();
  }));
  const [nativeLabel,nativeProfile]=select('Native reference profile',[['qemu-zephyr-native','QEMU / Zephyr'],['renode-native','Renode']]);
  boardControls.append(nativeLabel,button('Select connected native profile',()=>{
    const select=document.getElementById('nativeProfile'),nav=document.querySelector('#nav [data-page-id="simulation"]');
    if(!select||select.disabled||![...select.options].some(o=>o.value===nativeProfile.value))throw Error('Connect a trusted host advertising this profile first');
    nav?.click();select.value=nativeProfile.value;select.dispatchEvent(new Event('change'));
  }));
  boardControls.append(el('p','Native reference profiles run through the existing trusted host. Custom board models above execute behaviourally and cannot be deployed as native firmware.'));
  group('Virtual ECU development',boardControls);
  const ota=el('div');ota.append(versionLabel,button('Stage',()=>cmd('ota-stage',{version:version.value})),
    button('Validate',()=>cmd('ota-validate',{passed:true})),button('Reject',()=>cmd('ota-validate',{passed:false})),
    button('Activate',()=>cmd('ota-activate')),button('Health pass',()=>cmd('ota-health',{passed:true})),
    button('Health failure / rollback',()=>cmd('ota-health',{passed:false})));
  group('OTA A/B update model',ota);
  const diag=el('div');diag.append(button('Extended session',()=>cmd('diagnostic-session',{session:'extended'})),
    button('Default session',()=>cmd('diagnostic-session',{session:'default'})),button('Capture DTC snapshot',()=>cmd('dtc-read')));
  group('Diagnostics',diag);
  const replay=el('div');replay.append(seekLabel,button('Return to live',()=>{preview=null;}));
  group('Recorded command replay',replay);
  const download=()=>{const blob=new Blob([JSON.stringify(mission.export(),null,2)],{type:'application/json'});
    const url=URL.createObjectURL(blob),a=el('a');a.href=url;a.download='zarc-studio-mission.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
  const tests=el('div');tests.append(button('Run verification suite',()=>{
    suiteResults=runSuite();evidence.textContent=JSON.stringify(suiteResults.map(({id,requirement,status,error})=>({id,requirement,status,error})),null,2);
  }),button('Export session evidence',download));
  tests.append(button('Export verification evidence',()=>{
    if(!suiteResults)throw Error('Run verification first');
    const url=URL.createObjectURL(new Blob([JSON.stringify(suiteResults)],{type:'application/json'})),a=el('a');
    a.href=url;a.download='zarc-demo-verification.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }));
  group('Verification and evidence',tests,evidence);
  const energy=el('div'),actual=el('meter'),baseline=el('meter'),energyLabel=el('p');
  for(const meter of [actual,baseline]){meter.min=0;meter.max=1;meter.value=0;}
  energy.append(el('span','Modeled consumption '),actual,el('span',' Always-on baseline '),baseline,energyLabel);
  panel.append(title,scope,controls,groups,status,el('h3','Live state and modeled energy'),energy,summary,
    el('h3','Recent bus and electrical events'),events,el('h3','IPC, update and command events'),evidenceEvents());
  function evidenceEvents(){return missionEvents;}
  host.insertBefore(panel,host.children[1]??null);
  function render(){
    const m=preview??mission,v=m.view(),s=v.vehicle;
    seek.max=String(mission.commands.length);if(!preview)seek.value=seek.max;
    title.textContent='Vehicle demonstration workbench · '+s.mode+(preview?' · REPLAY':' · LIVE');
    summary.textContent=JSON.stringify({timeMs:s.timeMs,speed:s.speed,road:v.road,ecus:s.ecus.map(({id,state,vendor,voltage,current,power})=>({id,state,vendor,voltage,current,power})),
      energyWh:s.energyWh,alwaysOnWh:s.baselineWh,savedWh:s.savedWh,ipc:v.ipc,ota:v.slots,board:v.board,diagnostics:v.diagnostics.slice(-1)},null,2);
    events.textContent=JSON.stringify(m.lab.log.slice(-25),null,2);
    missionEvents.textContent=JSON.stringify(v.events.slice(-12),null,2);
    baseline.value=s.baselineWh>0?1:0;actual.value=s.baselineWh>0?Math.max(0,Math.min(1,s.energyWh/s.baselineWh)):0;
    energyLabel.textContent=s.energyWh.toFixed(5)+' Wh modeled · '+s.baselineWh.toFixed(5)+' Wh always-on reference';
    for(const w of widgets)w.textContent=s.mode+' · '+s.speed.toFixed(2)+' m/s · '+s.savedWh.toFixed(4)+' Wh modeled saved · IPC '+v.ipc.depth+'/'+v.ipc.capacity;
  }
  for(const section of document.querySelectorAll('section[data-page]')){
    const widget=el('aside'),label=el('span'),open=button('Open demonstration',()=>{host.open=true;panel.open=true;panel.scrollIntoView({block:'start'});});
    widget.className='vehicle-live-widget';widget.append(el('strong','Demonstration session · '),label,open);section.prepend(widget);widgets.push(label);
  }
  render();return {stop};
}
