// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2026 ZARC Labs
import test from "node:test";
import assert from "node:assert/strict";
import {registerHooks} from "node:module";
import {readFileSync,readdirSync} from "node:fs";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import ts from "typescript";

// Vite resolves the existing headless fixture's extensionless relative TS
// specifiers. Use the same local-only rule for Node's native TS stripping.
registerHooks({resolve(specifier,context,nextResolve){
 try{return nextResolve(specifier,context)}
 catch(error){
  if(error.code==="ERR_MODULE_NOT_FOUND"&&specifier.startsWith(".")&&!/\.[a-z]+$/i.test(specifier))return nextResolve(specifier+".ts",context);
  throw error;
 }
}});
const {INITIAL_CONTRACTS}=await import("../src/genesis/contracts.ts");
const {DEFAULT_INSTALLED,CATALOG}=await import("../src/genesis/model/genesis.ts");
const {checkCompatibility,runRegression}=await import("../src/genesis/model/compat.ts");
const {createCampaign,campaignPair,compareCampaigns,sameAllocation}=await import("../src/genesis/model/campaign.ts");
const {buildEvidencePackage}=await import("../src/genesis/model/evidence-package.ts");
const {newRuntime,recordEvent,nodeState,stepRuntime,seekRuntime,replayRuntime,advanceRuntime,publicationProjection,projectSignals,MAX_EVENTS,DURATION_MS}=await import("../src/genesis/model/runtime.ts");

