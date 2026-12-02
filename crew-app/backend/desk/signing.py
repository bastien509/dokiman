"""Ed25519 signing for the issuer desk, mirroring packages/core (crypto.ts, issue.ts,
envelope.ts, log.ts).

Uses ``cryptography`` (OpenSSL). If it cannot be imported, ``CRYPTO_AVAILABLE`` is
False and every signing call raises ``CryptoUnavailable``; ``/health`` reports it (DSK-2).
"""
from __future__ import annotations

import hashlib
from dataclasses import dataclass
from typing import Any

from .canonical import b64u_decode, b64u_encode, canonicalize
from .records import SchemaError, body_problems, validate_body, validate_card

try:
    from cryptography.exceptions import InvalidSignature
    from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey, Ed25519PublicKey
    from cryptography.hazmat.primitives.serialization import Encoding, PublicFormat

    CRYPTO_AVAILABLE = True
except Exception:  # noqa: BLE001 -- any import failure means "absent"
    CRYPTO_AVAILABLE = False

CTX = {
    "record": "dokiman/record/v1",
    "witness": "dokiman/witness/v1",
    "log": "dokiman/log/v1",
    "logIssuer": "dokiman/log/issuer/v1",
    "head": "dokiman/head/v1",
}
ENVELOPE_VERSION = 1
MAX_ENVELOPE_BYTES = 2048
VERIFY_URL_PREFIX = "https://dokiman.amah.ai/v#"
# Same limit as MAX_URL_CHARS in packages/core/src/envelope.ts (QR-2).
MAX_URL_CHARS = 900


class CryptoUnavailable(RuntimeError):
    code = "CRYPTO_UNAVAILABLE"


class SigningError(ValueError):
    def __init__(self, code: str, msg: str) -> None:
        super().__init__(f"{code}: {msg}")
        self.code = code


def _need_crypto() -> None:
    if not CRYPTO_AVAILABLE:
        raise CryptoUnavailable("the 'cryptography' module is not available; signing is refused")


def sha256(b: bytes) -> bytes:
    return hashlib.sha256(b).digest()


def domain_message(ctx: str, message: bytes) -> bytes:
    return ctx.encode("utf-8") + b"\x00" + message


def key_id_of(public_key: bytes) -> bytes:
    return sha256(public_key)[:8]


@dataclass(frozen=True)
class IssuerKey:
    """An issuer signing key. ``demo`` keys must carry DEMO in their label (REC-7)."""

    label: str
    demo: bool
    seed: bytes  # 32-byte Ed25519 private key

    @property
    def public_key(self) -> bytes:
        _need_crypto()
        return (
            Ed25519PrivateKey.from_private_bytes(self.seed)
            .public_key()
            .public_bytes(Encoding.Raw, PublicFormat.Raw)
        )

    @property
    def key_id(self) -> str:
        return b64u_encode(key_id_of(self.public_key))

    def sign(self, ctx: str, message: bytes) -> bytes:
        _need_crypto()
        return Ed25519PrivateKey.from_private_bytes(self.seed).sign(domain_message(ctx, message))


def verify_sig(ctx: str, message: bytes, signature: bytes, public_key: bytes) -> bool:
    _need_crypto()
    if len(signature) != 64 or len(public_key) != 32:
        return False
    try:
        Ed25519PublicKey.from_public_bytes(public_key).verify(signature, domain_message(ctx, message))
        return True
    except (InvalidSignature, ValueError):
        return False


def body_digest(body: dict[str, Any]) -> str:
    return b64u_encode(sha256(canonicalize(body).encode("utf-8")))


def encode_envelope(key_id: bytes, sig: bytes, card_bytes: bytes) -> bytes:
    if len(key_id) != 8 or len(sig) != 64:
        raise SigningError("ENVELOPE_INVALID", "bad block")
    out = bytes([ENVELOPE_VERSION, 1]) + key_id + sig + card_bytes
    if len(out) > MAX_ENVELOPE_BYTES:
        raise SigningError("ENVELOPE_INVALID", "too large")
    return out


def issue_record(card: dict[str, Any], key: IssuerKey, body: dict[str, Any] | None = None) -> dict[str, Any]:
    """Validate, bind the body and sign, with the rules of issueRecord() in issue.ts.

    The desk holds issuer keys only, so it can never sign a DECLARED record (ISS-6).
    """
    if key.demo and "DEMO" not in key.label:
        raise SigningError("DEMO_RULE", "demo key label lacks DEMO")
    if key.demo and card.get("demo") is not True:
        raise SigningError("DEMO_RULE", "DEMO key signs only demo cards")
    if card.get("trust") == "DECLARED":
        raise SigningError("KEY_ROLE", "issuer keys cannot sign DECLARED records")

    draft = {k: v for k, v in card.items() if k != "bodyDigest"}
    body_text = None
    if body is not None:
        try:
            validate_body(body)
        except SchemaError as exc:
            raise SigningError("SCHEMA_INVALID", str(exc)) from exc
        problems = body_problems(draft, body)
        if problems:
            raise SigningError("BODY_MISMATCH", "; ".join(problems))
        body_text = canonicalize(body)
        draft["bodyDigest"] = body_digest(body)
    try:
        validate_card(draft)
    except SchemaError as exc:
        raise SigningError("SCHEMA_INVALID", str(exc)) from exc

    card_text = canonicalize(draft)
    card_bytes = card_text.encode("utf-8")
    sig = key.sign(CTX["record"], card_bytes)
    envelope = encode_envelope(key_id_of(key.public_key), sig, card_bytes)
    url_length = len(VERIFY_URL_PREFIX) + len(b64u_encode(envelope))
    if url_length > MAX_URL_CHARS:
        raise SigningError(
            "CARD_TOO_LARGE",
            f"the verification link would be {url_length} characters (limit {MAX_URL_CHARS}); shorten the text fields",
        )
    out: dict[str, Any] = {
        "card": draft,
        "cardText": card_text,
        "envelope": b64u_encode(envelope),
        "url": VERIFY_URL_PREFIX + b64u_encode(envelope),
    }
    if body is not None:
        out["body"] = body
        out["bodyText"] = body_text
    return out


def issuer_message(stream: str, op: str, data: dict[str, Any]) -> bytes:
    return canonicalize({"stream": stream, "op": op, "data": data}).encode("utf-8")


def issuer_sign(stream: str, op: str, data: dict[str, Any], key: IssuerKey) -> str:
    """What an issuer submits for a log entry (the operator countersigns on append)."""
    return b64u_encode(key.sign(CTX["logIssuer"], issuer_message(stream, op, data)))


def revocation_request(issuer_id: str, record_id: str, reason: str, key: IssuerKey) -> dict[str, Any]:
    """A signed RECORD_REVOKE submission for POST /api/revocations/entries (RVK-2)."""
    if reason not in ("SUPERSEDED", "ERROR", "FRAUD"):
        raise SigningError("SCHEMA_INVALID", "reason must be SUPERSEDED, ERROR or FRAUD")
    b64u_decode(record_id)
    data = {"issuerId": issuer_id, "recordId": record_id, "keyId": key.key_id, "reason": reason}
    return {"stream": "revocations", "op": "RECORD_REVOKE", "data": data, "issuerSig": issuer_sign("revocations", "RECORD_REVOKE", data, key)}


def operator_message(entry: dict[str, Any]) -> bytes:
    return canonicalize({k: v for k, v in entry.items() if k != "operatorSig"}).encode("utf-8")


def entry_hash(entry: dict[str, Any]) -> str:
    return hashlib.sha256(canonicalize(entry).encode("utf-8")).hexdigest()
