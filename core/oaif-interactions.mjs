// SPDX-License-Identifier: Apache-2.0
// Finite engineering interaction declarations and recorded histories only.
import { OAIFValueError } from "./oaif-values.mjs";
import { admitSemanticLibrary } from "./oaif-semantics.mjs";
import { matchOaifDeclarationStructure } from "./oaif-timing.mjs";
import { admitNamedValue } from "./oaif-value-document.mjs";

const patterns=["queries","tasks","events","streams","properties","lifecycles"];
const historyKinds={taskHistories:["tasks","task"],eventSamples:["events","event"],
  streamHistories:["streams","stream"],propertySamples:["properties","property"],
  lifecycleHistories:["lifecycles","lifecycle"],queryHistories:["queries","query"]};
const fail=code=>{throw new OAIFValueError(code,"Interaction declaration refused");};
const has=(value,key)=>Object.hasOwn(value,key);
function table(items,code) {
  const result=new Map(items.map(item=>[item.id,item]));
  if (result.size!==items.length) fail(code);
  return result;
}
const subset=(a,b)=>[...a].every(value=>b.has(value));
const equalSet=(a,b)=>a.size===b.size&&subset(a,b);
function reach(start,edges) {
  const seen=new Set(start),queue=[...start];
  for (let i=0;i<queue.length;i++) for (const target of edges.get(queue[i])) {
    if (!seen.has(target)) { seen.add(target); queue.push(target); }
  }
  return seen;
}
function lifecycle(item) {
  const states=new Set(item.states),terminal=new Set(item.terminal);
  if (!states.has(item.initial)||!subset(terminal,states)) fail("IQ_LIFECYCLE");
  const transitions=table(item.transitions,"IQ_LIFECYCLE");
  const edges=new Map([...states].map(s=>[s,new Set()])),reverse=new Map([...states].map(s=>[s,new Set()]));
  const triggers=new Set();
  for (const t of transitions.values()) {
    const key=JSON.stringify([t.from,t.trigger]);
    if (!states.has(t.from)||!states.has(t.to)||terminal.has(t.from)||triggers.has(key)) fail("IQ_LIFECYCLE");
    triggers.add(key); edges.get(t.from).add(t.to); reverse.get(t.to).add(t.from);
  }
  if (!equalSet(reach([item.initial],edges),states)) fail("IQ_LIFECYCLE");
  const policy=item.terminationPolicy;
  if (policy!=="mixed"&&has(item,"nonterminatingStates")) fail("IQ_LIFECYCLE");
  if (policy==="continuous") {
    if (terminal.size||[...edges.values()].some(e=>!e.size)) fail("IQ_LIFECYCLE");
  } else {
    if (!terminal.size) fail("IQ_LIFECYCLE");
    const terminating=reach(terminal,reverse),trapped=new Set([...states].filter(s=>!terminating.has(s)));
    if (policy==="finite"&&trapped.size) fail("IQ_LIFECYCLE");
    if (policy==="mixed"&&(!has(item,"nonterminatingStates")||!equalSet(trapped,new Set(item.nonterminatingStates)))) fail("IQ_LIFECYCLE");
  }
  return transitions;
}
function versionCompare(a,b) {
  const x=a.split("."),y=b.split(".");
  for (let i=0;i<3;i++) {
    if (x[i].length!==y[i].length) return x[i].length-y[i].length;
    if (x[i]!==y[i]) return x[i]<y[i]?-1:1;
  }
  return 0;
}
const U64=1n<<64n;

