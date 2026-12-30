# Supplier contract campaign
The demonstration compares two independently encoded synthetic speed providers against the same versioned consumer. The workbench panel supports replacement, sample delivery, contract checks and JSON export. The consumer retains its state across replacement. Unsupported versions are rejected before replacement.

The decimal provider encodes integer decimetres per second. The milli provider encodes integer millimetres per second. Adapters normalize both to metres per second. The campaign exercises representative values including boundaries. Decimal precision is 0.1 m/s. The published vectors use values representable by both providers. Consumer checks reject stale, repeated, invalid or out-of-range data.

Run `node --test tests/vendor-contract-campaign.test.mjs`. The report identifies synthetic origin, provider versions, raw packets, normalized observations and replacement verdicts.

These providers are first-party synthetic implementations. No independent supplier certification, physical bus, OEM compatibility or native execution is established by this campaign. Native vendor adapters require separately admitted interfaces and provisioned evidence.
