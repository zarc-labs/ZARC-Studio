/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {recoverWindowBounds} from '../core/desktop-layout.mjs';

test('display recovery rejects sparse and invalid work areas instead of silently ignoring them',()=>{
 const primary={x:0,y:0,width:100,height:100},requested={x:90,y:90,width:30,height:30};
 assert.deepEqual(recoverWindowBounds(requested,[primary]),{x:70,y:70,width:30,height:30});
 const missing=Array(2);missing[0]=primary;
 assert.throws(()=>recoverWindowBounds(requested,missing),/Invalid desktop layout/);
 assert.throws(()=>recoverWindowBounds(requested,[primary,null]),/Invalid desktop layout/);
});
