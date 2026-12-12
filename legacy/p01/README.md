# P01 read-only observation view

The original browser view is imported byte-for-byte from [ZARC commit 84f405c1ca2e8b6b9e4a416296f83c0d38682282](https://github.com/zarc-labs/ZARC/blob/84f405c1ca2e8b6b9e4a416296f83c0d38682282/simulation/virtual-lab/visualization/p01-studio.html), Git blob `5c4898b3794998c05d0fd12e42ade1e1a4ce5723`, under the upstream MIT license. The server uses ZARC's actual UART observation parser from an explicitly trusted, clean checkout. It supports the existing parser path and the proposed separate product observation path. The parser and command-line evidence export remain product verification responsibilities, not a second implementation in Studio.

    python3 -B legacy/p01/p01_view.py --source /path/to/ZARC --commit EXACT_COMMIT --captures /path/to/captures --guest /path/to/guest.uart

The local read-only page is available at http://127.0.0.1:8765. The viewer binds loopback, refuses other Host headers and never sends actuator commands or launches emulators. The test exercises the actual upstream parser and HTTP contract using a synthetic UART fixture, not real native firmware evidence. Product acceptance remains NOT RUN.
