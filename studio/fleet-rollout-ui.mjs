// SPDX-License-Identifier: Apache-2.0
import {ingestFleetRows,reviewFleetRollout} from '../lab/fleet-rollout.mjs';

export function mountFleetRollout(host) {
  const el = (tag,text='') => { const n=document.createElement(tag); n.textContent=text; return n; };
  const panel=el('details'), title=el('summary','Fleet rollout review'), note=el('p',
    'Local authorized data review. Results are descriptive and require human approval. No deployment is performed.');
  const consent=el('input'); consent.type='checkbox';
  const consentLabel=el('label','I am authorized to review this dataset '); consentLabel.append(consent);
  const file=el('input'); file.type='file'; file.accept='.json,application/json';
  const fileLabel=el('label','Observation JSON array '); fileLabel.append(file);
  const field=(label,value,type='text')=>{const wrap=el('label',label+' '),input=el('input');
    input.type=type;input.value=value;wrap.append(input);return [wrap,input];};
  const [faultLabel,fault]=field('Fault','signal-timeout');
  const [baseLabel,base]=field('Baseline version','1.0.0');
  const [candidateLabel,candidate]=field('Candidate version','2.0.0');
  const [sampleLabel,sample]=field('Minimum paired sample','20','number');sample.min='1';
  const [increaseLabel,increase]=field('Maximum rate increase','0.05','number');
  increase.min='0';increase.max='1';increase.step='0.01';
  const stageLabel=el('label','Rollout stage '),stage=el('select');
  for(const name of ['pilot','canary','limited']){const o=el('option',name);o.value=name;stage.append(o);}
  stageLabel.append(stage);
  const previousLabel=el('label','Previous stage reviewed '),previous=el('input');previous.type='checkbox';previousLabel.append(previous);
  const status=el('p');status.setAttribute('role','status');
  const output=el('pre');output.tabIndex=0;
  const run=el('button','Review candidate'),save=el('button','Export review');
  run.type=save.type='button';save.disabled=true;
  let report=null, generation=0;
  const clear=()=>{generation++;report=null;save.disabled=true;output.textContent='';status.textContent='';};
  for(const control of [consent,file,fault,base,candidate,sample,increase,stage,previous])control.addEventListener('change',clear);
  run.onclick=async()=>{
    clear(); const current=generation;
    try {
      if(!consent.checked || !file.files?.[0])throw Error('Select an authorized dataset first');
      const selected=file.files[0];if(selected.size>10000000)throw Error('Dataset exceeds 10 MB');
      const rows=JSON.parse(await selected.text());if(current!==generation)return;
      const data=ingestFleetRows(rows,{authorized:consent.checked,origin:'SUPPLIED'});
      report=reviewFleetRollout(data,{fault:fault.value,baselineVersion:base.value,candidateVersion:candidate.value,
        minSample:Number(sample.value),maxIncrease:Number(increase.value),stage:stage.value,previousStageReviewed:previous.checked});
      output.textContent=JSON.stringify(report,null,2);status.textContent=report.recommendation;save.disabled=false;
    }catch(e){if(current===generation)status.textContent=e.message;}
  };
  save.onclick=()=>{if(!report)return;const url=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:'application/json'}));
    const a=el('a');a.href=url;a.download='fleet-rollout-review.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
  panel.append(title,note,consentLabel,fileLabel,faultLabel,baseLabel,candidateLabel,sampleLabel,increaseLabel,stageLabel,previousLabel,run,save,status,output);
  host.append(panel);return panel;
}
