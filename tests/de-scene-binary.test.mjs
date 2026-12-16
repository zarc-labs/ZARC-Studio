/* SPDX-License-Identifier: MIT */
/* Mission S46-14: bounded binary scene format. Round-trip identity, size
   advantage over JSON, and loud refusal of every corruption class. The
   fingerprint is non-cryptographic change detection, never a signature. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {SCENE_BINARY_V1,encodeSceneBinary,decodeSceneBinary,sceneBinarySizeRatio} from '../lab/de-scene-binary.mjs';

const scene=n=>Array.from({length:n},(_,i)=>({id:'box-'+i,bounds:{min:[i*2,i%7,i*3],max:[i*2+4,(i%7)+2,i*3+5]}}));

test('binary scene records round-trip exactly and stay smaller than JSON',()=>{
  const records=scene(64);
  const encoded=encodeSceneBinary(records);
  assert.equal(encoded[0],0x5a);assert.equal(encoded[1],0x53);assert.equal(encoded[2],0x43);assert.equal(encoded[3],0x4e);
  assert.equal(encoded[4],SCENE_BINARY_V1.version);
  const decoded=decodeSceneBinary(encoded);
  assert.deepEqual(decoded,JSON.parse(JSON.stringify(records)));
  const sizes=sceneBinarySizeRatio(records);
  assert.ok(sizes.binaryBytes<sizes.jsonBytes);
  assert.ok(sizes.ratio>0&&sizes.ratio<1);
});

test('corrupted scene binaries refuse loudly',()=>{
  const encoded=encodeSceneBinary(scene(8));
  const tampered=encoded.slice();tampered[20]^=0xff; // flip a body byte
  assert.throws(()=>decodeSceneBinary(tampered),/fingerprint mismatch|truncated|outside/);
  const wrongMagic=encoded.slice();wrongMagic[0]=0x00;
  assert.throws(()=>decodeSceneBinary(wrongMagic),/magic/);
  const wrongVersion=encoded.slice();wrongVersion[4]=2;
  assert.throws(()=>decodeSceneBinary(wrongVersion),/version/);
  assert.throws(()=>decodeSceneBinary(new Uint8Array(4)),/bounded scene binary/);
  assert.throws(()=>decodeSceneBinary(encoded.slice(0,encoded.length-1)),/fingerprint mismatch|truncated/);
});

test('scene validation refuses malformed records at encode time',()=>{
  assert.throws(()=>encodeSceneBinary([]),/record count/);
  assert.throws(()=>encodeSceneBinary(null),/record count/);
  const dup=[{id:'a',bounds:{min:[0,0,0],max:[1,1,1]}},{id:'a',bounds:{min:[0,0,0],max:[1,1,1]}}];
  assert.throws(()=>encodeSceneBinary(dup),/duplicate/);
  const inverted=[{id:'a',bounds:{min:[2,0,0],max:[1,1,1]}}];
  assert.throws(()=>encodeSceneBinary(inverted),/inverted/);
  const nan=[{id:'a',bounds:{min:[NaN,0,0],max:[1,1,1]}}];
  assert.throws(()=>encodeSceneBinary(nan),/finite/);
  const badId=[{id:'has spaces',bounds:{min:[0,0,0],max:[1,1,1]}}];
  assert.throws(()=>encodeSceneBinary(badId),/invalid or duplicate/);
});