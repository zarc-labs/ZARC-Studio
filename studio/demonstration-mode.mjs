// SPDX-License-Identifier: Apache-2.0
import {Mission} from './mission.mjs';

export const DEMO_VIEWS=Object.freeze(['Vehicle','Architecture','Scenario','Timeline','Evidence']);
// All steps execute the existing behavioral mission. Delivery milestones describe
// modeled engineering activity and never assert a build or a remote deployment.
export const GUIDES=Object.freeze({
  healing:{title:'Self-healing vehicle',steps:[
    ['Start vehicle',[['start'],['tick'],['drive'],['tick',{steps:3}]]],
    ['Inject CAN failure',[['bus',{bus:'CAN',enabled:true}],['tick'],['dtc-read']]],
    ['Restore communication',[['bus',{bus:'CAN',enabled:false}],['tick',{steps:3}]]],
    ['Verify fresh signals',[['dtc-read'],['tick']]]]},
  ota:{title:'Software update and recovery',steps:[
    ['Stage modeled version',[['ota-stage',{version:'2.0.0'}]]],
    ['Validate modeled update',[['ota-validate',{passed:true}]]],
    ['Activate test version',[['ota-activate']]],
    ['Exercise failed health check',[['ota-health',{passed:false}]]]]},
  delivery:{title:'Cloud-to-ECU delivery preview',steps:[
    ['Inspect engineering model',[['configure',{selection:{useCases:['lighting','climate']}}]]],
    ['Stage modeled build output',[['ota-stage',{version:'3.0.0'}]]],
    ['Check modeled admission',[['ota-validate',{passed:true}]]],
    ['Activate on test model',[['ota-activate'],['start'],['tick',{steps:3}]]],
    ['Inspect observed model health',[['ota-health',{passed:true}],['dtc-read']]]]}
});

export class DemonstrationSession {
  constructor(){this.select('healing');}
  select(id){
    if(!Object.hasOwn(GUIDES,id))throw Error('Unknown guide');
    this.id=id;this.mission=new Mission();this.position=0;this.marks=[];this.results=[];this.restoreSequence=null;return this.view();
  }
  next(){
    const guide=GUIDES[this.id];
    if(this.position>=guide.steps.length)return this.view();
    const [label,commands]=guide.steps[this.position];
    for(const [type,args] of commands)this.mission.command(type,args);
    if(this.id==='healing'&&this.position===2)this.restoreSequence=this.mission.lab.sequence;
    if(this.id==='healing'&&this.position===3){
      const fresh=this.mission.lab.log.filter(r=>r.seq>this.restoreSequence&&r.kind==='frame'&&r.action==='RECEIVE'&&r.bus==='CAN');
      this.results.push({check:'CAN traffic after restoration',status:fresh.length&&!this.mission.lab.faults.has('CAN')?'PASS':'FAIL',received:fresh.length});
    }
    if(this.id==='ota'&&this.position===3)this.results.push({check:'Modeled rollback',status:this.mission.view().slots.status==='ROLLED_BACK'?'PASS':'FAIL'});
    if(this.id==='delivery'&&this.position===4)this.results.push({check:'Modeled activation health',status:this.mission.view().slots.status==='CONFIRMED'&&this.mission.lab.mode==='RUNNING'?'PASS':'FAIL'});
    this.position++;this.marks.push({label,command:this.mission.commands.length});
    return this.view();
  }
  view(command=this.mission.commands.length){
    const m=command===this.mission.commands.length?this.mission:this.mission.replay(command);
    return {origin:'SYNTHETIC_BEHAVIOURAL',guide:this.id,position:this.position,
      command,commandCount:this.mission.commands.length,marks:structuredClone(this.marks),
      state:m.view(),architecture:structuredClone(m.lab.assembly),
      traffic:structuredClone(m.lab.log.filter(r=>r.kind==='frame'&&r.action==='RECEIVE').slice(-80)),
      events:structuredClone(m.events.slice(-80)),results:structuredClone(this.results)};
  }
  export(){return {schema:'zarc.studio.demonstration/1',origin:'SYNTHETIC_BEHAVIOURAL',
    guide:this.id,completedSteps:this.position,marks:structuredClone(this.marks),results:structuredClone(this.results),
    scope:'Guided behavioral model; update validation and delivery are modeled decisions.',
    mission:this.mission.export()};}
}

