/* SPDX-License-Identifier: MIT */
// Format compatibility records and validation for automotive data formats.
// Tracks supported formats, parse/write capabilities, and compatibility status.
// All operations are in-memory with simulated basis labels.
const check=(ok,msg)=>{if(!ok)throw new TypeError(msg);};
const txt=(x,max=256)=>typeof x==='string'&&x.length>0&&x.length<=max&&!/[\x00-\x1f\x7f]/.test(x);
const copy=x=>JSON.parse(JSON.stringify(x));
export const BASIS='simulated';
export const ISOLATION='VIRTUAL-ONLY';

// Format support levels.
export const SUPPORT_LEVELS=Object.freeze({
 FULL:'full', // Complete read/write support
 PARSE_ONLY:'parse-only', // Read support only
 WRITE_ONLY:'write-only', // Write support only
 BOUNDED:'bounded', // Limited subset support
 NOT_SUPPORTED:'not-supported', // No support
 FEASIBILITY_PENDING:'feasibility-pending' // Awaiting feasibility verification
});

// Format registry (bounded subset).
export const FORMAT_REGISTRY=Object.freeze([
 {name:'DBC',category:'network-description',parse:SUPPORT_LEVELS.BOUNDED,write:SUPPORT_LEVELS.BOUNDED,
  module:'lab/dbc-profile.mjs',notes:'Bounded subset: little-endian, 11-bit IDs, DLC≤8'},
 {name:'LDF',category:'network-description',parse:SUPPORT_LEVELS.BOUNDED,write:SUPPORT_LEVELS.BOUNDED,
  module:'lab/legacy-format-metadata.mjs',notes:'Bounded subset: unconditional LIN frames'},
 {name:'ARXML',category:'network-description',parse:SUPPORT_LEVELS.BOUNDED,write:SUPPORT_LEVELS.NOT_SUPPORTED,
  module:'lab/dbc-profile.mjs',notes:'Bounded CAN subset only'},
 {name:'FIBEX',category:'network-description',parse:SUPPORT_LEVELS.NOT_SUPPORTED,write:SUPPORT_LEVELS.NOT_SUPPORTED,
  module:null,notes:'Not implemented'},
 {name:'A2L',category:'calibration',parse:SUPPORT_LEVELS.BOUNDED,write:SUPPORT_LEVELS.BOUNDED,
  module:'lab/comm-a2l.mjs',notes:'Bounded metadata extraction'},
 {name:'MDF',category:'measurement',parse:SUPPORT_LEVELS.NOT_SUPPORTED,write:SUPPORT_LEVELS.NOT_SUPPORTED,
  module:null,notes:'Metadata sniffing only (lab/legacy-format-metadata.mjs)'},
 {name:'MF4',category:'measurement',parse:SUPPORT_LEVELS.NOT_SUPPORTED,write:SUPPORT_LEVELS.NOT_SUPPORTED,
  module:null,notes:'Not implemented'},
 {name:'ASC',category:'trace',parse:SUPPORT_LEVELS.BOUNDED,write:SUPPORT_LEVELS.BOUNDED,
  module:'lab/comm-asc.mjs',notes:'Bounded CAN/LIN trace format'},
 {name:'BLF',category:'trace',parse:SUPPORT_LEVELS.NOT_SUPPORTED,write:SUPPORT_LEVELS.NOT_SUPPORTED,
  module:null,notes:'Metadata sniffing only'},
 {name:'PCAP',category:'trace',parse:SUPPORT_LEVELS.BOUNDED,write:SUPPORT_LEVELS.BOUNDED,
  module:'lab/comm-pcap.mjs',notes:'Bounded PCAP with SocketCAN support'},
 {name:'CSV',category:'data',parse:SUPPORT_LEVELS.NOT_SUPPORTED,write:SUPPORT_LEVELS.BOUNDED,
  module:'lab/comm-exporters.mjs',notes:'Write support via exporters'},
 {name:'JSON',category:'data',parse:SUPPORT_LEVELS.NOT_SUPPORTED,write:SUPPORT_LEVELS.BOUNDED,
  module:'lab/comm-exporters.mjs',notes:'Write support via exporters'},
 {name:'XML',category:'data',parse:SUPPORT_LEVELS.NOT_SUPPORTED,write:SUPPORT_LEVELS.BOUNDED,
  module:'lab/comm-exporters.mjs',notes:'Write support via exporters'},
 {name:'YAML',category:'data',parse:SUPPORT_LEVELS.NOT_SUPPORTED,write:SUPPORT_LEVELS.BOUNDED,
  module:'lab/comm-exporters.mjs',notes:'Write support via exporters'},
 {name:'Protobuf',category:'binary',parse:SUPPORT_LEVELS.BOUNDED,write:SUPPORT_LEVELS.BOUNDED,
  module:'lab/comm-protobuf.mjs',notes:'Bounded codec: varint, length-delimited, fixed-width'},
 {name:'C Header',category:'code-generation',parse:SUPPORT_LEVELS.NOT_SUPPORTED,write:SUPPORT_LEVELS.BOUNDED,
  module:'lab/comm-exporters.mjs',notes:'Measurement definition export'},
 {name:'ZARC-native',category:'contract',parse:SUPPORT_LEVELS.BOUNDED,write:SUPPORT_LEVELS.BOUNDED,
  module:'lab/comm-zarc-native.mjs',notes:'Batch contract exchange validation'}
]);

