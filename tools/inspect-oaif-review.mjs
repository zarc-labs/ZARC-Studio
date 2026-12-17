/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
import {openSync, fstatSync, closeSync, readSync} from 'node:fs';
import {inspectPinnedReview} from '../lab/oaif-review-inspection.mjs';
const [file,pin,...extra]=process.argv.slice(2);
if(!file||!pin||extra.length)throw Error("usage: node tools/inspect-oaif-review.mjs <record.json> <independently-pinned-sha256>");
const fd=openSync(file,"r");
try{
 const info=fstatSync(fd);
 if(!info.isFile()||info.size>2*1024*1024)throw Error("review file outside limit");
 // Bound the read even if the file grows after stat.
 const data=Buffer.alloc(2*1024*1024+1);
 let n=0;
 while(n<data.length){const got=readSync(fd,data,n,data.length-n,null);if(!got)break;n+=got;}
 console.log(JSON.stringify(await inspectPinnedReview(data.subarray(0,n),pin),null,2));
}finally{closeSync(fd);}
