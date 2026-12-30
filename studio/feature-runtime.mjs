// SPDX-License-Identifier: Apache-2.0
import {configureBoard,executeBoard} from './mission-board.mjs';
export const FEATURE_CATALOG=Object.freeze({
  'cabin-comfort':{version:'1.0.0',dependencies:[],ecu:'body',cpu:12,memory:8,
    devices:['temperature','fan'],program:'climate',bindings:{temperature:'temperature',fan:'fan'},output:'fan'},
  'welcome-lighting':{version:'1.0.0',dependencies:[],ecu:'body',cpu:8,memory:4,
    devices:['switch','lamp'],program:'lighting',bindings:{switch:'switch',lamp:'lamp'},output:'lamp'},
  'comfort-package':{version:'1.0.0',dependencies:['cabin-comfort','welcome-lighting'],
    ecu:'body',cpu:2,memory:2,devices:[],program:null,output:null}
});
const clone=x=>structuredClone(x);
const check=(v,m)=>{if(!v)throw Error(m);};
const natural=n=>Number.isSafeInteger(n)&&n>=0;
export function validateCatalog(catalog){
  check(catalog&&typeof catalog==='object'&&!Array.isArray(catalog)&&Object.keys(catalog).length<=64,'INVALID_CATALOG');
  const visited=new Set(),visiting=new Set();
  function visit(id){
    check(typeof id==='string'&&Object.hasOwn(catalog,id),'UNKNOWN_FEATURE: '+id);
    check(!visiting.has(id),'DEPENDENCY_CYCLE: '+id);
    if(visited.has(id))return;
    const f=catalog[id];
    check(f&&typeof f.version==='string'&&/^\d+\.\d+\.\d+$/.test(f.version)&&
      f.ecu==='body'&&natural(f.cpu)&&natural(f.memory)&&Array.isArray(f.dependencies)&&
      Array.isArray(f.devices)&&f.devices.every(d=>typeof d==='string')&&
      (f.program===null&&f.output===null||f.program==='climate'&&f.output==='fan'||
       f.program==='lighting'&&f.output==='lamp'),'INVALID_FEATURE: '+id);
    visiting.add(id);for(const d of f.dependencies)visit(d);visiting.delete(id);visited.add(id);
  }
  for(const id of Object.keys(catalog))visit(id);
  return true;
}
export class FeatureRuntime{
  constructor(mission,{catalog=FEATURE_CATALOG,budget={cpu:30,memory:24}}={}){
    validateCatalog(catalog);check(natural(budget.cpu)&&natural(budget.memory),'INVALID_BUDGET');
    this.mission=mission;this.catalog=clone(catalog);this.budget=clone(budget);
    this.active=new Map();this.events=[];this.sequence=0;this.targets=new Map();
  }
  record(kind,data){this.events.push({sequence:++this.sequence,timeMs:this.mission.lab.time,kind,...clone(data)});
    if(this.events.length>10000)this.events.shift();}
  plan(id){
    const order=[],seen=new Set(this.active.keys());
    const visit=k=>{check(Object.hasOwn(this.catalog,k),'UNKNOWN_FEATURE: '+k);if(seen.has(k))return;
      seen.add(k);for(const d of this.catalog[k].dependencies)visit(d);order.push(k);};
    visit(id);
    const ids=[...this.active.keys(),...order],used=ids.reduce((a,k)=>({
      cpu:a.cpu+this.catalog[k].cpu,memory:a.memory+this.catalog[k].memory}),{cpu:0,memory:0});
    check(used.cpu<=this.budget.cpu&&used.memory<=this.budget.memory,'RESOURCE_BUDGET_EXCEEDED');
    const lab=this.mission.lab;
    check(lab.mode==='RUNNING'||lab.mode==='PARKED','START_VEHICLE_FIRST');
    check(!this.mission.board,'BOARD_OUTPUTS_ALREADY_OWNED');
    const outputs=new Set();
    for(const k of ids){
      const f=this.catalog[k];
      check(lab.assembly?.nodes.some(n=>n.id===f.ecu),'ECU_NOT_INSTALLED: '+f.ecu);
      check(f.devices.every(d=>lab.assembly.devices.includes(d)),'DEVICE_NOT_INSTALLED: '+k);
      check(!f.devices.some(d=>lab.disconnectedDevices.has(d)),'DEVICE_UNAVAILABLE: '+k);
      if(f.output){check(!outputs.has(f.output),'OUTPUT_CONFLICT: '+f.output);outputs.add(f.output);}
    }
    return {order,used};
  }
  activate(id){
    let plan;
    try{plan=this.plan(id);}catch(e){this.record('rejected',{id,reason:e.message});throw e;}
    const lab=this.mission.lab,previous=new Map(this.active),outputs=clone(lab.boardOutputs);
    try{
      for(const k of plan.order){
        const f=this.catalog[k],board=this.makeBoard(k);
        this.active.set(k,board);this.record('activated',{id:k,version:f.version});
      }
      this.step();return this.view();
    }catch(e){this.active=previous;lab.boardOutputs=outputs;this.record('activation-rolled-back',{id,reason:e.message});throw e;}
  }
  makeBoard(id){
    const f=this.catalog[id];
    if(!f.program)return null;
    if(f.program==='climate'&&this.targets.has(id)){
      const target=this.targets.get(id);
      return configureBoard('virtual-body',f.bindings,'configurable',
        {input:'temperature',output:'fan',gain:0.1,offset:-target/10});
    }
    return configureBoard('virtual-body',f.bindings,f.program);
  }
  configure(id,{targetTemperature}={}){
    check(Object.hasOwn(this.catalog,id)&&this.catalog[id].program==='climate','FEATURE_NOT_CONFIGURABLE');
    check(Number.isFinite(targetTemperature)&&targetTemperature>=16&&targetTemperature<=30,'INVALID_TARGET_TEMPERATURE');
    const previous=this.targets.get(id),board=this.active.get(id);
    this.targets.set(id,targetTemperature);
    try{
      if(this.active.has(id)){this.active.set(id,this.makeBoard(id));this.step();}
      this.record('configured',{id,targetTemperature});return this.view();
    }catch(e){
      if(previous===undefined)this.targets.delete(id);else this.targets.set(id,previous);
      if(this.active.has(id))this.active.set(id,board);
      this.record('configuration-failed',{id,reason:e.message});throw e;
    }
  }
  step(){
    const lab=this.mission.lab;
    check(!this.mission.board,'BOARD_OUTPUTS_ALREADY_OWNED');
    check(lab.mode==='RUNNING'||lab.mode==='PARKED','START_VEHICLE_FIRST');
    const next=new Map(),outputs={...lab.boardOutputs};
    try{
      for(const [id,board] of this.active){
        const f=this.catalog[id];
        check(lab.assembly?.nodes.some(n=>n.id===f.ecu)&&f.devices.every(d=>lab.assembly.devices.includes(d)&&!lab.disconnectedDevices.has(d)),
          'DEPENDENCY_UNAVAILABLE: '+id);
        check(lab.ecus[f.ecu]?.state==='ACTIVE','ECU_UNAVAILABLE: '+f.ecu);
        if(board){
          const inputs={temperature:lab.deviceInputs.temperature??22,switch:lab.deviceInputs.switch??1};
          const result=executeBoard(board,inputs);
          check(Number.isFinite(result.output)&&result.output>=0&&result.output<=1,'INVALID_OUTPUT: '+id);
          outputs[f.output]=result.output;next.set(id,result);
        }else next.set(id,null);
      }
    }catch(e){
      this.record('health-failed',{reason:e.message});
      const released=Object.fromEntries([...this.active.keys()].filter(id=>this.catalog[id].output)
        .map(id=>[this.catalog[id].output,null]));
      this.mission.command('feature-outputs',{outputs:released});
      const removed=[...this.active.keys()];this.active.clear();this.record('recovered-to-disabled',{removed});throw e;
    }
    const owned=Object.fromEntries([...next.keys()].filter(k=>this.catalog[k].output)
      .map(k=>[this.catalog[k].output,outputs[this.catalog[k].output]]));
    this.mission.command('feature-outputs',{outputs:owned});this.active=next;this.mission.command('tick');
    if(this.active.size)this.record('health-checked',{outputs:Object.fromEntries([...this.active.keys()].filter(k=>this.catalog[k].output)
      .map(k=>[this.catalog[k].output,outputs[this.catalog[k].output]]))});
    return this.view();
  }
  disable(id){
    check(Object.hasOwn(this.catalog,id),'UNKNOWN_FEATURE: '+id);
    const removed=new Set([id]);let changed=true;
    while(changed){changed=false;for(const k of this.active.keys())if(!removed.has(k)&&
      this.catalog[k].dependencies.some(d=>removed.has(d))){removed.add(k);changed=true;}}
    for(const k of removed)if(this.active.has(k)){
      this.active.delete(k);
    }
    this.mission.command('feature-outputs',{outputs:Object.fromEntries([...removed]
      .filter(k=>this.catalog[k].output).map(k=>[this.catalog[k].output,null]))});
    this.record('disabled',{removed:[...removed]});return this.view();
  }
  clear(){
    for(const id of [...this.active.keys()])if(this.active.has(id))this.disable(id);
  }
  view(){return {origin:'BEHAVIOURAL_SIMULATION',active:[...this.active.keys()],budget:clone(this.budget),
    targetTemperatures:Object.fromEntries(this.targets),
    used:[...this.active.keys()].reduce((a,k)=>({cpu:a.cpu+this.catalog[k].cpu,memory:a.memory+this.catalog[k].memory}),{cpu:0,memory:0}),
    outputs:clone(this.mission.lab.boardOutputs),events:clone(this.events.slice(-40))};}
  export(){return {schema:'zarc.studio.feature-activation/1',catalog:clone(this.catalog),...this.view(),events:clone(this.events)};}
}

