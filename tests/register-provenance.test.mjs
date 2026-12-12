// SPDX-License-Identifier: MIT
import { test } from 'node:test';
import { execFileSync } from 'node:child_process';

test('criterion and record provenance validation on isolated fixtures', () => {
  const python = process.env.PYTHON ?? 'python';
  execFileSync(python, ['tests/test_register_provenance.py', '-v'], { stdio: 'inherit' });
});