export function mountDemonstrationMode(host){
  const doc=host.ownerDocument,session=new DemonstrationSession();
  const el=(tag,text='')=>{const n=doc.createElement(tag);n.textContent=text;return n;};
  const root=el('details'),title=el('summary','Guided demonstration mode');
  const note=el('p','Behavioral simulation. Delivery and update validation are modeled; native execution requires the trusted runtime workspace.');
  const guide=el('select');guide.setAttribute('aria-label','Demonstration guide');
  for(const [id,g] of Object.entries(GUIDES)){const o=el('option',g.title);o.value=id;guide.append(o);}
  const nav=el('nav');nav.setAttribute('aria-label','Demonstration views');
  const content=el('section'),status=el('p');status.setAttribute('role','status');
  const buttons=[];let active='Vehicle',selected='gateway',cursor=null;
  const button=(label,fn)=>{const b=el('button',label);b.type='button';b.onclick=()=>{
    try{fn();status.textContent='';render();}catch(e){status.textContent=e.message;}
  };return b;};
  for(const view of DEMO_VIEWS){const b=button(view,()=>{active=view;});buttons.push(b);nav.append(b);}
  guide.onchange=()=>{session.select(guide.value);cursor=null;render();};
  const next=button('Next step',()=>{session.next();cursor=null;});
  const reset=button('Reset guide',()=>{session.select(guide.value);cursor=null;});
  const save=button('Export demonstration evidence',()=>{
    const url=URL.createObjectURL(new Blob([JSON.stringify(session.export(),null,2)],{type:'application/json'}));
    const a=el('a');a.href=url;a.download='demonstration-evidence.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  });
  root.append(title,note,guide,next,reset,save,nav,status,content);host.append(root);
  function render(){
    const view=session.view(cursor??session.mission.commands.length);
    for(const [i,b] of buttons.entries())b.setAttribute('aria-current',String(DEMO_VIEWS[i]===active));
    next.disabled=session.position>=GUIDES[session.id].steps.length;
    content.replaceChildren(el('h3',active+' � behavioral'));
    if(active==='Vehicle'||active==='Architecture'){
      const state=view.state.vehicle;
      content.append(el('p',state.mode+' � '+state.speed.toFixed(2)+' m/s � '+state.timeMs+' ms'));
      if(active==='Vehicle'){
        const ns='http://www.w3.org/2000/svg',svg=doc.createElementNS(ns,'svg');
        svg.setAttribute('viewBox','0 0 360 150');svg.setAttribute('role','img');
        svg.setAttribute('aria-label','Vehicle schematic showing selected ECU '+selected);
        const body=doc.createElementNS(ns,'path');
        body.setAttribute('d','M18 97 L28 77 L86 66 L125 32 L224 32 L268 66 L319 74 L341 92 L337 112 L20 112 Z');
        body.setAttribute('fill','#71869a');body.setAttribute('stroke','currentColor');svg.append(body);
        for(const x of [70,285]){
          const wheel=doc.createElementNS(ns,'circle');wheel.setAttribute('cx',String(x));wheel.setAttribute('cy','111');
          wheel.setAttribute('r','17');wheel.setAttribute('fill','#26313c');svg.append(wheel);
        }
        const locations={gateway:[168,76],powertrain:[49,85],body:[224,91],infotainment:[190,48]};
        for(const ecu of state.ecus){
          const [x,y]=locations[ecu.id]??[180,85],dot=doc.createElementNS(ns,'circle');
          dot.setAttribute('cx',String(x));dot.setAttribute('cy',String(y));dot.setAttribute('r',selected===ecu.id?'9':'6');
          dot.setAttribute('fill',selected===ecu.id?'#ffd166':ecu.state==='ACTIVE'?'#38b978':'#9aa5b1');svg.append(dot);
        }
        content.append(svg);
      }
      // Selectable cards serve both as the vehicle ECU map and topology list.
      const map=el('div');map.setAttribute('aria-label','Vehicle ECU map');
      map.style.cssText='display:grid;grid-template-columns:repeat(auto-fit,minmax(9rem,1fr));gap:.5rem';
      for(const ecu of state.ecus){
        const b=button(ecu.id+' � '+ecu.state,()=>{selected=ecu.id;});
        b.setAttribute('aria-pressed',String(selected===ecu.id));map.append(b);
      }
      content.append(map,el('h4','Selected ECU � '+selected));
      const lines=view.traffic.filter(r=>r.source===selected||r.destination===selected);
      content.append(el('pre',JSON.stringify({ecu:state.ecus.find(e=>e.id===selected),
        declaredLinks:view.architecture?.links?.filter(l=>l.source===selected||l.destination===selected)??[],
        receivedFrames:lines.slice(-12)},null,2)));
    }else if(active==='Scenario'){
      const steps=el('ol');
      for(const [i,[label]] of GUIDES[session.id].steps.entries()){
        steps.append(el('li',label+(i<session.position?' � complete':i===session.position?' � next':'')));
      }
      content.append(el('p',GUIDES[session.id].title),steps);
    }else if(active==='Timeline'){
      content.append(el('p','Inspect recorded command boundaries. The live guide remains unchanged.'));
      const range=el('input');range.type='range';range.min='0';range.max=String(view.commandCount);
      range.value=String(view.command);range.setAttribute('aria-label','Recorded command position');
      range.onchange=()=>{cursor=Number(range.value);render();};
      content.append(range,button('Return to current state',()=>{cursor=null;}),
        el('pre',JSON.stringify({command:view.command,marks:view.marks,events:view.events},null,2)));
    }else{
      content.append(el('p','Export includes commands, observations, modeled outcomes and scope.'),
        el('pre',JSON.stringify({origin:view.origin,guide:view.guide,completedSteps:view.position,
          slots:view.state.slots,diagnostics:view.state.diagnostics,checks:view.results,marks:view.marks},null,2)));
    }
  }
  render();return root;
}
