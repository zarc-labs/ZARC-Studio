/* SPDX-License-Identifier: MIT */
// Bounded offline candidate profiles. No bus access, payload decoding, or inferred semantics.
export function parseDbcProfile(text){
  const fail=(n,why)=>{throw new TypeError(`DBC line ${n}: ${why}`);};
  if(typeof text!=="string"||text.length>262144||/[^\x09\x0a\x0d\x20-\x7e]/.test(text))fail(0,"expected bounded ASCII text");
  const lines=text.replace(/\r\n/g,"\n").split("\n");
  if(lines.length>4096||lines.some(x=>x.length>1024||x.includes("\r")))fail(0,"line budget or invalid newline");
  const ident="[A-Za-z_][A-Za-z0-9_]{0,63}";
  const num="[+-]?(?:[0-9]+(?:\\.[0-9]*)?|\\.[0-9]+)(?:[eE][+-]?[0-9]+)?";
  const reMessage=new RegExp(`^BO_\\s+([0-9]{1,10})\\s+(${ident})\\s*:\\s*([0-9]{1,2})\\s+(${ident})$`);
  const reSignal=new RegExp(`^SG_\\s+(${ident})\\s*:\\s*([0-9]{1,2})\\|([0-9]{1,2})@([01])([+-])\\s+\\((${num}),\\s*(${num})\\)\\s+\\[(${num})\\|(${num})\\]\\s+"([^"\\\\]{0,64})"\\s+(${ident}(?:\\s*,\\s*${ident})*)$`);
  const out={profile:"zarc-studio.dbc-classic-le/1",version:"",nodes:[],messages:[]};
  const ids=new Set(), names=new Set();let phase=0, message=null, used=null,total=0;
  for(let i=0;i<lines.length;i++){
    const n=i+1, line=lines[i].trim();if(!line)continue;
    if(phase===0){
      const m=/^VERSION\s+"([^"\\]{0,64})"$/.exec(line);if(!m)fail(n,"expected VERSION header");
      out.version=m[1];phase++;continue;
    }
    if(phase===1){if(!/^NS_\s*:\s*$/.test(line))fail(n,"only empty NS_ header supported");phase++;continue;}
    if(phase===2){if(!/^BS_\s*:\s*$/.test(line))fail(n,"only empty BS_ header supported");phase++;continue;}
    if(phase===3){
      const m=/^BU_\s*:\s*(.*)$/.exec(line);if(!m)fail(n,"expected BU_ header");
      out.nodes=m[1]?m[1].split(/\s+/):[];
      if(out.nodes.length>128||new Set(out.nodes).size!==out.nodes.length||out.nodes.some(x=>!new RegExp(`^${ident}$`).test(x)))fail(n,"invalid or duplicate node");
      phase++;continue;
    }
    const nodeOk=x=>x==="Vector__XXX"||out.nodes.includes(x);
    let m=reMessage.exec(line);
    if(m){
      if(message&&!message.signals.length)fail(n,"message without signals");
      const id=Number(m[1]),dlc=Number(m[3]);
      if(id>2047||dlc<1||dlc>8||ids.has(id)||names.has(m[2])||!nodeOk(m[4])||out.messages.length>=128)fail(n,"unsupported or duplicate message, sender or size");
      message={id,name:m[2],dlc,sender:m[4],signals:[]};out.messages.push(message);ids.add(id);names.add(m[2]);used=new Set();continue;
    }
    m=reSignal.exec(line);
    if(m){
      if(!message)fail(n,"signal before message");
      const start=Number(m[2]),length=Number(m[3]),factor=Number(m[6]),offset=Number(m[7]),min=Number(m[8]),max=Number(m[9]);
      const receivers=m[11].split(/\s*,\s*/);
      if(m[4]!=="1")fail(n,"Motorola byte order unsupported");
      if(length<1||start+length>message.dlc*8||!Number.isFinite(factor)||factor===0||![offset,min,max].every(Number.isFinite)||min>max||receivers.length>128||new Set(receivers).size!==receivers.length||receivers.some(x=>!nodeOk(x))||message.signals.some(x=>x.name===m[1])||++total>512)fail(n,"invalid signal, bounds, receiver or capacity");
      for(let bit=start;bit<start+length;bit++){if(used.has(bit))fail(n,"overlapping signal");used.add(bit);}
      const norm=x=>Object.is(x,-0)?0:x;
      message.signals.push({name:m[1],start,length,byteOrder:"intel",signed:m[5]==="-",factor:norm(factor),offset:norm(offset),min:norm(min),max:norm(max),unit:m[10],receivers});continue;
    }
    fail(n,"unsupported DBC record (multiplexing, attributes, comments, value tables and extensions are not admitted)");
  }
  if(phase!==4||!out.messages.length||!message.signals.length)fail(lines.length,"incomplete profile");
  return out;
}

