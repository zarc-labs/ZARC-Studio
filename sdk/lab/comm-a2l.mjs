/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// Virtual A2L (ASAP2) format parser for bounded metadata extraction.
// Extracts measurement, characteristic, and memory layout metadata from
// A2L files. Bounded subset: no conformance claim for full A2L specification.
// All parsing is in-memory with simulated basis labels.
const check=(ok,msg)=>{if(!ok)throw new TypeError(msg);};
const txt=(x,max=256)=>typeof x==='string'&&x.length>0&&x.length<=max&&!/[\x00-\x1f\x7f]/.test(x);
const copy=x=>JSON.parse(JSON.stringify(x));
export const BASIS='simulated';
export const ISOLATION='VIRTUAL-ONLY';

// A2L data types (subset).
export const A2L_DATA_TYPES=Object.freeze({
 UBYTE:'UBYTE',SBYTE:'SBYTE',UWORD:'UWORD',SWORD:'SWORD',
 ULONG:'ULONG',SLONG:'SLONG',FLOAT32_IEEE:'FLOAT32_IEEE',FLOAT64_IEEE:'FLOAT64_IEEE'});

// A2L byte orders.
export const A2L_BYTE_ORDERS=Object.freeze({
 MOST_INTEL:'1', // Intel/Motorola byte order
 MSB_LAST:'2' // MSB first
});

/** Parse an A2L file (bounded subset, text format). */
export function parseA2l({content}){
 check(txt(content),'Invalid A2L content');
 const measurements=[];
 const characteristics=[];
 const memoryLayouts=[];
 const modCommon=[];

 // Simple line-by-line parsing for key structures.
 const lines=content.split('\n');
 let currentBlock=null;
 let currentType=null;

 for(let i=0;i<lines.length;i++){
  const line=lines[i].trim();

  // Detect MOD_COMMON blocks.
  if(line.startsWith('MOD_COMMON')||line.includes('MOD_COMMON')){
   currentBlock='MOD_COMMON';
   currentType=null;
   continue;
  }

  // Detect BLOCK structures.
  if(line.startsWith('BLOCK')||line.includes('BLOCK')){
   if(line.includes('MEASUREMENT')){
    currentBlock='MEASUREMENT';
    currentType='MEASUREMENT';
   }else if(line.includes('CHARACTERISTIC')){
    currentBlock='CHARACTERISTIC';
    currentType='CHARACTERISTIC';
   }else if(line.includes('MEMORY_LAYOUT')){
    currentBlock='MEMORY_LAYOUT';
    currentType='MEMORY_LAYOUT';
   }
   continue;
  }

  // Extract key-value pairs.
  const kvMatch=line.match(/^(\w+)\s+(.+)$/);
  if(kvMatch&&!line.startsWith('END')){
   const [,key,value]=kvMatch;

   if(currentBlock==='MEASUREMENT'&&key==='MEASUREMENT'){
    const nameMatch=value.match(/([A-Z_][A-Z0-9_]*)/i);
    if(nameMatch){
     measurements.push({name:nameMatch[1],line:i});
    }
   }

   if(currentBlock==='CHARACTERISTIC'&&key==='CHARACTERISTIC'){
    const nameMatch=value.match(/([A-Z_][A-Z0-9_]*)/i);
    if(nameMatch){
     characteristics.push({name:nameMatch[1],line:i});
    }
   }

   if(currentBlock==='MEMORY_LAYOUT'&&key==='MEMORY_LAYOUT'){
    const nameMatch=value.match(/([A-Z_][A-Z0-9_]*)/i);
    if(nameMatch){
     memoryLayouts.push({name:nameMatch[1],line:i});
    }
   }

   if(currentBlock==='MOD_COMMON'){
    modCommon.push({key,value,line:i});
   }
  }

  // Detect END BLOCK.
  if(line.startsWith('END')){
   currentBlock=null;
   currentType=null;
  }
 }

 return Object.freeze({schema:'zarc-studio.a2l-parse/1',interpretation:'bounded A2L parse (simulated)',
  measurementCount:measurements.length,
  characteristicCount:characteristics.length,
  memoryLayoutCount:memoryLayouts.length,
  measurements:copy(measurements),
  characteristics:copy(characteristics),
  memoryLayouts:copy(memoryLayouts),
  modCommon:copy(modCommon),
  basis:BASIS,isolation:ISOLATION});
}

