/* SPDX-License-Identifier: MIT */
import {importMeasurementJSON,importMeasurementCSV,playback,importP01Campaign,MAX_P01_CAMPAIGN_BYTES} from './measurement.mjs';
const $=id=>document.getElementById(id);
let record=null,replay=null,generation=0;
const maxBytes=16_000_000;
function clear(message){
 record=null;replay=null;$('controls').hidden=true;$('clock').replaceChildren();$('signals').replaceChildren();$('events').replaceChildren();$('scope').textContent='';$('retention').textContent='';$('status').textContent=message;
}
function row(values){
 const tr=document.createElement('tr');
 for(const value of values){const td=document.createElement('td');td.textContent=value===null?'—':String(value);tr.append(td);}
 return tr;
}
function render(){
 if(!replay)return;
 const pos=replay.position,domain=$('clock').value;
 let nowMs=null;
 for(let i=0;i<pos;i++)if(record.events[i].timestamp.clockDomain===domain)nowMs=record.events[i].timestamp.timeMs;
 const view=replay.inspect({clockDomain:domain,nowMs:nowMs??0});
 $('position').value=String(pos);$('positionLabel').textContent=pos+' / '+replay.length+' retained events consumed';
 $('first').disabled=$('previous').disabled=pos===0;$('last').disabled=$('next').disabled=pos===replay.length;
 $('scope').textContent=JSON.stringify({identity:view.identity,provenance:view.provenance,clockDomain:domain,nowMs,clockStatus:nowMs===null?'no consumed timestamp':'observed timestamp'});
 $('retention').textContent='Evicted events: '+view.dropped+'; evicted signal samples: '+view.droppedSignals+'; first retained sequence: '+(view.firstRetainedSequence??'none')+'; last consumed sequence: '+(view.lastConsumedSequence??'none');
 $('signals').replaceChildren(...view.rows.map(x=>row([x.definition.namespace+' / '+x.definition.localId,x.definition.sourceId,x.quality==='valid'?String(x.value)+' '+x.definition.unit:null,x.quality,x.timestamp?.timeMs??null,x.sequence])));
 $('events').replaceChildren(...view.events.slice(-256).map(e=>row([e.sequence,e.timestamp.timeMs,e.type,JSON.stringify(e.payload)])));
}
function move(position){if(!replay)return;replay.seek(position);render();}
$('recording').addEventListener('change',async()=>{
 const token=++generation,file=$('recording').files?.[0];clear('Reading local recording…');
 if(!file){clear('Choose a recording.');return;}
 try{
  if(file.size>maxBytes)throw Error('Recording exceeds 16 MB');
  const ext=file.name.toLowerCase().split('.').at(-1);
  if(!['json','csv'].includes(ext))throw Error('Select JSON or canonical CSV');
  const bytes=await file.arrayBuffer();if(token!==generation)return;
  if(bytes.byteLength>maxBytes)throw Error('Recording exceeds 16 MB');
  const input=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes);
  const candidate=ext==='json'?importMeasurementJSON(input):importMeasurementCSV(input);
  const player=playback(candidate);
  const domains=[...new Set([...candidate.catalog.map(d=>d.clockDomain),...candidate.events.map(e=>e.timestamp.clockDomain)])].sort();
  if(!domains.length){clear('Valid empty recording; no clock domains or events.');return;}
  record=candidate;replay=player;
  $('clock').replaceChildren(...domains.map(domain=>{const option=document.createElement('option');option.value=domain;option.textContent=domain;return option;}));
  $('position').max=String(player.length);$('controls').hidden=false;
  $('status').textContent='Validated historical recording. Original provider identity is retained.';render();
 }catch(error){if(token===generation)clear('Recording rejected: '+error.message);}
});
$('clock').addEventListener('change',render);
$('position').addEventListener('input',()=>move(Number($('position').value)));
$('first').addEventListener('click',()=>move(0));
$('previous').addEventListener('click',()=>{if(replay)move(replay.position-1)});
$('next').addEventListener('click',()=>{if(replay)move(replay.position+1)});
$('last').addEventListener('click',()=>{if(replay)move(replay.length)});


