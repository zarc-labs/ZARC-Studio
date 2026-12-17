/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// AST-013: control-flow diagram representation over declared virtual architecture
// analysis data. Deterministic projection only: nodes, edges, branches and loops
// are derived from an admitted topology inspection report or a validated software
// architecture result. No executable control flow, no runtime behaviour and no
// physical qualification is claimed.
const CONTROL_FLOW_SCHEMA='zarc-studio.control-flow-diagram/1';
const MAX_NODES=512,MAX_EDGES=1024;
const plain=x=>x!==null&&typeof x==='object'&&!Array.isArray(x)&&Object.getPrototypeOf(x)===Object.prototype;
const order=(a,b)=>a<b?-1:a>b?1:0;
const sorted=(rows,key)=>[...rows].sort((a,b)=>order(a[key],b[key]));
const sortedBy=(rows,...keys)=>[...rows].sort((a,b)=>{for(const key of keys){const r=order(a[key],b[key]);if(r)return r}return 0});
const fail=message=>{throw new TypeError(message)};

// Shared node/edge/branch/loop shapes keep every projection uniform.
const node=(id,kind,label,extra={})=>Object.freeze({id,kind,label,...extra});
const edge=(id,from,to,label,kind,role)=>Object.freeze({id,from,to,label,kind,role});

function admitTopology(report){
 if(!plain(report)||report.schema!==1||report.scope!=='declared-virtual-topology')fail('Unsupported control-flow source: expected an admitted topology inspection report');
 for(const key of ['ecus','services','links','dependencies'])if(!Array.isArray(report[key]))fail('Unsupported control-flow source: topology report is missing '+key);
 return report;
}
function admitStateMachines(architecture){
 if(!plain(architecture)||architecture.schema!=='zarc-studio.sw-architecture/1')fail('Unsupported control-flow source: expected a validated software architecture result');
 if(!Array.isArray(architecture.stateMachines))fail('Unsupported control-flow source: software architecture is missing state machines');
 for(const machine of architecture.stateMachines){
  if(!plain(machine)||!Array.isArray(machine.states)||!Array.isArray(machine.events)||!Array.isArray(machine.transitions))fail('Unsupported control-flow source: invalid state machine '+machine?.id);
 }
 if(architecture.lifecycle!==null&&architecture.lifecycle!==undefined){
  const lifecycle=architecture.lifecycle;
  if(!plain(lifecycle)||!Array.isArray(lifecycle.states)||!Array.isArray(lifecycle.transitions))fail('Unsupported control-flow source: invalid lifecycle table');
 }
 return architecture;
}

// Deterministic cycle search over sorted edges: self-loops and back edges to a
// node on the current path are reported as loops. Admission guarantees the
// topology dependency graph is acyclic, so topology loops are empty by
// construction; state machines may declare real loops.
function detectLoops(nodes,edges){
 const adjacency=new Map(nodes.map(n=>[n.id,[]]));
 for(const e of edges)adjacency.get(e.from).push(e);
 const loops=[],visited=new Set(),stack=[];
 const walk=id=>{
  visited.add(id);stack.push(id);
  for(const e of sorted(adjacency.get(id),'to')){
   if(e.to===id){loops.push({cycle:[id],kind:'self',edge:e.id});continue}
   if(stack.includes(e.to)){
    const start=stack.indexOf(e.to);
    loops.push({cycle:stack.slice(start).concat(e.to),kind:'back',edge:e.id});
    continue;
   }
   if(!visited.has(e.to))walk(e.to);
  }
  stack.pop();
 };
 for(const n of sorted(nodes,'id'))if(!visited.has(n.id))walk(n.id);
 return loops;
}

