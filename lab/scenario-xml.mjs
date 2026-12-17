/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// Minimal original XML reader for bounded ASAM format imports. No DOM, no
// dependencies, no external entities. Supports elements, attributes, text,
// comments, processing instructions, doctype skip and CDATA sections.
// Deliberately small: it is an import aid for OpenDRIVE/OpenSCENARIO subsets,
// not a conforming XML processor (no DTD validation, no namespaces, no
// external entity resolution — those are rejected, not silently resolved).
const MAX_TEXT=8_000_000;

const ENTITIES={'&amp;':'&','&lt;':'<','&gt;':'>','&quot;':'"','&apos;':"'"};
export function decodeEntities(text){
  return text.replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z]+);/g,(match,entity)=>{
    if(Object.hasOwn(ENTITIES,match))return ENTITIES[match];
    if(entity.startsWith('#x')){const code=parseInt(entity.slice(2),16);return Number.isFinite(code)?String.fromCodePoint(code):match;}
    if(entity.startsWith('#')){const code=parseInt(entity.slice(1),10);return Number.isFinite(code)?String.fromCodePoint(code):match;}
    throw new Error(`Unknown XML entity: ${match}`);
  });
}

/** Parse an XML document into a {name, attrs, children, text} node.
 * Throws on malformed structure or external-entity constructs. */
export function parseXml(input,{maxText=MAX_TEXT}={}){
  if(typeof input!=='string')throw new Error('XML input must be a string');
  if(input.length>maxText)throw new Error('XML input exceeds the '+maxText+' character import limit');
  if(/<!ENTITY/i.test(input))throw new Error('External entity declarations are rejected');
  const rootHolder={name:'#root',attrs:{},children:[],text:''};
  const stack=[rootHolder];
  const current=()=>stack.at(-1);
  let i=0;
  while(i<input.length){
    const lt=input.indexOf('<',i);
    if(lt<0){current().text+=decodeEntities(input.slice(i));break;}
    if(lt>i)current().text+=decodeEntities(input.slice(i,lt));
    if(input.startsWith('<?',lt)){const end=input.indexOf('?>',lt);if(end<0)throw new Error('Unterminated processing instruction');i=end+2;continue;}
    if(input.startsWith('<!--',lt)){const end=input.indexOf('-->',lt);if(end<0)throw new Error('Unterminated comment');i=end+3;continue;}
    if(input.startsWith('<![CDATA[',lt)){const end=input.indexOf(']]>',lt);if(end<0)throw new Error('Unterminated CDATA section');current().text+=input.slice(lt+9,end);i=end+3;continue;}
    if(input.startsWith('<!',lt)){const end=input.indexOf('>',lt);if(end<0)throw new Error('Unterminated declaration');i=end+1;continue;}
    if(input.startsWith('</',lt)){
      const end=input.indexOf('>',lt);if(end<0)throw new Error('Unterminated end tag');
      const name=input.slice(lt+2,end).trim();
      if(stack.length===1)throw new Error('Unexpected close tag: '+name);
      if(current().name!==name)throw new Error(`Mismatched close tag: expected </${current().name}>, got </${name}>`);
      stack.pop();i=end+1;continue;
    }
    let j=lt+1;
    if(input[j]==='/')throw new Error('Empty tag name');
    let nameEnd=j;while(nameEnd<input.length&&!/[\s/>]/.test(input[nameEnd]))nameEnd++;
    const name=input.slice(j,nameEnd);
    if(!name)throw new Error('Empty tag name');
    const attrs={};
    j=nameEnd;
    let selfClosing=false;
    while(j<input.length){
      while(j<input.length&&/\s/.test(input[j]))j++;
      if(j>=input.length)throw new Error('Unterminated start tag: '+name);
      if(input[j]==='/'){selfClosing=true;j++;continue;}
      if(input[j]==='>'){j++;break;}
      let attrEnd=j;while(attrEnd<input.length&&!/[\s=/>]/.test(input[attrEnd]))attrEnd++;
      const attrName=input.slice(j,attrEnd);
      if(!attrName)throw new Error('Malformed attribute in <'+name+'>');
      j=attrEnd;while(j<input.length&&/\s/.test(input[j]))j++;
      if(input[j]!=='=')throw new Error('Attribute without value: '+attrName);
      j++;while(j<input.length&&/\s/.test(input[j]))j++;
      const quote=input[j];
      if(quote!=='"'&&quote!=="'")throw new Error('Unquoted attribute value: '+attrName);
      const valueEnd=input.indexOf(quote,j+1);
      if(valueEnd<0)throw new Error('Unterminated attribute value: '+attrName);
      if(Object.hasOwn(attrs,attrName))throw new Error('Duplicate attribute: '+name+'@'+attrName);
      attrs[attrName]=decodeEntities(input.slice(j+1,valueEnd));
      j=valueEnd+1;
    }
    const child={name,attrs,children:[],text:''};
    current().children.push(child);
    if(!selfClosing)stack.push(child);
    i=j;
  }
  if(stack.length!==1)throw new Error('Unterminated element: <'+current().name+'>');
  const root=rootHolder.children[0];
  if(!root)throw new Error('XML document has no root element');
  return root;
}

/** Depth-first element search by local name. */
export function findAll(node,name){
  const out=[];
  const visit=n=>{if(n.name===name)out.push(n);for(const child of n.children)visit(child);};
  visit(node);
  return out;
}
export function findChild(node,name){return node.children.find(child=>child.name===name)??null;}
export function attrNumber(attrs,name){
  const value=attrs[name];
  if(value===undefined)return undefined;
  const parsed=Number(value);
  return Number.isFinite(parsed)?parsed:undefined;
}