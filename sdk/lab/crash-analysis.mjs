/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* DBG-027 Crash analysis: target crash analysis on the virtual surface.
   A crash context is captured from declared virtual fault observations
   (register set, stack window, bounded memory snapshot), classified against
   explicit, documented virtual rules and projected into a report. Fail-closed:
   an incomplete context (missing registers, bad snapshot bytes, missing stack
   window) is refused with a stated reason instead of being guessed. Virtual
   only: no target hardware, no ELF/DWARF decoding and no certified cause
   claim; a rule match is a documented correlation, not a proof. */

export const CRASH_LIMITS=Object.freeze({maxRegisters:16,maxSnapshotSections:8,maxSnapshotBytesPerSection:4096,maxSnapshotBytes:32768,maxReasonLength:200});
export const CRASH_REGISTER_SET=Object.freeze(['r0','r1','r2','r3','r12','lr','pc','sp','xpsr']);
export const CRASH_CAUSES=Object.freeze(['stack-overflow','null-pointer-dereference','unaligned-access','unknown']);
export const CRASH_CLASSIFICATIONS=Object.freeze(['RULE_MATCHED','INCONCLUSIVE']);

const fail=message=>{throw new Error('Crash analysis: '+message);};
const check=(ok,message)=>{if(!ok)fail(message);};
const plain=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const exact=(value,keys)=>plain(value)&&Object.keys(value).length===keys.length&&keys.every(k=>Object.hasOwn(value,k));
const ident=value=>typeof value==='string'&&/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(value);
const uint=value=>Number.isSafeInteger(value)&&value>=0&&value<=0xffffffff;
const hexBytes=value=>{
 check(typeof value==='string'&&value.length>0&&value.length<=CRASH_LIMITS.maxSnapshotBytesPerSection*2&&/^[a-f0-9]+$/.test(value)&&value.length%2===0,'Invalid memory snapshot bytes; expected nonempty lowercase even-length hex');
 return value;
};

/* Capture a complete crash context from the virtual fault surface. Every
   field is required; anything missing or malformed is refused with the exact
   reason (INCOMPLETE_CRASH_CONTEXT). */
export function captureCrashContext({faultId,ecu,faultCode,registers,stack,memorySnapshot=[],declaredCause=null}={}){
 check(ident(faultId)&&ident(ecu),'Invalid fault or ECU identity');
 check(typeof faultCode==='string'&&faultCode.length>0&&faultCode.length<=64&&!/[\x00-\x1f\x7f]/.test(faultCode),'Invalid fault code');
 check(plain(registers),'INCOMPLETE_CRASH_CONTEXT: register set is missing');
 check(Object.keys(registers).length===CRASH_REGISTER_SET.length&&CRASH_REGISTER_SET.every(k=>Object.hasOwn(registers,k)),'INCOMPLETE_CRASH_CONTEXT: register set must be exactly '+CRASH_REGISTER_SET.join(', '));
 for(const name of CRASH_REGISTER_SET)check(uint(registers[name]),'INCOMPLETE_CRASH_CONTEXT: register '+name+' is not a uint32');
 check(exact(stack,['base','limit']),'INCOMPLETE_CRASH_CONTEXT: stack window is missing or malformed');
 check(uint(stack.base)&&uint(stack.limit)&&stack.base>stack.limit,'INCOMPLETE_CRASH_CONTEXT: stack window must satisfy base > limit');
 check(Array.isArray(memorySnapshot)&&memorySnapshot.length<=CRASH_LIMITS.maxSnapshotSections,'Invalid memory snapshot population');
 let total=0;
 const snapshot=memorySnapshot.map(section=>{
  check(exact(section,['name','baseAddress','bytesHex']),'Invalid memory snapshot section');
  check(ident(section.name)&&uint(section.baseAddress),'Invalid memory snapshot identity');
  const bytesHex=hexBytes(section.bytesHex);
  total+=bytesHex.length/2;
  check(total<=CRASH_LIMITS.maxSnapshotBytes,'Memory snapshot exceeds the admitted byte budget');
  return Object.freeze({name:section.name,baseAddress:section.baseAddress,bytesHex});
 });
 check(declaredCause===null||(typeof declaredCause==='string'&&declaredCause.length<=CRASH_LIMITS.maxReasonLength),'Invalid declared cause');
 return Object.freeze({
  schema:'zarc-studio.crash-context/1',origin:'VIRTUAL',faultId,ecu,faultCode,
  registers:Object.freeze(Object.fromEntries(CRASH_REGISTER_SET.map(name=>[name,registers[name]]))),
  stack:Object.freeze({base:stack.base,limit:stack.limit}),
  memorySnapshot:snapshot,declaredCause,acceptance:'NOT RUN'
 });
}

/* Explicit documented rules, applied in order; the first match decides.
   A declared cause that disagrees with the rules is reported as a visible
   disagreement, never silently overridden. */
export function classifyCrashCause(context){
 check(plain(context)&&context.schema==='zarc-studio.crash-context/1'&&context.origin==='VIRTUAL','Invalid crash context');
 const {pc,sp}=context.registers;
 let cause='unknown',rule='no-matching-rule';
 if(pc===0){cause='null-pointer-dereference';rule='pc-null';}
 else if(sp<context.stack.limit){cause='stack-overflow';rule='sp-below-stack-limit';}
 else if(sp%4!==0){cause='unaligned-access';rule='sp-unaligned';}
 const matched=rule!=='no-matching-rule';
 return Object.freeze({
  schema:'zarc-studio.crash-classification/1',origin:'VIRTUAL',
  cause:matched?cause:'unknown',rule,
  classification:matched?'RULE_MATCHED':'INCONCLUSIVE',
  declaredCause:context.declaredCause,
  agreement:context.declaredCause===null?null:context.declaredCause===cause,
  method:'first matching documented virtual rule; pc-null, then sp-below-stack-limit, then sp-unaligned',
  acceptance:'NOT RUN'
 });
}

/* Report projection over an admitted context and classification. The memory
   snapshot is carried with a bounded preview; the full snapshot stays in the
   admitted context, and the report never claims more than rule-based virtual
   correlation. */
export function projectCrashReport(context,classification){
 check(plain(context)&&context.schema==='zarc-studio.crash-context/1','Invalid crash context');
 check(plain(classification)&&classification.schema==='zarc-studio.crash-classification/1'&&classification.origin==='VIRTUAL','Invalid crash classification');
 return Object.freeze({
  schema:'zarc-studio.crash-analysis-report/1',origin:'VIRTUAL',informationClass:'SIMULATED',
  faultId:context.faultId,ecu:context.ecu,faultCode:context.faultCode,
  registers:Object.freeze({...context.registers}),
  stack:Object.freeze({...context.stack}),
  classification:Object.freeze({...classification}),
  cause:classification.cause,rule:classification.rule,
  declaredCause:context.declaredCause,
  memorySnapshotPreview:context.memorySnapshot.map(s=>Object.freeze({name:s.name,baseAddress:s.baseAddress,sizeBytes:s.bytesHex.length/2,previewHex:s.bytesHex.slice(0,64)})),
  memorySnapshotSections:context.memorySnapshot.length,
  acceptance:'NOT RUN',
  interpretation:'RULE_BASED_VIRTUAL_CRASH_ANALYSIS_ONLY',
  targetClass:'virtual',
  note:'Documented virtual rules over a captured virtual crash context; a rule match is a correlation, not proof, and no target hardware was involved.'
 });
}

export function analyzeVirtualCrash(input){
 const context=captureCrashContext(input);
 const classification=classifyCrashCause(context);
 return projectCrashReport(context,classification);
}