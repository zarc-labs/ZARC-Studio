// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import {Project, validate, availability, template, architectures} from './domain.mjs';

const key=(...v)=>JSON.stringify(v);
const order=(a,b)=>a<b?-1:a>b?1:0;
const sorted=(rows,id='id')=>[...rows].sort((a,b)=>order(a[id],b[id]));
const clone=x=>JSON.parse(JSON.stringify(x));
export function inspectArchitecture(snapshot){
 validate(snapshot);
 const ecus=sorted(snapshot.ecus),services=sorted(snapshot.services),em=new Map(ecus.map(e=>[e.id,e]));
 const available=availability(snapshot),sm=new Map(services.map(s=>[s.id,s]));
 const graph=new Map(ecus.filter(e=>e.enabled).map(e=>[e.id,new Set()]));
 const links=snapshot.links.map(l=>({from:l.from,to:l.to,kind:l.kind,endpointsEnabled:em.get(l.from).enabled&&em.get(l.to).enabled}))
 .sort((a,b)=>order(key(a.kind,a.from,a.to),key(b.kind,b.from,b.to)));
 for(const l of links)if(l.kind==='network'&&l.endpointsEnabled){graph.get(l.from).add(l.to);graph.get(l.to).add(l.from)}
 const networkComponents=[],componentOf=new Map();
 for(const start of graph.keys()){
  if(componentOf.has(start))continue;
  const pending=[start];componentOf.set(start,networkComponents.length);
  for(let i=0;i<pending.length;i++)for(const next of graph.get(pending[i]))if(!componentOf.has(next)){
   componentOf.set(next,networkComponents.length);pending.push(next);
  }
  networkComponents.push(pending.sort(order));
 }
 const dependencies=services.flatMap(s=>[...new Set(s.requires)].sort(order).map(id=>{
  const from=sm.get(id).ecu,to=s.ecu;
  const network=!graph.has(from)||!graph.has(to)?'endpoint-disabled':from===to?'same-host':
   componentOf.get(from)===componentOf.get(to)?'declared-path':'no-declared-path';
  return {fromService:id,toService:s.id,fromEcu:from,toEcu:to,network};
 }));
 const nodes=ecus.map(e=>{
  const hosted=services.filter(s=>s.ecu===e.id),allocated=hosted.reduce((n,s)=>n+s.cpu,0);
  return {id:e.id,name:e.name,enabled:e.enabled,xyz:[...e.xyz],declaredCpu:e.cpu,allocatedCpu:allocated,
   remainingCpu:e.cpu-allocated,declaredCost:e.cost,capabilities:[...e.capabilities].sort(order),services:hosted.map(s=>s.id)};
 });
 // Stable grid layout avoids overlap for coincident physical positions; metre positions remain separate.
 const columns=Math.max(1,Math.min(4,Math.ceil(Math.sqrt(nodes.length))));
 return {schema:1,scope:'declared-virtual-topology',architecture:snapshot.architecture,kind:snapshot.kind,
  ecus:nodes,services:services.map(s=>({...clone(s),requires:[...s.requires].sort(order),available:available[s.id]})),
  links,networkComponents,dependencies,layout:{width:columns*240,height:Math.max(1,Math.ceil(nodes.length/columns))*100,
   nodes:nodes.map((e,i)=>({id:e.id,x:(i%columns)*240+120,y:Math.floor(i/columns)*100+50}))},
  warnings:[...dependencies.filter(d=>d.network==='no-declared-path'||d.network==='endpoint-disabled').map(d=>({
   code:d.network==='no-declared-path'?'NO_DECLARED_NETWORK_PATH':'DISABLED_ENDPOINT',fromService:d.fromService,toService:d.toService
  })),...duplicateDeclarations(links).map(d=>({code:'DUPLICATE_DECLARED_LINK',from:d.from,to:d.to,kind:d.kind}))]};
}
// Legacy configurations may carry repeated link declarations; the comparison
// preserves their multiplicity, so the validator surfaces each repeated edge
// once instead of passing it silently.
function duplicateDeclarations(links){
 const seen=new Set(),repeated=[];
 for(const l of links){const k=key(l.kind,l.from,l.to);if(seen.has(k))repeated.push(l);else seen.add(k);}
 return repeated;
}
// Read-only component projection of the validated architecture inspection.
// Network and electrical edges are undirected declarations; software edges
// retain prerequisite -> dependent direction and actual declared host/path.
export function componentDependencyView(report,ecuId){
 const component=report.ecus.find(e=>e.id===ecuId);
 if(!component)return {component:null,network:[],electrical:[],software:[]};
 const attached=report.links.filter(l=>l.from===ecuId||l.to===ecuId);
 const software=report.dependencies.filter(d=>d.fromEcu===ecuId||d.toEcu===ecuId);
 return {component:{id:component.id,name:component.name,enabled:component.enabled},
  network:attached.filter(l=>l.kind==='network').map(l=>({...l})),
  electrical:attached.filter(l=>l.kind==='power').map(l=>({...l})),
  software:software.map(d=>({...d}))};
}
export function filterDeclaredLinks(links,layer){
 if(!['all','network','power'].includes(layer))throw Error('Unknown declared connection layer');
 return links.filter(l=>layer==='all'||l.kind===layer);
}

