// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import {validateNestedDock,dockGroups} from './nested-docking.mjs';
/* Local presentation calculations. No physical measurement, runtime authority or external services. */
export function rankSearch(entries,query,limit=60){
 if(!Array.isArray(entries)||typeof query!=='string'||!Number.isSafeInteger(limit)||limit<1||limit>200)throw Error('Invalid search');
 const words=query.trim().toLowerCase().split(/\s+/).filter(Boolean);
 return entries.map((entry,index)=>{const label=String(entry.label).toLowerCase(),body=(label+' '+String(entry.detail??'')).toLowerCase();if(!words.every(w=>body.includes(w)))return null;const score=words.reduce((sum,w)=>sum+(label===w?8:label.startsWith(w)?5:label.includes(w)?3:1),0);return {entry,index,score};}).filter(Boolean).sort((a,b)=>b.score-a.score||a.index-b.index).slice(0,limit).map(x=>x.entry);
}
export function declaredResources(project){
 if(!Array.isArray(project?.ecus)||!Array.isArray(project?.services))throw Error('Invalid declared configuration');
 const allocated=new Map();for(const service of project.services){if(!Number.isFinite(service.cpu)||service.cpu<0)throw Error('Invalid declared service budget');allocated.set(service.ecu,(allocated.get(service.ecu)??0)+service.cpu);}
 return project.ecus.map(e=>{if(!Number.isFinite(e.cpu)||e.cpu<0)throw Error('Invalid declared ECU budget');const used=allocated.get(e.id)??0;return {id:e.id,name:e.name,enabled:e.enabled,budget:e.cpu,allocated:used,remaining:e.cpu-used,ratio:e.cpu>0?used/e.cpu:null,classification:'DECLARED_CONFIGURATION_NOT_RUNTIME_UTILIZATION'};});
}
export function anchorSeparation(project,left,right){
 const a=project?.ecus?.find(e=>e.id===left),b=project?.ecus?.find(e=>e.id===right);
 if(!a||!b||!Array.isArray(a.xyz)||!Array.isArray(b.xyz)||a.xyz.length!==3||b.xyz.length!==3||![...a.xyz,...b.xyz].every(Number.isFinite))throw Error('Select two valid engineering anchors');
 const delta=b.xyz.map((v,i)=>v-a.xyz[i]);return {from:a.id,to:b.id,delta,distance:Math.hypot(...delta),unit:'m',classification:'ILLUSTRATIVE_CONFIGURED_ANCHOR_DISTANCE'};
}
const finitePoint=p=>Number.isFinite(p?.time)&&Number.isFinite(p?.value);
// Keep each bucket's first, last and extrema. If a bucket contains a gap, do not draw an invented line across it.
export function boundedPlot(points,maxPoints=1000){
 if(!Array.isArray(points)||!Number.isSafeInteger(maxPoints)||maxPoints<8||maxPoints>16000)throw Error('Invalid plot budget');
 let lo=Infinity,hi=-Infinity,start=Infinity,end=-Infinity,count=0;
 const downsample=points.length>maxPoints,span=downsample?Math.ceil(points.length/Math.max(1,Math.floor(maxPoints/4))):Math.max(1,points.length),out=downsample?[]:points.slice();
 for(let i=0;i<points.length;i+=span){
  let first=-1,last=-1,min=-1,max=-1,gap=false;const stop=Math.min(points.length,i+span);
  for(let j=i;j<stop;j++){
   const p=points[j],time=p?.time,value=p?.value;
   if(Number.isFinite(time)){start=Math.min(start,time);end=Math.max(end,time);}
   if(!Number.isFinite(time)||!Number.isFinite(value)){gap=true;continue;}
   lo=Math.min(lo,value);hi=Math.max(hi,value);count++;
   if(!downsample)continue;
   if(first<0)first=j;last=j;
   if(min<0||value<points[min].value)min=j;if(max<0||value>points[max].value)max=j;
  }
  if(!downsample)continue;
  if(gap){out.push({time:points[i]?.time??null,value:null});continue;}
  if(first>=0){
   out.push(points[first]);const left=Math.min(min,max),right=Math.max(min,max);
   if(left>first&&left<last)out.push(points[left]);if(right>left&&right>first&&right<last)out.push(points[right]);
   if(last>first)out.push(points[last]);
  }
 }
 return {points:out,lo:count?lo:null,hi:count?hi:null,start:Number.isFinite(start)?start:null,end:Number.isFinite(end)?end:null,validCount:count,originalCount:points.length};
}
export function histogram(points,bins=16){
 if(!Number.isSafeInteger(bins)||bins<1||bins>64||!Array.isArray(points))throw Error('Invalid histogram request');
 let min=Infinity,max=-Infinity,count=0;for(const p of points)if(finitePoint(p)){min=Math.min(min,p.value);max=Math.max(max,p.value);count++;}
 if(!count)return {count:0,bins:[]};if(max===min)return {count,bins:[{lower:min,upper:max,count}]};
 // Interpolate finite bin boundaries without overflowing a full signed span or
 // dividing by an underflowed step. Half-open bins; the final bin includes max.
 const span=max-min,edge=i=>{if(i===0)return min;if(i===bins)return max;const t=i/bins;return Number.isFinite(span)?min+span*t:min*(1-t)+max*t;};
 const edges=Array.from({length:bins+1},(_,i)=>edge(i));
 const rows=Array.from({length:bins},(_,i)=>({lower:edges[i],upper:edges[i+1],count:0}));
 for(const p of points)if(finitePoint(p)){let left=0,right=bins-1;while(left<right){const mid=left+Math.floor((right-left)/2);if(p.value<edges[mid+1])right=mid;else left=mid+1;}rows[left].count++;}
 return {count,bins:rows};
}
export function validateViewpoint(v){
 const finite=(n,min,max)=>typeof n==='number'&&Number.isFinite(n)&&n>=min&&n<=max;
 if(!v||!finite(v.alpha,-10000,10000)||!finite(v.beta,.04,Math.PI-.04)||!finite(v.radius,1.2,24)||!Array.isArray(v.target)||v.target.length!==3||!v.target.every(n=>finite(n,-100,100))||!['perspective','orthographic'].includes(v.projection))throw Error('Invalid viewpoint');
 return {alpha:v.alpha,beta:v.beta,radius:v.radius,target:v.target.slice(),projection:v.projection};
}

