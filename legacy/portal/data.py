# SPDX-License-Identifier: MIT
"""Compatibility adapter for the trusted upstream source data."""
import os
from pathlib import Path

REPO = "https://github.com/zarc-labs/ZARC"
ROOT = Path(os.environ["ZARC_LEGACY_SOURCE"]).resolve()
