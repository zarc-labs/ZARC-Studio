# Governance

## Authority hierarchy
1. Upstream ZARC approved normative records for ZARC-native claims (pin exact reviewed revision; active terminology revision pending approval).
2. Studio approved register (currently draft) and approval record for Studio product obligations.
3. Versioned contracts and approved ADRs for realization.
4. Generated documents, examples and code are subordinate; conflicts trigger review, not silent edits.
## Change control
Propose change with affected IDs, rationale, risk, compatibility, tests and scope. Preserve IDs and history; retire rather than reuse. Owner reviews significant scope, safety, license and architecture decisions. Verify generated publications, schema versions, trace and evidence. Approve with named authority and exact manifest; tag only after gates. No fabricated signature. Preserve prior history and unrelated repositories. Requirement verdicts follow the ladder enforced by `tools/register.py`: DRAFT, TESTED (a complete internal evidence record) and ACCEPTED (named owner approval with a manifest digest). The agent may record TESTED evidence; it may not sign ACCEPTED.
## Licensing
The upstream README declares MIT for ZARC. Studio license selection and any patent terms require explicit owner review; this package makes no relicensing or third-party license grant. Do not include proprietary assets without permission.