const stimulusRanges={throttle:[0,1],brake:[0,1],steering:[-1,1],friction:[.1,1],switch:[0,1],button:[0,1],analogV:[0,5],pwm:[0,10000],charge:[0,1],ambientC:[-40,85],powerEnabled:[0,1]};
export function expandScenario(segments){
 if(!Array.isArray(segments)||segments.length<1||segments.length>64)throw Error('Use 1–64 scenario segments');
 let total=0;const out=[];
 for(const segment of segments){if(!segment||typeof segment!=='object'||Array.isArray(segment)||!Number.isSafeInteger(segment.steps)||segment.steps<1||segment.steps>2000)throw Error('Each segment requires 1–2000 steps');total+=segment.steps;if(total>2000)throw Error('Scenario exceeds 2000 logical steps');const input={};
 for(const [key,value] of Object.entries(segment)){if(key==='steps')continue;const range=stimulusRanges[key];if(!Object.hasOwn(stimulusRanges,key)||typeof value!=='number'||!Number.isFinite(value)||value<range[0]||value>range[1]||(['switch','button','powerEnabled','pwm'].includes(key)&&!Number.isInteger(value)))throw Error('Invalid bounded scenario stimulus: '+key);input[key]=value;}
 for(let i=0;i<segment.steps;i++)out.push({...input});}
 return out;
}

