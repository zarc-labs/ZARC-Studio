# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: © 2027 ZARC Labs
"""Generate and query a synthetic recording with the exact pinned ZARC implementation."""
import argparse
import os
from pathlib import Path
import subprocess
import sys

from reference_zarc_plan import PIN, TREE


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('checkout', type=Path)
    parser.add_argument('output', type=Path, help='New recording file; never overwritten')
    args = parser.parse_args()
    root = args.checkout.resolve()
    output = args.output.resolve()

    def git(*args):
        return subprocess.check_output(['git', '-C', str(root), *args], text=True).strip()

    if git('rev-parse', 'HEAD') != PIN or git('rev-parse', 'HEAD^{tree}') != TREE or git('status', '--porcelain'):
        raise SystemExit('Exact clean pinned ZARC checkout required.')
    if output.is_relative_to(root):
        raise SystemExit('Output must remain outside the upstream checkout.')
    script = '''from engineering.local_exchange import studio_recording as rec
import sys
rows = [dict(source="synthetic-reference", provider="FUNCTIONAL_MODEL", clock="LOGICAL_TICK", domain="reference-ticks", tick=i, signal="ambient-tenths", unit="0.1 degC", value=200+5*i, quality="FUNCTIONAL_MODEL") for i in range(6)]
# A distinct deliberately synthetic replay domain, to exercise non-alignment and exact 64-bit values.
replayed = [dict(source="synthetic-replay", provider="UART_REPLAY", clock="DEVICE_UPTIME_MS", domain="independent-uptime", tick=2**63-2+i, signal="counter", unit="count", value=2**63-2+i, quality="UNVERIFIED_OBSERVATION") for i in range(2)]
sealed = rec.record(sys.argv[1], [iter(rows), iter(replayed)], sys.argv[2], revision_state="MEASURED")
result = rec.query(sys.argv[1])
assert result["matched"] == 8 and not result["truncated"] and result["recording"]["sha256"] == sealed["sha256"]
assert result["observations"][1]["value"] == 2**63-2
print("Upstream record/query accepted 8 synthetic rows; source authentication NOT VERIFIED; acceptance NOT RUN.")
'''
    env = dict(os.environ, PYTHONPATH=os.pathsep.join([str(root / 'src'), str(root)]), PYTHONDONTWRITEBYTECODE='1')
    subprocess.run([sys.executable, '-B', '-c', script, str(output), PIN], cwd=root, env=env, check=True)


if __name__ == '__main__':
    main()
