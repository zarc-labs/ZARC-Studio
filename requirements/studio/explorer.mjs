import {buildTrace,filterRows,exportCsv} from './trace-model.mjs';
const $=id=>document.getElementById(id);
const read=async name=>{const response=await fetch(new URL('../'+name+'.json',import.meta.url));if(!response.ok)throw Error(name+': HTTP '+response.status);return response.json()};
const cell=(tr,value)=>{const td=document.createElement('td');td.textContent=value;tr.append(td);return td};
const download=(name,body,type)=>{const url=URL.createObjectURL(new Blob([body],{type}));const a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000)};
try{
 const model=buildTrace(...await Promise.all(['register','trace','evidence','features','upstream-baseline'].map(read)));
 const c=model.counts;
 $('status').textContent=model.version+' | '+c.requirements+' Studio requirements; '+c.evidenceRecords+' evidence records; '+c.missingEvidence+' without evidence records; '+c.upstreamLinked+'/'+c.upstreamRequirements+' upstream feature-linked; upstream approval '+model.upstreamApproval+'; allocation '+model.upstreamAllocation;
 for(const d of [...new Set(model.rows.map(r=>r.domain))].sort()){const o=document.createElement('option');o.value=d;o.textContent=d;$('domain').append(o)}
 const current=()=>filterRows(model.rows,{query:$('query').value,domain:$('domain').value,gap:$('gap').value});
 const render=()=>{
  const rows=current();$('count').textContent=rows.length+' of '+c.requirements+' requirements';$('rows').replaceChildren();$('details').textContent='Select a requirement to inspect its evidence and links.';
  for(const r of rows){const tr=document.createElement('tr');const td=cell(tr,'');const b=document.createElement('button');b.textContent=r.id;b.addEventListener('click',()=>{$('details').textContent=JSON.stringify(r,null,2)});td.append(b);cell(tr,r.domain);cell(tr,r.status+' / '+r.recordedEvidence);cell(tr,r.verificationId);cell(tr,[...r.featureIds,...r.gaps].join(', ')||'—');$('rows').append(tr)}
 };
 for(const r of model.upstreamRows){const tr=document.createElement('tr');cell(tr,r.id);cell(tr,r.featureIds.join(', ')||'—');cell(tr,r.disposition);$('upstream').append(tr)}
 for(const id of ['query','domain','gap'])$(id).addEventListener('input',render);
 $('csv').addEventListener('click',()=>download('studio-trace.csv',exportCsv(current()),'text/csv;charset=utf-8'));
 $('json').addEventListener('click',()=>download('studio-trace.json',JSON.stringify({version:model.version,traceStatus:model.traceStatus,upstreamAllocation:model.upstreamAllocation,upstreamApproval:model.upstreamApproval,rows:current()},null,2),'application/json'));
 $('controls').hidden=false;render();
}catch(error){$('status').textContent='Cannot load trace records: '+error.message}
