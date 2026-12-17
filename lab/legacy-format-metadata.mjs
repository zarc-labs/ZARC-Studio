/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// Metadata only; does not parse payloads, execute models or claim conformance.
export function inspectLegacyFormat(input,format){
 const fail=why=>{throw new TypeError(`${format}: ${why}`);};
 const result=(version,metadata)=>({profile:"zarc-studio.legacy-format-metadata/1",format,declaredVersion:version,metadata,completeness:"metadata-only",schemaValidated:false,sourcePreserved:false});
 if(format==="MDF"||format==="BLF"){
  if(!(input instanceof Uint8Array)||input.length>1048576)fail("expected bounded byte prefix");
  const ascii=(start,end)=>String.fromCharCode(...input.slice(start,end));
  if(format==="MDF"){
   if(input.length<64||ascii(0,8)!=="MDF     ")fail("invalid or truncated MDF identification block");
   const version=ascii(8,16).trim();
   if(!/^[34]\.\d{2}$/.test(version))fail("unsupported declared version");
   return result(version,{identificationBlockBytes:64});
  }
  if(input.length<16||ascii(0,4)!=="LOGG")fail("invalid or truncated BLF file header");
  const headerSize=new DataView(input.buffer,input.byteOffset,input.byteLength).getUint32(4,true);
  if(headerSize<16||headerSize>input.length)fail("invalid or truncated declared header");
  return result(null,{declaredHeaderBytes:headerSize});
 }
 if(typeof input!=="string"||input.length>262144||/[^\x09\x0a\x0d\x20-\x7e]/.test(input))fail("expected bounded ASCII text");
 const lines=input.replace(/\r\n/g,"\n").split("\n");
 if(lines.length>4096||lines.some(s=>s.length>1024||s.includes("\r")))fail("line budget or invalid newline");
 const text=lines.join("\n").trim();
 if(format==="A2L"){
  const versions=[...text.matchAll(/^\s*ASAP2_VERSION\s+([0-9]{1,3})[ \t]+([0-9]{1,3})[ \t]*$/gm)];
  if(versions.length!==1||!/^ASAP2_VERSION\b/.test(text))fail("expected exactly one leading ASAP2_VERSION declaration");
  return result(`${Number(versions[0][1])}.${Number(versions[0][2])}`,{});
 }
 if(format==="LDF"){
  const m=/^LIN_description_file\s*;\s*LIN_protocol_version\s*=\s*"([0-9]\.[0-9])"\s*;\s*LIN_language_version\s*=\s*"([0-9]\.[0-9])"\s*;\s*LIN_speed\s*=\s*([0-9]{1,2}(?:\.[0-9]{1,3})?)\s+kbps\s*;/.exec(text);
  if(!m||Number(m[3])<=0||Number(m[3])>20)fail("unsupported or missing LDF header");
  return result(m[2],{protocolVersion:m[1],speedKbps:Number(m[3])});
 }
 if(format==="ASC"){
  const header=/^date ([^\n]{1,128})\nbase (hex|dec) timestamps (absolute|relative)(?:\n|$)/.exec(text);
  if(!header)fail("missing supported ASC date/base header");
  return result(null,{dateText:header[1],numericBase:header[2],timestampMode:header[3]});
 }
 fail("unsupported format");
}

