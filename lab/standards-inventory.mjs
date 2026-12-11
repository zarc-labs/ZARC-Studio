/* SPDX-License-Identifier: MIT */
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
