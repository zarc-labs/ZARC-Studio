// SPDX-License-Identifier: Apache-2.0
// Browser verification of the real local behavioral workbench.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdirSync,writeFileSync,readFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {execFileSync} from 'node:child_process';
import {chromium} from 'playwright';

const origin=process.env.ZARC_STUDIO_ORIGIN??'http://127.0.0.1:8760';
const url=new URL(origin);
assert.ok(['127.0.0.1','localhost','[::1]'].includes(url.hostname),'Use a loopback Studio server');
const out=resolve(process.env.SDV_BROWSER_OUTPUT??'build/sdv-browser');
mkdirSync(out,{recursive:true});
const digest=b=>createHash('sha256').update(b).digest('hex');
const report={schema:'zarc.studio.sdv-browser/1',revision:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),
  origin,startedAt:new Date().toISOString(),scope:'BEHAVIORAL_BROWSER_ONLY',acceptance:'NOT RUN',
  status:'INCOMPLETE',checks:[],artifacts:[],errors:[]};
const check=(id,details={})=>report.checks.push({id,status:'PASS',...details});
const save=(name,bytes)=>{writeFileSync(join(out,name),bytes);report.artifacts.push({name,bytes:bytes.length,sha256:digest(bytes)});};
let browser;
try{
  browser=await chromium.launch({headless:true,
    ...(process.env.SDV_CHROMIUM_EXECUTABLE?{executablePath:process.env.SDV_CHROMIUM_EXECUTABLE}:{}),
    args:['--disable-dev-shm-usage','--enable-unsafe-swiftshader']});
  for(const degraded of [false,true]){
    const context=await browser.newContext({locale:'en-US',viewport:{width:1280,height:900},acceptDownloads:true});
    if(degraded)await context.addInitScript(()=>{
      const original=HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext=function(type,...args){
        if(['webgl','webgl2','experimental-webgl'].includes(type))return null;
        return original.call(this,type,...args);
      };
    });
    const page=await context.newPage();
    page.on('pageerror',e=>report.errors.push({degraded,message:e.message}));
    await page.route('**/*',route=>{
      const request=new URL(route.request().url());
      return request.origin===url.origin||['blob:','data:'].includes(request.protocol)
        ?route.continue():route.abort();
    });
    await page.goto(origin+'/',{waitUntil:'domcontentloaded',timeout:60000});
    await page.waitForFunction(()=>document.querySelector('#projectTitle')?.textContent==='Reference EV',null,{timeout:60000});
    await page.waitForFunction(()=>['idle','running','unavailable'].includes(document.querySelector('#renderState')?.dataset.renderState),null,{timeout:60000});
    const state=await page.locator('#renderState').getAttribute('data-render-state');
    if(degraded){assert.equal(state,'unavailable','WebGL refusal must reach an explicit fallback');check('graphics-fallback');}
    else {assert.notEqual(state,'unavailable','Normal browser needs a working renderer');check('renderer',{state});}
    await page.locator('details.vehicle-live > summary').click();
    const panel=page.locator('details.mission-workbench');
    await panel.locator(':scope > summary').click();
    assert.equal(await panel.evaluate(n=>n.open),true);
    const click=label=>panel.getByRole('button',{name:label,exact:true}).click();
    const group=async title=>{
      const box=panel.locator('details').filter({has:page.locator('summary').filter({hasText:new RegExp('^'+title+'$')})});
      assert.equal(await box.count(),1,'Expected one group: '+title);
      if(!await box.evaluate(n=>n.open))await box.locator(':scope > summary').click();
      return box;
    };
    await click('Reset session');
    await click('Ignition on');
    await click('Pause');
    for(let i=0;i<8;i++)await click('Step');
    const faults=await group('Fault injection and transport delay');
    await faults.getByLabel('Bus',{exact:true}).selectOption('CAN');
    await faults.getByRole('button',{name:'Fail bus',exact:true}).click();
    await click('Step');
    await faults.getByRole('button',{name:'Restore bus',exact:true}).click();
    for(let i=0;i<3;i++)await click('Step');
    const ota=await group('OTA A/B update model');
    await ota.getByRole('button',{name:'Stage',exact:true}).click();
    await ota.getByRole('button',{name:'Reject',exact:true}).click();
    await ota.getByRole('button',{name:'Activate',exact:true}).click();
    assert.notEqual(await panel.getByRole('status').first().textContent(),'Ready','Rejected update must refuse activation');
    await ota.getByRole('button',{name:'Stage',exact:true}).click();
    await ota.getByRole('button',{name:'Validate',exact:true}).click();
    await ota.getByRole('button',{name:'Activate',exact:true}).click();
    await ota.getByRole('button',{name:'Health failure / rollback',exact:true}).click();
    const seek=panel.getByLabel('Command position');
    await group('Recorded command replay');
    await seek.focus();await seek.press('Home');
    assert.equal(await seek.inputValue(),'0','Timeline must seek to the initial boundary');
    await panel.getByRole('button',{name:'Return to live',exact:true}).click();
    await group('Scenario runner');
    const downloadPromise=page.waitForEvent('download',{timeout:15000});
    await click('Export session evidence');
    const download=await downloadPromise;
    const bytes=readFileSync(await download.path());
    const data=JSON.parse(bytes.toString('utf8'));
    assert.equal(data.schema,'zarc.studio.mission/1');
    const commands=data.commands.map(c=>c.type);
    for(const type of ['start','bus','ota-stage','ota-validate','ota-activate','ota-health'])assert.ok(commands.includes(type),'Missing '+type);
    assert.ok(data.commands.some(c=>c.type==='ota-validate'&&c.args.passed===false));
    assert.ok(data.commands.some(c=>c.type==='ota-health'&&c.args.passed===false));
    const rows=data.vehicleLog.events;
    const fault=rows.find(r=>r.kind==='fault'&&r.bus==='CAN'&&r.enabled);
    const restore=rows.find(r=>r.kind==='fault'&&r.bus==='CAN'&&!r.enabled);
    assert.ok(fault&&restore&&restore.seq>fault.seq,'Fault and restoration must be recorded');
    assert.ok(rows.some(r=>r.seq>restore.seq&&r.kind==='frame'&&r.bus==='CAN'&&r.action==='RECEIVE'),
      'Restoration must be followed by a fresh CAN frame');
    save(degraded?'fallback-mission.json':'normal-mission.json',bytes);
    check(degraded?'fallback-workflow':'fault-update-export',{commands:commands.length});
    if(!degraded){
      const guide=panel.locator('details').filter({has:page.getByText('Guided demonstration mode',{exact:true})});
      const count=await guide.count();
      if(count===0){
        if(process.env.SDV_REQUIRE_GUIDES==='1')throw Error('Guided demonstration mode is required but missing');
        report.checks.push({id:'guided-mode',status:'SKIPPED',reason:'Requires GAP-15 integration'});
      }else{
        await guide.locator(':scope > summary').click();
        for(const id of ['healing','ota','delivery']){
          await guide.getByLabel('Demonstration guide').selectOption(id);
          for(let i=0;i<8&&!await guide.getByRole('button',{name:'Next step'}).isDisabled();i++)
            await guide.getByRole('button',{name:'Next step'}).click();
          assert.equal(await guide.getByRole('button',{name:'Next step'}).isDisabled(),true);
          const nav=guide.getByRole('navigation',{name:'Demonstration views'});
          for(const name of ['Vehicle','Architecture','Scenario','Timeline','Evidence']){
            const b=nav.getByRole('button',{name,exact:true});await b.focus();await b.press('Enter');
            assert.equal(await b.getAttribute('aria-current'),'true');
          }
          const dp=page.waitForEvent('download',{timeout:15000});
          await guide.getByRole('button',{name:'Export demonstration evidence'}).click();
          const d=await dp,b=readFileSync(await d.path()),e=JSON.parse(b.toString());
          assert.equal(e.origin,'SYNTHETIC_BEHAVIOURAL');assert.ok(e.completedSteps>0);
          assert.ok(e.results.every(r=>r.status==='PASS'));assert.ok(e.results.length>0);
          save('guide-'+id+'.json',b);
        }
        check('guided-five-view-workflows');
      }
    }
    await context.close();
  }
  assert.deepEqual(report.errors,[],'Browser page errors');
  report.status=report.checks.some(c=>c.status==='SKIPPED')?'PARTIAL':'PASS';
}catch(error){
  report.status='FAIL';report.error=String(error.stack??error);process.exitCode=1;
}finally{
  if(browser)await browser.close();
  report.finishedAt=new Date().toISOString();
  writeFileSync(join(out,'report.json'),JSON.stringify(report,null,2)+'\n');
  if(report.error)console.error(report.error);
  console.log('SDV browser verification: '+report.status+' ('+out+')');
}
