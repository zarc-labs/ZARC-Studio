// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* Local synthetic regression review. No qualification, signatures or native control. */
import {validate} from '../lab/domain.mjs';
import {expandScenario,validateScenarioAssertions,evaluateScenarioAssertions} from './analysis.mjs';
export const MAX_REGRESSION_PACKAGE_BYTES=72000000;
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
// Optional final-value review is separate from exact snapshot/frame equality.
// Absolute limits use the field unit. Relative limits scale by baseline magnitude.
function reviewTolerance(rows,policy){
 if(!policy||typeof policy!=='object'||Array.isArray(policy)||!Object.keys(policy).length)throw Error('Expected nonempty tolerance policy');
 const tolerances={},results=[];
 for(const field of Object.keys(policy).sort()){
  const entry=policy[field];
  if(!Object.hasOwn(fields,field)||!exactKeys(entry,['absolute','relative'])||
     !Number.isFinite(entry.absolute)||entry.absolute<0||
     !Number.isFinite(entry.relative)||entry.relative<0||entry.relative>1)throw Error('Invalid tolerance for '+field);
  const {absolute,relative}=entry,row=rows.find(r=>r.field===field);
  const limit=row.baseline===null?null:Math.max(absolute,relative*Math.abs(row.baseline));
  tolerances[field]={absolute,relative};
  results.push({field,unit:row.unit,limit,status:row.delta===null?'NOT RUN':Math.abs(row.delta)<=limit?'WITHIN':'OUTSIDE'});
 }
 return {tolerances,results,status:results.some(r=>r.status==='OUTSIDE')?'OUTSIDE':results.some(r=>r.status==='NOT RUN')?'NOT RUN':'WITHIN'};
}
export function compareScenarioRuns(baseline,current,tolerances=undefined){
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
 return {schema:'zarc-studio.synthetic-regression/1',classification:'LOCAL_SYNTHETIC_COMPARISON_NOT_QUALIFICATION',baselineRunId:baseline.runId,currentRunId:current.runId,status,rows,...(tolerances===undefined?{}:{numericReview:reviewTolerance(rows,tolerances)}),retainedFramesMatch,finalSnapshotMatch,retainedFrames:current.output.frames.length,droppedFrames:current.output.dropped,assertionStatus:{baseline:baseline.assertionReview.status,current:current.assertionReview.status},limitations:['Exact serialized project, expanded stimuli and assertion definitions must match.','Only the retained frame suffix and final snapshot are compared; dropped frames are not verified.','Imported results are user-supplied records; matching is not independent execution, authenticity, or product acceptance.']};
}
export async function buildScenarioRegressionPackage(baseline,current,subtle=globalThis.crypto?.subtle,tolerances=undefined){
 const comparison=compareScenarioRuns(baseline,current,tolerances);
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

// Verify the embedded UTF-8 bytes before interpreting any report. A consistent
// unsigned package is not authenticated, independently executed, or accepted.
const packageNames=Object.freeze(['baseline.json','current.json','comparison.json']);
const exactKeys=(value,keys)=>value!==null&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).length===keys.length&&keys.every(k=>Object.hasOwn(value,k));
export async function verifyScenarioRegressionPackage(pkg,subtle=globalThis.crypto?.subtle){
 if(!exactKeys(pkg,['schema','classification','encoding','manifest','files'])||pkg.schema!=='zarc-studio.synthetic-regression-package/1'||pkg.classification!=='UNSIGNED_LOCAL_SYNTHETIC_RECORDS'||pkg.encoding!=='UTF-8 encoded embedded JSON text; not original imported file bytes'||!exactKeys(pkg.files,packageNames)||!Array.isArray(pkg.manifest)||pkg.manifest.length!==packageNames.length)throw Error('Invalid unsigned scenario evidence package');
 if(typeof subtle?.digest!=='function')throw Error('SHA-256 unavailable; evidence package not verified');
 const encoder=new TextEncoder(),entries=new Map(),files=new Map();let total=0;
 // Copy the admitted strings and expected manifest fields before awaiting
 // digests, so asynchronous mutation cannot change the verification inputs.
 for(const row of pkg.manifest){
  if(!exactKeys(row,['name','bytes','sha256'])||!packageNames.includes(row.name)||entries.has(row.name)||!Number.isSafeInteger(row.bytes)||row.bytes<1||row.bytes>32000000||typeof row.sha256!=='string'||!/^[a-f0-9]{64}$/.test(row.sha256))throw Error('Invalid or duplicate package manifest entry');
  entries.set(row.name,{name:row.name,bytes:row.bytes,sha256:row.sha256});
 }
 for(const name of packageNames){
  const content=pkg.files[name];if(typeof content!=='string'||content.length>32000000)throw Error('Invalid embedded evidence record');
  const bytes=encoder.encode(content);total+=bytes.length;if(total>32000000)throw Error('Evidence package exceeds 32 MB embedded content limit');
  if(bytes.length!==entries.get(name).bytes)throw Error('Embedded byte length differs: '+name);
  files.set(name,{content,bytes});
 }
 const verified=[];
 for(const name of packageNames){
  const hash=await subtle.digest('SHA-256',files.get(name).bytes);
  if(hash.byteLength!==32)throw Error('Invalid SHA-256 digest');
  const actual=Array.from(new Uint8Array(hash),v=>v.toString(16).padStart(2,'0')).join('');
  if(actual!==entries.get(name).sha256)throw Error('Embedded SHA-256 differs: '+name);
  verified.push(entries.get(name));
 }
 const read=name=>JSON.parse(files.get(name).content),embedded=read('comparison.json');
 const comparison=compareScenarioRuns(read('baseline.json'),read('current.json'),embedded?.numericReview?.tolerances);
 if(json(comparison)!==json(embedded))throw Error('Embedded comparison differs from recomputed retained results');
 return {schema:'zarc-studio.synthetic-regression-package-review/1',classification:'UNSIGNED_CONTENT_CONSISTENCY_ONLY',integrity:'VERIFIED',authenticity:'NOT VERIFIED',execution:'NOT VERIFIED',acceptance:'NOT RUN',manifest:verified,comparison};
}
