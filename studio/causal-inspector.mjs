// SPDX-License-Identifier: Apache-2.0
import {buildCausalTimeline,inspectCausalChain,TimelineBookmarks,compareMissionPositions} from './causal-timeline.mjs';

export function mountCausalInspector(host,{getMission,seekTo}){
  const el=(tag,text='')=>{const n=document.createElement(tag);n.textContent=text;return n;};
  const panel=el('details'),heading=el('summary','Causal timeline and bookmarks');
  const help=el('p','Synthetic command-boundary replay. Message links are candidate matches. Native execution is not rewound.');
  const status=el('p');status.setAttribute('role','status');
  const select=el('select');select.setAttribute('aria-label','Timeline event');
  const filter=el('input');filter.type='search';filter.setAttribute('aria-label','Filter timeline');
  const label=el('input');label.maxLength=80;label.placeholder='Bookmark name';label.setAttribute('aria-label','Bookmark name');
  const marks=new TimelineBookmarks(),markList=el('select');markList.setAttribute('aria-label','Bookmarks');
  const chain=el('pre'),diff=el('pre');chain.tabIndex=0;diff.tabIndex=0;
  let timeline=null,sessionCommands=null;
  const action=(name,fn)=>{const b=el('button',name);b.type='button';b.onclick=()=>{try{fn();}catch(e){status.textContent=e.message;}};return b;};
  const fill=()=>{
    if(!timeline)return;
    const q=filter.value.toLowerCase(),previous=select.value;
    select.replaceChildren();
    for(const row of timeline.rows.filter(r=>JSON.stringify(r.event).toLowerCase().includes(q))){
      const opt=el('option',row.timeMs+' ms · '+row.id+' · '+(row.event.action??row.kind));
      opt.value=row.id;select.append(opt);
    }
    if([...select.options].some(o=>o.value===previous))select.value=previous;
  };
  const refresh=()=>{
    const mission=getMission();
    if(sessionCommands!==mission.commands){sessionCommands=mission.commands;marks.items=[];updateMarks();}
    timeline=buildCausalTimeline(mission);fill();
    status.textContent=timeline.rows.length+' retained events shown · '+timeline.omitted+' omitted · '+timeline.droppedVehicleEvents+' vehicle events dropped';
  };
  const updateMarks=()=>{
    markList.replaceChildren();
    marks.list().forEach((m,i)=>{const opt=el('option',m.label+' · command '+m.position);opt.value=String(i);markList.append(opt);});
  };
  const selected=()=>{checkSession();return timeline?.rows.find(r=>r.id===select.value);};
  function checkSession(){if(sessionCommands!==getMission().commands)throw Error('REFRESH_NEW_SESSION');}
  const position=()=>{const r=selected();if(!r||r.position===null)throw Error('NO_COMMAND_BOUNDARY');return r.position;};
  filter.oninput=fill;
  select.onchange=()=>{if(selected())chain.textContent=JSON.stringify(inspectCausalChain(timeline,select.value),null,2);};
  panel.append(heading,help,action('Refresh events',refresh),filter,select,
    action('Inspect chain',()=>{if(!selected())throw Error('SELECT_EVENT');chain.textContent=JSON.stringify(inspectCausalChain(timeline,select.value),null,2);}),
    action('Replay to command boundary',()=>seekTo(position())),label,
    action('Bookmark selected',()=>{marks.add(position(),label.value);updateMarks();}),
    markList,action('Replay bookmark',()=>{checkSession();const m=marks.list()[Number(markList.value)];if(!m)throw Error('SELECT_BOOKMARK');seekTo(m.position);}),
    action('Remove bookmark',()=>{marks.remove(Number(markList.value));updateMarks();}),
    action('Compare bookmark with selected',()=>{checkSession();const m=marks.list()[Number(markList.value)];if(!m)throw Error('SELECT_BOOKMARK');diff.textContent=JSON.stringify(compareMissionPositions(getMission(),m.position,position()),null,2);}),
    status,chain,diff);
  panel.ontoggle=()=>{if(panel.open)try{refresh();}catch(e){status.textContent=e.message;}};
  host.append(panel);return panel;
}