function diff(oldRows,newRows,id){
 const a=new Map(oldRows.map(v=>[id(v),v])),b=new Map(newRows.map(v=>[id(v),v]));
 return {added:[...b.keys()].filter(k=>!a.has(k)).sort(order),removed:[...a.keys()].filter(k=>!b.has(k)).sort(order),
  changed:[...a.keys()].filter(k=>b.has(k)&&JSON.stringify(a.get(k))!==JSON.stringify(b.get(k))).sort(order)};
}
function numberedLinks(rows){
 const counts=new Map();
 return rows.map(l=>{const k=key(l.kind,l.from,l.to),n=counts.get(k)??0;counts.set(k,n+1);return {...l,key:key(l.kind,l.from,l.to,n)}});
}
// Shared comparison for validated reports; callers retain their public report projections.
export function compareArchitectureReports(a,b){
 const oldServices=new Map(a.services.map(s=>[s.id,s])),newServices=new Map(b.services.map(s=>[s.id,s]));
 return {schema:1,scope:a.scope,kind:{before:a.kind,after:b.kind},architecture:{before:a.architecture,after:b.architecture},
  ecus:diff(a.ecus,b.ecus,v=>v.id),services:diff(a.services,b.services,v=>v.id),
  links:diff(numberedLinks(a.links),numberedLinks(b.links),v=>v.key),
  newlyUnavailable:a.services.filter(s=>s.available&&newServices.get(s.id)?.available===false).map(s=>s.id),
  newlyAvailable:b.services.filter(s=>s.available&&oldServices.get(s.id)?.available===false).map(s=>s.id),
  warningsBefore:a.warnings,warningsAfter:b.warnings};
}
export function compareArchitecture(before,after){
 return compareArchitectureReports(inspectArchitecture(before),inspectArchitecture(after));
}
export function editConnection(project,{action,from,to,kind='network'}){
 if(!(project instanceof Project)||!['add','remove'].includes(action)||!['network','power'].includes(kind))throw Error('Invalid virtual link edit');
 project.edit(p=>{
  const at=p.links.findIndex(l=>l.kind===kind&&((l.from===from&&l.to===to)||(l.from===to&&l.to===from)));
  if(action==='add'){if(at>=0)throw Error('Duplicate declared link');p.links.push({from,to,kind})}
  else {if(at<0)throw Error('Unknown declared link');p.links.splice(at,1)}
 });
 return inspectArchitecture(project.snapshot());
}
export function buildVariantMatrix(kind){
 return architectures.map(architecture=>{
  const a=inspectArchitecture(template(kind,architecture));
  return {architecture,ecus:a.ecus.length,services:a.services.length,networkLinks:a.links.filter(l=>l.kind==='network').length,
   declaredCpu:a.ecus.reduce((n,e)=>n+e.declaredCpu,0),allocatedCpu:a.ecus.reduce((n,e)=>n+e.allocatedCpu,0),
   illustrativeCost:a.ecus.reduce((n,e)=>n+e.declaredCost,0)};
 });
}
export function hardwareInspection(model){
 if(model?.metadata?.sourceKind!=='simulated'||!Array.isArray(model.hardwareSamples)||!Array.isArray(model.peripheralSamples))throw Error('Only synthetic reference observations are admitted');
 const rows=[...model.hardwareSamples,...model.peripheralSamples].map(s=>({id:s.id,source:s.source,unit:s.unit,
  value:s.quality==='valid'?s.value:null,quality:s.quality,sourceKind:'simulated',timestampMs:s.timestampMs}));
 return {scope:'synthetic-behavioural',timestampMs:model.vehicle.timeMs,components:Object.entries(model.hardware.availability).map(([id,status])=>({id,status})),
  connections:[...Object.entries(model.hardware.connections).map(([id,status])=>({id,status,kind:'fixture'})),...Object.entries(model.peripherals.connections).map(([id,status])=>({id,status,kind:'peripheral'}))],signals:rows,
  limitations:[...model.metadata.limitations]};
}

