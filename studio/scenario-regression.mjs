/* Local synthetic regression review. No qualification, signatures or native control. */
import {validate} from '../lab/domain.mjs';
import {expandScenario,validateScenarioAssertions,evaluateScenarioAssertions} from './analysis.mjs';
const label='Synthetic internal candidate; not formal verification';
const fields=Object.freeze({speed:'m/s',acceleration:'m/s²',position:'m',heading:'rad',energy:'kWh'});
const json=value=>JSON.stringify(value);
export function admitScenarioRun(report){
 if(!report||typeof report!=='object'||Array.isArray(report)||report.classification!==label||typeof report.runId!=='string'||!/^[A-Za-z0-9._-]{1,64}$/.test(report.runId)||!['acceleration','brake','wet','custom'].includes(report.scenario))throw Error('Use an exported synthetic scenario result with run identity');
 validate(report.project);
 const inputs=expandScenario(report.segments),review=report.assertionReview;
 if(!Array.isArray(review?.results))throw Error('Missing scenario assertion review');
 const definitions=validateScenarioAssertions(Array.from(review.results,r=>({testId:r?.testId,field:r?.field,min:r?.min,max:r?.max})));
 const actual=evaluateScenarioAssertions(definitions,report.output,inputs.length);
 if(json(actual)!==json(review))throw Error('Recorded assertion review does not match retained final state');
 if(!report.output.final.model.vehicle||typeof report.output.final.model.vehicle!=='object'||Array.isArray(report.output.final.model.vehicle))throw Error('Missing final vehicle state');
 return {report,inputs,definitions};
}
export function compareScenarioRuns(baseline,current){
 const left=admitScenarioRun(baseline),right=admitScenarioRun(current);
 if(baseline.runId===current.runId)throw Error('Select two distinct scenario runs');
 if(json(baseline.project)!==json(current.project))throw Error('Exact serialized project configuration differs');
 if(json(left.inputs)!==json(right.inputs))throw Error('Expanded scenario stimuli differ');
 if(json(left.definitions)!==json(right.definitions))throw Error('Expected assertion definitions differ');
 const a=baseline.output.final.model.vehicle,b=current.output.final.model.vehicle;
 const rows=Object.entries(fields).map(([field,unit])=>{
  const av=Object.hasOwn(a,field)&&Number.isFinite(a[field])?a[field]:null,bv=Object.hasOwn(b,field)&&Number.isFinite(b[field])?b[field]:null;
  return {field,unit,baseline:av,current:bv,delta:av===null||bv===null||!Number.isFinite(bv-av)?null:bv-av,status:av===null||bv===null?'NOT RUN':av===bv?'MATCH':'DIFFERENT'};
 });
 const retainedFramesMatch=json(baseline.output.frames)===json(current.output.frames),finalSnapshotMatch=json(baseline.output.final)===json(current.output.final);
 const status=rows.some(r=>r.status==='DIFFERENT')||!retainedFramesMatch||!finalSnapshotMatch?'DIFFERENT':rows.some(r=>r.status==='NOT RUN')?'NOT RUN':'MATCH';
 return {schema:'zarc-studio.synthetic-regression/1',classification:'LOCAL_SYNTHETIC_COMPARISON_NOT_QUALIFICATION',baselineRunId:baseline.runId,currentRunId:current.runId,status,rows,retainedFramesMatch,finalSnapshotMatch,retainedFrames:current.output.frames.length,droppedFrames:current.output.dropped,assertionStatus:{baseline:baseline.assertionReview.status,current:current.assertionReview.status},limitations:['Exact serialized project, expanded stimuli and assertion definitions must match.','Only the retained frame suffix and final snapshot are compared; dropped frames are not verified.','Imported results are user-supplied records; matching is not independent execution, authenticity, or product acceptance.']};
}
export async function buildScenarioRegressionPackage(baseline,current,subtle=globalThis.crypto?.subtle){
 const comparison=compareScenarioRuns(baseline,current);
 if(typeof subtle?.digest!=='function')throw Error('SHA-256 unavailable; evidence package not exported');
 const files={'baseline.json':JSON.stringify(baseline,null,2),'current.json':JSON.stringify(current,null,2),'comparison.json':JSON.stringify(comparison,null,2)};
 const encoder=new TextEncoder(),manifest=[];let total=0;
 for(const [name,content] of Object.entries(files)){
  const bytes=encoder.encode(content);total+=bytes.length;if(total>32000000)throw Error('Evidence package exceeds 32 MB embedded content limit');
  const hash=await subtle.digest('SHA-256',bytes);
  if(hash.byteLength!==32)throw Error('Invalid SHA-256 digest');
  manifest.push({name,bytes:bytes.length,sha256:Array.from(new Uint8Array(hash),v=>v.toString(16).padStart(2,'0')).join('')});
 }
 return {schema:'zarc-studio.synthetic-regression-package/1',classification:'UNSIGNED_LOCAL_SYNTHETIC_RECORDS',encoding:'UTF-8 encoded embedded JSON text; not original imported file bytes',manifest,files};
}
