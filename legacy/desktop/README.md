# Legacy desktop compatibility application

The original Tk engineering desktop and its two regression modules are transferred from ZARC commit `d539364134d053e6cfa90414160c538985fdb836`. Relative imports now address the upstream product services explicitly, and test patch targets address the relocated module. No change to native-provider algorithms or evidence semantics is intended. Original source blob IDs: `src/engineering/local_exchange/studio_desktop.py`: `5f9934fcaa3676df86bf09e4213bc7458e8cda6d`; `tests/local_exchange/test_studio_desktop.py`: `124a514ba253cb6ee320065276af1f882cf32b58`; `tests/local_exchange/test_studio_recording_gui.py`: `0bccb79ad63cc1c0fcd2a4b9fea20e6eba9e2422`. All transferred code remains MIT licensed.

Use separate trusted clean checkouts and a Python installation with Tk:

    python3 -B legacy/desktop/launch.py --source /path/to/ZARC --commit ZARC_COMMIT --studio-commit STUDIO_COMMIT --check

Remove `--check` to open the desktop. Both commits must match their checkout HEADs. The launcher checks imports and interpreter availability; it does not claim GUI execution on `--check`. The original unit and provisioned GUI journey remain in CI. The modern Studio Lab is the primary application; this compatibility view preserves earlier project and recording workflows while modern integration proceeds.

The old ZARC installer, portable source pack and entry points remain available until their revision-paired equivalents and native/toolchain dependencies are independently verified. Do not remove ZARC's product providers or attest product acceptance on the basis of GUI tests.