/* Export the exact declared logical topology consumed by the upstream portable
   core builder. It is not a conversion to ECU-specific firmware or wiring. */
function topologyExport(snapshot,sourceRevision,distributed){
 validate(snapshot);
 if(typeof sourceRevision!=='string'||!/^[a-f0-9]{40}$/.test(sourceRevision))throw Error('Exact lowercase ZARC commit required');
 if(snapshot.ecus.length<1||snapshot.services.length<1||(!distributed&&snapshot.services.length>8))throw Error('Portable core supports 1–8 logical services; distributed profile supports 1–256 total');
 if(distributed&&snapshot.ecus.some(e=>snapshot.services.filter(s=>s.ecu===e.id).length>8))throw Error('An individual ECU exceeds the eight-service runtime limit');
 const keys=new Set();
 const links=snapshot.links.map(l=>{
  const [from,to]=[l.from,l.to].sort(order),key=JSON.stringify([l.kind,from,to]);
  if(keys.has(key))throw Error('Duplicate declared link');
  keys.add(key);return {from,to,kind:l.kind};
 }).sort((a,b)=>order(key(a.kind,a.from,a.to),key(b.kind,b.from,b.to)));
 return {schema:'zarc.studio-portable-topology/1',source_commit:sourceRevision,architecture:snapshot.architecture,kind:snapshot.kind,
  nodes:sorted(snapshot.ecus).map(e=>({id:e.id,enabled:e.enabled})),
  services:sorted(snapshot.services).map(s=>({id:s.id,ecu:s.ecu,requires:[...new Set(s.requires)].sort(order)})),links};
}

export const portableTopology=(snapshot,sourceRevision)=>topologyExport(snapshot,sourceRevision,false);
export const distributedTopology=(snapshot,sourceRevision)=>topologyExport(snapshot,sourceRevision,true);

