# Platform support matrix report — CTL-012 candidate

Run from the repository root:

```sh
node tools/host-support-matrix.mjs
node --test tests/host-support-matrix.test.mjs
```

The report projects the existing owner-directed CR-011 candidate matrix and
platform-stack record without introducing a second editable host inventory.
It enumerates the six OS/architecture targets and missing qualification fields,
and distinguishes the development toolchain from evidence of host support.
It refuses incomplete or duplicate targets and unreviewed qualification claims.
The current report does not establish hardware minima, installer behavior,
offline operation, measured performance, or product acceptance. New host
qualification evidence requires a reviewed update to the reporting contract.
No requirement or task verdict is advanced by this candidate.
