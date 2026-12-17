/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// Virtual exporters for automotive data formats: XML, YAML, and C headers.
// Bounded subset: supports basic export patterns for network configuration,
// signal definitions, and measurement data. No conformance claim for full
// format specifications. All export is in-memory with simulated basis labels.
const check=(ok,msg)=>{if(!ok)throw new TypeError(msg);};
const txt=(x,max=256)=>typeof x==='string'&&x.length>0&&x.length<=max&&!/[\x00-\x1f\x7f]/.test(x);
const copy=x=>JSON.parse(JSON.stringify(x));
export const BASIS='simulated';
export const ISOLATION='VIRTUAL-ONLY';

/** Export network configuration as XML (bounded subset). */
export function exportNetworkXml({topology,metadata=null}){
 check(topology&&topology.schema==='zarc-studio.network-topology/1','Invalid topology');
 const lines=[];
 lines.push('<?xml version="1.0" encoding="UTF-8"?>');
 lines.push('<network name="'+topology.name+'">');

 // Nodes.
 lines.push('  <nodes>');
 for(const node of topology.nodes){
  lines.push(`    <node id="${node.id}" type="${node.type||'unknown'}">`);
  if(node.description) lines.push(`      <description>${node.description}</description>`);
  lines.push('    </node>');
 }
 lines.push('  </nodes>');

 // Channels.
 lines.push('  <channels>');
 for(const channel of topology.channels){
  lines.push(`    <channel id="${channel.id}" protocol="${channel.protocol||'unknown'}">`);
  if(channel.bitrate) lines.push(`      <bitrate>${channel.bitrate}</bitrate>`);
  if(channel.connectedNodes){
   lines.push('      <connectedNodes>');
   for(const nodeId of channel.connectedNodes){
    lines.push(`        <node>${nodeId}</node>`);
   }
   lines.push('      </connectedNodes>');
  }
  lines.push('    </channel>');
 }
 lines.push('  </channels>');

 if(metadata){
  lines.push('  <metadata>');
  for(const [key,value] of Object.entries(metadata)){
   lines.push(`    <${key}>${value}</${key}>`);
  }
  lines.push('  </metadata>');
 }

 lines.push('</network>');

 return Object.freeze({schema:'zarc-studio.xml-export/1',interpretation:'XML export (simulated)',
  format:'xml',content:lines.join('\n'),
  basis:BASIS,isolation:ISOLATION});
}

/** Export signal definitions as YAML (bounded subset). */
export function exportSignalsYaml({signals,metadata=null}){
 check(Array.isArray(signals),'Signals must be an array');
 const lines=[];
 lines.push('# Signal definitions (simulated export)');
 lines.push('signals:');

 for(const signal of signals){
  check(signal&&typeof signal==='object','Invalid signal');
  lines.push(`  - name: ${signal.name||'unnamed'}`);
  if(signal.startBit!==undefined) lines.push(`    startBit: ${signal.startBit}`);
  if(signal.length!==undefined) lines.push(`    length: ${signal.length}`);
  if(signal.byteOrder) lines.push(`    byteOrder: ${signal.byteOrder}`);
  if(signal.factor!==undefined) lines.push(`    factor: ${signal.factor}`);
  if(signal.offset!==undefined) lines.push(`    offset: ${signal.offset}`);
  if(signal.min!==undefined) lines.push(`    min: ${signal.min}`);
  if(signal.max!==undefined) lines.push(`    max: ${signal.max}`);
  if(signal.unit) lines.push(`    unit: ${signal.unit}`);
  if(signal.description) lines.push(`    description: ${signal.description}`);
 }

 if(metadata){
  lines.push('metadata:');
  for(const [key,value] of Object.entries(metadata)){
   lines.push(`  ${key}: ${value}`);
  }
 }

 return Object.freeze({schema:'zarc-studio.yaml-export/1',interpretation:'YAML export (simulated)',
  format:'yaml',content:lines.join('\n'),
  basis:BASIS,isolation:ISOLATION});
}

