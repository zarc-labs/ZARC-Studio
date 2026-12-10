// Independent synthetic domain; no hardware or network interface.
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
export class Registry {
  #signals=new Map(); #packages=new Set();
  install(m){
    if(!exact(m,['apiVersion','id','version','permissions','dependencies','capabilities','signals'])||m.apiVersion!==1||typeof m.id!=='string'||!/^[a-z][a-z0-9-]*(\.[a-z][a-z0-9-]*)+$/.test(m.id)||typeof m.version!=='string'||!/^\d+\.\d+\.\d+$/.test(m.version)||!Array.isArray(m.permissions)||m.permissions.length||!Array.isArray(m.dependencies)||m.dependencies.length||!Array.isArray(m.capabilities)||m.capabilities.length!==1||m.capabilities[0]!=='signal-definitions'||!Array.isArray(m.signals)||m.signals.length>1000)throw Error('Unsupported declarative package');
    const packageId=`${m.id}@${m.version}`; if(this.#packages.has(packageId))throw Error('Already installed');
    const pending=new Map();
    for(const s of m.signals){
      if(!exact(s,['id','type','unit','schemaVersion'])||typeof s.id!=='string'||!/^[a-zA-Z0-9_-]+$/.test(s.id)||s.type!=='number'||typeof s.unit!=='string'||s.unit.length<1||s.unit.length>32||!Number.isSafeInteger(s.schemaVersion)||s.schemaVersion<1)throw Error('Invalid signal definition');
      const key=`${m.id}/v${s.schemaVersion}/${s.id}`; if(pending.has(key)||this.#signals.has(key))throw Error('Duplicate signal identity'); pending.set(key,Object.freeze({...s,key,packageId}));
    }
    this.#packages.add(packageId);for(const [k,v] of pending)this.#signals.set(k,v);
  }
  list(){return [...this.#signals.values()];}
  uninstall(packageId){if(!this.#packages.delete(packageId))return false;for(const [k,v] of this.#signals)if(v.packageId===packageId)this.#signals.delete(k);return true;}
}
const BASE=Object.freeze([{id:'central',label:'Central computer',xyz:[0,0.65,0],services:['Vehicle coordinator'],signals:['speed','heading']},{id:'front',label:'Front zone',xyz:[-1.45,0.55,0],services:['Front virtual sensors'],signals:['steering']},{id:'rear',label:'Rear zone',xyz:[1.45,0.55,0],services:['Rear virtual sensors'],signals:['brake']},{id:'drive',label:'Drive ECU',xyz:[-0.8,0.25,0.55],services:['Virtual traction'],signals:['acceleration']}]);
export class Vehicle {
 #components=structuredClone(BASE); #missing=new Set(); #state={timeMs:0,speed:0,heading:0,position:0,acceleration:0,steering:0,brake:0};
 components(){return this.#components.map(c=>({...structuredClone(c),available:!this.#missing.has(c.id)}));}
 previewRemoval(id){const c=this.#components.find(c=>c.id===id);if(!c||this.#missing.has(id))throw Error('Unknown or absent ECU');return {id,services:[...c.services],signals:[...c.signals],warning:'Virtual configuration only; no safety or migration inference.'};}
 remove(id){const preview=this.previewRemoval(id);this.#missing.add(id);return preview;}
 restore(id){return this.#missing.delete(id);}
 reset(){this.#state={timeMs:0,speed:0,heading:0,position:0,acceleration:0,steering:0,brake:0};this.#missing.clear();}
 step(input={throttle:0,brake:0,steering:0}){const {throttle,brake,steering}=input;if(![throttle,brake,steering].every(Number.isFinite)||throttle<0||throttle>1||brake<0||brake>1||Math.abs(steering)>1)throw Error('Invalid simulation input');const s=this.#state;const effectiveThrottle=this.#missing.has('drive')?0:throttle;const effectiveBrake=this.#missing.has('rear')?0:brake;const effectiveSteering=this.#missing.has('front')?0:steering;const a=3*effectiveThrottle-6*effectiveBrake-0.02*s.speed;const speed=Math.max(0,s.speed+a*0.1);this.#state={timeMs:s.timeMs+100,speed,heading:s.heading+effectiveSteering*speed*0.005,position:s.position+speed*0.1,acceleration:(speed-s.speed)/0.1,steering:effectiveSteering,brake:effectiveBrake};return this.samples();}
 samples(){return this.#components.flatMap(c=>c.signals.map(id=>({id,source:c.id,timestampMs:this.#state.timeMs,clockDomain:'simulation',sourceKind:'simulated',quality:this.#missing.has(c.id)?'unavailable':'valid',value:this.#missing.has(c.id)?null:this.#state[id]})));}
 snapshot(){return structuredClone(this.#state);}
}
