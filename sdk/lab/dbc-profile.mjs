/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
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
      // DBC byte-order flag (m[4], from `start|length@order sign`): per the
      // Vector/CANdb++ text convention @0 = Motorola (big-endian) and
      // @1 = Intel (little-endian). This bounded profile is little-endian only:
      // it admits @1 (labelled byteOrder:"intel" below) and refuses @0. Do NOT
      // invert the flag (matches ZARC studio_provider_inputs.py and the C codec).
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

// Selected AUTOSAR ARXML interoperability: a strict, bounded subset reader for
// default-namespace r4.0 CAN metadata (I-SIGNAL, I-SIGNAL-I-PDU, CAN-FRAME and
// CAN-FRAME-TRIGGERING). One element per line; comments, DOCTYPE/ENTITY,
// prefixed namespaces, self-closing tags and MSB-first packing are unsupported.
// Every element that is not extracted is counted in ignoredElementCount and is
// never interpreted. No schema conformance, physical semantics or bus behaviour
// is claimed; references must resolve inside the admitted subset.
export function parseArxmlProfile(text){
  const fail=(n,why)=>{throw new TypeError(`ARXML line ${n}: ${why}`);};
  if(typeof text!=="string"||text.length>262144||/[^\x09\x0a\x0d\x20-\x7e]/.test(text))fail(0,"expected bounded ASCII text");
  const lines=text.replace(/\r\n/g,"\n").split("\n");
  if(lines.length>4096||lines.some(x=>x.length>1024||x.includes("\r")))fail(0,"line budget or invalid newline");
  const ELEMENT="[A-Za-z][A-Za-z0-9-]*";
  const reOpen=new RegExp(`^<(${ELEMENT})([^>]*)>$`);
  const reClose=new RegExp(`^<\\/(${ELEMENT})>$`);
  const rePair=new RegExp(`^<(${ELEMENT})([^>]*)>([\\s\\S]*)<\\/\\1>$`);
  const reUint=/^(?:0|[1-9][0-9]*)$/;
  const reIdent=/^(?:0|[1-9][0-9]*|0[xX][0-9a-fA-F]+)$/;
  const reName=/^[A-Za-z_][A-Za-z0-9_.-]{0,63}$/;
  const rePath=/^\/[A-Za-z0-9_][A-Za-z0-9_.\/-]*$/;
  const NS="http://autosar.org/schema/r4.0";
  const decode=v=>{
    if(/&(?!amp;|lt;|gt;|quot;|apos;)/.test(v))fail(0,"unsupported entity reference");
    return v.replace(/&(amp|lt|gt|quot;|apos);/g,(_,e)=>({amp:"&",lt:"<",gt:">",quot:'"',apos:"'"}[e]));
  };
  const attrs=(s,n)=>{
    const out=[],re=/([A-Za-z_:][A-Za-z0-9_.:-]*)="([^"<]*)"/g;
    let pos=0,m;
    while((m=re.exec(s))!==null){
      if(s.slice(pos,m.index).trim()!=="")fail(n,"malformed attribute list");
      out.push([m[1],decode(m[2])]);pos=re.lastIndex;
    }
    if(s.slice(pos).trim()!=="")fail(n,"malformed attribute list");
    return out;
  };
  const KINDS={"I-SIGNAL":512,"I-SIGNAL-I-PDU":128,"CAN-FRAME":128,"CAN-FRAME-TRIGGERING":128};
  const CONTAINERS={"I-SIGNAL":new Set(["NETWORK-REPRESENTATION-PROPS","SW-DATA-DEF-PROPS-VARIANTS","SW-DATA-DEF-PROPS-CONDITIONAL"]),"I-SIGNAL-I-PDU":new Set(["I-SIGNAL-TO-PDU-MAPPINGS"]),"CAN-FRAME":new Set(["PDU-TO-FRAME-MAPPINGS"]),"CAN-FRAME-TRIGGERING":new Set()};
  const MAPPING={"I-SIGNAL-I-PDU":"I-SIGNAL-TO-I-PDU-MAPPING","CAN-FRAME":"PDU-TO-FRAME-MAPPING"};
  const FIELDS={"I-SIGNAL":new Set(["SHORT-NAME","LENGTH","BASE-TYPE-REF"]),"I-SIGNAL-I-PDU":new Set(["SHORT-NAME","LENGTH"]),"CAN-FRAME":new Set(["SHORT-NAME","FRAME-LENGTH"]),"CAN-FRAME-TRIGGERING":new Set(["SHORT-NAME","FRAME-REF","CAN-ADDRESSING-MODE","IDENTIFIER"])};
  const MAP_FIELDS={"I-SIGNAL-TO-I-PDU-MAPPING":new Set(["SHORT-NAME","I-SIGNAL-REF","PACKING-BYTE-ORDER","START-POSITION","TRANSFER-PROPERTY"]),"PDU-TO-FRAME-MAPPING":new Set(["SHORT-NAME","PACKING-BYTE-ORDER","PDU-REF","START-POSITION"])};
  const REF_DEST={"BASE-TYPE-REF":["SW-BASE-TYPE"],"FRAME-REF":["CAN-FRAME"],"I-SIGNAL-REF":["I-SIGNAL"],"PDU-REF":["I-SIGNAL-I-PDU","N-PDU","SECURED-I-PDU"]};
  const signals=new Map(),pdus=new Map(),frames=new Map(),triggerings=new Map();
  const stores={"I-SIGNAL":signals,"I-SIGNAL-I-PDU":pdus,"CAN-FRAME":frames,"CAN-FRAME-TRIGGERING":triggerings};
  const parseUint=(value,n)=>{if(!reUint.test(value))fail(n,"expected non-negative integer");return Number(value);};
  const parsePath=(value,n)=>{if(!rePath.test(value))fail(n,"expected absolute reference path");return value;};
  const requireDest=(name,list,n)=>{
    if(list.length!==1||list[0][0]!=="DEST"||!REF_DEST[name].includes(list[0][1]))fail(n,name+" has a missing or unsupported DEST attribute");
    return list[0][1];
  };
  let ignored=0,rootSeen=false,rootClosed=false,declared=false;
  const stack=[];
  let cap=null;
  const setField=(target,name,value,n)=>{
    if(Object.hasOwn(target,name))fail(n,"duplicate "+name);
    target[name]=value;
  };
  const finalize=()=>{
    const n=0,kind=cap.kind,f=cap.fields;
    const name=f["SHORT-NAME"];
    if(typeof name!=="string"||!reName.test(name))fail(n,"missing or invalid tracked SHORT-NAME");
    if(stores[kind].size>=KINDS[kind])fail(n,"tracked element capacity exceeded");
    if(stores[kind].has(name))fail(n,"duplicate tracked element name");
    const rec={name};
    if(kind==="I-SIGNAL"){
      rec.lengthBits=parseUint(f.LENGTH??"",n);
      if(rec.lengthBits<1||rec.lengthBits>64)fail(n,"I-SIGNAL length outside 1..64 bits");
      rec.baseTypeRef=f["BASE-TYPE-REF"]??null;
    }else if(kind==="I-SIGNAL-I-PDU"){
      rec.lengthBytes=parseUint(f.LENGTH??"",n);
      if(rec.lengthBytes<1||rec.lengthBytes>64)fail(n,"I-PDU length outside 1..64 bytes");
      if(cap.mappings.length>64)fail(n,"too many signal mappings");
      rec.mappings=cap.mappings.map(m=>{
        if(m["PACKING-BYTE-ORDER"]==="MOST-SIGNIFICANT-BYTE-FIRST")fail(n,"MSB-first packing is unsupported; only MOST-SIGNIFICANT-BYTE-LAST is admitted");
        if(!["PENDING","TRIGGERED"].includes(m["TRANSFER-PROPERTY"]??""))fail(n,"unsupported transfer property");
        return {name:typeof m["SHORT-NAME"]==="string"?m["SHORT-NAME"]:null,signalName:null,signalPath:parsePath(m["I-SIGNAL-REF"]??"",n),packing:m["PACKING-BYTE-ORDER"],startPositionBit:parseUint(m["START-POSITION"]??"",n),transferProperty:m["TRANSFER-PROPERTY"]};
      });
    }else if(kind==="CAN-FRAME"){
      rec.lengthBytes=parseUint(f["FRAME-LENGTH"]??"",n);
      if(rec.lengthBytes<1||rec.lengthBytes>64)fail(n,"frame length outside 1..64 bytes");
      if(cap.mappings.length>64)fail(n,"too many PDU mappings");
      rec.mappings=cap.mappings.map(m=>{
        if(m["PACKING-BYTE-ORDER"]==="MOST-SIGNIFICANT-BYTE-FIRST")fail(n,"MSB-first packing is unsupported; only MOST-SIGNIFICANT-BYTE-LAST is admitted");
        return {name:typeof m["SHORT-NAME"]==="string"?m["SHORT-NAME"]:null,packing:m["PACKING-BYTE-ORDER"],startPositionBit:parseUint(m["START-POSITION"]??"",n),pduDest:m["PDU-REF-DEST"],pduPath:parsePath(m["PDU-REF"]??"",n),pduName:null,extracted:false};
      });
    }else{
      rec.framePath=parsePath(f["FRAME-REF"]??"",n);
      if(!["STANDARD","EXTENDED"].includes(f["CAN-ADDRESSING-MODE"]??""))fail(n,"unsupported CAN addressing mode");
      rec.addressingMode=f["CAN-ADDRESSING-MODE"];
      if(!reIdent.test(f.IDENTIFIER??""))fail(n,"expected decimal or 0x-prefixed identifier");
      rec.identifier=Number(f.IDENTIFIER);
    }
    stores[kind].set(rec.name,rec);
    cap=null;
  };
  for(let i=0;i<lines.length;i++){
    const n=i+1,line=lines[i].trim();
    if(!line)continue;
    if(rootClosed)fail(n,"content after the root element");
    if(line.startsWith("<?")){
      if(declared||stack.length)fail(n,"XML declaration must appear once, before the root element");
      if(!/^<\?xml\b[^?]*\?>$/.test(line))fail(n,"malformed XML declaration");
      declared=true;continue;
    }
    if(line.includes("<!")||line.includes("-->"))fail(n,"comments and markup declarations are unsupported");
    if(line.endsWith("/>"))fail(n,"self-closing tags are unsupported");
    const closing=reClose.exec(line);
    if(closing){
      const name=closing[1];
      if(stack.at(-1)!==name)fail(n,"unbalanced closing tag");
      stack.pop();
      if(name==="AUTOSAR"){rootClosed=true;continue;}
      if(!cap)continue;
      const entry=cap.context.pop();
      if(entry.role==="tracked")finalize();
      else if(entry.role==="mapping")cap.mappings.push(entry.fields);
      continue;
    }
    if(!rootSeen){
      const open=reOpen.exec(line);
      if(!open||open[1]!=="AUTOSAR")fail(n,"expected the AUTOSAR root element");
      const list=attrs(open[2],n);
      const ns=list.filter(a=>a[0]==="xmlns");
      if(ns.length!==1||ns[0][1]!==NS)fail(n,"only the default AUTOSAR r4.0 namespace is supported");
      if(list.some(a=>a[0]!=="xmlns"&&!/^xmlns:[A-Za-z0-9_-]+$/.test(a[0])&&a[0]!=="xsi:schemaLocation"))fail(n,"unsupported root attribute");
      rootSeen=true;stack.push("AUTOSAR");continue;
    }
    const pair=rePair.exec(line);
    if(pair){
      const [,name,attrText,body]=pair;
      if(body.includes("<"))fail(n,"element text contains markup");
      const value=decode(body.trim());
      const list=attrs(attrText,n);
      if(!cap){
        if(Object.hasOwn(KINDS,name))fail(n,"tracked elements must open on their own line");
        ignored++;continue;
      }
      const top=cap.context.at(-1);
      if(top.role==="mapping"){
        if(!MAP_FIELDS[top.name].has(name)){ignored++;continue;}
        if(name.endsWith("-REF")){
          const dest=requireDest(name,list,n);
          setField(top.fields,name,parsePath(value,n),n);
          setField(top.fields,name+"-DEST",dest,n);
        }
        else setField(top.fields,name,value,n);
        continue;
      }
      if(top.role==="ignored"||!FIELDS[cap.kind].has(name)){ignored++;continue;}
      if(name.endsWith("-REF")){requireDest(name,list,n);setField(cap.fields,name,parsePath(value,n),n);continue;}
      setField(cap.fields,name,value,n);
      continue;
    }
    const open=reOpen.exec(line);
    if(open){
      const name=open[1];
      attrs(open[2],n);
      if(Object.hasOwn(KINDS,name)){
        if(cap)fail(n,"tracked element nested inside another tracked element");
        cap={kind:name,fields:{},mappings:[],context:[{role:"tracked",name}]};
        stack.push(name);continue;
      }
      if(!cap){ignored++;stack.push(name);continue;}
      const top=cap.context.at(-1);
      if(name===MAPPING[cap.kind]&&top.role==="container"&&!cap.context.some(e=>e.role==="mapping")){
        cap.context.push({role:"mapping",name,fields:{}});stack.push(name);continue;
      }
      if(CONTAINERS[cap.kind].has(name)&&(top.role==="tracked"||top.role==="container")){
        cap.context.push({role:"container",name});stack.push(name);continue;
      }
      cap.context.push({role:"ignored",name});ignored++;stack.push(name);continue;
    }
    fail(n,"unsupported ARXML line");
  }
  if(!rootSeen||!rootClosed||stack.length||cap)fail(lines.length,"unbalanced or incomplete ARXML document");
  if(!signals.size||!pdus.size||!frames.size||!triggerings.size)fail(lines.length,"incomplete ARXML profile");
  // Reference resolution and bit-layout bounds over the admitted subset only.
  const lastSegment=path=>path.slice(path.lastIndexOf("/")+1);
  for(const p of pdus.values()){
    const occupied=new Set();
    for(const mp of p.mappings){
      const signal=signals.get(lastSegment(mp.signalPath));
      if(!signal)fail(0,"unresolved I-SIGNAL reference: "+mp.signalPath);
      mp.signalName=signal.name;
      if(mp.startPositionBit+signal.lengthBits>p.lengthBytes*8)fail(0,"signal mapping exceeds the I-PDU length: "+p.name);
      for(let b=mp.startPositionBit;b<mp.startPositionBit+signal.lengthBits;b++){
        if(occupied.has(b))fail(0,"overlapping signal mappings in "+p.name);
        occupied.add(b);
      }
    }
  }
  for(const f of frames.values()){
    const occupied=new Set();
    for(const mp of f.mappings){
      if(mp.pduDest!=="I-SIGNAL-I-PDU")continue;
      const p=pdus.get(lastSegment(mp.pduPath));
      if(!p)fail(0,"unresolved PDU reference: "+mp.pduPath);
      mp.pduName=p.name;mp.extracted=true;
      if(mp.startPositionBit+p.lengthBytes*8>f.lengthBytes*8)fail(0,"PDU mapping exceeds the frame length: "+f.name);
      for(let b=mp.startPositionBit;b<mp.startPositionBit+p.lengthBytes*8;b++){
        if(occupied.has(b))fail(0,"overlapping PDU mappings in "+f.name);
        occupied.add(b);
      }
    }
  }
  const seenIds=new Set();
  for(const t of triggerings.values()){
    if(!frames.has(lastSegment(t.framePath)))fail(0,"unresolved frame reference: "+t.framePath);
    t.frameName=lastSegment(t.framePath);
    const limit=t.addressingMode==="STANDARD"?0x7ff:0x1fffffff;
    if(t.identifier>limit)fail(0,"identifier outside the "+t.addressingMode+" CAN range");
    const id=t.addressingMode+":"+t.identifier;
    if(seenIds.has(id))fail(0,"duplicate CAN identifier");
    seenIds.add(id);
  }
  return {profile:"zarc-studio.arxml-can-profile/1",rootNamespace:NS,
    signals:[...signals.values()],pdus:[...pdus.values()],frames:[...frames.values()],triggerings:[...triggerings.values()],
    ignoredElementCount:ignored,
    interpretation:"strict declared AUTOSAR r4.0 default-namespace CAN subset; ignored elements are counted, never interpreted; no schema conformance or physical semantics claimed",
    limitations:["one element per line; comments, DOCTYPE, prefixed namespaces and self-closing tags are unsupported","MSB-first packing and transfer properties beyond PENDING/TRIGGERED are unsupported","N-PDU and SECURED-I-PDU references are recorded but not extracted","ignored elements are not validated"]};
}

