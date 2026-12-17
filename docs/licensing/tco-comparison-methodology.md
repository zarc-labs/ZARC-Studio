# Total-cost-of-ownership comparison methodology (LIC-015)

Internal executed evidence, not acceptance or physical qualification.
Source revision: a88aca2f4eab5842144c736c9ba844581717b382

This document defines the total-cost-of-ownership (TCO) comparison model used
for planning estimates in the ZARC Studio programme. The executable
implementation lives in `lab/tco-model.mjs` (domain layer, schema
`zarc-studio.tco-model/1`) and is exercised by `tests/tco-model.test.mjs`. The
worked example below was produced by running that module, so the numbers in
this document match the code exactly.

**Boundary:** every input is a planning assumption. The model outputs are
**PLANNING ESTIMATE — not a quotation and not a procurement commitment**. No
vendor has been consulted, and no figure below has been validated against a
real procurement. Per the 2026-12-17 owner decisions, no cloud or hardware
service is admitted in this wave.

## Cost categories (inputs)

The categories come from
[hardware-toolchain-costs.md](hardware-toolchain-costs.md):

- `development-targets`
- `verification-rigs`
- `toolchain-licences`
- `cloud-simulation-capacity`
- `support-maintenance`
- `qualification-compliance`

Each option carries one entry per cost category with three amounts:

| Field | Meaning | Validation |
|---|---|---|
| `upfront` | Capital spend in year 0 (hardware, one-time integration) | 0 ≤ amount ≤ 10^12 |
| `annual` | Recurring spend per year over the horizon | 0 ≤ amount ≤ 10^12 |
| `oneOffLicense` | One-time licence purchase inside the horizon | 0 ≤ amount ≤ 10^12 |

An option is `{optionId, currency, categories}`; one entry per category, exact
keys, no duplicates. All options in one comparison must share the same
currency. Between 1 and 8 options are allowed.

## Horizon and discounting

- `horizonYears`: integer number of years of recurring spend included
  (typical planning horizon: 5).
- `discountRate`: annual discount rate `r`, applied as standard annuity
  discounting of the recurring stream.

## Formula definitions

Let `n` = horizon years, `r` = discount rate, and for each option let
`U` = sum of upfront costs, `L` = sum of one-time licence costs, and
`A` = sum of annual costs.

Annuity factor:

```
AF(r, n) = Σ (k=1..n) (1 + r)^-k        for r > 0
AF(0, n) = n                            for r = 0 (undiscounted total)
```

Net present value:

```
NPV = U + L + A × AF(r, n)
```

Annualised cost (equivalent uniform annual cost):

```
annualized = NPV / AF(r, n)
```

Ranking is deterministic: ascending NPV, then ascending `optionId` as the tie
breaker. The model emits no timestamps, so identical inputs reproduce identical
bytes.

## Worked synthetic example

Executed via `lab/tco-model.mjs` `compareTco` with horizon 5 years. Both
options are **synthetic planning assumptions**, not procurement figures.

Option A — self-hosted targets:

| Category | upfront | annual | oneOffLicense |
|---|---:|---:|---:|
| development-targets | 12,000 | 900 | 0 |
| verification-rigs | 8,000 | 1,200 | 0 |
| toolchain-licences | 0 | 2,400 | 0 |
| support-maintenance | 0 | 3,000 | 0 |

Totals: U = 20,000; A = 7,500.

Option B — managed simulation posture:

| Category | upfront | annual | oneOffLicense |
|---|---:|---:|---:|
| development-targets | 2,000 | 600 | 0 |
| verification-rigs | 1,000 | 800 | 0 |
| cloud-simulation-capacity | 0 | 6,000 | 0 |
| support-maintenance | 0 | 1,800 | 0 |

Totals: U = 3,000; A = 9,200.

### Results (exact model output)

Undiscounted, `r = 0`: AF = 5.

| Rank | Option | NPV | Annualized |
|---|---|---:|---:|
| 1 | option-b-managed-simulation | 49,000 | 9,800 |
| 2 | option-a-self-hosted | 57,500 | 11,500 |

At `r = 0.08`: AF = 3.992710037078085.

| Rank | Option | NPV | Annualized |
|---|---|---:|---:|
| 1 | option-b-managed-simulation | 39,732.93 | 7,946.59 |
| 2 | option-a-self-hosted | 49,945.33 | 9,989.07 |

At `r = 0.12`: AF = 3.604776202345004.

| Rank | Option | NPV | Annualized |
|---|---|---:|---:|
| 1 | option-b-managed-simulation | 36,163.94 | 7,232.79 |
| 2 | option-a-self-hosted | 47,035.82 | 9,407.16 |

Every result carries the estimate class:
`PLANNING ESTIMATE — not a quotation and not a procurement commitment`.

## What this methodology does not do

- It does not model risk, currency movement, tax, import duty or inflation.
- It does not model residual value, staff time or opportunity cost.
- It does not qualify any physical platform or commit any budget.
- It does not replace a procurement quotation process; none exists in this
  wave.