// Independent historical P01 replay. Import never starts a provider or
// changes the existing generic measurement replay session.
let p01=null,p01Generation=0;
function clearP01(message){
 p01=null;$('p01Controls').hidden=true;$('p01Values').replaceChildren();$('p01Scope').textContent='';
 $('p01Status').textContent=message;
}
function renderP01(){
 if(!p01)return;
 const frame=p01.frames[Number($('p01Position').value)-1];
 if(!frame)return;
 $('p01PositionLabel').textContent='Grant '+frame.sequence+' / '+p01.frames.length+' · '+frame.end_ms+' logical ms';
 $('p01First').disabled=$('p01Previous').disabled=frame.sequence===1;
 $('p01Last').disabled=$('p01Next').disabled=frame.sequence===p01.frames.length;
 const o=frame.outputs;
 for(const role of ['front','rear']){
  $('p01Node-'+role).textContent=role.toUpperCase()+' · ADC '+o[role].adc+' · output '+o[role].output;
  $('p01Node-'+role).dataset.reportedOutput=String(o[role].output);
 }
 for(const role of ['body','power'])$('p01Node-'+role).textContent=role.toUpperCase()+' · demand '+o[role].demand;
 $('p01Node-hpc').textContent='HPC · output mask '+o.hpc.bits;
 $('p01Values').replaceChildren(
  ...['front','rear'].map(role=>row([role,'Reported native ADC / demand / output / sequence',[o[role].adc,o[role].demand,o[role].output,o[role].seq].join(' / ')])),
  ...['front','rear'].map(role=>row([role,'Separate host model ADC input (µV)',frame.inputs[role].model_adc_input_uv])),
  ...['body','power'].map(role=>row([role,'Reported matched CAN demand / epoch / TX / RX',[o[role].demand,o[role].epoch,o[role].tx_seq,o[role].matched_zone_rx_seq].join(' / ')])),
  row(['hpc','Reported grant acknowledgement / front sequence / rear sequence / mask',[o.hpc.grant_observed,o.hpc.front_seq,o.hpc.rear_seq,o.hpc.bits].join(' / ')])
 );
}
function moveP01(position){if(!p01)return;$('p01Position').value=String(Math.max(1,Math.min(p01.frames.length,position)));renderP01()}
$('p01Import').onclick=async()=>{
 const token=++p01Generation,file=$('p01Recording').files?.[0],expectedSha256=$('p01Digest').value.trim(),expectedSourceRevision=$('p01Revision').value.trim();
 clearP01('Reading historical campaign…');
 try{
  if(!file||file.size>MAX_P01_CAMPAIGN_BYTES)throw Error('Choose a bounded local campaign.json');
  const bytes=new Uint8Array(await file.arrayBuffer());if(token!==p01Generation)return;
  const candidate=await importP01Campaign(bytes,{expectedSha256,expectedSourceRevision});if(token!==p01Generation)return;
  p01=candidate;$('p01Position').max=String(p01.frames.length);$('p01Position').value='1';
  $('p01Scope').textContent=JSON.stringify({runId:p01.runId,sourceRevision:p01.sourceRevision,artifactSha256:p01.artifactSha256,
   scenarioSha256:p01.scenarioSha256,projectSha256:p01.projectSha256,quality:p01.quality,timeBasis:p01.timeBasis,
   reportedNativeResult:p01.reportedNativeResult,sourceAuthentication:p01.sourceAuthentication,rawCaptureVerification:p01.rawCaptureVerification,acceptance:p01.acceptance});
  $('p01Controls').hidden=false;$('p01Status').textContent='Historical report digest matched and selected projection checked. Producer identity and raw captures remain unverified.';renderP01();
 }catch(error){if(token===p01Generation)clearP01('Campaign rejected: '+error.message)}
};
for(const id of ['p01Recording','p01Digest','p01Revision'])$(id).addEventListener(id==='p01Recording'?'change':'input',()=>{++p01Generation;clearP01('Inputs changed; import explicitly to inspect.')});
$('p01Position').addEventListener('input',renderP01);
$('p01First').onclick=()=>moveP01(1);
$('p01Previous').onclick=()=>moveP01(Number($('p01Position').value)-1);
$('p01Next').onclick=()=>moveP01(Number($('p01Position').value)+1);
$('p01Last').onclick=()=>moveP01(p01?.frames.length??1);
