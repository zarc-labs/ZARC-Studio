/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// Offline, intentionally lossy inventory and explicitly normalized semantic catalogue profiles.
export function importSbomInventory(text){
  const fail=why=>{throw new TypeError(`SBOM inventory: ${why}`);};
  if(typeof text!=="string"||text.length>1048576)fail("input exceeds 1 MiB character budget");
  let o;try{o=JSON.parse(text);}catch{fail("invalid JSON");}
  const plain=x=>x!==null&&typeof x==="object"&&!Array.isArray(x)&&Object.getPrototypeOf(x)===Object.prototype;
  const str=(x,n=256)=>typeof x==="string"&&x.length>0&&x.length<=n&&!/[\x00-\x1f\x7f]/.test(x);
  if(!plain(o))fail("object required");
  let format,version,entries,select;
  if(o.spdxVersion==="SPDX-2.3"&&o.bomFormat===undefined){
    format="SPDX";version="2.3";
    if(!str(o.SPDXID)||!str(o.documentNamespace,2048)||!str(o.name)||!Array.isArray(o.packages))fail("missing SPDX document identity or packages");
    entries=o.packages;
    select=p=>({id:p.SPDXID,name:p.name,version:p.versionInfo??null});
  }else if(o.bomFormat==="CycloneDX"&&o.specVersion==="1.5"&&o.spdxVersion===undefined){
    format="CycloneDX";version="1.5";
    if(!Number.isSafeInteger(o.version)||o.version<1||!Array.isArray(o.components))fail("missing CycloneDX document version or components");
    entries=o.components;
    select=p=>({id:p["bom-ref"],name:p.name,version:p.version??null});
  }else fail("unsupported or ambiguous format/version");
  if(entries.length>4096)fail("component budget exceeded");
  const ids=new Set(),components=[];
  for(const p of entries){
    if(!plain(p))fail("component object required");
    if(p.components!==undefined)fail("nested component inventory unsupported");
    const c=select(p);
    if(!str(c.id)||!str(c.name)||(c.version!==null&&!str(c.version))||ids.has(c.id))fail("invalid or duplicate component identity");
    ids.add(c.id);components.push(c);
  }
  return {profile:"zarc-studio.sbom-inventory/1",format,version,components,
    completeness:"partial",omitted:["document metadata","licenses and copyright","relationships and dependencies","hashes and external references","vulnerabilities","all other source fields"],sourcePreserved:false};
}

export function importVssFlatCatalog(text){
  const fail=why=>{throw new TypeError(`VSS catalogue: ${why}`);};
  if(typeof text!=="string"||text.length>262144)fail("expected bounded JSON text");
  let o;try{o=JSON.parse(text);}catch{fail("invalid JSON");}
  const plain=x=>x!==null&&typeof x==="object"&&!Array.isArray(x)&&Object.getPrototypeOf(x)===Object.prototype;
  const exact=(x,ks)=>plain(x)&&Object.keys(x).length===ks.length&&ks.every(k=>Object.hasOwn(x,k));
  const str=(x,n)=>typeof x==="string"&&x.length>0&&x.length<=n&&!/[\x00-\x1f\x7f]/.test(x);
  if(!exact(o,["schema","revision","artifactSha256","signals"])||o.schema!=="zarc-studio.vss-flat/1"||!str(o.revision,96)||typeof o.artifactSha256!=="string"||!/^[a-f0-9]{64}$/.test(o.artifactSha256)||!Array.isArray(o.signals)||o.signals.length>512)fail("invalid explicit catalogue envelope");
  const seen=new Set(),target=[];
  const mapType={boolean:"boolean",string:"string",int8:"integer",uint8:"integer",int16:"integer",uint16:"integer",int32:"integer",uint32:"integer",float:"number",double:"number"};
  for(const s of o.signals){
    if(!exact(s,["path","datatype","unit"])||!str(s.path,256)||!/^Vehicle(?:\.[A-Za-z][A-Za-z0-9_]*)+$/.test(s.path)||seen.has(s.path)||!Object.hasOwn(mapType,s.datatype)||!str(s.unit,64))fail("unsupported or duplicate signal definition");
    seen.add(s.path);target.push({path:s.path,type:mapType[s.datatype],unit:s.unit});
  }
  return {catalogueRevision:o.revision,catalogueSha256:o.artifactSha256,target,loss:["integer width and signedness","floating-point width"],authentication:"caller-declared digest only"};
}

