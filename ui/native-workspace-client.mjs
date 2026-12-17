// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* Renderer-side typed transport; native main owns all storage authorization. */
import {validateSelectionRequest,validateSelectionResponse} from '../core/workspace-selection.mjs';
const SHA=/^[a-f0-9]{64}$/,MAX=8000000;
const exact=(v,k)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===k.length&&k.every(x=>Object.hasOwn(v,x));
const revision=v=>v===null||typeof v==='string'&&SHA.test(v);
function state(v){return v?.version===1&&['VALID','MISSING','CORRUPT'].includes(v.state)&&revision(v.sha256)&&(v.state==='MISSING')===(v.sha256===null);}
export function createNativeWorkspaceClient(bridge){
 if(!bridge||!['read','revision','save','restore','selectionRead','selectionPublish'].every(k=>typeof bridge[k]==='function'))throw Error('Native workspace grant unavailable');let connected=true,epoch=0;
 function admitted(attempt){if(!connected||attempt!==epoch)throw Error('Native workspace grant no longer current');}
 return Object.freeze({get session(){return connected?{mode:'native-local-storage-only'}:null;},disconnect(){connected=false;epoch++;},
  async workspace(action,expectedSha256,document){const attempt=epoch;admitted(attempt);let result;
   if(action==='read')result=await bridge.read();else if(action==='save'){if(!revision(expectedSha256))throw Error('Expected saved revision required');const text=JSON.stringify(document);if(typeof text!=='string'||new TextEncoder().encode(text).length>MAX)throw Error('Workspace exceeds size limit');result=await bridge.save(expectedSha256,text);}else if(action==='restore'){if(!revision(expectedSha256))throw Error('Expected saved revision required');result=await bridge.restore(expectedSha256);}else throw Error('Unknown workspace action');
   admitted(attempt);if(!exact(result,['version','state','sha256','workspace','changed','durability'])||!state(result)||(result.state==='VALID'?!result.workspace||typeof result.workspace!=='object'||Array.isArray(result.workspace):result.workspace!==null)||(result.changed!==null&&typeof result.changed!=='boolean')||![null,'UNCHANGED','FILE_AND_DIRECTORY_SYNCED','FILE_SYNCED_DIRECTORY_UNCONFIRMED'].includes(result.durability))throw Error('Invalid native workspace response');return result;
  },
  async workspaceRevision(){const attempt=epoch;admitted(attempt);const result=await bridge.revision();admitted(attempt);if(!exact(result,['version','state','sha256'])||!state(result))throw Error('Invalid saved revision response');return result;},
  async workspaceSelection(value){const attempt=epoch;admitted(attempt);const result=await (value===undefined?bridge.selectionRead():bridge.selectionPublish(validateSelectionRequest(value)));admitted(attempt);return validateSelectionResponse(result);}
 });
}
