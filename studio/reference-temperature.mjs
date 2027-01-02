// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2027 ZARC Labs
import {convertQuantity,OAIF_RELEASE} from '../core/oaif-values.mjs';

export const REFERENCE_ID='zarc-fictional-temperature-1';
export const UPSTREAM_COMMIT='e958fe66aa407bda2f9157cc48615257f89bee61';
export const BASE_TREE='1c7485302c047563a773ad49561dc036bf49e3b0';
const dimension=[0,0,0,0,1,0,0];
const r=(n,d=1)=>{
 let a=Math.abs(n),b=d;
 while(b){[a,b]=[b,a%b];}
 return {numerator:String(n/a),denominator:String(d/a)};
};
const baseline=[200,205,210,215,220,225];
export const platforms=Object.freeze([
 {name:'AAOS',role:'Cockpit application perspective',missing:'No emulator observation supplied'},
 {name:'Linux',role:'Central compute perspective',missing:'No independent execution record supplied'},
 {name:'Zephyr',role:'Embedded / zonal perspective',missing:'No independent execution record supplied'},
 {name:'Virtualization',role:'Guest allocation perspective',missing:'No virtual-machine observation supplied'}
].map(p=>Object.freeze({...p,origin:'declaration only',availability:'optional artifact unavailable',verification:'not run',qualification:'not-established'})));
export const variants=Object.freeze({
 Central:{'Ambient sensor':'Zephyr','Central compute':'Linux','Cockpit':'AAOS','Guest platform':'Virtualization'},
 Zonal:{'Ambient sensor':'Zephyr','Front zone':'Zephyr','Rear zone':'Zephyr','Central compute':'Linux','Cockpit':'AAOS','Guest platform':'Virtualization'}
});
// Studio-local descriptive links only; these are not network, deployment or runtime assertions.
export const relationships=Object.freeze({
 Central:Object.freeze([['Ambient sensor','Central compute','declared information association'],['Central compute','Cockpit','declared presentation association'],['Central compute','Guest platform','declared guest association']].map(Object.freeze)),
 Zonal:Object.freeze([['Ambient sensor','Front zone','declared information association'],['Front zone','Central compute','declared zone association'],['Rear zone','Central compute','declared zone association'],['Central compute','Cockpit','declared presentation association'],['Central compute','Guest platform','declared guest association']].map(Object.freeze))
});
export const cases=Object.freeze(['nominal','discrepancy','different-clock']);
const library=()=>({
 format:'oaif.semantic-library/1',library:'org.zarc.syntheticAmbientTemperature',version:'1.0.0',
 units:[
 {id:'kelvin',symbol:'K',dimension:[...dimension],scale:r(1),offset:r(0)},
 {id:'celsius',symbol:'°C',dimension:[...dimension],scale:r(1),offset:r(5463,20)}],
 quantities:[{id:'ambientTemperature',meaning:'Fictional ambient air temperature',dimension:[...dimension],unit:'kelvin'}],
 frames:[],types:[]
});
// This model uses integer tenths of a degree. The six independently specified
// reference values above are the oracle; the model iterates its own recurrence.
export function runTemperature(kind='nominal'){
 if(!cases.includes(kind))throw new TypeError('Unknown reference experiment.');
 const clock=kind==='different-clock'?'unrelatedClock':'sampleClock';
 const values=[];let temperature=200;
 for(let tick=0;tick<6;tick++){values.push(temperature);temperature+=5;}
 if(kind==='discrepancy'){values[2]=null;values[4]+=8;}
 const rows=baseline.map((expected,tick)=>{
  const actual=values[tick],delta=actual===null||clock!=='sampleClock'?null:actual-expected;
  return {tick,expected,actual,delta,outcome:clock!=='sampleClock'?'not-comparable':actual===null?'missing':Math.abs(delta)>2?'outside tolerance':'within tolerance'};
 });
 const totals=Object.fromEntries(['not-comparable','missing','outside tolerance','within tolerance'].map(key=>[key,rows.filter(row=>row.outcome===key).length]));
 const semanticLibrary=library();
 const timing={format:'oaif.timing-domains/1',id:'org.zarc.syntheticAmbientClock',version:'1.0.0',
  clocks:[{id:clock,kind:'logical',epoch:clock==='sampleClock'?'referenceStart':'unrelatedStart',tickNs:r(1000000000)}],
  observations:rows.map(({tick})=>({id:'s'+tick,clock,ticks:String(tick),uncertaintyNs:'0'})),budgets:[]};
 const measurements=rows.map(({tick,actual})=>{
  const common={id:'Ambient'+tick,quantity:'ambientTemperature',unit:'celsius',referenceFrame:null,observation:'s'+tick,
   source:'zarc.studio.synthetic-temperature/1#'+kind};
  if(actual===null)return {...common,quality:'unavailable',unavailableReason:'Deliberately omitted synthetic sample'};
  const value=r(actual,10);
  return {...common,quality:'estimated',value,absoluteUncertainty:r(1,10),
   canonicalValue:convertQuantity(value,semanticLibrary,'ambientTemperature','celsius','kelvin'),canonicalUncertainty:r(1,10)};
 });
 const document={format:'oaif.measurement-document/1',semanticLibrary,timing,measurements};
 return {id:REFERENCE_ID+'-'+kind,kind,origin:'synthetic-model',availability:'included local artifact',
  qualification:'internal evidence only',verification:totals['not-comparable']?'blocked':totals['missing']||totals['outside tolerance']?'failed':'passed',
  assumptions:{startTenthsC:200,stepTenthsC:5,samples:6,toleranceTenthsC:2,uncertaintyTenthsC:1,clock,expectedClock:'sampleClock'},
  rows,totals,document};
}
export function referenceReport(result,variant,documentDigest){
 if(!Object.hasOwn(variants,variant))throw new TypeError('Unknown variant');
 const {document,...evidence}=result;
 return {format:'zarc.studio-local.reference-review/1',reference:REFERENCE_ID,
  studio:{baseTree:BASE_TREE,candidateRevision:null,revisionReason:'CANDIDATE_COMMIT_NOT_EMBEDDED'},
  zarc:{inspectedCommit:UPSTREAM_COMMIT,sharedInterface:'STUDIO_LOCAL_FIXTURE_NOT_INTEGRATED'},
  oaif:OAIF_RELEASE,architecture:{variant,allocation:variants[variant],relationships:relationships[variant]},platforms,
  evidence,measurement:{format:document.format,sha256:documentDigest},
  limitations:['No independent platform observations supplied','No physical measurements or qualification','No specialist format subset verified here']};
}
