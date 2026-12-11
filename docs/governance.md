# Governance

## Authority hierarchy
1. Upstream ZARC approved normative records for ZARC-native claims (pin exact reviewed revision; active terminology revision pending approval).
2. Studio approved register (currently draft) and approval record for Studio product obligations.
3. Versioned contracts and approved ADRs for realization.
4. Generated documents, examples and code are subordinate; conflicts trigger review, not silent edits.
## Change control
Propose change with affected IDs, rationale, risk, compatibility, tests and scope. Preserve IDs and history; retire rather than reuse. Owner reviews significant scope, safety, license and architecture decisions. Verify generated publications, schema versions, trace and evidence. Approve with named authority and exact manifest; tag only after gates. No fabricated signature. Preserve prior history and unrelated repositories. Requirement verdicts follow the ladder enforced by `tools/register.py`: DRAFT, TESTED (a complete internal evidence record) and ACCEPTED (named owner approval with a manifest digest). The agent may record TESTED evidence; it may not sign ACCEPTED.
## Implementation task control
The master directive is a supplied assignment, not an approved ZARC baseline. It is preserved byte for byte in `requirements/studio-directive.md`, and `requirements/tasks.json` imports every identified task with the same identifier, phase, priority and wording; `tools/tasks.py` rejects a register that drops, renumbers, rewords or reclassifies any of them. `ZARC_STUDIO_MASTER_TODO.md` and `docs/studio-progress.md` are generated from that register, so task counts are computed rather than typed. Task status is subordinate: a task may name the Studio requirements it realises, but it can never promote one. A task claiming TESTED needs a recorded command that passed and must point at requirements already at TESTED or above; ACCEPTED needs the same named owner approval the requirement ladder needs, and the agent never signs it. Blocked and not-applicable tasks are never counted as implemented.
## Baseline control
The upstream registers are recorded by `tools/baseline.py` into `requirements/upstream-baseline.json`: counts, artefact digests, git blob pins and the approval state, all taken from one commit. `docs/upstream-baseline.md` is published from that snapshot and fails validation if edited by hand. Because the recorded state is `PENDING` with a null signer, no Studio document may describe those requirements as approved; a later upstream approval is a new snapshot, not an edit. Re-recording against a changed upstream requires a stated reason in the pull request, and CI proves the offline checks without a checkout.
## Licensing
The upstream README declares MIT for ZARC. Studio license selection and any patent terms require explicit owner review; this package makes no relicensing or third-party license grant. Do not include proprietary assets without permission.
