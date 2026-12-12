# ZARC upstream verification obligation inventory

The read-only inventory generator joins every controlled upstream requirement, its official verification method, trace identifier and separate clause acceptance text with the existing Studio feature map. Source registers are read from an explicit Git commit and checked against the Studio baseline's recorded byte count and SHA-256. No upstream normative text is copied into the tracked Studio tree. Report is generated as an external artifact.

    python3 -B tools/upstream_obligations.py --source /path/to/ZARC --commit EXACT_COMMIT --output /tmp/upstream-obligations-new.json

Use an immutable commit whose registers match the snapshot. Baseline drift is rejected; reconcile the approved source change before regenerating. The workflow tests missing/duplicate/unknown records and builds the full inventory from the upstream pin.

Every requirement appears, including those without a mapped Studio feature. Existing feature links are candidate links only; no automatic evidence promotion. A method containing Test or Simulation is an execution candidate, not proof it is achievable without hardware. Review, analysis, inspection and conditional test components are kept separate; HIL is an outstanding obligation, not replaceable by synthetic results. Clause criteria require independent assessment. The inventory is a starting point for allocating actual procedures, not an assertion that all requirements are implemented or tested.

## Direct applicability and impact review

`requirements/upstream-applicability.json` has one candidate disposition per pinned requirement and independently scoped clause. Unlike feature-derived links, direct requirement links are explicitly reviewed contributions. `PARTIAL` is not fulfillment; `PENDING` is not exclusion. Run `python tools/upstream_applicability.py` for structural validation and a reverse local-to-upstream index. `--require-complete` withholds success while pending entries remain. Both the upstream snapshot and the Studio register are bound by exact Git blob identity. Any change blocks reuse of this ledger until the basis and affected records are reviewed; this conservative invalidation does not modify authoritative test evidence. The existing pinned-inventory CI workflow checks upstream bytes and publishes both reports. All dispositions remain candidate reviews; no product acceptance or independent approval follows.
