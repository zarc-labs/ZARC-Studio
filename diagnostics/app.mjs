/* SPDX-License-Identifier: MIT */
import {simulateDiagnosticBench} from './virtual-ecu.mjs';
import {parseDatasetText,buildReviewModel,compareDatasets,renderReview} from './view.mjs';
const $=id=>document.getElementById(id);
$('dataset').value=JSON.stringify({schema:'zarc-studio.synthetic-diagnostics/1',origin:'SYNTHETIC',datasetId:'example',ecus:[{id:'body',label:'Example body model',state:'UNKNOWN'}],definitions:[],faults:[],messages:[]},null,2);
function act(fn){$('output').replaceChildren();$('status').textContent='';try{fn();}catch(e){$('output').replaceChildren();$('status').textContent=e instanceof Error?e.message:'Dataset refused';}}
$('review').addEventListener('click',()=>act(()=>{renderReview($('output'),buildReviewModel(parseDatasetText($('dataset').value)));$('status').textContent='Offline review generated.';}));
$('compare').addEventListener('click',()=>act(()=>{const result=compareDatasets(parseDatasetText($('dataset').value),parseDatasetText($('comparison').value));const pre=document.createElement('pre');pre.textContent=JSON.stringify(result,null,2);$('output').append(pre);$('status').textContent='Offline comparison generated.';}));
$('simulate').addEventListener('click',()=>act(()=>{const dataset=simulateDiagnosticBench({schema:'zarc-studio.synthetic-ecu/1',datasetId:'thermal-demo',samples:[{timeMs:0,temperatureC:20,available:true},{timeMs:10,temperatureC:110,available:true},{timeMs:20,temperatureC:30,available:true}]});$('dataset').value=JSON.stringify(dataset,null,2);renderReview($('output'),buildReviewModel(dataset));$('status').textContent='Synthetic thermal scenario generated.';}));
