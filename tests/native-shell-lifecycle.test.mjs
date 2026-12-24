/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* Composition-root lifecycle coverage for desktop/native-shell.mjs against a stubbed Electron
   API. Electron is candidate-only and not installed; these tests qualify the wiring of the
   composition root (menu construction, grant propagation, will-quit ordering, change debounce)
   under a stub, not the behaviour of the native desktop application. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {nativeDocumentChannel} from '../desktop/native-documents.mjs';
import {nativeDockChannel} from '../desktop/native-dock.mjs';
import {nativeWorkspaceChannel} from '../desktop/native-workspace.mjs';
import {workspacePages} from '../desktop/window-manager.mjs';
import {countLog,freePort,logIndexOf,menuSection,openShell,waitFor,waitForQuiet} from './native-shell-harness.mjs';

const quitEvent=()=>({prevented:0,preventDefault(){this.prevented++}});
const click=(template,section,label)=>{const item=menuSection(template,section).submenu.find(entry=>entry.label===label);if(!item)throw Error('menu item missing: '+label);item.click();return item};
// Tests that never exercise the quit path still release the loopback server and store lock.
async function shutdown(C){C.app.emit('will-quit',quitEvent());await waitFor(C,()=>C.quits>=1,'cleanup quit')}

test('owned-host shell grants combined workspace and dock authority to every window',async t=>{
 const port=await freePort();
 const C=await openShell(t,'grant-owned-host',{argv:['--port',String(port),'--choose-workspace','--performance-diagnostics']});
 assert.ok(countLog(C,'app:enableSandbox')>=1);assert.ok(countLog(C,'app:single-instance-lock')>=1);
 assert.equal(C.ipc.get(nativeWorkspaceChannel)?typeof C.ipc.get(nativeWorkspaceChannel):'missing','function');
 assert.equal(C.ipc.has(nativeWorkspaceChannel),true);assert.equal(C.ipc.has(nativeDockChannel),true);assert.equal(C.ipc.has(nativeDocumentChannel),true);
 assert.equal(C.windows.length,1);assert.equal(C.windows[0].url,'http://127.0.0.1:'+port+'/#workspace=vehicle');
 const grants=C.log.filter(([type])=>type==='ws:grant'||type==='dock:grant');
 assert.deepEqual(grants.map(([type])=>type),['ws:grant','dock:grant']);
 assert.equal(grants[0][1],C.windows[0].webContents);assert.equal(grants[1][1],C.windows[0].webContents);
 // A second window created through the File menu receives the same combined grant.
 click(C.menu,'File','New workspace window');
 assert.equal(C.windows.length,2);
 const later=C.log.filter(([type,payload])=>(type==='ws:grant'||type==='dock:grant')&&payload===C.windows[1].webContents);
 assert.deepEqual(later.map(([type])=>type),['ws:grant','dock:grant']);
 // Closing a window revokes both authorities; a dock-only revoke (or workspace-only) breaks this.
 C.windows[0].close();
 await waitFor(C,()=>C.log.some(([type])=>type==='dock:revoke'),'dock revoke');
 assert.equal(C.log.filter(([type,payload])=>type==='ws:revoke'&&payload===C.windows[0].webContents).length,1);
 assert.equal(C.log.filter(([type,payload])=>type==='dock:revoke'&&payload===C.windows[0].webContents).length,1);
 await shutdown(C);
});

