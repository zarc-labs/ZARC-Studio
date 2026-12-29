// SPDX-License-Identifier: Apache-2.0
// Offline review of retained virtual ECU communication evidence.
import {createI18n} from './i18n.mjs';
const i18n=createI18n();
export const buses = Object.freeze(['UART','CAN','ETHERNET','SOMEIP']);
const check = (ok, message) => { if (!ok) throw new Error(message); };
const pin = (s,n) => typeof s === 'string' && new RegExp('^[a-f0-9]{'+n+'}$').test(s);
export function expectedEvents(i) {
  const peer=1-i, rows=[];
  for (const bus of buses) {
    rows.push([bus,'SEND',i,peer,17+i],[bus,'RECEIVE',peer,i,17+peer]);
  }
  rows.push(['SOMEIP','REPLY_SEND',i,peer,17+peer],['SOMEIP','REPLY_RECEIVE',peer,i,17+i]);
  return rows.map(r=>JSON.stringify(r)).sort();
}
export function reviewBusCampaign(report) {
  check(report?.schema==='zarc.virtual-bus-campaign/1' && report.result==='PASS_SCOPED' &&
    report.scope==='ZEPHYR_RENODE_TWO_ECU' && report.someip_profile==='REQUEST_RESPONSE_UDP' &&
    report.physical_hardware==='NOT RUN' && report.acceptance==='NOT RUN' &&
    pin(report.source_commit,40) && pin(report.zephyr_commit,40), 'Unsupported campaign scope');
  check(Array.isArray(report.images) && report.images.length===2 &&
    report.images.every((r,i)=>r.ecu===i&&pin(r.elf_sha256,64)), 'Invalid image inventory');
  check(Array.isArray(report.observations) && report.observations.length===2, 'Incomplete ECU inventory');
  const rows=[];
  for (let i=0;i<2;i++) {
    const o=report.observations[i];
    check(o.ecu===i && pin(o.uart_sha256,64) && Array.isArray(o.events) &&
      JSON.stringify(o.events.map(r=>JSON.stringify(r)).sort())===JSON.stringify(expectedEvents(i)),
      'Incomplete or inconsistent protocol evidence');
    for (const [bus,action,source,destination,value] of o.events)
      rows.push({ecu:i,bus,action,source,destination,value});
  }
  return {sourceCommit:report.source_commit,scope:report.scope,rows,
    images:report.images.map(r=>({...r})),qualification:'SCOPED VIRTUAL EVIDENCE · AUTHENTICITY NOT VERIFIED'};
}

function mount() {
  const button=document.createElement('button');
  button.type='button';button.textContent='ECU communication';
  button.setAttribute('aria-haspopup','dialog');
  document.querySelector('.top-actions')?.prepend(button);
  const dialog=document.createElement('dialog');
  dialog.className='bus-campaign-dialog';
  dialog.setAttribute('aria-labelledby','bus-campaign-title');
  const title=document.createElement('h2');title.id='bus-campaign-title';title.textContent='ECU communication';
  const note=document.createElement('p');
  note.textContent='Retained virtual ECU evidence · UART, CAN FD, Ethernet and SOME/IP. Import a campaign report to inspect its logs.';
  const file=document.createElement('input');file.type='file';file.accept='.json,application/json';
  const label=document.createElement('label');label.textContent=' Import campaign report ';label.append(file);
  const status=document.createElement('p');status.setAttribute('role','status');
  status.textContent='No campaign loaded. Physical connections are unavailable.';
  const filter=document.createElement('select');filter.setAttribute('aria-label','Filter transport');
  for (const name of ['ALL',...buses]) {const option=document.createElement('option');option.value=name;option.textContent=name;filter.append(option);}
  const ecu=document.createElement('select');ecu.setAttribute('aria-label','Filter ECU');
  for (const name of ['ALL','0','1']) {const option=document.createElement('option');option.value=name;option.textContent=name==='ALL'?'All ECUs':'ECU '+name;ecu.append(option);}
  const table=document.createElement('table');
  table.createCaption().textContent='ECU communication events';
  const head=table.createTHead().insertRow();
  for (const name of ['ECU','Transport','Action','Source','Destination','Value']) {
    const th=document.createElement('th');th.scope='col';th.textContent=name;head.append(th);
  }
  const body=table.createTBody();
  const close=document.createElement('button');close.type='button';close.textContent=i18n.t('close');
  let review=null;
  const render=()=>{
    body.replaceChildren();
    for (const r of review?.rows??[]) {
      if ((filter.value!=='ALL'&&filter.value!==r.bus)||(ecu.value!=='ALL'&&Number(ecu.value)!==r.ecu)) continue;
      const tr=body.insertRow();
      for (const value of [r.ecu,r.bus,r.action,r.source,r.destination,r.value]) tr.insertCell().textContent=String(value);
    }
  };
  file.addEventListener('change',async()=>{
    review=null;render();
    try {
      const selected=file.files?.[0];
      check(selected&&selected.size>0&&selected.size<=1048576,'Report size refused');
      review=reviewBusCampaign(JSON.parse(await selected.text()));
      status.textContent=review.qualification+' · '+review.sourceCommit;
      render();
    } catch (error) {status.textContent='Report refused: '+error.message;}
  });
  filter.addEventListener('change',render);ecu.addEventListener('change',render);
  button.addEventListener('click',()=>dialog.showModal());
  close.addEventListener('click',()=>dialog.close());
  dialog.append(title,note,label,status,filter,ecu,table,close);
  document.body.append(dialog);
}
if (typeof document!=='undefined') mount();
