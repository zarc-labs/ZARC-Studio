// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* Separate trusted local project-store command; no target or runtime execution. */
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {openProjectStore,readPortableProjectFile,openWorkspaceStore,readPortableWorkspaceFile} from '../services/storage.mjs';
import {t} from './cli-i18n.mjs';

function expected(value){return value==='none'?null:value}
export async function runWorkspace(args,{out=process.stdout,err=process.stderr}={}){
 let store,result,failed;
 try{
  if(!args.length||(args.length===1&&['--help','-h','help'].includes(args[0]))){out.write(t('cliWorkspaceHelp'));return 0}
  const [action,directory,fileOrDigest,digest]=args;
  const expectedLengths={read:2,save:4,restore:3,'workspace-read':2,'workspace-save':4,'workspace-restore':3};
  if(!Object.hasOwn(expectedLengths,action))throw Error(t('cliWsUnknownAction',{action}));
  if(args.length!==expectedLengths[action])throw Error(t('cliWsUsage',{action,count:expectedLengths[action]-1}));
  if(!directory||directory.startsWith('-'))throw Error(t('cliWsDirectory'));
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
