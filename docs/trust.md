# Trust

## Trust boundaries
Local synthetic prototype only. No physical vehicle commands, executable vendor plugins, remote processing or data upload. Validate inputs; prevent arbitrary code evaluation; avoid secrets in logs; default-deny external transfer. Schema validity does not establish package trust. Future native/WASM providers need independent isolation, least privilege, resource quotas, publisher identity, revocation and secure update review.
## Safety
No functional safety or cybersecurity certification. Simulation faults are virtual; safety-critical service migrations remain blocked unless separately approved. No autonomous real-world actuation. Distinguish simulated, recorded and physical evidence. Physical monitoring needs owner authorization and read-only admission. Applicable ISO 26262, ISO/SAE 21434, SOTIF and UNECE obligations must be assessed by qualified parties for the selected scope.
## Privacy and IP
Only authorized definitions and data; vendor-private namespaces, local processing, explicit sharing, access controls and configurable retention. Never claim encryption or sandbox guarantees before tests. AI optional and advisory only; no external proprietary data transfer without authorization.

## CR-007 device identity direction
The [owner-approved direction](governance/cr-007-device-trust-direction.json) distinguishes virtual, software-development and hardware-backed candidate evidence. The Studio trust display must preserve that distinction; artifact signature verification alone is not device attestation. Provider-specific implementation, evidence review and physical authorization remain separate open activities.

## CR-008 advisory AI direction
The [owner-approved direction](governance/cr-008-ai-policy-direction.json) records optional, local-first advisory AI with a closed versioned candidate predicate profile, separately authorized external processing and no direct physical control or engineering acceptance authority. The Studio requirement allocation remains candidate; implementation and independently reviewed configuration evidence remain open.

## CR-009 assurance evidence direction
The [owner-approved direction](governance/cr-009-evidence-scope-direction.json) records shared evidence infrastructure with independently selected and reviewed safety and cybersecurity scopes. Shared artifacts do not imply shared verdicts; source results, independent review and product acceptance remain separate. The Studio requirement allocation is candidate; exact-format view/export integration and qualification remain open.
