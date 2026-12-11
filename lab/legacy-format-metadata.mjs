/* SPDX-License-Identifier: MIT */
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
