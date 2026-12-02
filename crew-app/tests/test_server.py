"""DSK-1, DSK-2: the HTTP backend, over a real loopback socket, with gateway-style signatures."""
import hashlib
import hmac
import json
import threading
import time
import urllib.error
import urllib.request

import pytest

import server
from conftest import FAST_SCRYPT
from desk.keystore import Keystore
from desk.outbox import Outbox

SECRET = "test-proxy-secret"
PASS = "Lycée DEMO desk passphrase"


def sign_v1(method, target, body=b"", secret=SECRET, ts=None):
    ts = str(int(time.time()) if ts is None else ts)
    msg = f"{ts}:{method}:{target}:{hashlib.sha256(body).hexdigest()}"
    return f"{ts}:{hmac.new(secret.encode(), msg.encode(), hashlib.sha256).hexdigest()}"


@pytest.fixture()
def desk_url(tmp_path, monkeypatch):
    monkeypatch.setenv("KIROCREW_PROXY_SECRET", SECRET)
    ks = Keystore(tmp_path, scrypt_params=FAST_SCRYPT, min_n=FAST_SCRYPT["n"])
    # No real network in tests: the registry answers "unreachable", so revocations stay queued.
    def offline(url, body):
        raise OSError("offline in tests")

    outbox = Outbox(tmp_path, post=offline, base="https://dokiman.example")
    httpd = server.Server(("127.0.0.1", 0), server.make_handler(server.Desk(ks, outbox)))
    t = threading.Thread(target=httpd.serve_forever, daemon=True)
    t.start()
    yield f"http://127.0.0.1:{httpd.server_address[1]}"
    httpd.shutdown()
    httpd.server_close()


def call(base, method, path, body=None, signed=True, secret=SECRET, headers=None):
    raw = json.dumps(body).encode() if body is not None else b""
    req = urllib.request.Request(base + path, data=raw if method == "POST" else None, method=method)
    req.add_header("Content-Type", "application/json")
    if signed:
        req.add_header("X-KiroCrew-Proxy", sign_v1(method, path, raw, secret))
    for k, v in (headers or {}).items():
        req.add_header(k, v)
    try:
        with urllib.request.urlopen(req, timeout=10) as r:
            return r.status, json.loads(r.read())
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read())


def test_health_is_unsigned_and_reports_crypto(desk_url):
    status, h = call(desk_url, "GET", "/health", signed=False)
    assert status == 200
    assert h["crypto"] is True and h["status"] == "ok" and h["app"] == "dokiman-desk"
    assert h["keystore"]["exists"] is False


def test_every_other_route_needs_the_gateway_signature(desk_url):
    assert call(desk_url, "GET", "/api/keys", signed=False)[0] == 401
    assert call(desk_url, "GET", "/api/keys", secret="wrong")[0] == 401
    assert call(desk_url, "POST", "/api/keystore/create", {"passphrase": PASS}, signed=False)[0] == 401
    # A signature for one body does not cover another body.
    raw = json.dumps({"passphrase": "a different one!"}).encode()
    hdr = {"X-KiroCrew-Proxy": sign_v1("POST", "/api/keystore/create", raw)}
    req = urllib.request.Request(desk_url + "/api/keystore/create", data=json.dumps({"passphrase": PASS}).encode(), method="POST", headers=hdr)
    with pytest.raises(urllib.error.HTTPError) as e:
        urllib.request.urlopen(req, timeout=10)
    assert e.value.code == 401
    # A stale signature (over 60 s) is refused.
    req = urllib.request.Request(desk_url + "/api/keys", headers={"X-KiroCrew-Proxy": sign_v1("GET", "/api/keys", ts=int(time.time()) - 120)})
    with pytest.raises(urllib.error.HTTPError) as e:
        urllib.request.urlopen(req, timeout=10)
    assert e.value.code == 401


