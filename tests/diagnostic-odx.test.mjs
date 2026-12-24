/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
import {test} from 'node:test';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {requirePython} from './python-bridge.mjs';
test('offline ODX/PDX metadata subset and negative fixtures',()=>{
 // This .test.mjs suite BRIDGES to Python: it is one of the suites the runner's honesty
 // note records. requirePython() names the missing interpreter instead of letting
 // execFileSync throw a raw ENOENT, and fails closed rather than skipping.
 const python=requirePython({suite:'tests/diagnostic-odx.test.mjs',script:'tests/test_diagnostic_odx.py'});
 execFileSync(python,['-B',fileURLToPath(new URL('./test_diagnostic_odx.py',import.meta.url))],{stdio:'inherit',timeout:15000});
});
