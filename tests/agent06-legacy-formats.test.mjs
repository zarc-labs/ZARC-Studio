/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {inspectLegacyFormat,parseLdfProfile,exportLdfProfile} from '../lab/legacy-format-metadata.mjs';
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

function ldfVectors(assert,parse,emit){
 const fixture=`LIN_description_file;
LIN_protocol_version = "2.1";
LIN_language_version = "2.1";
LIN_speed = 19.2 kbps;
Nodes { Master: Controller, 5 ms, 0.1 ms; Slaves: Sensor, Actuator; }
Signals { Sample: 8, 0, Sensor, Controller; Flag: 1, 1, Sensor, Controller, Actuator; }
Frames { Example: 0x10, Sensor, 2 { Sample, 0; Flag, 8; } }`;
 let count=0;const check=f=>{f();count++;};
 check(()=>{const m=parse(fixture);assert.equal(m.frames[0].id,16);assert.equal(m.signals[1].initial,1);assert.deepEqual(parse(emit(m)),m);assert.equal(emit(parse(emit(m))),emit(m));});
 for(const [a,b] of [['2.1','1.3'],['19.2','21'],['0.1 ms','6 ms'],['Sensor, Actuator;','Sensor, Sensor;'],['Sample: 8, 0','Sample: 8, 256'],['Sample: 8','Sample: 17'],['Sample: 8, 0, Sensor','Sample: 8, 0, Unknown'],['0x10','60'],['Flag, 8','Flag, 7'],['Flag, 8','Flag, 16'],['Example: 0x10, Sensor','Example: 0x10, Actuator'],['Flag, 8;','Sample, 8;'],['Flag, 8;',''],['Sample, 0;','Unknown, 0;']])check(()=>assert.throws(()=>parse(fixture.replace(a,b))));
 check(()=>assert.throws(()=>parse(fixture+"\nSchedule_tables {}")));
 check(()=>assert.throws(()=>parse(" ".repeat(262145))));
 check(()=>assert.throws(()=>emit({...parse(fixture),extra:1})));
 return count;
}
test('LDF definition import export and refusals',()=>{assert.equal(ldfVectors(assert,parseLdfProfile,exportLdfProfile),18);});