def test_full_flow_reproduces_the_vector_envelope(desk_url, vectors):
    assert call(desk_url, "POST", "/api/keystore/create", {"passphrase": PASS})[0] == 200
    v = next(k for k in vectors["keys"] if k["name"] == "lyceeA")
    status, out = call(desk_url, "POST", "/api/keys/import", {"seedHex": v["seedHex"], "label": v["label"], "issuerId": "lycee-demo-soleil", "demo": True})
    assert status == 200 and out["key"]["keyId"] == v["keyId"]
    assert "seedHex" not in json.dumps(out)

    rec = next(r for r in vectors["records"] if r["name"] == "RECONSTRUCTED transcript with body")
    card = {k: x for k, x in rec["card"].items() if k != "bodyDigest"}
    status, out = call(desk_url, "POST", "/api/records", {"keyId": v["keyId"], "card": card, "body": rec["body"]})
    assert status == 200, out
    assert out["record"]["envelope"] == rec["envelope"]
    assert out["record"]["bodyText"] == rec["bodyText"]

    status, keys = call(desk_url, "GET", "/api/keys")
    assert status == 200 and [k["keyId"] for k in keys["keys"]] == [v["keyId"]]


def test_refusals_have_codes(desk_url, vectors):
    call(desk_url, "POST", "/api/keystore/create", {"passphrase": PASS})
    gen = call(desk_url, "POST", "/api/keys", {"label": "DEMO desk key", "issuerId": "registre-demo-nord", "demo": True})[1]["key"]
    diploma = next(r for r in vectors["records"] if r["name"] == "ISSUED diploma")["card"]
    # The card names another issuer than the key's.
    assert call(desk_url, "POST", "/api/records", {"keyId": gen["keyId"], "card": diploma})[1]["code"] == "ISSUER_MISMATCH"
    # DECLARED is refused.
    card = {**diploma, "issuerId": "registre-demo-nord", "trust": "DECLARED"}
    assert call(desk_url, "POST", "/api/records", {"keyId": gen["keyId"], "card": card})[1]["code"] == "KEY_ROLE"
    # Locked keystore.
    call(desk_url, "POST", "/api/keystore/lock", {})
    status, out = call(desk_url, "POST", "/api/records", {"keyId": gen["keyId"], "card": {**diploma, "issuerId": "registre-demo-nord"}})
    assert (status, out["code"]) == (423, "KEYSTORE_LOCKED")
    assert call(desk_url, "POST", "/api/keystore/unlock", {"passphrase": "wrong passphrase!"})[0] == 403
    assert call(desk_url, "POST", "/api/keystore/unlock", {"passphrase": PASS})[0] == 200
    # Signed revocation request.
    status, out = call(desk_url, "POST", "/api/revocations", {"keyId": gen["keyId"], "recordId": diploma["id"], "reason": "ERROR"})
    assert status == 200 and out["request"]["op"] == "RECORD_REVOKE" and out["request"]["data"]["issuerId"] == "registre-demo-nord"
    assert out["outbox"]["status"] == "queued" and out["outbox"]["lastError"].startswith("unreachable")
    status, ob = call(desk_url, "GET", "/api/outbox")
    assert status == 200 and len(ob["items"]) == 1
    assert call(desk_url, "POST", "/api/outbox/flush", {})[1]["items"][0]["attempts"] == 2
    assert call(desk_url, "POST", "/api/revocations", {"keyId": gen["keyId"], "recordId": diploma["id"], "reason": "BORED"})[1]["code"] == "SCHEMA_INVALID"
    # Unknown route, bad JSON shape, oversize body.
    assert call(desk_url, "POST", "/api/nothing", {})[0] == 404
    assert call(desk_url, "POST", "/api/records", ["not", "an", "object"])[1]["code"] == "BAD_REQUEST"
    big = {"passphrase": "x" * (server.MAX_BODY + 10)}
    assert call(desk_url, "POST", "/api/keystore/unlock", big)[0] == 413


def test_crypto_missing_refuses_signing(monkeypatch, tmp_path):
    import desk.signing as signing

    monkeypatch.setattr(signing, "CRYPTO_AVAILABLE", False)
    from desk.signing import CryptoUnavailable, IssuerKey

    with pytest.raises(CryptoUnavailable):
        IssuerKey(label="DEMO x", demo=True, seed=bytes(32)).sign("dokiman/record/v1", b"x")
