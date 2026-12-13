// Versioned portable hierarchy. No provider authentication or runtime inference.
function createTwinAPI(){
 const SCHEMA='studio.digital-twin/1',MAX_BYTES=8388608,MAX_NODES=20000,MAX_EDGES=60000;
 const parents={vehicle:[],domain:['vehicle'],subsystem:['domain'],zone:['subsystem'],ecu:['zone'],assembly:['ecu'],pcb:['assembly'],processor:['pcb'],core:['processor'],memory:['processor'],peripheral:['processor','pcb'],os:['processor'],process:['os'],thread:['process'],task:['thread','os'],component:['task','process','ecu'],service:['component','ecu'],interface:['service','component'],signal:['interface','service'],layer:['pcb'],part:['pcb']};
 const classes=['synthetic-reference','declared-configuration','user-supplied','unavailable'],relations=['allocated-to','depends-on','network','power','implements'];
 const fail=m=>{throw Error(m)},copy=v=>JSON.parse(JSON.stringify(v));
 const str=(v,max=256)=>typeof v==='string'&&v.length>0&&v.length<=max;
 const ident=v=>str(v,512)&&/^[A-Za-z0-9][A-Za-z0-9._:%/-]*$/.test(v);
 const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
 const keys=(v,allowed)=>object(v)&&Object.keys(v).every(k=>allowed.includes(k));
 const scalar=v=>v===null||typeof v==='boolean'||typeof v==='number'&&Number.isFinite(v)||typeof v==='string'&&v.length<=1024;
 function validate(d){
  if(!keys(d,['schema','datasetId','revision','origin','nodes','edges'])||d.schema!==SCHEMA||!ident(d.datasetId)||!str(d.revision)||!['local-reference','user-supplied'].includes(d.origin)||!Array.isArray(d.nodes)||!d.nodes.length||d.nodes.length>MAX_NODES||!Array.isArray(d.edges)||d.edges.length>MAX_EDGES)fail('Invalid twin envelope');
  const byId=new Map(),children=new Map(),incoming=new Map(),outgoing=new Map();let root;
  for(const n of d.nodes){
   if(!keys(n,['id','parent','kind','name','classification','source','properties','links'])||!ident(n.id)||!Object.hasOwn(parents,n.kind)||!str(n.name)||!classes.includes(n.classification)||!str(n.source,1024)||!object(n.properties)||Object.keys(n.properties).length>64||Object.entries(n.properties).some(([k,v])=>!str(k,80)||!scalar(v))||!Array.isArray(n.links)||n.links.length>64||n.links.some(l=>!keys(l,['kind','id','revision'])||!['requirement','verification','evidence'].includes(l.kind)||!ident(l.id)||!str(l.revision)))fail('Invalid twin node');
   if(byId.has(n.id))fail('Duplicate identity: '+n.id);
   if(n.kind==='vehicle'){if(root||n.parent!==null)fail('Expected one vehicle root');root=n.id;}else if(!ident(n.parent))fail('Missing parent: '+n.id);
   byId.set(n.id,n);children.set(n.id,[]);incoming.set(n.id,[]);outgoing.set(n.id,[]);
  }
  if(!root)fail('Missing vehicle root');
  for(const n of d.nodes){if(n.id===root)continue;const p=byId.get(n.parent);if(!p||!parents[n.kind].includes(p.kind))fail('Invalid parent: '+n.id);children.get(p.id).push(n.id);}
  const seen=new Set([root]),queue=[root];for(let i=0;i<queue.length;i++)for(const id of children.get(queue[i])){if(seen.has(id))fail('Containment cycle');seen.add(id);queue.push(id);}
  if(seen.size!==byId.size)fail('Disconnected hierarchy');
  const edgeKeys=new Set();
  for(const e of d.edges){if(!keys(e,['from','to','kind','classification','source'])||!relations.includes(e.kind)||!classes.includes(e.classification)||!str(e.source,1024)||e.from===e.to||!byId.has(e.from)||!byId.has(e.to))fail('Invalid relationship');const k=JSON.stringify([e.from,e.to,e.kind]);if(edgeKeys.has(k))fail('Duplicate relationship');edgeKeys.add(k);outgoing.get(e.from).push(e);incoming.get(e.to).push(e);}
  return {byId,children,incoming,outgoing,root};
 }
 function model(document){
  validate(document);const d=copy(document),index=validate(d);
  const searchable=d.nodes.map(n=>[n,[n.id,n.name,n.kind,n.classification].join(' ').toLowerCase()]);let cachedTerms=null,cachedMatches=[];
  const get=id=>{const n=index.byId.get(id);if(!n)fail('Unknown component: '+id);return n;};
  const ancestors=id=>{const path=[];for(let n=get(id);n;n=n.parent===null?null:get(n.parent))path.push(n);return path.reverse();};
  const search=(q='',offset=0,limit=100)=>{if(!Number.isSafeInteger(offset)||offset<0||!Number.isSafeInteger(limit)||limit<1||limit>500)fail('Invalid search window');const terms=String(q).toLowerCase().trim().split(/\s+/).filter(Boolean),key=JSON.stringify(terms);if(key!==cachedTerms){cachedMatches=searchable.filter(([,value])=>terms.every(t=>value.includes(t))).map(([n])=>n);cachedTerms=key;}return copy({total:cachedMatches.length,rows:cachedMatches.slice(offset,offset+limit)});};
  function childrenPage(id,offset=0,limit=100){get(id);if(!Number.isSafeInteger(offset)||offset<0||!Number.isSafeInteger(limit)||limit<1||limit>500)fail('Invalid children window');const ids=index.children.get(id);return {total:ids.length,rows:ids.slice(offset,offset+limit).map(cid=>copy(get(cid)))};}

  function impact(ids){const visited=new Set(ids),queue=[...visited];for(const id of queue)get(id);for(let i=0;i<queue.length;i++){const id=queue[i];const next=[...index.children.get(id),...index.incoming.get(id).filter(e=>['depends-on','allocated-to','implements'].includes(e.kind)).map(e=>e.from)];for(const n of next)if(!visited.has(n)){visited.add(n);queue.push(n);}}const initial=new Set(ids);return queue.filter(id=>!initial.has(id));}
  return Object.freeze({root:index.root,document:()=>copy(d),node:id=>copy(get(id)),children:id=>{get(id);return index.children.get(id).slice();},childrenPage,path:id=>copy(ancestors(id)),search,relationships:id=>{get(id);return copy([...index.incoming.get(id),...index.outgoing.get(id)]);},impact,compare:ids=>ids.map(id=>copy(get(id))),host:id=>ancestors(id).find(n=>n.kind==='ecu')?.properties.projectEcuId??null});
 }
 function parse(text){if(typeof text!=='string'||text.length>MAX_BYTES||encodeURIComponent(text).replace(/%[0-9A-F]{2}/g,'x').length>MAX_BYTES)fail('Twin import exceeds byte limit');const d=JSON.parse(text);validate(d);d.origin='user-supplied';return model(d);}
 function reference(p,datasetId='reference',revision='active-configuration'){
  const d={schema:SCHEMA,datasetId,revision,origin:'local-reference',nodes:[],edges:[]};
  const R='synthetic-reference',C='declared-configuration',S='Generic illustrative reference; not observed',P='Active validated Studio project configuration';
  const add=(id,parent,kind,name,classification=R,properties={})=>{d.nodes.push({id,parent,kind,name,classification,source:classification===R?S:P,properties,links:[]});return id;};
  const edge=(from,to,kind,classification=C)=>d.edges.push({from,to,kind,classification,source:classification===R?S:P});
  const eid=id=>'ecu:'+encodeURIComponent(id),sid=id=>'service:'+encodeURIComponent(id);
  add('vehicle',null,'vehicle',p.name,C,{vehicleKind:p.kind,architecture:p.architecture});add('domain','vehicle','domain','Reference engineering domain');add('subsystem','domain','subsystem','Reference compute subsystem');add('zone','subsystem','zone','Logical reference zone');
  for(const e of p.ecus){const h=eid(e.id),a=h+'/assembly',b=a+'/pcb',cpu=b+'/processor',os=cpu+'/os',proc=os+'/process',thread=proc+'/thread';
   add(h,'zone','ecu',e.name,C,{projectEcuId:e.id,enabled:e.enabled,declaredCpu:e.cpu});add(a,h,'assembly','Generic electronic assembly');add(b,a,'pcb','Generic PCB',R,{description:'Illustrative board; actual stackup unavailable'});add(b+'/top',b,'layer','Illustrative top layer');add(b+'/bottom',b,'layer','Illustrative bottom layer');add(b+'/passive',b,'part','Generic passive component');add(cpu,b,'processor','Generic processor / SoC');add(cpu+'/core',cpu,'core','Reference CPU core');add(cpu+'/memory',cpu,'memory','Reference memory region',R,{address:null,sizeBytes:null});add(cpu+'/peripheral',cpu,'peripheral','Reference peripheral');add(os,cpu,'os','Reference operating system');add(proc,os,'process','Reference process');add(thread,proc,'thread','Reference thread');add(thread+'/task',thread,'task','Reference software task',R,{runtimeState:null});add(thread+'/task/component',thread+'/task','component','Reference software component');const demo=thread+'/task/component/service';add(demo,thread+'/task/component','service','Reference software service');add(demo+'/interface',demo,'interface','Reference interface');add(demo+'/interface/signal',demo+'/interface','signal','Reference signal',R,{value:null});edge(thread+'/task',cpu+'/core','allocated-to',R);
  }
  for(const s of p.services){const h=eid(s.ecu),id=sid(s.id),port=id+'/interface';add(id,h,'service',s.name,C,{version:s.version,declaredCpu:s.cpu});add(port,id,'interface','Illustrative signal interface');add(id+'/signal',port,'signal',s.signal,C,{unit:s.unit});edge(id,h,'allocated-to');for(const dep of new Set(s.requires))edge(id,sid(dep),'depends-on');}
  const linkKeys=new Set();for(const l of p.links){const k=JSON.stringify([l.from,l.to,l.kind]);if(!linkKeys.has(k)){linkKeys.add(k);edge(eid(l.from),eid(l.to),l.kind);}}
  return model(d);
 }
 function diff(before,after){const a=before.document(),b=after.document();if(a.datasetId!==b.datasetId)fail('Dataset identity mismatch');const am=new Map(a.nodes.map(n=>[n.id,JSON.stringify(n)])),bm=new Map(b.nodes.map(n=>[n.id,JSON.stringify(n)]));const edgeKey=e=>JSON.stringify([e.from,e.to,e.kind]);const ae=new Map(a.edges.map(e=>[edgeKey(e),JSON.stringify(e)])),be=new Map(b.edges.map(e=>[edgeKey(e),JSON.stringify(e)]));const compare=(x,y)=>({added:[...y.keys()].filter(k=>!x.has(k)),removed:[...x.keys()].filter(k=>!y.has(k)),changed:[...x.keys()].filter(k=>x.has(k)&&x.get(k)!==y.get(k))});return {nodes:compare(am,bm),edges:compare(ae,be)};}
 return {SCHEMA,MAX_BYTES,validate,model,parse,reference,diff};
}
export const {SCHEMA,MAX_BYTES,validate,model,parse,reference,diff}=createTwinAPI();
