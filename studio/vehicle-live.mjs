// SPDX-License-Identifier: Apache-2.0
import {VehicleLab,ECU_IDS,TRANSPORTS,VENDORS,compatible} from '../lab/vehicle-lifecycle.mjs';
export function mountVehicleLive() {
  const lab=new VehicleLab(), el=(tag,text='',cls='')=>{
    const n=document.createElement(tag);n.textContent=text;if(cls)n.className=cls;return n;
  };
  const button=(name,fn)=>{const b=el('button',name);b.type='button';b.addEventListener('click',()=>act(fn));return b;};
  const select=(label,items)=>{const wrap=el('label',label+' '),s=el('select');
    for(const [value,name] of items){const o=el('option',name);o.value=value;s.append(o);}wrap.append(s);return [wrap,s];};
  const root=el('details','','vehicle-live'),summary=el('summary','Virtual vehicle lab � LIVE');
  const note=el('p','Behavioural simulation � four virtual ECUs � synthetic electrical estimates � no physical hardware or firmware execution.');
  const status=el('p');status.setAttribute('role','status');
  const controls=el('div','','vehicle-live-controls');
  const cards=el('div','','vehicle-live-cards');
  const signalTable=el('table'),head=signalTable.createTHead().insertRow();
  for(const name of ['Time ms','Kind','ECU / source','Destination','Bus / signal','Value / state']){
    const th=el('th',name);th.scope='col';head.append(th);
  }
  const body=signalTable.createTBody(),logTitle=el('h3','Live event log');
  const [ecuLabel,ecu]=select('ECU',ECU_IDS.map(x=>[x,x]));
  const [vendorLabel,vendor]=select('Supplier',Object.entries(VENDORS).map(([id,v])=>[id,v.name]));
  const [busLabel,bus]=select('Transport',TRANSPORTS.map(x=>[x,x]));
  const [filterLabel,filter]=select('Log filter',[['ALL','All events'],['lifecycle','Lifecycle'],['frame','Bus frames'],['signal','Signals'],['electrical','Electrical'],['replacement','Replacement'],['fault','Faults']]);
  let running=false,timer=null,auto=false,stage=0,steps=0;
  function act(fn){try{fn();status.textContent='';}catch(e){status.textContent=e.message;}paint();}
  function pause(){running=false;if(timer!==null)clearInterval(timer);timer=null;}
  function tick(){
    lab.tick();
    if(auto && ++steps>=8){
      steps=0;stage++;
      if(stage===1)lab.drive(0.8);
      if(stage===2)lab.park();
      if(stage===3){lab.replace('infotainment','alternate');lab.wake('infotainment');}
      if(stage===4)lab.setFault('CAN',true);
      if(stage===5){lab.setFault('CAN',false);lab.drive(0.5);}
      if(stage===6){lab.stop();auto=false;pause();}
    }
    paint();
  }
  function play(){if(running)return;running=true;timer=setInterval(()=>{try{tick();}catch(e){pause();auto=false;status.textContent=e.message;}},100);}
  controls.append(
    button('Run demonstration',()=>{pause();lab.reset();stage=0;steps=0;auto=true;lab.start();play();}),
    button('Ignition on',()=>{auto=false;lab.start();play();}),
    button('Pause',()=>{auto=false;pause();}),
    button('Resume',()=>{auto=false;play();}),
    button('Step 100 ms',()=>{auto=false;pause();tick();}),
    button('Drive',()=>{auto=false;lab.drive(0.8);play();}),
    button('Park / suspend',()=>{auto=false;lab.park();play();}),
    button('Ignition off',()=>{auto=false;lab.stop();pause();}),
    button('Reset',()=>{auto=false;pause();lab.reset();})
  );
  const service=el('div','','vehicle-live-controls');
  service.append(ecuLabel,button('Wake ECU',()=>{auto=false;lab.wake(ecu.value);play();}),
    vendorLabel,button('Replace suspended ECU',()=>{auto=false;lab.replace(ecu.value,vendor.value);}),
    busLabel,button('Inject bus fault',()=>lab.setFault(bus.value,true)),
    button('Restore bus',()=>lab.setFault(bus.value,false)));
  const scroll=el('div','','vehicle-live-scroll');scroll.append(signalTable);
  const exportButton=button('Export retained log',()=>{
    const blob=new Blob([JSON.stringify(lab.exportLog(),null,2)],{type:'application/json'});
    const url=URL.createObjectURL(blob),a=el('a');a.href=url;a.download='zarc-virtual-vehicle-log.json';a.click();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
  });
  root.append(summary,note,controls,service,status,cards,logTitle,filterLabel,exportButton,scroll);
  document.body.append(root);
  const widgets=[];
  for(const page of document.querySelectorAll('section[data-page]')){
    const widget=el('aside','','vehicle-live-widget'),heading=el('strong','Virtual vehicle signals');
    const value=el('span'),signals=el('div','','vehicle-live-signals');
    const open=button('Open live lab',()=>{root.open=true;root.scrollIntoView({block:'nearest'});});
    widget.append(heading,value,open,signals);page.prepend(widget);widgets.push({page,widget,value,signals});
  }
  function paint(){
    const s=lab.snapshot();
    summary.textContent='Virtual vehicle lab � '+s.mode+' � '+s.timeMs+' ms';
    const latest=new Map();
    for(const r of lab.log)if(r.kind==='frame'&&r.action!=='SEND')latest.set(r.bus+' '+r.signal,r);
    for(const w of widgets){
      w.value.textContent=' '+s.mode+' � '+s.speed.toFixed(2)+' m/s � '+s.faults.length+' bus faults';
      const cells=[...latest.values()].map(r=>el('span',r.bus+' � '+r.signal+' = '+r.value+' � '+r.action));
      for(const e of s.ecus)cells.push(el('span',e.id+' � '+e.state+' � '+e.voltage.toFixed(1)+' V / '+e.current.toFixed(3)+' A / '+e.power.toFixed(2)+' W / '+e.temperature.toFixed(1)+' �C'));
      w.signals.replaceChildren(...cells);
    }
    if(!root.open)return;
    cards.replaceChildren(...s.ecus.map(e=>{
      const card=el('article','','vehicle-live-card');card.append(el('strong',e.id+' � '+e.state),
        el('span',VENDORS[e.vendor].name),el('span',e.voltage.toFixed(1)+' V � '+e.current.toFixed(3)+' A'),
        el('span',e.power.toFixed(2)+' W � '+e.temperature.toFixed(1)+' �C'));return card;
    }));
    body.replaceChildren();
    const rows=lab.log.filter(r=>filter.value==='ALL'||r.kind===filter.value).slice(-80).reverse();
    for(const r of rows){
      const tr=body.insertRow(),v=r.value??(r.kind==='electrical'?r.voltageV+' V / '+r.currentA+' A':r.to??r.message??r.enabled??'');
      for(const x of [r.timeMs,r.kind,r.ecu??r.source??'',r.destination??'',r.bus??r.signal??'',r.action?r.action+' '+v:v])tr.insertCell().textContent=String(x);
    }
    logTitle.textContent='Live event log � last '+rows.length+' shown � '+s.dropped+' evicted';
  }
  root.addEventListener('toggle',paint);filter.addEventListener('change',paint);paint();
  return {lab,pause};
}
if(typeof document!=='undefined')mountVehicleLive();
