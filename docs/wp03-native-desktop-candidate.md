# WP03 native desktop candidate — implementation and installation

Status: development candidate; native framework admission, installer qualification and product acceptance NOT RUN. The existing browser/Node host remains the supported current stack. This increment follows ADR-WP03 and does not change the default runtime dependency lock.

## Candidate behavior

The optional Electron main entry starts the existing allowlisted IPv4 loopback server without runtime or storage capabilities, or attaches to an explicitly selected, separately operator-authorized Studio loopback host. Each native workspace is the modern root frontend with its own renderer, camera, browser partition and existing unsaved-edit protection. Native File/Workspace/Window menus open any of the ten perspectives in a separate editable window. Ctrl/Cmd+Shift+N opens another workspace. The native window manager bounds the number of windows to ten, validates starting perspectives and display rectangles, saves display-only state atomically in the application user-data directory, offers explicit restart layout recovery, and clamps windows into available monitor work areas after display events.

The existing browser recovery is opt-in and configuration-only; restoring a native window does not restore all unsaved engineering artifacts or start interrupted operations. Persistent browser partitions are separate per native window; the offline candidate uses a stable local port so that approved browser recovery can be reopened on the same origin. A different host/port has a different origin. The existing authorized workspace store provides compare-and-save revision checking and explicit conflict resolution when operators connect each editor to the same configured host. Independent windows are not yet a shared live engineering session: local edits and selections are not automatically synchronized, the full nested docking reducer is not yet bound to the current DOM, and tabs are not automatically reparented between native windows. The read-only browser popup monitor is intentionally unavailable in the restricted native candidate; open a native measurement window from the Workspace menu.

## Security boundary

No preload, custom renderer IPC, arbitrary command execution, Node integration, webviews, external navigation or permission grants. Context isolation and Chromium sandbox are enabled; the exact operator-selected loopback origin is the only admitted HTTP origin. Blob/local data image exports use the native save dialog; project file inputs use the existing bounded project parsers. The renderer never receives the offline host's random token. When attaching to an authorized host, enter its operator token only in the existing explicit connection UI. Do not select an arbitrary third-party local server or pass a token in a URL. Native document associations and host-level file-picker integration remain pending. A candidate is not a security certification.

## Development launch

Prerequisites: a reviewed checkout, Node 22, cached locked npm dependencies, and a separately verified, supported Electron distribution matching the host OS/architecture. No Electron dependency is installed automatically; its runtime, Chromium/Node inventory, notices and comparative measurements must be admitted before qualified distribution.

1. Run npm ci --ignore-scripts in the checkout.
2. Launch the reviewed Electron executable with the checkout root as its app argument, or run npm run start:desktop-candidate when that executable is already on PATH. The script was renamed from start:desktop and stays candidate-only: Electron is not an admitted dependency (no electron entry exists in package.json or package-lock.json) and binary admission is pending, so this launch path has not been executed here and is NOT_QUALIFIED. The browser workspace (`npm start`) plus the Node loopback host (`npm run start:workspace`) remain the product surfaces; see desktop/README.md.
3. For an offline native reference, use the default port 8760 or append --port=8761. An occupied port is a startup error, never a fallback to an unknown server.
4. To use native runtime/storage capabilities, start the existing trusted host with the explicit operator flags already documented by that host. Then launch the candidate with --studio-url=http://127.0.0.1:PORT/ (substitute the actual port); authorize individual services in the current frontend. This candidate does not start or stop a separately managed runtime host.

## Executable packaging recipe

The operator-only tools/package-native.py script stages an exact Git revision using git archive, installs only the locked cached npm dependencies with lifecycle scripts disabled, verifies an explicitly supplied official Electron ZIP SHA-256, preserves the runtime notice files, and writes a per-build inventory and output digest. No network download, publishing, signing, or automatic update is performed.

Run on the actual target OS with Python 3.12+, Git, npm and the cached lock dependency. Supply a reviewed, exact source revision and the independently verified official Electron ZIP digest:

```sh
python tools/package-native.py --target linux-x64 --revision FULL_GIT_SHA --runtime-zip /path/to/electron-vX.Y.Z-linux-x64.zip --runtime-sha256 TRUSTED_SHA256 --runtime-admission /path/to/owner-reviewed-admission.json --output-dir dist
```

