/* SPDX-License-Identifier: MIT */
import {importMeasurementJSON,importMeasurementCSV,playback} from './measurement.mjs';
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
