// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import {AndroidCentral} from '../lab/architecture-model.mjs';
const {FEATURES,PROVIDERS,designArchitecture,createDemo}=AndroidCentral;
const host=document.querySelector('[data-page="architecture"]');
if(host){
 const section=document.createElement('details');section.id='androidCentralDemo';
 const summary=document.createElement('summary');summary.textContent='Android Automotive central ECU demonstration';section.append(summary);
 const note=document.createElement('p');note.textContent='Separate synthetic architecture. Android Automotive is the central HMI and service-discovery guest. Each domain ECU can use ZARC or independent firmware. No real firmware or physical control runs.';section.append(note);
 const body=document.createElement('div');section.append(body);host.append(section);
 let demo=createDemo(),cursor=null;
 const el=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n;};
 const design=el('fieldset');design.append(el('legend','Vehicle functions and firmware'));
 const choices={};
 for(const [id,f] of Object.entries(FEATURES)){const row=el('p'),label=el('label'),check=el('input');check.type='checkbox';check.checked=true;label.append(check,document.createTextNode(' '+f.label+' '));const select=el('select');select.setAttribute('aria-label',f.label+' firmware');for(const p of PROVIDERS)select.add(new Option(p==='zarc'?'ZARC reference':'Independent firmware',p));row.append(label,select);design.append(row);choices[id]={check,select};}
 const status=el('p');status.setAttribute('role','status');
 const button=(label,action,parent=body)=>{const b=el('button',label);b.type='button';b.addEventListener('click',()=>{try{action();status.textContent='Action completed.';}catch(e){status.textContent=e.message;}render();});parent.append(b);return b;};
 button('Generate architecture',()=>{const ids=Object.keys(choices).filter(k=>choices[k].check.checked);demo=createDemo(designArchitecture(ids,Object.fromEntries(Object.entries(choices).map(([k,v])=>[k,v.select.value]))));cursor=null;},design);
 body.append(design);
 const topology=el('pre');topology.setAttribute('aria-label','Generated architecture and compatibility');body.append(topology);
 const controls=el('fieldset');controls.append(el('legend','Virtual vehicle controls'));body.append(controls);
 const input=(label,value,min,max)=>{const l=el('label',label+' '),n=el('input');n.type='number';n.min=min;n.max=max;n.value=value;l.append(n);controls.append(l);return n;};
 const speed=input('Speed km/h',50,0,200),temp=input('Temperature °C',25,-40,60);
 const sensor=el('select');sensor.setAttribute('aria-label','Sensor');controls.append(sensor);
 const ecu=el('select');ecu.setAttribute('aria-label','Supplier ECU');controls.append(ecu);
 const provider=el('select');provider.setAttribute('aria-label','Replacement firmware');for(const p of PROVIDERS)provider.add(new Option(p,p));controls.append(provider);
 const boot=button('Advance boot',()=>demo.bootStep(),controls);
 const drive=button('Drive',()=>demo.drive(Number(speed.value),Number(temp.value)),controls);
 const park=button('Park',()=>demo.park(),controls);
 const resume=button('Resume driving',()=>demo.resume(),controls);
 const door=button('Open door',()=>demo.doorOpen(),controls);
 const fault=button('Disconnect sensor',()=>demo.fault(sensor.value),controls);
 const recover=button('Recover sensor',()=>demo.recover(sensor.value),controls);
 const replace=button('Check and replace ECU',()=>{const e=demo.snapshot().architecture.controllers.find(x=>x.id===ecu.value);if(!e)throw Error('Select an ECU');demo.replace(e.id,provider.value,e.contract);},controls);
 const live=el('pre');live.setAttribute('aria-label','Live synthetic state');body.append(live);
 const history=el('pre');history.setAttribute('aria-label','Runtime events');body.append(history);
 const replay=el('input');replay.type='range';replay.min=0;replay.setAttribute('aria-label','Replay event');body.append(replay);
 replay.addEventListener('input',()=>{cursor=Number(replay.value);render();});
 button('Return to live',()=>{cursor=null;});
 const evidence=el('pre');evidence.setAttribute('aria-label','Regression results');body.append(evidence);
 button('Export test report',()=>{const blob=new Blob([JSON.stringify(demo.report(),null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),a=el('a');a.href=url;a.download='android-central-demo-report.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);});
 body.append(status);
 function options(select,values){const old=select.value;select.replaceChildren(...values.map(v=>new Option(v,v)));if(values.includes(old))select.value=old;}
 function render(){const s=demo.snapshot();options(sensor,s.architecture.sensors);options(ecu,s.architecture.controllers.map(e=>e.id));
  topology.textContent=JSON.stringify(s.architecture,null,2);boot.disabled=s.boot==='ready';drive.disabled=s.mode!=='running';park.disabled=s.boot!=='ready';resume.disabled=s.mode!=='parked';door.disabled=s.boot!=='ready'||!s.architecture.sensors.includes('door')||s.disconnected.includes('door');fault.disabled=s.boot!=='ready'||!sensor.value;recover.disabled=!s.disconnected.length;replace.disabled=!ecu.value;
  replay.max=Math.max(0,s.events.length-1);replay.value=cursor??Number(replay.max);
  live.textContent=JSON.stringify(cursor===null?{mode:s.mode,boot:s.boot,power:s.power,signals:s.signals,outputs:s.outputs}:s.events[cursor]?.snapshot,null,2);
  history.textContent=s.events.slice(-20).map(e=>e.sequence+' · '+e.timeMs+' ms · '+e.type+' '+JSON.stringify(e.detail)).join('\n');
  evidence.textContent=demo.report().regression.map(r=>r.id+' · '+(r.pass?'PASS':'FAIL')).join('\n');
 }
 render();
}
