// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
const clone=x=>JSON.parse(JSON.stringify(x));
export function validateDraft(d){
 const fail=m=>{throw Error(m)};
 if(!d||d.schema!=="studio.project-requirements/1"||!Number.isSafeInteger(d.revision)||d.revision<0||!Array.isArray(d.records)||!Array.isArray(d.comments)||!Array.isArray(d.history)||!["DRAFT","IN_REVIEW","FROZEN"].includes(d.state))fail("Invalid project draft");
 if(d.records.length>10000||d.comments.length>10000||d.history.length>1000)fail("Project record limit exceeded");
 const ids=new Map(), types=["need","system","software","hardware","component"];
 const validText=(v,max=10000)=>typeof v==="string"&&v.trim()&&v.length<=max;
 for(const r of d.records){
  if(!r||!/^PRQ-[A-Z0-9][A-Z0-9-]{0,62}$/.test(r.id)||ids.has(r.id)||!types.includes(r.kind)||!validText(r.statement)||!validText(r.acceptance)||!(r.parent===null||typeof r.parent==="string")||!Array.isArray(r.links)||r.links.length>1000)fail("Invalid or duplicate project requirement: "+r?.id);
  if(Object.keys(r).some(k=>!["id","kind","statement","acceptance","parent","links"].includes(k)))fail("Unexpected requirement field");
  ids.set(r.id,r);
  const links=new Set();
  for(const l of r.links){
   if(!l||!["depends","architecture","source","test","evidence","allocation","baseline-reference"].includes(l.kind)||!validText(l.target,512)||Object.keys(l).some(k=>!["kind","target"].includes(k)))fail("Invalid link");
   const key=l.kind+"\u0000"+l.target;if(links.has(key))fail("Duplicate link");links.add(key);
   if(l.kind==="baseline-reference"&&!/^ZARC-[A-Z0-9.-]+$/.test(l.target))fail("Invalid baseline reference");
  }
 }
 for(const r of d.records){
  if(r.parent!==null&&!ids.has(r.parent))fail("Missing parent: "+r.parent);
  const seen=new Set([r.id]);let parent=r.parent;
  while(parent!==null){if(seen.has(parent))fail("Hierarchy cycle");seen.add(parent);parent=ids.get(parent)?.parent;if(parent===undefined)fail("Missing parent")}
  for(const l of r.links)if(l.kind==="depends"&&(!ids.has(l.target)||l.target===r.id))fail("Invalid dependency");
 }
 // Refuse dependency cycles without recursion on large project records.
 const pending=new Map(), children=new Map([...ids.keys()].map(id=>[id,[]]));
 for(const r of d.records){const deps=r.links.filter(l=>l.kind==="depends");pending.set(r.id,deps.length);for(const l of deps)children.get(l.target).push(r.id)}
 const queue=[...pending].filter(([,n])=>n===0).map(([id])=>id);
 for(let i=0;i<queue.length;i++)for(const child of children.get(queue[i])){const n=pending.get(child)-1;pending.set(child,n);if(n===0)queue.push(child)}
 if(queue.length!==ids.size)fail("Dependency cycle");
 for(const c of d.comments)if(!c||!ids.has(c.id)||!validText(c.author,128)||!validText(c.text)||Object.keys(c).some(k=>!["id","author","text"].includes(k)))fail("Invalid review comment");
 if(d.history.some((h,i)=>!h||h.revision!==i||!["DRAFT","IN_REVIEW","FROZEN"].includes(h.state)||!Array.isArray(h.records)||!Array.isArray(h.comments)))fail("Invalid history sequence");
 if(d.history.length!==d.revision)fail("Revision/history mismatch");
 if(d.state==="FROZEN"&&(!d.review||!validText(d.review.reviewer,128)||!validText(d.review.reason)||d.review.scope!=="LOCAL REVIEW ONLY"))fail("Local freeze needs review");
 if(d.state!=="FROZEN"&&d.review!==null)fail("Unexpected review");
 return d;
}

export function newDraft(){return {schema:"studio.project-requirements/1",revision:0,state:"DRAFT",records:[],comments:[],review:null,history:[]}}

