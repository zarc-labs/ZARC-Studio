# ZARC browser cutover compatibility gate

This check uses the exact ZARC #982 candidate commit `dc72d0c32bedb972975c16be4702c3d9dc3fc605`, with pre-cutover base `84f405c1ca2e8b6b9e4a416296f83c0d38682282`. It independently verifies the product publication, absence of the retired editor files, unchanged requirements and native runtime, the relocated original contract and browser tests, and the seven actual native host tests. It deliberately does not mark product acceptance or physical verification complete. Review new candidate commits explicitly before changing the pinned revision. The normal ZARC CI remains authoritative for the rest of the product checks.

