"""dokiman-desk backend: the issuer desk inside Kiro Crew (DSK-1..4).

Stdlib HTTP server plus ``cryptography`` for Ed25519. The gateway spawns this file
(``backend.entryPoint``), binds it to loopback, and reverse-proxies
``/apps/dokiman-desk/api/*`` to it as ``/api/*``, signing each request with the
per-app secret in ``KIROCREW_PROXY_SECRET``. Every route except health checks that
signature, so another local process cannot reach the signing key (CWE-306).

The private keys live only in the encrypted keystore under the app's data
directory. No route returns key material, and nothing here logs request bodies.

Routes (as the backend sees them):
  GET  /health, /api/health      status, crypto availability, keystore state (unsigned)
  GET  /api/keys                 public key list
  POST /api/keystore/create      {passphrase}
  POST /api/keystore/unlock      {passphrase}
  POST /api/keystore/lock        {}
  POST /api/keys                 {label, issuerId, demo}         generate a key
  POST /api/keys/import          {label, issuerId, demo, seedHex} import a DEMO seed
  POST /api/records              {keyId, card, body?}            sign a record
  POST /api/revocations          {keyId, recordId, reason}       sign, queue and send a revocation
  GET  /api/outbox                                               queued and sent revocations
  POST /api/outbox/flush         {}                              send what is still queued
"""
from __future__ import annotations

import hashlib
import hmac
import json
import logging
import os
import sys
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any

sys.path.insert(0, str(Path(__file__).resolve().parent))

from desk.canonical import CanonicalError  # noqa: E402
from desk.keystore import Keystore, KeystoreError  # noqa: E402
from desk.outbox import Outbox, OutboxError  # noqa: E402
from desk.signing import CRYPTO_AVAILABLE, CryptoUnavailable, SigningError, issue_record, revocation_request  # noqa: E402

APP_NAME = "dokiman-desk"
VERSION = "0.1.0"
MAX_BODY = 64 * 1024
DRAIN_LIMIT = 1024 * 1024
logger = logging.getLogger(APP_NAME)

# ---------------------------------------------------------------------------
# Host bridge: the gateway's own proxy check, feature-detected. When the host
# module is absent (tests, a standalone run), a local copy of the documented v1
# check is used; it needs the same secret and fails closed without it.
# ---------------------------------------------------------------------------
HOST_GAPS: list[str] = []
try:
    from kiro_crew.apps.proxy_auth import (
        ProxyPrincipalReplayCache,
        verify_proxy_request,
        verify_proxy_request_v2,
    )

    _REPLAY_CACHE: Any = ProxyPrincipalReplayCache()
except Exception:  # noqa: BLE001
    HOST_GAPS.append("proxy_auth")
    _REPLAY_CACHE = None
    verify_proxy_request_v2 = None  # type: ignore[assignment]

    def verify_proxy_request(header_value: str, *, method: str, target: str, body: bytes, **_: Any) -> bool:  # type: ignore[misc]
        key = os.environ.get("KIROCREW_PROXY_SECRET", "")
        if not key or not header_value or ":" not in header_value:
            return False
        ts, _, sig = header_value.partition(":")
        if not (ts.isascii() and ts.isdigit()) or not sig or abs(time.time() - int(ts)) > 60:
            return False
        msg = f"{ts}:{method}:{target}:{hashlib.sha256(body or b'').hexdigest()}"
        expected = hmac.new(key.encode(), msg.encode(), hashlib.sha256).hexdigest()
        return hmac.compare_digest(expected.encode(), sig.encode("utf-8", "surrogatepass"))


def data_dir() -> Path:
    """The app's data directory: ``<app root>/data`` (the gateway's layout), or an override."""
    override = os.environ.get("DOKIMAN_DESK_DATA")
    return Path(override) if override else Path(__file__).resolve().parent.parent / "data"


class ApiError(Exception):
    def __init__(self, status: int, code: str, message: str = "") -> None:
        super().__init__(message or code)
        self.status = status
        self.code = code
        self.message = message or code


def _str(body: dict[str, Any], key: str) -> str:
    v = body.get(key)
    if not isinstance(v, str):
        raise ApiError(400, "BAD_REQUEST", f"'{key}' must be a string")
    return v


