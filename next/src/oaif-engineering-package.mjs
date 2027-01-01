// SPDX-License-Identifier: Apache-2.0
// Portable package admission only: declared identity and relationships, not authorization.
import { OAIFValueError } from "./oaif-values.mjs";
import { artifactDocumentDigest } from "./oaif-artifact-identity.mjs";
import { matchOaifDeclarationStructure } from "./oaif-timing.mjs";
import { admitModuleSet } from "./oaif-module-set.mjs";

const fail=code=>{throw new OAIFValueError(code,"Engineering package declaration refused");};
const identity=a=>JSON.stringify([a.id,a.version,a.digest]);
const pair=a=>JSON.stringify([a.id,a.version]);
function table(items,code="EP_DUPLICATE") {
  const result=new Map(items.map(item=>[item.id,item]));
  if (result.size!==items.length) fail(code);
  return result;
}
function lookup(items,key,code) {
  if (!items.has(key)) fail(code);
  return items.get(key);
}
function acyclic(graph) {
  const pending=new Map([...graph].map(([key,deps])=>[key,deps.size]));
  const parents=new Map([...graph.keys()].map(key=>[key,[]]));
  for (const [key,deps] of graph) for (const dep of deps) parents.get(dep).push(key);
  const ready=[...pending].filter(([,n])=>n===0).map(([key])=>key);
  for (let i=0;i<ready.length;i++) for (const key of parents.get(ready[i])) {
    const n=pending.get(key)-1;
    pending.set(key,n);
    if (n===0) ready.push(key);
  }
  if (ready.length!==graph.size) fail("EP_DEPENDENCY_CYCLE");
}

export function admitEngineeringPackage(document,schemas,isIntegerToken) {
  if (!matchOaifDeclarationStructure(document,schemas["engineering-package"],Object.values(schemas))) return "SCHEMA";
  try {
    if (!document.id.startsWith(document.namespace+".")) fail("EP_NAMESPACE");
    for (const p of document.passports) if (!p.id.startsWith(p.organization+".")) fail("EP_NAMESPACE");
    const artifacts=new Map(), pairs=new Set();
    for (const artifact of document.artifacts) {
      const key=pair(artifact);
      if (pairs.has(key)) fail("EP_DUPLICATE");
      pairs.add(key);
      if (key!==pair(artifact.document)) fail("EP_ARTIFACT_IDENTITY");
      if (artifactDocumentDigest(artifact.document,isIntegerToken)!==artifact.digest) fail("EP_DIGEST");
      if (admitModuleSet(artifact.document,schemas,isIntegerToken)!=="ADMIT") fail("EP_MODULE");
      artifacts.set(identity(artifact),artifact);
    }
    const resolve=ref=>lookup(artifacts,identity(ref),"EP_ARTIFACT_REFERENCE");
    const graph=new Map();
    for (const [key,artifact] of artifacts) {
      const deps=new Set(artifact.dependsOn.map(ref=>identity(resolve(ref))));
      if (deps.size!==artifact.dependsOn.length) fail("EP_DUPLICATE");
      graph.set(key,deps);
    }
    acyclic(graph);
    const [passports,requirements,assessments,evidence,decisions]=
      ["passports","requirements","assessments","evidence","decisions"].map(name=>table(document[name]));
    const capabilities=new Map();
    for (const [pid,p] of passports) {
      const ref=p.component, module=resolve(ref.artifact).document;
      const component=module.composition?.components.find(c=>pair(c)===pair(ref));
      if (!component) fail("EP_COMPONENT");
      const ports=table(component.ports,"EP_PORT");
      const caps=table(p.capabilities,"EP_CAPABILITY_ID");
      capabilities.set(pid,caps);
      for (const cap of caps.values()) {
        const port=lookup(ports,cap.port,"EP_PORT");
        if (port.direction!==(cap.direction==="provided"?"out":"in")) fail("EP_DIRECTION");
      }
      for (const model of p.models) resolve(model);
    }
    for (const r of requirements.values()) {
      lookup(passports,r.subject,"EP_REQUIREMENT_SUBJECT");
      lookup(capabilities.get(r.subject),r.capability,"EP_REQUIREMENT_CAPABILITY");
    }
    for (const a of assessments.values()) {
      const r=lookup(requirements,a.requirement,"EP_ASSESSMENT_REQUIREMENT");
      if (a.subject!==r.subject) fail("EP_ASSESSMENT_SUBJECT");
      if (identity(a.artifact)!==identity(passports.get(a.subject).component.artifact)) fail("EP_ASSESSMENT_ARTIFACT");
    }
    for (const e of evidence.values()) {
      const a=lookup(assessments,e.assessment,"EP_EVIDENCE_ASSESSMENT");
      if (identity(e.artifact)!==identity(a.artifact)) fail("EP_EVIDENCE_ARTIFACT");
      if (e.outcome!==(e.observed===a.expected?"matched":"mismatched")) fail("EP_EVIDENCE_OUTCOME");
    }
    for (const [pid,p] of passports) for (const eid of p.evidence) {
      const e=lookup(evidence,eid,"EP_PASSPORT_EVIDENCE");
      if (assessments.get(e.assessment).subject!==pid) fail("EP_PASSPORT_EVIDENCE");
    }
    for (const d of decisions.values()) {
      const a=lookup(assessments,d.assessment,"EP_DECISION_SUBJECT");
      if (d.subject!==a.subject) fail("EP_DECISION_SUBJECT");
      const e=lookup(evidence,d.evidence,"EP_DECISION_EVIDENCE");
      if (e.assessment!==d.assessment) fail("EP_DECISION_EVIDENCE");
      if (d.outcome==="accepted"&&!(d.basis==="recorded-review"&&e.provenance.basis==="measured"&&
          a.expected==="satisfied"&&e.observed==="satisfied"&&e.outcome==="matched")) fail("EP_DECISION_ACCEPTANCE");
    }
    return "ADMIT";
  } catch (error) {
    if (error instanceof OAIFValueError) return error.code;
    throw error;
  }
}
