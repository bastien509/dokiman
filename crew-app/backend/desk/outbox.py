"""Revocation outbox (DSK-5, task T3.4).

A signed RECORD_REVOKE request is saved here first, then sent to the Dokiman registry
API (``POST <registry>/api/log/revocations/entries``, body ``{data, issuerSig}``). If the
API cannot be reached (offline school, power cut), the request stays queued and is sent
on the next flush. Nothing secret is stored: the request is public once appended, and it
is signed, so it cannot be changed in the queue without failing on the server.

Outcomes:
- ``sent``: the API appended it (HTTP 201), with the log sequence number.
- ``already``: the record was already revoked (HTTP 409); nothing left to do.
- ``rejected``: the API refused it for good (other 4xx, e.g. KEY_NOT_ACTIVE); kept with the code.
- ``queued``: network error, timeout or 5xx; tried again on the next flush.
This is the only module of the desk that makes outbound HTTP calls (``permissions.network``).
"""
from __future__ import annotations

import json
import os
import threading
import time
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any, Callable
from urllib.parse import urlsplit

DEFAULT_REGISTRY = "https://dokiman.amah.ai"
ROUTE = "/api/log/revocations/entries"
TIMEOUT_SECONDS = 10


class OutboxError(ValueError):
    def __init__(self, code: str, msg: str = "") -> None:
        super().__init__(f"{code}: {msg}" if msg else code)
        self.code = code


def registry_base(value: str | None = None) -> str:
    """The registry base URL: HTTPS, or plain HTTP to loopback only (local testing)."""
    base = (value or os.environ.get("DOKIMAN_REGISTRY_URL") or DEFAULT_REGISTRY).rstrip("/")
    parts = urlsplit(base)
    loopback = parts.hostname in ("127.0.0.1", "localhost", "::1")
    if parts.scheme != "https" and not (parts.scheme == "http" and loopback):
        raise OutboxError("BAD_REGISTRY_URL", "use https://, or http:// to localhost only")
    if parts.path or parts.query or parts.fragment:
        raise OutboxError("BAD_REGISTRY_URL", "give the site root, e.g. https://dokiman.amah.ai")
    return base


Post = Callable[[str, bytes], tuple[int, dict[str, Any]]]


def http_post(url: str, body: bytes) -> tuple[int, dict[str, Any]]:
    req = urllib.request.Request(url, data=body, method="POST", headers={"Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=TIMEOUT_SECONDS) as r:  # noqa: S310 -- scheme checked in registry_base
            return r.status, json.loads(r.read() or b"{}")
    except urllib.error.HTTPError as e:
        try:
            return e.code, json.loads(e.read() or b"{}")
        except ValueError:
            return e.code, {}


class Outbox:
    def __init__(self, data_dir: Path, *, post: Post = http_post, base: str | None = None, clock: Callable[[], float] = time.time) -> None:
        self.path = Path(data_dir) / "outbox.json"
        self._post = post
        self._base = base
        self._clock = clock
        self._lock = threading.RLock()

    def _now(self) -> str:
        return time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(self._clock()))

    def _read(self) -> list[dict[str, Any]]:
        try:
            items = json.loads(self.path.read_text(encoding="utf-8"))
        except FileNotFoundError:
            return []
        except (OSError, ValueError) as exc:
            raise OutboxError("OUTBOX_CORRUPT") from exc
        if not isinstance(items, list):
            raise OutboxError("OUTBOX_CORRUPT")
        return items

    def _write(self, items: list[dict[str, Any]]) -> None:
        self.path.parent.mkdir(parents=True, exist_ok=True)
        tmp = self.path.with_suffix(".tmp")
        tmp.write_text(json.dumps(items, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
        os.replace(tmp, self.path)

    def items(self) -> list[dict[str, Any]]:
        with self._lock:
            return self._read()

    def add(self, request: dict[str, Any]) -> dict[str, Any]:
        """Queue a signed revocation request (the dict from signing.revocation_request)."""
        if request.get("op") != "RECORD_REVOKE" or not isinstance(request.get("data"), dict) or not request.get("issuerSig"):
            raise OutboxError("BAD_REQUEST", "a signed RECORD_REVOKE request is expected")
        with self._lock:
            items = self._read()
            key = (request["data"].get("issuerId"), request["data"].get("recordId"))
            for it in items:
                if (it["request"]["data"].get("issuerId"), it["request"]["data"].get("recordId")) == key and it["status"] in ("queued", "sent", "already"):
                    return it
            item = {"request": request, "status": "queued", "queuedAt": self._now(), "attempts": 0}
            items.append(item)
            self._write(items)
            return item

    def _send(self, item: dict[str, Any], base: str) -> None:
        body = json.dumps({"data": item["request"]["data"], "issuerSig": item["request"]["issuerSig"]}).encode("utf-8")
        item["attempts"] += 1
        item["lastTriedAt"] = self._now()
        try:
            status, reply = self._post(base + ROUTE, body)
        except (urllib.error.URLError, OSError, TimeoutError, ValueError) as exc:
            item["status"] = "queued"
            item["lastError"] = f"unreachable: {type(exc).__name__}"
            return
        code = reply.get("error") if isinstance(reply, dict) else None
        if status == 201:
            item["status"] = "sent"
            item["seq"] = (reply.get("entry") or {}).get("seq")
            item.pop("lastError", None)
        elif status == 409 and code == "REVOCATION_REJECTED":
            item["status"] = "already"
            item["lastError"] = code
        elif 400 <= status < 500 and status not in (408, 429):
            item["status"] = "rejected"
            item["lastError"] = code or f"HTTP {status}"
        else:
            item["status"] = "queued"
            item["lastError"] = code or f"HTTP {status}"

    def flush(self) -> list[dict[str, Any]]:
        """Try to send every queued item; returns the whole outbox afterwards."""
        base = registry_base(self._base)
        with self._lock:
            items = self._read()
            for it in items:
                if it["status"] == "queued":
                    self._send(it, base)
            self._write(items)
            return items
