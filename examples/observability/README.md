# Synthetic observability lab — implementation increment 01

This is a standalone candidate reference demonstration, not a normative OAIF profile, adopted Studio perspective or actual runtime integration. It uses deterministic authored fixtures only. Platform names and formats describe fictional sources; no device access, source probing, native decoding or collection is performed.

From the Studio repository root, run `node --test examples/observability/model.test.mjs` to validate the headless model. The lab page is `examples/observability/index.html` under the existing development server. It presents catalog visibility, explicit unsupported information, scenario observations, filters, bounded retention and retained-prefix replay. Logical ticks do not represent wall time or independent clocks.

This increment does not change the existing measurement session, trusted host, SDK, OAIF release carrier or product entrypoint. Native provider integration, OAIF normative admission, full Studio workspace composition and CI/browser validation remain separate work. The seven headless tests are scoped to this candidate.