function topologyDiagram(report){
 const services=sorted(report.services,'id');
 const nodes=services.map(s=>node(s.id,'service',s.name,{ecu:s.ecu,initial:false}));
 if(nodes.length>MAX_NODES)fail('Control-flow diagram exceeds the '+MAX_NODES+'-node limit');
 const out=new Map(),inDegree=new Map();
 for(const d of report.dependencies){
  out.set(d.fromService,(out.get(d.fromService)??0)+1);
  inDegree.set(d.toService,(inDegree.get(d.toService)??0)+1);
 }
 const edges=sortedBy(report.dependencies,'fromService','toService').map(d=>{
  const role=out.get(d.fromService)>1||inDegree.get(d.toService)>1?'branch':'sequence';
  return edge('dep:'+d.fromService+'->'+d.toService,d.fromService,d.toService,'requires','dependency',role);
 });
 if(edges.length>MAX_EDGES)fail('Control-flow diagram exceeds the '+MAX_EDGES+'-edge limit');
 const branches=nodes.filter(n=>out.get(n.id)>1).map(n=>({node:n.id,kind:'fork',degree:out.get(n.id)}))
  .concat(nodes.filter(n=>inDegree.get(n.id)>1).map(n=>({node:n.id,kind:'join',degree:inDegree.get(n.id)})));
 const loops=detectLoops(nodes,edges);
 const warnings=edges.length?[]:[{code:'NO_CONTROL_FLOW_DECLARED'}];
 return Object.freeze({schema:CONTROL_FLOW_SCHEMA,scope:'declared-virtual-topology',source:'topology',name:report.architecture,
  nodes:Object.freeze(nodes),edges:Object.freeze(edges),branches:Object.freeze(branches),loops:Object.freeze(loops),
  warnings:Object.freeze(warnings),limitations:Object.freeze([
   'Declared virtual analysis data only; no executable control flow or runtime behaviour is proven.',
   'Admitted topology dependency graphs are acyclic by construction; loop detection yields no cycles.'])});
}

function stateMachineDiagram(architecture){
 const machines=sorted(architecture.stateMachines,'id');
 const tables=[];
 for(const machine of machines)tables.push({id:machine.id,initial:machine.initial,states:machine.states,transitions:machine.transitions.map(t=>({from:t.from,to:t.to,label:t.event}))});
 if(architecture.lifecycle)tables.push({id:'lifecycle',initial:architecture.lifecycle.initial,states:architecture.lifecycle.states,
  transitions:architecture.lifecycle.transitions.map(t=>({from:t.from,to:t.to,label:t.trigger}))});
 const nodes=[],edges=[];
 for(const table of tables){
  const states=[...table.states].sort(order);
  const out=new Map();
  for(const t of table.transitions)out.set(t.from,(out.get(t.from)??0)+1);
  for(const state of states)nodes.push(node(table.id+'/'+state,'state',state,{machine:table.id,initial:state===table.initial}));
  for(const t of sortedBy(table.transitions,'from','to','label')){
   const role=t.from===t.to?'loop':out.get(t.from)>1?'branch':'sequence';
   edges.push(edge(table.id+':'+t.from+'->'+t.to+':'+t.label,table.id+'/'+t.from,table.id+'/'+t.to,t.label,'transition',role));
  }
 }
 if(nodes.length>MAX_NODES)fail('Control-flow diagram exceeds the '+MAX_NODES+'-node limit');
 if(edges.length>MAX_EDGES)fail('Control-flow diagram exceeds the '+MAX_EDGES+'-edge limit');
 const branches=nodes.filter(n=>n.kind==='state'&&edges.filter(e=>e.from===n.id).length>1).map(n=>({node:n.id,kind:'branch',degree:edges.filter(e=>e.from===n.id).length}));
 const loops=detectLoops(nodes,edges);
 const warnings=nodes.length?[]:[{code:'NO_CONTROL_FLOW_DECLARED'}];
 return Object.freeze({schema:CONTROL_FLOW_SCHEMA,scope:'declared-virtual-analysis',source:'state-machines',name:architecture.name,
  nodes:Object.freeze(nodes),edges:Object.freeze(edges),branches:Object.freeze(branches),loops:Object.freeze(loops),
  warnings:Object.freeze(warnings),limitations:Object.freeze([
   'Declared virtual analysis data only; no executable control flow or runtime behaviour is proven.',
   'State-machine determinism and reachability were validated by the software-architecture model and are not re-proven here.'])});
}

