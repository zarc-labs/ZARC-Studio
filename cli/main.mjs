/* Studio's local, non-target command-line entry point. */
import {open} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {createProject,parseProject,serializeProject,MAX_PROJECT_BYTES} from '../lab/project.mjs';

const HELP = `ZARC Studio CLI (local configuration only)
Usage:
  node cli/main.mjs --help
  node cli/main.mjs project create --name NAME --kind KIND --architecture ARCH
  node cli/main.mjs project validate FILE

Create prints a portable project document to standard output.
Validate checks a local version-1 project and prints a JSON summary.
Neither command connects to hardware, runs providers, or claims acceptance.
`;

function createOptions(args) {
  const values = {};
  const allowed = new Set(['--name','--kind','--architecture']);
  for (let i=0; i<args.length; i+=2) {
    const key=args[i], value=args[i+1];
    if (!allowed.has(key) || Object.hasOwn(values,key) || typeof value!=='string' || value.startsWith('--'))
      throw Error('Expected unique --name, --kind and --architecture options with values');
    values[key]=value;
  }
  if ([...allowed].some(key=>!Object.hasOwn(values,key)))
    throw Error('Required options: --name, --kind, --architecture');
  return {name:values['--name'],kind:values['--kind'],architecture:values['--architecture']};
}

async function readProjectFile(path) {
  const handle=await open(path,'r');
  try {
    const info=await handle.stat();
    if (!info.isFile()) throw Error('Expected a regular project file');
    if (info.size>MAX_PROJECT_BYTES) throw Error('Project exceeds the 2,000,000-byte UTF-8 limit');
    const buffer=Buffer.alloc(MAX_PROJECT_BYTES+1);
    let used=0;
    while (used<buffer.length) {
      const {bytesRead}=await handle.read(buffer,used,buffer.length-used,null);
      if (!bytesRead) break;
      used+=bytesRead;
    }
    if (used>MAX_PROJECT_BYTES) throw Error('Project exceeds the 2,000,000-byte UTF-8 limit');
    return new TextDecoder('utf-8',{fatal:true}).decode(buffer.subarray(0,used));
  } finally { await handle.close(); }
}

export async function run(args,{out=process.stdout,err=process.stderr}={}) {
  try {
    if (!args.length || (args.length===1 && ['--help','-h','help'].includes(args[0]))) {
      out.write(HELP);
      return 0;
    }
    const [group,command,...rest]=args;
    if (group==='project' && command==='create') {
      out.write(serializeProject(createProject(createOptions(rest)))+'\n');
      return 0;
    }
    if (group==='project' && command==='validate') {
      if (rest.length!==1 || rest[0].startsWith('-')) throw Error('Usage: project validate FILE');
      const p=parseProject(await readProjectFile(rest[0]));
      out.write(JSON.stringify({valid:true,version:p.version,name:p.name,kind:p.kind,architecture:p.architecture,scope:'LOCAL CONFIGURATION ONLY'})+'\n');
      return 0;
    }
    throw Error('Unknown command; use --help');
  } catch (error) {
    err.write('studio: '+error.message+'\n');
    return 1;
  }
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href)
  process.exitCode=await run(process.argv.slice(2));
