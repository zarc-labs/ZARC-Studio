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
// ---------------------------------------------------------------------------
// Protocol-version compatibility rules (mission §28, S28-18; W5-owned region).
// Bounded, deterministic rules over declared version/capability descriptors.
// These are modelling rules, not certification: they never claim standards
// conformance and never measure anything on a wire.
// ---------------------------------------------------------------------------

export const COMPAT_PROTOCOLS=Object.freeze(['someip-interface','can-family','uds-session','doip-activation']);

const ver=(x,label)=>{check(Number.isSafeInteger(x)&&x>=0&&x<=255,label+' must be a small integer version');return x;};

/** SOME/IP interface-version rule: major versions must match exactly (implicit
 * major-version conversion is forbidden, matching the fabric refusal); a
 * requested minor version must not exceed the offered minor version, so a
 * newer client never silently depends on behaviour the provider lacks. */
export function checkSomeIpInterfaceVersion({offeredMajor,offeredMinor,requestedMajor,requestedMinor}){
 ver(offeredMajor,'offeredMajor');ver(offeredMinor,'offeredMinor');
 ver(requestedMajor,'requestedMajor');ver(requestedMinor,'requestedMinor');
 const majorMatch=offeredMajor===requestedMajor;
 const minorOk=requestedMinor<=offeredMinor;
 const compatible=majorMatch&&minorOk;
 return Object.freeze({schema:'zarc-studio.protocol-compat-someip/1',interpretation:'bounded SOME/IP interface-version rule; not AUTOSAR conformance',
  protocol:'someip-interface',compatible,
  reason:compatible?'Major versions match and the requested minor version is offered':
   (!majorMatch?'Interface major-version mismatch; implicit conversion forbidden':'Requested minor version exceeds the offered minor version')});
}

/** CAN-family mixing rule over a declared network format: a CAN FD network
 * admits only FD-capable nodes; a classic CAN network admits only classic
 * nodes; FD nodes on a classic network are refused rather than downgraded. */
export function checkCanFamilyMixing({networkFormat,nodes}){
 check(networkFormat==='can'||networkFormat==='can-fd','Invalid CAN network format');
 check(Array.isArray(nodes)&&nodes.length>=1&&nodes.length<=64,'Invalid node list');
 const problems=[];
 for(const node of nodes){
  check(txt(node.id,64)&&typeof node.canFdCapable==='boolean','Invalid node descriptor');
  if(networkFormat==='can-fd'&&!node.canFdCapable)problems.push({nodeId:node.id,problem:'classic-CAN-only node on a CAN FD network'});
  if(networkFormat==='can'&&node.canFdCapable&&!node.classicMode)problems.push({nodeId:node.id,problem:'FD node on a classic CAN network without declared classic mode'});
 }
 return Object.freeze({schema:'zarc-studio.protocol-compat-can/1',interpretation:'bounded CAN/CAN FD mixing rule; not ISO 11898 conformance',
  protocol:'can-family',networkFormat,compatible:problems.length===0,problems:copy(problems),
  reason:problems.length===0?'Every node admits the declared network format':'Node/network format mixing refused'});
}

/** UDS session-layer rule: the tester's declared session version must be
 * offered by the ECU (bounded descriptor comparison, no ISO 14229 claim). */
export function checkUdsSessionVersion({ecuVersion,testerVersion}){
 ver(ecuVersion,'ecuVersion');ver(testerVersion,'testerVersion');
 const compatible=testerVersion<=ecuVersion;
 return Object.freeze({schema:'zarc-studio.protocol-compat-uds/1',interpretation:'bounded UDS session-version rule; not ISO 14229 conformance',
  protocol:'uds-session',compatible,
  reason:compatible?'Tester session version is offered by the ECU':'Tester session version exceeds the ECU version'});
}

/** DoIP routing-activation rule: the declared protocol year must match on both
 * sides of the activation (bounded subset, no ISO 13400 claim). */
export function checkDoIpActivationVersion({vehicleProtocolYear,testerProtocolYear}){
 ver(vehicleProtocolYear,'vehicleProtocolYear');ver(testerProtocolYear,'testerProtocolYear');
 const compatible=vehicleProtocolYear===testerProtocolYear;
 return Object.freeze({schema:'zarc-studio.protocol-compat-doip/1',interpretation:'bounded DoIP activation-version rule; not ISO 13400 conformance',
  protocol:'doip-activation',compatible,
  reason:compatible?'Protocol years match':'Protocol-year mismatch; activation refused'});
}

/** Dispatch one bounded protocol-version compatibility check. */
export function checkProtocolVersionCompatibility({protocol,...params}){
 check(COMPAT_PROTOCOLS.includes(protocol),'Unknown protocol for version-compatibility check');
 switch(protocol){
  case 'someip-interface':return checkSomeIpInterfaceVersion(params);
  case 'can-family':return checkCanFamilyMixing(params);
  case 'uds-session':return checkUdsSessionVersion(params);
  case 'doip-activation':return checkDoIpActivationVersion(params);
 }
}

/** Deterministic summary of the protocol-version rule surface. */
export function protocolVersionRuleSummary(){
 return Object.freeze({schema:'zarc-studio.protocol-version-rules/1',interpretation:'bounded protocol-version compatibility rule summary',
  protocols:copy(COMPAT_PROTOCOLS),ruleCount:COMPAT_PROTOCOLS.length,
  basis:BASIS,isolation:ISOLATION,
  note:'Rules model declared version/capability compatibility only; no standards conformance or wire measurement is claimed.'});
}
