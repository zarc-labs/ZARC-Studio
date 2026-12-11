/* SPDX-License-Identifier: MIT */
import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const script=fileURLToPath(new URL('../tools/standards-xml.py',import.meta.url));
function run(xml){return spawnSync(process.env.PYTHON || 'python3',[script],{input:xml,encoding:'utf8',timeout:10000,maxBuffer:1048576});}
test('XML metadata classification only; no external model loading',()=>{
 const samples=[
 ['<fmiModelDescription fmiVersion="2.0" modelName="Synthetic"/>','FMI model description','2.0'],
 ['<fmiModelDescription fmiVersion="3.0" modelName="Synthetic"/>','FMI model description','3.0'],
 ['<OpenDRIVE><header revMajor="1" revMinor="7"/></OpenDRIVE>','ASAM OpenDRIVE','1.7'],
 ['<OpenSCENARIO><FileHeader revMajor="1" revMinor="2"/></OpenSCENARIO>','ASAM OpenSCENARIO XML','1.2'],
 ['<REQ-IF xmlns="http://www.omg.org/spec/ReqIF/20110401/reqif.xsd"/>','ReqIF',null],
 ['<AUTOSAR xmlns="http://autosar.org/schema/r4.0"/>','AUTOSAR ARXML',null],
 ['<ODX MODEL-VERSION="2.2.0"/>','ASAM ODX','2.2.0'],
 ['<FIBEX xmlns="http://www.asam.net/xml/fbx" VERSION="4.1.2"/>','FIBEX','4.1.2']
 ];
 for(const [xml,format,version] of samples){
  const res=run(xml);assert.equal(res.status,0,res.stderr);const value=JSON.parse(res.stdout);
  assert.equal(value.format,format);assert.equal(value.declaredVersion,version);assert.equal(value.completeness,'metadata-only');assert.equal(value.schemaValidated,false);assert.equal(value.externalReferencesResolved,false);
 }
});
test('XML intake refuses invalid and unsupported metadata and resource excess',()=>{
 const samples=[
 '<!DOCTYPE OpenDRIVE><OpenDRIVE/>',
 '<!DOCTYPE x [<!ENTITY x "x">]><OpenDRIVE/>',
 '<OpenDRIVE><header revMajor="x" revMinor="7"/></OpenDRIVE>',
 '<OpenDRIVE><header revMajor="1" revMinor="7"/><header revMajor="1" revMinor="7"/></OpenDRIVE>',
 '<OpenDRIVE xmlns="urn:unknown"><header revMajor="1" revMinor="7"/></OpenDRIVE>',
 '<fmiModelDescription fmiVersion="9.9" modelName="Synthetic"/>',
 '<fmiModelDescription fmiVersion="2.0"/>',
 '<ODX/>','<REQ-IF/>','<AUTOSAR/>','<unknown/>','<OpenDRIVE>',
 '<?xml version="1.0" encoding="ISO-8859-1"?><ODX MODEL-VERSION="2.2.0"/>',
 '<ODX MODEL-VERSION="2.2.0"><include xmlns="http://www.w3.org/2001/XInclude" href="external.xml"/></ODX>',
 '<ODX MODEL-VERSION="2.2.0">'+'<x>'.repeat(49)+'</x>'.repeat(49)+'</ODX>',
 '<ODX MODEL-VERSION="2.2.0">'+'<x/>'.repeat(10001)+'</ODX>',
 ' '.repeat(1048577),
 Buffer.from([255,254,0,0])
 ];
 for(const xml of samples){const res=run(xml);assert.equal(res.status,2,res.error?.message||res.stderr);assert.equal(res.stdout,'');}
});
