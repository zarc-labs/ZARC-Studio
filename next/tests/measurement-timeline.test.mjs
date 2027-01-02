// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2027 ZARC Labs
import test from 'node:test';
import assert from 'node:assert/strict';
import {MeasurementSession,signalKey} from '../../lab/measurement.mjs';
import {buildMeasurementTimeline,retainedWindow,pageRetained,projectPlot,nearestRetainedPoint} from '../src/measurement-timeline.mjs';
const identity={version:1,workspaceId:'workspace',projectId:'project',sessionGeneration:1,sessionId:'session',providerId:'fixture',mode:'synthetic'};
const definition=(localId,clockDomain)=>({namespace:'local.fixture',schemaVersion:1,localId,sourceId:'ecu',clockDomain,type:'number',unit:'V',min:null,max:null,staleAfterMs:null});
const a=definition('speed','domain-a'),b=definition('power','domain-b');
function fixture(){
 const session=new MeasurementSession({identity,provenance:{providerVersion:'1.0.0',sourceRevision:null,artifactSha256:null,origin:'Authored synthetic fixture'},catalog:[a,b],capacity:20});
 let sequence=0;
 const point=(d,timeMs,value,quality='valid')=>session.append({version:1,identity,sequence:sequence++,timestamp:{clockDomain:d.clockDomain,timeMs},type:'signal',payload:{schema:'zarc-studio.measurement/1',signalKey:signalKey(d),quality,value}});
 point(a,10,1);point(b,1,100);point(a,20,null,'invalid');point(a,40,4);
 session.append({version:1,identity,sequence:sequence++,timestamp:{clockDomain:'domain-a',timeMs:45},type:'evidence',payload:{schema:'zarc-studio.observed-event/1',kind:'runtime',sourceId:'ecu',eventId:'marker',quality:'valid',sender:null,receiver:null,channel:null,label:'Retained event'}});
 return session.export();
}
test('timeline only uses canonical same-domain retained observations and markers',()=>{
 const record=fixture();assert.deepEqual(retainedWindow(record,'domain-a'),{fromMs:10,toMs:45});
 const view=buildMeasurementTimeline(record,{clockDomain:'domain-a',fromMs:10,toMs:45,keys:[signalKey(a)]});
 assert.deepEqual(view.tracks[0].points.map(point=>point.value),[1,null,4]);
 assert.equal(view.markers[0].label,'Retained event');assert.equal(nearestRetainedPoint(view.tracks[0],26).quality,'invalid');
 assert.equal(nearestRetainedPoint(view.tracks[0],15).timestamp.timeMs,10);
 assert.throws(()=>buildMeasurementTimeline(record,{clockDomain:'domain-a',fromMs:0,toMs:50,keys:[signalKey(a),signalKey(b)]}),/cross-domain/);
 const plot=projectPlot(view.tracks[0],view.window);assert.equal(plot.numeric,2);assert.deepEqual(plot.points.map(point=>point.value),[1,4]);assert.equal(plot.points[0].x,0);
});
test('timeline point and table budgets keep retained data explicit without interpolation',()=>{
 const points=Array.from({length:601},(_,i)=>({sequence:i,timestamp:{clockDomain:'domain-a',timeMs:i},quality:'valid',value:i}));
 const track={points};const plot=projectPlot(track,{fromMs:0,toMs:600});
 assert.equal(plot.shown,500);assert.equal(plot.omitted,101);assert.equal(plot.max,600);assert.equal(plot.points[499].sequence,499);
 const page=pageRetained(points,99,50);assert.equal(page.pages,13);assert.equal(page.items[0].sequence,600);assert.equal(page.count,601);
 assert.throws(()=>pageRetained(points,0,501),/Invalid retained page/);
 const extreme=projectPlot({points:[{sequence:0,timestamp:{timeMs:0},quality:'valid',value:-1e308},{sequence:1,timestamp:{timeMs:1},quality:'valid',value:1e308}]},{fromMs:0,toMs:1});
 assert.deepEqual(extreme.points.map(point=>point.y),[0,1]);
 assert.equal(nearestRetainedPoint({points:[]},0),null);
});