const layoutPages=['vehicle','architecture','hardware','software','simulation','measurement','diagnostics','requirements','verification','project','assistant'];
export function validateLayout(value){
 const bounded=(v,min,max)=>Number.isInteger(v)&&v>=min&&v<=max;
 if(!value||value.version!==1||!Array.isArray(value.tabs)||value.tabs.length<1||value.tabs.length>layoutPages.length||new Set(value.tabs).size!==value.tabs.length||!value.tabs.every(p=>layoutPages.includes(p))||!value.tabs.includes(value.page)||(value.secondary!==null&&(!value.tabs.includes(value.secondary)||value.secondary===value.page))||!bounded(value.explorer,160,340)||!bounded(value.inspector,200,380)||!bounded(value.monitorHeight,100,360)||!['standard','reverse'].includes(value.arrangement)||!value.panels||!['explorer','inspector','monitor'].every(k=>typeof value.panels[k]==='boolean'))throw Error('Invalid Studio layout');
 let nested;if(Object.hasOwn(value,'nested')){nested=validateNestedDock(value.nested);const groups=dockGroups(nested.windows[0].root),tabs=groups.flatMap(g=>g.tabs);if(value.secondary!==null||tabs.length!==value.tabs.length||tabs.some((id,i)=>value.tabs[i]!==id)||!groups.some(g=>g.active===value.page))throw Error('Invalid nested layout binding');}
 const direction=value.splitDirection??'horizontal',ratio=value.splitRatio??50;if(!['horizontal','vertical'].includes(direction)||!bounded(ratio,30,70))throw Error('Invalid split layout');return {version:1,page:value.page,secondary:value.secondary,tabs:value.tabs.slice(),splitDirection:direction,splitRatio:ratio,explorer:value.explorer,inspector:value.inspector,monitorHeight:value.monitorHeight,arrangement:value.arrangement,panels:{explorer:value.panels.explorer,inspector:value.panels.inspector,monitor:value.panels.monitor},...(nested?{nested}:{})};
}

/* Actual declared project data only. No observation or hardware-health inference. */
export function overlayRows(project,available){
 const resources=declaredResources(project),counts=new Map();
 for(const row of resources)if(row.id===row.id&&!counts.has(row.id))counts.set(row.id,{services:0,available:0,unavailable:0,powerLinks:0});
 for(const s of project.services){const c=counts.get(s.ecu);if(c){c.services++;if(available[s.id]===true)c.available++;else c.unavailable++;}}
 for(const l of project.links){if(l.kind!=='power')continue;const from=counts.get(l.from),to=counts.get(l.to);if(from)from.powerLinks++;if(to&&to!==from)to.powerLinks++;}
 return resources.map(row=>({...row,...(counts.get(row.id)??{services:0,available:0,unavailable:0,powerLinks:0})}));
}

// Accessible views of retained data use bounded pages rather than silently truncating samples.
export function accessibleSamplePage(points,index=0,size=200){
 if(!Array.isArray(points)||!Number.isSafeInteger(index)||!Number.isSafeInteger(size)||size<1||size>200)throw Error('Invalid sample page');
 const count=points.length,last=Math.max(0,Math.ceil(count/size)-1),page=Math.max(0,Math.min(index,last)),start=page*size,end=Math.min(count,start+size);
 return {page,start,end,count,hasPrevious:page>0,hasNext:page<last,rows:points.slice(start,end)};
}
export function accessibleCamera(values,projection){
 if(!Array.isArray(values)||values.length!==6||values.some(v=>typeof v!=='number'||!Number.isFinite(v)))throw Error('Enter six finite camera values');
 const [alpha,beta,radius,x,y,z]=values;
 if(beta<.05||beta>Math.PI-.05)throw Error('Elevation must be between 0.05 and pi minus 0.05 radians');
 return validateViewpoint({alpha,beta,radius,target:[x,y,z],projection});
}

// Build once per immutable retained signal snapshot. Equal timestamps remain in
// original observation order; both endpoints are inclusive.
export function createRetainedRangeIndex(points){
 if(!Array.isArray(points)||points.length>10000)throw Error('Invalid retained signal series');
 const snapshot=points.slice(),times=[];let previous=-1;
 for(const p of snapshot){const t=p?.timestamp?.timeMs;if(!Number.isSafeInteger(t)||t<0||t<previous)throw Error('Invalid retained signal timestamp order');times.push(t);previous=t;}
 function bound(value,upper){let lo=0,hi=times.length;while(lo<hi){const mid=lo+Math.floor((hi-lo)/2);if(times[mid]<value||(upper&&times[mid]===value))lo=mid+1;else hi=mid;}return lo;}
 return function within(range){if(!Array.isArray(range)||range.length!==2||!range.every(Number.isFinite)||range[0]>range[1])throw Error('Invalid retained time window');return snapshot.slice(bound(range[0],false),bound(range[1],true));};
}

