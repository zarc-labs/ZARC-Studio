/* W3-UX engineering cockpit models: bounded, deterministic, DOM-free logic for the
   console log, notification center, terminal command dispatch, menu-bar keyboard
   navigation, configuration problem derivation and the in-app test explorer.
   Timestamps are always injected by the host (logical or supplied clock); this module
   never reads a wall clock, storage or the network. */

const CONSOLE_LEVELS=Object.freeze(['info','warn','error','command']);
const MAX_SOURCE=40,MAX_MESSAGE=500;

function boundedInteger(value,name,min,max){
 if(!Number.isInteger(value)||value<min||value>max)throw new RangeError(name+' must be an integer in ['+min+','+max+']');
 return value;
}
function boundedText(value,name,max){
 if(typeof value!=='string'||!value.trim()||value.length>max)throw new RangeError(name+' must be a non-empty string of at most '+max+' characters');
 return value;
}

export function createConsoleLog({capacity=500}={}){
 boundedInteger(capacity,'capacity',1,5000);
 let seq=0;const entries=[];
 const api={
  get length(){return entries.length;},
  append({timestampMs,level='info',source,message}={}){
   boundedInteger(timestampMs,'timestampMs',0,Number.MAX_SAFE_INTEGER);
   if(!CONSOLE_LEVELS.includes(level))throw new RangeError('Unknown console level');
   const safeSource=boundedText(source,'source',MAX_SOURCE).toLowerCase();
   if(!/^[a-z0-9][a-z0-9.-]*$/.test(safeSource))throw new RangeError('Console source must be a simple identifier');
   const entry=Object.freeze({seq:++seq,timestampMs,level,source:safeSource,message:boundedText(message,'message',MAX_MESSAGE)});
   entries.push(entry);
   if(entries.length>capacity)entries.splice(0,entries.length-capacity);
   return entry;
  },
  list({level,query}={}){
   if(level!==undefined&&!CONSOLE_LEVELS.includes(level))throw new RangeError('Unknown console level');
   if(query!==undefined&&typeof query!=='string')throw new RangeError('Query must be a string');
   const q=typeof query==='string'?query.trim().toLowerCase():'';
   return entries.filter(e=>(level===undefined||e.level===level)&&(!q||(e.source+' '+e.message).toLowerCase().includes(q))).map(e=>({...e}));
  },
  clear(){const removed=entries.length;entries.length=0;return removed;},
  exportJSON(){return JSON.stringify({version:1,entries:entries.map(e=>({...e}))},null,2);}
 };
 return api;
}

export function createNotificationCenter({capacity=100}={}){
 boundedInteger(capacity,'capacity',1,2000);
 const NOTIFICATION_LEVELS=Object.freeze(['info','warn','error']);
 let seq=0;const items=[];
 const api={
  get length(){return items.length;},
  push({timestampMs,level='info',message}={}){
   boundedInteger(timestampMs,'timestampMs',0,Number.MAX_SAFE_INTEGER);
   if(!NOTIFICATION_LEVELS.includes(level))throw new RangeError('Unknown notification level');
   const item={id:++seq,timestampMs,level,message:boundedText(message,'message',MAX_MESSAGE),read:false};
   items.push(item);
   if(items.length>capacity)items.splice(0,items.length-capacity);
   return {...item};
  },
  list(){return items.map(i=>({...i})).reverse();},
  unreadCount(){return items.filter(i=>!i.read).length;},
  markRead(id){const item=items.find(i=>i.id===id);if(!item)return false;item.read=true;return true;},
  markAllRead(){let n=0;for(const item of items)if(!item.read){item.read=true;n++;}return n;},
  dismiss(id){const i=items.findIndex(x=>x.id===id);if(i<0)return false;items.splice(i,1);return true;},
  clearRead(){let n=0;for(let i=items.length-1;i>=0;i--)if(items[i].read){items.splice(i,1);n++;}return n;}
 };
 return api;
}

export const MAX_TERMINAL_LINE=200,MAX_TERMINAL_HISTORY=50;

