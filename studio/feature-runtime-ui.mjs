// SPDX-License-Identifier: Apache-2.0
// Controls are attached to the existing vehicle demonstration session.
export function mountFeatureControls(host,runtime,refresh){
  const el=(tag,text='')=>{const n=document.createElement(tag);n.textContent=text;return n;};
  const panel=el('details'),status=el('p','Ready'),output=el('pre');
  panel.append(el('summary','Software-defined feature activation'),
    el('p','Behavioural feature services use the current virtual vehicle. Start the vehicle before activation. Resource budgets are illustrative.'));
  status.setAttribute('role','status');output.tabIndex=0;
  const show=()=>{if(panel.open)output.textContent=JSON.stringify(runtime.view(),null,2);};
  panel.ontoggle=show;
  function action(label,fn){
    const button=el('button',label);button.type='button';
    button.onclick=()=>{try{fn();status.textContent='Complete';}catch(e){status.textContent=e.message;}show();refresh();};
    panel.append(button);
  }
  for(const id of Object.keys(runtime.catalog)){
    action('Activate '+id,()=>runtime.activate(id));
    action('Disable '+id,()=>runtime.disable(id));
  }
  const label=el('label','Cabin target °C '),target=el('input');
  target.type='number';target.min='16';target.max='30';target.step='0.5';target.value='20';label.append(target);panel.append(label);
  action('Apply cabin target',()=>runtime.configure('cabin-comfort',{targetTemperature:Number(target.value)}));
  action('Check feature health',()=>runtime.step());
  action('Export feature evidence',()=>{
    const url=URL.createObjectURL(new Blob([JSON.stringify(runtime.export(),null,2)],{type:'application/json'}));
    const a=el('a');a.href=url;a.download='feature-activation-evidence.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  });
  panel.append(status,output);host.append(panel);
  output.textContent=JSON.stringify(runtime.view(),null,2);
  return {show};
}

