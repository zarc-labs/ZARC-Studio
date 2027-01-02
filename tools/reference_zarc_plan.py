# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: © 2027 ZARC Labs
"""Produce a not-run plan using the actual pinned ZARC interface. No native run."""
import argparse
import os
from pathlib import Path
import subprocess
import sys

PIN = 'e958fe66aa407bda2f9157cc48615257f89bee61'
TREE = 'cea985972681a52bfe6149fb30f17ce25007a1f8'


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('checkout', type=Path)
    args = parser.parse_args()
    root = args.checkout.resolve()

    def git(*args):
        return subprocess.check_output(['git', '-C', str(root), *args], text=True).strip()

    if git('rev-parse', 'HEAD') != PIN or git('rev-parse', 'HEAD^{tree}') != TREE or git('status', '--porcelain'):
        raise SystemExit('Exact clean pinned ZARC checkout required.')
    # Use the actual producer and canonical serializer, not a local model or
    # equivalent-looking generated record. The selected interface only plans.
    script = '''from engineering.local_exchange.studio_project import SCHEMA, project, plan
from engineering.local_exchange.serialization import canonical_bytes
import sys
value = project(dict(schema=SCHEMA, name="Virtual SDV planning reference", source_commit=sys.argv[1], cases=["vehicle-baseline", "vehicle-revised"], timeout=300))
sys.stdout.buffer.write(canonical_bytes(plan(value)) + b"\\n")
'''
    env = dict(os.environ, PYTHONPATH=os.pathsep.join([str(root / 'src'), str(root)]), PYTHONDONTWRITEBYTECODE='1')
    subprocess.run([sys.executable, '-B', '-c', script, PIN], cwd=root, env=env, check=True)


if __name__ == '__main__':
    main()
