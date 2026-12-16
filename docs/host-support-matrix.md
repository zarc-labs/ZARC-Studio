# Candidate host support inventory — CTL-011 / CTL-012

Generate the read-only, deterministic machine-readable projection of the existing
[CR-011 host support direction](governance/cr-011-host-support-direction.json)
and [platform stack assessment](platform-stack.md):

```sh
node tools/host-support-matrix.mjs
node --test tests/host-support-matrix.test.mjs
```

The report retains the six selected Linux, Windows and macOS x86-64/ARM64
candidate combinations, exact source SHA-256 digests, declared allocations and
unallocated fields. It identifies missing hardware minima, browser/GPU
requirements, dependency/cache policy and configuration evidence without
inventing values. It is not a declaration of supported hosts. The current
source explicitly records all six candidates as unassessed and onboarding not
run. The projection refuses changed qualification or evidence state pending
review of the new source; it does not promote requirement or task verdicts.

Measured host compatibility, clean-machine installation and timing,
hardware minima, OS-specific behavior and independent acceptance remain open.
This increment implements the reproducible inventory, not those external
qualification activities.