// Local display coordinates only. The exact retained samples and clock remain
// unchanged. Scale signed extremes before subtraction if their span overflows.
export function createPlotAxis(min,max){
 if(!Number.isFinite(min)||!Number.isFinite(max)||min>max)throw Error('Invalid plot axis');
 const span=max-min,scale=Number.isFinite(span)?1:Math.max(Math.abs(min),Math.abs(max));
 const lower=min/scale,upper=max/scale,denominator=upper-lower;
 return value=>{
  if(!Number.isFinite(value)||value<min||value>max)return null;
  if(min===max)return .5;
  if(value===min)return 0;if(value===max)return 1;
  return Math.max(0,Math.min(1,(value/scale-lower)/denominator));
 };
}
export function projectPlotSegments(points,timeAxis,valueAxis){
 if(!Array.isArray(points)||typeof timeAxis!=='function'||typeof valueAxis!=='function')throw Error('Invalid plot projection');
 const segments=[];let segment=null;
 for(const point of points){
  const x=timeAxis(point?.time),y=valueAxis(point?.value);
  if(x===null||y===null){segment=null;continue;}
  if(!segment){segment=[];segments.push(segment);}
  segment.push({x,y});
 }
 return segments;
}

// Bounded presentation cache for an immutable recording. A new recording
// identity invalidates every entry, even when signal keys are identical.
// Immutable recording display cache. Cursor movement does not invalidate retained data.
/* Statistics over the selected retained numeric window; no interpolation or time weighting. */
export function windowNumericStatistics(retained){
 if(!Array.isArray(retained)||retained.length>10000)throw Error('Invalid retained numeric window');
 const qualityCounts={valid:0,invalid:0,stale:0,missing:0,unavailable:0,disconnected:0,unknown:0,unverified:0},values=[];
 for(const point of retained){
  if(!point||!Object.hasOwn(qualityCounts,point.quality))throw Error('Unknown retained sample quality');
  qualityCounts[point.quality]++;
  if(point.quality==='valid'){
   if(typeof point.value!=='number'||!Number.isFinite(point.value))throw Error('Valid numeric sample must be finite');
   values.push(point.value);
  }
 }
 let min=null,max=null,mean=null,rms=null,populationStdDev=null;
 if(values.length){
  min=Math.min(...values);max=Math.max(...values);
  const scale=Math.max(Math.abs(min),Math.abs(max));
  if(scale===0){mean=0;rms=0;populationStdDev=0;}
  else{
   const normalized=values.map(v=>v/scale);
   const average=Math.max(-1,Math.min(1,normalized.reduce((sum,v)=>sum+v,0)/values.length));
   mean=average*scale;
   rms=Math.sqrt(Math.min(1,normalized.reduce((sum,v)=>sum+v*v,0)/values.length))*scale;
   populationStdDev=Math.sqrt(Math.min(1,normalized.reduce((sum,v)=>sum+(v-average)**2,0)/values.length))*scale;
  }
 }
 return Object.freeze({method:'unweighted valid retained observations; population standard deviation',qualityCounts:Object.freeze(qualityCounts),retainedSamples:retained.length,validSamples:values.length,min,max,mean,rms,populationStdDev});
}

