// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* Optional collaboration navigation only. No project data or runtime token leaves Studio. */
export function collaborationOrigin(value) {
 if(typeof value!=='string'||value.length>512||value!==value.trim()||/[\u0000-\u0020\u007f\\]/.test(value))
  throw Error('Enter an explicitly approved HTTPS origin');
 const url=new URL(value);
 if(url.protocol!=='https:'||url.username||url.password||url.pathname!=='/'||url.search||url.hash||
    ![url.origin,url.origin+'/'].includes(value))
  throw Error('Enter the canonical HTTPS origin only, without credentials, path, query or fragment');
 return url.origin+'/';
}
export function mountCollaborationLaunch(document) {
 const input=document.getElementById('collaborationOrigin'),prepare=document.getElementById('collaborationPrepare'),
  link=document.getElementById('collaborationLink'),status=document.getElementById('collaborationLaunchStatus');
 if(!input||!prepare||!link||!status)return;
 function clear(){link.hidden=true;link.removeAttribute('href');link.textContent='';status.textContent='No collaboration connection configured.';}
 input.addEventListener('input',clear);
 prepare.addEventListener('click',()=>{
  clear();
  try{
   const url=collaborationOrigin(input.value);
   link.href=url;link.textContent='Open approved collaboration workbench at '+url;link.hidden=false;
   status.textContent='Verify the destination and certificate. Opening the link transfers no project data or credentials. If the native shell blocks external windows, open the displayed address in your browser.';
  }catch{status.textContent='Enter an explicitly approved canonical HTTPS origin only.';}
 });
 clear();
}
if(typeof document!=='undefined')mountCollaborationLaunch(document);
