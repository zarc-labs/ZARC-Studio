/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const script=fileURLToPath(new URL('../tools/standards-xml.py',import.meta.url));
// Windows installs the interpreter as `python`; `python3` there is a Microsoft
// Store alias that exits non-zero when no Python was installed from the Store.
const python=process.env.PYTHON || (process.platform==='win32'?'python':'python3');
function run(xml){return spawnSync(python,[script],{input:xml,encoding:'utf8',timeout:10000,maxBuffer:1048576});}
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

test('XML content projections preserve selected data and refuse unsupported content',()=>{
 const runContent=xml=>spawnSync(python,[script,'--content'],{input:xml,encoding:'utf8',timeout:10000,maxBuffer:1048576});
 const fmi='<fmiModelDescription fmiVersion="2.0" modelName="Example"><ModelVariables><ScalarVariable name="speed" valueReference="1" causality="output"><Real unit="m/s" start="0"/></ScalarVariable></ModelVariables></fmiModelDescription>';
 const fmi3='<fmiModelDescription fmiVersion="3.0" modelName="Example"><ModelVariables><Float64 name="speed" valueReference="1" unit="m/s"/></ModelVariables></fmiModelDescription>';
 const road='<OpenDRIVE><header revMajor="1" revMinor="7"/><road id="r1" length="10"><planView><geometry s="0" x="1" y="2" hdg="0" length="10"><line/></geometry></planView></road></OpenDRIVE>';
 const req='<REQ-IF xmlns="http://www.omg.org/spec/ReqIF/20110401/reqif.xsd"><CORE-CONTENT><REQ-IF-CONTENT><DATATYPES><DATATYPE-DEFINITION-STRING IDENTIFIER="text" MAX-LENGTH="100"/></DATATYPES><SPEC-TYPES><SPEC-OBJECT-TYPE IDENTIFIER="kind"><SPEC-ATTRIBUTES><ATTRIBUTE-DEFINITION-STRING IDENTIFIER="field"><TYPE><DATATYPE-DEFINITION-STRING-REF>text</DATATYPE-DEFINITION-STRING-REF></TYPE></ATTRIBUTE-DEFINITION-STRING></SPEC-ATTRIBUTES></SPEC-OBJECT-TYPE></SPEC-TYPES><SPEC-OBJECTS><SPEC-OBJECT IDENTIFIER="R1" LONG-NAME="Example"><VALUES><ATTRIBUTE-VALUE-STRING THE-VALUE="Example requirement"><DEFINITION><ATTRIBUTE-DEFINITION-STRING-REF>field</ATTRIBUTE-DEFINITION-STRING-REF></DEFINITION></ATTRIBUTE-VALUE-STRING></VALUES><TYPE><SPEC-OBJECT-TYPE-REF>kind</SPEC-OBJECT-TYPE-REF></TYPE></SPEC-OBJECT></SPEC-OBJECTS></REQ-IF-CONTENT></CORE-CONTENT></REQ-IF>';
 const get=xml=>{const res=runContent(xml);assert.equal(res.status,0,res.stderr);const value=JSON.parse(res.stdout);assert.equal(value.completeness,'partial');assert.equal(value.schemaValidated,false);assert.equal(value.externalReferencesResolved,false);assert.ok(value.omitted.length);return value.content;};
 assert.deepEqual(get(fmi).variables,[{name:'speed',valueReference:1,type:'Real',unit:'m/s',declaredType:null,startLexical:'0',causality:'output',variability:null}]);
 assert.equal(get(fmi3).variables[0].type,'Float64');
 assert.deepEqual(get(road).roads,[{id:'r1',length:10,segments:[{s:0,x:1,y:2,hdg:0,length:10}]}]);
 assert.deepEqual(get(req).objects,[{id:'R1',typeId:'kind',longName:'Example',values:[{definitionId:'field',value:'Example requirement'}]}]);
 for(const xml of [fmi.replace('valueReference="1"','valueReference="4294967296"'),fmi3.replace('/></ModelVariables>','><Dimension start="2"/></Float64></ModelVariables>'),road.replace('<line/>','<arc curvature="1"/>'),road.replace('s="0"','s="1"'),road.replace('length="10"','length="11"'),req.replace('>field</ATTRIBUTE','>unknown</ATTRIBUTE'),req.replace('MAX-LENGTH="100"','MAX-LENGTH="1"'),req.replaceAll('ATTRIBUTE-VALUE-STRING','ATTRIBUTE-VALUE-XHTML'),'<ODX MODEL-VERSION="2.2.0"/>','<!DOCTYPE x><ODX MODEL-VERSION="2.2.0"/>']){const res=runContent(xml);assert.equal(res.status,2,res.error?.message||res.stderr);assert.equal(res.stdout,'');}
});