export function createRetainedPlotWindow(within){
 if(typeof within!=='function')throw Error('Retained range function required');
 let key=null,current=null;
 return range=>{
  if(!Array.isArray(range)||range.length!==2||!range.every(Number.isFinite)||range[0]>range[1])throw Error('Invalid retained time window');
  if(key&&range[0]===key[0]&&range[1]===key[1])return current;
  const retained=within(range),points=retained.map(p=>({time:p.timestamp.timeMs,value:p.quality==='valid'&&typeof p.value==='number'?p.value:null}));
  let summary=null,distribution=null,statistics=null,budget=null,prepared=null;
  current=Object.freeze({retained,points,plot(maxPoints=1000){if(maxPoints===1000)return summary??=boundedPlot(points);if(maxPoints!==budget){prepared=boundedPlot(points,maxPoints);budget=maxPoints;}return prepared;},histogram(){return distribution??=histogram(points);},statistics(){return statistics??=windowNumericStatistics(retained);}});
  key=range.slice();return current;
 };
}
export function createRetainedSeriesCache(load,capacity=2){
 if(typeof load!=='function'||!Number.isSafeInteger(capacity)||capacity<1||capacity>8)throw Error('Invalid retained series cache');
 let recording=null;const entries=new Map();
 function clear(){recording=null;entries.clear();}
 function get(next,key){
  if(!next||typeof next!=='object'||typeof key!=='string'||!key)throw Error('Invalid retained series selection');
  if(recording!==next){clear();recording=next;}
  if(entries.has(key)){const hit=entries.get(key);entries.delete(key);entries.set(key,hit);return hit;}
  const series=load(next,key),within=createRetainedRangeIndex(series.points),entry={...series,within,plotWindow:createRetainedPlotWindow(within)};
  if(entries.size>=capacity)entries.delete(entries.keys().next().value);
  entries.set(key,entry);return entry;
 }
 return Object.freeze({get,clear});
}

/** A presentation-only latch: the producer, recording and authorization state never change.
 * A scope invalidation always removes the old snapshot, including when paused.
 */
export function createPresentationLatch(clone=globalThis.structuredClone){
 if(typeof clone!=='function')throw Error('Snapshot clone required');
 let held=null,paused=false;
 return Object.freeze({
  paused:()=>paused,
  read:latest=>paused?held:latest,
  pause(latest){if(!paused){held=clone(latest);paused=true;}return held;},
  resume(){held=null;paused=false;},
  invalidate(){held=null;paused=false;}
 });
}

/* Presentation-only companion text. User descriptions are never inferred from pixels. */
export function appendMediaCue(cues,elapsedMs,description){
 if(!Array.isArray(cues)||cues.length>=64||!Number.isSafeInteger(elapsedMs)||elapsedMs<0||elapsedMs>35000||typeof description!=='string'||!description.trim()||description.length>1000)throw Error('Enter a scene description (1–1000 characters); maximum 64 cues per recording.');
 if(cues.length&&elapsedMs<cues.at(-1).elapsedMs)throw Error('Scene cue time is out of order');
 return [...cues,{elapsedMs,description:description.trim()}];
}
export function mediaCompanionText(record){
 if(!record||!['image','video'].includes(record.kind))throw Error('Unsupported media companion');
 const authored=String(record.operatorDescription??'').trim(),cues=record.cues??[],states=record.states??[record.state].filter(Boolean);
 const lines=['ZARC Studio — '+(record.kind==='video'?'silent viewport video':'viewport image'),'File: '+(record.filename??'Not retained'),'Classification: operator-authored visual descriptions and sampled engineering context; not independently verified as equivalent to the rendered media.','Audio: none in canvas-only capture.','', 'Operator description:',authored||'Not supplied. Visual meaning may be missing.'];
 if(record.kind==='video'){lines.push('','Operator scene descriptions (browser elapsed time, not encoded frame timestamps):');if(!cues.length)lines.push('None supplied.');for(const cue of cues)lines.push(cue.elapsedMs+' ms — '+cue.description);lines.push('','Sampled engineering state (not a complete visual transcript):');}else lines.push('','Engineering state (not a substitute for the visible image):');
 for(const state of states){lines.push((state.elapsedMs===undefined?'':state.elapsedMs+' ms — ')+'Displayed logical time: '+(state.logicalTimeMs??'unavailable')+'; execution logical time: '+(state.executionLogicalTimeMs??'unavailable')+'; selected ECU: '+(state.selectedEcu??'none')+'; view: '+(state.view??'unavailable')+'; speed: '+(state.speed??'unavailable')+'; camera: '+JSON.stringify(state.camera??null)+'; section: '+(state.sectionAxis??'off')+'; geometry group: '+(state.geometryGroup||'all')+'; geometry component: '+(state.geometryComponent||'all')+'.');}
 return lines.join('\n')+'\n';
}

