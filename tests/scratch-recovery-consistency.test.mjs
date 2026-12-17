/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {createScratchRecovery} from '../studio/scratch-recovery.mjs';

test('restore rechecks reviewed bytes after workspace inspection',()=>{
 const checkpoint={version:1,workspace:'{}',projects:[null]};
 let raw=JSON.stringify(checkpoint),change=false;
 const storage={getItem:()=>raw};
 const recovery=createScratchRecovery(storage,()=>{if(change)raw='new checkpoint';return 1;});
 assert.deepEqual(recovery.restore(raw),checkpoint);
 const reviewed=raw;change=true;
 assert.throws(()=>recovery.restore(reviewed),/changed during review/);
 assert.equal(recovery.retained(),'new checkpoint');
 assert.equal(recovery.enabled(),false);
});
