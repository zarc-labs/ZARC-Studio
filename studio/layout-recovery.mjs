// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* Explicitly enabled presentation-only current-layout retention. */
export const CURRENT_LAYOUT_KEY='zarc.next.current-layout.v1';
const limit=65536;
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
