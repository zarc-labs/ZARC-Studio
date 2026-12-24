# ZARC requirement-linked unit campaign

Studio can now plan and execute the official ZARC requirement-linked unit recorder, instead of duplicating test implementations. The plan reads the revision-bound upstream candidate implementation register and lists every requirement and clause, unit selectors, workflow references and the source's bounded scope. It retains a separate unexecuted state; a mapping does not mean coverage or acceptance.

Use separate clean, trusted checkouts and a fresh external output directory:

    python3 -B tools/linked_unit_campaign.py --source /path/to/ZARC --commit EXACT_COMMIT --output /tmp/linked-unit-plan

For a provisioned host, add `--execute` with a different output directory. This invokes the existing ZARC recorder and evidence reader, requires the exact source identity and all obligation IDs, retains the original execution record/logs plus a revision-paired digest report, and distinguishes failing or refused records. Provision the same dependencies as ZARC's record-requirement-execution workflow. The Studio workflow plans automatically and can execute the full campaign via workflow dispatch. Neither operation verifies physical hardware, native target execution, independent review or product acceptance. The upstream pin for the plan is `5fb3c33e011c42ddf763127b75eff42d744ff9e6`, the revision recorded in `requirements/upstream-baseline.json`.
