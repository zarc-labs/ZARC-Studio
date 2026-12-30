// SPDX-License-Identifier: Apache-2.0
import {Clock} from './clock.mjs';

// Fixed-quantum educational scheduler. One quantum represents 1 logical ms.
export const DEFAULT_TASKS=Object.freeze([
  Object.freeze({id:'logging',critical:false,period:20,deadline:20,budget:4,demand:17}),
  Object.freeze({id:'control',critical:true,period:5,deadline:4,budget:1,demand:1}),
  Object.freeze({id:'sensor',critical:true,period:10,deadline:7,budget:2,demand:2})
]);
const check=(v,m)=>{if(!v)throw new TypeError(m);};
const int=(n,min,max)=>Number.isSafeInteger(n)&&n>=min&&n<=max;
export function validateSchedule(tasks){
  check(Array.isArray(tasks)&&tasks.length>0&&tasks.length<=16,'Expected 1-16 tasks');
  const ids=new Set();
  return tasks.map(t=>{
    check(t&&typeof t.id==='string'&&/^[a-z][a-z0-9-]{0,31}$/.test(t.id)&&!ids.has(t.id),'Invalid or duplicate task');
    ids.add(t.id);
    check(typeof t.critical==='boolean'&&int(t.period,1,1000)&&int(t.deadline,1,t.period)&&
      int(t.budget,1,1000)&&int(t.demand,1,1000),'Invalid task timing');
    return {id:t.id,critical:t.critical,period:t.period,deadline:t.deadline,budget:t.budget,demand:t.demand};
  });
}
export class CriticalityScheduler{
  constructor({tasks=DEFAULT_TASKS,isolation=true}={}){
    this.tasks=validateSchedule(tasks);check(typeof isolation==='boolean','Invalid isolation policy');
    this.isolation=isolation;this.clock=new Clock({stepMs:1});this.jobs=[];this.events=[];
    this.stats=Object.fromEntries(this.tasks.map(t=>[t.id,{released:0,completed:0,missed:0,contained:0,overruns:0}]));
    this.steps=0;
  }
  event(kind,job,extra={}){
    const row={timeMs:this.clock.elapsedMs,kind,task:job.task.id,job:job.id,...extra};
    this.events.push(row);return row;
  }
  expire(){
    const now=this.clock.elapsedMs;
    for(const j of this.jobs.filter(j=>j.due<=now)){
      this.stats[j.task.id].missed++;this.event('deadline-miss',j,{remaining:j.remaining});
    }
    this.jobs=this.jobs.filter(j=>j.due>now);
  }
  step(execute=()=>{}){
    check(typeof execute==='function'&&this.steps<1000,'Invalid execution or step limit reached');
    const now=this.clock.elapsedMs;
    this.expire();
    for(const task of this.tasks)if(now%task.period===0){
      const stat=this.stats[task.id],id=++stat.released;
      const j={id,task,release:now,due:now+task.deadline,used:0,remaining:task.demand,overrun:false};
      this.jobs.push(j);this.event('release',j,{due:j.due});
    }
    const ordered=[...this.jobs].sort((a,b)=>
      (this.isolation?Number(b.task.critical)-Number(a.task.critical)||a.due-b.due:0)||
      a.release-b.release||this.tasks.indexOf(a.task)-this.tasks.indexOf(b.task)||a.id-b.id);
    const j=ordered[0];
    if(j){
      execute({task:j.task.id,job:j.id,timeMs:now,releaseMs:j.release,deadlineMs:j.due});
      this.event('dispatch',j);j.used++;j.remaining--;
      if(j.used>j.task.budget&&!j.overrun){
        j.overrun=true;this.stats[j.task.id].overruns++;this.event('budget-overrun',j);
      }
      if(j.remaining===0){
        this.stats[j.task.id].completed++;this.event('complete',j,{finishMs:now+1});
        this.jobs=this.jobs.filter(x=>x!==j);
      }else if(this.isolation&&j.used>=j.task.budget){
        this.stats[j.task.id].contained++;this.event('budget-contained',j,{remaining:j.remaining});
        this.jobs=this.jobs.filter(x=>x!==j);
      }
    }
    this.clock.step();this.steps++;
    return j?.task.id??null;
  }
  report(){
    this.expire();
    return {schema:'zarc.studio.criticality/1',origin:'LOGICAL_SIMULATION',isolation:this.isolation,
      tasks:this.tasks.map(t=>({...t})),elapsedMs:this.clock.elapsedMs,
      stats:structuredClone(this.stats),pending:this.jobs.length,events:structuredClone(this.events),
      limitations:'Discrete cooperative model; no RTOS or hardware isolation qualification.'};
  }
}
export function runCriticality({tasks=DEFAULT_TASKS,isolation=true,steps=100}={}){
  check(int(steps,1,1000),'Invalid step count');
  const scheduler=new CriticalityScheduler({tasks,isolation});
  for(let i=0;i<steps;i++)scheduler.step();
  return scheduler.report();
}
