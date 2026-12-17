// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import {CODES, expect} from '../core/errors.mjs';
const check = (v,m) => expect(v,CODES.INVALID_INPUT,m);
const clamp = (v,lo,hi) => Math.min(hi,Math.max(lo,v));
const plain = v => v !== null && typeof v === 'object' && [Object.prototype,null].includes(Object.getPrototypeOf(v));
const finite = (v,lo,hi) => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;
const bit = v => v === 0 || v === 1;
export const PERIPHERAL_LIMITS = Object.freeze({gpio:1,adc:65535,dac:65535,pwm:10000,timer:2147483647});
export const FAULT_LIMITS = Object.freeze({durationTicks:1000, perTick:8});
export const MODEL_KIND = 'synthetic-behavioural';
// Closed fixture inventory; no executable user models, buses or host IO.
export const COMPONENTS = Object.freeze(['body-ecu','drive-ecu','power-ecu','sensor-ecu','relay','lamp','motor','fan','battery','supply','speed-sensor','temperature-sensor','voltage-sensor']);
export const CONNECTIONS = Object.freeze([
  Object.freeze({id:'body-to-relay',from:'body-ecu',to:'relay',kind:'logical-gpio'}),
  Object.freeze({id:'relay-to-lamp',from:'relay',to:'lamp',kind:'logical-power'}),
  Object.freeze({id:'drive-to-motor',from:'drive-ecu',to:'motor',kind:'logical-pwm'}),
  Object.freeze({id:'body-to-fan',from:'body-ecu',to:'fan',kind:'logical-pwm'}),
  Object.freeze({id:'speed-to-drive',from:'speed-sensor',to:'drive-ecu',kind:'logical-signal'})
]);
const sensorIds = ['speed-sensor','temperature-sensor','voltage-sensor'];
const defaults = Object.freeze({throttle:0,brake:0,steering:0,friction:1,switch:0,button:0,analogV:0,pwm:0,charge:0,ambientC:20,powerEnabled:1});
const ranges = {throttle:[0,1],brake:[0,1],steering:[-1,1],friction:[.1,1],analogV:[0,5],charge:[0,1],ambientC:[-40,85]};
export function normalizeInput(input = {}) {
  check(plain(input),'Input must be a plain object');
  check(Object.keys(input).every(k => Object.hasOwn(defaults,k) || k === 'faults'),'Unknown simulation input');
  const values = {...defaults,...input};
  for (const [k,[lo,hi]] of Object.entries(ranges)) check(finite(values[k],lo,hi),`Invalid ${k}`);
  for (const k of ['switch','button','powerEnabled']) check(bit(values[k]),`Invalid ${k}`);
  check(Number.isInteger(values.pwm) && finite(values.pwm,0,PERIPHERAL_LIMITS.pwm),'Invalid pwm');
  const faults = Object.hasOwn(values,'faults') ? values.faults : [];
  check(Array.isArray(faults) && faults.length <= FAULT_LIMITS.perTick,'Invalid fault list');
  const seen = new Set();
  for (const f of faults) {
    check(plain(f) && Object.keys(f).length === 3 && ['target','kind','durationTicks'].every(k=>Object.hasOwn(f,k)),'Invalid fault shape');
    check((f.kind === 'shutdown' && COMPONENTS.includes(f.target)) || (f.kind === 'stale' && sensorIds.includes(f.target)) || (f.kind === 'interruption' && CONNECTIONS.some(c=>c.id===f.target)),'Invalid isolated fault target/kind');
    check(Number.isInteger(f.durationTicks) && finite(f.durationTicks,1,FAULT_LIMITS.durationTicks),'Invalid fault duration');
    check(!seen.has(f.target),'Duplicate fault target'); seen.add(f.target);
  }
  return {...values,faults:faults.map(f=>({...f}))};
}
// Mulberry32: non-cryptographic, explicit uint32 state; fixed draw order per tick.
function random(state) {
  const next = (state + 0x6d2b79f5) >>> 0;
  let t = Math.imul(next ^ next >>> 15, next | 1);
  t ^= t + Math.imul(t ^ t >>> 7, t | 61);
  return [next,((t ^ t >>> 14) >>> 0) / 4294967296];
}
const sig = (value,unit,quality='valid') => ({value:quality==='valid'?value:null,unit,quality,sourceKind:'simulated',modelKind:MODEL_KIND});

