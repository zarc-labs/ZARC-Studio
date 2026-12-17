/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// Node-side persistence helpers for the W2 diagnostics workstream (tooling
// layer: Node built-ins are admitted here). Bounded, closed-shape files only.
//  * diagnostic history: append-only JSONL, one validated entry per line
//  * calibration datasets: bounded JSON round-trips
import {appendFileSync,readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {dirname} from 'node:path';
import {validateDiagnosticHistoryEntry,importDiagnosticHistory} from '../diagnostics/history.mjs';
import {importCalibrationDatasetJSON,exportCalibrationDatasetJSON} from '../lab/calibration-datasets.mjs';

const MAX_LINE=100000;

function ensureParent(path){mkdirSync(dirname(path),{recursive:true});}

// Append one validated history entry as a single JSON line. The file is the
// persisted truth; readers reconstruct the document from the lines.
export function appendDiagnosticHistoryEntry(path,entry){
 const validated=validateDiagnosticHistoryEntry(entry);
 const line=JSON.stringify(validated);
 if(line.length>MAX_LINE)throw new TypeError('Diagnostic history entry exceeds the line limit');
 ensureParent(path);
 appendFileSync(path,line+'\n','utf8');
 return validated;
}

export function loadDiagnosticHistory(path,{historyId='loaded'}={}){
 if(typeof path!=='string')throw new TypeError('Invalid history path');
 let text;
 try{text=readFileSync(path,'utf8');}catch(error){if(error.code==='ENOENT')return importDiagnosticHistory(JSON.stringify({schema:'zarc-studio.diagnostic-history/1',historyId,informationClasses:[],totalEntries:0,appendOnly:true,entries:[],interpretation:'Append-only virtual diagnostic history; persistence is delegated to the injected sink',acceptance:'NOT RUN'}));throw error;}
 const lines=text.split('\n').filter(line=>line.length>0);
 if(lines.length>100000)throw new TypeError('Diagnostic history file exceeds the entry limit');
 const entries=lines.map((line,index)=>{
  if(line.length>MAX_LINE)throw new TypeError('Diagnostic history line exceeds the limit');
  const entry=JSON.parse(line);
  if(entry.sequence!==index)throw new TypeError('Diagnostic history file sequence violation at line '+index);
  return validateDiagnosticHistoryEntry(entry);
 });
 return importDiagnosticHistory(JSON.stringify({schema:'zarc-studio.diagnostic-history/1',historyId,informationClasses:[...new Set(entries.map(e=>e.informationClass))],totalEntries:entries.length,appendOnly:true,entries,interpretation:'Append-only virtual diagnostic history; persistence is delegated to the injected sink',acceptance:'NOT RUN'}));
}

export function saveCalibrationDataset(path,dataset){
 const text=exportCalibrationDatasetJSON(dataset);
 ensureParent(path);
 writeFileSync(path,text,'utf8');
 return dataset;
}
export function loadCalibrationDataset(path){
 return importCalibrationDatasetJSON(readFileSync(path,'utf8'));
}

// Bounded JSON artifact writer used by the Demo D harness.
export function writeJsonArtifact(path,value){
 const text=JSON.stringify(value,null,1);
 if(text.length>4000000)throw new TypeError('Artifact exceeds the exchange limit');
 ensureParent(path);
 writeFileSync(path,text.endsWith('\n')?text:text+'\n','utf8');
 return path;
}