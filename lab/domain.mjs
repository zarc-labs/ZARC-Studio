function createLabDomain(){
 const cp=x=>JSON.parse(JSON.stringify(x));
 const fail=m=>{throw new Error(m)};
 const finite=(v,min,max)=>typeof v==="number"&&Number.isFinite(v)&&v>=min&&v<=max;
 const ident=x=>typeof x==="string"&&/^[a-zA-Z0-9][a-zA-Z0-9._/-]{0,95}$/.test(x);
 const label=x=>typeof x==="string"&&x.length>0&&x.length<=100;
 const unique=(list,key)=>new Set(list.map(x=>x[key])).size===list.length;
 const roles=["Explorer","Student","Engineer","Developer","OEM","Executive"];
 const architectures=["distributed","domain","zonal","centralized","hybrid"];
 const types={EV:{mass:1850,drag:.29,traction:4.1},ICE:{mass:1450,drag:.34,traction:3.2},Hybrid:{mass:1700,drag:.31,traction:3.6},Commercial:{mass:5500,drag:.55,traction:1.9}};
 const defs=[["motion","Motion coordinator","speed","m/s",2],["drive","Virtual traction","acceleration","m/s²",3],["steer","Virtual steering","steering","ratio",2],["brake","Virtual braking","brake","ratio",2],["energy","Energy model","energy","kWh",1],["pose","Position model","position","m",1]];
 const ecu=(id,name,x,z,cpu=12)=>({id,name,xyz:[x,.6,z],cpu,cost:120,enabled:true,capabilities:["simulation"]});
 function template(kind="EV",architecture="zonal"){
  if(!Object.hasOwn(types,kind)||!architectures.includes(architecture))fail("Unsupported vehicle or architecture");
  const groups={distributed:[0,1,2,3,4,5],domain:[0,1,0,1,2,0],zonal:[0,1,2,2,0,0],centralized:[0,0,0,0,0,0],hybrid:[0,1,2,1,0,0]}[architecture];
  const count=Math.max(...groups)+1;
  const ecus=Array.from({length:count},(_,i)=>ecu("ecu-"+i,architecture+" controller "+(i+1),count===1?0:-1.6+i*3.2/(count-1),i%2?.6:-.6,20));
  return {version:1,name:kind+" virtual reference",kind,architecture,parameters:cp(types[kind]),ecus,services:defs.map(([id,name,signal,unit,cpu],i)=>({id,name,signal,unit,cpu,ecu:ecus[groups[i]].id,version:"1.0.0",requires:i===0?[]:["motion"]})),links:ecus.slice(1).map(x=>({from:ecus[0].id,to:x.id,kind:"network"})),packages:[]};
 }
 function validate(p){
  if(!p||p.version!==1||!label(p.name)||!Object.hasOwn(types,p.kind)||!architectures.includes(p.architecture)||!p.parameters||!finite(p.parameters.mass,100,50000)||!finite(p.parameters.drag,0,2)||!finite(p.parameters.traction,0,15))fail("Invalid project");
  for(const [key,limit] of [["ecus",128],["services",256],["links",512],["packages",32]])if(!Array.isArray(p[key])||p[key].length>limit)fail("Invalid "+key);
  if(!unique(p.ecus,"id")||!unique(p.services,"id")||!unique(p.services,"signal")||!unique(p.packages,"id"))fail("Duplicate identity");
  for(const e of p.ecus)if(!ident(e.id)||!label(e.name)||!Array.isArray(e.xyz)||e.xyz.length!==3||!e.xyz.every(v=>finite(v,-20,20))||!finite(e.cpu,0,10000)||!finite(e.cost,0,1e8)||typeof e.enabled!=="boolean"||!Array.isArray(e.capabilities)||!e.capabilities.every(ident))fail("Invalid ECU");
  const em=new Map(p.ecus.map(e=>[e.id,e])),sm=new Map(p.services.map(s=>[s.id,s])),load=new Map();
  for(const s of p.services){
   if(!ident(s.id)||!label(s.name)||!ident(s.signal)||!label(s.unit)||!finite(s.cpu,0,10000)||!label(s.version)||!Array.isArray(s.requires)||s.requires.some(d=>!sm.has(d)||d===s.id)||!em.has(s.ecu))fail("Invalid service");
   const e=em.get(s.ecu);if(!e.capabilities.includes("simulation"))fail("Incompatible service host");load.set(e.id,(load.get(e.id)||0)+s.cpu);
  }
  for(const e of p.ecus)if((load.get(e.id)||0)>e.cpu)fail("CPU budget exceeded");
  const visiting=new Set(),visited=new Set();function visit(id){if(visiting.has(id))fail("Dependency cycle");if(visited.has(id))return;visiting.add(id);for(const d of sm.get(id).requires)visit(d);visiting.delete(id);visited.add(id)}for(const s of p.services)visit(s.id);
  for(const l of p.links)if(!em.has(l.from)||!em.has(l.to)||l.from===l.to||!["network","power"].includes(l.kind))fail("Invalid link");
  for(const m of p.packages)validatePackage(m);
  return true;
 }
 function validatePackage(m){
  const semver=/^\d+\.\d+\.\d+$/,dns=/^[a-z][a-z0-9-]*(\.[a-z][a-z0-9-]*)+$/;
  if(!m||m.apiVersion!==1||typeof m.id!=="string"||!dns.test(m.id)||typeof m.version!=="string"||!semver.test(m.version)||!Array.isArray(m.permissions)||m.permissions.length||!Array.isArray(m.dependencies)||m.dependencies.length||!Array.isArray(m.capabilities)||m.capabilities.length!==1||m.capabilities[0]!=="signal-definitions"||!Array.isArray(m.signals)||m.signals.length>128||!unique(m.signals,"id"))fail("Invalid declarative package; executable capabilities not admitted");
  if(Object.keys(m).some(k=>!["apiVersion","id","version","permissions","dependencies","capabilities","signals","protocol","license","ecuTypes"].includes(k)))fail("Unsupported package field");
  if(m.protocol!==undefined&&!label(m.protocol))fail("Invalid protocol metadata");
  if(m.license!==undefined&&!label(m.license))fail("Invalid license metadata");
  for(const s of m.signals)if(!ident(s.id)||!label(s.unit)||!Number.isSafeInteger(s.schemaVersion)||s.schemaVersion<1||s.type!=="number")fail("Invalid signal definition");
  if(m.ecuTypes!==undefined&&(!Array.isArray(m.ecuTypes)||m.ecuTypes.length>32||!unique(m.ecuTypes,"id")||m.ecuTypes.some(e=>!ident(e.id)||!label(e.name)||!finite(e.cpu,0,10000)||!finite(e.cost,0,1e8))))fail("Invalid ECU type");
  return true;
 }
 function availability(p){const em=new Map(p.ecus.map(e=>[e.id,e])),sm=new Map(p.services.map(s=>[s.id,s])),memo=new Map();const ok=id=>{if(memo.has(id))return memo.get(id);const s=sm.get(id),v=!!em.get(s.ecu).enabled&&s.requires.every(ok);memo.set(id,v);return v};return Object.fromEntries(p.services.map(s=>[s.id,ok(s.id)]))}

 // Declared topology inspection is independent of the simulator's service-availability
 // calculation. A network edge is a declaration, not measured connectivity or timing.
 function inspectArchitecture(p){
  validate(p);
  const byId=(a,b)=>a.id<b.id?-1:a.id>b.id?1:0;
  const ecus=[...p.ecus].sort(byId),services=[...p.services].sort(byId);
  const em=new Map(ecus.map(e=>[e.id,e])),available=availability(p);
  const adjacency=new Map(ecus.filter(e=>e.enabled).map(e=>[e.id,new Set()]));
  const links=p.links.map(l=>({from:l.from,to:l.to,kind:l.kind,
   endpointsEnabled:em.get(l.from).enabled&&em.get(l.to).enabled}))
   .sort((a,b)=>{const x=JSON.stringify([a.kind,a.from,a.to]),y=JSON.stringify([b.kind,b.from,b.to]);return x<y?-1:x>y?1:0});
  for(const l of links)if(l.kind==="network"&&l.endpointsEnabled){
   adjacency.get(l.from).add(l.to);adjacency.get(l.to).add(l.from);
  }
  const components=[],componentOf=new Map();
  for(const id of adjacency.keys()){
   if(componentOf.has(id))continue;
   const pending=[id],members=[];componentOf.set(id,components.length);
   for(let i=0;i<pending.length;i++){
    const current=pending[i];members.push(current);
    for(const next of adjacency.get(current))if(!componentOf.has(next)){
     componentOf.set(next,components.length);pending.push(next);
    }
   }
   components.push(members.sort());
  }
  const sm=new Map(services.map(s=>[s.id,s]));
  const dependencies=services.flatMap(s=>[...new Set(s.requires)].sort().map(id=>{
   const dependency=sm.get(id),from=dependency.ecu,to=s.ecu;
   const network=from===to?"same-host":!adjacency.has(from)||!adjacency.has(to)?"endpoint-disabled":
    componentOf.get(from)===componentOf.get(to)?"declared-path":"no-declared-path";
   return {fromService:id,toService:s.id,fromEcu:from,toEcu:to,network};
  }));
  return {
   schema:1,scope:"declared-virtual-topology",architecture:p.architecture,kind:p.kind,
   ecus:ecus.map(e=>{
    const hosted=services.filter(s=>s.ecu===e.id),allocated=hosted.reduce((sum,s)=>sum+s.cpu,0);
    return {id:e.id,name:e.name,enabled:e.enabled,xyz:[...e.xyz],declaredCpu:e.cpu,
     allocatedCpu:allocated,remainingCpu:e.cpu-allocated,declaredCost:e.cost,
     capabilities:[...e.capabilities].sort(),services:hosted.map(s=>s.id)};
   }),
   services:services.map(s=>({id:s.id,name:s.name,ecu:s.ecu,signal:s.signal,unit:s.unit,
    cpu:s.cpu,version:s.version,requires:[...s.requires].sort(),available:available[s.id]})),
   links,networkComponents:components,dependencies,
   warnings:dependencies.filter(d=>d.network==="no-declared-path").map(d=>({
    code:"NO_DECLARED_NETWORK_PATH",fromService:d.fromService,toService:d.toService
   }))
  };
 }
 function compareArchitecture(before,after){
  const a=inspectArchitecture(before),b=inspectArchitecture(after);
  function diff(oldRows,newRows,key){
   const oldMap=new Map(oldRows.map(v=>[key(v),v])),newMap=new Map(newRows.map(v=>[key(v),v]));
   return {added:[...newMap.keys()].filter(k=>!oldMap.has(k)).sort(),
    removed:[...oldMap.keys()].filter(k=>!newMap.has(k)).sort(),
    changed:[...oldMap.keys()].filter(k=>newMap.has(k)&&JSON.stringify(oldMap.get(k))!==JSON.stringify(newMap.get(k))).sort()};
  }
  // Existing projects may contain repeated link declarations. Preserve multiplicity
  // by including the occurrence index in comparison identities.
  function indexedLinks(rows){
   const count=new Map();return rows.map(l=>{
    const identity=JSON.stringify([l.kind,l.from,l.to]),n=count.get(identity)??0;
    count.set(identity,n+1);return {...l,key:JSON.stringify([l.kind,l.from,l.to,n])};
   });
  }
  return {schema:1,scope:a.scope,
   architecture:{before:a.architecture,after:b.architecture},
   kind:{before:a.kind,after:b.kind},
   ecus:diff(a.ecus,b.ecus,v=>v.id),services:diff(a.services,b.services,v=>v.id),
   links:diff(indexedLinks(a.links),indexedLinks(b.links),v=>v.key),
   newlyUnavailable:a.services.filter(s=>s.available&&b.services.some(n=>n.id===s.id&&!n.available)).map(s=>s.id),
   newlyAvailable:b.services.filter(s=>s.available&&a.services.some(n=>n.id===s.id&&!n.available)).map(s=>s.id),
   warningsBefore:a.warnings,warningsAfter:b.warnings};
 }
 class Project{
  #p;#undo=[];#redo=[];
  constructor(p=template()){validate(p);this.#p=cp(p)}
  snapshot(){return cp(this.#p)}
  #transaction(next){validate(next);this.#undo.push(this.#p);if(this.#undo.length>64)this.#undo.shift();this.#p=cp(next);this.#redo=[];}
  edit(fn){const next=this.snapshot();fn(next);this.#transaction(next)}
  load(p){this.#transaction(p)}
  undo(){if(!this.#undo.length)return false;this.#redo.push(this.#p);this.#p=this.#undo.pop();return true}
  redo(){if(!this.#redo.length)return false;this.#undo.push(this.#p);this.#p=this.#redo.pop();return true}
  preview(id){const p=this.snapshot(),e=p.ecus.find(x=>x.id===id);if(!e||!e.enabled)fail("ECU absent");const before=availability(p);e.enabled=false;const after=availability(p);return {ecu:id,services:p.services.filter(s=>before[s.id]&&!after[s.id]).map(s=>s.id),signals:p.services.filter(s=>before[s.id]&&!after[s.id]).map(s=>s.signal)}}
  remove(id){const preview=this.preview(id);this.edit(p=>{p.ecus.find(x=>x.id===id).enabled=false});return preview}
  restore(id){this.edit(p=>{const e=p.ecus.find(x=>x.id===id);if(!e)fail("Unknown ECU");e.enabled=true})}
  add(e){this.edit(p=>p.ecus.push(cp(e)))}
  reposition(id,xyz){this.edit(p=>{const e=p.ecus.find(x=>x.id===id);if(!e)fail("Unknown ECU");e.xyz=xyz})}
  assign(service,host){this.edit(p=>{const e=p.ecus.find(x=>x.id===host&&x.enabled),s=p.services.find(x=>x.id===service);if(!e||!s)fail("Unavailable target or unknown service");s.ecu=host})}
  updateService(id,version){this.edit(p=>{const s=p.services.find(x=>x.id===id);if(!s)fail("Unknown service");s.version=version})}
  install(m){validatePackage(m);this.edit(p=>p.packages.push(cp(m)))}
  uninstall(id){this.edit(p=>{p.packages=p.packages.filter(m=>m.id!==id)})}
  architectureReport(){return inspectArchitecture(this.snapshot())}
  compareArchitecture(other){return compareArchitecture(this.snapshot(),other)}
  connect(from,to,kind="network"){this.edit(p=>{if(p.links.some(l=>l.from===from&&l.to===to&&l.kind===kind))fail("Duplicate link");p.links.push({from,to,kind})})}
  disconnect(from,to,kind="network"){this.edit(p=>{const index=p.links.findIndex(l=>l.from===from&&l.to===to&&l.kind===kind);if(index<0)fail("Unknown link");p.links.splice(index,1)})}
  compare(){const p=this.#p,active=p.ecus.filter(e=>e.enabled);return {activeECUs:active.length,configuredECUs:p.ecus.length,declaredCpu:active.reduce((a,e)=>a+e.cpu,0),estimatedCost:active.reduce((a,e)=>a+e.cost,0),declaredLinks:p.links.length,unavailableServices:Object.values(availability(p)).filter(x=>!x).length}}
 }
 class ReferenceProvider{
  constructor(){this.fidelity="educational longitudinal + kinematic yaw";this.reset()}
  reset(){this.state={timeMs:0,speed:0,acceleration:0,steering:0,brake:0,position:0,heading:0,energy:0};return cp(this.state)}
  step(p,input){
   const {throttle,brake,steering,friction=1}=input;
   if(!finite(throttle,0,1)||!finite(brake,0,1)||!finite(steering,-1,1)||!finite(friction,.1,1))fail("Invalid simulation input");
   const a=availability(p),s=this.state,dt=.1,t=a.drive?throttle:0,b=a.brake?brake:0,turn=a.steer?steering:0;
   const acceleration=t*p.parameters.traction*friction-b*7*friction-.008*p.parameters.drag*s.speed*s.speed-0.1*(s.speed>0);
   const speed=Math.max(0,Math.min(90,s.speed+acceleration*dt));
   this.state={timeMs:s.timeMs+100,speed,acceleration:(speed-s.speed)/dt,steering:turn,brake:b,position:s.position+speed*dt,heading:s.heading+turn*speed*.006,energy:s.energy+Math.max(0,t*speed*p.parameters.mass*.001)*dt/3600};
   return cp(this.state)
  }
 }
 function samples(p,state){const a=availability(p);return p.services.map(s=>({id:s.signal,source:s.ecu,unit:s.unit,timestampMs:state.timeMs,clockDomain:"simulation",sourceKind:"simulated",quality:a[s.id]?"valid":"unavailable",value:a[s.id]?state[s.signal]??null:null})).map(s=>s.value===null?{...s,quality:"unavailable"}:s)}
 class Recorder{
  constructor(limit=1200){if(!Number.isSafeInteger(limit)||limit<1||limit>10000)fail("Invalid capacity");this.limit=limit;this.frames=[];this.dropped=0}
  add(frame){if(!Array.isArray(frame)||frame.length>256||frame.some(s=>!ident(s.id)||!ident(s.source)||!label(s.unit)||!finite(s.timestampMs,0,Number.MAX_SAFE_INTEGER)||!label(s.clockDomain)||!["simulated","recorded"].includes(s.sourceKind)||!["valid","invalid","stale","unavailable"].includes(s.quality)||(s.quality==="valid"?!Number.isFinite(s.value):s.value!==null)))fail("Invalid frame");if(this.frames.length===this.limit){this.frames.shift();this.dropped++}this.frames.push(cp(frame))}
  export(){return {version:1,frames:cp(this.frames),dropped:this.dropped}}
  static import(record){if(!record||record.version!==1||!Array.isArray(record.frames)||record.frames.length>10000||!Number.isSafeInteger(record.dropped)||record.dropped<0)fail("Invalid recording");const r=new Recorder(Math.max(1,record.frames.length));for(const frame of record.frames)r.add(frame);r.dropped=record.dropped;return r}
  at(index){return cp(this.frames[index]??[])}
 }
 function scenario(project,inputs,provider=new ReferenceProvider()){const p=project.snapshot();if(!Array.isArray(inputs)||inputs.length>10000)fail("Invalid scenario");provider.reset();const r=new Recorder(Math.max(1,inputs.length));for(const input of inputs)r.add(samples(p,provider.step(p,input)));return {record:r.export(),final:cp(provider.state),provider:provider.fidelity}}
 return {Project,ReferenceProvider,Recorder,template,validate,validatePackage,availability,samples,scenario,roles,architectures,types,ecu,inspectArchitecture,compareArchitecture}
}
export const {Project,ReferenceProvider,Recorder,template,validate,validatePackage,availability,samples,scenario,roles,architectures,types,ecu,inspectArchitecture,compareArchitecture}=createLabDomain();