function fixtureAvailability(soc,powerEnabled,off){
  const battery = !off('battery') && soc>0;
  const powered = battery && !off('supply') && !off('power-ecu') && powerEnabled===1;
  const body = powered && !off('body-ecu'), drive = powered && !off('drive-ecu');
  const sensor = powered && !off('sensor-ecu');
  const available = Object.fromEntries(COMPONENTS.map(id=>[id,!off(id)&&powered?'available':'unavailable']));
  available.battery = battery?'available':'unavailable';
  for(const id of ['relay','lamp','fan']) if(!body) available[id]='unavailable';
  if(!drive) available.motor='unavailable';
  for(const id of sensorIds) if(!sensor) available[id]='unavailable';

  return {battery,powered,body,drive,available};
}

export function initialHardware(seed,initial={soc:.8,temperature:20,speed:0},roleEnabled={}) {
  check(Number.isSafeInteger(seed)&&finite(seed,0,0xffffffff),'Invalid seed');
  const signals = Object.fromEntries(Object.entries({gpioInput:[0,'flag'],buttonInput:[0,'flag'],gpioOutput:[0,'flag'],adc:[0,'count'],dac:[0,'count'],analogInput:[0,'V'],analogOutput:[0,'V'],pwm:[0,'basis-point'],timer:[0,'ms'],counter:[0,'count'],relay:[0,'flag'],lamp:[0,'flag'],motor:[0,'rpm'],fan:[0,'rpm'],batterySoc:[initial.soc,'ratio'],supplyVoltage:[11+2*initial.soc,'V'],current:[0,'A'],speedSensor:[initial.speed,'m/s'],temperatureSensor:[initial.temperature,'°C'],voltageSensor:[11+2*initial.soc,'V']}).map(([id,[v,u]])=>[id,sig(v,u)]));
  const {available,battery,powered}=fixtureAvailability(initial.soc,1,id=>roleEnabled[id]===false);
  const owners={relay:'relay',lamp:'lamp',motor:'motor',fan:'fan',batterySoc:'battery',supplyVoltage:'supply',current:'supply',speedSensor:'speed-sensor',temperatureSensor:'temperature-sensor',voltageSensor:'voltage-sensor'};
  for(const [id,s] of Object.entries(signals))if(available[owners[id]??'body-ecu']!=='available')signals[id]=sig(null,s.unit,'unavailable');
  return {tick:0,rng:seed,faults:[],soc:initial.soc,temperature:initial.temperature,motorRpm:0,fanRpm:0,counter:0,timer:0,lastButton:0,signals,availability:available,connections:Object.fromEntries(CONNECTIONS.map(c=>[c.id,available[c.from]==='available'&&available[c.to]==='available'?'available':'unavailable']))};
}
/** Compute one isolated fixed-step fixture tick, using prior speed for sensor feedback.
 * No circuit solving, scheduler timing, network emulation or validated physics.
 */
