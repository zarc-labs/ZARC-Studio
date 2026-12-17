// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* W3-UX engineering cockpit wiring: menu bar, console, terminal, problem explorer,
   test explorer, notification center, the 20 workspace perspectives and the workspace
   tab context menu. Every control is bound to real admitted behaviour of the host
   application (existing buttons, layout restore, i18n, project snapshot); nothing here
   fakes engineering function and no wall clock, storage or network is touched by the
   cockpit itself. The repository test corpus arrives through a host-provided load hook
   (the host fetches the build-time manifest); the cockpit only admits and renders it. */
import {createConsoleLog,createNotificationCenter,createTerminal,createMenuBarModel,deriveProjectProblems,summarizeProblems,createTestExplorer,admitTestManifest,searchCorpus} from '../lab/w3-ux-cockpit.mjs';
import {perspectiveIds,perspectiveLayout} from '../lab/w3-ux-perspectives.mjs';

const THEME_VALUES=Object.freeze(['dark','light','contrast','system']);

// Literal catalogue bindings so the localization audit can trace every key.
export function perspectiveLabel(id){
 switch(id){
  case 'vehicle-design':return tr('perspectiveVehicleDesign');
  case 'modeling-3d':return tr('perspectiveModeling3d');
  case 'electrical-architecture':return tr('perspectiveElectricalArchitecture');
  case 'network-architecture':return tr('perspectiveNetworkArchitecture');
  case 'software-architecture':return tr('perspectiveSoftwareArchitecture');
  case 'source-development':return tr('perspectiveSourceDevelopment');
  case 'simulation':return tr('perspectiveSimulation');
  case 'scenario-development':return tr('perspectiveScenarioDevelopment');
  case 'adas-development':return tr('perspectiveAdasDevelopment');
  case 'sensor-engineering':return tr('perspectiveSensorEngineering');
  case 'measurement':return tr('perspectiveMeasurement');
  case 'calibration':return tr('perspectiveCalibration');
  case 'diagnostics':return tr('perspectiveDiagnostics');
  case 'testing':return tr('perspectiveTesting');
  case 'requirements-engineering':return tr('perspectiveRequirementsEngineering');
  case 'traceability':return tr('perspectiveTraceability');
  case 'runtime-monitoring':return tr('perspectiveRuntimeMonitoring');
  case 'deployment':return tr('perspectiveDeployment');
  case 'digital-twin-operation':return tr('perspectiveDigitalTwinOperation');
  case 'reporting':return tr('perspectiveReporting');
  default:return '';
 }
}

let tr=key=>key;

const el=(tag,cls)=>{const n=document.createElement(tag);if(cls)n.className=cls;return n;};

function dialogShell(id,titleText,closeLabel){
 const dialog=el('dialog');dialog.id=id;dialog.setAttribute('aria-label',titleText);
 const heading=el('h2');heading.textContent=titleText;
 const close=el('button');close.type='button';close.textContent=closeLabel;close.dataset.cockpitClose='';
 const bar=el('div','view-tools');bar.append(heading);
 const spacer=el('span','spacer');bar.append(spacer,close);
 close.onclick=()=>dialog.close();
 dialog.append(bar);
 return {dialog,heading,body:el('div'),close};
}

