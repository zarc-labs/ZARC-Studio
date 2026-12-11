# Optional host MDF 4.10 exchange evaluation

The Studio recording schema is not the historical ZARC bench/thermal schema. The original host exporter (ZARC #109, #116, #124) is absent at upstream revision `9800eea6666e158f48b291eda43d99078f0bb36e`. Reuse its writer/independent-reader approach, not its incompatible channel schema.

This optional tool is a development-only, offline exchange profile. It is not part of Studio's application, default installation, runtime bridge, or shipped dependency set. The optional libraries are pinned to the historical evaluation versions `asammdf==8.8.26` and `mdfreader==4.5`, in separate explicitly provisioned Python environments. The dedicated evaluation workflow provisions them only on an ephemeral CI runner and records their resolved dependency inventories. Production admission, license and redistribution review remain owner decisions; this is not a binary admission. No installation or download occurs during a Studio launch.

With Node 22 available, run the dependency-free projection tests:

```sh
python -m unittest discover -s tests -p test_measurement_mdf.py
```

With the explicitly provisioned writer and reader environments, respectively:

```sh
python tools/measurement_mdf.py export recording.json new-bundle
python tools/measurement_mdf.py verify new-bundle
```

The existing Studio validator admits JSON and canonical CSV; the MDF profile additionally limits canonical input to 2 MB, requires at least one retained event and limits each clock domain to a 24-hour relative span. It refuses to overwrite an existing destination. A bundle contains `recording.json` (the complete authoritative validated recording), `measurement.mf4` (numeric projection), and `manifest.json` (both SHA-256 digests, exact catalog key mapping, identity, provenance, loss and quality codes). The manifest is published last; its digest checks bind the pair but are not authentication or a signature. Only verify locally generated trusted bundles; arbitrary third-party MDF import and external source authentication are not implemented.

Each signal's observation group carries sequence, exact integer domain timestamp, quality and value presence. A separate value group contains only present numeric/boolean values, with matching sequence, time and quality. Missing values are not filled with zero. String values remain in canonical JSON, as do event labels, communication identities and full typed envelopes. Non-signal groups carry the original observation sequence, domain time, quality and event-kind code. Unverified values are not valid measurements. The per-group time master is relative to that domain's earliest retained event, not to another clock. No cross-clock synchronization, transport-loss inference or interpolation is asserted. Exact timestamps, duplicate times, source revision, session, quality and evicted event/signal counts remain recoverable from the canonical JSON.

The writer checks every numeric channel and time master with its own reader before publishing. The independent consumer verifies the manifest and compares every channel's type, unit, data, and relative time with the projection of the validated canonical recording, rejecting mismatched bundles. This is cross-library verification of the **defined projection**, not ASAM certification, native telemetry acquisition, independent human review, or physical qualification. The test fixture is synthetic and includes distinct clock domains, a retained suffix, duplicate times, invalid/absent samples, unverified values, strings, boolean and large exact integer data. Retain the JSON and manifest with the MF4; the MF4 alone is intentionally not a lossless Studio archive.