test('menu reflects host capability, page catalog and diagnostics opt-in',async t=>{
 const C=await openShell(t,'menu-owned-host',{argv:['--port',String(await freePort()),'--choose-workspace','--performance-diagnostics']});
 const labels=C.menu.map(entry=>entry.label??entry.role);
 assert.deepEqual(labels,process.platform==='darwin'?['appMenu','File','Edit','Workspace','Performance','Window']:['File','Edit','Workspace','Performance','Window']);
 const file=menuSection(C.menu,'File').submenu;
 assert.deepEqual(file.map(entry=>entry.label??entry.role),['New workspace window','Open project configuration…','Open workspace configuration…','Close window',...(process.platform==='darwin'?[]:['quit'])]);
 assert.equal(file[0].accelerator,'CmdOrCtrl+Shift+N');assert.equal(file[1].accelerator,'CmdOrCtrl+O');
 assert.equal(file[1].enabled,true);assert.equal(file[2].enabled,true); // document inbox exists on the owned host
 const edit=menuSection(C.menu,'Edit').submenu;
 assert.deepEqual(edit.map(entry=>entry.type??entry.role),['undo','redo','separator','cut','copy','paste','selectAll']);
 assert.deepEqual(menuSection(C.menu,'Workspace').submenu.map(entry=>entry.label),workspacePages.map(page=>'Open '+page[0].toUpperCase()+page.slice(1)+' in new window'));
 const win=menuSection(C.menu,'Window').submenu;
 assert.deepEqual(win.map(entry=>entry.label??entry.role).slice(0,2),['minimize','zoom']);
 assert.equal(win[2].accelerator,'CmdOrCtrl+Alt+PageDown');assert.equal(win[3].accelerator,'CmdOrCtrl+Alt+PageUp');
 assert.deepEqual(win.map(entry=>entry.label).filter(Boolean).slice(2),['Recover visible window positions','Reopen failed workspace window…']);
 assert.ok(menuSection(C.menu,'Performance'),'diagnostics launch adds the Performance section');
 assert.ok(C.log.some(([type,name])=>type==='app:once'&&name==='will-quit'),'diagnostics arms its own once-handler on will-quit');
 assert.equal(C.screen.listenerCount('display-added'),1);assert.equal(C.screen.listenerCount('display-metrics-changed'),1);
 // Menu wiring reaches the window manager and the guarded failure paths, not just the template.
 click(C.menu,'File','Open project configuration…');
 await waitFor(C,()=>C.log.some(([type,title])=>type==='dialog:open'&&title==='Open ZARC project'),'document picker');
 click(C.menu,'Window','Reopen failed workspace window…');
 assert.ok(C.log.some(([type,detail])=>type==='dialog:error'&&detail.includes('Workspace recovery unavailable')));
 click(C.menu,'Performance','Export native performance report…');
 await waitFor(C,()=>C.log.some(([type,title])=>type==='dialog:save'&&title==='Export opt-in native performance observations'),'save dialog');
 assert.equal(C.log.filter(([type,detail])=>type==='dialog:error'&&detail.includes('Performance export failed')).length,0);
 await shutdown(C);
});

test('layout changes debounce into one save, preserve the last nonempty snapshot and revoke on quit',async t=>{
 const C=await openShell(t,'debounce-owned-host',{argv:['--port',String(await freePort()),'--choose-workspace']});
 const win=C.windows[0];
 await waitFor(C,()=>countLog(C,'session:save')>=1,'initial debounced save');
 assert.equal(C.log.filter(([type,value])=>type==='session:save').at(-1)[1].windows.length,1);
 // Rapid moves must coalesce into exactly one additional flush of the final bounds.
 const before=countLog(C,'session:save');
 win.setBounds({x:100});win.setBounds({x:200});win.setBounds({x:300});
 assert.equal(countLog(C,'session:save'),before,'no flush before the debounce window elapses');
 await waitFor(C,()=>countLog(C,'session:save')>=before+1,'debounced flush');
 // Nothing else may flush: watch the recorded log until it has been quiet past the shell's own
 // debounce deadline, so a late coalesced write restarts the window instead of slipping past it.
 await waitForQuiet(C,'three rapid moves coalesced into one flush');
 assert.equal(countLog(C,'session:save'),before+1,'the three moves produced exactly one flush');
 assert.equal(C.log.filter(([type,value])=>type==='session:save').at(-1)[1].windows[0].bounds.x,300);
 // Closing every window must flush the retained nonempty snapshot immediately.
 const nonempty=countLog(C,'session:save');
 win.close();
 await waitFor(C,()=>countLog(C,'session:save')>=nonempty+1,'last-nonempty flush');
 assert.equal(countLog(C,'session:save'),nonempty+1);
 assert.equal(C.log.filter(([type,value])=>type==='session:save').at(-1)[1].windows.length,1);
 assert.equal(C.log.filter(([type,value])=>type==='session:save').at(-1)[1].windows[0].bounds.x,300);
 await shutdown(C);
});

