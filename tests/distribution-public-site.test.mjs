// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// C15 distribution readiness: the public site is a static, script-free surface that
// documents the clean-install path, the offline restoration check and the unsigned
// native packaging candidates, and every reference it makes must resolve in-repo.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync,readdirSync} from 'node:fs';

const root=new URL('../',import.meta.url);
const page=readFileSync(new URL('public-site/index.html',root),'utf8');
const sitemap=readFileSync(new URL('public-site/sitemap.xml',root),'utf8');
// X2-028: the bar applies to every published page, so the set is enumerated from the published
// directory rather than named here. A second page joined the surface silently before; it cannot now.
const pages=readdirSync(new URL('public-site/',root)).filter(name=>name.endsWith('.html')).sort();

test('the public site is a static surface with no scripts or remote execution',()=>{
 assert.ok(!/<script/i.test(page),'public site must not carry script elements');
 assert.ok(!/\son(click|load|error|mouseover)\s*=/i.test(page),'public site must not carry inline event handlers');
 assert.ok(!/<iframe/i.test(page),'public site must not carry frames');
 assert.ok(!/https?:\/\/[^"'\s]*(?:google-analytics|googletagmanager|cdn|unpkg|jsdelivr)/i.test(page),'public site must not reference analytics or remote code hosts');
 assert.match(page,/No live application, remote scripts or analytics/,'the static-surface disclaimer must stay published');
});

test('every local asset and linked repository document referenced by the site exists',()=>{
 const pin=JSON.parse(readFileSync(new URL('docs/oaif-6.0.0-release-pin.json',root),'utf8'));
 assert.ok(page.includes('OAIF interface contracts'),'the public page must identify the contract boundary');
 assert.ok(page.includes('<code>'+pin.interface_format+'</code>'),'the public format must match the pinned declaration dialect');
 assert.ok(page.includes('OAIF '+pin.release_version+' candidate'),'the public version must match the candidate pin');
 assert.equal(pin.consumer_cutover,'NOT_AUTHORIZED');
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

// X2-028, responsive limb: a phone must not need a desktop viewport. The breakpoint bounds are
// asserted in both directions, so neither a `@media (max-width:200px)` token nor a lone `min-width`
// query can satisfy the check, and an empty media block cannot either.
test('every published page declares a small-screen breakpoint and no fixed desktop width',()=>{
 assert.ok(pages.length>0,'the published surface must contain at least one HTML page');
 for(const name of pages){
  const html=readFileSync(new URL('public-site/'+name,root),'utf8');
  const styles=[...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gi)].map(match=>match[1]).join('\n');
  assert.ok(styles.length>0,name+' must carry its styles inline; the published site has no CSS build step');
  const conditions=[...styles.matchAll(/@media([^{]*)\{/g)].map(match=>match[1]);
  assert.ok(conditions.length>0,name+' declares no @media condition at all');
  const widths=conditions.flatMap(condition=>[...condition.matchAll(/\(\s*max-width\s*:\s*(\d+(?:\.\d+)?)\s*(rem|em|px)?\s*\)/g)]
   .map(value=>value[2]==='px'?Number(value[1]):Number(value[1])*16));
  assert.ok(widths.some(width=>width>=320&&width<=768),
   name+' has no small-screen max-width breakpoint covering a 320px phone viewport; measured '+JSON.stringify(widths));
  const declarations=[...styles.matchAll(/@media[^{]*\{\s*((?:[^{}]*\{[^}]*\})+)/g)].map(match=>match[1]).join('');
  assert.match(declarations,/grid-template-columns|flex-direction|display\s*:|padding|max-width|width\s*:|font-size/,
   name+' declares a media condition that can reflow nothing');
  assert.doesNotMatch(styles,/(?:^|[;{])width:\s*\d{3,}px/,name+' pins a fixed desktop pixel width');
 }
});

// X2-028, metadata limb: search summarisation and link previews need the head properties, and the
// landmark plus skip link are what the structural acceptance names. Measured per page, not once.
test('every published page is discoverable: language, one title, one main landmark, viewport, description, Open Graph tags and a working skip link',()=>{
 for(const name of pages){
  const html=readFileSync(new URL('public-site/'+name,root),'utf8');
  const count=pattern=>(html.match(pattern)??[]).length;
  assert.match(html,/<html[^>]*\blang="[A-Za-z]{2}(?:-[A-Za-z0-9-]+)*"/,name+' must declare a document language');
  assert.equal(count(/<title(?:\s[^>]*)?>/gi),1,name+' must declare exactly one <title>');
  assert.ok((html.match(/<title(?:\s[^>]*)?>([\s\S]*?)<\/title>/i)?.[1]??'').trim(),name+' the <title> must not be empty');
  assert.equal(count(/<main(?:\s|>)/gi),1,name+' must expose exactly one main landmark');
  assert.match(html,/<meta\s+name="viewport"\s+content="[^"]*width=device-width/,name+' must request the device width instead of a desktop viewport');
  assert.match(html,/<meta\s+name="description"\s+content="[^"]{20,}"/,name+' must publish a substantive meta description');
  for(const property of ['og:type','og:site_name','og:title','og:description','og:url'])
   assert.ok(html.includes('property="'+property+'"'),name+' is missing the Open Graph property '+property);
  assert.match(html,/<link\s+rel="canonical"\s+href="https:\/\/[^"]+"/,name+' must declare a canonical URL');
  const skip=html.match(/<a[^>]*\bclass="[^"]*\bskip\b[^"]*"[^>]*href="#([^"]+)"/i)??html.match(/<a[^>]*\bhref="#([^"]+)"[^>]*\bclass="[^"]*\bskip\b[^"]*"/i);
  assert.ok(skip,name+' must publish a skip link pointing at its main landmark');
  assert.ok(html.includes('id="'+skip[1]+'"'),name+' skip link targets #'+skip[1]+', which no element declares');
 }
});

// The acceptance is a check "executed by the site workflow instead of nothing", so the workflow that
// publishes these pages must be the thing that runs this suite. Pinned inside this existing suite
// rather than in a new file: a new admitted leg is an owner decision, and the leg count stays 24.
test('the publishing workflow executes the structural suite on the path that gates publication',()=>{
 const workflow=readFileSync(new URL('.github/workflows/public-information-site.yml',root),'utf8');
 assert.match(workflow,/- name: Check published page structure\n {8}run: node --test tests\/distribution-public-site\.test\.mjs/,
  'public-information-site.yml must run the structural suite, not only the static file-set check');
 const step=workflow.indexOf('Check published page structure');
 assert.ok(step>=0&&step<workflow.indexOf('\n  publish:'),
  'the structural check must run in the validate job that gates the publish job');
});
