# CTL-023 — safety applicability register view

Run `python tools/safety_applicability.py` from the repository root.
The output is a deterministic, read-only register view bound by SHA-256 to
the existing CR-001 owner direction and standards applicability register.
It includes all nine candidate safety work products and the two selected
functional-safety / intended-functionality standard entries (STD-001 and
STD-003). It does not duplicate or change the controlled inputs.

The reference scope remains virtual development. All work-product applicability
assessments, execution and independent review remain open; the command refuses
changed scope, missing or duplicate rows, and changed verdicts instead of
implicitly interpreting a revised policy. A later policy change requires an
explicit review of the projection. No standard edition is selected by this
tool, no reviewer is appointed, and no product classification or acceptance
is inferred. Cybersecurity and regulatory applicability are separate reviews.

Repeatable check:
`python -m unittest discover -s tests -p test_safety_applicability.py -v`.

This is a candidate CTL-023 implementation, not a completed independent
configuration assessment or a change to the controlled task verdict.
