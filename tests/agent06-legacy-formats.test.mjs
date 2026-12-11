/* SPDX-License-Identifier: MIT */
import test from 'node:test';
import assert from 'node:assert/strict';
import {inspectLegacyFormat} from '../lab/legacy-format-metadata.mjs';
function runLegacyVectors(assert,inspect){
 const mdf=new Uint8Array(64);mdf.set(Array.from("MDF     4.10    ",x=>x.charCodeAt(0)));
 const blf=new Uint8Array(16);blf.set([76,79,71,71,16,0,0,0]);
 const ldf='LIN_description_file;\nLIN_protocol_version = "2.1";\nLIN_language_version = "2.1";\nLIN_speed = 19.2 kbps;';
 const a2l='ASAP2_VERSION 1 71\n/begin PROJECT Synthetic "example"\n/end PROJECT';
 const asc='date synthetic date\nbase hex timestamps absolute\n';
 let n=0;const check=f=>{f();n++;};
 for(const [data,format,version] of [[mdf,"MDF","4.10"],[blf,"BLF",null],[ldf,"LDF","2.1"],[a2l,"A2L","1.71"],[asc,"ASC",null]]){
  check(()=>{const result=inspect(data,format);assert.equal(result.declaredVersion,version);assert.equal(result.schemaValidated,false);assert.equal(result.completeness,"metadata-only");});
 }
 check(()=>assert.equal(inspect(ldf,"LDF").metadata.speedKbps,19.2));
 check(()=>assert.equal(inspect(asc,"ASC").metadata.numericBase,"hex"));
 for(const [data,format] of [[new Uint8Array(63),"MDF"],[new Uint8Array(64),"MDF"],[new Uint8Array(16),"BLF"],[blf.slice(0,8),"BLF"],[ldf.replace("19.2","30"),"LDF"],[ldf.replace("2.1","unknown"),"LDF"],[a2l.replace("1 71","unknown"),"A2L"],[a2l+"\nASAP2_VERSION 1 70","A2L"],[asc.replace("hex","unknown"),"ASC"],["x".repeat(262145),"ASC"],["anything","unsupported"]]){
  check(()=>assert.throws(()=>inspect(data,format)));
 }
 return n;
}
test('bounded legacy format header inspection',()=>{assert.equal(runLegacyVectors(assert,inspectLegacyFormat),18);});
