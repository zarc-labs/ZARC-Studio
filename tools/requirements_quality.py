"""Report deterministic acceptance-language review prompts; no semantic verdict."""
# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import json
import re
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PATTERNS = {
    "CONTEXT_QUALIFIER": r"\b(?:appropriate|adequate|reasonable|sufficient|where applicable|as applicable|as needed|where required)\b",
    "CONFIGURATION_OR_AUTHORITY_REFERENCE": r"\b(?:allocated|declared|approved|selected|supported|applicable|agreed|predefined|configured|named)\b",
}


def analyze(requirements):
    ids, statements, records = set(), {}, []
    for req in requirements:
        identity, statement, acceptance = (req[k] for k in ("id", "statement", "acceptance"))
        if not all(isinstance(v, str) and v.strip() for v in (identity, statement, acceptance)):
            raise ValueError("empty quality input")
        if identity in ids:
            raise ValueError("duplicate identity: " + identity)
        ids.add(identity)
        normalized = " ".join(statement.lower().split())
        if normalized in statements:
            raise ValueError("exact duplicate statement: " + statements[normalized] + ", " + identity)
        statements[normalized] = identity
        flags = [label for label, pattern in PATTERNS.items()
                 if re.search(pattern, acceptance, re.I)]
        if len(acceptance.split()) < 12:
            flags.append("SHORT_ACCEPTANCE")
        records.append({"id": identity, "kind": "requirement", "signals": flags})
    if not records:
        raise ValueError("empty quality inventory")
    counts = Counter(flag for record in records for flag in record["signals"])
    return {"records": records, "counts": dict(sorted(counts.items())),
            "semantic_review": "REQUIRED", "product_acceptance": "NOT RUN"}


def main():
    register = json.loads((ROOT / "requirements/register.json").read_text(encoding="utf-8"))
    print(json.dumps(analyze(register["requirements"]), indent=2))


if __name__ == "__main__":
    main()