export function hardwareTick(previous,input,previousSpeed,dtMs,roleEnabled={}) {
  const tick = previous.tick+1, dt = dtMs/1000;
  const faults = new Map(previous.faults.filter(f=>f.until>=tick).map(f=>[f.target,f]));
  for (const f of input.faults) faults.set(f.target,{target:f.target,kind:f.kind,until:tick+f.durationTicks-1});
  const off = id => faults.get(id)?.kind === 'shutdown' || roleEnabled[id]===false;
  const linked = id => faults.get(id)?.kind !== 'interruption';
  const {battery,powered,body,drive,available}=fixtureAvailability(previous.soc,input.powerEnabled,off);
  const ok = id => available[id]==='available';
  const gpioOut = Number(body && input.switch===1);
  const relay = Number(ok('relay') && linked('body-to-relay') && gpioOut===1);
  const lamp = Number(ok('lamp') && linked('relay-to-lamp') && relay===1);
  const speedQuality = !ok('speed-sensor')?'unavailable':faults.get('speed-sensor')?.kind==='stale'?'stale':'valid';
  const drivePermit = drive && ok('motor') && linked('drive-to-motor') && linked('speed-to-drive') && speedQuality==='valid';
  const throttle = drivePermit?input.throttle:0;
  const duty = body?input.pwm:0;
  const fanTarget = ok('fan')&&linked('body-to-fan')?duty/10000*3000:0;
  const motorTarget = throttle*6000;
  const motorRpm = ok('motor')?previous.motorRpm+(motorTarget-previous.motorRpm)*Math.min(1,dt*2):0;
  const fanRpm = ok('fan')?previous.fanRpm+(fanTarget-previous.fanRpm)*Math.min(1,dt*3):0;
  const loadA = powered?1+lamp*2+throttle*30+fanRpm/3000*3:0;
  const soc = off('battery')?previous.soc:clamp(previous.soc+(input.charge*10-loadA)*dt/(3600*60),0,1);
  const voltage = powered?clamp(11+2*previous.soc-loadA*.015,0,14):0;
  const temperature = clamp(previous.temperature+(input.ambientC-previous.temperature+throttle*35-fanRpm/3000*5)*dt*.1,-40,120);
  let rng=previous.rng, n1,n2,n3; [rng,n1]=random(rng); [rng,n2]=random(rng); [rng,n3]=random(rng);
  const sensorSignal = (id,value,unit) => sig(value,unit,!ok(id)?'unavailable':faults.get(id)?.kind==='stale'?'stale':'valid');
  const count = body?Math.min(PERIPHERAL_LIMITS.timer,previous.counter+Number(input.button===1&&previous.lastButton===0)):previous.counter;
  const adc = Math.round(input.analogV/5*PERIPHERAL_LIMITS.adc);
  const dac = Math.round(duty/10000*PERIPHERAL_LIMITS.dac);
  const timer = body?Math.min(PERIPHERAL_LIMITS.timer,previous.timer+dtMs):previous.timer;
  const bq=body?'valid':'unavailable';
  const signals = {
    gpioInput:sig(input.switch,'flag',bq),buttonInput:sig(input.button,'flag',bq),gpioOutput:sig(gpioOut,'flag',bq),
    analogInput:sig(input.analogV,'V',bq),adc:sig(adc,'count',bq),dac:sig(dac,'count',bq),analogOutput:sig(dac/PERIPHERAL_LIMITS.dac*5,'V',bq),
    pwm:sig(duty,'basis-point',bq),timer:sig(timer,'ms',bq),counter:sig(count,'count',bq),
    relay:sig(relay,'flag',ok('relay')?'valid':'unavailable'),lamp:sig(lamp,'flag',ok('lamp')?'valid':'unavailable'),
    motor:sig(motorRpm,'rpm',ok('motor')?'valid':'unavailable'),fan:sig(fanRpm,'rpm',ok('fan')?'valid':'unavailable'),
    batterySoc:sig(soc,'ratio',battery?'valid':'unavailable'),supplyVoltage:sig(voltage,'V',powered?'valid':'unavailable'),
    current:sig(loadA,'A',powered?'valid':'unavailable'),
    speedSensor:sensorSignal('speed-sensor',Math.max(0,previousSpeed+(n1-.5)*.02),'m/s'),
    temperatureSensor:sensorSignal('temperature-sensor',temperature+(n2-.5)*.1,'°C'),
    voltageSensor:sensorSignal('voltage-sensor',Math.max(0,voltage+(n3-.5)*.02),'V')
  };
  return {state:{tick,rng,faults:[...faults.values()],soc,temperature,motorRpm,fanRpm,counter:count,timer,lastButton:body?input.button:0,signals,availability:available,
    connections:Object.fromEntries(CONNECTIONS.map(c=>[c.id,linked(c.id)&&ok(c.from)&&ok(c.to)?'available':'unavailable']))},throttle};
}

/** Declarative additional peripherals, not executable ECU firmware. All links
 * have one logical tick of latency; there is no electrical or bus simulation. */
