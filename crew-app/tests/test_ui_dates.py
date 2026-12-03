"""Issue-date regression (found 2026-12-02 at 9:44 pm in the Dominican Republic: the desk filled in
2026-12-03). The default issue date must be the computer's local calendar date, not the UTC date."""
import os
import re
import shutil
import subprocess

import pytest

from conftest import APP_ROOT

UI = APP_ROOT / "ui"
SRC = (UI / "src" / "DeskPage.tsx").read_text(encoding="utf-8")


def test_default_issue_date_is_local_not_utc():
    assert "toISOString().slice(0, 10)" not in SRC
    m = re.search(r"const today = .*", SRC)
    assert m and "getFullYear()" in m.group(0) and "getMonth() + 1" in m.group(0) and "getDate()" in m.group(0)


def test_built_bundle_has_the_local_date():
    dist = (UI / "dist" / "index.mjs").read_text(encoding="utf-8")
    assert "toISOString().slice(0, 10)" not in dist, "rebuild crew-app/ui (npm run build)"
    assert "getFullYear()" in dist


@pytest.mark.skipif(shutil.which("node") is None, reason="node not installed")
def test_local_date_rule_in_a_utc_minus_4_evening():
    # The same expression as DeskPage.tsx, run by Node with the clock at 9:44 pm on 2 Dec in UTC-4
    # (01:44 UTC on 3 Dec): the local date is 2026-12-02, the UTC date would be 2026-12-03.
    expr = re.search(r"const today = \(d = new Date\(\)\) => (`[^`]+`)", SRC).group(1)
    js = (
        "const pad2 = (n) => String(n).padStart(2, '0');"
        f"const today = (d) => {expr};"
        "const d = new Date(2026, 11, 2, 21, 44);"
        "console.log(today(d), d.toISOString().slice(0, 10));"
    )
    out = subprocess.run(["node", "-e", js], capture_output=True, text=True, env={**os.environ, "TZ": "America/Santo_Domingo"}, timeout=30)
    local, utc = out.stdout.split()
    assert local == "2026-12-02"
    assert utc == "2026-12-03"