// User-defined expectations for the bounded synthetic scenario, not normative
// ZARC requirements or evidence of physical behavior.
const scenarioAssertionUnits=Object.freeze({speed:'m/s',acceleration:'m/s²',position:'m',heading:'rad',energy:'kWh'});
export function validateScenarioAssertions(value){
 if(!Array.isArray(value)||value.length>64)throw Error('Use 0–64 scenario assertions');
 const ids=new Set();
 return Array.from(value,row=>{
  if(!row||typeof row!=='object'||Array.isArray(row)||Object.keys(row).length!==4||!['testId','field','min','max'].every(k=>Object.hasOwn(row,k))||typeof row.testId!=='string'||!/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(row.testId)||ids.has(row.testId)||!Object.hasOwn(scenarioAssertionUnits,row.field)||typeof row.min!=='number'||typeof row.max!=='number'||!Number.isFinite(row.min)||!Number.isFinite(row.max)||row.min>row.max)throw Error('Invalid or duplicate scenario assertion');
  ids.add(row.testId);return {testId:row.testId,field:row.field,min:row.min,max:row.max};
 });
}
export function evaluateScenarioAssertions(definitions,output,total){
 const checks=validateScenarioAssertions(definitions);
 if(!Number.isSafeInteger(total)||total<1||total>2000||output?.version!==1||output.final?.clock?.elapsedMs!==total*100||output.final?.model?.metadata?.vehicleModel!=='si-motion/1'||!Array.isArray(output.frames)||output.frames.length!==Math.min(total,256)||output.dropped!==Math.max(0,total-256))throw Error('Invalid completed synthetic scenario output');
 const vehicle=output.final.model.vehicle;
 const results=checks.map(check=>{
  const value=vehicle&&Object.hasOwn(vehicle,check.field)?vehicle[check.field]:null,available=typeof value==='number'&&Number.isFinite(value);
  return {...check,unit:scenarioAssertionUnits[check.field],actual:available?value:null,status:!available?'NOT RUN':value>=check.min&&value<=check.max?'PASS':'FAIL'};
 });
 const status=results.some(r=>r.status==='FAIL')?'FAIL':!results.length||results.some(r=>r.status==='NOT RUN')?'NOT RUN':'PASS';
 return {schema:'zarc-studio.synthetic-assertions/1',classification:'USER_DEFINED_SYNTHETIC_EXPECTATIONS_ONLY',status,results};
}

// Presentation validation only; domain validators remain authoritative.
export function inspectScenarioInput(raw,validate){
 try{if(typeof raw!=='string'||typeof validate!=='function')throw Error('Invalid editor input');let data;try{data=JSON.parse(raw);}catch{throw Error('Enter valid JSON. Check brackets, commas, quotes and numeric values.');}return {valid:true,value:validate(data),message:''};}
 catch(error){return {valid:false,value:null,message:String(error?.message??error)};}
}

