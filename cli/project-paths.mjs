/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
import {pathToFileURL} from 'node:url';
import {createPortableProjectPaths} from '../core/portable-project-paths.mjs';
export function runProjectPaths(args,{out=process.stdout,err=process.stderr}={}){
 try{out.write(JSON.stringify(createPortableProjectPaths(args),null,2)+'\n');return 0}
 catch(error){err.write('project-paths: '+error.message+'\n');return 1}
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url)
 process.exitCode=runProjectPaths(process.argv.slice(2));
