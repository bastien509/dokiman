"""Record rules in Python, the same refusals as packages/core (examples)."""
import copy

import pytest

from desk.canonical import CanonicalError, b64u_decode, b64u_encode, canonicalize
from desk.signing import IssuerKey, SigningError, issue_record

KEY = IssuerKey(label="DEMO pytest", demo=True, seed=bytes(range(32)))
BASE = {
    "v": 1,
    "id": b64u_encode(bytes(16)),
    "type": "DIPLOMA",
    "trust": "ISSUED",
    "issuerId": "lycee-demo-soleil",
    "issued": "2019-07-15",
    "holder": {"name": "Nadège DEMO Pierre", "born": "2004-03-02"},
    "subject": {"title": "Baccalauréat (DEMO)", "year": 2019},
    "demo": True,
}


def code(card, body=None, key=KEY):
    try:
        issue_record(card, key, body)
        return "OK"
    except SigningError as e:
        return e.code


def with_(**kw):
    c = copy.deepcopy(BASE)
    c.update(kw)
    return c


def test_valid_base_card_signs():
    out = issue_record(BASE, KEY)
    assert out["url"].startswith("https://dokiman.amah.ai/v#")
    assert b64u_decode(out["envelope"])[74:].decode() == canonicalize(BASE)


def test_demo_rules():
    assert code(with_(demo=False)) == "DEMO_RULE"
    assert code(BASE, key=IssuerKey(label="school key", demo=True, seed=bytes(32))) == "DEMO_RULE"


def test_declared_refused_and_reconstructed_needs_evidence_and_body():
    assert code(with_(trust="DECLARED")) == "KEY_ROLE"
    assert code(with_(trust="RECONSTRUCTED")) == "SCHEMA_INVALID"
    assert code(with_(trust="RECONSTRUCTED", evidence="photo")) == "SCHEMA_INVALID"
    rid = BASE["id"]
    body = {"v": 1, "recordId": rid, "evidence": [{"kind": "REPORT_CARD_PHOTO", "description": "DEMO", "sha256": b64u_encode(bytes(32))}]}
    assert code(with_(trust="RECONSTRUCTED", evidence="photo"), body) == "OK"
    assert code(with_(trust="RECONSTRUCTED", evidence="photo"), {**body, "recordId": b64u_encode(bytes([1]) * 16)}) == "BODY_MISMATCH"
    assert code(BASE, body) == "BODY_MISMATCH"  # evidence only for RECONSTRUCTED


def test_unknown_keys_floats_long_text_and_bad_dates():
    assert code(with_(extra=1)) == "SCHEMA_INVALID"
    assert code(with_(holder={"name": "x" * 81, "born": "2004-03-02"})) == "SCHEMA_INVALID"
    assert code(with_(holder={"name": "x", "born": "2004-02-30"})) == "SCHEMA_INVALID"
    assert code(with_(issued="1899-12-31")) == "SCHEMA_INVALID"
    assert code(with_(subject={"title": "t", "year": True})) == "SCHEMA_INVALID"
    assert code(with_(issuerId="Lycee_Soleil")) == "SCHEMA_INVALID"
    # Same as zod in core: the schema refuses a non-integer year first.
    assert code(with_(subject={"title": "t", "year": 2019.5})) == "SCHEMA_INVALID"
    with pytest.raises(CanonicalError):
        canonicalize({"a": 1.5})


def test_caps_count_code_points_and_text_must_be_nfc_and_trimmed():
    assert code(with_(holder={"name": "😀" * 80, "born": "2004-03-02"})) == "OK"
    assert code(with_(holder={"name": "Kreyo\u0300l", "born": "2004-03-02"})) == "SCHEMA_INVALID"
    assert code(with_(holder={"name": " Nadège", "born": "2004-03-02"})) == "SCHEMA_INVALID"
    assert code(with_(holder={"name": "a\nb", "born": "2004-03-02"})) == "SCHEMA_INVALID"


def test_link_size_limit_matches_core():
    # Same card and outcome as packages/core/test/qr.test.ts: 2,144 characters, refused.
    big = "😀" * 80
    card = with_(type="BIRTH_CERTIFICATE", holder={"name": big, "born": "2004-03-02"}, subject={"place": big, "mother": big, "father": big})
    with pytest.raises(SigningError) as e:
        issue_record(card, KEY)
    assert e.value.code == "CARD_TOO_LARGE"
    assert "2144 characters (limit 900)" in str(e.value)


def test_strict_base64url():
    assert b64u_encode(bytes([255])) == "_w"
    for bad in ("_x", "_w==", "a", "a+b/", "a b"):
        with pytest.raises(CanonicalError):
            b64u_decode(bad)
