"""UI layout regression (bug found in Kiro Crew, 2026-12-02: sections squeezed, page not
scrollable). The real check renders the page in headless Chrome/Edge (ui/test/layout.test.mjs);
the source checks below run everywhere."""
import re
import shutil
import subprocess
from pathlib import Path

import pytest

from conftest import APP_ROOT

UI = APP_ROOT / "ui"
SRC = (UI / "src" / "DeskPage.tsx").read_text(encoding="utf-8")
BROWSERS = [
    Path("C:/Program Files/Google/Chrome/Application/chrome.exe"),
    Path("C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"),
    Path("/usr/bin/google-chrome"),
    Path("/usr/bin/chromium"),
]


def test_no_tailwind_arbitrary_values_in_the_ui():
    # The dashboard's CSS may not contain classes like min-h-[44px]; use inline styles.
    for path in (UI / "src").rglob("*.tsx"):
        hits = re.findall(r"\b[a-z-]+-\[[^\]]+\]", path.read_text(encoding="utf-8"))
        assert not hits, f"{path.name}: {hits}"


def test_scroll_area_is_a_content_sized_grid_not_a_shrinking_flex_column():
    assert 'data-testid="dk-scroll" style={SCROLL_STYLE}' in SRC
    block = SRC[SRC.index("const SCROLL_STYLE") : SRC.index("} as const", SRC.index("const SCROLL_STYLE"))]
    assert "overflowY: 'auto'" in block and "display: 'grid'" in block and "gridAutoRows: 'max-content'" in block
    assert "flexDirection" not in block


def test_built_bundle_has_the_fix():
    dist = (UI / "dist" / "index.mjs").read_text(encoding="utf-8")
    assert 'gridAutoRows: "max-content"' in dist, "rebuild crew-app/ui (npm run build)"


@pytest.mark.skipif(not any(p.exists() for p in BROWSERS), reason="no Chrome or Edge")
@pytest.mark.skipif(not (UI / "node_modules" / "vite").exists(), reason="run npm install in crew-app/ui")
def test_layout_in_a_real_browser():
    node = shutil.which("node.exe") or shutil.which("node")
    assert node, "node not found"
    r = subprocess.run([node, "test/layout.test.mjs"], cwd=UI, capture_output=True, text=True, timeout=180)
    assert r.returncode == 0, r.stdout + r.stderr
    assert "layout test: passed" in r.stdout
