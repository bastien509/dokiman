"""DSK-3: the Python desk reproduces packages/core's shared vectors byte for byte."""
import hashlib

import pytest

from desk.canonical import CanonicalError, b64u_decode, b64u_encode, canonicalize, parse_canonical, parse_json
from desk.signing import (
    CTX,
    SigningError,
    domain_message,
    entry_hash,
    issue_record,
    issuer_message,
    key_id_of,
    operator_message,
    revocation_request,
    verify_sig,
)


def test_vector_file_is_the_one_core_tests(vectors):
    assert vectors["version"] == 1
    assert "PUBLIC TEST KEYS" in vectors["about"]
    assert vectors["contexts"] == CTX


def test_keys_seed_text_to_public_key_and_key_id(vectors, vector_keys):
    for k in vectors["keys"]:
        assert hashlib.sha256(k["seedText"].encode("utf-8")).hexdigest() == k["seedHex"]
        key = vector_keys[k["name"]]
        assert b64u_encode(key.public_key) == k["publicKey"]
        assert b64u_encode(key_id_of(key.public_key)) == k["keyId"] == key.key_id


@pytest.mark.parametrize("i", range(7))
def test_canonical_valid(vectors, i):
    v = vectors["canonical"]["valid"][i]
    assert canonicalize(parse_json(v["input"])) == v["canonical"]
    assert canonicalize(parse_canonical(v["canonical"])) == v["canonical"]


def test_canonical_invalid_values_are_refused(vectors):
    assert len(vectors["canonical"]["invalid"]) >= 10
    for v in vectors["canonical"]["invalid"]:
        with pytest.raises(CanonicalError):
            canonicalize(parse_json(v["input"]))


def test_non_canonical_texts_are_refused(vectors):
    assert len(vectors["canonical"]["parseInvalid"]) >= 7
    for v in vectors["canonical"]["parseInvalid"]:
        with pytest.raises(CanonicalError):
            parse_canonical(v["input"])


def _strip_digest(card):
    return {k: v for k, v in card.items() if k != "bodyDigest"}


def test_records_canonical_text_message_and_body_digest(vectors):
    for r in vectors["records"]:
        assert canonicalize(r["card"]) == r["cardText"], r["name"]
        assert domain_message(CTX["record"], r["cardText"].encode("utf-8")).hex() == r["signedMessageHex"]
        if "bodyText" in r:
            assert canonicalize(r["body"]) == r["bodyText"]
            assert b64u_encode(hashlib.sha256(r["bodyText"].encode("utf-8")).digest()) == r["bodyDigest"]


def test_python_signs_issuer_records_to_the_identical_envelope(vectors, vector_keys):
    """Ed25519 is deterministic, so the same card and key must give the same bytes."""
    checked = 0
    for r in vectors["records"]:
        if r["signer"] == "holder" or r["expectedVerdict"] == "ALTERED":
            continue
        out = issue_record(_strip_digest(r["card"]), vector_keys[r["signer"]], r.get("body"))
        assert out["cardText"] == r["cardText"], r["name"]
        assert out["envelope"] == r["envelope"], r["name"]
        assert out["url"] == r["url"]
        checked += 1
    assert checked == 3


def test_signatures_in_vectors_verify_in_python_and_the_flipped_one_does_not(vectors):
    keys = {k["name"]: b64u_decode(k["publicKey"]) for k in vectors["keys"]}
    for r in vectors["records"]:
        env = b64u_decode(r["envelope"])
        assert env[0] == 1 and env[1] == 1
        assert b64u_encode(env[2:10]) == b64u_encode(key_id_of(keys[r["signer"]]))
        assert env[74:].decode("utf-8") == r["cardText"]
        ok = verify_sig(CTX["record"], env[74:], env[10:74], keys[r["signer"]])
        assert ok is (r["expectedVerdict"] != "ALTERED"), r["name"]


def test_witness_signatures_in_the_declared_vector_verify(vectors):
    r = next(x for x in vectors["records"] if x["card"]["trust"] == "DECLARED")
    core = canonicalize(_strip_digest(r["card"])).encode("utf-8")
    msg = hashlib.sha256(core).digest()
    for w in r["body"]["witnesses"]:
        assert verify_sig(CTX["witness"], msg, b64u_decode(w["sig"]), b64u_decode(w["key"]))


def test_the_desk_refuses_to_sign_declared_records(vectors, vector_keys):
    r = next(x for x in vectors["records"] if x["card"]["trust"] == "DECLARED")
    with pytest.raises(SigningError) as e:
        issue_record(_strip_digest(r["card"]), vector_keys["lyceeA"], r["body"])
    assert e.value.code == "KEY_ROLE"


def test_logs_canonical_hash_operator_and_issuer_signatures(vectors, vector_keys):
    op = vector_keys["operator"].public_key
    for stream in ("registry", "revocations"):
        prev = "0" * 64
        for i, x in enumerate(vectors["logs"][stream]):
            e = x["entry"]
            assert canonicalize(e) == x["canonical"]
            assert entry_hash(e) == x["hash"]
            assert e["seq"] == i and e["prev"] == prev
            assert verify_sig(CTX["log"], operator_message(e), b64u_decode(e["operatorSig"]), op)
            prev = x["hash"]
        head = dict(vectors["logs"]["registryHead" if stream == "registry" else "revocationHead"])
        sig = head.pop("sig")
        assert head["hash"] == prev
        assert verify_sig(CTX["head"], canonicalize(head).encode("utf-8"), b64u_decode(sig), op)


def test_rotation_issuer_signature_is_reproduced(vectors, vector_keys):
    e = next(x["entry"] for x in vectors["logs"]["registry"] if x["entry"]["op"] == "KEY_ROTATE")
    from desk.signing import issuer_sign

    assert issuer_sign("registry", "KEY_ROTATE", e["data"], vector_keys["lyceeA"]) == e["issuerSig"]
    assert verify_sig(CTX["logIssuer"], issuer_message("registry", "KEY_ROTATE", e["data"]), b64u_decode(e["issuerSig"]), vector_keys["lyceeA"].public_key)


def test_revocation_request_matches_the_vector_entry(vectors, vector_keys):
    e = vectors["logs"]["revocations"][0]["entry"]
    req = revocation_request(e["data"]["issuerId"], e["data"]["recordId"], e["data"]["reason"], vector_keys["lyceeB"])
    assert req["data"] == e["data"]
    assert req["issuerSig"] == e["issuerSig"]
