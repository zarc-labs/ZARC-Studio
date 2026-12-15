# WP03 candidate release verification

This is a manual, offline, fail-closed verification step for native candidate packages. It is not a platform signature, production updater or authorization to install. It reuses the established RSA-PSS/SHA-256 artifact verifier. No private signing keys, downloader or automatic installation are included.

The release authority prepares the exact UTF-8 manifest bytes with schema 1, product "ZARC Studio", channel "candidate", an integer monotonically increasing sequence, issuedAt and expiresAt (Unix milliseconds; maximum lifetime 90 days), full sourceRevision (40 lowercase hex), and artifacts (one per supported target, maximum five). Each artifact specifies target, filename, bytes, sha256 and inventorySha256. Names must match the package-native.py outputs: zarc-studio-<12-char revision>-<target>-unsigned.<exe|deb|dmg>. The inventory is the matching .inventory.json sidecar. Hash the actual post-build files. Sign the manifest's exact bytes with the separately controlled release signing key using RSA-PSS/SHA-256, salt length 32. Deliver the raw detached signature and DER SPKI public key; the operator must obtain the key SHA-256 through an independently trusted channel, not the package download location.

Run with Node 22 on the operator's trusted machine:

    node tools/native-release.mjs --manifest release.json --signature release.sig --key release-key.der --key-sha256 TRUSTED_PIN --target linux-x64 --minimum-sequence LAST_ACCEPTED_SEQUENCE --artifact EXACT_PACKAGE --inventory EXACT_INVENTORY

Set the sequence floor to the independently retained last accepted sequence (0 only for first admission); do not reset it merely to accept an older artifact. The verifier checks the trusted pin, detached signature, expiry, sequence, platform, filename, package size and streaming SHA-256, inventory hash and its candidate status/source identity. It refuses linked or changing inputs and never launches them. Retain the JSON receipt and recheck bytes immediately before any separately authorized installation. Files can change after the verification process exits; the receipt is not a filesystem lock. A successful receipt says VERIFIED_CANDIDATE_BYTES_ONLY, platformSigning NOT_SIGNED and acceptance NOT RUN.

Qualification gates: approved release key custody/rotation/revocation, independently retained sequence floor, authenticated distribution and signed native platform packages, target-platform installer/upgrade/rollback and atomic automatic update lifecycle remain outstanding. Do not configure production automatic updates based on this candidate verifier.

Verification: four Node 22.16.0 tests executed using locally generated ephemeral RSA keys and fixture bytes; all passed. Tested positive validation, bad key pin, expired and non-increasing sequences, wrong platform, tampered manifest/package/inventory, invalid and duplicate targets, path input, inconsistent inventory and linked artifacts. No real release signing or installation was performed.

## Windows candidate coexistence

New unsigned Windows candidate installers use the full reviewed source revision
under the per-user candidate installation directory. The generated installer
refuses an already existing destination before copying files. Each revision has
its own desktop shortcut, and its uninstaller removes only its own enumerated
files and shortcut. The existing conditional association cleanup is retained:
an older uninstaller must not remove a newer candidate's association. A prior
installed revision remains available for a separately authorized manual recovery;
this does not authorize installing a downgraded or unverified artifact.

No automatic update, user-data migration/rollback, platform signing or actual
Windows install/upgrade/uninstall test is asserted by the generator regression.
Preserve separately backed-up compatible workspaces before selecting any prior
revision. The installer remains a candidate and the existing signed-manifest
sequence and admission requirements remain in force.

## Linux candidate identity and desktop runtime evaluation — 2026-12-15

The existing Debian generator assigned every source and Electron runtime the same
package version, `0.3.0~draft`. It now derives the version from the source commit
timestamp, full source revision and full admitted runtime SHA-256. Digest digits
0–9 map bijectively to g–p (a–f unchanged), avoiding Debian numeric-run comparison
ambiguity; the original hexadecimal identities remain in the build inventory.
The package name and installation location are unchanged. Linux candidates do
not coexist in the same package slot, and a distinct version is not an approval
sequence, authorization to downgrade, or qualified rollback. The signed release
manifest and independently retained sequence floor remain authoritative.

Scoped fixture evidence: Python 3.13.5, Linux x86-64, dpkg-deb 1.22.22. Six
isolated tests of the reconstructed generator functions passed: reproduce old
version ambiguity, distinct source/runtime identities, Debian comparison of
digest digit runs, reproducible fixture package bytes, amd64/arm64 metadata and
launcher extraction, and invalid input refusal before staging mutation. No actual
Electron runtime, installer, target ARM hardware, package manager installation,
upgrade, rollback or clean uninstall was executed. The complete checkout suite
remains NOT RUN in this preparation environment. Added regressions retain the
existing fixture packaging and admission tests.

Electron 45.7.0 (2026-12-09; Chromium 156.0.8078.129, Node 24.23.0) is an
appropriate candidate for exact-artifact review as of 2026-12-15, not an admitted
binary. See https://releases.electronjs.org/release/v45.7.0 and
https://www.electronjs.org/docs/latest/tutorial/application-distribution/.
The existing manual packager follows the upstream prebuilt-binary composition;
retain the current browser/Node default and avoid adding Forge or a new runtime
package before evidence warrants it. The upstream supported-release policy
requires tracking maintenance of the selected major; recheck current patch
availability before admission. No version or archive digest is approved here.

Windows x64, Linux x64 and Linux arm64 are existing package targets. Windows
arm64 remains a host-matrix candidate without a package target. Before native
release, obtain and independently review exact official runtime archive bytes,
source URL, SHA-256, Electron and Chromium notices, complete third-party notice
inventory, dependency and asset distribution rights, and owner admission per
platform/architecture. Record exact Electron/Chromium/Node and build toolchain
identities, OS and hardware minima, offline cache evidence, launch and native
window/document journeys, dependency compatibility, clean install, upgrade,
rollback, uninstall and signed distribution verification. Linux distribution
library availability and sandbox compatibility require actual target testing.
No runtime added to package.json or lockfile; product acceptance NOT RUN.