// Requirement → recorded test → retained evidence chain under one project
// identity. Trace rows are the controlled-register view (buildTrace output);
// retained references are project-retained evidence metadata as retained in
// the Studio workspace. Every state is a declaration: nothing here executes a
// test, verifies bytes, authenticates provenance or accepts evidence.
const chainReferenceKinds=Object.freeze(['LOCAL_SYNTHETIC_RUN','INSPECTED_REGRESSION_REVIEW']);
const chainDigest=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);
export function requirementEvidenceChain(rows,references,identity){
 if(!Array.isArray(rows)||rows.length<1||rows.length>500)throw Error('Invalid trace row set');
 if(!Array.isArray(references)||references.length>64)throw Error('Invalid retained evidence references');
 if(!identity||typeof identity.projectId!=='string'||!identity.projectId.trim()||identity.projectId.length>128||!chainDigest(identity.projectSha256))throw Error('Invalid project identity');
 const seenRefs=new Set();
 const known=Object.freeze(references.map(reference=>{
  if(!reference||typeof reference!=='object'||Array.isArray(reference)||!chainReferenceKinds.includes(reference.kind)||!chainDigest(reference.sha256)||!chainDigest(reference.configurationSha256)||!Number.isSafeInteger(reference.bytes)||reference.bytes<1||reference.bytes>72000000||seenRefs.has(reference.sha256))throw Error('Invalid or duplicate retained evidence reference');
  seenRefs.add(reference.sha256);
  // A project-level digest is not a requirement/test association. Only an
  // explicit pair of declaration identifiers can link a reference to a row.
  const link=reference.requirementId===undefined&&reference.verificationId===undefined?null:
   {requirementId:reference.requirementId,verificationId:reference.verificationId};
  if(link&&Object.values(link).some(v=>typeof v!=='string'||!v.trim()||v.length>256))throw Error('Invalid retained evidence reference association');
  return Object.freeze({kind:reference.kind,sha256:reference.sha256,bytes:reference.bytes,identityBound:reference.configurationSha256===identity.projectSha256,association:link===null?null:Object.freeze(link)});
 }));
 const text=value=>typeof value==='string'&&value.length>0&&value.length<=256;
 const stringList=(value,label)=>{if(!Array.isArray(value)||value.some(item=>!text(item))||new Set(value).size!==value.length)throw Error('Invalid '+label);return value;};
 const seenIds=new Set();
 const chain=rows.map(row=>{
  if(!row||typeof row!=='object'||Array.isArray(row)||!text(row.id)||seenIds.has(row.id))throw Error('Invalid or duplicate trace requirement');
  seenIds.add(row.id);
  if(!text(row.verificationId)||!text(row.method)||typeof row.tracePresent!=='boolean'||typeof row.evidencePresent!=='boolean')throw Error('Invalid trace requirement fields');
  if(row.evidencePresent!==(row.evidenceRecord!==null&&typeof row.evidenceRecord==='object'))throw Error('Inconsistent evidence presence in trace requirement');
  const tests=Object.freeze([...new Set([...stringList(row.tests,'trace tests'),...stringList(row.directTestSelectors??[],'direct test selectors')])].sort());
  if(row.evidencePresent&&row.evidenceRecord.verification_id!==row.verificationId)throw Error('Mismatched evidence verification identity');
  const relevant=Object.freeze(known.filter(reference=>reference.association?.requirementId===row.id&&reference.association?.verificationId===row.verificationId));
  const bound=relevant.filter(reference=>reference.identityBound);
  const status=!row.tracePresent?'TRACE_MISSING':!row.evidencePresent?'EVIDENCE_RECORD_MISSING':bound.length?'RECORDED_CHAIN':'NO_IDENTITY_BOUND_REFERENCE';
  return Object.freeze({requirementId:row.id,verificationId:row.verificationId,method:row.method,status,candidateTests:tests,gaps:Object.freeze(stringList(row.gaps??[],'trace gaps')),evidenceRecord:row.evidencePresent?Object.freeze({state:text(row.evidenceRecord.state)?row.evidenceRecord.state:null,integrity:'NOT CHECKED'}):null,retainedReferences:relevant,identity:Object.freeze({bound:bound.length,foreign:relevant.length-bound.length}),execution:'NOT RUN'});
 });
 return Object.freeze({schema:'zarc-studio.requirement-evidence-chain/1',projectId:identity.projectId,projectSha256:identity.projectSha256,rows:Object.freeze(chain),counts:Object.freeze({requirements:chain.length,traceMissing:chain.filter(row=>row.status==='TRACE_MISSING').length,evidenceRecordMissing:chain.filter(row=>row.status==='EVIDENCE_RECORD_MISSING').length,recordedChain:chain.filter(row=>row.status==='RECORDED_CHAIN').length,identityBoundReferences:known.filter(reference=>reference.identityBound).length,foreignReferences:known.filter(reference=>!reference.identityBound).length}),execution:'NOT RUN',acceptance:'NOT RUN',classification:'DECLARED REGISTER AND RETAINED METADATA ONLY',limitations:'Join of caller-supplied trace rows and project-retained evidence metadata under one project identity. Recorded test paths are register declarations; no test execution, artifact byte verification, provenance authentication or acceptance is performed.'});
}