export function changeDraft(d,action){
 validateDraft(d);const n=clone(d);
 if(n.state==="FROZEN"&&action.type!=="reopen")throw Error("Frozen local revision; reopen to create a new draft");
 if(n.revision>=1000)throw Error("History limit reached; export a new project");
 switch(action.type){
  case "add": if(n.state!=="DRAFT")throw Error("Editing requires draft");n.records.push(clone(action.record));break;
  case "edit": {if(n.state!=="DRAFT")throw Error("Editing requires draft");const i=n.records.findIndex(r=>r.id===action.id);if(i<0||action.record.id!==action.id)throw Error("Immutable or unknown requirement ID");n.records[i]=clone(action.record);break}
 case "remove": {if(n.state!=="DRAFT")throw Error("Editing requires draft");const i=n.records.findIndex(r=>r.id===action.id);if(i<0)throw Error("Unknown requirement");if(n.records.some(r=>r.id!==action.id&&(r.parent===action.id||r.links.some(l=>l.kind==="depends"&&l.target===action.id))))throw Error("Referenced requirement; withdraw dependent records first");n.records.splice(i,1);break}
  case "comment": n.comments.push(clone(action.comment));break;
  case "submit": if(n.state!=="DRAFT"||!n.records.length)throw Error("Nonempty draft required");n.state="IN_REVIEW";break;
  case "freeze": if(n.state!=="IN_REVIEW")throw Error("Submit for local review first");n.state="FROZEN";n.review={reviewer:action.reviewer,reason:action.reason,scope:"LOCAL REVIEW ONLY"};break;
  case "reopen": if(n.state==="DRAFT")throw Error("Already draft");n.state="DRAFT";n.review=null;break;
  default:throw Error("Unknown action");
 }
 n.history.push({revision:d.revision,state:d.state,records:clone(d.records),comments:clone(d.comments),review:clone(d.review)});
 n.revision++;return validateDraft(n);
}

export function compareDraft(a,b){
 validateDraft(a);validateDraft(b);
 const old=new Map(a.records.map(r=>[r.id,r])),next=new Map(b.records.map(r=>[r.id,r]));
 const canonical=r=>JSON.stringify([r.kind,r.statement,r.acceptance,r.parent,r.links.map(l=>[l.kind,l.target]).sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b)))]);
 return {added:[...next.keys()].filter(id=>!old.has(id)).sort(),removed:[...old.keys()].filter(id=>!next.has(id)).sort(),changed:[...next.keys()].filter(id=>old.has(id)&&canonical(old.get(id))!==canonical(next.get(id))).sort()};
}

export function impactDraft(d,id){
 validateDraft(d);if(!d.records.some(r=>r.id===id))throw Error("Unknown requirement");
 const reverse=new Map(d.records.map(r=>[r.id,[]]));
 for(const r of d.records){if(r.parent)reverse.get(r.parent).push(r.id);for(const l of r.links)if(l.kind==="depends")reverse.get(l.target).push(r.id)}
 const seen=new Set([id]),queue=[id];for(let i=0;i<queue.length;i++)for(const next of reverse.get(queue[i]))if(!seen.has(next)){seen.add(next);queue.push(next)}
 return {root:id,affected:queue.slice(1).sort(),links:d.records.filter(r=>seen.has(r.id)).flatMap(r=>r.links.filter(l=>l.kind!=="depends").map(l=>({requirement:r.id,...l})))};
}

export function draftReport(d){
 validateDraft(d);const groups=new Map();
 for(const r of d.records){const key=r.statement.trim().replace(/\s+/g," ").toLowerCase();if(!groups.has(key))groups.set(key,[]);groups.get(key).push(r.id)}
 return {revision:d.revision,state:d.state,records:d.records.length,duplicates:[...groups.values()].filter(g=>g.length>1),unallocated:d.records.filter(r=>!r.links.some(l=>l.kind==="allocation")).map(r=>r.id),withoutTest:d.records.filter(r=>!r.links.some(l=>l.kind==="test")).map(r=>r.id),withoutEvidence:d.records.filter(r=>!r.links.some(l=>l.kind==="evidence")).map(r=>r.id),note:"Declared links only; no verified evidence or official acceptance"};
}

export function importDraftJSON(text){
 if(typeof text!=="string"||text.length>5000000)throw Error("Draft size limit");
 const d=JSON.parse(text);validateDraft(d);
 // Imported history is documentary, not an authenticated audit log. Verify each snapshot structurally.
 for(const h of d.history)validateDraft({...newDraft(),records:h.records,comments:h.comments,state:h.state,review:h.review});
 return clone(d);
}

