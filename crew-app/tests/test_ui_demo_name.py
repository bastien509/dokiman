"""The desk page says the holder's name must contain DEMO (honesty.md: demo data is marked
DEMO in the record itself), so the sign button must stay disabled until it does. Finding 18 of
the honesty-reviewer run inside Kiro Crew, 2026-12-04."""
import json

from conftest import APP_ROOT

UI = APP_ROOT / "ui"


def test_label_says_demo_in_every_language():
    en = json.loads((UI / "src" / "i18n" / "en.json").read_text(encoding="utf-8"))
    assert "DEMO" in en["sign.holderName"]
    for lang in ("ht", "fr", "es"):
        cat = json.loads((UI / "src" / "i18n" / f"{lang}.json").read_text(encoding="utf-8"))
        assert "DEMO" in cat["sign.holderName"]["text"], lang


def test_sign_button_needs_demo_in_the_name_in_source_and_bundle():
    src = (UI / "src" / "DeskPage.tsx").read_text(encoding="utf-8")
    assert "disabled={busy || !name.includes('DEMO') || !born}" in src
    bundle = (UI / "dist" / "index.mjs").read_text(encoding="utf-8")
    assert 'name.includes("DEMO")' in bundle, "rebuild crew-app/ui (npm run build)"