export const TOPOLOGY_LIMITS=Object.freeze({ports:64,connections:64});
const portMax=Object.freeze({...PERIPHERAL_LIMITS,counter:PERIPHERAL_LIMITS.timer});
const roleIds=['body-ecu','drive-ecu','power-ecu','sensor-ecu'];
const idOK=id=>typeof id==='string'&&/^[A-Za-z0-9][A-Za-z0-9._-]{0,47}$/.test(id)&&!['constructor','prototype'].includes(id);
const shape=(v,keys,required=keys)=>plain(v)&&Object.keys(v).every(k=>keys.includes(k))&&required.every(k=>Object.hasOwn(v,k));
export function normalizeHardwareConfig(config={},project) {
  check(shape(config,['ports','connections','roles','initial'],[]),'Invalid hardware configuration');
  const field=(key,fallback)=>Object.hasOwn(config,key)?config[key]:fallback;
  const ports=field('ports',[]),connections=field('connections',[]),roles=field('roles',{}),initial=field('initial',{});
  check(Array.isArray(ports)&&ports.length<=TOPOLOGY_LIMITS.ports&&Array.isArray(connections)&&connections.length<=TOPOLOGY_LIMITS.connections,'Peripheral topology limit exceeded');
  const ecuIds=new Set(project.ecus.map(e=>e.id)),byId=new Map(),linkIds=new Set(),destinations=new Set();
  for(const p of ports){
    check(shape(p,['id','ecu','kind','direction','initial'])&&idOK(p.id)&&!byId.has(p.id)&&ecuIds.has(p.ecu)&&Object.hasOwn(portMax,p.kind)&&['input','output'].includes(p.direction)&&Number.isInteger(p.initial)&&finite(p.initial,0,portMax[p.kind]),'Invalid peripheral declaration');
    check(!['timer','counter'].includes(p.kind)||p.direction==='output','Timers and counters are output ports');
    byId.set(p.id,{id:p.id,ecu:p.ecu,kind:p.kind,direction:p.direction,initial:p.initial});
  }
  const links=[];
  for(const l of connections){
    check(shape(l,['id','from','to'])&&idOK(l.id)&&!linkIds.has(l.id)&&!byId.has(l.id),'Invalid peripheral connection identity');
    const a=byId.get(l.from),b=byId.get(l.to);
    check(a&&b&&a.direction==='output'&&b.direction==='input'&&!destinations.has(b.id)&&(a.kind===b.kind||(a.kind==='dac'&&b.kind==='adc')),'Incompatible or multiply driven peripheral connection');
    linkIds.add(l.id);destinations.add(b.id);links.push({id:l.id,from:l.from,to:l.to});
  }
  check(shape(roles,roleIds,[])&&Object.values(roles).every(id=>ecuIds.has(id)),'Invalid fixture ECU role mapping');
  check(shape(initial,['soc','temperature','speed'],[]),'Invalid initial conditions');
  const start={soc:Object.hasOwn(initial,'soc')?initial.soc:.8,temperature:Object.hasOwn(initial,'temperature')?initial.temperature:20,speed:Object.hasOwn(initial,'speed')?initial.speed:0};
  check(finite(start.soc,0,1)&&finite(start.temperature,-40,120)&&finite(start.speed,0,90),'Initial conditions outside supported ranges');
  return {ports:[...byId.values()],connections:links,roles:Object.fromEntries(roleIds.filter(id=>Object.hasOwn(roles,id)).map(id=>[id,roles[id]])),initial:start};
}
export function normalizePeripheralInput(raw,config){
  const values=raw.ports===undefined?{}:raw.ports,faults=raw.peripheralFaults===undefined?[]:raw.peripheralFaults;
  check(plain(values)&&Object.keys(values).length<=TOPOLOGY_LIMITS.ports,'Invalid peripheral stimuli');
  const byId=new Map(config.ports.map(p=>[p.id,p])),driven=new Set(config.connections.map(c=>c.to));
  for(const [id,value] of Object.entries(values)){
    const p=byId.get(id);
    check(p&&!driven.has(id)&&p.kind!=='timer'&&Number.isInteger(value)&&finite(value,0,p.kind==='counter'?1:portMax[p.kind]),'Invalid or connected peripheral stimulus');
  }
  check(Array.isArray(faults)&&faults.length<=FAULT_LIMITS.perTick,'Invalid peripheral fault list');
  const seen=new Set(),links=new Set(config.connections.map(c=>c.id));
  for(const f of faults){
    check(shape(f,['target','kind','durationTicks'])&&!seen.has(f.target)&&Number.isInteger(f.durationTicks)&&finite(f.durationTicks,1,FAULT_LIMITS.durationTicks),'Invalid peripheral fault');
    check((f.kind==='shutdown'&&byId.has(f.target))||(f.kind==='stale'&&byId.get(f.target)?.direction==='input')||(f.kind==='interruption'&&links.has(f.target)),'Invalid peripheral fault target/kind');
    seen.add(f.target);
  }
  return {ports:Object.fromEntries(Object.entries(values)),peripheralFaults:faults.map(f=>({target:f.target,kind:f.kind,durationTicks:f.durationTicks}))};
}
const portUnit=kind=>kind==='gpio'?'flag':kind==='pwm'?'basis-point':kind==='timer'?'ms':'count';
export function initialPeripherals(config,project){
  const enabled=new Map(project.ecus.map(e=>[e.id,e.enabled]));
  const signals=Object.fromEntries(config.ports.map(p=>[p.id,sig(p.initial,portUnit(p.kind),enabled.get(p.ecu)?'valid':'unavailable')]));
  return {tick:0,signals,held:Object.fromEntries(config.ports.map(p=>[p.id,p.initial])),edges:Object.fromEntries(config.ports.filter(p=>p.kind==='counter').map(p=>[p.id,0])),faults:[],connections:Object.fromEntries(config.connections.map(c=>[c.id,signals[c.from].quality==='valid'&&signals[c.to].quality==='valid'?'available':'unavailable']))};
}
export function peripheralTick(previous,input,config,project,dtMs){
  const tick=previous.tick+1,enabled=new Map(project.ecus.map(e=>[e.id,e.enabled]));
  const faults=new Map(previous.faults.filter(f=>f.until>=tick).map(f=>[f.target,f]));
  for(const f of input.peripheralFaults)faults.set(f.target,{target:f.target,kind:f.kind,until:tick+f.durationTicks-1});
  const byId=new Map(config.ports.map(p=>[p.id,p])),incoming=new Map(config.connections.map(c=>[c.to,c]));
  const quality=p=>!enabled.get(p.ecu)||faults.get(p.id)?.kind==='shutdown'?'unavailable':faults.get(p.id)?.kind==='stale'?'stale':'valid';
  const connections=Object.fromEntries(config.connections.map(c=>[c.id,faults.get(c.id)?.kind!=='interruption'&&quality(byId.get(c.from))==='valid'&&quality(byId.get(c.to))==='valid'?'available':'unavailable']));
  const held={...previous.held},edges={...previous.edges},signals={};
  for(const p of config.ports){
    let q=quality(p),value=held[p.id],link=incoming.get(p.id);
    if(q==='valid'){
      if(link){const source=previous.signals[link.from];if(connections[link.id]!=='available'||source.quality!=='valid')q='unavailable';else value=source.value;}
      else if(p.kind==='timer')value=Math.min(portMax.timer,value+dtMs);
      else if(p.kind==='counter'){const pulse=input.ports[p.id]??0;value=Math.min(portMax.counter,value+Number(pulse===1&&edges[p.id]===0));edges[p.id]=pulse;}
      else if(Object.hasOwn(input.ports,p.id))value=input.ports[p.id];
    }
    if(q==='valid')held[p.id]=value;
    signals[p.id]=sig(value,portUnit(p.kind),q);
  }
  return {tick,signals,held,edges,faults:[...faults.values()],connections};
}

