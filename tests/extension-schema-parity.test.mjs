// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {EXTENSION_SDK_V1,parseExtensionManifestV1,installExtensionV1} from '../lab/extension-sdk-v1.mjs';
import {createProject,serializeProject,parseProject} from '../lab/project.mjs';

const schema=JSON.parse(readFileSync(new URL('../schemas/extension.schema.json',import.meta.url),'utf8'));
const manifest=signal=>JSON.stringify({apiVersion:1,id:'fixture.extension',version:'1.0.0',permissions:[],dependencies:[],
 capabilities:['signal-definitions'],signals:[{id:signal,schemaVersion:1,type:'number',unit:'m/s'}]});
const sdkAdmits=id=>{try{parseExtensionManifestV1(manifest(id));return true;}catch{return false;}};

test('published extension schema constants match the admitted SDK v1 contract',()=>{
 assert.equal(schema.properties.apiVersion.const,EXTENSION_SDK_V1.apiVersion);
 assert.deepEqual(schema.properties.capabilities.const,[EXTENSION_SDK_V1.capability]);
 assert.equal(schema.properties.signals.maxItems,128);
 assert.equal(schema.properties.signals.items.properties.unit.maxLength,32);
 assert.equal(schema.properties.ecuTypes.maxItems,32);
 assert.equal(schema.additionalProperties,false);
 for(const key of ['apiVersion','id','version','permissions','dependencies','capabilities','signals'])
  assert.ok(schema.required.includes(key),'Required field declared: '+key);
});

test('published signal identifier pattern agrees with SDK v1 admission',()=>{
 const pattern=new RegExp(schema.properties.signals.items.properties.id.pattern);
 const probes=['speed','Speed_1','a'.repeat(96),'9lives',
  '_speed','-speed','speed.rpm','speed rpm','','speed/rpm','a'.repeat(97)];
 for(const id of probes){
  assert.equal(pattern.test(id),sdkAdmits(id),'Signal identifier parity: '+JSON.stringify(id));
 }
 assert.equal(sdkAdmits('speed'),true);
 assert.equal(sdkAdmits('_speed'),false);
});

test('published schema version range agrees with SDK safe integer admission',()=>{
 const bounds=schema.properties.signals.items.properties.schemaVersion;
 assert.equal(bounds.minimum,1);
 assert.equal(bounds.maximum,Number.MAX_SAFE_INTEGER);
 for(const version of [0,1,2,Number.MAX_SAFE_INTEGER,Number.MAX_SAFE_INTEGER+1,-1,1.5]){
  const doc=JSON.parse(manifest('speed'));
  doc.signals[0].schemaVersion=version;
  const admitted=Number.isInteger(version)&&version>=bounds.minimum&&version<=bounds.maximum;
  if(admitted)assert.doesNotThrow(()=>parseExtensionManifestV1(JSON.stringify(doc)));
  else assert.throws(()=>parseExtensionManifestV1(JSON.stringify(doc)));
 }
});

test('manifests admitted by the SDK satisfy every published schema field constraint',()=>{
 const snapshot=createProject({name:'Fixture reference',kind:'EV',architecture:'zonal'});
 const installed=installExtensionV1(snapshot,manifest('brake-pressure'));
 const pkg=installed.packages.find(m=>m.id==='fixture.extension');
 assert.ok(pkg);
 for(const key of schema.required)assert.ok(Object.hasOwn(pkg,key),'Installed manifest lacks schema field: '+key);
 assert.equal(pkg.apiVersion,schema.properties.apiVersion.const);
 assert.deepEqual(pkg.capabilities,schema.properties.capabilities.const);
 assert.deepEqual(pkg.permissions,[]);
 assert.deepEqual(pkg.dependencies,[]);
 assert.ok(new RegExp(schema.properties.id.pattern).test(pkg.id));
 assert.ok(new RegExp(schema.properties.version.pattern).test(pkg.version));
 for(const signal of pkg.signals){
  assert.ok(new RegExp(schema.properties.signals.items.properties.id.pattern).test(signal.id));
  assert.equal(signal.type,schema.properties.signals.items.properties.type.const);
  assert.ok(signal.unit.length>=schema.properties.signals.items.properties.unit.minLength);
  assert.ok([...signal.unit].length<=schema.properties.signals.items.properties.unit.maxLength);
  assert.ok(Number.isInteger(signal.schemaVersion)&&signal.schemaVersion>=schema.properties.signals.items.properties.schemaVersion.minimum);
 }
 // The installed project still serializes and re-parses with the same
 // published contract intact.
 const text=serializeProject(installed);
 assert.equal(text.includes('fixture.extension'),true);
 assert.equal(parseProject(text).packages[0].id,'fixture.extension');
});