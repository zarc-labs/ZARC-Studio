# SDV native evidence gate

The `SDV native evidence gate` workflow is available through manual dispatch
and `workflow_call`. It reuses the existing runtime bridge, ARM grant and
lockstep provisioning workflows. The optional firmware switch defaults to
enabled. Disabling it runs the host gate only and makes no firmware claim.
The workflow does not confer acceptance, qualification or physical hardware
verification.

## Host gate

The job checks out the exact upstream revision in
`runtime/native-host-revision.txt` outside the Studio tree. It provisions the
existing namespace policy and runs the existing real-process cancellation,
timeout and detached-child cleanup tests. It then executes the paired host
campaign and native-service session. Both source trees must be clean and retain
their revisions during execution. Provisioning can require network access.

The independent retained-byte audit requires the paired report, TAP output,
all expected completed session identities and matching provider digests. It
checks the retained native-service executable and native core scenario
executables and raw captures against their reported hashes. Expected origins
are fixed by profile. Skipped tests, altered files, missing sessions and
revision mismatches fail the gate. The host audit does not authenticate the
producer or prove physical transport, target qualification, or acceptance.
The existing runtime tests additionally verify their profile-specific
observations during execution.

## Run locally

On Linux with Node 22, Python 3.12, Git, C/C++ tools, CMake/CTest and a
separate clean upstream checkout, set `ZARC_SOURCE` to that checkout and
`ZARC_COMMIT` to the exact recorded revision. Use a fresh output directory
outside both repositories.

```sh
python3 -B tests/test_native_evidence_audit.py
ZARC_TEST_NAMESPACE=1 python3 -B tests/test_runtime_bridge.py
python3 -B tools/paired_native.py --source "$ZARC_SOURCE" --commit "$ZARC_COMMIT" --output /tmp/sdv-native
ZARC_RUNTIME_EVIDENCE=/tmp/sdv-native/native node --test --test-reporter=tap --test-name-pattern='^revision discovery and actual native runtime session$' tests/runtime-bridge.test.mjs
python3 -B tools/native_evidence_audit.py --root /tmp/sdv-native --studio "$(git rev-parse HEAD)" --zarc "$ZARC_COMMIT"
```

The namespace tests require a functioning bubblewrap PID/network namespace
and the applicable host policy. The firmware workflows have additional pinned
toolchain requirements described in [runtime setup](../runtime/README.md).

## Reading the result

| Verdict | Meaning |
| --- | --- |
| PASS | Required host run and retained-byte checks passed |
| INFRASTRUCTURE_FAILURE | Provisioning, source identity or report availability failed |
| TIMED_OUT | The paired native campaign exceeded its deadline |
| EXECUTION_FAILURE | The campaign or its assertions failed |
| EVIDENCE_FAILURE | Required retained evidence was missing or inconsistent |

An execution failure requires diagnosis before attributing it to a product
defect. The uploaded host artifact includes the classification and whatever
evidence was produced. Firmware workflows retain their own artifacts and
verdicts. A successful host audit alone cannot establish mixed-target native
execution or physical hardware behavior. Inspect each workflow job and its
evidence for the exact tested revisions.