export function parseTerminalLine(line){
 if(typeof line!=='string')throw new RangeError('Terminal line must be a string');
 const trimmed=line.trim();
 if(!trimmed)throw new RangeError('Empty command');
 if(trimmed.length>MAX_TERMINAL_LINE)throw new RangeError('Command line too long');
 const parts=trimmed.split(/\s+/);
 return {command:parts[0].toLowerCase(),args:parts.slice(1)};
}

export function createTerminal({commands=[]}={}){
 if(!Array.isArray(commands))throw new RangeError('Terminal commands must be an array');
 const registry=new Map();
 for(const c of commands){
  if(!c||typeof c.name!=='string'||typeof c.run!=='function')throw new RangeError('Terminal command needs a name and run function');
  const name=c.name.toLowerCase();
  if(registry.has(name))throw new RangeError('Duplicate terminal command: '+name);
  registry.set(name,Object.freeze({name,help:typeof c.help==='string'?c.help:'',run:c.run}));
 }
 const history=[];
 return {
  commandNames(){return [...registry.keys()].sort();},
  commandHelp(name){const c=registry.get(String(name).toLowerCase());return c?c.help:'';},
  history(){return history.slice();},
  clearHistory(){history.length=0;},
  execute(line){
   const parsed=parseTerminalLine(line);
   history.push(line.trim());
   if(history.length>MAX_TERMINAL_HISTORY)history.splice(0,history.length-MAX_TERMINAL_HISTORY);
   const command=registry.get(parsed.command);
   if(!command)throw new RangeError('unknown-command:'+parsed.command);
   const output=command.run(parsed.args);
   return {command:parsed.command,args:parsed.args,output:output===undefined?'':String(output)};
  }
 };
}

export function createMenuBarModel({menus=[]}={}){
 if(!Array.isArray(menus)||!menus.length)throw new RangeError('Menu bar needs at least one menu');
 const normalized=menus.map(m=>{
  if(!m||typeof m.id!=='string'||!Array.isArray(m.items))throw new RangeError('Menu needs an id and items');
  const items=m.items.map((item,index)=>{
   if(!item||typeof item.id!=='string')throw new RangeError('Menu item needs an id');
   return Object.freeze({id:item.id,label:typeof item.label==='string'?item.label:'',enabled:item.enabled!==false,run:typeof item.run==='function'?item.run:null,index});
  });
  if(!items.length)throw new RangeError('Menu must not be empty: '+m.id);
  return Object.freeze({id:m.id,label:typeof m.label==='string'?m.label:'',items});
 });
 let openMenu=-1,openItem=0;
 const api={
  menus(){return normalized.map(m=>({id:m.id,label:m.label,itemCount:m.items.length}));},
  get openMenu(){return openMenu;},
  get openItem(){return openItem;},
  open(index){boundedInteger(index,'menu index',0,normalized.length-1);openMenu=index;openItem=0;return api;},
  close(){openMenu=-1;openItem=0;return api;},
  nextMenu(){if(openMenu<0)return api.open(0);api.open((openMenu+1)%normalized.length);return api;},
  prevMenu(){if(openMenu<0)return api.open(normalized.length-1);api.open((openMenu-1+normalized.length)%normalized.length);return api;},
  moveItem(delta){
   if(openMenu<0)throw new RangeError('No open menu');
   const {items}=normalized[openMenu];
   openItem=(openItem+delta+items.length)%items.length;
   return api;
  },
  activate(){
   if(openMenu<0)throw new RangeError('No open menu');
   const item=normalized[openMenu].items[openItem];
   if(!item.enabled)return false;
   const run=item.run;
   api.close();
   if(run)run();
   return true;
  },
  itemAt(menuIndex,itemIndex){
   const m=normalized[menuIndex];
   if(!m)return null;
   const item=m.items[itemIndex];
   return item?{id:item.id,label:item.label,enabled:item.enabled}:null;
  }
 };
 return api;
}

/* Derive honest configuration problems from the actual admitted project snapshot.
   Only declared data is inspected; nothing here infers runtime or physical state.
   Messages are catalog keys plus parameters so the host can localize them. */
