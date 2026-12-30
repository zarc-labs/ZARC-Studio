// SPDX-License-Identifier: Apache-2.0
import {runCriticality} from '../core/criticality-scheduler.mjs';

export function mountCriticalityPanel(host){
  const el=(tag,text='')=>{const n=document.createElement(tag);n.textContent=text;return n;};
  const panel=el('details'),title=el('summary','Mixed-criticality isolation � logical model');
  const description=el('p','Compare critical deadlines under a competing logging workload. These results use logical time. Host measurements require the trusted CLI.');
  const run=el('button','Compare isolation policies'),save=el('button','Export comparison');
  run.type=save.type='button';save.disabled=true;
  const status=el('p'),output=el('pre');status.setAttribute('role','status');output.tabIndex=0;
  let result=null;
  run.onclick=()=>{
    try{
      result={schema:'zarc.studio.criticality-comparison/1',origin:'LOGICAL_SIMULATION',
        baseline:runCriticality({isolation:false}),isolated:runCriticality({isolation:true})};
      output.textContent=JSON.stringify({baseline:result.baseline.stats,isolated:result.isolated.stats,
        limitations:result.isolated.limitations},null,2);
      status.textContent='Comparison complete';save.disabled=false;
    }catch(error){result=null;save.disabled=true;status.textContent=error.message;}
  };
  save.onclick=()=>{
    if(!result)return;
    const url=URL.createObjectURL(new Blob([JSON.stringify(result,null,2)],{type:'application/json'}));
    const a=el('a');a.href=url;a.download='criticality-comparison.json';a.click();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
  };
  panel.append(title,description,run,save,status,output);host.append(panel);return panel;
}
