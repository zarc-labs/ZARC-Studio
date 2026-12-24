// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import { test } from 'node:test';
import { execFileSync } from 'node:child_process';
import { requirePython } from './python-bridge.mjs';

test('criterion and record provenance validation on isolated fixtures', () => {
  // This .test.mjs suite BRIDGES to Python: it is one of the suites the runner's honesty
  // note records. requirePython() resolves PYTHON when set and otherwise the platform
  // interpreter, so a missing one is an actionable failure rather than a raw ENOENT.
  const python = requirePython({ suite: 'tests/register-provenance.test.mjs', script: 'tests/test_register_provenance.py' });
  execFileSync(python, ['tests/test_register_provenance.py', '-v'], { stdio: 'inherit' });
});
