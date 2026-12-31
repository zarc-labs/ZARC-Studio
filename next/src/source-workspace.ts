// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2026 ZARC Labs
import {previewWorkspaceReplacement,applyWorkspaceReplacement,searchWorkspace} from "../../core/source-workbench.mjs";
export type SourceDocument={name:string;text:string};
const MAX=2_000_000;
export function validateSourceDocuments(documents:readonly SourceDocument[]):SourceDocument[]{
 if(!Array.isArray(documents)||documents.length<1||documents.length>128)throw Error("Keep 1–128 local source documents");
 const seen=new Set<string>();let size=0;
 return documents.map(d=>{
  if(!d||typeof d.name!=="string"||!d.name.trim()||d.name.length>255||/[\\/\u0000-\u001f\u007f]/.test(d.name)||[".",".."].includes(d.name)||typeof d.text!=="string")throw Error("Invalid local source document");
  const name=d.name.trim().normalize("NFC"),key=name.toLowerCase();if(seen.has(key))throw Error("Duplicate source name");seen.add(key);
  size+=new TextEncoder().encode(d.text).length;if(size>MAX)throw Error("Local source workspace exceeds 2 MB");
  return {name,text:d.text};
 });
}
export function stageSourceReplacement(documents:SourceDocument[],needle:string,replacement:string){return previewWorkspaceReplacement(validateSourceDocuments(documents),needle,replacement)}
export function commitSourceReplacement(documents:SourceDocument[],preview:ReturnType<typeof stageSourceReplacement>){return validateSourceDocuments([...applyWorkspaceReplacement(validateSourceDocuments(documents),preview)] as SourceDocument[])}
export function findInSourceWorkspace(documents:SourceDocument[],needle:string){return searchWorkspace(validateSourceDocuments(documents),needle)}
