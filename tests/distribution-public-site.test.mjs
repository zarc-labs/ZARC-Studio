// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// C15 distribution readiness: the public site is a static, script-free surface that
// documents the clean-install path, the offline restoration check and the unsigned
// native packaging candidates, and every reference it makes must resolve in-repo.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';

const root=new URL('../',import.meta.url);
const page=readFileSync(new URL('public-site/index.html',root),'utf8');
const sitemap=readFileSync(new URL('public-site/sitemap.xml',root),'utf8');

test('the public site is a static surface with no scripts or remote execution',()=>{
 assert.ok(!/<script/i.test(page),'public site must not carry script elements');
 assert.ok(!/\son(click|load|error|mouseover)\s*=/i.test(page),'public site must not carry inline event handlers');
 assert.ok(!/<iframe/i.test(page),'public site must not carry frames');
 assert.ok(!/https?:\/\/[^"'\s]*(?:google-analytics|googletagmanager|cdn|unpkg|jsdelivr)/i.test(page),'public site must not reference analytics or remote code hosts');
 assert.match(page,/No live application, remote scripts or analytics/,'the static-surface disclaimer must stay published');
});

test('every local asset and linked repository document referenced by the site exists',()=>{
 const site=new URL('public-site/',root);
 const local=[...page.matchAll(/(?:src|href)="([^"#]+)"/g)].map(m=>m[1]).filter(value=>!/^https?:/.test(value));
 assert.ok(local.length>0,'the site should reference at least one local asset');
 for(const value of local)assert.ok(existsSync(new URL(value,site)),'missing local public-site asset: '+value);
 const blob=[...page.matchAll(/https:\/\/github\.com\/zarc-labs\/ZARC-Studio\/blob\/main\/([^"'\s)#]+)/g)].map(m=>m[1]);
 assert.ok(blob.length>0,'the site should link into the repository');
 for(const value of blob)assert.ok(existsSync(new URL(value,root)),'linked repository document is missing from the checkout: '+value);
});

test('the sitemap advertises exactly the canonical public page URL',()=>{
 const canonical=page.match(/<link rel="canonical" href="([^"]+)"/)?.[1];
 assert.equal(canonical,'https://zarc-labs.github.io/ZARC-Studio/');
 const locs=[...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m=>m[1]);
 assert.deepEqual(locs,[canonical],'the sitemap must list exactly the canonical URL');
});

test('the site publishes the distribution readiness guidance with honest status wording',()=>{
 for(const token of['npm ci --ignore-scripts','npm start','http://127.0.0.1:8760/','tools/verify-offline-install.sh','tools/package-native.py','tools/host-support-matrix.mjs','tools/reference-performance.mjs'])
  assert.ok(page.includes(token),'distribution guidance is missing: '+token);
 for(const token of['Unsigned','not published','none qualified','not a network-isolation or product acceptance claim','not a product benchmark or acceptance result'])
  assert.ok(page.toLowerCase().includes(token.toLowerCase()),'distribution guidance must keep the honest qualifier: '+token);
});

test('the public site keeps its basic accessibility surface',()=>{
 assert.match(page,/<html lang="en"/);
 assert.match(page,/<meta name="viewport"/);
 assert.match(page,/<a class="skip" href="#main">/);
 assert.match(page,/<main id="main">/);
 const images=[...page.matchAll(/<img\s[^>]*>/g)].map(match=>match[0]);
 assert.ok(images.length>0);
 for(const image of images){
  assert.match(image,/alt="[^"]+"/,'every image must carry non-empty alternative text');
  assert.match(image,/width="\d+"/);
  assert.match(image,/height="\d+"/);
 }
});