test('will-quit closes admissions before host and store shutdown, then quits exactly once',async t=>{
 const C=await openShell(t,'ordered-shutdown',{argv:['--port',String(await freePort()),'--choose-workspace','--performance-diagnostics']});
 await waitFor(C,()=>countLog(C,'session:save')>=1,'startup flush armed');
 click(C.menu,'File','New workspace window'); // arms a fresh debounce timer that quit must cancel
 const event=quitEvent();
 C.app.emit('will-quit',event);
 assert.equal(event.prevented,1,'the first will-quit defers to asynchronous teardown');
 await waitFor(C,()=>logIndexOf(C,'app:quit')>=0,'app.quit');
 const at=type=>logIndexOf(C,type);
 const start=at('menu:set');
 assert.ok(start>=0&&at('dock:closeAdmission')>start&&at('ws:closeAdmission')>at('dock:closeAdmission')&&at('wsstore:close')>at('ws:closeAdmission')&&at('host:close')>at('wsstore:close'),'admission closes run before host and store shutdown begins');
 assert.ok(at('wsstore:closed')>at('wsstore:close')&&at('host:closed')>at('host:close')&&at('app:quit')>Math.max(at('wsstore:closed'),at('host:closed')),'app.quit runs only after both close promises settle');
 assert.equal(C.quits,1);
 const second=quitEvent();
 C.app.emit('will-quit',second);
 assert.equal(second.prevented,0);assert.equal(C.quits,1);
 assert.equal(countLog(C,'ws:closeAdmission'),1);assert.equal(countLog(C,'dock:closeAdmission'),1);assert.equal(countLog(C,'host:close'),1);
 // The pending debounce timer must not flush after teardown.
 const saves=countLog(C,'session:save');
 await waitForQuiet(C,'the cancelled quit debounce');
 assert.equal(countLog(C,'session:save'),saves,'clearTimeout(pending) cancelled the in-flight flush');
});

test('a rejected shutdown close is surfaced instead of swallowed',async t=>{
 const C=await openShell(t,'failing-shutdown',{argv:['--port',String(await freePort()),'--choose-workspace'],failStore:true});
 await waitFor(C,()=>countLog(C,'session:save')>=1,'startup flush armed');
 const seen=[];const original=console.error;
 console.error=(...args)=>seen.push(args);
 t.after(()=>{console.error=original});
 C.app.emit('will-quit',quitEvent());
 await waitFor(C,()=>logIndexOf(C,'app:quit')>=0,'quit after rejected close');
 console.error=original;
 assert.equal(seen.length,1);
 assert.equal(seen[0][0],'Native shutdown failed:');
 assert.match(String(seen[0][1].message),/wsstore close refused/);
 assert.equal(C.quits,1,'shutdown completes despite the rejected close');
});

test('host-free studio URL shell reports no combined authority and skips teardown',async t=>{
 const retained={version:1,windows:[{id:'00000000-0000-0000-0000-000000000001',page:'software',bounds:{x:10,y:10,width:900,height:600}}]};
 const C=await openShell(t,'studio-url-only',{argv:['--studio-url','http://127.0.0.1:8760/'],retained,messageBoxSync:1});
 // The retained layout is restored verbatim instead of opening a fresh vehicle window.
 assert.equal(C.windows.length,1);assert.equal(C.windows[0].url,'http://127.0.0.1:8760/#workspace=software');
 assert.equal(C.log.filter(([type])=>type==='ws:grant'||type==='dock:grant').length,0);
 assert.equal(countLog(C,'ipc:handle'),0);
 assert.equal(menuSection(C.menu,'File').submenu.find(entry=>entry.label==='Open project configuration…').enabled,false);
 assert.throws(()=>menuSection(C.menu,'Performance'),/menu section missing/);
 // No host and no shared store: the will-quit handler must return without any side effects.
 const event=quitEvent(),before=C.quits;
 C.app.emit('will-quit',event);
 assert.equal(event.prevented,0);assert.equal(C.quits,before);
 assert.equal(countLog(C,'ws:closeAdmission'),0);assert.equal(countLog(C,'host:close'),0);assert.equal(countLog(C,'wsstore:close'),0);
 // before-quit flushes the live snapshot synchronously and freezes further layout writes.
 const saves=countLog(C,'session:save');
 C.app.emit('before-quit',quitEvent());
 assert.equal(countLog(C,'session:save'),saves+1);
 assert.equal(C.log.filter(([type,value])=>type==='session:save').at(-1)[1].windows[0].id,retained.windows[0].id);
 C.windows[0].close();
 click(C.menu,'File','New workspace window'); // while quitting, layout changes are ignored
 await waitForQuiet(C,'a layout change refused while quitting');
 assert.equal(countLog(C,'session:save'),saves+1);
 // activate reopens a window when none remain; second-instance focuses an existing one.
 assert.equal(C.windows.filter(w=>!w.isDestroyed()).length,1);
 C.windows[1].close();
 C.app.emit('activate');
 assert.equal(C.windows.length,3);assert.equal(C.windows[2].url,'http://127.0.0.1:8760/#workspace=vehicle');
 C.app.emit('second-instance',{},['node','electron','--port','8760']);
 assert.equal(C.focused,C.windows[2]);
 C.app.emit('second-instance',{},['node','electron','--choose-workspace']);
 assert.ok(C.log.some(([type,detail])=>type==='dialog:error'&&detail.includes('Close Studio before choosing a different shared workspace')));
 if(process.platform!=='darwin'){const beforeQuit=C.quits;C.app.emit('window-all-closed');assert.equal(C.quits,beforeQuit+1)}
});

