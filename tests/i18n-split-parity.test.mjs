// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* S1-016 / S2-014 (wave 8, lane studio.i18nload) — the split must stay a split, and it must stay
   authored.

   studio/i18n-catalogs.mjs used to be one 1,107,827-byte module holding thirteen locales, statically
   imported by studio/i18n.mjs:3, so a cold page load fetched 1,113,038 bytes of catalog to render one
   locale (measured with tools/first-load-census.mjs over the shipped graph: 116 GETs, 3,506,931 bytes,
   the catalog the single largest asset). The catalog is now one module per locale in studio/ as i18n-<code>.mjs,
   and the loader fetches the selected one.

   That creates two risks this file owns:
   1. the authored text could drift while being split — pinned here locale by locale against the digest
      of the catalog as it stood at ac11ad22c, the revision the split was taken from;
   2. the loader's dynamic specifiers are built from a table rather than written as thirteen literal
      import() calls (that is what keeps twelve locales off a cold load), so the static reference walks
      elsewhere in this repo cannot see them — every one of them is enumerated, sized and loaded here.

   Nothing in this file relaxes an existing assertion; it only adds. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync,readdirSync,statSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';

const {languages,loadedLocales,loadLocale,catalogFor}=await import('../studio/i18n.mjs');
const {localeCodes,localeSpecifiers,sourceLocale}=await import('../studio/i18n-locales.mjs');
const ROOT=fileURLToPath(new URL('../',import.meta.url));
const digest=value=>createHash('sha256').update(value).digest('hex');

/* JSON.stringify keeps insertion order, so this digest pins the key set, the key order and every value
   of a locale at once. Recorded from studio/i18n-catalogs.mjs at ac11ad22c (git archive of that
   revision, node -e over its own export) — the pre-split authored state. */
const AUTHORED={
 en:'05ca4a42b244e5a5d8a2b50b9e0bb04b0ec386b78a4dfa96d9c4e2b760752296',
 de:'06391a6b3b0363326e642a1d8495651e0ee9b42277ae03f58908f49df3028434',
 fr:'d42fa6861863f77c93f3784633406673ef3cdba0682aacdd10dcbe9ac26bad64',
 es:'d0acb888e81498a9f5b5e7c82424798c8034a67f867c56fd4dfefb35c797a35f',
 it:'21c6e3d851fa109180186f86a0b7f1be6c38946a7934a037e5e215b06e7f9446',
 pt:'735995b98d2fcdfe2b97d4b6ec1d79db35aa645dc1f4264fd3086b95135b5a0e',
 'zh-Hans':'d2a05dc0bde3b98e3889cf4ff7c562618f0cc94be17195da51d45a0ae0e8826a',
 'zh-Hant':'fdb981565ddd297fbb3f9547d8776bc349adf23d0736a7796d17298f838c238c',
 ja:'2b5c4b0761da3862ade77cc20ff3b9b7eee9648ccbb31cbbc43d90771d8e00f0',
 ko:'9c9181fe306b64e77d8d35552aec7ff3efa7be97045a9f8016e3aad1dd8ef5f8',
 hi:'3496cd2fef9b0d949ae0d1c94eb65e7492c4e9f0e2c341b01a0336fcd98b2e49',
 ml:'782d9cb5790727ecafe154af3ced2d311241bfb9b5f36df1934dcf20c20b7988',
 ar:'4fa9fc2ceeb8d78d61c1aff6f80c42eed5ae36c9f72ad00069c2703653861b6f'
};
/* Measured at this tip: statSync of each locale module. A ceiling that may only fall, so a locale file
   cannot quietly re-absorb the others. */
const LOCALE_BYTES={
 en:75124,de:80009,fr:82375,es:80735,it:79533,pt:80500,'zh-Hans':72811,'zh-Hant':73071,
 ja:85866,ko:79638,hi:110931,ml:126413,ar:90472
};

test('the split locale set is exactly the supported language set, and the source locale is en',()=>{
 assert.equal(sourceLocale,'en');
 assert.deepEqual([...localeCodes].sort(),Object.keys(languages).sort(),
  'studio/i18n-locales.mjs must list exactly the locales studio/i18n.mjs advertises');
 assert.equal(new Set(localeCodes).size,localeCodes.length,'a duplicated locale code would shadow one');
 assert.deepEqual(loadedLocales(),[sourceLocale],
  'importing studio/i18n.mjs alone must load only the source locale — that is the whole row');
});

test('every loader specifier names a real, single-locale catalog module',()=>{
 const INFRA=new Set(['i18n-registry.mjs','i18n-locales.mjs','i18n-catalogs.mjs']);
 const onDisk=readdirSync(ROOT+'studio').filter(f=>f.endsWith('.mjs')&&f.startsWith('i18n-')&&!INFRA.has(f)).sort();
 const listed=localeCodes.map(code=>localeSpecifiers[code].split('/').pop()).sort();
 assert.deepEqual(onDisk,listed,'a catalog module nobody can load, or a loadable code with no file');
 for(const code of localeCodes){
  const file=ROOT+localeSpecifiers[code];
  assert.ok(existsSync(file),localeSpecifiers[code]+': listed but not on disk');
  const bytes=statSync(file).size;
  assert.ok(bytes<=LOCALE_BYTES[code],localeSpecifiers[code]+' is '+bytes+' B against the recorded '
   +LOCALE_BYTES[code]+' B ceiling; per-locale modules may only shrink');
  assert.ok(bytes<200_000,localeSpecifiers[code]+' is '+bytes+' B: a locale module holding more than '
   +'one locale defeats S1-016/S2-014 — do not merge locales back together here');
 }
});

test('every listed locale loads through the loader with its authored values intact',async()=>{
 for(const code of localeCodes){
  const catalog=await loadLocale(code);
  assert.equal(digest(JSON.stringify(catalog)),AUTHORED[code],
   code+': the authored values changed shape or content against ac11ad22c');
  assert.equal(Object.keys(catalog).length,1220,code+': key count moved off the authored 1,220');
  assert.ok(Object.isFrozen(catalog),code+': catalog must stay frozen like the aggregate it replaced');
 }
 assert.deepEqual(loadedLocales().sort(),[...localeCodes].sort(),'every locale is now fetched');
});

test('the aggregate export is the same thirteen objects the loader holds',async()=>{
 const {catalogs}=await import('../studio/i18n-catalogs.mjs');
 assert.deepEqual(Object.keys(catalogs),localeCodes,'the aggregate locale order changed');
 for(const code of localeCodes){
  assert.equal(catalogs[code],catalogFor(code),code+': aggregate and loader must share one object');
  assert.equal(digest(JSON.stringify(catalogs[code])),AUTHORED[code],code+': aggregate drifted');
 }
 assert.ok(Object.isFrozen(catalogs),'the aggregate must stay frozen as authored');
});

/* The lazy half is invisible to tools/first-load-census.mjs and to
   tests/desktop-static-allowlist.test.mjs, which only follow literal specifiers. This refuses a locale
   that neither walk can see, so the blind spot stays bounded: a new catalog module must be listed in
   studio/i18n-locales.mjs, and the loader must refuse anything not listed. */
test('the loader refuses any code it does not list, without touching the network',async()=>{
 for(const bad of ['ru','EN','../i18n-catalogs','en.mjs','','en/','z̈́h']){
  await assert.rejects(()=>loadLocale(bad),RangeError,'accepted locale code '+JSON.stringify(bad));
 }
 assert.equal((await import('../studio/i18n-locales.mjs')).isLocaleCode('__proto__'),false,
  'prototype keys must not resolve as locales');
});
