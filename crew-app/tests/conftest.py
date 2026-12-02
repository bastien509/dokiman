import json
import sys
from pathlib import Path

import pytest

APP_ROOT = Path(__file__).resolve().parent.parent
REPO_ROOT = APP_ROOT.parent
sys.path.insert(0, str(APP_ROOT / "backend"))

VECTORS_PATH = REPO_ROOT / "packages" / "core" / "test-vectors" / "dokiman-v1.json"
# Fast scrypt for tests only (the product floor is N = 2^17).
FAST_SCRYPT = {"n": 2**10, "r": 8, "p": 1}


@pytest.fixture(scope="session")
def vectors() -> dict:
    return json.loads(VECTORS_PATH.read_text(encoding="utf-8"))


@pytest.fixture(scope="session")
def vector_keys(vectors):
    from desk.signing import IssuerKey

    return {k["name"]: IssuerKey(label=k["label"], demo=True, seed=bytes.fromhex(k["seedHex"])) for k in vectors["keys"]}
