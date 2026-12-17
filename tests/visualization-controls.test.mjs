// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {referenceDetailForTier,createAdaptiveQuality,IMAGE_WIDTHS,VEHICLE_VIEWS} from '../lab/renderer.mjs';
import {embeddedImageDimensions,parseAsset,assetLimits} from '../lab/gltf.mjs';

test('adaptive quality and explicit cinematic modes select bounded geometry detail',()=>{
 assert.deepEqual([0,1,2,3].map(t=>referenceDetailForTier(t)),['standard','standard','low','low']);
 assert.equal(referenceDetailForTier(0,'ultra'),'high');assert.equal(referenceDetailForTier(0,'cinematic'),'high');
 assert.equal(referenceDetailForTier(3,'cinematic'),'low');
 for(const tier of [-1,4,NaN,1.5,'1',null])assert.throws(()=>referenceDetailForTier(tier),/Invalid quality tier/);
 const quality=createAdaptiveQuality({hardwareConcurrency:2,deviceMemory:2,softwareRendererHint:true});
 assert.equal(quality.settings().tier,2);assert.equal(quality.setMode('high').tier,0);assert.equal(quality.setMode('battery').tier,3);
 quality.setMode('auto');quality.sample(25);assert.equal(quality.sample(25).tier,3);
 for(let i=0;i<5;i++)quality.sample(60);assert.equal(quality.settings().tier,2);
});
test('wireframe and all four capture widths are exposed by the renderer',()=>{
 assert.deepEqual(IMAGE_WIDTHS,[1280,1920,2560,3840]);assert.ok(VEHICLE_VIEWS.includes('wireframe'));
 assert.equal(new Set(VEHICLE_VIEWS).size,VEHICLE_VIEWS.length);
});
test('embedded PNG and JPEG header dimensions are parsed without decoding',()=>{
 const png=new Uint8Array(33);png.set([137,80,78,71,13,10,26,10,0,0,0,13,73,72,68,82]);const v=new DataView(png.buffer);v.setUint32(16,2048);v.setUint32(20,1024);
 assert.deepEqual(embeddedImageDimensions(png,'image/png'),{width:2048,height:1024});
 const jpeg=Uint8Array.from([255,216,255,192,0,11,8,0,32,0,64,1,1,17,0,255,217]);
 assert.deepEqual(embeddedImageDimensions(jpeg,'image/jpeg'),{width:64,height:32});
 assert.throws(()=>embeddedImageDimensions(png.slice(0,20),'image/png'),/PNG/);
 assert.throws(()=>embeddedImageDimensions(jpeg.slice(0,8),'image/jpeg'),/JPEG/);
});
test('repository GLB image is dimensioned and rejected below the configured pixel budget',()=>{
 const bytes=new Uint8Array(readFileSync(new URL('../examples/lab-asset.glb',import.meta.url)));
 const asset=parseAsset(bytes);assert.equal(asset.images.length,1);const image=asset.images[0];
 assert.ok(image.width>0&&image.height>0&&image.width*image.height<=assetLimits.imagePixels);
 assert.throws(()=>parseAsset(bytes,{imagePixels:1}),/pixel budget/);
 assert.throws(()=>parseAsset(bytes,{totalImagePixels:1}),/pixel budget/);
 assert.throws(()=>parseAsset(bytes,{imageDimension:1}),/pixel budget/);
});