const replacement={...DEFAULT_INSTALLED,esc:"cmp-delta-dk3"};
test("Genesis refuses incompatible major and semantic mappings, admits the declared compatible ESC",()=>{
 const major=checkCompatibility("esc","cmp-borealis-bsc410",INITIAL_CONTRACTS);
 assert.equal(major.ok,false);
 assert.ok(major.findings.some(f=>f.level==="fail"&&f.area==="Interface"));
 const semantic=checkCompatibility("esc","cmp-corvane-vsc7",INITIAL_CONTRACTS);
 assert.equal(semantic.ok,false);
 assert.ok(semantic.findings.some(f=>f.level==="fail"&&f.area==="Signal"&&f.title.includes("unit")));
 assert.equal(checkCompatibility("esc","cmp-delta-dk3",INITIAL_CONTRACTS).ok,true);
 const tight=structuredClone(INITIAL_CONTRACTS);tight[0].signals[0].latencyBudgetMs=1;
 assert.ok(checkCompatibility("esc","cmp-delta-dk3",tight).findings.some(f=>f.level==="fail"&&f.title.includes("latency")));
 assert.equal(checkCompatibility("hpc",DEFAULT_INSTALLED.hpc,INITIAL_CONTRACTS).ok,false);
 assert.ok(checkCompatibility("hpc",DEFAULT_INSTALLED.hpc,INITIAL_CONTRACTS).findings.some(f=>f.title.includes("signal declarations missing")));
});
test("matched regression comparisons bind full declarations and choose newest matching replacement",()=>{
 const reference=createCampaign(DEFAULT_INSTALLED,INITIAL_CONTRACTS,1,1);
 const first=createCampaign(replacement,INITIAL_CONTRACTS,2,2);
 const current=createCampaign(replacement,INITIAL_CONTRACTS,3,3);
 const altered=structuredClone(INITIAL_CONTRACTS);altered[0].signals[0].unit="m/s";
 const incompatible=createCampaign(replacement,altered,4,4);
 const pair=campaignPair([reference,first,current,incompatible],replacement,INITIAL_CONTRACTS);
 assert.equal(pair.baseline.id,"campaign-1");assert.equal(pair.current.id,"campaign-3");
 assert.equal(campaignPair([reference,current],replacement,altered).current,undefined);
 assert.throws(()=>compareCampaigns(reference,incompatible),/differ/);
 const metric=compareCampaigns(reference,current).find(r=>r.test==="TC-ESC-LAT");
 assert.equal(metric.before,3.16);assert.equal(metric.after,2.66);assert.equal(metric.delta,-.5);
 assert.equal(sameAllocation(DEFAULT_INSTALLED,Object.fromEntries(Object.entries(DEFAULT_INSTALLED).reverse())),true);
 assert.deepEqual(runRegression(replacement,INITIAL_CONTRACTS),current.results);
});
test("evidence retains exact matched inputs and excludes stale declaration campaigns",()=>{
 const ref=createCampaign(DEFAULT_INSTALLED,INITIAL_CONTRACTS,1,10);
 const after=createCampaign(replacement,INITIAL_CONTRACTS,2,20);
 const altered=structuredClone(INITIAL_CONTRACTS);altered[0].signals[0].max=200;
 const stale=createCampaign(replacement,altered,3,30);
 const pkg=buildEvidencePackage(replacement,INITIAL_CONTRACTS,[ref,after,stale],[{label:"Install"}]);
 assert.equal(pkg.campaigns.after,"campaign-2");assert.equal(pkg.campaignRecords.length,2);
 assert.deepEqual(pkg.contractDeclarations,INITIAL_CONTRACTS);
 assert.ok(pkg.comparison.length>0);assert.equal(pkg.replacements[0].admissible,true);
 const none=buildEvidencePackage(replacement,altered,[ref,after],[]);
 assert.equal(none.campaigns.after,null);assert.deepEqual(none.comparison,[]);
 altered[0].signals[0].max=100;
 assert.equal(stale.contracts[0].signals[0].max,200);
});
test("offline and manual lifecycle events replay at identical logical cursor with correct projected publications",()=>{
 let s=stepRuntime(newRuntime()); // 100 ms paused
 s=recordEvent(s,"esc","inject-offline");s=stepRuntime(s); // 200 ms
 assert.equal(nodeState(s.events,"esc",s.time).fault,true);
 let signal=projectSignals(s,INITIAL_CONTRACTS,INITIAL_CONTRACTS).find(x=>x.id==="sig-speed");
 assert.equal(signal.value,null);assert.equal(signal.count,10); // 0..90
 s=recordEvent(s,"esc","stop");s=stepRuntime(s); // 300 ms
 s=recordEvent(s,"esc","recover");assert.equal(nodeState(s.events,"esc",s.time).available,false);
 s=stepRuntime(s);s=recordEvent(s,"esc","start"); // 400 ms
 signal=projectSignals(s,INITIAL_CONTRACTS,INITIAL_CONTRACTS).find(x=>x.id==="sig-speed");
 assert.equal(signal.quality,"Synthetic");assert.equal(signal.count,11);assert.equal(signal.age,0);
 const replay=seekRuntime(replayRuntime(s),200);
 assert.equal(projectSignals(replay,INITIAL_CONTRACTS,INITIAL_CONTRACTS).find(x=>x.id==="sig-speed").value,null);
 assert.deepEqual(projectSignals(seekRuntime(replay,400),INITIAL_CONTRACTS,INITIAL_CONTRACTS),projectSignals(s,INITIAL_CONTRACTS,INITIAL_CONTRACTS));
 assert.throws(()=>recordEvent(replay,"esc","start"),/live fixture/);
 assert.equal(advanceRuntime({...replay,mode:"running",time:DURATION_MS-100}).mode,"paused");
});
test("projection does not relabel changed signal semantics or invent a publication after recovery",()=>{
 let s=stepRuntime(newRuntime());s=recordEvent(s,"esc","inject-offline");s=stepRuntime(s);s=recordEvent(s,"esc","recover");
 assert.deepEqual(publicationProjection(s.events,"esc",200,1000),{count:1,sampleTime:null});
 const altered=structuredClone(INITIAL_CONTRACTS);altered[0].signals[0].unit="m/s";
 const signal=projectSignals(s,altered,INITIAL_CONTRACTS).find(x=>x.id==="sig-speed");
 assert.equal(signal.quality,"Unavailable");assert.equal(signal.count,0);
 assert.throws(()=>recordEvent(s,"esc","recover"),/not applicable/);
 assert.throws(()=>recordEvent(s,"not-a-runtime","stop"),/Unknown/);
 assert.throws(()=>recordEvent({...s,events:Array(MAX_EVENTS).fill(s.events[0])},"esc","stop"),/limit/);
});

