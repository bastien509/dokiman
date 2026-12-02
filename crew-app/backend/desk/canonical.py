"""Restricted canonical JSON and strict base64url, byte-identical to packages/core.

Mirrors ``packages/core/src/canonical.ts`` and ``bytes.ts``:
- objects, arrays, strings, safe integers, booleans; no floats, no null;
- object keys match ``[A-Za-z][A-Za-z0-9_]{0,63}`` and are sorted;
- strings are NFC, have no lone surrogates and no control characters
  (U+0000-U+001F, U+007F-U+009F), so only ``"`` and ``\\`` are escaped;
- no whitespace; nesting depth at most 8.
The shared vectors in ``packages/core/test-vectors/`` hold both sides to this.
"""
from __future__ import annotations

import base64
import json
import re
import unicodedata
from typing import Any

MAX_DEPTH = 8
MAX_SAFE_INTEGER = 2**53 - 1
_KEY_RE = re.compile(r"[A-Za-z][A-Za-z0-9_]{0,63}")
_CONTROL_RE = re.compile("[\u0000-\u001f\u007f-\u009f]")
_SURROGATE_RE = re.compile("[\ud800-\udfff]")
_B64U_RE = re.compile(r"[A-Za-z0-9_-]*")


class CanonicalError(ValueError):
    """The value or text is not in the restricted canonical form."""

    code = "CANONICAL_INVALID"


def check_canonical_string(s: str) -> None:
    # json.loads joins a valid surrogate pair into one code point, so any code
    # point left in D800-DFFF is a lone surrogate.
    if _SURROGATE_RE.search(s):
        raise CanonicalError("lone surrogate")
    if _CONTROL_RE.search(s):
        raise CanonicalError("control character")
    if unicodedata.normalize("NFC", s) != s:
        raise CanonicalError("string not NFC")


def _encode_string(s: str) -> str:
    check_canonical_string(s)
    return '"' + s.replace("\\", "\\\\").replace('"', '\\"') + '"'


def _encode(v: Any, depth: int) -> str:
    if depth > MAX_DEPTH:
        raise CanonicalError("too deep")
    if isinstance(v, str):
        return _encode_string(v)
    if isinstance(v, bool):  # before int: bool is a subclass of int
        return "true" if v else "false"
    if isinstance(v, int):
        if abs(v) > MAX_SAFE_INTEGER:
            raise CanonicalError("only safe integers")
        return str(v)
    if isinstance(v, float):
        raise CanonicalError("only safe integers")
    if isinstance(v, (list, tuple)):
        return "[" + ",".join(_encode(x, depth + 1) for x in v) + "]"
    if isinstance(v, dict):
        items = [(k, x) for k, x in v.items() if x is not _OMIT]
        for k, _ in items:
            if not isinstance(k, str) or not _KEY_RE.fullmatch(k):
                raise CanonicalError(f"bad key {k!r}")
        items.sort(key=lambda kv: kv[0])
        return "{" + ",".join(f'"{k}":{_encode(x, depth + 1)}' for k, x in items) + "}"
    raise CanonicalError(f"unsupported value {'null' if v is None else type(v).__name__}")


class _Omit:
    """Marker for a property to leave out (TypeScript's ``undefined``)."""


_OMIT = _Omit()


def canonicalize(value: Any) -> str:
    """Canonical text of a value."""
    return _encode(value, 0)


def _reject_float(_text: str) -> Any:
    raise CanonicalError("only safe integers")


def _reject_constant(_text: str) -> Any:
    raise CanonicalError("not JSON")


def _no_duplicates(pairs: list[tuple[str, Any]]) -> dict[str, Any]:
    out: dict[str, Any] = {}
    for k, v in pairs:
        if k in out:
            raise CanonicalError("duplicate key")
        out[k] = v
    return out


def parse_json(text: str) -> Any:
    """Parse JSON text, refusing floats, NaN/Infinity and duplicate keys."""
    try:
        return json.loads(
            text,
            parse_float=_reject_float,
            parse_constant=_reject_constant,
            object_pairs_hook=_no_duplicates,
        )
    except CanonicalError:
        raise
    except (ValueError, RecursionError) as exc:
        raise CanonicalError("not JSON") from exc


def parse_canonical(text: str, max_length: int = 1_000_000) -> Any:
    """Parse text that must already be canonical; anything else is refused."""
    if len(text) > max_length:
        raise CanonicalError("too long")
    value = parse_json(text)
    if canonicalize(value) != text:
        raise CanonicalError("not canonical")
    return value


def b64u_encode(b: bytes) -> str:
    return base64.urlsafe_b64encode(b).decode("ascii").rstrip("=")


def b64u_decode(s: str) -> bytes:
    """Strict base64url: no padding, URL alphabet only, zero trailing bits."""
    if not isinstance(s, str) or not _B64U_RE.fullmatch(s) or len(s) % 4 == 1:
        raise CanonicalError("invalid base64url")
    raw = base64.urlsafe_b64decode(s + "=" * (-len(s) % 4))
    if b64u_encode(raw) != s:
        raise CanonicalError("non-zero trailing bits")
    return raw