/* Composition-root seams (PRD-087). These five helpers were declared inside studio/app.mjs,
   which has no exports and runs DOM and storage side effects at module scope, so nothing in it
   is reachable from a Node test. They are the DOM-free, argument-only part of that logic: no
   document access, no app state, no new string literals (the i18n-lint ratchet holds this file
   at its measured ceiling, so prose-carrying helpers could not move here without raising it).
   Behaviour is byte-identical to the app.mjs originals; tests/studio-app-seams.test.mjs pins it. */
export function hasScratch(a){return Boolean(a&&(a.twin?.dirty||a.measurementTools?.dirty||a.engineering?.safetyDirty||a.engineering?.editDirty||a.sourceDirty||a.sourceDocs?.some(d=>d.dirty)||a.notesDirty||a.triggerDirty||a.scenarioDirty||a.scenarioAssertionsDirty||a.scenarioProfilesDirty||a.evidenceReferencesDirty||a.captureDirty||a.calibrationDirty||a.draft?.dirty||a.draft?.formDirty));}
export function describeEcuImpact(impact){return 'Newly unavailable services: '+(impact.services.join(', ')||'none')+'; newly unavailable signals: '+(impact.signals.join(', ')||'none')+'. Declared virtual dependencies only.';}
export function componentMatches(p,x,q){
 if(!q)return true;
 const services=p.services.filter(s=>s.ecu===x.id).map(s=>s.name+' '+s.version+' '+s.signal+' '+s.unit).join(' ');
 return (x.name+' '+x.id+' '+x.cpu+' '+x.xyz.join(' ')+' '+(x.enabled?'enabled':'disabled')+' '+services).toLowerCase().includes(q);
}
export function describeAllocation(plan){const s=plan.summary;return s.service+' : '+s.from+' → '+s.to+'. Declared CPU allocation '+s.allocatedCpu+' / '+s.declaredCpu+'; remaining '+s.remainingCpu+'. Dependencies: '+(s.dependencies.map(d=>d.from+' → '+d.to+' ('+d.path+')').join(', ')||'none')+'. Newly available: '+(s.newlyAvailable.join(', ')||'none')+'. '+s.classification+'.';}
export const sameDock=(a,b)=>a&&b&&a.sha256===b.sha256&&a.index===b.index;
/* PRD-090 seam slice 1 (2026-12-25): two more composition-root calculations moved out of
   studio/app.mjs verbatim. Same admission rules as the block above: DOM-free and argument-only, so a
   Node test reaches them without a document. No user-facing prose was added here on purpose; this file
   sits exactly on its tests/i18n-lint.test.mjs ratchet (measured 45 flagged literals against a ceiling
   of 45), so the size-limit sentence that guarded sourceLineSpans stayed in the composition root and
   only the index loop moved, as lineSpans. The table comparator pair sortCellValue/sortRows was
   attempted here and reverted: tests/next-studio.test.mjs asserts that comparator's text, including
   its inline i18n.locale read, inside studio/app.mjs. */
export function comparisonSummaryFor(result){
 let paired=0,missingLeft=0,missingRight=0,nonComparable=0,min=null,max=null;
 for(const r of result.rows){
  if(r.left===null)missingLeft++;if(r.right===null)missingRight++;
  if(Number.isFinite(r.delta)){paired++;min=min===null?r.delta:Math.min(min,r.delta);max=max===null?r.delta:Math.max(max,r.delta);}
  else if(r.left!==null&&r.right!==null)nonComparable++;
 }
 return {timestamps:result.rows.length,finitePairedDifferences:paired,missingLeft,missingRight,nonComparablePairs:nonComparable,minDifference:min,maxDifference:max,unit:result.definition.unit,clockDomain:result.definition.clockDomain,alignment:result.alignment,acceptance:'NOT RUN'};
}
export function lineSpans(value){
 const spans=[];let start=0;
 for(let i=0;i<value.length;i++)if(value[i]==='\n'){spans.push({start,end:i>start&&value[i-1]==='\r'?i-1:i});start=i+1;}
 spans.push({start,end:value.length});return spans;
}
