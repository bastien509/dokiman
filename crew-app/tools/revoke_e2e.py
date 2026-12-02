"""End-to-end revocation: Dokiman Desk -> registry API -> revocation log (T3.4).

Needs a running registry API, for example the web server started locally:
  PORT=4096 DOKIMAN_SECRETS=<tmp>/secrets DOKIMAN_DATA=<tmp>/var npx tsx apps/web/server/index.ts
Then:
  python crew-app/tools/revoke_e2e.py http://127.0.0.1:4096

It imports the PUBLIC demo seed of "Lycée DEMO Soleil" (the 2026 key, the active one in the
DEMO registry) into a throwaway keystore, signs a RECORD_REVOKE for a fresh record ID through
the desk's own code, sends it through the outbox, then reads the public revocation log back.
Never point it at a registry you care about: it appends a real (DEMO) revocation.
"""
from __future__ import annotations

import hashlib
import json
import os
import secrets
import sys
import tempfile
import urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "backend"))

from desk.canonical import b64u_encode  # noqa: E402
from desk.keystore import Keystore  # noqa: E402
from desk.outbox import Outbox  # noqa: E402
from server import Desk  # noqa: E402


def main(base: str) -> int:
    data = Path(tempfile.mkdtemp(prefix="dokiman-desk-e2e-"))
    desk = Desk(Keystore(data), Outbox(data, base=base))
    desk.handle("POST", "/api/keystore/create", {"passphrase": "DEMO end-to-end passphrase"})
    seed = hashlib.sha256(b"dokiman demo key: lycee-demo-soleil 2026").hexdigest()  # public DEMO seed (apps/web/src/lib/demo.ts)
    _, k = desk.handle("POST", "/api/keys/import", {"seedHex": seed, "label": "DEMO lycee-demo-soleil 2026", "issuerId": "lycee-demo-soleil", "demo": True})
    record_id = b64u_encode(secrets.token_bytes(16))
    _, out = desk.handle("POST", "/api/revocations", {"keyId": k["key"]["keyId"], "recordId": record_id, "reason": "ERROR"})
    with urllib.request.urlopen(f"{base}/api/log/revocations/entries", timeout=10) as r:  # noqa: S310
        log = json.loads(r.read())
    in_log = [e for e in log["entries"] if e["data"]["recordId"] == record_id]
    print(json.dumps({"keyId": k["key"]["keyId"], "recordId": record_id, "outbox": out["outbox"], "inPublicLog": in_log[:1], "logHead": log["head"]}, indent=2))
    # Second send of the same record: the API answers 409, the outbox marks it "already".
    again = Outbox(Path(tempfile.mkdtemp(prefix="dokiman-desk-e2e-")), base=base)
    again.add(out["request"])
    print("resend:", again.flush()[0]["status"])
    return 0 if out["outbox"]["status"] == "sent" and in_log else 1


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1] if len(sys.argv) > 1 else os.environ.get("DOKIMAN_REGISTRY_URL", "")))