export function exportDraftCSV(d){
 validateDraft(d);
 const quote=v=>'"'+String(v??"").replaceAll('"','""')+'"';
 // JSON encoding for text columns avoids spreadsheet formula interpretation and is reversible.
 return "id,kind,statement_json,acceptance_json,parent,links_json\r\n"+d.records.map(r=>[r.id,r.kind,JSON.stringify(r.statement),JSON.stringify(r.acceptance),r.parent??"",JSON.stringify(r.links)].map(quote).join(",")+"\r\n").join("");
}

export function importDraftCSV(text){
 if(typeof text!=="string"||text.length>5000000)throw Error("CSV size limit");
 const rows=[];let row=[],field="",quoted=false,closed=false;
 const push=()=>{row.push(field);field="";closed=false};const line=()=>{push();rows.push(row);row=[]};
 for(let i=0;i<text.length;i++){const c=text[i];if(quoted){if(c==='"'){if(text[i+1]==='"'){field+='"';i++}else{quoted=false;closed=true}}else field+=c;continue}
 if(c===","){push();continue}if(c==="\r"||c==="\n"){if(c==="\r"&&text[i+1]==="\n")i++;line();continue}
 if(closed)throw Error("Invalid CSV after quote");if(c==='"'){if(field)throw Error("Unexpected CSV quote");quoted=true}else field+=c}
 if(quoted)throw Error("Unterminated CSV quote");if(row.length||field||closed)line();
 const header=rows.shift();if(header?.join(",")!=="id,kind,statement_json,acceptance_json,parent,links_json")throw Error("Unsupported CSV schema");
 const d=newDraft();d.records=rows.map(r=>{if(r.length!==6)throw Error("Invalid CSV row");return {id:r[0],kind:r[1],statement:JSON.parse(r[2]),acceptance:JSON.parse(r[3]),parent:r[4]||null,links:JSON.parse(r[5])}});return validateDraft(d);
}

export function historicalDraft(d,rev){
 validateDraft(d);if(rev===d.revision)return clone(d);
 const h=d.history.find(x=>x.revision===rev);if(!h)throw Error("Unknown revision");
 return validateDraft({...newDraft(),...clone(h),history:clone(d.history.slice(0,rev))});
}

export function validateInventory(i){
 if(!i||i.schema!==1||!i.source||!(/^[a-f0-9]{40}$/).test(i.source.commit)||typeof i.source.baseline!=="string"||!i.ids||!Array.isArray(i.files)||i.files.length>1000)throw Error("Invalid baseline inventory");
 for(const key of ["requirements","clauses","needs","conditions"]){
  const ids=i.ids[key];
  if(!Array.isArray(ids)||ids.length>100000||ids.some(x=>typeof x!=="string"||!x.trim()||x.length>512||/[\u0000-\u001f]/.test(x))||new Set(ids).size!==ids.length)throw Error("Invalid inventory IDs: "+key);
 }
 const paths=new Set();for(const f of i.files){if(!f||typeof f.path!=="string"||! /^[A-Za-z0-9][A-Za-z0-9_.-]{0,255}$/.test(f.path)||paths.has(f.path)||!Number.isSafeInteger(f.bytes)||f.bytes<0||! /^[a-f0-9]{64}$/.test(f.sha256)||! /^[a-f0-9]{40}$/.test(f.git_blob))throw Error("Invalid inventory file record");paths.add(f.path)}
 return i;
}