/** Declarative virtual target selection (plan §5.8): board, processor profile,
 * memory and operating-system configuration are planning metadata only. The
 * vocabulary mirrors the fixed profiles and boards admitted by runtime/bridge.mjs
 * so selection reuses the upstream ZARC providers (B06/B07 seam) instead of
 * competing with them. Studio never emulates, flashes or executes firmware here.
 * Memory bounds are logical planning limits, not hardware or emulator truths. */
export const VIRTUAL_TARGET_LIMITS=Object.freeze({ramKib:Object.freeze([64,262144]),flashKib:Object.freeze([64,262144]),ecus:4});
export const VIRTUAL_BOARD_TARGETS=Object.freeze({
  'qemu-cortex-m3':Object.freeze({bridgeProfile:'qemu-zephyr-native',emulatorBoard:'qemu_cortex_m3',processorProfile:Object.freeze({isa:'arm32',core:'cortex-m3',acceleration:'none'}),roles:null,trustedInputs:Object.freeze(['workspace','sdk','binary','binarySha256','board'])}),
  'qemu-riscv32':Object.freeze({bridgeProfile:'qemu-zephyr-native',emulatorBoard:'qemu_riscv32',processorProfile:Object.freeze({isa:'riscv32',core:'generic-rv32',acceleration:'none'}),roles:null,trustedInputs:Object.freeze(['workspace','sdk','binary','binarySha256','board'])}),
  'renode-four-role':Object.freeze({bridgeProfile:'renode-native',emulatorBoard:null,processorProfile:Object.freeze({isa:'multi-role',core:'provider-session-fixture',acceleration:'none'}),roles:Object.freeze(['sensor','gateway','body','observer']),trustedInputs:Object.freeze(['workspace','sdk','binarySha256','variant'])})
});
export function normalizeVirtualTarget(target={}) {
  check(shape(target,['board','memory','operatingSystem','ecus'],['board']),'Invalid virtual target selection');
  check(typeof target.board==='string'&&Object.hasOwn(VIRTUAL_BOARD_TARGETS,target.board),'Unknown virtual board target');
  const board=VIRTUAL_BOARD_TARGETS[target.board];
  const memory=Object.hasOwn(target,'memory')?target.memory:{};
  check(shape(memory,['ramKib','flashKib'],[]),'Invalid virtual memory configuration');
  for(const name of ['ramKib','flashKib'])if(Object.hasOwn(memory,name))check(Number.isInteger(memory[name])&&finite(memory[name],...VIRTUAL_TARGET_LIMITS[name]),'Invalid virtual '+name);
  const ramKib=Object.hasOwn(memory,'ramKib')?memory.ramKib:null,flashKib=Object.hasOwn(memory,'flashKib')?memory.flashKib:null;
  const operatingSystem=Object.hasOwn(target,'operatingSystem')?target.operatingSystem:{kind:'zephyr'};
  check(shape(operatingSystem,['kind'],['kind'])&&operatingSystem.kind==='zephyr','Only the upstream pinned Zephyr operating-system profile is admitted');
  const ecus=Object.hasOwn(target,'ecus')?target.ecus:{};
  check(shape(ecus,board.roles??[],[]),'Virtual ECU roles do not match the selected board');
  const ids=Object.values(ecus);
  check(ids.every(id=>idOK(id))&&ids.length<=VIRTUAL_TARGET_LIMITS.ecus&&new Set(ids).size===ids.length,'Invalid or duplicate virtual ECU population');
  return Object.freeze({board:target.board,bridgeProfile:board.bridgeProfile,emulatorBoard:board.emulatorBoard,processorProfile:board.processorProfile,memory:Object.freeze({ramKib,flashKib}),operatingSystem:Object.freeze({kind:operatingSystem.kind}),ecus:Object.freeze({...ecus})});
}
/** Deployment plan bound to one fixed runtime-bridge profile. Every execution
 * field stays NOT RUN: admission and launch belong to the trusted host bridge,
 * and trustedInputs names the host-owned admission arguments runtime/bridge.mjs
 * requires for the selected profile. */
export function virtualFirmwareDeploymentPlan(target) {
  const normalized=normalizeVirtualTarget(target);
  const board=VIRTUAL_BOARD_TARGETS[normalized.board];
  return Object.freeze({schema:'zarc-studio.virtual-firmware-deployment-plan/1',...normalized,trustedInputs:board.trustedInputs,execution:'NOT RUN',emulator:'NOT RUN',physicalHardware:'NOT RUN',acceptance:'NOT RUN',reuse:'Delegated to the upstream ZARC provider behind runtime/bridge.py; Studio selects and validates configuration only and never emulates, flashes or executes firmware.',scope:'Declarative deployment planning metadata; no board, emulator, physical adapter or product claim follows.'});
}