/** Get format compatibility summary. */
export function formatCompatibilitySummary(){
 const byCategory={};
 for(const format of FORMAT_REGISTRY){
  if(!byCategory[format.category]) byCategory[format.category]=[];
  byCategory[format.category].push(format.name);
 }

 const supported=FORMAT_REGISTRY.filter(f=>f.parse!==SUPPORT_LEVELS.NOT_SUPPORTED||f.write!==SUPPORT_LEVELS.NOT_SUPPORTED);
 const parseOnly=FORMAT_REGISTRY.filter(f=>f.parse!==SUPPORT_LEVELS.NOT_SUPPORTED&&f.write===SUPPORT_LEVELS.NOT_SUPPORTED);
 const writeOnly=FORMAT_REGISTRY.filter(f=>f.parse===SUPPORT_LEVELS.NOT_SUPPORTED&&f.write!==SUPPORT_LEVELS.NOT_SUPPORTED);
 const notSupported=FORMAT_REGISTRY.filter(f=>f.parse===SUPPORT_LEVELS.NOT_SUPPORTED&&f.write===SUPPORT_LEVELS.NOT_SUPPORTED);

 return Object.freeze({schema:'zarc-studio.format-compatibility/1',interpretation:'format compatibility summary',
  totalFormats:FORMAT_REGISTRY.length,
  supportedCount:supported.length,
  parseOnlyCount:parseOnly.length,
  writeOnlyCount:writeOnly.length,
  notSupportedCount:notSupported.length,
  byCategory:copy(byCategory),
  supported:copy(supported.map(f=>f.name)),
  notSupported:copy(notSupported.map(f=>f.name)),
  basis:BASIS,isolation:ISOLATION});
}

/** Validate format support for a specific operation. */
export function validateFormatSupport({formatName,operation}){
 check(txt(formatName),'Invalid format name');
 check(['parse','write'].includes(operation),'Invalid operation');
 const format=FORMAT_REGISTRY.find(f=>f.name===formatName);
 if(!format){
  return Object.freeze({schema:'zarc-studio.format-validation/1',interpretation:'format support validation',
   formatName,operation,supported:false,reason:'Format not in registry'});
 }
 const supportLevel=operation==='parse'?format.parse:format.write;
 const supported=supportLevel!==SUPPORT_LEVELS.NOT_SUPPORTED;
 return Object.freeze({schema:'zarc-studio.format-validation/1',interpretation:'format support validation',
  formatName,operation,supported,supportLevel,
  reason:supported?'Supported':'Not supported',
  notes:format.notes});
}

/** Round-trip validation check for formats with both parse and write. */
export function roundTripValidation({formatName}){
 check(txt(formatName),'Invalid format name');
 const format=FORMAT_REGISTRY.find(f=>f.name===formatName);
 if(!format){
  return Object.freeze({schema:'zarc-studio.round-trip-validation/1',interpretation:'round-trip validation',
   formatName,valid:false,reason:'Format not in registry'});
 }
 const canRoundTrip=format.parse!==SUPPORT_LEVELS.NOT_SUPPORTED&&format.write!==SUPPORT_LEVELS.NOT_SUPPORTED;
 return Object.freeze({schema:'zarc-studio.round-trip-validation/1',interpretation:'round-trip validation',
  formatName,valid:canRoundTrip,
  parseSupport:format.parse,writeSupport:format.write,
  reason:canRoundTrip?'Round-trip supported':'Missing parse or write support'});
}