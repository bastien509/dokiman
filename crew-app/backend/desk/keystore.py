"""Encrypted issuer keystore (DSK-4).

One JSON file, ``<data>/keys/keystore.json``. Each private key (32-byte Ed25519 seed)
is sealed with AES-256-GCM under a key derived from the desk passphrase with scrypt
(N=2^17, r=8, p=1, the OWASP figure). Public data (label, issuer, key ID) stays
readable so the desk can list keys while locked. Writes go to a temp file in the
same directory, then ``os.replace``, so a crash never leaves half a file.
Key material is never logged and never returned by any method.
"""
from __future__ import annotations

import hashlib
import json
import os
import threading
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Callable

from .canonical import b64u_decode, b64u_encode
from .records import issuer_id as check_issuer_id
from .records import text as check_text
from .signing import IssuerKey, SigningError, _need_crypto

try:
    from cryptography.exceptions import InvalidTag
    from cryptography.hazmat.primitives.ciphers.aead import AESGCM
except Exception:  # noqa: BLE001
    AESGCM = None  # type: ignore[assignment,misc]

    class InvalidTag(Exception):  # type: ignore[no-redef]
        pass


SCRYPT = {"n": 2**17, "r": 8, "p": 1}
SCRYPT_MIN_N = 2**17
MIN_PASSPHRASE = 12
AUTO_LOCK_SECONDS = 15 * 60
_CHECK_PLAINTEXT = b"dokiman-desk keystore v1"
_AAD_CHECK = b"dokiman-desk/keystore/check/v1"
_AAD_KEY = b"dokiman-desk/keystore/key/v1\x00"


class KeystoreError(ValueError):
    def __init__(self, code: str, msg: str = "") -> None:
        super().__init__(f"{code}: {msg}" if msg else code)
        self.code = code


@dataclass(frozen=True)
class KeyInfo:
    key_id: str
    label: str
    issuer_id: str
    demo: bool
    public_key: str
    created_at: str

    def public(self) -> dict[str, Any]:
        return {
            "keyId": self.key_id,
            "label": self.label,
            "issuerId": self.issuer_id,
            "demo": self.demo,
            "publicKey": self.public_key,
            "createdAt": self.created_at,
        }


def _derive(passphrase: str, salt: bytes, n: int, r: int, p: int) -> bytes:
    import unicodedata

    pw = unicodedata.normalize("NFC", passphrase).encode("utf-8")
    return hashlib.scrypt(pw, salt=salt, n=n, r=r, p=p, maxmem=256 * 1024 * 1024, dklen=32)