Targets: linux-x64/linux-arm64 (dpkg-deb, .deb and desktop launcher); windows-x64 (NSIS makensis, user-level installer and exact-file uninstaller); macos-x64/macos-arm64 (hdiutil, unsigned .dmg candidate). Substitute actual target, archive and digest; the script refuses a cross-OS build or mismatched archive name/digest. Install on disposable target test machines only after inspection. Linux requires a functioning Chromium sandbox and applicable distribution libraries; do not disable sandbox. Windows/macOS signing and notarization are not available and are not represented as complete. No document associations are registered.

The package recipe records pinned input artifacts and uses the source revision timestamp for Debian metadata, but bit-for-bit reproducibility across packaging toolchains is not demonstrated. Electron internal component versions and full binary SBOM, independent redistribution review, native signing and trusted signed release manifests remain release gates. The candidate uses manual reviewed reinstall, not an auto-updater; do not trust a package digest from the same untrusted download source alone.

## Verification

Run node --test tests/desktop-workspace-layout.test.mjs tests/native-window-manager.test.mjs tests/native-session.test.mjs and python tests/test_native_package.py. These exercise layout transactions, simulated native event/permission behavior, independent partitions, operator-confirmed close, monitor removal, persistent display-only records, malformed/oversized/linked storage rejection, safe archive paths, dependency inventory and an actual Debian package build using fixture bytes.

Executed locally in Node 22.16.0: 11 JavaScript tests passed. Python packaging: 3 tests passed, including dpkg-deb fixture build and package inspection. Syntax check of native-shell.mjs and package-native.py passed. The fixture package is not a ZARC Studio executable. Full checkout is still DNS-blocked and Electron is not installed here. Real renderer/OS windows, monitor hotplug, crash and unsaved recovery, actual installer output, target OS installation/uninstallation, GPU and full regression verification are NOT RUN. No GitHub Actions completion awaited. No controlled requirement promoted.

Remaining: bind nested docking to the actual DOM and native window manager, retain authoritative engineering project/session and artifact identity across windows, synchronize selection and conflict-visible shared edits, support safe native document associations and complete scratch recovery, admit exact native runtime and distribution notices, execute target-platform security/packaging/performance tests, implement and qualify signed update verification and release infrastructure.

## Saved-project selection increment

An operator may connect multiple native perspectives to the same explicitly authorized workspace host, load the same stored project, and opt into shared ECU selection in Project Studio. The host checks the exact stored revision, active project index and admitted ECU ID; unsaved or foreign revisions do not participate. Selection remains transient presentation state, not an engineering change. Refocusing an editor checks its saved revision and invalidates a stale binding without replacing local edits. No automatic merge or scratch synchronization is claimed. Three isolated core selection tests passed locally; full host/browser and native-window integration remain NOT RUN.

## Native document association increment

See docs/wp03-native-document-associations.md for the narrowly scoped owned-host import window and per-platform association configuration. Ordinary windows and externally selected local hosts still have no preload. This supersedes the earlier candidate statements that document associations and all preload bridges were absent. Qualification remains NOT RUN.

## Explicit native shared workspace increment

See docs/wp03-native-shared-workspace.md. Owned-host launch may now explicitly select a local durable workspace store. Only those managed windows receive the narrowly scoped storage-only preload; ordinary unconfigured and external-host windows remain unchanged. Actual native integration remains NOT RUN.

## Binary admission and reproducibility increment

Packaging now requires --runtime-admission, an independently owner-reviewed seven-field binary admission JSON matching the exact Electron release, platform, architecture, digest and official archive URL. The packager invokes validateBinaryAdmission from the reviewed source revision. The validator checks shape, not actual owner approval. It binds the declared notice names and hashes to unique extracted files, requires Electron LICENSE and LICENSES.chromium.html, and preserves verified notice copies inside the resources directory (including the macOS app bundle). The inventory records the supplied admission, copied notice digests and deterministic staged app tree fingerprint before the inventory itself is added. The source dependency licence report also travels with the app. No binary admission record is generated by the packager.

Verification: seven Python packaging tests passed locally, including three new tests of admission binding using a fixture validator, notice-byte validation, staged payload identity and two byte-identical Debian fixture packages. Real Electron archives, the actual policy subprocess integration on a full checkout, real platform packages, full transitive runtime SBOM, redistribution approval, native signing and bit-for-bit application build reproducibility are NOT RUN or outstanding. No production release is authorized.
