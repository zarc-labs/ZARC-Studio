# Signing key custody — owner decision of 2026-12-24

Status: a transcription of an owner decision, made through the product's decision prompt on 2026-12-24 and
recorded here by `DELEGATED_AGENT_OWNER_DECISION_2026-12-24`. **Review status: `NOT_RECORDED`** — this file names no reviewer, no
approver and no review date, and an agent-authored record is not an independent review. Nothing in this file
is an approval, a sign-off, a qualification, a conformance result or a release decision, and no signature was
produced or consumed by writing it.

## 1. The decision

The release-candidate signing pair minted on 2026-12-17 **stays on this host, in the owner's sole custody.**
The owner was offered rotation to a hosted secret, retention on this host, and destruction after a final
signing session, and chose retention on this host with the custody limb made explicit: no agent, runner or
CI job holds or is given the private half.

What follows from that, as a rule rather than a preference:

- The private half is never committed to any repository, never attached to an issue, release or artifact, and
  never copied into a workspace that a hosted runner checks out.
- No agent signs on the owner's behalf. Where a decision needs an owner signature, the act is handed back —
  this is the same ceiling `docs/governance/owner-signing-key-enrollment.md` and the estate's §8 already state,
  and this decision narrows nothing about it.
- The public half and the enrollment record are ordinary documents and may travel where a published artifact
  travels. The private half may not.
- Rotation, destruction and any future use of the key for a signature remain owner acts. This record authorises
  none of them.

## 2. What was measured, at 2026-12-24

Files, read in place. Their bytes are not reproduced here, and the private file was hashed without being
printed.

| Path | Bytes | SHA-256 | Last modified |
| --- | --- | --- | --- |
| `C:\workspace\signing-keys-studio\rc-20261217-private.pem` | 119 | `d9a29deebb9ab2fef4966b9298dc2ed37fcfe796ca3daadb91e0710d74f80687` | 2026-12-17 17:15:19 +0100 |
| `C:\workspace\signing-keys-studio\rc-20261217-private.public.pem` | 113 | `77a1514a94ac53538d9133f6599825ad204c5166e0b583d502820194f16a4981` | 2026-12-17 17:15:19 +0100 |
| `C:\workspace\signing-keys-studio\rc-20261217-record.json` | 848 | not hashed; it is the enrollment record described below | 2026-12-17 17:16:36 +0100 |

Both PEM headers are the expected ones (`-----BEGIN PRIVATE KEY-----` and `-----BEGIN PUBLIC KEY-----`), read
by first line only. The directory lives outside every repository: `C:\workspace\signing-keys-studio\` is not a
working tree, and the tracked set of each repository carries no key material — measured with
`git ls-files | grep -ci '\.pem$'` returning `0` in `C:\workspace\ZARC`, `C:\workspace\OAIF` and
`C:\workspace\ZARC-Studio` on 2026-12-24.

## 3. One unresolved identifier, named rather than smoothed over

`rc-20261217-record.json` attests the candidate manifest at revision `77bfac4ee7658e85426a9f62a9c225fc1ad2ef37`
and carries a field `keySha256` reading `48aa975f83579f85dd0cfd0d014340ef86c4db25eaf6e23e7a9e50028664f6be`.
**That value is neither file's SHA-256** — the two digests measured above are `d9a29de…` and `77a1514…`, and the
negative control that this comparison can fail is the comparison itself: three distinct 64-hex values, none
equal. What `keySha256` identifies is therefore not established by this record, and this file does not guess.
It is likely a digest over the raw key encoding rather than over the PEM bytes, but "likely" is not a
measurement, so the residue is left open for whoever next touches the enrollment.

## 4. What this record does not do

It signs nothing, rotates nothing and destroys nothing. It does not authorize a tag, a GitHub Release or an
artifact re-issue; `v4.0.0` and the Studio release tags remain owner acts under the standing directives, and no
limb of the acceptance registers moves because this paragraph was written. It records a custody decision and
the measurements that make the decision checkable by a reader who has this repository alone.

The tag statement above is a measurement, not an assumption: `git ls-remote --tags origin` on 2026-12-24 returns
`v1.0.0` (plus `archive/**` and `rescue/**` refs) for this repository, and `v1.0.0` and `v3.0.0` for OAIF, while
`package.json` declares the product version `4.0.0`. No `v4.0.0` tag exists in either repository, so nothing in
this record contradicts remote state.

## Related

- [`owner-signing-key-enrollment.md`](owner-signing-key-enrollment.md) — the enrollment procedure, still
  pending owner action, which this decision neither completes nor replaces.
- [`owner-signing-key-policy-2026-12-12.json`](owner-signing-key-policy-2026-12-12.json) — the policy the
  enrollment implements.
- [`signing-enrollment-timing-2026-12-12.json`](signing-enrollment-timing-2026-12-12.json) — when enrollment
  was scheduled to occur.
