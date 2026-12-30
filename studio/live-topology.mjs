// SPDX-License-Identifier: Apache-2.0
// Read-only projections of already admitted workbench state. No native claims
// are inferred from a simulation, a log message, or a connected directory.
const LIMIT=1000;
const finite=Number.isFinite;
const recent=(t,now,maxAge)=>Number.isSafeInteger(t)&&t<=now+1000&&now-t<=maxAge;
const text=x=>typeof x==='string'?x.slice(0,160):'';
export function projectTopology({vehicle,events=[],network=null,mixed=null,mixedFresh=false,
  networkFresh=false,replay=false,now=Date.now(),maxAgeMs=3000}={}){
  if(!vehicle||!Array.isArray(vehicle.ecus))throw new TypeError('Vehicle snapshot required');
  if(!Number.isSafeInteger(maxAgeMs)||maxAgeMs<0)throw new TypeError('Invalid freshness window');
  const nodes=vehicle.ecus.map(e=>({id:text(e.id),state:text(e.state),supplier:text(e.vendor),
    origin:replay?'MODEL_REPLAY':'SIMULATION',powerW:finite(e.power)?e.power:null}));
  const ids=new Set(nodes.map(n=>n.id)), edges=new Map();
  for(const r of events.slice(-LIMIT)){
    if(r.kind!=='frame'||r.action!=='RECEIVE'||!ids.has(r.source)||!ids.has(r.destination)||
      !Number.isSafeInteger(r.timeMs)||r.timeMs>vehicle.timeMs)continue;
    const key=JSON.stringify([r.source,r.destination,r.bus,r.signal]);
    edges.set(key,{source:r.source,destination:r.destination,bus:text(r.bus),signal:text(r.signal),
      value:finite(r.value)?r.value:null,timeMs:r.timeMs,sequence:r.seq??null,
      origin:replay?'MODEL_REPLAY':'SIMULATION',fresh:vehicle.timeMs-r.timeMs<=maxAgeMs});
  }
  const observations=[];
  // Network logs describe a virtual host-process network. Source events are
  // kept distinct from vehicle model nodes even when their role names match.
  for(const r of (network?.rows??[]).slice(-LIMIT)){
    if(!['lifecycle','signal','forward','transport-send','ipc-receive','control'].includes(r.event))continue;
    observations.push({source:text(r.source),event:text(r.event),bus:text(r.bus),signal:text(r.signal),
      timeMs:r.receivedMs,sequence:r.sequence,origin:'VIRTUAL_HOST_PROCESS',sessionId:text(network.sessionId),
      fresh:!replay&&networkFresh&&recent(r.receivedMs,now,maxAgeMs)});
  }
  for(const r of (mixed?.rows??[]).slice(-LIMIT)){
    let detail={};try{detail=JSON.parse(r.message);}catch{}
    observations.push({source:text(r.source),event:text(detail?.event)||'log',bus:'',signal:'',
      timeMs:r.receivedMs,sequence:r.sequence,origin:'COLLECTED_LOG',sessionId:text(mixed.sessionId),
      fresh:!replay&&mixedFresh&&recent(r.receivedMs,now,maxAgeMs)});
  }
  return {nodes,edges:[...edges.values()],observations,mode:text(vehicle.mode),
    timeMs:vehicle.timeMs,replay,dropped:vehicle.dropped??0};
}

export function mountLiveTopology(host,{onSelect=()=>{}}={}){
  const doc=host.ownerDocument;
  const make=(tag,value='')=>{const n=doc.createElement(tag);n.textContent=value;return n;};
  const panel=make('details'),title=make('summary','Live topology and signal provenance');
  const scope=make('p','Vehicle paths are simulated or replayed. Collected logs and virtual host processes are shown separately.');
  const label=make('label','Inspect vehicle ECU '),select=make('select'),status=make('p'),nodes=make('ul');
  status.setAttribute('role','status');label.append(select);
  const table=make('table'),caption=make('caption','Latest received modeled signals'),thead=make('thead'),head=make('tr'),body=make('tbody');
  for(const name of ['Source','Destination','Bus','Signal','Value','Age','Origin']){
    const th=make('th',name);th.scope='col';head.append(th);
  }
  thead.append(head);table.append(caption,thead,body);
  const observed=make('table'),oc=make('caption','Collected observations (separate sessions)'),oh=make('thead'),hr=make('tr'),ob=make('tbody');
  for(const name of ['Source','Event','Session','Sequence','Freshness','Origin']){
    const th=make('th',name);th.scope='col';hr.append(th);
  }
  oh.append(hr);observed.append(oc,oh,ob);
  let selected='all',lastKey='',model=null;
  function rows(target,values){
    const fragment=doc.createDocumentFragment();
    for(const cells of values){
      const tr=make('tr');for(const v of cells)tr.append(make('td',String(v??'—')));fragment.append(tr);
    }
    target.replaceChildren(fragment);
  }
  function paint(){
    if(!model||!panel.open)return;
    const key=model.nodes.map(n=>n.id).join('|');
    if(key!==lastKey){
      lastKey=key;select.replaceChildren();
      for(const id of ['all',...model.nodes.map(n=>n.id)]){
        const o=make('option',id==='all'?'All ECUs':id);o.value=id;select.append(o);
      }
      if(!['all',...model.nodes.map(n=>n.id)].includes(selected))selected='all';
      select.value=selected;
    }
    status.textContent=model.mode+' · '+model.timeMs+' ms · '+(model.replay?'Model replay':'Simulation')+
      ' · '+model.dropped+' modeled events evicted';
    nodes.replaceChildren(...model.nodes.map(n=>make('li',n.id+' · '+n.state+' · '+n.supplier+' · '+n.origin)));
    rows(body,model.edges.filter(e=>selected==='all'||e.source===selected||e.destination===selected)
      .map(e=>[e.source,e.destination,e.bus,e.signal,e.value,(model.timeMs-e.timeMs)+' ms'+(e.fresh?'':' · stale'),e.origin]));
    rows(ob,model.observations.slice(-50).reverse().map(o=>[o.source,o.event,o.sessionId,o.sequence,o.fresh?'Fresh':'Historical or unavailable',o.origin]));
  }
  select.onchange=()=>{selected=select.value;onSelect(selected);paint();};panel.ontoggle=paint;
  panel.append(title,scope,label,status,nodes,table,observed);host.append(panel);
  return {update(input){model=projectTopology(input);paint();},select(id){
    if(id==='all'||model?.nodes.some(n=>n.id===id)){selected=id;select.value=id;paint();}
  },element:panel};
}
