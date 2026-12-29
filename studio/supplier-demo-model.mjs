// SPDX-License-Identifier: Apache-2.0
// Illustrative supplier contracts. These are demo fixtures, not OAIF declarations.
export const SUPPLIERS = Object.freeze({
  reference: Object.freeze({name:'Reference supplier',semantic:'battery.cell.temperature',unit:'Cel',type:'number'}),
  alternate: Object.freeze({name:'Alternate supplier',semantic:'battery.cell.temperature',unit:'K',type:'number'}),
  incompatible: Object.freeze({name:'Incompatible supplier',semantic:'battery.coolant.temperature',unit:'Cel',type:'number'})
});
export const REQUIREMENT = Object.freeze({semantic:'battery.cell.temperature',unit:'Cel',type:'number',maxAgeMs:500});
export function assessContract(source, target=REQUIREMENT){
  if(!source || source.semantic!==target.semantic) return {status:'rejected',reason:'Semantic identity differs'};
  if(source.type!==target.type) return {status:'rejected',reason:'Data type differs'};
  if(source.unit===target.unit) return {status:'compatible',reason:'Identity mapping',convert:v=>v};
  if(source.unit==='K' && target.unit==='Cel') return {status:'converted',reason:'Kelvin to Celsius',convert:v=>v-273.15};
  return {status:'rejected',reason:'No supported unit conversion'};
}
export function evaluateSample(source,{value,ageMs=0,quality='valid'},target=REQUIREMENT){
  const mapping=assessContract(source,target);
  if(!mapping.convert) return {status:'rejected',reason:mapping.reason,value:null};
  if(quality!=='valid'||!Number.isFinite(value)||!Number.isFinite(ageMs)||ageMs<0)
    return {status:'unavailable',reason:'Invalid sample',value:null};
  if(ageMs>target.maxAgeMs) return {status:'stale',reason:'Freshness limit exceeded',value:null};
  return {status:'valid',reason:mapping.reason,value:mapping.convert(value),unit:target.unit};
}
export function runSupplierDemo(supplier='alternate',fault='none'){
  const source=SUPPLIERS[supplier];
  if(!source || !['none','stale','missing'].includes(fault)) throw Error('Unknown demo selection');
  const sample={value:source.unit==='K'?318.15:45,ageMs:fault==='stale'?900:100,quality:fault==='missing'?'missing':'valid'};
  const mapping=assessContract(source);
  const result=evaluateSample(source,sample);
  return {schema:'zarc.studio.supplier-demo/1',classification:'Synthetic illustrative fixture',
    supplier,source,target:REQUIREMENT,sample,
    compatibility:{status:mapping.status,reason:mapping.reason},result,
    limitation:'Demonstration rules only. No OAIF conformance, physical ECU or safety approval is asserted.'};
}
