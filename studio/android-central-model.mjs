// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// Synthetic Android central ECU reference, independent of physical execution.
export const AndroidCentral = (() => {
const FEATURES=Object.freeze({
 lighting:{label:'Lighting',ecu:'body',sensor:'door',contract:'lighting/1',sleep:true},
 climate:{label:'Climate control',ecu:'hvac',sensor:'ambient',contract:'climate/1',sleep:true},
 braking:{label:'Braking monitoring',ecu:'brake-monitor',sensor:'speed',contract:'braking-observation/1',sleep:true},
 infotainment:{label:'Infotainment',ecu:'media',sensor:null,contract:'media/1',sleep:true}
});
const PROVIDERS=Object.freeze(['zarc','external']);
const clone=x=>JSON.parse(JSON.stringify(x));
const bounded=(n,min,max)=>typeof n==='number'&&Number.isFinite(n)&&n>=min&&n<=max;
function designArchitecture(features=Object.keys(FEATURES),providers={}) {
 if(!Array.isArray(features)||!features.length||new Set(features).size!==features.length||features.some(f=>!Object.hasOwn(FEATURES,f)))throw Error('Select unique supported features');
 const selected=Object.keys(FEATURES).filter(f=>features.includes(f));
 const controllers=selected.map(id=>{const f=FEATURES[id],provider=providers[id]??'zarc';if(!PROVIDERS.includes(provider))throw Error('Unknown firmware provider');return {id:f.ecu,feature:id,provider,contract:f.contract,canSleep:f.sleep};});
 const sensors=[...new Set(controllers.map(e=>FEATURES[e.feature].sensor).filter(Boolean))];
 return {schema:'zarc-studio.android-central-architecture/1',central:{id:'android-central',platform:'Android Automotive OS',role:'central HMI and service discovery',controlAuthority:false},controllers,sensors,networks:[{id:'service-network',kind:'logical Ethernet service network',endpoints:['android-central',...controllers.map(e=>e.id)]}],checks:controllers.map(e=>({ecu:e.id,contract:e.contract,result:'compatible reference contract'}))};
}
function createDemo(architecture=designArchitecture()) {
 const canonical=designArchitecture(architecture.controllers.map(e=>e.feature),Object.fromEntries(architecture.controllers.map(e=>[e.feature,e.provider])));
 let state={architecture:canonical,mode:'off',boot:'off',speed:0,temperature:20,door:false,disconnected:[],power:{},signals:{},outputs:{},events:[],clock:0};
 for(const e of canonical.controllers)state.power[e.id]='off';
 const record=(type,detail)=>{state.events.push({sequence:state.events.length,timeMs:state.clock,type,detail:clone(detail),snapshot:{mode:state.mode,boot:state.boot,speed:state.speed,temperature:state.temperature,door:state.door,disconnected:[...state.disconnected],power:{...state.power},signals:{...state.signals},outputs:{...state.outputs}}});};
 const update=()=>{
  state.signals={speed:state.disconnected.includes('speed')?null:state.speed,ambient:state.disconnected.includes('ambient')?null:state.temperature,door:state.disconnected.includes('door')?null:state.door};
  state.outputs={};
  for(const e of state.architecture.controllers){
   const sensor=FEATURES[e.feature].sensor,missing=sensor&&state.disconnected.includes(sensor);
   state.outputs[e.feature]=missing?'degraded: signal unavailable':state.power[e.id]!=='awake'?'sleeping':e.feature==='lighting'?(state.door?'entry lights on':'lights standby'):e.feature==='climate'?(state.temperature>22?'cooling request':state.temperature<18?'heating request':'climate standby'):e.feature==='braking'?(state.speed>0?'monitoring speed':'stationary monitoring'):'HMI service available';
  }
 };
 const advance=()=>{state.clock+=100;};
 record('created',{scope:'synthetic reference architecture'});
 return {
  snapshot:()=>clone(state),
  bootStep(){if(state.mode!=='off'&&state.mode!=='booting')throw Error('Vehicle already started');advance();if(state.boot==='off'){state.mode='booting';state.boot='central starting';record('boot',{stage:state.boot});}else if(state.boot==='central starting'){state.boot='controllers starting';for(const e of state.architecture.controllers)state.power[e.id]='starting';record('boot',{stage:state.boot});}else{state.boot='ready';state.mode='running';for(const e of state.architecture.controllers)state.power[e.id]='awake';update();record('boot',{stage:'ready'});}return clone(state);},
  drive(speed,temperature){if(state.boot!=='ready'||state.mode!=='running')throw Error('Start the vehicle first');if(!bounded(speed,0,200)||!bounded(temperature,-40,60))throw Error('Values outside reference range');advance();state.speed=speed;state.temperature=temperature;update();record('drive',{speed,temperature});return clone(state);},
  park(){if(state.boot!=='ready')throw Error('Start the vehicle first');advance();state.mode='parked';state.speed=0;state.door=false;for(const e of state.architecture.controllers)state.power[e.id]='sleep';update();record('park',{sleeping:Object.keys(state.power)});return clone(state);},
  resume(){if(state.mode!=='parked')throw Error('Vehicle is not parked');advance();state.mode='running';state.door=false;for(const e of state.architecture.controllers)state.power[e.id]='awake';update();record('resume',{});return clone(state);},
  doorOpen(){if(state.boot!=='ready'||state.disconnected.includes('door')||!state.architecture.sensors.includes('door'))throw Error('Door signal unavailable');advance();state.door=true;for(const e of state.architecture.controllers)if(e.feature==='lighting')state.power[e.id]='awake';update();record('door-open',{woken:state.architecture.controllers.filter(e=>state.power[e.id]==='awake').map(e=>e.id)});return clone(state);},
  fault(sensor){if(state.boot!=='ready'||!state.architecture.sensors.includes(sensor)||state.disconnected.includes(sensor))throw Error('Sensor unavailable');advance();state.disconnected.push(sensor);update();record('sensor-disconnected',{sensor});return clone(state);},
  recover(sensor){if(!state.disconnected.includes(sensor))throw Error('Sensor is not disconnected');advance();state.disconnected=state.disconnected.filter(s=>s!==sensor);update();record('sensor-recovered',{sensor});return clone(state);},
  replace(id,provider,contract){const e=state.architecture.controllers.find(x=>x.id===id);if(!e||!PROVIDERS.includes(provider))throw Error('Unknown ECU or provider');if(contract!==e.contract)throw Error('Incompatible service contract');advance();e.provider=provider;record('ecu-replaced',{ecu:id,provider,contract});return clone(state);},
  report(){return {schema:'zarc-studio.android-central-report/1',scope:'Synthetic reference model only; no Android, ZARC firmware or physical execution',architecture:clone(state.architecture),regression:runRegression(),events:clone(state.events)};}
 };
}
function runRegression(){
 const d=createDemo();d.bootStep();d.bootStep();d.bootStep();d.drive(50,30);let s=d.snapshot();const results=[{id:'drive-signals',pass:s.signals.speed===50&&s.outputs.climate==='cooling request'}];
 d.park();d.doorOpen();s=d.snapshot();results.push({id:'selective-wake',pass:s.power.body==='awake'&&s.power.hvac==='sleep'});
 d.fault('speed');s=d.snapshot();results.push({id:'fault-degradation',pass:s.signals.speed===null&&s.outputs.braking.startsWith('degraded')});d.recover('speed');results.push({id:'recovery',pass:d.snapshot().signals.speed===0});
 const ecu=d.snapshot().architecture.controllers.find(e=>e.id==='media');d.replace(ecu.id,'external',ecu.contract);let refused=false;try{d.replace(ecu.id,'zarc','unknown/1');}catch{refused=true;}results.push({id:'replacement-contract',pass:refused&&d.snapshot().architecture.controllers.find(e=>e.id==='media').provider==='external'});return results;
}
return {FEATURES,PROVIDERS,designArchitecture,createDemo,runRegression};
})();