import {inspectGenesisNativeCapture} from "../../studio/runtime-observation.mjs";
import {createHash} from "node:crypto";
test("retained capture review requires matching bytes and preserves unavailable, NO_ACK, and sequence-only semantics",async()=>{
 const prefix="ZARC-GENESIS-HPC ";
 const lines=["READY zones=5","SAMPLE seq=1 zone=1 value=1","SAMPLE seq=1 zone=2 value=0","UNAVAILABLE seq=1 zone=3","SAMPLE seq=1 zone=4 value=0","SAMPLE seq=1 zone=5 value=1","ACK seq=1 zone=1 led=0","NO_ACK seq=1 zone=2 led=0","ACK seq=1 zone=4 led=0","ACK seq=1 zone=5 led=0","ROUND seq=1 complete=0 warning=0","SAMPLE seq=2 zone=1 value=0"];
 const bytes=new TextEncoder().encode(lines.map(l=>prefix+l).join("\r\n")+"\r\n"),pin=createHash("sha256").update(bytes).digest("hex");
 const capture=await inspectGenesisNativeCapture(bytes,pin);
 assert.equal(capture.completed_rounds,1);
 assert.equal(capture.trailing_round_incomplete,true);
 assert.equal(capture.rounds[0].zones[2].button,null);
 assert.equal(capture.rounds[0].zones[1].led.acknowledged,false);
 assert.equal(capture.clock_order,"SEQUENCE_ONLY");
 assert.equal(capture.acceptance,"NOT RUN");
 await assert.rejects(()=>inspectGenesisNativeCapture(bytes,"0".repeat(64)),/digest mismatch/);
 const impossible=new TextEncoder().encode(new TextDecoder().decode(bytes).replace("complete=0","complete=1"));
 await assert.rejects(()=>inspectGenesisNativeCapture(impossible,createHash("sha256").update(impossible).digest("hex")),/contradicts/);
});

// The v0 fixture arrived with damaged punctuation and engineering unit labels.
// Keep the admitted synthetic declarations consistent without converting values.
test("Genesis fixture engineering units remain intact in contracts, catalog and projection",()=>{
 const signals=INITIAL_CONTRACTS.flatMap(c=>c.signals);
 const units={"brake.pad_temp_fl":"°C","battery.cell_temp_max":"°C","drive.rear_torque":"N·m","drive.rear_motor_temp":"°C"};
 for(const [name,unit] of Object.entries(units)){
  assert.equal(signals.find(s=>s.name===name)?.unit,unit);
  const declarations=CATALOG.flatMap(c=>c.provides.flatMap(i=>i.signals??[])).filter(s=>s.name===name);
  assert.ok(declarations.length, name);
  assert.ok(declarations.every(s=>s.unit===unit), name);
  assert.equal(projectSignals(stepRuntime(newRuntime()),INITIAL_CONTRACTS,INITIAL_CONTRACTS).find(s=>s.name===name)?.unit,unit);
 }
});

