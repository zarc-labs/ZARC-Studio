# Host-process IPC campaign

This campaign runs two actual upstream host guest processes and the upstream
portable IPC session admission implementation. It exercises bounded submission,
completion, peer restart, stale generation rejection and post-reopen delivery.
The guest protocol and the IPC admission model are separate mechanisms.
The campaign does not establish hardware mailbox, PCIe, QEMU, physical timing
or production qualification.

On Linux, with Git and C/C++ compilers installed, use a clean ZARC checkout at
the full revision in `runtime/native-host-revision.txt`. From Studio run

```sh
python3 -B runtime/fixtures/native_ipc_campaign.py \
  --source /absolute/path/to/ZARC \
  --revision "$(cat runtime/native-host-revision.txt)" \
  --output /tmp/new-native-ipc-evidence.json
```

The output must be new and outside both checkouts. Inputs and compiler binaries
are hashed before and after the run. The report binds observations to source
revision, compiled artifacts and stdout digest. A failed build, timeout, invalid
observation or changed input produces no success report. This is a fixed
trusted-host campaign, and the report is unsigned. The native executables are
temporary; retain the workflow report and rerun for independent verification.
Native mixed-target transport and hardware IPC require separate provisioned
campaigns.
