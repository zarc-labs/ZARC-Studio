// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* Explicitly enabled presentation-only current-layout retention. */
export const CURRENT_LAYOUT_KEY='zarc.next.current-layout.v1';
/* The named-layout store shares this module because the two hold the same kind of data and the
   same refusal rules apply to both: a layout that does not validate is never applied. */
export const NAMED_LAYOUTS_KEY='zarc.next.layouts.v1';
export const NAMED_LAYOUT_LIMIT=20;
const limit=65536;

/* Read the named-layout store without losing anything silently.

   WHY THIS IS A FUNCTION AND NOT A LINE. The boot path used to be one statement ending in
   `catch{}`: a corrupt or schema-stale entry was dropped from the list, and the surviving list was
   the only thing the next save could write back, so the entries the app never showed anybody were
   destroyed as well as hidden. A silently truncated user list is data loss even when every
   surviving entry is fine.

   This returns the refusals instead of swallowing them: which index failed, under what name, and a
   machine-readable `reason` code. The codes are single tokens rather than sentences on purpose —
   `tests/i18n-lint.test.mjs` ratchets bare prose per studio module, and
   `tests/i18n-split-parity.test.mjs` pins the catalog at exactly 1220 keys per locale with a
   byte ceiling that may only shrink, so this gate cannot buy a status sentence for free. The
   refused bytes are preserved in `raw`, which is what lets the writer keep them without a new
   string anywhere. It never throws, because it runs before there is a status line for the answer. */
export function readNamedLayouts(stored,validate,{max=NAMED_LAYOUT_LIMIT}={}){
 if(typeof validate!=='function')throw Error('Layout validator required');
 const refusals=[];
 const out={layouts:[],refusals,truncated:0,unreadable:false};
 const refuse=(index,name,reason,raw,detail)=>{refusals.push({index,name,reason,raw,...(detail?{detail:String(detail)}:{})});};
 if(stored===null||stored==='')return out;
 if(typeof stored!=='string'||stored.length>limit){out.unreadable=true;refuse(null,null,'over-size',null);return out;}
 let parsed;
 try{parsed=JSON.parse(stored);}
 catch(error){out.unreadable=true;refuse(null,null,'not-json',stored,error?.message??error);return out;}
 if(!Array.isArray(parsed)){out.unreadable=true;refuse(null,null,'not-a-list',stored);return out;}
 out.truncated=Math.max(0,parsed.length-max);
 parsed.slice(0,max).forEach((item,index)=>{
  const name=typeof item?.name==='string'?item.name:null;
  if(!name||!name.trim()){refuse(index,name,'no-name',item);return;}
  if(name.length>60){refuse(index,name,'name-too-long',item);return;}
  if(out.layouts.some(kept=>kept.name===name)){refuse(index,name,'duplicate-name',item);return;}
  try{out.layouts.push({name,layout:validate(item.layout)});}
  catch(error){refuse(index,name,'validation-refused',item,error?.message??error);}
 });
 // Over the limit is a refusal per dropped entry, not one refusal for the whole tail: each of these
 // items is still the caller's data and has to be individually re-serialisable by the writer.
 for(let index=max;index<parsed.length;index+=1)
  refuse(index,typeof parsed[index]?.name==='string'?parsed[index].name:null,'over-limit',parsed[index]);
 out.truncated=Math.max(0,parsed.length-max);
 return out;
}

export function createLayoutRecovery(storage,validate){
 if(typeof validate!=='function')throw Error('Layout validator required');
 const read=()=>storage.getItem(CURRENT_LAYOUT_KEY);
 const bounded=s=>{if(typeof s!=='string'||s.length>limit||new TextEncoder().encode(s).length>limit)throw Error('Retained layout exceeds limit');return s;};
 const encode=layout=>bounded(JSON.stringify({version:1,layout:validate(layout)}));
 function decode(raw){const v=JSON.parse(bounded(raw));if(!v||v.version!==1||Object.keys(v).length!==2||!Object.hasOwn(v,'layout'))throw Error('Invalid retained layout');return validate(v.layout);}
 let enabled=false,last=null;
 function stop(){enabled=false;last=null;}
 function save(layout){if(!enabled)throw Error('Layout retention is off');try{const next=encode(layout);if(read()!==last)throw Error('Current layout changed elsewhere; retention stopped');if(next!==last){storage.setItem(CURRENT_LAYOUT_KEY,next);if(read()!==next)throw Error('Current layout write could not be confirmed; retention stopped');last=next;}}catch(e){stop();throw e;}}
 return Object.freeze({enabled:()=>enabled,retained:read,stop,save,
  inspect(expected){if(expected===null||read()!==expected)throw Error('Current layout changed elsewhere; review again');const layout=decode(expected);if(read()!==expected)throw Error('Current layout changed elsewhere; review again');return layout;},
  resume(expected){if(enabled)throw Error('Layout retention already active');const raw=read();if(expected!==undefined&&raw!==expected)throw Error('Current layout changed elsewhere; review again');if(raw===null)return null;const layout=decode(raw);if(read()!==raw)throw Error('Current layout changed elsewhere');enabled=true;last=raw;return layout;},
  enable(layout){if(enabled||read()!==null)throw Error('Review or forget the retained layout first');enabled=true;last=null;save(layout);},
  forget(expected){if(expected===null||read()!==expected||enabled&&last!==expected)throw Error('Current layout changed elsewhere; no deletion');try{storage.removeItem(CURRENT_LAYOUT_KEY);}finally{stop();}if(read()!==null)throw Error('Current layout removal could not be confirmed');}
 });
}
