// SPDX-License-Identifier: Apache-2.0
import {useState} from 'react';
import {declarationRelease,declarationFamilies,declarationFields,declarationDraft,declarationSchemaText} from './oaif7-declaration-catalog.mjs';

type Family={key:string;title:string;format:string;required:readonly string[]};
type Field={name:string;required:boolean;kind:string|string[]};
const families:readonly Family[]=declarationFamilies;
function save(name:string,text:string){
  const url=URL.createObjectURL(new Blob([text],{type:'application/json'}));
  const link=document.createElement('a');link.href=url;link.download=name;link.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}
export function OAIF7DeclarationPanel(){
  const [selected,setSelected]=useState(families[0].key),[drafts,setDrafts]=useState<Record<string,string>>({});
  const [showSchema,setShowSchema]=useState(false);
  const family=families.find(item=>item.key===selected)!;
  const fields:Field[]=declarationFields(selected);
  const draft=drafts[selected]??declarationDraft(selected);
  function setDraft(text:string){setDrafts(old=>({...old,[selected]:text}));}
  function choose(key:string){setSelected(key);setShowSchema(false);}
  return <section className="panel" aria-label="OAIF 7 declaration authoring">
    <h2>OAIF {declarationRelease} — declaration authoring</h2>
    <p className="note">The catalog and format tokens come from the frozen OAIF 7 schemas. The editable scaffold is incomplete and is not an admitted document. Export drafts before leaving this workspace.</p>
    <label>Document family<select value={selected} onChange={e=>choose(e.target.value)}>{families.map(f=><option key={f.key} value={f.key}>{f.title}</option>)}</select></label>
    <p><code>{family.format}</code></p>
    <div style={{overflowX:'auto'}}><table><thead><tr><th>Property</th><th>Kind</th><th>Required</th></tr></thead><tbody>{fields.map(field=><tr key={field.name}><td>{field.name}</td><td>{String(field.kind)}</td><td>{field.required?'Yes':'No'}</td></tr>)}</tbody></table></div>
    <label>Local JSON draft<textarea rows={12} value={draft} onChange={e=>setDraft(e.target.value)}/></label>
    <div className="panel-actions"><button onClick={()=>setDraft(declarationDraft(selected))}>Reset draft</button><button disabled={!draft.trim()} onClick={()=>save(`oaif7-${selected}.draft.json`,draft)}>Export unvalidated draft</button><button onClick={()=>setShowSchema(!showSchema)} aria-expanded={showSchema}>{showSchema?'Hide':'Show'} frozen schema</button><button onClick={()=>save(`${selected}.schema.json`,declarationSchemaText(selected))}>Export frozen schema</button></div>
    {showSchema&&<pre className="wrap-pre">{declarationSchemaText(selected)}</pre>}
  </section>;
}