class Keystore:
    def __init__(
        self,
        data_dir: Path,
        *,
        scrypt_params: dict[str, int] | None = None,
        min_n: int = SCRYPT_MIN_N,
        clock: Callable[[], float] = time.time,
        random_bytes: Callable[[int], bytes] = os.urandom,
    ) -> None:
        self.path = Path(data_dir) / "keys" / "keystore.json"
        self._params = scrypt_params or SCRYPT
        # Test-only knob, like the core vault's minIterations: product code keeps the floor.
        self._min_n = min_n
        self._clock = clock
        self._rand = random_bytes
        self._lock = threading.RLock()
        self._kek: bytes | None = None
        self._last_use = 0.0

    # ---------- state ----------
    def exists(self) -> bool:
        return self.path.is_file()

    def unlocked(self) -> bool:
        with self._lock:
            if self._kek is not None and self._clock() - self._last_use > AUTO_LOCK_SECONDS:
                self._kek = None
            return self._kek is not None

    def status(self) -> dict[str, Any]:
        return {"exists": self.exists(), "unlocked": self.unlocked(), "autoLockSeconds": AUTO_LOCK_SECONDS}

    def _read(self) -> dict[str, Any]:
        try:
            data = json.loads(self.path.read_text(encoding="utf-8"))
        except FileNotFoundError as exc:
            raise KeystoreError("KEYSTORE_MISSING") from exc
        except (OSError, ValueError) as exc:
            raise KeystoreError("KEYSTORE_CORRUPT") from exc
        if not isinstance(data, dict) or data.get("v") != 1:
            raise KeystoreError("KEYSTORE_CORRUPT")
        return data

    def _write(self, data: dict[str, Any]) -> None:
        self.path.parent.mkdir(parents=True, exist_ok=True)
        tmp = self.path.with_suffix(".tmp")
        tmp.write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
        os.replace(tmp, self.path)

    def _aes(self) -> Any:
        _need_crypto()
        if AESGCM is None:
            raise KeystoreError("CRYPTO_UNAVAILABLE")
        assert self._kek is not None
        return AESGCM(self._kek)

    def _touch(self) -> None:
        self._last_use = self._clock()

    # ---------- passphrase ----------
    def create(self, passphrase: str) -> None:
        with self._lock:
            if self.exists():
                raise KeystoreError("KEYSTORE_EXISTS")
            if len(passphrase) < MIN_PASSPHRASE:
                raise KeystoreError("PASSPHRASE_TOO_SHORT", f"at least {MIN_PASSPHRASE} characters")
            _need_crypto()
            salt = self._rand(16)
            self._kek = _derive(passphrase, salt, **self._params)
            iv = self._rand(12)
            check = self._aes().encrypt(iv, _CHECK_PLAINTEXT, _AAD_CHECK)
            self._write(
                {
                    "v": 1,
                    "kdf": {"name": "scrypt", **self._params, "salt": b64u_encode(salt)},
                    "check": {"iv": b64u_encode(iv), "ct": b64u_encode(check)},
                    "keys": [],
                }
            )
            self._touch()

    def unlock(self, passphrase: str) -> None:
        with self._lock:
            data = self._read()
            kdf = data.get("kdf", {})
            if kdf.get("name") != "scrypt":
                raise KeystoreError("KEYSTORE_UNSUPPORTED_KDF")
            if not isinstance(kdf.get("n"), int) or kdf["n"] < self._min_n:
                raise KeystoreError("KEYSTORE_WEAK_KDF")
            kek = _derive(passphrase, b64u_decode(kdf["salt"]), kdf["n"], kdf["r"], kdf["p"])
            _need_crypto()
            try:
                AESGCM(kek).decrypt(b64u_decode(data["check"]["iv"]), b64u_decode(data["check"]["ct"]), _AAD_CHECK)
            except InvalidTag as exc:
                raise KeystoreError("WRONG_PASSPHRASE") from exc
            self._kek = kek
            self._touch()

    def lock(self) -> None:
        with self._lock:
            self._kek = None

    def _require_unlocked(self) -> None:
        if not self.unlocked():
            raise KeystoreError("KEYSTORE_LOCKED")

    # ---------- keys ----------
    def list_keys(self) -> list[KeyInfo]:
        if not self.exists():
            return []
        return [
            KeyInfo(k["keyId"], k["label"], k["issuerId"], k["demo"], k["publicKey"], k["createdAt"])
            for k in self._read()["keys"]
        ]

    def _add(self, seed: bytes, label: str, issuer_id: str, demo: bool) -> KeyInfo:
        check_text(label, 80, "label")
        check_issuer_id(issuer_id, "issuerId")
        if demo and "DEMO" not in label:
            raise KeystoreError("DEMO_RULE", "a DEMO key needs DEMO in its label")
        if len(seed) != 32:
            raise KeystoreError("BAD_SEED", "Ed25519 seed must be 32 bytes")
        with self._lock:
            self._require_unlocked()
            data = self._read()
            key = IssuerKey(label=label, demo=demo, seed=seed)
            key_id = key.key_id
            if any(k["keyId"] == key_id for k in data["keys"]):
                raise KeystoreError("KEY_EXISTS")
            iv = self._rand(12)
            sealed = self._aes().encrypt(iv, seed, _AAD_KEY + key_id.encode("ascii"))
            info = KeyInfo(
                key_id,
                label,
                issuer_id,
                demo,
                b64u_encode(key.public_key),
                time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(self._clock())),
            )
            data["keys"].append({**info.public(), "iv": b64u_encode(iv), "ct": b64u_encode(sealed)})
            self._write(data)
            self._touch()
            return info

    def generate_key(self, label: str, issuer_id: str, demo: bool) -> KeyInfo:
        return self._add(self._rand(32), label, issuer_id, demo)

    def import_key(self, seed_hex: str, label: str, issuer_id: str, demo: bool) -> KeyInfo:
        try:
            seed = bytes.fromhex(seed_hex)
        except (ValueError, TypeError) as exc:
            raise KeystoreError("BAD_SEED", "seed must be 64 hex characters") from exc
        return self._add(seed, label, issuer_id, demo)

    def signing_key(self, key_id: str) -> tuple[IssuerKey, KeyInfo]:
        with self._lock:
            self._require_unlocked()
            for k in self._read()["keys"]:
                if k["keyId"] == key_id:
                    try:
                        seed = self._aes().decrypt(b64u_decode(k["iv"]), b64u_decode(k["ct"]), _AAD_KEY + key_id.encode("ascii"))
                    except InvalidTag as exc:
                        raise KeystoreError("KEYSTORE_CORRUPT", "a key does not decrypt") from exc
                    key = IssuerKey(label=k["label"], demo=k["demo"], seed=seed)
                    if key.key_id != key_id:
                        raise KeystoreError("KEYSTORE_CORRUPT", "key ID does not match")
                    self._touch()
                    info = KeyInfo(k["keyId"], k["label"], k["issuerId"], k["demo"], k["publicKey"], k["createdAt"])
                    return key, info
            raise KeystoreError("KEY_NOT_FOUND")


__all__ = ["Keystore", "KeystoreError", "KeyInfo", "SigningError"]