/** Export measurement data as C header (bounded subset). */
export function exportMeasurementsCHeader({measurements,headerGuard=null}){
 check(Array.isArray(measurements),'Measurements must be an array');
 const guard=headerGuard||`ZARC_MEASUREMENTS_H`;
 const lines=[];
 lines.push(`/* SPDX-License-Identifier: Apache-2.0 */`);
 lines.push(`// Auto-generated measurement definitions (simulated)`);
 lines.push(`#ifndef ${guard}`);
 lines.push(`#define ${guard}`);
 lines.push('');
 lines.push('#include <stdint.h>');
 lines.push('');

 for(const meas of measurements){
  check(meas&&typeof meas==='object','Invalid measurement');
  const name=meas.name||'MEASUREMENT';
  const type=meas.dataType||'uint32_t';
  lines.push(`// ${name}${meas.description?': '+meas.description:''}`);
  lines.push(`extern ${type} ${name};`);
  if(meas.address!==undefined){
   lines.push(`#define ${name}_ADDRESS 0x${meas.address.toString(16).toUpperCase()}`);
  }
  lines.push('');
 }

 // Measurement structure.
 lines.push('typedef struct {');
 for(const meas of measurements){
  const name=meas.name||'MEASUREMENT';
  const type=meas.dataType||'uint32_t';
  lines.push(`  ${type} ${name};`);
 }
 lines.push('} measurement_snapshot_t;');
 lines.push('');
 lines.push(`#endif // ${guard}`);

 return Object.freeze({schema:'zarc-studio.c-header-export/1',interpretation:'C header export (simulated)',
  format:'c-header',content:lines.join('\n'),
  basis:BASIS,isolation:ISOLATION});
}

/** Export DBC signals as XML (bounded subset). */
export function exportDbcSignalsXml({messages}){
 check(Array.isArray(messages),'Messages must be an array');
 const lines=[];
 lines.push('<?xml version="1.0" encoding="UTF-8"?>');
 lines.push('<dbc-messages>');

 for(const msg of messages){
  check(msg&&typeof msg==='object','Invalid message');
  lines.push(`  <message id="0x${(msg.id||0).toString(16)}" name="${msg.name||'unnamed'}" dlc="${msg.dlc||0}">`);
  if(msg.signals){
   lines.push('    <signals>');
   for(const sig of msg.signals){
    lines.push(`      <signal name="${sig.name||'unnamed'}" startBit="${sig.startBit||0}" length="${sig.length||1}" byteOrder="${sig.byteOrder||'1'}">`);
    if(sig.factor!==undefined) lines.push(`        <factor>${sig.factor}</factor>`);
    if(sig.offset!==undefined) lines.push(`        <offset>${sig.offset}</offset>`);
    if(sig.min!==undefined) lines.push(`        <min>${sig.min}</min>`);
    if(sig.max!==undefined) lines.push(`        <max>${sig.max}</max>`);
    if(sig.unit) lines.push(`        <unit>${sig.unit}</unit>`);
    lines.push('      </signal>');
   }
   lines.push('    </signals>');
  }
  lines.push('  </message>');
 }

 lines.push('</dbc-messages>');

 return Object.freeze({schema:'zarc-studio.xml-export/1',interpretation:'DBC signals XML export (simulated)',
  format:'xml',content:lines.join('\n'),
  basis:BASIS,isolation:ISOLATION});
}

/** Export measurement data as CSV (bounded subset, RFC 4180 quoting). */
export function exportMeasurementsCsv({measurements,timeColumn='timestamp'}){
 check(Array.isArray(measurements),'Measurements must be an array');
 if(measurements.length===0){
  return Object.freeze({schema:'zarc-studio.csv-export/1',interpretation:'CSV export (simulated)',
   format:'csv',content:'',basis:BASIS,isolation:ISOLATION});
 }

 // Columns are the union of row keys in first-seen order, so heterogeneous
 // rows never silently lose fields.
 const columns=[];
 for(const row of measurements)for(const key of Object.keys(row!==null&&typeof row==='object'?row:{}))if(!columns.includes(key))columns.push(key);
 // RFC 4180 cell encoding: a field containing a comma, double quote, CR or LF
 // is quoted and embedded quotes are doubled; other values are emitted verbatim.
 const csvCell=value=>{
  if(typeof value!=='string')return value===null||value===undefined?'':String(value);
  return /[",\r\n]/.test(value)?'"'+value.replaceAll('"','""')+'"':value;
 };
 const lines=[];
 lines.push(columns.map(csvCell).join(','));

 for(const row of measurements){
  lines.push(columns.map(col=>csvCell(row?.[col])).join(','));
 }

 return Object.freeze({schema:'zarc-studio.csv-export/1',interpretation:'CSV export (simulated)',
  format:'csv',content:lines.join('\n'),
  basis:BASIS,isolation:ISOLATION});
}

/** Export network trace as JSON (bounded subset). */
export function exportTraceJson({trace,metadata=null}){
 check(trace&&typeof trace==='object','Invalid trace');
 const output={
  schema:'zarc-studio.trace-export/1',
  interpretation:'JSON trace export (simulated)',
  trace:copy(trace),
  basis:BASIS,
  isolation:ISOLATION
 };
 if(metadata) output.metadata=copy(metadata);

 return Object.freeze({schema:'zarc-studio.json-export/1',interpretation:'JSON export (simulated)',
  format:'json',content:JSON.stringify(output,null,2),
  basis:BASIS,isolation:ISOLATION});
}