export function exportDbcProfile(model){
  if(!model||model.profile!=="zarc-studio.dbc-classic-le/1"||!Array.isArray(model.nodes)||!Array.isArray(model.messages)||model.messages.length>128)throw new TypeError("Invalid DBC model");
  const lines=[`VERSION "${model.version}"`,"NS_ :","BS_:","BU_: "+model.nodes.join(" ")];
  for(const m of model.messages){
    if(!Array.isArray(m.signals)||m.signals.length>512)throw new TypeError("Invalid DBC signals");
    lines.push(`BO_ ${m.id} ${m.name}: ${m.dlc} ${m.sender}`);
    for(const s of m.signals)lines.push(` SG_ ${s.name} : ${s.start}|${s.length}@1${s.signed?"-":"+"} (${s.factor},${s.offset}) [${s.min}|${s.max}] "${s.unit}" ${s.receivers.join(",")}`);
  }
  const text=lines.join("\n")+"\n", checked=parseDbcProfile(text);
  // Accept the exact normalized AST returned by import; never discard unknown fields.
  if(JSON.stringify(checked)!==JSON.stringify(model))throw new TypeError("Model not canonical or contains unsupported fields");
  return text;
}

export function validateSemanticMapping(input){
  const fail=why=>{throw new TypeError(`Semantic mapping: ${why}`);};
  const fields=(v,ks)=>v&&typeof v==="object"&&!Array.isArray(v)&&Object.getPrototypeOf(v)===Object.prototype&&Object.keys(v).length===ks.length&&ks.every(k=>Object.hasOwn(v,k));
  const word=(v,n)=>typeof v==="string"&&v.length>0&&v.length<=n&&!/[\x00-\x1f\x7f]/.test(v);
  const path=v=>word(v,256)&&/^Vehicle(?:\.[A-Za-z][A-Za-z0-9_]*)+$/.test(v);
  const types=new Set(["number","integer","boolean","string"]);
  if(!fields(input,["schema","catalogueRevision","catalogueSha256","source","target","mappings"])||input.schema!=="zarc-studio.semantic-mapping/1"||!word(input.catalogueRevision,96)||typeof input.catalogueSha256!=="string"||!/^[a-f0-9]{64}$/.test(input.catalogueSha256))fail("explicit catalogue revision and digest required");
  if(![input.source,input.target,input.mappings].every(x=>Array.isArray(x)&&x.length<=512))fail("invalid catalogue or mapping budget");
  const source=new Map(),target=new Map(),seenSource=new Set(),seenTarget=new Set();
  for(const s of input.source){
    if(!fields(s,["id","type","unit"])||!word(s.id,256)||!types.has(s.type)||!word(s.unit,64)||source.has(s.id))fail("invalid or duplicate source definition");
    source.set(s.id,s);
  }
  for(const t of input.target){
    if(!fields(t,["path","type","unit"])||!path(t.path)||!types.has(t.type)||!word(t.unit,64)||target.has(t.path))fail("invalid or duplicate target definition");
    target.set(t.path,t);
  }
  for(const m of input.mappings){
    if(!fields(m,["sourceId","targetPath"])||!source.has(m.sourceId)||!target.has(m.targetPath)||seenSource.has(m.sourceId)||seenTarget.has(m.targetPath))fail("unknown or duplicate mapping endpoint");
    const s=source.get(m.sourceId),t=target.get(m.targetPath);
    if(s.type!==t.type||s.unit!==t.unit)fail("type/unit mismatch; implicit conversion forbidden");
    seenSource.add(m.sourceId);seenTarget.add(m.targetPath);
  }
  return {schema:input.schema,catalogueRevision:input.catalogueRevision,catalogueSha256:input.catalogueSha256,mappings:input.mappings.map(m=>({...m})),unmappedSource:[...source.keys()].filter(k=>!seenSource.has(k)),unmappedTarget:[...target.keys()].filter(k=>!seenTarget.has(k))};
}
