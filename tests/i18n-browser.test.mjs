// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {createWorkspaceServer} from '../desktop/main.mjs';
import {catalogs} from '../studio/i18n-catalogs.mjs';
let chromium,reason='Playwright unavailable';
try{({chromium}=await import('playwright'));reason=existsSync(chromium.executablePath())?false:'Chromium binary unavailable';}catch{}
test('locale browser matrix: switching, persistence, RTL, accessible labels and Unicode',{timeout:360000},async t=>{
 if(reason){if(process.env.ZARC_REQUIRE_NEXT_STUDIO_BROWSER==='1')assert.fail(reason);t.skip(reason);return;}
 const host=await createWorkspaceServer({router:{profileIds:[],close(){},hasPending:()=>false},scope:{workspaceId:'test-workspace',projectId:'test-project',sessionGeneration:1},token:'a'.repeat(64)});
 let browser;
 try{
  browser=await chromium.launch({headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
  const context=await browser.newContext({locale:'de-DE',viewport:{width:1440,height:900}}),page=await context.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
  await page.goto(host.origin+'/');await page.locator('#interfaceLanguage option').first().waitFor({state:'attached'});
  assert.equal(await page.locator('html').getAttribute('lang'),'de');
  await page.locator('#settings').click();
  const screenshotDir=process.env.ZARC_I18N_SCREENSHOTS;
  if(screenshotDir)mkdirSync(screenshotDir,{recursive:true});
  // A locale switch is synchronous for state and asynchronous for text from 2026-12-25: studio/i18n.mjs
  // imports only the source locale and fetches the selected one through studio/i18n-locales.mjs, so the
  // repainted labels land one response after selectOption resolves. This wait watches the product's own
  // subscriber path (i18n.subscribe -> refreshLanguage -> bindLocale) and fails loudly if a catalog never
  // arrives, so it can never turn a missing locale into a skipped assertion. `en` passes immediately
  // because its module is already in the page.
  const waitLocalized=async(catalog,code)=>{
   try{
    await page.waitForFunction(want=>document.querySelector('#settings')?.getAttribute('aria-label')===want,
     catalog.settings,{timeout:20000});
   }catch{
    const got=await page.locator('#settings').getAttribute('aria-label');
    assert.fail(code+': the fetched catalog never painted; #settings aria-label is '+JSON.stringify(got)
     +' while '+JSON.stringify(catalog.settings)+' was expected');
   }
  };
  for(const [code,catalog] of Object.entries(catalogs)){
   await page.locator('#interfaceLanguage').selectOption(code);
   assert.equal(await page.locator('html').getAttribute('lang'),code);
   await waitLocalized(catalog,code);
   assert.equal(await page.locator('html').getAttribute('dir'),code==='ar'?'rtl':'ltr');
   assert.equal(await page.locator('#settings').getAttribute('aria-label'),catalog.settings);
   assert.equal(await page.locator('#nav button[data-page-id=vehicle]').textContent(),catalog.vehicle);
   const layout=await page.locator('#settingsDialog').evaluate(d=>({w:d.clientWidth,scroll:d.scrollWidth}));
   assert.ok(layout.scroll<=layout.w+2,code+' settings horizontal overflow');
   if(screenshotDir&&['en','de','zh-Hant','ja','hi','ml','ar'].includes(code))await page.screenshot({path:join(screenshotDir,code+'-settings.png')});
   assert.equal(await page.locator('#quickVehicle strong').textContent(),catalog.quickVehicleTitle);
   assert.equal(await page.locator('#quickVehicle small').textContent(),catalog.quickVehicleHelp);
   assert.equal(await page.locator('[data-i18n="helpControlled"]').textContent(),catalog.helpControlled);
   assert.equal(await page.locator('[data-i18n="helpScenario"]').textContent(),catalog.helpScenario);
   await page.locator('#settingsClose').click();
   for(const name of ['vehicle','architecture','hardware','software','simulation','measurement','diagnostics','requirements','verification','assistant','project']){
    await page.locator('#nav button[data-page-id="'+name+'"]').click();
    assert.equal(await page.locator('#panel-'+name).getAttribute('aria-label'),catalog[name]);
    assert.equal(await page.locator('#panel-'+name).isVisible(),true);
    if(screenshotDir&&['en','de','zh-Hant','ja','hi','ml','ar'].includes(code))await page.screenshot({path:join(screenshotDir,code+'-'+name+'.png')});
   }
   await page.locator('#settings').click();
  }
  await page.locator('#interfaceLanguage').selectOption('ar');await page.locator('#settingsClose').click();
  await page.reload();await page.locator('html[lang=ar]').waitFor({state:'attached'});
  assert.equal(await page.locator('html').getAttribute('lang'),'ar');
  await page.locator('#nav button[data-page-id=software]').click();
  const unicode='/* ECU-001 العربية മലയാളം 日本語 */';
  await page.locator('#sourceText').fill(unicode);
  await page.locator('#settings').click();await page.locator('#interfaceLanguage').selectOption('en');await page.locator('#settingsClose').click();
  assert.equal(await page.locator('#sourceText').inputValue(),unicode);
  assert.equal(await page.locator('html').getAttribute('dir'),'ltr');
  assert.deepEqual(errors,[]);
 }finally{await browser?.close();await host.close();}
});
