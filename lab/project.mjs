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
/* Replacement ordering and session identity are deliberately separate. A newer
   replacement request may supersede a slower, older one without touching the
   active session, and the session advances only when a validated, confirmed
   project has actually been installed. Asynchronous reads bind the session
   generation they started in plus a per-input request identity, so a read begun
   before a replacement is dropped, while cancelling or rejecting a replacement
   leaves current-session reads valid. */
/**
 * Session ledger tracks replacement and read identity so that asynchronous
 * reads bind the session generation they started in, and a replacement
 * request may supersede a slower older one without touching the active session.
 * @returns {{ session: Function, beginReplacement: Function, isReplacement: Function, beginRead: Function, isRead: Function, commit: Function }}
 */
export function createSessionLedger(){
 let session=0,replacement=0;const reads=new Map();
 return {
  session:()=>session,
  beginReplacement(){return ++replacement},
  isReplacement(id){return id===replacement},
  beginRead(key){const id=(reads.get(key)??0)+1;reads.set(key,id);return {key,id,generation:session}},
  isRead(read){return read.id===reads.get(read.key)&&read.generation===session},
  commit(){session+=1;return session}
 };
}

/**
 * Create a new portable project document from a template.
 * @param {{ name: string, kind?: string, architecture?: string }} [options]
 * @returns {object} a validated, cloned project document.
 */
export function createProject({name,kind,architecture}={}){
 const title=typeof name==='string'?name.trim():'';
 if(!title||title.length>100)throw new Error('Project name must be 1-100 characters after trimming whitespace');
 let snapshot;
 try{snapshot=template(kind,architecture)}catch(error){throw new Error('Unsupported project kind or architecture')}
 snapshot.name=title;
 return clone(checked(snapshot));
}
/**
 * Parse and validate a JSON text into a portable project document.
 * @param {string} text — UTF-8 JSON text, at most {@link MAX_PROJECT_BYTES} bytes.
 * @returns {object} validated project document.
 */
export function parseProject(text){
 if(typeof text!=='string')throw new Error('Project document must be JSON text');
 checkSize(text);
 let source;
 try{source=JSON.parse(text)}catch(error){throw new Error('Malformed project JSON: '+error.message)}
 if(!source||typeof source!=='object'||Array.isArray(source))throw new Error('Project document must be a JSON object');
 if(source.version!==1)throw new Error('Unsupported project version: expected 1, received '+JSON.stringify(source.version));
 return checked(source);
}
/**
 * Validate and serialise a project document to JSON text.
 * @param {object} snapshot — project document to serialise.
 * @returns {string} JSON text within {@link MAX_PROJECT_BYTES}.
 */
export function serializeProject(snapshot){
 const document=checked(snapshot);
 const text=JSON.stringify(document,null,2);
 checkSize(text);
 return text;
}
