"""The desk's .dokiman.json download must be the format the website reads, so a record signed in
Kiro Crew opens in the verifier and the wallet. Bug found on 2026-12-04 while writing the judges'
test guide: the desk wrote format "dokiman/record-file/v1", the site only accepts "dokiman-record".
Inside the Dokiman monorepo the expected format is read from the site's own parser; in the
standalone dokiman-desk repo (no website code) it falls back to the same fixed value."""
import re

from conftest import APP_ROOT, REPO_ROOT

DESK_SRC = (APP_ROOT / "ui" / "src" / "DeskPage.tsx").read_text(encoding="utf-8")
DESK_BUNDLE = (APP_ROOT / "ui" / "dist" / "index.mjs").read_text(encoding="utf-8")
SITE_PARSER = REPO_ROOT / "apps" / "web" / "src" / "lib" / "records.ts"


def expected_format() -> tuple[str, str]:
    if SITE_PARSER.exists():
        m = re.search(r'j\.format === "([^"]+)" && j\.v === (\d+)', SITE_PARSER.read_text(encoding="utf-8"))
        assert m, "parseRecordFile changed; update this test"
        return m.group(1), m.group(2)
    return "dokiman-record", "1"


def test_desk_writes_the_format_the_site_reads():
    fmt, version = expected_format()
    assert f"format: '{fmt}', v: {version}, url: r.url" in DESK_SRC
    assert f'format: "{fmt}",' in DESK_BUNDLE and f"v: {version}," in DESK_BUNDLE, "rebuild crew-app/ui (npm run build)"
    assert "dokiman/record-file/v1" not in DESK_SRC + DESK_BUNDLE
