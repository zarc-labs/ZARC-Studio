/* SPDX-License-Identifier: MIT */
import {test} from 'node:test';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
test('offline ODX/PDX metadata subset and negative fixtures',()=>{
 const python=process.platform==='win32'?'python':'python3';
 execFileSync(python,['-B',fileURLToPath(new URL('./diagnostic_odx_test.py',import.meta.url))],{stdio:'inherit',timeout:15000});
});
