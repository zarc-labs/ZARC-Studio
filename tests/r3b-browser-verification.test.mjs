/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* R3b browser-verification evidence pin (mission §51/§55 legs S51-12,
   S55-02, S55-07, S55-08, S55-12, S55-13). These tests statically pin the
   COMMITTED browser-run evidence directory — they never re-launch a browser,
   so they are host-independent. A future evidence refresh must update the
   pinned digests deliberately (historical pin + reviewed successor), never
   to silence a failure. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync,readdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';

const ROOT=fileURLToPath(new URL('../',import.meta.url));
const DIR='evidence/browser-run-r3b-20261217';
const REPORT_SHA256='68534e16e3fc0ec0c75f415b670c2c2ee4d84dafe4aeb9bfa2284ca405590c4d';
const sha=path=>createHash('sha256').update(readFileSync(new URL('../'+path,import.meta.url))).digest('hex');
const report=JSON.parse(readFileSync(new URL('../'+DIR+'/report.json',import.meta.url),'utf8'));

test('the committed browser-run report is digest-pinned',()=>{
 assert.equal(sha(DIR+'/report.json'),REPORT_SHA256,
  'the committed browser-run report must match its pinned digest; a legitimate refresh updates this pin deliberately');
});

test('the report carries the honest boundary fields of a headless browser run',()=>{
 assert.equal(report.schema,'zarc-studio.r3b-browser-verification/1');
 assert.equal(report.informationClass,'SIMULATED');
 assert.equal(report.acceptance,'NOT RUN');
 assert.match(report.classification,/no pixel-quality, photorealism or physical claims/);
 assert.deepEqual(report.pageErrors,[]);
 assert.equal(report.overall,'PASS');
 assert.match(report.revision,/^[0-9a-f]{40}$/);
});

test('every assigned mission leg is present and PASS with recorded evidence',()=>{
 const legs=Object.fromEntries(report.legs.map(l=>[l.leg,l]));
 for(const id of ['S51-12','S55-02','S55-07','S55-08','S55-12','S55-13']){
  assert.ok(legs[id],'leg '+id+' missing from the committed report');
  assert.equal(legs[id].status,'PASS',id);
  assert.equal(legs[id].evidenceClass,'HEADLESS_BROWSER',id);
  assert.ok(legs[id].detail&&legs[id].detail.length>40,id+' lacks a substantive detail record');
  assert.ok(Object.keys(legs[id].evidence).length>0,id+' lacks evidence payload');
 }
 // The video export leg must record a real WebM artifact, not a stand-in.
 assert.ok(legs['S55-13'].evidence.videoBytes>1000,'video export recorded no real bytes');
 assert.ok(legs['S55-13'].evidence.pngBytes>10000,'PNG render export recorded no real bytes');
});

test('every recorded artifact digest reproduces from the committed files',()=>{
 const present=new Set(readdirSync(new URL('../'+DIR,import.meta.url)));
 assert.ok(report.artifacts.length>=9,'expected the full artifact set');
 for(const a of report.artifacts){
  assert.ok(present.has(a.name),'artifact file missing: '+a.name);
  assert.equal(sha(DIR+'/'+a.name),a.sha256,'artifact digest mismatch: '+a.name);
 }
 // The exported media files themselves carry the honest container magics.
 const png=readFileSync(new URL('../'+DIR+'/07-exported-render.png',import.meta.url));
 assert.equal(png.subarray(0,8).toString('hex'),'89504e470d0a1a0a','render export is not a PNG');
 const webm=readFileSync(new URL('../'+DIR+'/08-exported-render-video.webm',import.meta.url));
 assert.equal(webm.subarray(0,4).toString('hex'),'1a45dfa3','video export is not a Matroska/WebM container');
});