class Desk:
    """The routes, independent of HTTP so tests can call them directly."""

    def __init__(self, keystore: Keystore, outbox: Outbox | None = None) -> None:
        self.ks = keystore
        self.outbox = outbox or Outbox(keystore.path.parent.parent)

    def health(self) -> dict[str, Any]:
        return {
            "status": "ok" if CRYPTO_AVAILABLE else "degraded",
            "app": APP_NAME,
            "version": VERSION,
            "crypto": CRYPTO_AVAILABLE,
            "signing": "available" if CRYPTO_AVAILABLE else "refused: the 'cryptography' module is missing",
            "hostGaps": HOST_GAPS,
            "keystore": self.ks.status(),
        }

    def handle(self, method: str, route: str, body: dict[str, Any]) -> tuple[int, dict[str, Any]]:
        if method == "GET" and route in ("/health", "/api/health"):
            return 200, self.health()
        if method == "GET" and route == "/api/outbox":
            return 200, {"items": self.outbox.items()}
        if method == "GET" and route == "/api/keys":
            return 200, {"keys": [k.public() for k in self.ks.list_keys()], "keystore": self.ks.status()}
        if method != "POST":
            raise ApiError(404, "NOT_FOUND")
        if route == "/api/keystore/create":
            self.ks.create(_str(body, "passphrase"))
            return 200, {"keystore": self.ks.status()}
        if route == "/api/keystore/unlock":
            self.ks.unlock(_str(body, "passphrase"))
            return 200, {"keystore": self.ks.status()}
        if route == "/api/keystore/lock":
            self.ks.lock()
            return 200, {"keystore": self.ks.status()}
        if route == "/api/keys":
            info = self.ks.generate_key(_str(body, "label"), _str(body, "issuerId"), body.get("demo") is True)
            return 200, {"key": info.public()}
        if route == "/api/keys/import":
            info = self.ks.import_key(_str(body, "seedHex"), _str(body, "label"), _str(body, "issuerId"), body.get("demo") is True)
            return 200, {"key": info.public()}
        if route == "/api/records":
            key, info = self.ks.signing_key(_str(body, "keyId"))
            card = body.get("card")
            if not isinstance(card, dict):
                raise ApiError(400, "BAD_REQUEST", "'card' must be an object")
            if card.get("issuerId") != info.issuer_id:
                raise ApiError(400, "ISSUER_MISMATCH", "the card's issuerId is not this key's issuer")
            rec_body = body.get("body")
            if rec_body is not None and not isinstance(rec_body, dict):
                raise ApiError(400, "BAD_REQUEST", "'body' must be an object")
            return 200, {"record": issue_record(card, key, rec_body), "signedWith": info.public()}
        if route == "/api/revocations":
            key, info = self.ks.signing_key(_str(body, "keyId"))
            req = revocation_request(info.issuer_id, _str(body, "recordId"), _str(body, "reason"), key)
            self.outbox.add(req)
            items = self.outbox.flush()
            item = next(i for i in items if i["request"]["data"] == req["data"])
            return 200, {"request": req, "outbox": item}
        if route == "/api/outbox/flush":
            return 200, {"items": self.outbox.flush()}
        raise ApiError(404, "NOT_FOUND")


_STATUS_FOR = {
    "KEYSTORE_LOCKED": 423,
    "WRONG_PASSPHRASE": 403,
    "KEYSTORE_EXISTS": 409,
    "KEY_EXISTS": 409,
    "KEY_NOT_FOUND": 404,
    "KEYSTORE_MISSING": 404,
}


def make_handler(desk: Desk) -> type[BaseHTTPRequestHandler]:
    class Handler(BaseHTTPRequestHandler):
        server_version = "DokimanDesk/0.1"

        def log_message(self, fmt: str, *args: Any) -> None:  # never log bodies
            logger.info("%s %s", self.command, self.path.split("?", 1)[0])

        def _json(self, status: int, data: dict[str, Any]) -> None:
            out = json.dumps(data, ensure_ascii=False).encode("utf-8")
            self.send_response(status)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(out)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(out)

        def _authorized(self, method: str, route: str, raw: bytes) -> bool:
            if route in ("/health", "/api/health"):
                return True
            if not verify_proxy_request(self.headers.get("X-KiroCrew-Proxy", ""), method=method, target=self.path, body=raw):
                return False
            nonce = self.headers.get("X-KiroCrew-Proxy-Nonce")
            v2 = self.headers.get("X-KiroCrew-Proxy-V2")
            if verify_proxy_request_v2 is not None and nonce and v2:
                return bool(
                    verify_proxy_request_v2(v2, nonce, method=method, target=self.path, body=raw, replay_cache=_REPLAY_CACHE)
                )
            return True

        def _serve(self, method: str) -> None:
            route = self.path.split("?", 1)[0].rstrip("/") or "/"
            length = int(self.headers.get("Content-Length") or 0)
            if length > MAX_BODY:
                # Read and drop a moderately oversized body before answering, so the client
                # is not cut off while still sending (seen as ConnectionAbortedError on Windows).
                if length <= DRAIN_LIMIT:
                    self.rfile.read(length)
                self.close_connection = True
                self._json(413, {"error": "request too large", "code": "TOO_LARGE"})
                return
            raw = self.rfile.read(length) if length else b""
            if not self._authorized(method, route, raw):
                self._json(401, {"error": "unauthorized", "code": "UNAUTHORIZED"})
                return
            try:
                body = json.loads(raw.decode("utf-8")) if raw else {}
                if not isinstance(body, dict):
                    raise ApiError(400, "BAD_REQUEST", "JSON object expected")
                status, data = desk.handle(method, route, body)
                self._json(status, data)
            except (ApiError, KeystoreError, SigningError, CanonicalError, CryptoUnavailable, OutboxError) as exc:
                code = getattr(exc, "code", "BAD_REQUEST")
                status = getattr(exc, "status", None) or _STATUS_FOR.get(code, 503 if code == "CRYPTO_UNAVAILABLE" else 400)
                self._json(status, {"error": getattr(exc, "message", str(exc)), "code": code})
            except (UnicodeDecodeError, json.JSONDecodeError):
                self._json(400, {"error": "invalid JSON", "code": "BAD_REQUEST"})
            except Exception:  # noqa: BLE001
                logger.exception("%s %s failed", method, route)
                self._json(500, {"error": "internal error", "code": "INTERNAL"})

        def do_GET(self) -> None:  # noqa: N802
            self._serve("GET")

        def do_POST(self) -> None:  # noqa: N802
            self._serve("POST")

    return Handler


class Server(ThreadingHTTPServer):
    # From the Kiro Crew scaffold: on Windows SO_REUSEADDR would let a second copy
    # bind a port with a live listener, so the bind must be allowed to fail there.
    allow_reuse_address = not sys.platform.startswith("win")
    daemon_threads = True


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
    port = int(os.environ.get("PORT", "9100"))
    desk = Desk(Keystore(data_dir()))
    logger.info("%s backend on 127.0.0.1:%d (crypto=%s, host gaps=%s)", APP_NAME, port, CRYPTO_AVAILABLE, HOST_GAPS)
    Server(("127.0.0.1", port), make_handler(desk)).serve_forever()


if __name__ == "__main__":
    main()
