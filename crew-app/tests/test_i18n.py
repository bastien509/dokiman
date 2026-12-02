"""I18N-2 and I18N-3 for the desk page: four catalogs, the same keys, unreviewed marked."""
import json

import pytest

from conftest import APP_ROOT

I18N = APP_ROOT / "ui" / "src" / "i18n"
EN = json.loads((I18N / "en.json").read_text(encoding="utf-8"))


@pytest.mark.parametrize("lang", ["ht", "fr", "es"])
def test_same_keys_and_review_flags(lang):
    cat = json.loads((I18N / f"{lang}.json").read_text(encoding="utf-8"))
    assert set(cat) == set(EN), set(cat) ^ set(EN)
    for key, m in cat.items():
        assert set(m) == {"text", "needsReview"}, key
        assert isinstance(m["text"], str) and m["text"].strip(), key
        # Drafted by Kiro; stays True until the founder reviews it.
        assert m["needsReview"] is True, key


def test_english_has_no_forbidden_claims():
    text = " ".join(EN.values()).lower()
    for banned in ("certified", "legally valid", "government-approved", "official copy", "apostille", "unhackable", "immutable", "blockchain", "authentic"):
        assert banned not in text, banned