export function admitInteractions(document,library,schemas,isIntegerToken,timing=null) {
  if (!matchOaifDeclarationStructure(document,schemas.interaction)) return "SCHEMA";
  const admitted=admitSemanticLibrary(library,schemas["semantic-library"]);
  if (admitted!=="ADMIT") return admitted;
  const types=new Set(library.types.map(t=>t.id));
  const typed=(name,value)=>{
    if (!types.has(name)) fail("IQ_TYPE");
    const result=admitNamedValue(library,name,value,isIntegerToken,timing);
    if (result!=="ADMIT") fail(result);
  };
  try {
    if (document.library.id!==library.library||document.library.version!==library.version) fail("IQ_LIBRARY");
    const tables=Object.fromEntries(patterns.map(name=>[name,table(document[name]??[],name==="queries"?"IQ_QUERY_ID":"IQ_PATTERN_ID")]));
    const patternIds=new Set();
    for (const t of Object.values(tables)) for (const id of t.keys()) {
      if (patternIds.has(id)) fail("IQ_PATTERN_ID"); patternIds.add(id);
    }
    const outcomes=new Map();
    for (const q of tables.queries.values()) {
      if (!types.has(q.requestType)) fail("IQ_TYPE");
      const out=table(q.outcomes,"IQ_OUTCOME_ID");
      if ([...out.values()].map(o=>o.kind).sort().join(",")!=="declined,success,unavailable") fail("IQ_OUTCOME_KIND");
      for (const o of out.values()) {
        if (has(o,"payloadType")!==(o.kind==="success")) fail("IQ_PAYLOAD");
        if (has(o,"payloadType")&&!types.has(o.payloadType)) fail("IQ_TYPE");
      }
      outcomes.set(q.id,out);
    }
    for (const [category,fields] of [["tasks",["requestType","progressType","resultType","errorType"]],
        ["events",["payloadType"]],["streams",["itemType"]],["properties",["valueType"]]]) {
      for (const item of tables[category].values()) if (fields.some(f=>!types.has(item[f]))) fail("IQ_TYPE");
    }
    const transitions=new Map([...tables.lifecycles].map(([key,item])=>[key,lifecycle(item)]));
    for (const stream of tables.streams.values()) {
      const q=stream.qos;
      if (q&&(BigInt(q.maxInterSampleNs)<=0n||BigInt(q.maxInterSampleNs)>=U64||
          q.reliability==="reliable"&&(stream.sequencePolicy!=="contiguous"||q.overflow!=="block"))) fail("IQ_QOS");
    }
    const historyIds=new Set();
    for (const [name,[category,field]] of Object.entries(historyKinds)) for (const h of document[name]??[]) {
      if (historyIds.has(h.id)) fail("IQ_HISTORY_ID");
      historyIds.add(h.id);
      if (!tables[category].has(h[field])) fail("IQ_HISTORY_REFERENCE");
      const item=tables[category].get(h[field]);
      if (name==="taskHistories") {
        let previous=null;
        const terminal=new Set(["declined","succeeded","failed","cancelled"]);
        for (const step of h.steps) {
          const stage=step.stage;
          if (terminal.has(previous)) fail("IQ_TERMINAL");
          const allowed=previous===null?["requested"]:previous==="requested"?["accepted","declined"]:["progress","succeeded","failed","cancelled"];
          if (!allowed.includes(stage)) fail("IQ_TRANSITION");
          if (stage==="cancelled"&&!item.cancellable) fail("IQ_CANCELLATION");
          const fieldType={requested:"requestType",progress:"progressType",succeeded:"resultType",failed:"errorType"}[stage];
          if (has(step,"payload")!==(fieldType!==undefined)) fail("IQ_PAYLOAD");
          if (fieldType!==undefined) typed(item[fieldType],step.payload);
          previous=stage;
        }
        if (h.complete!==terminal.has(previous)) fail("IQ_COMPLETE");
      } else if (name==="eventSamples") typed(item.payloadType,h.payload);
      else if (name==="streamHistories") {
        let previous=-1,elapsed=null;
        for (const sample of h.samples) {
          const n=sample.sequence;
          if (n<=previous||item.sequencePolicy==="contiguous"&&n!==previous+1) fail("IQ_SEQUENCE");
          if (has(sample,"elapsedNs")!==(item.qos!==undefined)) fail("IQ_QOS_HISTORY");
          if (item.qos) {
            const now=BigInt(sample.elapsedNs);
            if (now<0n||now>=U64||elapsed===null&&now!==0n||
                elapsed!==null&&(now<=elapsed||now-elapsed>BigInt(item.qos.maxInterSampleNs))) fail("IQ_QOS_HISTORY");
            elapsed=now;
          }
          typed(item.itemType,sample.payload); previous=n;
        }
      } else if (name==="propertySamples") {
        if (h.observation==="accepted-write"&&item.access!=="read-write") fail("IQ_PROPERTY_WRITE");
        typed(item.valueType,h.value);
      } else if (name==="lifecycleHistories") {
        let state=h.initial;
        if (state!==item.initial) fail("IQ_LIFECYCLE_HISTORY");
        for (const id of h.transitions) {
          const t=transitions.get(item.id).get(id);
          if (!t||t.from!==state) fail("IQ_LIFECYCLE_HISTORY");
          state=t.to;
        }
        if (h.complete!==item.terminal.includes(state)) fail("IQ_LIFECYCLE_HISTORY");
      } else if (name==="queryHistories") {
        typed(item.requestType,h.request);
        if (h.complete!==has(h,"outcome")) fail("IQ_COMPLETE");
        if (!has(h,"outcome")) {
          if (has(h,"payload")) fail("IQ_PAYLOAD");
        } else {
          const o=outcomes.get(item.id).get(h.outcome);
          if (!o) fail("IQ_QUERY_OUTCOME");
          if (has(h,"payload")!==(o.kind==="success")) fail("IQ_PAYLOAD");
          if (has(h,"payload")) typed(o.payloadType,h.payload);
        }
      }
    }
    const providers=table(document.providers??[],"IQ_OFFER");
    const requirements=table(document.requirements??[],"IQ_REQUIREMENT");
    const selections=table(document.selections??[],"IQ_SELECTION");
    for (const p of providers.values()) {
      const seen=new Set();
      for (const o of p.offers) {
        const key=JSON.stringify([o.pattern,o.version]);
        if (!patternIds.has(o.pattern)||seen.has(key)) fail("IQ_OFFER");
        seen.add(key);
      }
    }
    for (const r of requirements.values()) {
      if (!patternIds.has(r.pattern)||versionCompare(r.minimumVersion,r.maximumVersion)>0) fail("IQ_REQUIREMENT");
    }
    for (const s of selections.values()) {
      const r=requirements.get(s.requirement);
      if (!r) fail("IQ_SELECTION");
      const eligible=[];
      for (const p of providers.values()) for (const o of p.offers) {
        if (o.pattern===r.pattern&&versionCompare(r.minimumVersion,o.version)<=0&&versionCompare(o.version,r.maximumVersion)<=0&&
            r.features.every(f=>o.features.includes(f))) eligible.push([p.id,o.version]);
      }
      if (s.outcome==="selected") {
        if (!eligible.some(([p,v])=>p===s.provider&&v===s.version)) fail("IQ_SELECTION");
      } else if (has(s,"provider")||has(s,"version")||eligible.length) fail("IQ_SELECTION");
    }
    return "ADMIT";
  } catch(error) {
    if (error instanceof OAIFValueError) return error.code;
    throw error;
  }
}