export function projectTrace(d,baseline=null,filters={}){
 validateDraft(d);
 const allowed=new Set(["","need","system","software","hardware","component"]),kind=filters.kind??"",query=(filters.query??"").trim().toLowerCase().split(/\s+/).filter(Boolean),gap=filters.gap??"";
 if(!allowed.has(kind)||!["","NO_LINKS","NO_TEST","NO_EVIDENCE","NO_ALLOCATION","UNKNOWN_BASELINE_REFERENCE","NO_PARENT_OR_INBOUND"].includes(gap))throw Error("Invalid filter");
 const knownIds=baseline===null?null:new Set(validateInventory(baseline).ids.requirements),children=new Map([[null,[]],...d.records.map(r=>[r.id,[]])]),incoming=new Map(d.records.map(r=>[r.id,[]])),reverse=new Map();
 for(const r of d.records){
  children.get(r.parent).push(r.id);
  for(const l of r.links){const key=JSON.stringify([l.kind,l.target]);if(!reverse.has(key))reverse.set(key,[]);reverse.get(key).push(r.id);if(l.kind==="depends")incoming.get(l.target).push(r.id)}
 }
 const byId=new Map(d.records.map(r=>[r.id,r])),ordered=[],stack=children.get(null).slice().reverse().map(id=>[id,0]);
 while(stack.length){const [id,depth]=stack.pop();const r=byId.get(id),inbound=incoming.get(id),kids=children.get(id);
  const links=r.links,has=k=>links.some(l=>l.kind===k),unknown=knownIds===null?[]:links.filter(l=>l.kind==="baseline-reference"&&!knownIds.has(l.target)).map(l=>l.target);
  const gaps=[...(!links.length?["NO_LINKS"]:[]),...(!has("test")?["NO_TEST"]:[]),...(!has("evidence")?["NO_EVIDENCE"]:[]),...(!has("allocation")?["NO_ALLOCATION"]:[]),...(unknown.length?["UNKNOWN_BASELINE_REFERENCE"]:[]),...(!r.parent&&!inbound.length?["NO_PARENT_OR_INBOUND"]:[])];
  ordered.push({id,kind:r.kind,depth,statement:r.statement,acceptance:r.acceptance,parent:r.parent,children:[...kids],dependents:[...inbound].sort(),links:clone(links),unknownBaselineReferences:unknown,gaps});
  for(let i=kids.length-1;i>=0;i--)stack.push([kids[i],depth+1]);
 }
 const rows=ordered.filter(r=>(!kind||r.kind===kind)&&(!gap||r.gaps.includes(gap))&&query.every(w=>[r.id,r.kind,r.statement,r.acceptance,r.parent??"",...r.children,...r.dependents,...r.links.flatMap(l=>[l.kind,l.target])].join(" ").toLowerCase().includes(w)));
 return {revision:d.revision,state:d.state,total:ordered.length,baselineReferenceCheck:knownIds===null?"NOT CHECKED":"PINNED INVENTORY ID MEMBERSHIP ONLY",rows,reverse:[...reverse.entries()].map(([key,ids])=>{const [kind,target]=JSON.parse(key);return {kind,target,requirementIds:[...ids].sort()}}).sort((a,b)=>a.kind.localeCompare(b.kind)||a.target.localeCompare(b.target)),note:"Declared relationships only; top-level items are candidates for review, not necessarily invalid. Evidence contents and external links are not verified."};
}

export function compareInventories(old,next){
 validateInventory(old);validateInventory(next);
 const delta=(a,b)=>({added:[...b].filter(x=>!a.has(x)).sort(),removed:[...a].filter(x=>!b.has(x)).sort()});
 const ids=Object.fromEntries(["requirements","clauses","needs","conditions"].map(k=>[k,delta(new Set(old.ids[k]),new Set(next.ids[k]))]));
 const a=new Map(old.files.map(f=>[f.path,f])),b=new Map(next.files.map(f=>[f.path,f]));
 return {from:{commit:old.source.commit,baseline:old.source.baseline},to:{commit:next.source.commit,baseline:next.source.baseline},ids,files:{...delta(new Set(a.keys()),new Set(b.keys())),changed:[...b.keys()].filter(k=>a.has(k)&&(a.get(k).sha256!==b.get(k).sha256||a.get(k).bytes!==b.get(k).bytes||a.get(k).git_blob!==b.get(k).git_blob)).sort()},note:"Inventory comparison only: changed files are not per-requirement statement diffs; candidate provenance and approval are not authenticated."};
}

export async function verifyInventoryFile(inventory,name,bytes,cryptoProvider=globalThis.crypto){
 validateInventory(inventory);const file=inventory.files.find(f=>f.path===name);
 if(!file)throw Error("File not in pinned inventory");
 if(!(bytes instanceof Uint8Array)||bytes.byteLength>32000000)throw Error("Invalid file or 32 MB limit exceeded");
 if(!cryptoProvider?.subtle)throw Error("Web Crypto unavailable");
 const digest=Array.from(new Uint8Array(await cryptoProvider.subtle.digest("SHA-256",bytes)),x=>x.toString(16).padStart(2,"0")).join("");
 return {file:name,sourceCommit:inventory.source.commit,actualBytes:bytes.byteLength,expectedBytes:file.bytes,actualSha256:digest,expectedSha256:file.sha256,matches:digest===file.sha256&&bytes.byteLength===file.bytes,note:"Match against repository-pinned inventory only; not an approval or signature verification."};
}
