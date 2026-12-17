// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* One-shot native document handoff. No renderer path or operating-system API. */
import {isAbsolute,extname} from 'node:path';
import {parseArgs} from 'node:util';
const kinds=Object.freeze({'.zarc-project':'project','.zarc-workspace':'workspace'});
const limits=Object.freeze({project:2000000,workspace:8000000});
export const nativeDocumentChannel='zarc:native-document:take';
export function nativeDocumentKind(path,explicit=null){
 if(typeof path!=='string'||path.length>4096||!isAbsolute(path)||path.includes('\0')||path.startsWith('\\\\'))throw Error('Select an absolute local document path');
 const suffix=extname(path).toLowerCase(),kind=Object.hasOwn(kinds,suffix)?kinds[suffix]:suffix==='.json'?explicit:null;
 if(!Object.hasOwn(limits,kind)||explicit!==null&&explicit!==kind)throw Error('Unsupported or mismatched portable document type');return kind;
}
export function parseNativeLaunch(args){
 const {values,positionals}=parseArgs({args,allowPositionals:true,options:{'studio-url':{type:'string'},port:{type:'string',default:'8760'},document:{type:'string'},'choose-workspace':{type:'boolean',default:false},'performance-diagnostics':{type:'boolean',default:false}}});
 if(positionals.length>1||values.document!==undefined&&positionals.length)throw Error('Open one portable document at a time');
 const document=values.document??positionals[0]??null;if(document!==null)nativeDocumentKind(document);
 if((document||values['choose-workspace'])&&values['studio-url'])throw Error('Native documents require the owned local Studio host');
 return {studioURL:values['studio-url']??null,port:values.port,document,chooseWorkspace:values['choose-workspace'],performanceDiagnostics:values['performance-diagnostics']};
}
export function validateNativeDocument(value){
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).length!==3||!['version','kind','text'].every(k=>Object.hasOwn(value,k))||value.version!==1||typeof value.kind!=='string'||!Object.hasOwn(limits,value.kind)||typeof value.text!=='string'||!value.text.length||Buffer.byteLength(value.text,'utf8')>limits[value.kind])throw Error('Invalid portable document handoff');
 return {version:1,kind:value.kind,text:value.text};
}
export async function readNativeDocument(path,{explicit=null,readProject,readWorkspace}={}){
 const kind=nativeDocumentKind(path,explicit),reader=kind==='project'?readProject:readWorkspace;if(typeof reader!=='function')throw Error('Trusted portable reader unavailable');
 return validateNativeDocument({version:1,kind,text:await reader(path)});
}
export function createNativeDocumentInbox(origin){
 if(typeof origin!=='string'||!/^http:\/\/127\.0\.0\.1:[1-9][0-9]{0,4}$/.test(origin)||new URL(origin).origin!==origin)throw Error('Exact local native origin required');
 const url=origin+'/#workspace=project',pending=new WeakMap();
 function stage(contents,document){if(!contents||typeof contents!=='object'||pending.has(contents))throw Error('Document handoff already staged or invalid');pending.set(contents,validateNativeDocument(document));}
 function discard(contents){pending.delete(contents);}
 function take(event,...args){const sender=event?.sender,frame=event?.senderFrame;if(args.length!==0||!sender||!frame||frame!==sender.mainFrame||frame.url!==url||sender.getURL()!==url||!pending.has(sender))throw Error('Native document handoff refused');const result=pending.get(sender);pending.delete(sender);return {...result};}
 return Object.freeze({stage,discard,take});
}