// Declared configuration comparison; no physical wiring, power or price evidence.
// Missing assumptions remain null, including when a configured count is zero.
export function architectureTradeoff(snapshot,assumptions={}){
 validate(snapshot);
 const keys=['routeMultiplier','wireCostPerM','enabledEcuWatts','durationHours'];
 if(!assumptions||typeof assumptions!=='object'||Array.isArray(assumptions)||Object.keys(assumptions).some(k=>!keys.includes(k)))throw Error('Unknown comparison assumption');
 const limits={routeMultiplier:[1,100],wireCostPerM:[0,1e8],enabledEcuWatts:[0,1e5],durationHours:[0,1e5]};
 const a={};for(const k of keys){const v=Object.hasOwn(assumptions,k)?assumptions[k]:null;const [lo,hi]=limits[k];if(v!==null&&(typeof v!=='number'||!Number.isFinite(v)||v<lo||v>hi))throw Error('Invalid comparison assumption: '+k);a[k]=v;}
 const ecus=sorted(snapshot.ecus),em=new Map(ecus.map(e=>[e.id,e])),enabled=ecus.filter(e=>e.enabled);
 const routes=snapshot.links.map(l=>{const from=em.get(l.from),to=em.get(l.to);return {kind:l.kind,from:l.from,to:l.to,anchorM:Math.hypot(...from.xyz.map((x,i)=>x-to.xyz[i]))};});
 const sum=(rows,fn)=>rows.reduce((n,x)=>n+fn(x),0);
 const anchorNetworkM=sum(routes.filter(r=>r.kind==='network'),r=>r.anchorM),anchorPowerM=sum(routes.filter(r=>r.kind==='power'),r=>r.anchorM);
 const estimatedWireM=a.routeMultiplier===null?null:(anchorNetworkM+anchorPowerM)*a.routeMultiplier;
 const wireCost=estimatedWireM===null||a.wireCostPerM===null?null:estimatedWireM*a.wireCostPerM;
 const ecuCost=sum(ecus,e=>e.cost),enabledPowerW=a.enabledEcuWatts===null?null:enabled.length*a.enabledEcuWatts;
 const energyKWh=enabledPowerW===null||a.durationHours===null?null:enabledPowerW*a.durationHours/1000;
 return {schema:'zarc-studio.architecture-tradeoff/1',scope:'DECLARED_CONFIGURATION_AND_EXPLICIT_ASSUMPTIONS',name:snapshot.name,kind:snapshot.kind,architecture:snapshot.architecture,
  assumptions:a,bom:ecus.map(e=>({id:e.id,name:e.name,enabled:e.enabled,quantity:1,declaredCost:e.cost})),
  configuredEcus:ecus.length,enabledEcus:enabled.length,services:snapshot.services.length,networkLinks:routes.filter(r=>r.kind==='network').length,powerLinks:routes.filter(r=>r.kind==='power').length,
  declaredCpu:sum(ecus,e=>e.cpu),allocatedCpu:sum(snapshot.services,s=>s.cpu),enabledCpu:sum(enabled,e=>e.cpu),
  anchorNetworkM,anchorPowerM,estimatedWireM,ecuCost,wireCost,totalIllustrativeCost:wireCost===null?null:ecuCost+wireCost,enabledPowerW,energyKWh,
  limitations:['ECU BOM is a configured inventory, not a procurement BOM.','CPU values are declared budget units, not throughput or utilization.','Anchor distances are straight-line reference positions, not routed cable or verified CAD. Each declared link counts separately.','Wire cost uses the same unspecified illustrative cost units as declared ECU cost; no currency or market price is inferred.','Energy is a constant assumed load for enabled ECUs only; no vehicle energy, thermal behavior or physical measurement is claimed.']};
}
export function compareArchitectureTradeoffs(current,assumptions={}){
 return [architectureTradeoff(current,assumptions),...architectures.map(kind=>architectureTradeoff(template(current.kind,kind),assumptions))];
}

// Read-only semantic comparison of the active architecture and five admitted
// templates. These are configuration differences, never measured behavior.
export function referenceArchitectureReview(current){
 const baseline=inspectArchitecture(current);
 return architectures.map(architecture=>{
  const reference=inspectArchitecture(template(current.kind,architecture));
  const change=compareArchitectureReports(baseline,reference);
  return {architecture,ecus:reference.ecus.length,networkLinks:reference.links.filter(l=>l.kind==='network').length,powerLinks:reference.links.filter(l=>l.kind==='power').length,
   sameHostDependencies:reference.dependencies.filter(d=>d.network==='same-host').length,
   crossHostDependencies:reference.dependencies.filter(d=>d.fromEcu!==d.toEcu).length,
   unreachableDependencies:reference.warnings.length,
   placementChanges:reference.services.filter(s=>baseline.services.find(v=>v.id===s.id)?.ecu!==s.ecu).map(s=>s.id),
   comparison:change,reference};
 });
}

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
