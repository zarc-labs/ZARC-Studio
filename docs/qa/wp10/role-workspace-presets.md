# STU-UX-001 role workspace preset candidate

Base Studio revision: 8784b57a15ba4a4b6ef08484dc882c08c1b64f24.

Implemented the six named Explorer, Student, Engineer, Developer, OEM and Executive workspace presentation presets using the existing validated layout mechanism. The role names are view preferences only, not security roles; they never grant privileges or alter engineering data. The selected role is applied explicitly, with a status message; existing named layout export/save can retain a preferred arrangement. Preset labels and status are currently English (marked lang=en); translation remains open. Existing navigation can stop replay when leaving measurement. Workspace choices and panel defaults are design decisions for review, not prescribed by the requirement.

Executed isolated Node v22.16.0 tests: 6 passed, 0 failed, 0 skipped. Source Git blob 832285b3cb0e812b1f04f92943f70b380d68d46f; test Git blob d8fc691e6dde839d4dabb8c2a633f93c1ae9f35f. SHA-256 source af1e6f23e953ed97c55e3e228ecadf8f29a714c33b16b8bd0e1346fd73e2f2f1; fixture a6e1cb80599362318262c51322826b7a0f6af2c4fbb73a4899a67592f12ae15b. Added actual-layout-validator test and browser journey checking all six modes preserve project selection, source scratch, notes and draft state. Product integration and screenshot verification NOT RUN (checkout DNS failure). Controlled STU-UX-001 stays DRAFT; no acceptance claim.

Reconciled against 573079438bd619570e151a2f2b56e2ecc6a65ccf after concurrent nested docking merge. Presets intentionally restore a simple docking arrangement using the existing nested-aware restoreLayout; named layouts remain available for restoring nested arrangements. No concurrent docking code was removed. Reconciled integration remains NOT RUN.
