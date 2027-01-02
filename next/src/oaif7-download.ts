// SPDX-License-Identifier: Apache-2.0
export function saveOAIFJson(name:string,content:BlobPart){
  const url=URL.createObjectURL(new Blob([content],{type:'application/json'}));
  const link=document.createElement('a'); link.href=url; link.download=name; link.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}
