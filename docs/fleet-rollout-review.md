# Fleet rollout review

The Fleet rollout review panel in the vehicle demonstration workbench imports a locally selected JSON array after the operator explicitly confirms authorization. No network upload or deployment occurs. Authorization is an operator assertion, not an identity or entitlement service. Use only data you have permission to process.

Each row contains exactly `vehicle`, `hardware`, `version`, `phase` (baseline or candidate), `fault` (identifier or null), `timeMs` (nonnegative integer), and `observed` (boolean). Missing observations must have a null fault. A vehicle may appear once per phase and must retain the same hardware identity. Versions can differ between phases. The importer accepts at most 50,000 rows and the browser limits files to 10 MB.

Choose the fault, versions, minimum paired sample, maximum acceptable rate increase and rollout stage. The API also supports an inclusive time window. Cohorts are grouped by hardware and use 95% Wilson intervals. A cohort with missing or unpaired observations is insufficient. Conservative interval bounds screen for regressions and can yield an inconclusive result. Paired dependence, confounding and selection bias require independent statistical review.

A favorable review only identifies eligibility for human review and a possible next stage. Later stages require the operator to indicate the previous stage was reviewed. This assertion is not a signed approval. Every report has `deploymentAuthorized: false`. Reports contain aggregate results, policy and origin. Retain the source dataset separately under its applicable data-handling rules.

Run `node --test tests/fleet-rollout.test.mjs` for the targeted checks. Native fleet feeds, identity enforcement, statistical qualification and rollout execution remain outside this local review panel.
