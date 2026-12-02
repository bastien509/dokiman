"""DSK-4: the encrypted keystore."""
import json

import pytest

from conftest import FAST_SCRYPT
from desk.keystore import AUTO_LOCK_SECONDS, Keystore, KeystoreError

PASS = "Lycée DEMO desk passphrase"


def make(tmp_path, clock=None):
    kw = {"scrypt_params": FAST_SCRYPT, "min_n": FAST_SCRYPT["n"]}
    if clock:
        kw["clock"] = clock
    return Keystore(tmp_path, **kw)


def err(fn, *a):
    with pytest.raises(KeystoreError) as e:
        fn(*a)
    return e.value.code


def test_create_unlock_lock_and_wrong_passphrase(tmp_path):
    ks = make(tmp_path)
    assert ks.status() == {"exists": False, "unlocked": False, "autoLockSeconds": AUTO_LOCK_SECONDS}
    assert err(ks.create, "short") == "PASSPHRASE_TOO_SHORT"
    ks.create(PASS)
    assert ks.unlocked()
    assert err(ks.create, PASS) == "KEYSTORE_EXISTS"
    ks.lock()
    assert err(ks.generate_key, "DEMO key", "lycee-demo-soleil", True) == "KEYSTORE_LOCKED"
    assert err(make(tmp_path).unlock, "wrong passphrase!") == "WRONG_PASSPHRASE"
    ks2 = make(tmp_path)
    ks2.unlock(PASS.encode("utf-8").decode("utf-8"))
    assert ks2.unlocked()


def test_nfd_spelling_of_the_passphrase_unlocks(tmp_path):
    import unicodedata

    make(tmp_path).create(PASS)
    ks = make(tmp_path)
    ks.unlock(unicodedata.normalize("NFD", PASS))
    assert ks.unlocked()


def test_import_of_a_vector_seed_gives_the_vector_key_id(tmp_path, vectors):
    ks = make(tmp_path)
    ks.create(PASS)
    v = next(k for k in vectors["keys"] if k["name"] == "lyceeA")
    info = ks.import_key(v["seedHex"], v["label"], "lycee-demo-soleil", True)
    assert info.key_id == v["keyId"] and info.public_key == v["publicKey"]
    key, _ = ks.signing_key(v["keyId"])
    assert key.seed.hex() == v["seedHex"]
    assert err(ks.import_key, v["seedHex"], v["label"], "lycee-demo-soleil", True) == "KEY_EXISTS"


def test_the_file_holds_no_seed_and_keys_list_while_locked(tmp_path, vectors):
    ks = make(tmp_path)
    ks.create(PASS)
    v = next(k for k in vectors["keys"] if k["name"] == "lyceeB")
    ks.import_key(v["seedHex"], v["label"], "lycee-demo-soleil", True)
    gen = ks.generate_key("DEMO generated", "registre-demo-nord", True)
    raw = ks.path.read_text(encoding="utf-8")
    assert v["seedHex"] not in raw
    assert PASS not in raw
    ks.lock()
    listed = make(tmp_path).list_keys()
    assert [k.key_id for k in listed] == [v["keyId"], gen.key_id]


def test_rules_on_labels_issuers_and_seeds(tmp_path):
    ks = make(tmp_path)
    ks.create(PASS)
    assert err(ks.generate_key, "no demo word", "lycee-demo-soleil", True) == "DEMO_RULE"
    assert err(ks.import_key, "zz", "DEMO x", "lycee-demo-soleil", True) == "BAD_SEED"
    assert err(ks.import_key, "00" * 31, "DEMO x", "lycee-demo-soleil", True) == "BAD_SEED"
    with pytest.raises(ValueError):
        ks.generate_key("DEMO x", "Not An Issuer", True)


def test_a_sealed_key_moved_to_another_key_id_does_not_decrypt(tmp_path):
    ks = make(tmp_path)
    ks.create(PASS)
    a = ks.generate_key("DEMO a", "lycee-demo-soleil", True)
    b = ks.generate_key("DEMO b", "lycee-demo-soleil", True)
    data = json.loads(ks.path.read_text(encoding="utf-8"))
    data["keys"][0]["iv"], data["keys"][1]["iv"] = data["keys"][1]["iv"], data["keys"][0]["iv"]
    data["keys"][0]["ct"], data["keys"][1]["ct"] = data["keys"][1]["ct"], data["keys"][0]["ct"]
    ks.path.write_text(json.dumps(data), encoding="utf-8")
    assert err(ks.signing_key, a.key_id) == "KEYSTORE_CORRUPT"
    assert err(ks.signing_key, b.key_id) == "KEYSTORE_CORRUPT"


def test_weak_or_unknown_kdf_header_is_refused(tmp_path):
    make(tmp_path).create(PASS)
    assert err(Keystore(tmp_path).unlock, PASS) == "KEYSTORE_WEAK_KDF"  # product floor N = 2^17
    ks = make(tmp_path)
    data = json.loads(ks.path.read_text(encoding="utf-8"))
    data["kdf"]["name"] = "md5"
    ks.path.write_text(json.dumps(data), encoding="utf-8")
    assert err(ks.unlock, PASS) == "KEYSTORE_UNSUPPORTED_KDF"


def test_auto_lock_after_idle(tmp_path):
    now = [1_000_000.0]
    ks = make(tmp_path, clock=lambda: now[0])
    ks.create(PASS)
    now[0] += AUTO_LOCK_SECONDS - 1
    assert ks.unlocked()
    now[0] += AUTO_LOCK_SECONDS + 1
    assert not ks.unlocked()


def test_real_scrypt_parameters_round_trip(tmp_path):
    ks = Keystore(tmp_path)
    ks.create(PASS)
    data = json.loads(ks.path.read_text(encoding="utf-8"))
    assert data["kdf"]["n"] == 2**17 and data["kdf"]["r"] == 8 and data["kdf"]["p"] == 1
    ks2 = Keystore(tmp_path)
    ks2.unlock(PASS)
    assert ks2.unlocked()
