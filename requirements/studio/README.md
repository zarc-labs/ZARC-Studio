# Requirements Studio (Agent 10)

Run `npm start` and open `http://127.0.0.1:8760/requirements/studio/`. The standalone explorer reads the existing register, trace, evidence, feature and pinned upstream baseline JSON. Search, domain/gap filters, requirement details, reverse feature links, explicit coverage gaps and filtered CSV/JSON reports are available. Evidence source integrity is not checked by the browser; use the repository validators.

The separate editable project draft supports PRQ IDs, need/system/software/hardware/component kinds, hierarchy, acceptance criteria, typed links (allocation, architecture, source, test, evidence, dependency, baseline reference), duplicate statement reporting, reverse dependency/descendant impact, revision history and comparison, local review comments and freeze/reopen. Links are declarative, not verified evidence. A baseline reference is a syntactic ID, not an allocation or verified reference. Drafts are in-memory and must be exported to retain changes. JSON preserves history; CSV round-trips records only with JSON-encoded text and links. Imports are untrusted local data, not authenticated history. Local freeze does not confer authority, and can be reopened.

Tests: `node --test tests/requirements-explorer.test.mjs tests/requirements-draft.test.mjs`.

Open scope: standards-compliant ReqIF interoperability, cryptographic signature verification against owner-approved trust anchors, authenticated multi-user approval, independent acceptance, durable workspace storage and complete desktop UI integration. No task/feature/requirement statuses are promoted. Existing normative files are read-only and no official baseline has been modified.
