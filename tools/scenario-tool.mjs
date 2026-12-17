/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// Headless scenario tool: validate, import ASAM subsets, execute, sweep,
// batch, statistics and campaign comparison. Local files only; no networking.
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {validateScenarioDocument} from '../lab/scenario-document.mjs';
import {runScenario} from '../lab/scenario-simulation.mjs';
import {runScenarioBatch,runScenarioParameterSweep,computeRunStatistics,compareScenarioResults} from '../lab/scenario-batch.mjs';
import {parseOpenDrive,OPENDRIVE_COMPATIBILITY} from '../lab/scenario-opendrive.mjs';
import {parseOpenScenario,OPENSCENARIO_COMPATIBILITY} from '../lab/scenario-openscenario.mjs';

const MAX_BYTES=2000000;
function readText(path){
  const text=readFileSync(path,'utf8');
  if(Buffer.byteLength(text,'utf8')>MAX_BYTES)throw new Error('Input exceeds the 2 MB limit: '+path);
  return text;
}
const sha256=text=>createHash('sha256').update(text,'utf8').digest('hex');
function failUsage(message){process.stderr.write(message+'\n');process.exit(2);}

const [command,...args]=process.argv.slice(2);
const flags=new Map();
const positional=[];
for(let i=0;i<args.length;i++){
  if(args[i].startsWith('--')){const key=args[i].slice(2);if(!args[i+1]||args[i+1].startsWith('--'))failUsage('Missing value for --'+key);flags.set(key,args[++i]);}
  else positional.push(args[i]);
}
try{
  switch(command){
    case 'validate':{
      if(positional.length!==1)failUsage('Usage: node tools/scenario-tool.mjs validate <scenario.json>');
      const text=readText(positional[0]);
      const document=validateScenarioDocument(JSON.parse(text));
      process.stdout.write(JSON.stringify({schema:'zarc-studio.scenario-validation/1',valid:true,scenarioId:document.id,sha256:sha256(text),document},null,2)+'\n');
      break;
    }
    case 'import-opendrive':{
      if(positional.length!==1)failUsage('Usage: node tools/scenario-tool.mjs import-opendrive <file.xodr> [--out <file>]');
      const text=readText(positional[0]);
      const {world,compatibility}=parseOpenDrive(text);
      const output={world,compatibility,compatibilityCatalog:OPENDRIVE_COMPATIBILITY,sourceSha256:sha256(text)};
      process.stdout.write(JSON.stringify(output,null,2)+'\n');
      break;
    }
    case 'import-openscenario':{
      if(positional.length!==1)failUsage('Usage: node tools/scenario-tool.mjs import-openscenario <file.xosc> [--out <file>]');
      const text=readText(positional[0]);
      const {document,compatibility}=parseOpenScenario(text,{sourceName:positional[0].split(/[\\/]/).pop().replace(/\.[^.]+$/,'')});
      process.stdout.write(JSON.stringify({document,compatibility,compatibilityCatalog:OPENSCENARIO_COMPATIBILITY,sourceSha256:sha256(text)},null,2)+'\n');
      break;
    }
    case 'run':{
      if(positional.length!==1)failUsage('Usage: node tools/scenario-tool.mjs run <scenario.json> [--seed N]');
      const text=readText(positional[0]);
      const document=validateScenarioDocument(JSON.parse(text));
      const seed=flags.has('seed')?Number(flags.get('seed')):undefined;
      if(seed!==undefined&&(!Number.isSafeInteger(seed)||seed<0||seed>0xffffffff))failUsage('--seed must be a uint32');
      const report=runScenario(document,{seed});
      report.sourceSha256=sha256(text);
      process.stdout.write(JSON.stringify(report,null,2)+'\n');
      break;
    }
    case 'sweep':{
      if(positional.length!==1)failUsage('Usage: node tools/scenario-tool.mjs sweep <scenario.json> --parameter <name> --values <v1,v2,...>');
      const text=readText(positional[0]);
      const document=validateScenarioDocument(JSON.parse(text));
      const parameter=flags.get('parameter');
      const raw=flags.get('values');
      if(typeof parameter!=='string'||typeof raw!=='string')failUsage('--parameter and --values are required');
      const values=raw.split(',').map(value=>Number(value.trim()));
      const result=runScenarioParameterSweep({document,parameter,values});
      result.sourceSha256=sha256(text);
      process.stdout.write(JSON.stringify(result,null,2)+'\n');
      break;
    }
    case 'batch':{
      if(positional.length<1)failUsage('Usage: node tools/scenario-tool.mjs batch <scenario.json>...');
      const documents=positional.map(path=>validateScenarioDocument(JSON.parse(readText(path))));
      const result=runScenarioBatch({documents});
      result.sourceSha256=Object.fromEntries(positional.map((path,index)=>[path,sha256(readText(path))]));
      process.stdout.write(JSON.stringify(result,null,2)+'\n');
      break;
    }
    case 'stats':{
      if(positional.length!==1)failUsage('Usage: node tools/scenario-tool.mjs stats <run-report.json>');
      const report=JSON.parse(readText(positional[0]));
      process.stdout.write(JSON.stringify(computeRunStatistics(report),null,2)+'\n');
      break;
    }
    case 'compare':{
      if(positional.length!==2)failUsage('Usage: node tools/scenario-tool.mjs compare <baseline-batch.json> <current-batch.json>');
      const baseline=JSON.parse(readText(positional[0])),current=JSON.parse(readText(positional[1]));
      process.stdout.write(JSON.stringify(compareScenarioResults(baseline,current),null,2)+'\n');
      break;
    }
    default:failUsage('Unknown command: '+(command??'(none)')+'. Commands: validate, import-opendrive, import-openscenario, run, sweep, batch, stats, compare');
  }
}catch(error){
  process.stderr.write(String(error?.message??error)+'\n');
  process.exitCode=1;
}