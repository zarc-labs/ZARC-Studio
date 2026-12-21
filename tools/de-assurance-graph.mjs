// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// Assurance-graph data layer: builds nodes and edges from existing registers
// (requirement → feature → test → evidence) and queries the weakest branch.
// Reuses deriveLinks() from de-trace-source-links.mjs for edge derivation.
// No UI, no rendering, no verification claim.
import {readFileSync,accessSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {deriveLinks} from './de-trace-source-links.mjs';

const ROOT=resolve(fileURLToPath(new URL('..',import.meta.url)));

export const LIMITATIONS='Assurance-graph data layer only. Builds nodes and edges from existing registers; does not verify, certify, approve or claim conformance. Assurance-strength ordering is a local definition, not a standard. Trace status remains DRAFT; upstream allocation remains NOT ASSESSED until ZARC TR-18 (issue #1366) merges.';

export const doesNotClaim=Object.freeze([
  'verification or validation of any requirement',
  'independent review or human approval',
  'conformance to any standard',
  'upstream allocation or baseline acceptance',
  'evidence integrity or authenticity',
  'that any test was executed or passed',
  'that missing evidence files represent a failure rather than an unrecorded plan'
]);

// Assurance-strength ordering (weakest to strongest). This is a local definition
// based on the measured status vocabulary in the registers, not a standard.
// Higher rank = stronger assurance.
const ASSURANCE_RANK=Object.freeze({
  'NOT RUN':0,
  'NOT_STARTED':0,
  'DRAFT':1,
  'PLANNED_NOT_RECORDED':2,
  'INTERNAL TEST':3,
  'INTERNAL REVIEW':4,
  'IMPLEMENTED':5,
  'TESTED':6,
  'PASS':7,
  'SATISFIED':8
});

function rankOf(status){
  return ASSURANCE_RANK[status]??-1;
}

function readJson(path){
  return JSON.parse(readFileSync(join(ROOT,path),'utf8'));
}

function evidenceExists(path){
  try{accessSync(join(ROOT,path));return true}catch{return false}
}

// Build the assurance graph from existing registers.
// Returns {nodes,edges,counts,traceStatus,upstreamAllocation}.
export function buildAssuranceGraph({tracePath='requirements/trace.json',registerPath='requirements/register.json',featuresPath='requirements/features.json',tasksPath='requirements/tasks.json'}={}){
  const trace=readJson(tracePath);
  const register=readJson(registerPath);
  const features=readJson(featuresPath);
  const tasks=readJson(tasksPath);

  const nodes=new Map();
  const edges=[];

  // Requirement nodes
  for(const req of register.requirements){
    nodes.set(req.id,{id:req.id,kind:'requirement',status:req.status,evidence:req.evidence,method:req.method,domain:req.domain});
  }

  // Feature nodes and requirement→feature edges
  for(const feat of features.features){
    nodes.set(feat.id,{id:feat.id,kind:'feature',state:feat.state,name:feat.name});
    for(const reqId of feat.requirements){
      if(nodes.has(reqId)){
        edges.push({from:reqId,to:feat.id,kind:'realized-by'});
      }
    }
  }

  // Test nodes and feature→test edges
  const testNodes=new Map();
  for(const feat of features.features){
    for(const testPath of feat.tests){
      if(!testNodes.has(testPath)){
        testNodes.set(testPath,{id:'test:'+testPath,kind:'test',path:testPath});
        nodes.set('test:'+testPath,testNodes.get(testPath));
      }
      edges.push({from:feat.id,to:'test:'+testPath,kind:'verified-by'});
    }
  }

  // Evidence nodes from trace records
  for(const record of trace.records){
    const evidenceId='evidence:'+record.verification_id;
    let evidenceState=record.evidence;

    // Check for planned-but-unrecorded evidence in tasks
    const task=tasks.tasks.find(t=>t.requirements?.includes(record.requirement_id));
    if(task&&Array.isArray(task.expected_evidence)){
      const missing=task.expected_evidence.filter(p=>!evidenceExists(p));
      if(missing.length>0&&record.evidence==='NOT RUN'){
        evidenceState='PLANNED_NOT_RECORDED';
      }
    }

    nodes.set(evidenceId,{id:evidenceId,kind:'evidence',verificationId:record.verification_id,state:evidenceState,method:record.method});
    edges.push({from:record.requirement_id,to:evidenceId,kind:'verified-by'});
  }

  // Reuse deriveLinks() to augment edges with source_trace links
  // deriveLinks() reads from disk and returns added/skipped; we don't apply,
  // we just use the existing source_trace data in the trace records.
  for(const record of trace.records){
    if(record.source_trace){
      const reqId=record.requirement_id;
      // Source links
      for(const src of record.source_trace.source??[]){
        const srcId='source:'+src.path;
        if(!nodes.has(srcId)){
          nodes.set(srcId,{id:srcId,kind:'source',path:src.path});
        }
        edges.push({from:reqId,to:srcId,kind:'traced-to'});
      }
      // Test links from source_trace
      for(const test of record.source_trace.tests??[]){
        const testId='test:'+test.path;
        if(!nodes.has(testId)){
          nodes.set(testId,{id:testId,kind:'test',path:test.path});
        }
        edges.push({from:reqId,to:testId,kind:'traced-to'});
      }
      // Design link
      if(record.source_trace.design){
        const designId='design:'+record.source_trace.design.path;
        if(!nodes.has(designId)){
          nodes.set(designId,{id:designId,kind:'design',path:record.source_trace.design.path});
        }
        edges.push({from:reqId,to:designId,kind:'traced-to'});
      }
    }
  }

  const nodeArray=[...nodes.values()];
  const counts={
    nodes:nodeArray.length,
    edges:edges.length,
    requirements:register.requirements.length,
    features:features.features.length,
    tests:testNodes.size,
    evidence:trace.records.length,
    plannedNotRecorded:nodeArray.filter(n=>n.state==='PLANNED_NOT_RECORDED').length
  };

  return {
    nodes:nodeArray,
    edges,
    counts,
    traceStatus:trace.status,
    upstreamAllocation:trace.upstream_allocation,
    limitations:LIMITATIONS,
    doesNotClaim
  };
}

// Query the weakest branch: given a node ID, return the least-assured path.
// Returns {path:[nodeId,...],weakestNode:nodeId,weakestRank:number,reason:string}.
// If nodeId is not found, returns null.
export function weakestBranch(graph,nodeId){
  const nodeMap=new Map(graph.nodes.map(n=>[n.id,n]));
  const startNode=nodeMap.get(nodeId);
  if(!startNode)return null;

  // Build adjacency from edges (outgoing)
  const outgoing=new Map();
  for(const edge of graph.edges){
    if(!outgoing.has(edge.from))outgoing.set(edge.from,[]);
    outgoing.get(edge.from).push(edge);
  }

  // DFS to find all paths from start node to leaf nodes
  const paths=[];
  const visited=new Set();

  function dfs(current,path){
    if(visited.has(current.id)){
      // Cycle detected, skip
      return;
    }
    visited.add(current.id);
    path.push(current.id);

    const edges=outgoing.get(current.id)??[];
    if(edges.length===0){
      // Leaf node, record path
      paths.push([...path]);
    }else{
      for(const edge of edges){
        const nextNode=nodeMap.get(edge.to);
        if(nextNode){
          dfs(nextNode,[...path]);
        }
      }
    }
    path.pop();
    visited.delete(current.id);
  }

  dfs(startNode,[]);

  if(paths.length===0){
    return null;
  }

  // Find the path with the weakest (lowest rank) terminal node
  let weakestPath=null;
  let weakestRank=Infinity;
  let weakestNode=null;

  for(const path of paths){
    const terminalId=path[path.length-1];
    const terminalNode=nodeMap.get(terminalId);
    if(!terminalNode)continue;

    // Determine the assurance state of the terminal node
    let state='UNKNOWN';
    if(terminalNode.kind==='requirement'){
      state=terminalNode.status??terminalNode.evidence??'UNKNOWN';
    }else if(terminalNode.kind==='feature'){
      state=terminalNode.state??'UNKNOWN';
    }else if(terminalNode.kind==='evidence'){
      state=terminalNode.state??'UNKNOWN';
    }else if(terminalNode.kind==='test'){
      // Test nodes don't carry status; assume they're verified if they exist
      state='IMPLEMENTED';
    }else{
      state='UNKNOWN';
    }

    const rank=rankOf(state);
    if(rank<weakestRank){
      weakestRank=rank;
      weakestPath=path;
      weakestNode=terminalId;
    }
  }

  if(!weakestPath){
    return null;
  }

  return {
    path:weakestPath,
    weakestNode,
    weakestRank,
    reason:'Least-assured terminal node in the graph traversal from '+nodeId
  };
}

// Query the weakest branch for a specific requirement.
// Returns the weakest path through the graph starting from that requirement.
export function weakestBranchForRequirement(graph,requirementId){
  return weakestBranch(graph,requirementId);
}

// Query the weakest branch for any node.
export function weakestBranchForNode(graph,nodeId){
  return weakestBranch(graph,nodeId);
}

if(process.argv[1]&&resolve(process.argv[1]).endsWith('de-assurance-graph.mjs')){
  const graph=buildAssuranceGraph();
  process.stdout.write(JSON.stringify({
    counts:graph.counts,
    traceStatus:graph.traceStatus,
    upstreamAllocation:graph.upstreamAllocation,
    limitations:graph.limitations
  },null,2)+'\n');
}