// Candidate component-only documents with explicit input identity and loss reporting.
export function exportComponentInventory(input,format){
 const fail=why=>{throw new TypeError("SBOM export: "+why);};
 const plain=x=>x!==null&&typeof x==="object"&&!Array.isArray(x)&&Object.getPrototypeOf(x)===Object.prototype;
 const fields=(x,keys)=>plain(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
 const str=(s,n)=>typeof s==="string"&&s.length>0&&s.length<=n&&!/[\x00-\x1f\x7f]/.test(s);
 if(!fields(input,["schema","name","documentNamespace","createdAt","creator","components"])||input.schema!=="zarc-studio.component-inventory/1"||!str(input.name,256)||!str(input.documentNamespace,512)||!/^https?:\/\/[A-Za-z0-9][A-Za-z0-9.-]*(?::[0-9]{1,5})?\/[A-Za-z0-9._~/-]+$/.test(input.documentNamespace)||!str(input.creator,256)||!/^Tool: [A-Za-z0-9][A-Za-z0-9 ._-]*$/.test(input.creator)||typeof input.createdAt!=="string"||!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(input.createdAt)||!Array.isArray(input.components)||input.components.length>512)fail("invalid explicit inventory or document identity");
 const date=new Date(input.createdAt);
 if(!Number.isFinite(date.getTime())||date.toISOString().replace(".000Z","Z")!==input.createdAt)fail("invalid creation time");
 const types=new Set(["application","framework","library","container","operating-system","device","firmware","file"]);
 const ids=new Set();
 for(const c of input.components){if(!fields(c,["id","name","version","type"])||!str(c.id,128)||!str(c.name,256)||!(c.version===null||str(c.version,128))||!types.has(c.type)||ids.has(c.id))fail("invalid or duplicate component");ids.add(c.id);}
 let document,omitted;
 if(format==="SPDX"){
  if(input.components.some(c=>!/^SPDXRef-[A-Za-z0-9.-]+$/.test(c.id)||c.id==="SPDXRef-DOCUMENT"))fail("SPDXRef package identifiers required");
  document={spdxVersion:"SPDX-2.3",dataLicense:"CC0-1.0",SPDXID:"SPDXRef-DOCUMENT",name:input.name,documentNamespace:input.documentNamespace,creationInfo:{created:input.createdAt,creators:[input.creator]},packages:input.components.map(c=>({SPDXID:c.id,name:c.name,...(c.version===null?{}:{versionInfo:c.version}),downloadLocation:"NOASSERTION",filesAnalyzed:false,licenseConcluded:"NOASSERTION",licenseDeclared:"NOASSERTION",copyrightText:"NOASSERTION"})),documentDescribes:input.components.map(c=>c.id)};
  omitted=["component type (not mapped into SPDX package purpose)"];
 }else if(format==="CycloneDX"){
  document={bomFormat:"CycloneDX",specVersion:"1.5",version:1,metadata:{timestamp:input.createdAt,tools:[{name:input.creator.slice(6)}]},components:input.components.map(c=>({type:c.type,"bom-ref":c.id,name:c.name,...(c.version===null?{}:{version:c.version})}))};
  omitted=["document name","document namespace"];
 }else fail("unsupported format");
 const text=JSON.stringify(document,null,2)+"\n";
 if(text.length>1048576)fail("output budget exceeded");
 return {format,document:text,omitted,completeness:"component-inventory-only",schemaValidated:false,unknown:["dependencies","licenses","hashes","vulnerabilities","source files"]};
}
