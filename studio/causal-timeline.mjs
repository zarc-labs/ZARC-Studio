// SPDX-License-Identifier: Apache-2.0
// Causal inspection for the synthetic mission log. Correlations without an
// explicit transport identity are candidates and never proof of causation.
const check=(v,m)=>{if(!v)throw new TypeError(m);};
const clone=x=>JSON.parse(JSON.stringify(x));
const key=r=>JSON.stringify([r.bus,r.source,r.destination,r.signal,r.value]);

export function buildCausalTimeline(mission,{limit=500}={}){
  check(Number.isSafeInteger(limit)&&limit>0&&limit<=5000,'INVALID_TIMELINE_LIMIT');
  check(Array.isArray(mission.commands)&&Array.isArray(mission.lab?.log),'INVALID_MISSION');
  const log=mission.lab.log,commands=mission.events.filter(e=>e.kind==='command');
  const pending=new Map(),rows=[];
  // Configuring an assembly resets the vehicle log while retaining commands.
  let ci=Math.max(0,commands.findLastIndex(e=>e.type==='configure'));
  // Command events are appended after execution. Their logSequence marks
  // the inclusive end of the command's emitted vehicle events.
  for(const entry of log){
    while(ci<commands.length&&commands[ci].logSequence<entry.seq)ci++;
    const position=ci<commands.length?ci+1:null;
    const row={id:'vehicle:'+entry.seq,timeMs:entry.timeMs,position,kind:entry.kind,
      event:clone(entry),links:[]};
    if(entry.kind==='frame'){
      const k=key(entry);
      if(entry.action==='SEND'){
        const queue=pending.get(k)??[];
        queue.push(row.id);if(queue.length>100)queue.shift();pending.set(k,queue);
      }else if(['RECEIVE','DROP'].includes(entry.action)){
        const queue=pending.get(k);
        if(queue?.length){
          row.links.push({id:queue.shift(),basis:'candidate-message-match'});
          if(!queue.length)pending.delete(k);
        }
      }
    }
    if(position!==null)row.links.push({id:'command:'+position,basis:'command-log-interval'});
    rows.push(row);
  }
  commands.forEach((e,i)=>rows.push({id:'command:'+(i+1),timeMs:e.timeMs,
    position:i+1,kind:'command',event:clone(e),links:[]}));
  // Vehicle sequences and command positions are different namespaces.
  rows.sort((a,b)=>(a.position??0)-(b.position??0)||(a.kind==='command'?1:0)-(b.kind==='command'?1:0)||(a.event.seq??0)-(b.event.seq??0));
  const selected=rows.slice(-limit);
  return {schema:'zarc.studio.causal-timeline/1',origin:'SYNTHETIC_BEHAVIOURAL',
    droppedVehicleEvents:mission.lab.dropped??0,omitted:rows.length-selected.length,
    rows:selected};
}

export function inspectCausalChain(timeline,id,{maxDepth=12}={}){
  check(Number.isSafeInteger(maxDepth)&&maxDepth>=0&&maxDepth<=50,'INVALID_CAUSAL_DEPTH');
  const byId=new Map(timeline.rows.map(r=>[r.id,r])),visited=new Set(),chain=[];
  function visit(current,depth,basis){
    if(visited.has(current))return;
    visited.add(current);
    const row=byId.get(current);
    if(!row){chain.push({id:current,basis,status:'OUTSIDE_RETENTION'});return;}
    chain.push({id:current,basis,status:'OBSERVED',row:clone(row)});
    if(depth<maxDepth)for(const link of row.links)visit(link.id,depth+1,link.basis);
  }
  visit(id,0,'selected');
  return chain;
}

export class TimelineBookmarks{
  constructor(){this.items=[];}
  add(position,label){
    check(Number.isSafeInteger(position)&&position>=0,'INVALID_POSITION');
    check(typeof label==='string'&&label.trim().length>0&&label.length<=80,'INVALID_BOOKMARK');
    check(this.items.length<100,'BOOKMARK_LIMIT_REACHED');
    const item={position,label:label.trim()};this.items.push(item);return clone(item);
  }
  remove(index){check(Number.isSafeInteger(index)&&index>=0&&index<this.items.length,'INVALID_BOOKMARK');this.items.splice(index,1);}
  list(){return clone(this.items);}
}

export function compareMissionPositions(mission,left,right){
  for(const p of [left,right])check(Number.isSafeInteger(p)&&p>=0&&p<=mission.commands.length,'INVALID_POSITION');
  const a=mission.replay(left).view(),b=mission.replay(right).view();
  const fields=['mode','speed','throttle','faults','disconnectedDevices','ecus'];
  const differences=fields.filter(k=>JSON.stringify(a.vehicle[k])!==JSON.stringify(b.vehicle[k]))
    .map(k=>({field:k,before:a.vehicle[k],after:b.vehicle[k]}));
  for(const k of ['slots','ipc','road'])if(JSON.stringify(a[k])!==JSON.stringify(b[k]))
    differences.push({field:k,before:a[k],after:b[k]});
  return {origin:'SYNTHETIC_BEHAVIOURAL',left,right,differences};
}
