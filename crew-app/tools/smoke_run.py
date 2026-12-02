"""Smoke run of the real backend process, outside the gateway.

Starts ``backend/server.py`` as a child process with a throwaway data folder and a
random proxy secret, signs requests the way the gateway does (X-KiroCrew-Proxy v1),
and runs the demo flow with the real scrypt parameters: create keystore, import the
public vector key ``lyceeA``, sign the vector's RECONSTRUCTED transcript, sign a
revocation request. Prints JSON results; writes the envelope to ``--out``.

Run it with Kiro Crew's bundled Python to test the interpreter the gateway uses:
  "C:\\Program Files\\KiroCrew\\resources\\backend-dist\\kirocrew-backend\\python.exe" crew-app/tools/smoke_run.py
"""
from __future__ import annotations

import argparse
import hashlib
import hmac
import json
import os
import secrets
import socket
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request
from pathlib import Path

APP = Path(__file__).resolve().parent.parent
VECTORS = APP.parent / "packages" / "core" / "test-vectors" / "dokiman-v1.json"


def free_port() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default=str(Path(tempfile.gettempdir()) / "dokiman-desk-smoke.json"))
    args = ap.parse_args()
    secret = secrets.token_hex(32)
    port = free_port()
    data = tempfile.mkdtemp(prefix="dokiman-desk-smoke-")
    env = {**os.environ, "PORT": str(port), "KIROCREW_PROXY_SECRET": secret, "DOKIMAN_DESK_DATA": data}
    proc = subprocess.Popen([sys.executable, str(APP / "backend" / "server.py")], env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
    base = f"http://127.0.0.1:{port}"

    def call(method: str, path: str, body: object | None = None, sign: bool = True) -> tuple[int, dict]:
        raw = json.dumps(body).encode() if body is not None else b""
        req = urllib.request.Request(base + path, data=raw if method == "POST" else None, method=method)
        req.add_header("Content-Type", "application/json")
        if sign:
            ts = str(int(time.time()))
            msg = f"{ts}:{method}:{path}:{hashlib.sha256(raw).hexdigest()}"
            req.add_header("X-KiroCrew-Proxy", f"{ts}:{hmac.new(secret.encode(), msg.encode(), hashlib.sha256).hexdigest()}")
        try:
            with urllib.request.urlopen(req, timeout=30) as r:
                return r.status, json.loads(r.read())
        except urllib.error.HTTPError as e:
            return e.code, json.loads(e.read())

    try:
        for _ in range(50):
            try:
                status, health = call("GET", "/health", sign=False)
                break
            except OSError:
                time.sleep(0.1)
        else:
            raise SystemExit("backend did not start")
        vectors = json.loads(VECTORS.read_text(encoding="utf-8"))
        key = next(k for k in vectors["keys"] if k["name"] == "lyceeA")
        rec = next(r for r in vectors["records"] if r["name"] == "RECONSTRUCTED transcript with body")
        card = {k: v for k, v in rec["card"].items() if k != "bodyDigest"}
        steps = {
            "python": sys.version.split()[0],
            "interpreter": sys.executable,
            "health": health,
            "unsigned /api/keys": call("GET", "/api/keys", sign=False)[0],
        }
        t0 = time.time()
        steps["create keystore (scrypt N=2^17)"] = call("POST", "/api/keystore/create", {"passphrase": "Lycée DEMO desk passphrase"})[0]
        steps["create seconds"] = round(time.time() - t0, 2)
        steps["import vector key lyceeA"] = call("POST", "/api/keys/import", {"seedHex": key["seedHex"], "label": key["label"], "issuerId": "lycee-demo-soleil", "demo": True})[1]["key"]["keyId"]
        status, signed = call("POST", "/api/records", {"keyId": key["keyId"], "card": card, "body": rec["body"]})
        steps["sign status"] = status
        steps["envelope equals core vector"] = signed["record"]["envelope"] == rec["envelope"]
        steps["revocation"] = call("POST", "/api/revocations", {"keyId": key["keyId"], "recordId": card["id"], "reason": "ERROR"})[1]["request"]["op"]
        steps["keystore file has seed"] = key["seedHex"] in (Path(data) / "keys" / "keystore.json").read_text(encoding="utf-8")
        Path(args.out).write_text(json.dumps({"url": signed["record"]["url"], "bodyText": signed["record"]["bodyText"]}), encoding="utf-8")
        steps["out"] = args.out
        print(json.dumps(steps, indent=2, ensure_ascii=False))
        return 0
    finally:
        proc.terminate()
        proc.wait(timeout=10)


if __name__ == "__main__":
    raise SystemExit(main())
