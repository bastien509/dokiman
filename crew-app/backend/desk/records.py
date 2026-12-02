"""Record card and body validation, mirroring packages/core/src/record.ts.

Only what the issuer desk signs is needed here: ISSUED and RECONSTRUCTED records.
The rules for DECLARED cards are still checked so a desk can never produce one
(ISS-6) and so the Python side refuses exactly what the TypeScript side refuses.
"""
from __future__ import annotations

import re
from datetime import date
from typing import Any

from .canonical import CanonicalError, b64u_decode, check_canonical_string

RECORD_TYPES = ("DIPLOMA", "TRANSCRIPT", "BIRTH_CERTIFICATE")
TRUST_LEVELS = ("ISSUED", "RECONSTRUCTED", "DECLARED")
EVIDENCE_KINDS = ("REPORT_CARD_PHOTO", "GRADE_SHEET", "TEACHER_STATEMENT", "REGISTER_PAGE", "OTHER")
ISSUER_ID_RE = re.compile(r"[a-z0-9](?:[a-z0-9-]{1,46})[a-z0-9]")
_DATE_RE = re.compile(r"(\d{4})-(\d{2})-(\d{2})")


class SchemaError(ValueError):
    code = "SCHEMA_INVALID"


def _fail(path: str, msg: str) -> None:
    raise SchemaError(f"{path}: {msg}")


def text(v: Any, max_len: int, path: str) -> None:
    if not isinstance(v, str) or len(v) == 0 or len(v) > max_len:  # len() counts code points
        _fail(path, f"1 to {max_len} characters")
    if v.strip() != v:
        _fail(path, "no leading or trailing spaces")
    try:
        check_canonical_string(v)
    except CanonicalError:
        _fail(path, "NFC text without control characters")


def b64(v: Any, n: int, path: str) -> None:
    try:
        ok = isinstance(v, str) and len(b64u_decode(v)) == n
    except CanonicalError:
        ok = False
    if not ok:
        _fail(path, f"base64url of {n} bytes")


def is_calendar_date(s: Any) -> bool:
    m = _DATE_RE.fullmatch(s) if isinstance(s, str) else None
    if not m:
        return False
    y, mo, d = (int(g) for g in m.groups())
    if not 1900 <= y <= 2100:
        return False
    try:
        date(y, mo, d)
    except ValueError:
        return False
    return True


def iso_date(v: Any, path: str) -> None:
    if not is_calendar_date(v):
        _fail(path, "date YYYY-MM-DD between 1900 and 2100")


def year(v: Any, path: str) -> None:
    if isinstance(v, bool) or not isinstance(v, int) or not 1900 <= v <= 2100:
        _fail(path, "year 1900 to 2100")


def issuer_id(v: Any, path: str) -> None:
    if not isinstance(v, str) or not ISSUER_ID_RE.fullmatch(v):
        _fail(path, "issuer ID: a-z, 0-9, -")


def strict(obj: Any, required: set[str], optional: set[str], path: str) -> dict[str, Any]:
    if not isinstance(obj, dict):
        _fail(path, "object expected")
    extra = set(obj) - required - optional
    if extra:
        _fail(path, f"unknown keys {sorted(extra)}")
    missing = required - set(obj)
    if missing:
        _fail(path, f"missing keys {sorted(missing)}")
    return obj


_COMMON_REQ = {"v", "id", "type", "trust", "issued", "holder", "subject", "demo"}
_COMMON_OPT = {"issuerId", "declaredInstitution", "holderKey", "evidence", "bodyDigest"}


