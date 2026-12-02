"""DSK-5 / T3.4: signed revocations are queued, sent, and kept when the registry is unreachable."""
import json

import pytest

from desk.outbox import ROUTE, Outbox, OutboxError, registry_base
from desk.signing import revocation_request

BASE = "https://dokiman.example"


class FakeApi:
    """Answers like apps/web/server/app.ts: 201 {entry}, 409 {error}, 403 {error}, or raises."""

    def __init__(self, *answers):
        self.answers = list(answers)
        self.calls = []

    def __call__(self, url, body):
        self.calls.append((url, json.loads(body)))
        a = self.answers.pop(0)
        if isinstance(a, Exception):
            raise a
        return a


@pytest.fixture()
def request_(vector_keys):
    return revocation_request("lycee-demo-soleil", "AgICAgICAgICAgICAgICAg", "ERROR", vector_keys["lyceeA"])


def test_sent_on_201_with_the_body_the_api_expects(tmp_path, request_):
    api = FakeApi((201, {"entry": {"seq": 7}}))
    ob = Outbox(tmp_path, post=api, base=BASE)
    ob.add(request_)
    [item] = ob.flush()
    assert item["status"] == "sent" and item["seq"] == 7 and item["attempts"] == 1
    url, body = api.calls[0]
    assert url == BASE + ROUTE == "https://dokiman.example/api/log/revocations/entries"
    assert body == {"data": request_["data"], "issuerSig": request_["issuerSig"]}


def test_unreachable_stays_queued_then_sends_later(tmp_path, request_):
    api = FakeApi(OSError("offline"), TimeoutError(), (503, {}), (201, {"entry": {"seq": 3}}))
    ob = Outbox(tmp_path, post=api, base=BASE)
    ob.add(request_)
    for _ in range(3):
        [item] = ob.flush()
        assert item["status"] == "queued"
    # The queue survives a restart of the backend (it is a file).
    [item] = Outbox(tmp_path, post=api, base=BASE).flush()
    assert item["status"] == "sent" and item["attempts"] == 4 and "lastError" not in item


def test_already_revoked_and_rejected_are_final(tmp_path, request_, vector_keys):
    api = FakeApi((409, {"error": "REVOCATION_REJECTED"}), (403, {"error": "KEY_NOT_ACTIVE"}))
    ob = Outbox(tmp_path, post=api, base=BASE)
    ob.add(request_)
    other = revocation_request("lycee-demo-soleil", "AwMDAwMDAwMDAwMDAwMDAw", "FRAUD", vector_keys["lyceeA"])
    ob.add(other)
    a, b = ob.flush()
    assert (a["status"], b["status"]) == ("already", "rejected")
    assert b["lastError"] == "KEY_NOT_ACTIVE"
    ob.flush()
    assert len(api.calls) == 2  # final outcomes are not retried


def test_the_same_record_is_queued_once(tmp_path, request_):
    ob = Outbox(tmp_path, post=FakeApi(), base=BASE)
    first = ob.add(request_)
    second = ob.add(request_)
    assert first == second and len(ob.items()) == 1


def test_only_signed_revocations_are_accepted(tmp_path, request_):
    ob = Outbox(tmp_path, post=FakeApi(), base=BASE)
    with pytest.raises(OutboxError):
        ob.add({**request_, "issuerSig": ""})
    with pytest.raises(OutboxError):
        ob.add({**request_, "op": "KEY_ADD"})


def test_registry_url_must_be_https_or_loopback():
    assert registry_base("https://dokiman.amah.ai/") == "https://dokiman.amah.ai"
    assert registry_base("http://127.0.0.1:4095") == "http://127.0.0.1:4095"
    for bad in ("http://dokiman.amah.ai", "ftp://x", "https://dokiman.amah.ai/api", "file:///etc/passwd"):
        with pytest.raises(OutboxError):
            registry_base(bad)
