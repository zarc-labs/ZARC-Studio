/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// Offline inspection of ONE locally supplied review record against ONE
// independently supplied SHA-256 pin.
//
// SIBLING-CHECKOUT DEPENDENCY: NONE (measured 2026-12-19). This CLI resolves no
// repository path: the record and the pin both arrive as argv. It therefore has
// no silent-degradation path over a missing sibling checkout. What it must not
// do is leave a reader to infer that a verified 1.0.0 review identity carries any
// 2.0.0 meaning, so the emitted report carries the enforced epoch and the
// recorded candidate dispositions, and stderr states the scope.
//
// The identity enforced is OAIF 1.0.0 (see ENFORCED_TARGET in the validator).
// The 2.0.0 candidate authority lives in docs/oaif-2.0.0-candidate-pin.json
// (produced by the unmerged PR #813, absent on pre-main) or its recorded
// reference document. Nothing here reads either, and nothing here authorises a
// cutover, admission, release, approval, audit or qualification.
import {openSync, fstatSync, closeSync, readSync} from 'node:fs';
import {inspectPinnedReview,ENFORCED_TARGET,TARGET_IDENTITY_EPOCH,OAIF_2_0_0_DISPOSITION} from '../lab/oaif-review-inspection.mjs';
const [file,pin,...extra]=process.argv.slice(2);
const USAGE="usage: node tools/inspect-oaif-review.mjs <record.json> <independently-pinned-sha256>";
if(!file||!pin||extra.length){console.error(USAGE);process.exit(2);}
console.error("scope: local bytes only, no sibling OAIF checkout is read; enforced review identity "+
 TARGET_IDENTITY_EPOCH+" at commit "+ENFORCED_TARGET.commit+" revision "+ENFORCED_TARGET.revision+
 "; OAIF 2.0.0 candidate cutover "+OAIF_2_0_0_DISPOSITION.consumer_cutover+" and normative admission "+
 OAIF_2_0_0_DISPOSITION.normative_admission+" are unchanged by this run");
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
