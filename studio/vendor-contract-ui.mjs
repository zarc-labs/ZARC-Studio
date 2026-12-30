// SPDX-License-Identifier: Apache-2.0
import {ProviderSession,runProviderContractCampaign,PROVIDERS} from './vendor-contract-campaign.mjs';
export function mountVendorContractPanel(host,readVehicle=()=>null){
  const el=(tag,text='')=>{const n=document.createElement(tag);n.textContent=text;return n;};
  const panel=el('details'),title=el('summary','Supplier interoperability · synthetic');
  const note=el('p','Two independent encodings share an unchanged speed consumer. This is a local synthetic contract test.');
  const select=el('select');select.setAttribute('aria-label','Supplier');
  for(const id of Object.keys(PROVIDERS)){const option=el('option',id+' '+PROVIDERS[id].version);option.value=id;select.append(option);}
  const status=el('p');status.setAttribute('role','status');
  const output=el('pre');output.tabIndex=0;
  let session=new ProviderSession(),report=null;
  const show=()=>{report=session.report();output.textContent=JSON.stringify(report,null,2);};
  const button=(name,action)=>{const b=el('button',name);b.type='button';b.onclick=()=>{try{action();}catch(e){status.textContent=e.message;show();}};return b;};
  panel.append(title,note,select,
    button('Switch supplier',()=>{session.switchProvider(select.value);status.textContent='Supplier switched; consumer retained.';show();}),
    button('Send speed sample',()=>{session.sample(12.4,session.sequence*100);status.textContent='Sample accepted.';show();}),
    button('Read current vehicle speed',()=>{const v=readVehicle();if(!v)throw Error('Vehicle state unavailable');session.sample(v.speed,v.timeMs);status.textContent='Current modeled vehicle speed accepted.';show();}),
    button('Run contract campaign',()=>{report=runProviderContractCampaign();output.textContent=JSON.stringify(report,null,2);status.textContent=report.verdict;}),
    button('Export report',()=>{if(!report)show();const url=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:'application/json'}));const a=el('a');a.href=url;a.download='provider-contract-report.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}),
    status,output);
  host.append(panel);return panel;
}