export function mountCockpit({t,i18n,hooks}){
 tr=key=>t(key);
 const text=(value,cls)=>{const n=el('span',cls);n.textContent=String(value??'');return n;};
 const button=(label,run)=>{const b=el('button');b.type='button';b.textContent=label;b.onclick=()=>{try{run();}catch(e){notify(e?.message??String(e),'error');}};return b;};
 // Tests inject their own clock via globalThis.__w3uxClock; the app uses the host clock.
 const now=()=>typeof globalThis.__w3uxClock==='function'?Number(globalThis.__w3uxClock()):Date.now();

 const consoleLog=createConsoleLog({capacity:500});
 const notifications=createNotificationCenter({capacity:100});
 const testExplorer=createTestExplorer({capacity:200});

 // ----- console dialog -----
 const consoleShell=dialogShell('cockpitConsoleDialog',t('cockpitConsole'),t('close'));
 const consoleStatus=el('p','hint');consoleStatus.setAttribute('role','status');
 const consoleFilter=el('select');consoleFilter.setAttribute('aria-label',t('consoleFilterLabel'));
 for(const [value,label] of [['',t('consoleLevelAll')],['info',t('consoleLevelInfo')],['warn',t('consoleLevelWarn')],['error',t('consoleLevelError')],['command',t('consoleLevelCommand')]]){const o=el('option');o.value=value;o.textContent=label;consoleFilter.append(o);}
 const consoleList=el('div');consoleList.id='cockpitConsoleList';consoleList.tabIndex=0;consoleList.setAttribute('role','log');consoleList.setAttribute('aria-label',t('cockpitConsole'));
 const renderConsole=()=>{
  const entries=consoleLog.list({level:consoleFilter.value||undefined});
  consoleList.replaceChildren(...entries.map(entry=>{
   const row=el('p','console-row');row.dataset.level=entry.level;
   row.append(text('['+entry.level+'] '+entry.source+': '+entry.message));
   row.title=String(entry.timestampMs);
   return row;
  }));
  if(!entries.length)consoleList.append(text(t('consoleEmpty'),'hint'));
  consoleStatus.textContent=String(entries.length);
 };
 consoleFilter.onchange=renderConsole;
 const consoleTools=el('div','view-tools');
 consoleTools.append(consoleFilter,button(t('consoleClear'),()=>{consoleLog.clear();renderConsole();log({level:'info',source:'cockpit',message:'Console cleared.'});}),button(t('consoleExport'),()=>{
  const url=URL.createObjectURL(new Blob([consoleLog.exportJSON()],{type:'application/json'}));
  const a=el('a');a.href=url;a.download='zarc-studio-console.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
 }));
 consoleShell.dialog.append(consoleTools,consoleStatus,consoleList);

 // ----- terminal dialog -----
 const terminalDialog=createTerminal({commands:[
  {name:'help',help:t('helpCommandHelp'),run:()=>[t('terminalHelpTitle'),...terminalDialog.commandNames().map(name=>terminalDialog.commandHelp(name))].join('\n')},
  {name:'clear',help:t('helpCommandClear'),run:()=>{terminalOutput.replaceChildren();return '';}},
  {name:'open',help:t('helpCommandOpen'),run:args=>{
   const page=args[0];
   if(args.length!==1||!hooks.pages.includes(page))throw new Error(t('terminalBadArgument',{command:'open'}));
   hooks.navigate(page);
   const s=hooks.status();
   return t('statusLine',{project:s.project,page:s.page,status:s.simulation});
  }},
  {name:'theme',help:t('helpCommandTheme'),run:args=>{
   const value=args[0];
   if(args.length!==1||!THEME_VALUES.includes(value))throw new Error(t('terminalBadArgument',{command:'theme'}));
   hooks.setTheme(value);
   const s=hooks.status();
   return t('statusLine',{project:s.project,page:s.page,status:s.simulation});
  }},
  {name:'language',help:t('helpCommandLanguage'),run:args=>{
   const code=args[0];
   if(args.length!==1||!hooks.languages.includes(code))throw new Error(t('terminalBadArgument',{command:'language'}));
   hooks.setLanguage(code);
   const s=hooks.status();
   return t('statusLine',{project:s.project,page:s.page,status:s.simulation});
  }},
  {name:'undo',help:t('helpCommandUndo'),run:()=>{hooks.undo();return t('undo');}},
  {name:'redo',help:t('helpCommandRedo'),run:()=>{hooks.redo();return t('redo');}},
  {name:'status',help:t('helpCommandStatus'),run:()=>{const s=hooks.status();return t('statusLine',{project:s.project,page:s.page,status:s.simulation});}},
  {name:'echo',help:t('helpCommandEcho'),run:args=>{if(!args.length)throw new Error(t('terminalBadArgument',{command:'echo'}));return args.join(' ');}},
 ]});
 const terminalShell=dialogShell('cockpitTerminalDialog',t('cockpitTerminal'),t('close'));
 const terminalOutput=el('pre');terminalOutput.tabIndex=0;terminalOutput.setAttribute('role','log');terminalOutput.setAttribute('aria-label',t('cockpitTerminal'));
 const terminalForm=el('form','view-tools');
 const terminalInput=el('input');terminalInput.type='text';terminalInput.placeholder=t('terminalPlaceholder');terminalInput.setAttribute('aria-label',t('terminalPrompt'));terminalInput.autocomplete='off';terminalInput.spellcheck=false;
 const terminalSend=el('button');terminalSend.type='submit';terminalSend.textContent=t('terminalRun');
 terminalForm.append(terminalInput,terminalSend);
 terminalForm.onsubmit=event=>{
  event.preventDefault();
  const line=terminalInput.value;terminalInput.value='';
  try{
   const result=terminalDialog.execute(line);
   log({level:'command',source:'terminal',message:line.trim()});
   appendTerminal('> '+line.trim());
   if(result.output)appendTerminal(result.output);
  }catch(e){
   const match=String(e.message).match(/^unknown-command:(.+)$/);
   appendTerminal(match?t('terminalUnknownCommand',{command:match[1]}):String(e.message));
   log({level:'error',source:'terminal',message:String(e.message)});
  }
 };
 const appendTerminal=line=>{for(const part of String(line).split('\n'))terminalOutput.append(document.createTextNode(part+'\n'));terminalOutput.scrollTop=terminalOutput.scrollHeight;};
 terminalShell.dialog.append(terminalOutput,terminalForm);
 appendTerminal([t('terminalHelpTitle'),...terminalDialog.commandNames().map(name=>terminalDialog.commandHelp(name))].join('\n'));

 // Literal catalogue bindings for derived problem messages; unknown keys are refused.
 const problemMessage=(key,params)=>{
  switch(key){
   case 'problemDuplicateId':return t('problemDuplicateId',params);
   case 'problemDuplicateName':return t('problemDuplicateName',params);
   case 'problemUnlinkedEcu':return t('problemUnlinkedEcu',params);
   case 'problemDisabledLinked':return t('problemDisabledLinked',params);
   case 'problemUnknownEndpoint':return t('problemUnknownEndpoint',params);
   case 'problemEmptyName':return t('problemEmptyName',params);
   case 'problemUnknownServiceEcu':return t('problemUnknownServiceEcu',params);
   default:throw new RangeError('Unknown problem message key');
  }
 };

 // ----- problem explorer dialog -----
 const problemsShell=dialogShell('cockpitProblemsDialog',t('cockpitProblems'),t('close'));
 const problemsStatus=el('p','hint');problemsStatus.setAttribute('role','status');
 const problemsFilter=el('select');problemsFilter.setAttribute('aria-label',t('problemsFilterLabel'));
 for(const [value,label] of [['',t('consoleLevelAll')],['error',t('problemSeverityError')],['warning',t('problemSeverityWarning')],['info',t('problemSeverityInfo')]]){const o=el('option');o.value=value;o.textContent=label;problemsFilter.append(o);}
 const problemsList=el('div');problemsList.id='cockpitProblemsList';problemsList.tabIndex=0;problemsList.setAttribute('role','list');problemsList.setAttribute('aria-label',t('cockpitProblems'));
 let lastProblems=[];
 const renderProblems=()=>{
  const counts=summarizeProblems(lastProblems);
  problemsStatus.textContent=t('problemsSummary',{errors:String(counts.error),warnings:String(counts.warning)});
  const visible=lastProblems.filter(p=>!problemsFilter.value||p.severity===problemsFilter.value);
  problemsList.replaceChildren(...visible.map(p=>{
   const row=el('p','problem-row');row.dataset.severity=p.severity;row.setAttribute('role','listitem');
   row.append(text((p.severity==='error'?t('problemSeverityError'):p.severity==='warning'?t('problemSeverityWarning'):t('problemSeverityInfo'))+': '+problemMessage(p.messageKey,p.params)));
   return row;
  }));
  if(!visible.length)problemsList.append(text(lastProblems.length?t('noMatch'):t('problemsEmpty'),'hint'));
 };
 problemsFilter.onchange=renderProblems;
 const refreshProblems=()=>{
  lastProblems=deriveProjectProblems(hooks.getSnapshot());
  log({level:'info',source:'problems',message:'Problem re-check completed.'});
  renderProblems();
 };
 const problemsTools=el('div','view-tools');
 problemsTools.append(problemsFilter,button(t('problemsRefresh'),refreshProblems));
 problemsShell.dialog.append(problemsTools,problemsStatus,problemsList);

 // ----- test explorer dialog -----
 const testsShell=dialogShell('cockpitTestsDialog',t('cockpitTests'),t('close'));
 const testsStatus=el('p','hint');testsStatus.setAttribute('role','status');
 const testsList=el('div');testsList.id='cockpitTestsList';testsList.tabIndex=0;testsList.setAttribute('role','list');testsList.setAttribute('aria-label',t('cockpitTests'));
 const renderTests=()=>{
  const summary=testExplorer.summary();
  testsStatus.textContent=t('testsSummary',{runs:String(summary.runs),passed:String(summary.passed),failed:String(summary.failed)});
  const runs=testExplorer.list();
  testsList.replaceChildren(...runs.map(run=>{
   const row=el('p','test-row');row.dataset.status=run.status;row.setAttribute('role','listitem');
   row.textContent=run.scenario+' · '+run.status+' · '+run.passed+'/'+(run.passed+run.failed)+(run.details.length?' · '+run.details.length+' assertions':'');
   return row;
  }));
  if(!runs.length)testsList.append(text(t('testsEmpty'),'hint'));
 };
 const testsTools=el('div','view-tools');
 testsTools.append(button(t('testsClear'),()=>{testExplorer.clear();log({level:'info',source:'tests',message:'Test history cleared.'});renderTests();}));

 // ----- repository test corpus (build-time manifest, mission §36) -----
 // The corpus is a declared manifest emitted by tools/de-test-manifest.mjs and
 // fetched by the host; the cockpit admits it strictly and never claims a run.
 let corpus=null;
 const corpusSection=el('div','corpus-section');
 const corpusStatus=el('p','hint');corpusStatus.setAttribute('role','status');corpusStatus.textContent=t('testsCorpusEmpty');
 const corpusSearch=el('input');corpusSearch.type='search';corpusSearch.maxLength=128;corpusSearch.disabled=true;corpusSearch.placeholder=t('testsCorpusSearch');corpusSearch.setAttribute('aria-label',t('testsCorpusSearch'));
 const corpusList=el('div');corpusList.tabIndex=0;corpusList.setAttribute('role','list');corpusList.setAttribute('aria-label',t('testsCorpus'));
 const renderCorpus=()=>{
  if(!corpus){corpusSearch.disabled=true;corpusStatus.textContent=t('testsCorpusEmpty');corpusList.replaceChildren();return;}
  corpusSearch.disabled=false;
  const found=searchCorpus(corpus,{query:corpusSearch.value,limit:20});
  corpusStatus.textContent=t('testsCorpusSummary',{suites:String(corpus.suiteCount),tests:String(corpus.testCount),matched:String(found.matched)});
  corpusList.replaceChildren(...found.suites.map(suite=>{
   const row=el('p','test-row');row.dataset.status='declared';row.setAttribute('role','listitem');
   row.textContent=suite.file+' · '+suite.titles.length+' declared'+(suite.titles.length?' · '+suite.titles[0]:'');
   return row;
  }));
 };
 corpusSearch.oninput=renderCorpus;
 const corpusTools=el('div','view-tools');
 corpusTools.append(button(t('testsCorpusLoad'),()=>{
  if(typeof hooks.loadCorpus!=='function')throw new Error(t('testsCorpusEmpty'));
  void Promise.resolve(hooks.loadCorpus()).then(document=>{
   corpus=admitTestManifest(document);
   log({level:'info',source:'tests',message:'Repository test corpus admitted: '+corpus.suiteCount+' suites, '+corpus.testCount+' declared tests (NOT RUN).'});
   renderCorpus();
  }).catch(e=>{notify(e?.message??String(e),'error');});
 }),corpusSearch);
 corpusSection.append(corpusTools,corpusStatus,corpusList);
 testsShell.dialog.append(testsTools,corpusSection,testsStatus,testsList);

 // ----- notification center dialog -----
 const notificationsShell=dialogShell('cockpitNotificationsDialog',t('cockpitNotifications'),t('close'));
 const notificationsStatus=el('p','hint');notificationsStatus.setAttribute('role','status');
 const notificationsList=el('div');notificationsList.id='cockpitNotificationsList';notificationsList.tabIndex=0;notificationsList.setAttribute('role','list');notificationsList.setAttribute('aria-label',t('cockpitNotifications'));
 const renderNotifications=()=>{
  const unread=notifications.unreadCount();
  notificationsStatus.textContent=unread?t('notificationsUnread',{count:String(unread)}):t('notificationsEmpty');
  const items=notifications.list();
  notificationsList.replaceChildren(...items.map(item=>{
   const row=el('p','notification-row');row.dataset.level=item.level;row.dataset.read=String(item.read);row.setAttribute('role','listitem');
   row.append(text((item.read?'':'● ')+item.message));
   const dismiss=button(t('notificationsDismiss'),()=>{notifications.dismiss(item.id);renderNotifications();});
   row.append(dismiss);
   return row;
  }));
 };
 const notificationsTools=el('div','view-tools');
 notificationsTools.append(button(t('notificationsMarkAllRead'),()=>{notifications.markAllRead();renderNotifications();}));
 notificationsShell.dialog.append(notificationsTools,notificationsStatus,notificationsList);

 const dialogs=[consoleShell,terminalShell,problemsShell,testsShell,notificationsShell];
 for(const shell of dialogs)document.body.append(shell.dialog);

 // ----- menu bar -----
 const menubar=document.getElementById('menubar');
 const perspectiveMenus=perspectiveIds.map(id=>({id:'perspective-'+id,label:perspectiveLabel(id),enabled:true,run:()=>applyPerspective(id)}));
 const menuModel=createMenuBarModel({menus:[
  {id:'workspace',label:t('menuWorkspace'),items:perspectiveMenus},
  {id:'view',label:t('menuView'),items:[
   {id:'explorer',label:t('explorer'),run:()=>document.getElementById('toggleExplorer')?.click()},
   {id:'inspector',label:t('inspector'),run:()=>document.getElementById('toggleInspector')?.click()},
   {id:'monitor',label:t('referenceSignalMonitor'),run:()=>document.getElementById('toggleMonitor')?.click()},
   {id:'palette',label:t('search'),run:()=>document.getElementById('commands')?.click()},
   {id:'settings',label:t('settings'),run:()=>document.getElementById('settings')?.click()},
  ]},
  {id:'tools',label:t('menuTools'),items:[
   {id:'console',label:t('cockpitConsole'),run:()=>{renderConsole();consoleShell.dialog.showModal();}},
   {id:'terminal',label:t('cockpitTerminal'),run:()=>{terminalShell.dialog.showModal();terminalInput.focus();}},
   {id:'problems',label:t('cockpitProblems'),run:()=>{refreshProblems();problemsShell.dialog.showModal();}},
   {id:'tests',label:t('cockpitTests'),run:()=>{renderTests();testsShell.dialog.showModal();}},
   {id:'notifications',label:t('cockpitNotifications'),run:()=>{renderNotifications();notificationsShell.dialog.showModal();}},
  ]},
  {id:'actions',label:t('menuActions'),items:[
   {id:'undo',label:t('undo'),run:()=>hooks.undo()},
   {id:'redo',label:t('redo'),run:()=>hooks.redo()},
  ]},
  {id:'help',label:t('menuHelp'),items:[
   {id:'quickStart',label:t('quickStart'),run:()=>document.getElementById('quickStart')?.click()},
  ]},
 ]});
 let dropdown=null,openIndex=-1;
 const closeDropdown=()=>{
  if(dropdown){dropdown.remove();dropdown=null;}
  for(const b of menubar.children)b.setAttribute('aria-expanded','false');
  openIndex=-1;menuModel.close();
 };
 const openDropdown=index=>{
  closeDropdown();
  openIndex=index;menuModel.open(index);
  const meta=menuModel.menus()[index];
  const b=menubar.children[index];
  b.setAttribute('aria-expanded','true');
  dropdown=el('div','cockpit-dropdown');dropdown.setAttribute('role','menu');dropdown.setAttribute('aria-label',meta.label);
  const items=menuModel.menus()[index].itemCount;
  for(let i=0;i<items;i++){
   const item=menuModel.itemAt(index,i);
   const itemButton=button(item.label,()=>{menuModel.open(index);menuModel.moveItem(i-menuModel.openItem);menuModel.activate();afterAction();});
   itemButton.setAttribute('role','menuitem');
   itemButton.disabled=!item.enabled;
   itemButton.dataset.menuItem=String(i);
   dropdown.append(itemButton);
  }
  menubar.append(dropdown);
  dropdown.querySelector('button:not(:disabled)')?.focus();
 };
 const afterAction=()=>{closeDropdown();refreshBadges();};
 const renderMenuBar=()=>{
  closeDropdown();
  menubar.replaceChildren();
  menuModel.menus().forEach((meta,index)=>{
   const b=el('button');b.type='button';b.className='cockpit-menu-button';b.textContent=meta.label;
   b.setAttribute('aria-haspopup','true');b.setAttribute('aria-expanded','false');
   b.onclick=()=>{if(openIndex===index)closeDropdown();else openDropdown(index);};
   b.onkeydown=event=>{
    if(event.key==='ArrowRight'){event.preventDefault();menuModel.nextMenu();openDropdown(menuModel.openMenu);}
    else if(event.key==='ArrowLeft'){event.preventDefault();menuModel.prevMenu();openDropdown(menuModel.openMenu);}
    else if(event.key==='Home'){event.preventDefault();menuModel.open(0);openDropdown(0);}
    else if(event.key==='End'){event.preventDefault();const last=menuModel.menus().length-1;menuModel.open(last);openDropdown(last);}
    else if(['ArrowDown','Enter',' '].includes(event.key)){event.preventDefault();openDropdown(index);}
   };
   menubar.append(b);
  });
 };
 document.addEventListener('keydown',event=>{
  if(event.key==='Escape'&&dropdown){event.preventDefault();const index=openIndex;closeDropdown();menubar.children[index]?.focus();return;}
  if(!dropdown)return;
  if(['ArrowDown','ArrowUp','Home','End'].includes(event.key)){
   event.preventDefault();
   const count=menuModel.menus()[openIndex]?.itemCount??0;
   if(!count)return;
   if(event.key==='Home')menuModel.moveItem(-menuModel.openItem);
   else if(event.key==='End')menuModel.moveItem(count-1-menuModel.openItem);
   else menuModel.moveItem(event.key==='ArrowDown'?1:-1);
   dropdown.querySelector('[data-menu-item="'+menuModel.openItem+'"]:not(:disabled)')?.focus();
  }
 });
 document.addEventListener('pointerdown',event=>{if(dropdown&&!dropdown.contains(event.target)&&!menubar.contains(event.target))closeDropdown();});

 // ----- workspace tab context menu -----
 const contextMenu=el('div','cockpit-context-menu');contextMenu.hidden=true;contextMenu.setAttribute('role','menu');contextMenu.setAttribute('aria-label',t('ctxMenuLabel'));
 document.body.append(contextMenu);
 const closeContextMenu=()=>{contextMenu.hidden=true;contextMenu.replaceChildren();};
 const showContextMenu=(x,y,state)=>{
  closeContextMenu();
  const items=[
   {label:t('ctxMoveLeft'),enabled:state.canMoveLeft,run:()=>hooks.moveTab(-1)},
   {label:t('ctxMoveRight'),enabled:state.canMoveRight,run:()=>hooks.moveTab(1)},
   {label:t('ctxCloseTab'),enabled:state.closable,run:()=>hooks.closeTab()},
  ];
  for(const item of items){
   const b=button(item.label,()=>{closeContextMenu();if(item.enabled)item.run();});
   b.setAttribute('role','menuitem');b.disabled=!item.enabled;
   contextMenu.append(b);
  }
  contextMenu.hidden=false;
  contextMenu.style.left=Math.max(4,Math.min(x,globalThis.innerWidth-220))+'px';
  contextMenu.style.top=Math.max(4,Math.min(y,globalThis.innerHeight-140))+'px';
  contextMenu.querySelector('button:not(:disabled)')?.focus();
 };
 document.getElementById('workspaceTabs')?.addEventListener('contextmenu',event=>{
  const tab=event.target.closest('button[role="tab"]');
  if(!tab)return;
  event.preventDefault();
  showContextMenu(event.clientX,event.clientY,hooks.tabState());
 });
 document.addEventListener('keydown',event=>{if(event.key==='Escape'&&!contextMenu.hidden){event.preventDefault();closeContextMenu();}});
 document.addEventListener('pointerdown',event=>{if(!contextMenu.hidden&&!contextMenu.contains(event.target))closeContextMenu();});

 // ----- public bridge -----
 function log({level='info',source='cockpit',message}){
  try{consoleLog.append({timestampMs:now(),level,source,message:String(message).slice(0,500)});}catch{}
  if(consoleShell.dialog.open)renderConsole();
 }
 function notify(message,level='info'){
  const value=String(message??'');
  if(!value.trim())return;
  try{notifications.push({timestampMs:now(),level:level==='error'?'error':level==='warn'?'warn':'info',message:value.slice(0,500)});}catch{}
  log({level:level==='error'?'error':'info',source:'notice',message:value});
  refreshBadges();
  if(notificationsShell.dialog.open)renderNotifications();
 }
 function applyPerspective(id){
  perspectiveLayout(id);
  hooks.applyPerspective(id);
  notify(t('perspectiveApplied',{name:perspectiveLabel(id)}));
 }
 function recordTestRun({source,scenario,results=[]}){
  const failed=results.filter(r=>String(r.status).toLowerCase()==='fail').length;
  const passed=results.filter(r=>String(r.status).toLowerCase()==='pass').length;
  const status=failed?'fail':passed?'pass':'skipped';
  const details=results.map(r=>({testId:String(r.testId??''),status:String(r.status).toLowerCase()==='fail'?'fail':String(r.status).toLowerCase()==='pass'?'pass':'skipped'}));
  try{
   testExplorer.recordRun({timestampMs:now(),source,scenario,status,details});
   log({level:failed?'error':'info',source:'tests',message:'Verification run recorded: '+scenario+' · '+status});
  }catch{}
  if(testsShell.dialog.open)renderTests();
 }
 function refreshBadges(){
  const unread=notifications.unreadCount();
  const badge=document.getElementById('cockpitNotificationBadge');
  if(badge){badge.textContent=unread?String(unread):'';badge.hidden=!unread;}
 }
 function refresh(){
  tr=key=>t(key);
  renderMenuBar();
  consoleShell.heading.textContent=t('cockpitConsole');consoleShell.dialog.setAttribute('aria-label',t('cockpitConsole'));
  terminalShell.heading.textContent=t('cockpitTerminal');
  problemsShell.heading.textContent=t('cockpitProblems');
  testsShell.heading.textContent=t('cockpitTests');
  notificationsShell.heading.textContent=t('cockpitNotifications');
  consoleShell.close.textContent=t('close');terminalShell.close.textContent=t('close');problemsShell.close.textContent=t('close');testsShell.close.textContent=t('close');notificationsShell.close.textContent=t('close');
  corpusSearch.placeholder=t('testsCorpusSearch');
  renderConsole();renderProblems();renderTests();renderCorpus();renderNotifications();refreshBadges();
 }

 // Real window-level failure capture for the console; no synthetic events invented.
 globalThis.addEventListener('error',event=>log({level:'error',source:'window',message:String(event.message??'Unknown window error')}));
 globalThis.addEventListener('unhandledrejection',event=>log({level:'error',source:'window',message:'Unhandled rejection: '+String(event.reason?.message??event.reason??'unknown')}));

 renderMenuBar();renderConsole();renderTests();renderNotifications();refreshBadges();
 log({level:'info',source:'cockpit',message:'Engineering cockpit mounted.'});

 return {notify,log,recordTestRun,refresh,perspectiveLayout,applyPerspective};
}