// PRD-293 claimed native windows close without an unsaved-work check. They do not: the page
// guard at studio/app.mjs:1655 cancels the unload and desktop/window-manager.mjs answers the
// resulting will-prevent-unload with an operator dialog. This is the composition-root half of
// that chain — the shell's own wiring of the veto, the keep-editing release and the quit flush.
test('native window close keeps the unsaved-work veto and keeping editing resumes layout persistence',async t=>{
 const retained={version:1,windows:[{id:'00000000-0000-0000-0000-000000000002',page:'vehicle',bounds:{x:20,y:20,width:1000,height:700}}]};
 const C=await openShell(t,'unsaved-veto',{argv:['--studio-url','http://127.0.0.1:8761/'],retained,messageBoxSync:1});
 await new Promise(resolve=>setTimeout(resolve,400)); // let the restore debounce land before counting
 const win=C.windows[0],wc=win.webContents;
 const unsavedPrompt=()=>C.log.filter(([type,value])=>type==='dialog:sync'&&value.includes('unsaved engineering changes'));
 assert.equal(unsavedPrompt().length,0,'no close prompt before a close is attempted');
 assert.equal(menuSection(C.menu,'File').submenu.find(entry=>entry.label==='Close window').role,'close','the menu closes through Electron close, so the unload veto runs');
 // A cancelling renderer must reach the operator, and keeping editing must never be a close.
 C.cfg.messageBoxSync=0;
 let attempt=quitEvent();
 wc.emit('will-prevent-unload',attempt);
 assert.equal(unsavedPrompt().length,1,'the veto names the unsaved engineering changes');
 assert.equal(attempt.prevented,0,'keeping editing is not an affirmative discard');
 assert.equal(win.destroyed,undefined,'the vetoed window survives the close attempt');
 // before-quit freezes layout writes; the keep-editing answer must release that freeze.
 const saves=countLog(C,'session:save');
 C.app.emit('before-quit',quitEvent());
 assert.equal(countLog(C,'session:save'),saves+1,'before-quit flushes the live snapshot once');
 C.cfg.messageBoxSync=0;
 attempt=quitEvent();
 wc.emit('will-prevent-unload',attempt);
 assert.equal(attempt.prevented,0,'a quit attempt still needs one explicit discard per window');
 win.emit('move');
 await waitFor(C,()=>countLog(C,'session:save')>saves+1,'layout persistence after keeping editing');
 // Only an affirmative discard releases the window.
 C.cfg.messageBoxSync=1;
 attempt=quitEvent();
 wc.emit('will-prevent-unload',attempt);
 assert.equal(attempt.prevented,1,'an explicit discard lets the window go');
 assert.equal(unsavedPrompt().length,3,'every close attempt asked the operator');
});

test('refused launches quit the app without opening a shell',async t=>{
 const bad=await openShell(t,'refused-port',{argv:['--port','99'],expectStart:'refused'});
 assert.ok(bad.log.some(([type,detail])=>type==='dialog:error'&&detail.includes('ZARC Studio startup refused')&&detail.includes('Choose a local port from 1024 to 65535')));
 assert.equal(countLog(bad,'menu:build'),0);assert.equal(bad.quits,1);
 const dup=await openShell(t,'duplicate-instance',{singleInstance:false,expectStart:'none'});
 assert.ok(dup.log.some(([type])=>type==='app:quit'));
 assert.equal(countLog(dup,'app:whenReady'),0);assert.equal(countLog(dup,'menu:build'),0);
});