// ---------------------------------------------------------------------------
// Bounded ARXML writer (closure wave W7; mission §29, item S29-03).
// Emits exactly the declared AUTOSAR r4.0 default-namespace CAN subset that
// parseArxmlProfile admits above, so parse(export(parse(document))) is stable.
// This is a bounded writer for the supported CAN subset only — never full
// ARXML: no schema conformance, no elements outside the tracked subset are
// invented, and any profile the parser itself would refuse is refused here.
// ---------------------------------------------------------------------------
export function exportArxmlProfile(profile){
  const fail=why=>{throw new TypeError(`ARXML write: ${why}`);};
  const NS="http://autosar.org/schema/r4.0";
  const RE_NAME=/^[A-Za-z_][A-Za-z0-9_.-]{0,63}$/;
  const RE_PATH=/^\/[A-Za-z0-9_][A-Za-z0-9_.\/-]*$/;
  if(!profile||typeof profile!=="object"||Array.isArray(profile))fail("expected a parsed ARXML profile object");
  if(profile.profile!=="zarc-studio.arxml-can-profile/1")fail("expected a zarc-studio.arxml-can-profile/1 profile");
  if(profile.rootNamespace!==NS)fail("expected the declared AUTOSAR r4.0 default namespace");
  const{signals,pdus,frames,triggerings}=profile;
  if(!Array.isArray(signals)||!signals.length||signals.length>512)fail("signals must be a non-empty array within the parser budget");
  if(!Array.isArray(pdus)||!pdus.length||pdus.length>128)fail("pdus must be a non-empty array within the parser budget");
  if(!Array.isArray(frames)||!frames.length||frames.length>128)fail("frames must be a non-empty array within the parser budget");
  if(!Array.isArray(triggerings)||!triggerings.length||triggerings.length>128)fail("triggerings must be a non-empty array within the parser budget");
  const name=v=>{if(typeof v!=="string"||!RE_NAME.test(v))fail(`invalid SHORT-NAME ${String(v)}`);return v;};
  const path=v=>{if(typeof v!=="string"||!RE_PATH.test(v))fail(`invalid reference path ${String(v)}`);return v;};
  const uint=(v,label)=>{if(!Number.isSafeInteger(v)||v<0)fail(`expected a non-negative integer ${label}`);return String(v);};
  const text=v=>{if(typeof v!=="string"||/[^\x20-\x7e]/.test(v)||v.includes("<")||v.includes("&"))fail("text contains unsupported characters");return v;};
  const packing=v=>{if(v==null)return null;if(v!=="MOST-SIGNIFICANT-BYTE-LAST")fail("only MOST-SIGNIFICANT-BYTE-LAST packing is written");return v;};
  const transfer=v=>{if(v==null)return null;if(!["PENDING","TRIGGERED"].includes(v))fail("unsupported transfer property");return v;};
  const lines=[];
  const push=line=>{if(lines.length>=4096)fail("line budget exceeded");lines.push(line);};
  const open=indent=>line=>push(`${" ".repeat(indent)}${line}`);
  push('<?xml version="1.0" encoding="UTF-8"?>');
  push(`<AUTOSAR xmlns="${NS}">`);
  push(" <AR-PACKAGES>");
  const packageBlock=(indent,shortName,elements)=>{
    const at=open(indent);
    at("<AR-PACKAGE>");
    at(`  <SHORT-NAME>${text(shortName)}</SHORT-NAME>`);
    at("  <ELEMENTS>");
    elements(at);
    at("  </ELEMENTS>");
    at("</AR-PACKAGE>");
  };
  // I-SIGNAL package.
  packageBlock(1,"Signals",at=>{
    for(const signal of signals){
      at("   <I-SIGNAL>");
      at(`    <SHORT-NAME>${name(signal.name)}</SHORT-NAME>`);
      if(signal.lengthBits>=1&&signal.lengthBits<=64)at(`    <LENGTH>${uint(signal.lengthBits,"signal length")}</LENGTH>`);
      else fail(`I-SIGNAL ${signal.name} length outside 1..64 bits`);
      if(signal.baseTypeRef!=null){
        at("    <NETWORK-REPRESENTATION-PROPS>");
        at("     <SW-DATA-DEF-PROPS-VARIANTS>");
        at("      <SW-DATA-DEF-PROPS-CONDITIONAL>");
        at(`       <BASE-TYPE-REF DEST="SW-BASE-TYPE">${path(signal.baseTypeRef)}</BASE-TYPE-REF>`);
        at("      </SW-DATA-DEF-PROPS-CONDITIONAL>");
        at("     </SW-DATA-DEF-PROPS-VARIANTS>");
        at("    </NETWORK-REPRESENTATION-PROPS>");
      }
      at("   </I-SIGNAL>");
    }
  });
  // I-SIGNAL-I-PDU package.
  packageBlock(1,"PDUs",at=>{
    for(const pdu of pdus){
      at("   <I-SIGNAL-I-PDU>");
      at(`    <SHORT-NAME>${name(pdu.name)}</SHORT-NAME>`);
      if(pdu.lengthBytes>=1&&pdu.lengthBytes<=64)at(`    <LENGTH>${uint(pdu.lengthBytes,"pdu length")}</LENGTH>`);
      else fail(`I-SIGNAL-I-PDU ${pdu.name} length outside 1..64 bytes`);
      const mappings=Array.isArray(pdu.mappings)?pdu.mappings:[];
      if(mappings.length>64)fail(`I-SIGNAL-I-PDU ${pdu.name} has too many mappings`);
      if(mappings.length){
        at("    <I-SIGNAL-TO-PDU-MAPPINGS>");
        for(const mapping of mappings){
          at("     <I-SIGNAL-TO-I-PDU-MAPPING>");
          if(mapping.name!=null)at(`      <SHORT-NAME>${name(mapping.name)}</SHORT-NAME>`);
          at(`      <I-SIGNAL-REF DEST="I-SIGNAL">${path(mapping.signalPath)}</I-SIGNAL-REF>`);
          const order=packing(mapping.packing);
          if(order!=null)at(`      <PACKING-BYTE-ORDER>${order}</PACKING-BYTE-ORDER>`);
          at(`      <START-POSITION>${uint(mapping.startPositionBit,"start position")}</START-POSITION>`);
          const property=transfer(mapping.transferProperty);
          if(property!=null)at(`      <TRANSFER-PROPERTY>${property}</TRANSFER-PROPERTY>`);
          at("     </I-SIGNAL-TO-I-PDU-MAPPING>");
        }
        at("    </I-SIGNAL-TO-PDU-MAPPINGS>");
      }
      at("   </I-SIGNAL-I-PDU>");
    }
  });
  // CAN-FRAME package.
  packageBlock(1,"Frames",at=>{
    for(const frame of frames){
      at("   <CAN-FRAME>");
      at(`    <SHORT-NAME>${name(frame.name)}</SHORT-NAME>`);
      if(frame.lengthBytes>=1&&frame.lengthBytes<=64)at(`    <FRAME-LENGTH>${uint(frame.lengthBytes,"frame length")}</FRAME-LENGTH>`);
      else fail(`CAN-FRAME ${frame.name} length outside 1..64 bytes`);
      const mappings=Array.isArray(frame.mappings)?frame.mappings:[];
      if(mappings.length>64)fail(`CAN-FRAME ${frame.name} has too many mappings`);
      if(mappings.length){
        at("    <PDU-TO-FRAME-MAPPINGS>");
        for(const mapping of mappings){
          at("     <PDU-TO-FRAME-MAPPING>");
          if(mapping.name!=null)at(`      <SHORT-NAME>${name(mapping.name)}</SHORT-NAME>`);
          const order=packing(mapping.packing);
          if(order!=null)at(`      <PACKING-BYTE-ORDER>${order}</PACKING-BYTE-ORDER>`);
          const dest=mapping.pduDest??"I-SIGNAL-I-PDU";
          if(!["I-SIGNAL-I-PDU","N-PDU","SECURED-I-PDU"].includes(dest))fail("unsupported PDU-REF DEST");
          at(`      <PDU-REF DEST="${dest}">${path(mapping.pduPath)}</PDU-REF>`);
          at(`      <START-POSITION>${uint(mapping.startPositionBit,"start position")}</START-POSITION>`);
          at("     </PDU-TO-FRAME-MAPPING>");
        }
        at("    </PDU-TO-FRAME-MAPPINGS>");
      }
      at("   </CAN-FRAME>");
    }
  });
  // CAN-FRAME-TRIGGERING package.
  packageBlock(1,"FrameTriggerings",at=>{
    for(const triggering of triggerings){
      at("   <CAN-FRAME-TRIGGERING>");
      at(`    <SHORT-NAME>${name(triggering.name)}</SHORT-NAME>`);
      at(`    <FRAME-REF DEST="CAN-FRAME">${path(triggering.framePath)}</FRAME-REF>`);
      if(!["STANDARD","EXTENDED"].includes(triggering.addressingMode??""))fail("unsupported CAN addressing mode");
      at(`    <CAN-ADDRESSING-MODE>${triggering.addressingMode}</CAN-ADDRESSING-MODE>`);
      if(!Number.isSafeInteger(triggering.identifier)||triggering.identifier<0)fail("invalid CAN identifier");
      const limit=triggering.addressingMode==="STANDARD"?0x7ff:0x1fffffff;
      if(triggering.identifier>limit)fail("CAN identifier outside the declared range");
      at(`    <IDENTIFIER>0x${triggering.identifier.toString(16).toUpperCase()}</IDENTIFIER>`);
      at("   </CAN-FRAME-TRIGGERING>");
    }
  });
  push(" </AR-PACKAGES>");
  push("</AUTOSAR>");
  return lines.join("\n")+"\n";
}