// Bounded unconditional LIN definition subset, no scheduling or traffic access.
export function parseLdfProfile(text){
 const fail=why=>{throw new TypeError("LDF profile: "+why);};
 if(typeof text!=="string"||text.length>262144||/[^\x09\x0a\x0d\x20-\x7e]/.test(text))fail("bounded ASCII required");
 const tokens=[];let pos=0;
 const token=/\s*(?:"[0-9]\.[0-9]"|0[xX][0-9a-fA-F]+|[0-9]+(?:\.[0-9]+)?|[A-Za-z_][A-Za-z0-9_]*|[{}:;,=])/y;
 while(pos<text.length){if(/^\s*$/.test(text.slice(pos)))break;token.lastIndex=pos;const match=token.exec(text);if(!match)fail("unsupported token at "+pos);tokens.push(match[0].trim());pos=token.lastIndex;if(tokens.length>24000)fail("token budget exceeded");}
 let i=0;const peek=()=>tokens[i];const take=()=>{if(i>=tokens.length)fail("unexpected end");return tokens[i++];};
 const expect=s=>{if(take()!==s)fail("expected "+s);};
 const ident=()=>{const v=take();if(!/^[A-Za-z_][A-Za-z0-9_]{0,63}$/.test(v))fail("invalid identifier");return v;};
 const int=(lo,hi)=>{const s=take();if(!/^(?:[0-9]+|0[xX][0-9a-fA-F]+)$/.test(s))fail("integer required");const n=Number(s);if(!Number.isSafeInteger(n)||n<lo||n>hi)fail("integer out of bounds");return n;};
 const number=(lo,hi)=>{const s=take();if(!/^[0-9]+(?:\.[0-9]+)?$/.test(s))fail("decimal required");const n=Number(s);if(!Number.isFinite(n)||n<lo||n>hi)fail("number out of bounds");return n;};
 const version=()=>{const s=take();if(!/^"(?:2\.0|2\.1|2\.2)"$/.test(s))fail("unsupported version");return s.slice(1,-1);};
 const nameList=()=>{const values=[ident()];while(peek()===","){take();values.push(ident());if(values.length>64)fail("node list budget");}if(new Set(values).size!==values.length)fail("duplicate node");return values;};
 expect("LIN_description_file");expect(";");expect("LIN_protocol_version");expect("=");const protocolVersion=version();expect(";");expect("LIN_language_version");expect("=");const languageVersion=version();expect(";");expect("LIN_speed");expect("=");const speedKbps=number(1,20);expect("kbps");expect(";");
 expect("Nodes");expect("{");expect("Master");expect(":");const master=ident();expect(",");const timeBaseMs=number(0.001,10000);expect("ms");expect(",");const jitterMs=number(0,10000);expect("ms");expect(";");expect("Slaves");expect(":");const slaves=nameList();expect(";");expect("}");
 if(slaves.includes(master)||jitterMs>timeBaseMs)fail("invalid master or jitter");
 const nodes=new Set([master,...slaves]),signals=[],sigMap=new Map(),frames=[],ids=new Set(),names=new Set(),usedSignals=new Set();
 expect("Signals");expect("{");
 while(peek()!=="}"){const name=ident();expect(":");const size=int(1,16);expect(",");const initial=int(0,2**size-1);expect(",");const publisher=ident();expect(",");const subscribers=nameList();expect(";");
 if(sigMap.has(name)||!nodes.has(publisher)||subscribers.some(n=>!nodes.has(n)||n===publisher)||signals.length>=512)fail("invalid or duplicate signal");const s={name,size,initial,publisher,subscribers};signals.push(s);sigMap.set(name,s);}
 expect("}");expect("Frames");expect("{");
 while(peek()!=="}"){const name=ident();expect(":");const id=int(0,59);expect(",");const publisher=ident();expect(",");const size=int(1,8);expect("{");
 if(names.has(name)||ids.has(id)||!nodes.has(publisher)||frames.length>=60)fail("invalid or duplicate frame");names.add(name);ids.add(id);const placements=[],occupied=new Set();
 while(peek()!=="}"){const signal=ident();expect(",");const offset=int(0,63);expect(";");const def=sigMap.get(signal);
 if(!def||def.publisher!==publisher||usedSignals.has(signal)||offset+def.size>size*8)fail("invalid placement or repeated signal");
 for(let bit=offset;bit<offset+def.size;bit++){if(occupied.has(bit))fail("overlapping signals");occupied.add(bit);}usedSignals.add(signal);placements.push({signal,offset});}
 expect("}");if(!placements.length)fail("empty frame");frames.push({name,id,publisher,size,placements});}
 expect("}");if(i!==tokens.length||!signals.length||!frames.length||usedSignals.size!==signals.length)fail("unsupported trailing sections or unassigned signals");
 return {profile:"zarc-studio.ldf-unconditional/1",protocolVersion,languageVersion,speedKbps,master,timeBaseMs,jitterMs,slaves,signals,frames};
}

export function exportLdfProfile(model,parse=parseLdfProfile){
 if(!model||model.profile!=="zarc-studio.ldf-unconditional/1"||!Array.isArray(model.signals)||model.signals.length>512||!Array.isArray(model.frames)||model.frames.length>60||!Array.isArray(model.slaves)||model.slaves.length>64)throw new TypeError("Invalid LDF model");
 const lines=["LIN_description_file;",`LIN_protocol_version = "${model.protocolVersion}";`,`LIN_language_version = "${model.languageVersion}";`,`LIN_speed = ${model.speedKbps} kbps;`,"Nodes {",` Master: ${model.master}, ${model.timeBaseMs} ms, ${model.jitterMs} ms;`,` Slaves: ${model.slaves.join(", ")};`,"}","Signals {"];
 for(const s of model.signals){if(!Array.isArray(s.subscribers)||s.subscribers.length>64)throw new TypeError("Invalid subscribers");lines.push(` ${s.name}: ${s.size}, ${s.initial}, ${s.publisher}, ${s.subscribers.join(", ")};`);}
 lines.push("}","Frames {");for(const f of model.frames){if(!Array.isArray(f.placements)||f.placements.length>512)throw new TypeError("Invalid placements");lines.push(` ${f.name}: ${f.id}, ${f.publisher}, ${f.size} {`);for(const p of f.placements)lines.push(`  ${p.signal}, ${p.offset};`);lines.push(" }");}
 lines.push("}");const result=lines.join("\n")+"\n";if(JSON.stringify(parse(result))!==JSON.stringify(model))throw new TypeError("LDF model not canonical or contains unsupported fields");return result;
}