export function deriveProjectProblems(snapshot){
 if(!snapshot||!Array.isArray(snapshot.ecus)||!Array.isArray(snapshot.links))throw new RangeError('Snapshot must declare ecus and links');
 const problems=[];let seq=0;
 const add=(severity,source,messageKey,params)=>problems.push({id:'p'+(++seq),severity,source,messageKey,params:Object.freeze(params??{})});
 const ids=new Map(),names=new Map();
 for(const ecu of snapshot.ecus){
  if(typeof ecu.id!=='string'||!ecu.id.trim()){add('error','ecus','problemEmptyName',{});continue;}
  if(ids.has(ecu.id))add('error','ecus','problemDuplicateId',{id:ecu.id});else ids.set(ecu.id,ecu);
  const name=typeof ecu.name==='string'?ecu.name.trim().toLowerCase():'';
  if(!name)add('error','ecus','problemEmptyName',{id:ecu.id});
  else if(names.has(name))add('warning','ecus','problemDuplicateName',{name:ecu.name});
  else names.set(name,ecu);
 }
 const linked=new Set();
 for(const link of snapshot.links){
  if(!ids.has(link.from)||!ids.has(link.to))add('error','links','problemUnknownEndpoint',{id:String(link.from??link.to??'')});
  linked.add(link.from);linked.add(link.to);
 }
 for(const ecu of snapshot.ecus){
  if(typeof ecu.id==='string'&&ecu.id.trim()&&!linked.has(ecu.id))add('warning','ecus','problemUnlinkedEcu',{id:ecu.id});
  if(ecu.enabled===false&&linked.has(ecu.id))add('info','ecus','problemDisabledLinked',{id:ecu.id});
 }
 if(Array.isArray(snapshot.services))for(const service of snapshot.services){
  if(typeof service.ecu==='string'&&!ids.has(service.ecu))add('warning','services','problemUnknownServiceEcu',{ecu:service.ecu});
 }
 const order={error:0,warning:1,info:2};
 problems.sort((a,b)=>order[a.severity]-order[b.severity]||a.id.localeCompare(b.id));
 return problems;
}

export function summarizeProblems(problems){
 if(!Array.isArray(problems))throw new RangeError('Problems must be an array');
 const counts={error:0,warning:0,info:0};
 for(const p of problems){if(!Object.hasOwn(counts,p.severity))throw new RangeError('Unknown problem severity');counts[p.severity]++;}
 return counts;
}

export const TEST_STATUSES=Object.freeze(['pass','fail','skipped']);

export function createTestExplorer({capacity=200}={}){
 boundedInteger(capacity,'capacity',1,2000);
 const runs=[];
 const api={
  get length(){return runs.length;},
  recordRun({timestampMs,source,scenario,status,details=[]}={}){
   boundedInteger(timestampMs,'timestampMs',0,Number.MAX_SAFE_INTEGER);
   boundedText(source,'source',MAX_SOURCE);
   if(typeof scenario!=='string'||!scenario.trim())throw new RangeError('Scenario identity is required');
   if(!TEST_STATUSES.includes(status))throw new RangeError('Unknown test status');
   if(!Array.isArray(details)||details.length>500)throw new RangeError('Details must be an array of at most 500 entries');
   for(const d of details){
    if(!d||typeof d.testId!=='string'||!TEST_STATUSES.includes(d.status))throw new RangeError('Each detail needs a testId and admitted status');
   }
   const passed=details.filter(d=>d.status==='pass').length,failed=details.filter(d=>d.status==='fail').length;
   const run=Object.freeze({seq:runs.length+1,timestampMs,source,scenario,status,passed,failed,details:details.map(d=>({...d}))});
   runs.push(run);
   if(runs.length>capacity)runs.shift();
   return run;
  },
  list(){return runs.map(r=>({...r})).reverse();},
  summary(){
   const totals={runs:runs.length,passed:0,failed:0,skipped:0};
   for(const r of runs)for(const d of r.details){if(d.status==='pass')totals.passed++;else if(d.status==='fail')totals.failed++;else totals.skipped++;}
   return totals;
  },
  clear(){const removed=runs.length;runs.length=0;return removed;},
  exportJSON(){return JSON.stringify({version:1,runs:runs.map(r=>({...r}))},null,2);}
 };
 return api;
}
/* Repository unit-test corpus (mission §36). The running app cannot execute
   node:test suites, so the corpus arrives as the build-time manifest emitted by
   tools/de-test-manifest.mjs. Admission is strict and the surface never claims
   a run result: a suite is listed with its declared titles only. */
