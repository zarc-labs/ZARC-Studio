import {template,validate} from './domain.mjs';

/* Portable project documents keep the admitted version-1 configuration only.
   Captures, reports, assets, undo history and simulation state are session data
   and never travel with a project. Import and export share one UTF-8 byte cap. */
export const MAX_PROJECT_BYTES=2000000;
const FIELDS=['version','name','kind','architecture','parameters','ecus','services','links','packages'];
const encoder=new TextEncoder();
const size=text=>encoder.encode(text).length;
const clone=value=>JSON.parse(JSON.stringify(value));
function checkSize(text){const bytes=size(text);if(bytes>MAX_PROJECT_BYTES)throw new Error('Project exceeds the 2,000,000-byte UTF-8 limit ('+bytes+' bytes)')}
function configuration(source){
 if(!source||typeof source!=='object'||Array.isArray(source))throw new Error('Project document must be a JSON object');
 const copy=clone(source),document={};
 for(const key of FIELDS)document[key]=copy[key];
 return document;
}
function checked(source){
 const document=configuration(source);
 try{validate(document)}catch(error){throw new Error('Invalid project document: '+error.message)}
 return document;
}
export function createProject({name,kind,architecture}={}){
 const title=typeof name==='string'?name.trim():'';
 if(!title||title.length>100)throw new Error('Project name must be 1-100 characters after trimming whitespace');
 let snapshot;
 try{snapshot=template(kind,architecture)}catch(error){throw new Error('Unsupported project kind or architecture')}
 snapshot.name=title;
 return clone(checked(snapshot));
}
export function parseProject(text){
 if(typeof text!=='string')throw new Error('Project document must be JSON text');
 checkSize(text);
 let source;
 try{source=JSON.parse(text)}catch(error){throw new Error('Malformed project JSON: '+error.message)}
 if(!source||typeof source!=='object'||Array.isArray(source))throw new Error('Project document must be a JSON object');
 if(source.version!==1)throw new Error('Unsupported project version: expected 1, received '+JSON.stringify(source.version));
 return checked(source);
}
export function serializeProject(snapshot){
 const document=checked(snapshot);
 const text=JSON.stringify(document,null,2);
 checkSize(text);
 return text;
}
