import {CODES, expect} from '../../core/errors.mjs';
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
export function initialHardware(seed) {
  check(Number.isSafeInteger(seed)&&finite(seed,0,0xffffffff),'Invalid seed');
  const signals = Object.fromEntries(Object.entries({gpioInput:[0,'flag'],buttonInput:[0,'flag'],gpioOutput:[0,'flag'],adc:[0,'count'],dac:[0,'count'],analogInput:[0,'V'],analogOutput:[0,'V'],pwm:[0,'basis-point'],timer:[0,'ms'],counter:[0,'count'],relay:[0,'flag'],lamp:[0,'flag'],motor:[0,'rpm'],fan:[0,'rpm'],batterySoc:[.8,'ratio'],supplyVoltage:[12.6,'V'],current:[0,'A'],speedSensor:[0,'m/s'],temperatureSensor:[20,'°C'],voltageSensor:[12.6,'V']}).map(([id,[v,u]])=>[id,sig(v,u)]));
  return {tick:0,rng:seed,faults:[],soc:.8,temperature:20,motorRpm:0,fanRpm:0,counter:0,timer:0,lastButton:0,signals,availability:Object.fromEntries(COMPONENTS.map(id=>[id,'available'])),connections:Object.fromEntries(CONNECTIONS.map(c=>[c.id,'available']))};
}
/** Compute one isolated fixed-step fixture tick, using prior speed for sensor feedback.
 * No circuit solving, scheduler timing, network emulation or validated physics.
 */
export function hardwareTick(previous,input,previousSpeed,dtMs) {
  const tick = previous.tick+1, dt = dtMs/1000;
  const faults = new Map(previous.faults.filter(f=>f.until>=tick).map(f=>[f.target,f]));
  for (const f of input.faults) faults.set(f.target,{target:f.target,kind:f.kind,until:tick+f.durationTicks-1});
  const off = id => faults.get(id)?.kind === 'shutdown';
  const linked = id => faults.get(id)?.kind !== 'interruption';
  const battery = !off('battery') && previous.soc>0;
  const powered = battery && !off('supply') && !off('power-ecu') && input.powerEnabled===1;
  const body = powered && !off('body-ecu'), drive = powered && !off('drive-ecu');
  const sensor = powered && !off('sensor-ecu');
  const available = Object.fromEntries(COMPONENTS.map(id=>[id,!off(id)&&powered?'available':'unavailable']));
  available.battery = battery?'available':'unavailable';
  for(const id of ['relay','lamp','fan']) if(!body) available[id]='unavailable';
  if(!drive) available.motor='unavailable';
  for(const id of sensorIds) if(!sensor) available[id]='unavailable';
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
