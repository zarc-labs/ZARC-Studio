# Upstream candidate verification allocation

Use the existing ZARC partial candidate implementation links rather than inventing mappings. The generator extends the full read-only obligation inventory with revision-bound source, design and test paths, exact unit-test identities and active workflow selector metadata. Each path is checked against the selected commit's tracked blobs. Baseline drift fails closed. Retired workflow records are historical, not executable selections.

    python3 -B tools/upstream_candidate_plan.py --source /path/to/ZARC --commit EXACT_COMMIT --output /tmp/candidate-plan-new.json

CI selects the adopted upstream revision `5fb3c33e011c42ddf763127b75eff42d744ff9e6`, which
`tests/upstream-pin-consistency.test.mjs` keeps identical to `source.commit` in
`requirements/upstream-baseline.json`. This is a reusable test planning artifact, not proof of Studio support, execution, hardware independence or acceptance. The linked upstream procedures are partial. Run admitted procedures using the existing Studio/native gates and review actual outcomes and remaining scope before changing evidence.