test("candidate source has valid UTF-8, no replacement characters, LF endings and final newline",()=>{
 const root=fileURLToPath(new URL("../src/",import.meta.url));
 function walk(dir){return readdirSync(dir,{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(join(dir,e.name)):[join(dir,e.name)]);}
 const paths=walk(root).filter(p=>/\.(?:mjs|ts|tsx|css)$/.test(p));
 assert.ok(paths.length>0);
 for(const path of paths){
  const source=new TextDecoder("utf-8",{fatal:true}).decode(readFileSync(path));
  assert.ok(!source.includes("\uFFFD"),path+": corrupted character");
  assert.ok(!source.includes("\r"),path+": carriage return");
  assert.ok(source.endsWith("\n"),path+": missing final newline");
 }
});

// The candidate is a private package, not the public SDK. This static guard
// only covers named top-level exported declarations, their symbol references
// and checked-in candidate consumers; it is not proof of runtime reachability.
test("private candidate exports have a resolved consumer outside their declaring file",()=>{
 const root=fileURLToPath(new URL("../",import.meta.url));
 function walk(dir){return readdirSync(dir,{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(join(dir,e.name)):[join(dir,e.name)]);}
 const src=walk(join(root,"src")).filter(p=>/\.(?:tsx?|mjs)$/.test(p));
 const consumers=[...src,...walk(join(root,"tests")).filter(p=>p.endsWith(".mjs")),...walk(join(root,"tools")).filter(p=>p.endsWith(".mjs"))];
 const opts={target:ts.ScriptTarget.ESNext,module:ts.ModuleKind.ESNext,moduleResolution:ts.ModuleResolutionKind.Bundler,jsx:ts.JsxEmit.ReactJSX,allowJs:true,checkJs:false,noEmit:true,skipLibCheck:true};
 const host={
  getCompilationSettings:()=>opts,getScriptFileNames:()=>consumers,getScriptVersion:()=>"0",
  getScriptSnapshot:p=>{const content=ts.sys.readFile(p);return content===undefined?undefined:ts.ScriptSnapshot.fromString(content);},
  getCurrentDirectory:()=>root,getDefaultLibFileName:o=>ts.getDefaultLibFilePath(o),
  fileExists:ts.sys.fileExists,readFile:ts.sys.readFile,readDirectory:ts.sys.readDirectory,directoryExists:ts.sys.directoryExists,getDirectories:ts.sys.getDirectories
 };
 const service=ts.createLanguageService(host);
 try{
  const program=service.getProgram();assert.ok(program);
  const unused=[];let checked=0;
  for(const path of src){
   const file=program.getSourceFile(path);assert.ok(file,path);
   for(const node of file.statements){
    if(!node.modifiers?.some(m=>m.kind===ts.SyntaxKind.ExportKeyword))continue;
    const names=ts.isVariableStatement(node)?node.declarationList.declarations.map(d=>d.name):node.name?[node.name]:[];
    for(const name of names){
     if(!ts.isIdentifier(name))continue;
     checked++;
     const refs=service.findReferences(path,name.getStart(file))??[];
     if(!refs.some(group=>group.references.some(ref=>ref.fileName!==path)))unused.push(`${path.slice(root.length)}:${name.text}`);
    }
   }
  }
  assert.ok(checked>0);assert.deepEqual(unused,[],"Remove unused exports or make internally used declarations private");
 }finally{service.dispose();}
});

test("customer evaluation keeps known refusal and matching campaign basis visible",async()=>{
 const {evaluateFixture,customerFixtureReport}=await import("../src/genesis/model/evaluation.ts");
 const ref=createCampaign(DEFAULT_INSTALLED,INITIAL_CONTRACTS,1,1),changed=createCampaign(replacement,INITIAL_CONTRACTS,2,2);
 const empty=evaluateFixture(DEFAULT_INSTALLED,INITIAL_CONTRACTS,[ref],[]);
 assert.equal(empty.scope,"SYNTHETIC_FIXTURE_ONLY");
 assert.equal(empty.campaigns.comparable,false);
 assert.equal(empty.nativeExecution,"NOT RUN");
 assert.ok(empty.slots.find(row=>row.id==="hpc").refusals.length>0);
 const report=customerFixtureReport(replacement,INITIAL_CONTRACTS,[ref,changed],Array.from({length:20},(_,i)=>i),[],[]);
 assert.equal(report.guide.complete,true);
 assert.equal(report.campaigns.comparable,true);
 assert.equal(report.campaigns.regressionPass,19);
 assert.equal(report.campaigns.regressionTotal,20);
 assert.equal(report.acceptance,"NOT RUN");
 assert.equal(report.physicalQualification,"NOT RUN");
 assert.equal(report.comparison.find(row=>row.test==="TC-ESC-LAT").delta,-.5);
 const stale=structuredClone(INITIAL_CONTRACTS);stale[0].signals[0].unit="m/s";
 assert.equal(evaluateFixture(replacement,stale,[ref,changed],[0,0,20]).campaigns.comparable,false);
 assert.equal(evaluateFixture(replacement,stale,[ref,changed],[0,0,20]).guide.actionsVisited,1);
});
