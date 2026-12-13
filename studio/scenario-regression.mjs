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
 const result={schema:'zarc-studio.synthetic-regression-package/1',classification:'UNSIGNED_LOCAL_SYNTHETIC_RECORDS',encoding:'UTF-8 encoded embedded JSON text; not original imported file bytes',manifest,files};if(encoder.encode(JSON.stringify(result,null,2)).length>MAX_REGRESSION_PACKAGE_BYTES)throw Error('Serialized evidence package exceeds import size limit');return result;
}

export const MAX_REGRESSION_PACKAGE_BYTES=64000000;
const packageNames=Object.freeze(['baseline.json','current.json','comparison.json']);
const exactKeys=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
/* Inspect exported packages without granting source authority or importing project state. */
export async function inspectScenarioRegressionPackage(text,subtle=globalThis.crypto?.subtle){
 if(typeof text!=='string'||text.length>MAX_REGRESSION_PACKAGE_BYTES||new TextEncoder().encode(text).length>MAX_REGRESSION_PACKAGE_BYTES)throw Error('Regression package exceeds admitted size');
 if(typeof subtle?.digest!=='function')throw Error('SHA-256 unavailable; package not inspected');
 const p=JSON.parse(text);
 if(!exactKeys(p,['schema','classification','encoding','manifest','files'])||p.schema!=='zarc-studio.synthetic-regression-package/1'||p.classification!=='UNSIGNED_LOCAL_SYNTHETIC_RECORDS'||p.encoding!=='UTF-8 encoded embedded JSON text; not original imported file bytes'||!exactKeys(p.files,packageNames)||!Array.isArray(p.manifest)||p.manifest.length!==packageNames.length)throw Error('Invalid unsigned regression package');
 const encoder=new TextEncoder(),names=new Set(),parsed={},verified=[];let total=0;
 for(const entry of p.manifest){
  if(!exactKeys(entry,['name','bytes','sha256'])||!packageNames.includes(entry.name)||names.has(entry.name)||!Number.isSafeInteger(entry.bytes)||entry.bytes<1||!/^[a-f0-9]{64}$/.test(entry.sha256)||typeof p.files[entry.name]!=='string')throw Error('Invalid or duplicate manifest entry');
  names.add(entry.name);const bytes=encoder.encode(p.files[entry.name]);total+=bytes.length;
  if(total>32000000||bytes.length!==entry.bytes)throw Error('Embedded content length or budget mismatch');
  const hash=await subtle.digest('SHA-256',bytes);
  if(hash.byteLength!==32||Array.from(new Uint8Array(hash),v=>v.toString(16).padStart(2,'0')).join('')!==entry.sha256)throw Error('Embedded content SHA-256 mismatch: '+entry.name);
  parsed[entry.name]=JSON.parse(p.files[entry.name]);verified.push({...entry});
 }
 const computed=compareScenarioRuns(parsed['baseline.json'],parsed['current.json']);
 if(json(computed)!==json(parsed['comparison.json']))throw Error('Embedded comparison differs from recomputed retained-record comparison');
 return {schema:'zarc-studio.synthetic-regression-inspection/1',classification:'UNSIGNED_CONTENT_CONSISTENCY_ONLY',integrity:'MATCH',sourceAuthentication:'NOT VERIFIED',execution:'NOT VERIFIED',acceptance:'NOT RUN',manifest:verified,comparison:computed};
}
