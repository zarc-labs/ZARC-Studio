# Paired native host gate

This executable gate complements the existing runtime bridge, QEMU, Renode, lockstep and browser workflows. It runs seven existing actual-native tests with an explicit upstream checkout, refuses skipped or missing tests, captures TAP and native artifacts, and identifies both revisions and the requirements manifest. It is not complete virtual validation or requirement acceptance.

On Linux with the existing bridge prerequisites, use a clean committed Studio checkout and a separate trusted ZARC checkout:

    python3 -B tools/paired_native.py --source /path/to/ZARC --commit EXACT_40_HEX_COMMIT --output /tmp/paired-evidence-new

The paired-native workflow also supports a manually chosen exact trusted ZARC commit. The default candidate at creation is 5d0c7ecd28697687b962c8a6528649f6e00806e6. A failure at a new revision is a compatibility finding, not grounds to silently select an older revision or substitute synthetic output. This gate alone does not permit removing any existing native providers or legacy Studio paths.
