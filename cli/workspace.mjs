// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* Separate trusted local project-store command; no target or runtime execution. */
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {openProjectStore,readPortableProjectFile,openWorkspaceStore,readPortableWorkspaceFile} from '../services/storage.mjs';

const HELP = 'ZARC Studio local project store\nUsage:\n  node cli/workspace.mjs read DIRECTORY\n  node cli/workspace.mjs save DIRECTORY PROJECT_FILE EXPECTED_SHA256_OR_none\n  node cli/workspace.mjs restore DIRECTORY EXPECTED_SHA256_OR_none\n  node cli/workspace.mjs workspace-read DIRECTORY\n  node cli/workspace.mjs workspace-save DIRECTORY WORKSPACE_FILE EXPECTED_SHA256_OR_none\n  node cli/workspace.mjs workspace-restore DIRECTORY EXPECTED_SHA256_OR_none\nOnly the explicitly selected directory and portable input file are used. Workspace operations use separate files and a separate cooperative lock.\n';
function expected(value){return value==='none'?null:value}
export async function runWorkspace(args,{out=process.stdout,err=process.stderr}={}){
 let store,result,failed;
 try{
  if(!args.length||(args.length===1&&['--help','-h','help'].includes(args[0]))){out.write(HELP);return 0}
  const [action,directory,fileOrDigest,digest]=args;
  const expectedLengths={read:2,save:4,restore:3,'workspace-read':2,'workspace-save':4,'workspace-restore':3};
  if(!Object.hasOwn(expectedLengths,action))throw Error('Unknown workspace action: '+action+'; use --help');
  if(args.length!==expectedLengths[action])throw Error('Usage: workspace '+action+' requires '+(expectedLengths[action]-1)+' argument(s); use --help');
  if(!directory||directory.startsWith('-'))throw Error('Workspace directory must be a non-option path; use --help');
  const multi=action.startsWith('workspace-'),operation=multi?action.slice(10):action;
  const readInput=multi?readPortableWorkspaceFile:readPortableProjectFile;
  const input=operation==='save'?await readInput(resolve(fileOrDigest)):null;
  store=await (multi?openWorkspaceStore:openProjectStore)(resolve(directory));
  if(operation==='read')result=await store.read();
  else if(operation==='save')result=await store.save(input,expected(digest));
  else result=await store.restorePrevious(expected(fileOrDigest));
 }catch(error){failed=error}
 finally{if(store)try{await store.close()}catch(error){failed=failed??error}}
 if(failed){err.write('workspace: '+failed.message+'\n');return 1}
 out.write(JSON.stringify(result)+'\n');return 0;
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url)
 try{process.exitCode=await runWorkspace(process.argv.slice(2));}catch(error){console.error('workspace: '+error.message);process.exitCode=1}
