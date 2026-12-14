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