export const CORPUS_SCHEMA='zarc-studio.test-manifest/1';
export const MAX_CORPUS_SUITES=2000;
export const MAX_CORPUS_TITLES=400;

export function admitTestManifest(document,{maxSuites=MAX_CORPUS_SUITES}={}){
 boundedInteger(maxSuites,'maxSuites',1,MAX_CORPUS_SUITES);
 if(!document||typeof document!=='object'||Array.isArray(document))throw new RangeError('Test manifest must be an object');
 if(document.schema!==CORPUS_SCHEMA)throw new RangeError('Unsupported test manifest schema');
 if(document.acceptance!=='NOT RUN')throw new RangeError('A test manifest is a declared corpus, never a run result');
 if(!Array.isArray(document.suites)||document.suites.length>maxSuites)throw new RangeError('Test manifest suites must be an array');
 const files=new Set(),suites=[];
 for(const suite of document.suites){
  if(!suite||typeof suite!=='object')throw new RangeError('Invalid test manifest suite');
  if(typeof suite.file!=='string'||!suite.file.endsWith('.test.mjs'))throw new RangeError('Test manifest suite file must be a .test.mjs path');
  if(files.has(suite.file))throw new RangeError('Duplicate test manifest suite: '+suite.file);
  files.add(suite.file);
  if(typeof suite.sha256!=='string'||!/^[a-f0-9]{64}$/.test(suite.sha256))throw new RangeError('Invalid test manifest suite checksum');
  if(!Number.isInteger(suite.bytes)||suite.bytes<0)throw new RangeError('Invalid test manifest suite size');
  if(!Array.isArray(suite.titles)||suite.titles.length>MAX_CORPUS_TITLES)throw new RangeError('Invalid test manifest title inventory');
  const titles=[];
  for(const title of suite.titles){
   if(typeof title!=='string'||!title.trim()||title.length>200)throw new RangeError('Invalid test manifest title');
   titles.push(title);
  }
  suites.push(Object.freeze({file:suite.file,sha256:suite.sha256,bytes:suite.bytes,titles:Object.freeze(titles)}));
 }
 suites.sort((a,b)=>a.file<b.file?-1:a.file>b.file?1:0);
 const testCount=suites.reduce((n,suite)=>n+suite.titles.length,0);
 if(document.suiteCount!==suites.length||document.testCount!==testCount)throw new RangeError('Test manifest counts disagree with its suites');
 return Object.freeze({schema:CORPUS_SCHEMA,suiteCount:suites.length,testCount,
  suites:Object.freeze(suites.map(suite=>({...suite,titles:[...suite.titles]}))),
  generatedBy:typeof document.generatedBy==='string'?document.generatedBy:null,
  acceptance:'NOT RUN'});
}

/* Bounded corpus search over declared titles and suite paths. A query matches
   a suite when its path or any of its declared titles contains the trimmed,
   case-folded query; an empty query lists every suite. Nothing is executed and
   no pass/fail state is invented here. */
export function searchCorpus(corpus,{query='',limit=50}={}){
 if(!corpus||!Array.isArray(corpus.suites))throw new RangeError('A corpus index requires an admitted manifest');
 boundedInteger(limit,'limit',1,500);
 const needle=typeof query==='string'?query.trim().toLowerCase():'';
 if(typeof query!=='string')throw new RangeError('Query must be text');
 const matches=[];
 for(const suite of corpus.suites){
  const hit=suite.file.toLowerCase().includes(needle)||suite.titles.some(title=>title.toLowerCase().includes(needle));
  if(hit)matches.push(suite);
  if(matches.length>=limit)break;
 }
 return Object.freeze({query:needle,limit,matched:matches.length,
  suites:Object.freeze(matches.map(suite=>({...suite,titles:[...suite.titles]}))),
  acceptance:'NOT RUN'});
}
