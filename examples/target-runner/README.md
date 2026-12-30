# Local native target campaigns

Run `node examples/target-runner/target-runner.mjs CONFIG.json` on a provisioned Linux host.
Use absolute paths and a clean ZARC checkout. The configuration needs provider
(`qemu` or `renode`), commit (full ZARC SHA), source, workspace (pinned west
workspace), sdk, output (new directory outside source). QEMU additionally needs
arm, rv32 and rv64 executable paths. Renode needs renode (installation directory).

The launcher invokes ZARC's existing mixed QEMU campaign or Renode smoke lab.
See ZARC's simulation/renode/virtual-lab.md and
simulation/providers/runtime-qemu/run-mixed.sh for pinned prerequisites.
The launch report records exit status. Inspect the campaign artifacts for
per-target evidence. The two providers run independently.

Run planning tests with `node --test examples/target-runner/target-runner.test.mjs`.
