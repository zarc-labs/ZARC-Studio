// SPDX-License-Identifier: Apache-2.0
import {createI18n} from './i18n.mjs';
import {VehicleRecoveryDemo} from '../lab/vehicle-recovery-demo.mjs';
export function mountRecoveryWorkbench(host){
  const el=(tag,text='')=>{const n=document.createElement(tag);n.textContent=text;return n;};
  const demo=new VehicleRecoveryDemo(),panel=el('details'),title=el('summary','Self-healing vehicle · synthetic');
  const scope=el('p','Synthetic CAN speed feed. Recovery restores the modeled bus only when permitted.');
  const status=el('p'),events=el('pre');status.setAttribute('role','status');events.tabIndex=0;
  const allowLabel=el('label','Allow bus recovery '),allow=el('input');allow.type='checkbox';allow.checked=true;allowLabel.append(allow);
  function paint(){const view=demo.view(),service=view.services[0];
    status.textContent='Time '+view.timeMs+' ms · '+service.state+' · attempts '+service.attempts+' · verified '+service.verified;
    events.textContent=JSON.stringify(demo.supervisor.export(),null,2);}
  function button(name,fn){const b=el('button',name);b.type='button';b.onclick=()=>{try{fn();paint();}catch(e){status.textContent=e.message;}};return b;}
  allow.onchange=()=>{demo.allowRecovery=allow.checked;};
  panel.append(title,scope,allowLabel,button('Inject CAN failure',()=>demo.inject()),
    button('Advance 100 ms',()=>demo.advance()),button(createI18n().t('reset'),()=>{demo.reset();allow.checked=true;}),
    button('Export recovery evidence',()=>{
      const url=URL.createObjectURL(new Blob([JSON.stringify(demo.export(),null,2)],{type:'application/json'}));
      const a=el('a');a.href=url;a.download='synthetic-recovery.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
    }),status,events);
  host.append(panel);paint();return panel;
}
