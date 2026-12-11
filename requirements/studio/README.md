# Requirements explorer (Agent 10, initial slice)

Run `npm start` from the repository root and visit `http://127.0.0.1:8760/requirements/studio/`. The standalone browser view reads the existing register, trace, evidence, feature and pinned upstream baseline JSON. It supports text/domain/gap filtering, requirement detail, feature-to-upstream visibility, CSV and JSON reports. It does not modify any record or submit approvals. Run `node --test tests/requirements-explorer.test.mjs`.

The model rejects duplicate IDs, contradictory trace records, orphan evidence, and unknown feature links. Missing links and records are separately visible. Feature links do not establish allocation or test coverage; source hashes are displayed but not reverified here. The authoritative integrity validators remain in tools/register.py and tools/baseline.py.

Scope: initial implementation slice for RST-001, RST-010/011, RST-014/015, RST-016/017, RST-030/031 and read-only baseline protection. Not a claim that those tasks are complete. Editing, version history, controlled approval, ReqIF import/export, baseline comparison, change impact, signature verification, UI shell integration and independent acceptance remain open. No task, feature, or requirement status is promoted by this change.