export function controlFlowDiagram(source){
 if(plain(source)&&source.schema==='zarc-studio.sw-architecture/1')return stateMachineDiagram(admitStateMachines(source));
 if(plain(source)&&source.schema===1&&source.scope==='declared-virtual-topology')return topologyDiagram(admitTopology(source));
 fail('Unsupported control-flow source');
}

function admitDiagram(diagram){
 if(!plain(diagram)||diagram.schema!==CONTROL_FLOW_SCHEMA)fail('Not a control-flow diagram');
 for(const key of ['nodes','edges','branches','loops'])if(!Array.isArray(diagram[key]))fail('Not a control-flow diagram');
 return diagram;
}

export function renderControlFlowText(diagram){
 admitDiagram(diagram);
 const lines=['control-flow diagram (source: '+diagram.source+', name: '+(diagram.name??'unnamed')+')'];
 lines.push('nodes: '+diagram.nodes.length);
 for(const n of diagram.nodes)lines.push('  '+n.id+(n.initial?' [initial]':''));
 lines.push('edges: '+diagram.edges.length);
 for(const e of diagram.edges)lines.push('  '+e.from+' -> '+e.to+' ['+e.label+'] '+e.role);
 lines.push('branches: '+diagram.branches.length);
 for(const b of diagram.branches)lines.push('  '+b.node+' '+b.kind+' degree '+b.degree);
 lines.push('loops: '+diagram.loops.length);
 for(const l of diagram.loops)lines.push('  '+l.cycle.join(' -> ')+' ('+l.kind+', edge '+l.edge+')');
 lines.push('limitations:');
 for(const limitation of diagram.limitations)lines.push('  - '+limitation);
 return lines.join('\n');
}

const mermaidId=id=>{
 const safe=String(id).replace(/[^A-Za-z0-9_]/g,'_');
 return /^[A-Za-z_]/.test(safe)?safe:'n'+safe;
};
const mermaidLabel=label=>'"'+String(label).replaceAll('"','""').replace(/[\r\n]+/g,' ')+'"';

export function renderControlFlowMermaid(diagram){
 admitDiagram(diagram);
 const seen=new Set(),lines=['flowchart TD'];
 for(const n of diagram.nodes){
  let id=mermaidId(n.id),suffix=2;
  while(seen.has(id))id=mermaidId(n.id)+'_'+suffix++;
  seen.add(id);
  lines.push('  '+id+'['+mermaidLabel(n.label)+']');
 }
 for(const e of diagram.edges){
  const arrow=e.role==='loop'?'==':e.role==='branch'?'-.':'--';
  lines.push('  '+mermaidId(e.from)+' '+arrow+'>|'+mermaidLabel(e.label)+'| '+mermaidId(e.to));
 }
 return lines.join('\n');
}

const xmlEscape=value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');

export function renderControlFlowSvg(diagram){
 admitDiagram(diagram);
 const nodes=diagram.nodes,edges=diagram.edges;
 const columns=Math.max(1,Math.min(4,Math.ceil(Math.sqrt(nodes.length))));
 const position=new Map(nodes.map((n,i)=>[n.id,{x:(i%columns)*240+120,y:Math.floor(i/columns)*100+50}]));
 const width=columns*240,height=Math.max(1,Math.ceil(nodes.length/columns))*100;
 const lines=['<svg xmlns="http://www.w3.org/2000/svg" width="'+width+'" height="'+height+'" viewBox="0 0 '+width+' '+height+'">'];
 lines.push('<defs><marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 z" fill="#333"/></marker></defs>');
 for(const e of edges){
  const a=position.get(e.from),b=position.get(e.to);
  if(!a||!b)continue;
  lines.push('<line x1="'+a.x+'" y1="'+a.y+'" x2="'+b.x+'" y2="'+b.y+'" stroke="#333" marker-end="url(#arrow)"/>');
 }
 for(const n of nodes){
  const p=position.get(n.id);
  lines.push('<rect x="'+(p.x-70)+'" y="'+(p.y-18)+'" width="140" height="36" fill="#eef" stroke="#333"/>');
  lines.push('<text x="'+p.x+'" y="'+(p.y+4)+'" text-anchor="middle" font-size="12">'+xmlEscape(n.label)+'</text>');
 }
 lines.push('</svg>');
 return lines.join('\n');
}