/** Extract measurement addresses from A2L (bounded subset). The bounded parser
 * records measurement names and line numbers only; ASAP2 keeps ECU addresses
 * in MEMORY_SEGMENT/IF_DATA sections this parser does not read. Unknown is
 * therefore reported as null with resolved:false — never a zero placeholder a
 * consumer could act on as a real pin. */
export function extractMeasurementAddresses({a2lResult}){
 check(a2lResult&&a2lResult.schema==='zarc-studio.a2l-parse/1','Invalid A2L parse result');
 const measurements=a2lResult.measurements.map(m=>({
  name:m.name,
  address:null, // ECU address is outside the bounded parsed subset.
  dataType:null, // Not recorded by the bounded parser for this schema.
  byteOrder:null,
  resolved:false
 }));
 return Object.freeze({schema:'zarc-studio.a2l-measurement-addr/1',interpretation:'bounded A2L measurement addresses (simulated)',
  measurementCount:measurements.length,
  resolvedCount:measurements.filter(m=>m.resolved).length,
  measurements:copy(measurements),
  basis:BASIS,isolation:ISOLATION});
}

/** Generate a minimal A2L skeleton for virtual ECU (bounded subset). */
export function generateA2lSkeleton({ecuId,measurements=[],characteristics=[]}){
 check(txt(ecuId),'Invalid ECU ID');
 check(Array.isArray(measurements),'Measurements must be an array');
 check(Array.isArray(characteristics),'Characteristics must be an array');

 const lines=[];
 lines.push('ASAP2_VERSION 1 61');
 lines.push('');
 lines.push('BEGIN PROJECT '+ecuId);
 lines.push('');
 lines.push('  BEGIN MOD_COMMON');
 lines.push('    /b C:"1"');
 lines.push('  END MOD_COMMON');
 lines.push('');

 // Measurements.
 for(const meas of measurements){
  lines.push('  BEGIN MEASUREMENT');
  lines.push(`    /b '${meas.name||'MEASUREMENT'}' 'Measurement'`);
  lines.push(`    MEASUREMENT ${meas.name||'MEAS_' + lines.length}`);
  lines.push(`      DATATYPE ${meas.dataType||'ULONG'}`);
  lines.push(`      MEMORY_LAYOUT ${meas.memoryLayout||'ML_' + lines.length}`);
  lines.push('  END MEASUREMENT');
  lines.push('');
 }

 // Characteristics.
 for(const char of characteristics){
  lines.push('  BEGIN CHARACTERISTIC');
  lines.push(`    /b '${char.name||'CHARACTERISTIC'}' 'Characteristic'`);
  lines.push(`    CHARACTERISTIC ${char.name||'CHAR_' + lines.length}`);
  lines.push(`      DATATYPE ${char.dataType||'UBYTE'}`);
  lines.push(`      MEMORY_LAYOUT ${char.memoryLayout||'ML_' + lines.length}`);
  lines.push('  END CHARACTERISTIC');
  lines.push('');
 }

 lines.push('END PROJECT');

 return Object.freeze({schema:'zarc-studio.a2l-skeleton/1',interpretation:'A2L skeleton generator (simulated)',
  ecuId,measurementCount:measurements.length,characteristicCount:characteristics.length,
  content:lines.join('\n'),
  basis:BASIS,isolation:ISOLATION});
}

/** Validate A2L structure (bounded subset). */
export function validateA2lStructure({a2lResult}){
 check(a2lResult&&a2lResult.schema==='zarc-studio.a2l-parse/1','Invalid A2L parse result');
 const issues=[];

 if(a2lResult.measurementCount===0&&a2lResult.characteristicCount===0){
  issues.push('No measurements or characteristics found');
 }

 if(a2lResult.modCommon.length===0){
  issues.push('No MOD_COMMON section found');
 }

 return Object.freeze({schema:'zarc-studio.a2l-validation/1',interpretation:'bounded A2L validation (simulated)',
  valid:issues.length===0,
  issues:copy(issues),
  measurementCount:a2lResult.measurementCount,
  characteristicCount:a2lResult.characteristicCount,
  basis:BASIS,isolation:ISOLATION});
}