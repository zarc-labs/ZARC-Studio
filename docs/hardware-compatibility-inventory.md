# CTL-011 — candidate target hardware compatibility inventory

Run `python tools/hardware_compatibility.py` from the repository root.
This deterministic, read-only view projects the existing owner-directed native
hardware portability record and binds the output to its exact SHA-256 digest.
It keeps hardware classes, instruction sets and optional accelerators separate
rather than inventing supported board combinations. No host configuration or
hardware is selected, accessed, controlled or qualified.

Every candidate starts unqualified. Actual board/revision, driver, SDK,
toolchain, configuration, workload, physical and independent evidence remain
open. Use the existing upstream configuration-bound capability maturity and
lifecycle routes for qualification; this view is not a second authority.
Host platform support remains the separate CTL-012 view.

Repeat the report and compare its output; exercise refusal paths with
`python -m unittest discover -s tests -p test_hardware_compatibility.py -v`.
This initial inventory is not completion of physical hardware compatibility.
