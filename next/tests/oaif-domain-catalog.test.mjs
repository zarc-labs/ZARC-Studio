// SPDX-License-Identifier: Apache-2.0
import test from "node:test";
import assert from "node:assert/strict";
import { admitDomainCatalog } from "../../core/oaif-domain-catalog.mjs";
import { canonicalArtifactText,artifactDocumentDigest } from "../../core/oaif-artifact-identity.mjs";

test("explicit semantic library identity and local member selection",()=>{
  const library={library:"sample",version:"1.0.0",units:[],quantities:[],frames:[],
    types:[{id:"Name",kind:"boundedText",maxUtf8Bytes:4}]};
  const knownInteger=()=>true;
  const schemas={"semantic-library":{$id:"urn:test:library",type:"object"},
    "domain-catalog":{$id:"urn:test:catalog",type:"object"}};
  const item={id:"local",document:library,digest:artifactDocumentDigest(library,knownInteger)};
  const document={libraries:[item],records:[{id:"r",fields:[{id:"x",type:{library:"local",member:"Name"}}],value:{x:"é"}}]};
  assert.equal(admitDomainCatalog(document,schemas,knownInteger),"ADMIT");
  document.records[0].fields[0].type.library="missing";
  assert.equal(admitDomainCatalog(document,schemas,knownInteger),"DOMAIN_REFERENCE");
  assert.equal(canonicalArtifactText({"é":"😀","a":1},knownInteger),'{"a":1,"\\u00e9":"\\ud83d\\ude00"}');
});
