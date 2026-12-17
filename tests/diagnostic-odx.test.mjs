/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
import {test} from 'node:test';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
test('offline ODX/PDX metadata subset and negative fixtures',()=>{
 const python=process.platform==='win32'?'python':'python3';
 execFileSync(python,['-B',fileURLToPath(new URL('./test_diagnostic_odx.py',import.meta.url))],{stdio:'inherit',timeout:15000});
});