def validate_card(card: Any) -> dict[str, Any]:
    """Raise SchemaError unless ``card`` is a valid card (same rules as cardSchema)."""
    c = strict(card, _COMMON_REQ, _COMMON_OPT, "card")
    if c["v"] != 1 or isinstance(c["v"], bool):
        _fail("v", "must be 1")
    b64(c["id"], 16, "id")
    if c["type"] not in RECORD_TYPES:
        _fail("type", "unknown record type")
    if c["trust"] not in TRUST_LEVELS:
        _fail("trust", "unknown trust level")
    iso_date(c["issued"], "issued")
    h = strict(c["holder"], {"name", "born"}, set(), "holder")
    text(h["name"], 80, "holder.name")
    iso_date(h["born"], "holder.born")
    if not isinstance(c["demo"], bool):
        _fail("demo", "boolean expected")
    if "issuerId" in c:
        issuer_id(c["issuerId"], "issuerId")
    if "declaredInstitution" in c:
        text(c["declaredInstitution"], 80, "declaredInstitution")
    if "holderKey" in c:
        b64(c["holderKey"], 32, "holderKey")
    if "evidence" in c:
        text(c["evidence"], 140, "evidence")
    if "bodyDigest" in c:
        b64(c["bodyDigest"], 32, "bodyDigest")

    s = c["subject"]
    if c["type"] == "DIPLOMA":
        strict(s, {"title", "year"}, set(), "subject")
        text(s["title"], 120, "subject.title")
        year(s["year"], "subject.year")
    elif c["type"] == "TRANSCRIPT":
        strict(s, {"level", "fromYear", "toYear"}, set(), "subject")
        text(s["level"], 80, "subject.level")
        year(s["fromYear"], "subject.fromYear")
        year(s["toYear"], "subject.toYear")
        if s["fromYear"] > s["toYear"]:
            _fail("subject", "fromYear must not be after toYear")
    else:
        strict(s, {"place"}, {"mother", "father"}, "subject")
        text(s["place"], 80, "subject.place")
        for k in ("mother", "father"):
            if k in s:
                text(s[k], 80, f"subject.{k}")

    trust = c["trust"]
    if trust == "DECLARED":
        if "issuerId" in c:
            _fail("issuerId", "DECLARED records have no issuerId")
        if "holderKey" not in c:
            _fail("holderKey", "DECLARED records carry the holder key")
        if "bodyDigest" not in c:
            _fail("bodyDigest", "DECLARED records need a body with 2 witnesses")
        if "evidence" in c:
            _fail("evidence", "evidence is only for RECONSTRUCTED records")
    else:
        if "issuerId" not in c:
            _fail("issuerId", f"{trust} records need an issuerId")
        if "holderKey" in c:
            _fail("holderKey", "holderKey is only for DECLARED records")
        if "declaredInstitution" in c:
            _fail("declaredInstitution", "declaredInstitution is only for DECLARED records")
        if trust == "RECONSTRUCTED":
            if "evidence" not in c:
                _fail("evidence", "RECONSTRUCTED records need an evidence note")
            if "bodyDigest" not in c:
                _fail("bodyDigest", "RECONSTRUCTED records need a body with the evidence list")
        elif "evidence" in c:
            _fail("evidence", "evidence is only for RECONSTRUCTED records")
    return c


def validate_body(body: Any) -> dict[str, Any]:
    b = strict(body, {"v", "recordId"}, {"lines", "evidence", "witnesses"}, "body")
    if b["v"] != 1 or isinstance(b["v"], bool):
        _fail("body.v", "must be 1")
    b64(b["recordId"], 16, "body.recordId")
    if "lines" in b:
        if not isinstance(b["lines"], list) or len(b["lines"]) > 60:
            _fail("body.lines", "at most 60 lines")
        for i, line in enumerate(b["lines"]):
            strict(line, {"subject", "grade"}, {"year"}, f"body.lines.{i}")
            text(line["subject"], 80, f"body.lines.{i}.subject")
            text(line["grade"], 16, f"body.lines.{i}.grade")
            if "year" in line:
                year(line["year"], f"body.lines.{i}.year")
    if "evidence" in b:
        if not isinstance(b["evidence"], list) or not 1 <= len(b["evidence"]) <= 20:
            _fail("body.evidence", "1 to 20 items")
        for i, ev in enumerate(b["evidence"]):
            strict(ev, {"kind", "description", "sha256"}, set(), f"body.evidence.{i}")
            if ev["kind"] not in EVIDENCE_KINDS:
                _fail(f"body.evidence.{i}.kind", "unknown evidence kind")
            text(ev["description"], 140, f"body.evidence.{i}.description")
            b64(ev["sha256"], 32, f"body.evidence.{i}.sha256")
    if "witnesses" in b:
        if not isinstance(b["witnesses"], list) or len(b["witnesses"]) != 2:
            _fail("body.witnesses", "exactly 2 witnesses")
        for i, w in enumerate(b["witnesses"]):
            strict(w, {"name", "relation", "contact", "key", "sig"}, set(), f"body.witnesses.{i}")
            text(w["name"], 80, f"body.witnesses.{i}.name")
            text(w["relation"], 40, f"body.witnesses.{i}.relation")
            text(w["contact"], 80, f"body.witnesses.{i}.contact")
            b64(w["key"], 32, f"body.witnesses.{i}.key")
            b64(w["sig"], 64, f"body.witnesses.{i}.sig")
    return b


def body_problems(card: dict[str, Any], body: dict[str, Any]) -> list[str]:
    """Same checks as bodyProblems() in record.ts."""
    p: list[str] = []
    if body["recordId"] != card["id"]:
        p.append("body recordId differs from card id")
    trust = card["trust"]
    if trust == "RECONSTRUCTED" and "evidence" not in body:
        p.append("RECONSTRUCTED body needs evidence")
    if trust != "RECONSTRUCTED" and "evidence" in body:
        p.append("evidence only for RECONSTRUCTED")
    if trust == "DECLARED":
        if "witnesses" not in body:
            p.append("DECLARED body needs 2 witnesses")
        else:
            keys = {w["key"] for w in body["witnesses"]}
            if len(keys) != 2:
                p.append("witness keys must differ")
            if card.get("holderKey") in keys:
                p.append("holder cannot witness")
    elif "witnesses" in body:
        p.append("witnesses only for DECLARED")
    return p
