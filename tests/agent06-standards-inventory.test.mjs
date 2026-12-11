/* SPDX-License-Identifier: MIT */
import test from 'node:test';
import assert from 'node:assert/strict';
import {importSbomInventory,importVssFlatCatalog} from '../lab/standards-inventory.mjs';
function runVectors(assert,sbom,vss){
 let n=0;const check=f=>{f();n++;};
 const spdx={spdxVersion:"SPDX-2.3",SPDXID:"SPDXRef-DOCUMENT",documentNamespace:"https://example.invalid/synthetic",name:"synthetic",packages:[{SPDXID:"SPDXRef-Example",name:"Example",versionInfo:"1.2",licenseConcluded:"NOASSERTION"}]};
 const cdx={bomFormat:"CycloneDX",specVersion:"1.5",version:1,components:[{"bom-ref":"example",name:"Example",version:"1.2",type:"library"}]};
 const flat={schema:"zarc-studio.vss-flat/1",revision:"synthetic-v1",artifactSha256:"b".repeat(64),signals:[{path:"Vehicle.Example",datatype:"uint16",unit:"unit"}]};
 const serialize=JSON.stringify;
 check(()=>{const x=sbom(serialize(spdx));assert.equal(x.format,"SPDX");assert.deepEqual(x.components,[{id:"SPDXRef-Example",name:"Example",version:"1.2"}]);assert.equal(x.completeness,"partial");assert.equal(x.sourcePreserved,false);});
 check(()=>{const x=sbom(serialize(cdx));assert.equal(x.format,"CycloneDX");assert.equal(x.components[0].id,"example");assert.equal(x.components[0].version,"1.2");});
 for(const change of [x=>x.spdxVersion="SPDX-3.0",x=>x.bomFormat="CycloneDX",x=>delete x.documentNamespace,x=>delete x.packages,x=>x.packages.push({...x.packages[0]}),x=>delete x.packages[0].SPDXID,x=>x.packages[0].name="",x=>x.packages[0].versionInfo=123,x=>x.packages[0].components=[]]){
 check(()=>{const x=JSON.parse(serialize(spdx));change(x);assert.throws(()=>sbom(serialize(x)));});
 }
 check(()=>assert.throws(()=>sbom("{")));
 check(()=>assert.throws(()=>sbom(" ".repeat(1048577))));
 check(()=>{const x=vss(serialize(flat));assert.deepEqual(x.target,[{path:"Vehicle.Example",type:"integer",unit:"unit"}]);assert.equal(x.catalogueSha256,"b".repeat(64));assert.equal(x.loss.length,2);});
 for(const change of [x=>x.signals[0].datatype="uint64",x=>x.signals[0].datatype="toString",x=>x.signals[0].datatype="boolean[]",x=>x.signals[0].unit="",x=>x.signals[0].path="NotVehicle.Example",x=>x.signals[0].extra=1,x=>x.signals.push({...x.signals[0]}),x=>x.artifactSha256="unknown",x=>x.extra=true]){
 check(()=>{const x=JSON.parse(serialize(flat));change(x);assert.throws(()=>vss(serialize(x)));});
 }
 return n;
}
test('standards inventory positive and refusal vectors',()=>{assert.equal(runVectors(assert,importSbomInventory,importVssFlatCatalog),23);});
