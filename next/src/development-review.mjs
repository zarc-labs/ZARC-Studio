// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2027 ZARC Labs
// Validation of same-origin native observations, never a provider or acceptance verdict.
const HEX64=/^[a-f0-9]{64}$/,HEX40=/^[a-f0-9]{40}$/;
const ID=/^[A-Za-z0-9][A-Za-z0-9._:-]{0,95}$/;
export const semanticActions=Object.freeze(["completion","definition","hover","references","diagnostics","rename-preview"]);
const permitted=["documents","symbols","compile","debug",...semanticActions];
export function admitDevelopmentSession(v){
 const s=v?.scope;
 if(v?.version!==1||!s||Object.keys(s).length!==3||!ID.test(s.workspaceId??"")||!ID.test(s.projectId??"")||!Number.isSafeInteger(s.sessionGeneration)||s.sessionGeneration<0||!Array.isArray(v.actions)||!v.actions.length||new Set(v.actions).size!==v.actions.length||!v.actions.every(a=>permitted.includes(a)))throw Error("Invalid development session");
 return {scope:{workspaceId:s.workspaceId,projectId:s.projectId,sessionGeneration:s.sessionGeneration},actions:v.actions.slice(),interactiveDebug:v.interactiveDebug===true};
}
export function admitDevelopmentResult(v,action,query){
 if(v?.version!==1||v.action!==action||v.acceptance!=="NOT RUN"||!["COMPLETED","FAILED"].includes(v.state)||!HEX64.test(v.sourceSha256??""))throw Error("Invalid development result");
 if(query&&(v.sourceFile!==query.document||v.sourceSha256!==query.sourceSha256))throw Error("Semantic result is not bound to the exact source");
 if(action==="documents"&&v.state==="COMPLETED"&&(!Array.isArray(v.documents)||v.documents.length>256||!v.documents.every(d=>typeof d.document==="string"&&d.document.length<=1024&&HEX64.test(d.sourceSha256??""))||new Set(v.documents.map(d=>d.document)).size!==v.documents.length))throw Error("Invalid pinned document inventory");
 return v;
}
/** @param {any} v @param {string} action @param {any} previous */
export function admitDebugReport(v,action,previous=null){
 if(v?.version!==1||v.action!==action||v.acceptance!=="NOT RUN"||!["STOPPED","EXITED","CLOSED"].includes(v.state)||!Number.isSafeInteger(v.id)||v.id<0||!HEX40.test(v.sourceRevision??"")||!HEX40.test(v.studioRevision??"")||!HEX64.test(v.sourceSha256??"")||!HEX64.test(v.artifactSha256??"")||!Array.isArray(v.breakpoints)||v.breakpoints.length>128||!v.breakpoints.every(n=>Number.isSafeInteger(n)&&n>=1))throw Error("Invalid debugger response");
 if(action!=="start"&&previous&&(["sourceRevision","studioRevision","sourceSha256","artifactSha256"].some(k=>previous[k]!==v[k])||v.id<=previous.id))throw Error("Debugger build or session identity changed");
 return v;
}
export async function digestSource(text){return Array.from(new Uint8Array(await globalThis.crypto.subtle.digest("SHA-256",new TextEncoder().encode(text))),b=>b.toString(16).padStart(2,"0")).join("")}
function offsetAt(text,line,column){
 const rows=text.split("\n");if(!Number.isSafeInteger(line)||line<0||line>=rows.length||!Number.isSafeInteger(column)||column<0||column>rows[line].replace(/\r$/,"").length)throw Error("Location outside matching local source");
 return rows.slice(0,line).reduce((n,r)=>n+r.length+1,0)+column;
}
export async function prepareSemanticQuery(pin,source,position,action,identifier,digest=digestSource){
 if(!semanticActions.includes(action)||!pin||source?.name!==pin.document.split("/").pop()||await digest(source.text)!==pin.sourceSha256)throw Error("Import the exact pinned local source before semantic analysis");
 if(!Number.isSafeInteger(position)||position<0||position>source.text.length)throw Error("Invalid editor cursor");
 if(action==="rename-preview"&&!/^[A-Za-z_][A-Za-z0-9_]{0,63}$/.test(identifier))throw Error("Enter a valid replacement identifier");
 const lines=source.text.slice(0,position).split("\n");
 return {document:pin.document,sourceSha256:pin.sourceSha256,line:lines.length-1,character:lines.at(-1).length,...(action==="rename-preview"?{newName:identifier}:{})};
}
export function pinnedLocations(report,inventory){
 const raw=report.action==="diagnostics"?report.diagnostics:report.locations;
 if(!Array.isArray(raw))return [];
 return raw.slice(0,80).filter(r=>r&&typeof r.document==="string"&&HEX64.test(r.sourceSha256??"")&&inventory.some(d=>d.document===r.document&&d.sourceSha256===r.sourceSha256)&&Number.isSafeInteger(r.line)&&r.line>=0&&Number.isSafeInteger(r.character)&&r.character>=0);
}
export async function resolvePinnedLocation(row,documents,digest=digestSource){
 const matches=[];for(const doc of documents)if(doc.name===row.document.split("/").pop()&&await digest(doc.text)===row.sourceSha256)matches.push(doc);
 if(matches.length!==1)throw Error("Import exactly one matching pinned source copy before navigating");
 const doc=matches[0],start=offsetAt(doc.text,row.line,row.character),end=row.endLine===undefined?start:offsetAt(doc.text,row.endLine,row.endCharacter);
 if(end<start)throw Error("Invalid diagnostic range");
 return {name:doc.name,start,end};
}
