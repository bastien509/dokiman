"""DSK-1: the manifest matches the Kiro Crew App Kit shape seen in installed apps, and the
built UI bundle imports only the host modules the dashboard provides."""
import json
import re

from conftest import APP_ROOT

MANIFEST = json.loads((APP_ROOT / "app.json").read_text(encoding="utf-8"))
HOST_MODULES = {"react", "react-dom", "react/jsx-runtime", "lucide-react", "@kirocrew/app-sdk", "@kirocrew/app-sdk/ui"}


def test_manifest_fields():
    assert MANIFEST["name"] == "dokiman-desk"
    assert MANIFEST["backend"] == {"entryPoint": "backend/server.py", "port": "auto", "healthCheck": "/health"}
    assert MANIFEST["permissions"]["api"] == ["/apps/dokiman-desk/api"]
    assert MANIFEST["ui"]["pages"][0]["route"] == "/apps/dokiman-desk"
    assert MANIFEST["defaultEnabled"] is False
    # The keystore directory is masked from every other sandboxed process.
    assert MANIFEST["credentialMasks"] == ["keys/"]
    assert "DEMO" in MANIFEST["description"]
    # The outbox sends signed revocations to the registry API (T3.4).
    assert MANIFEST["permissions"]["network"] is True


def test_referenced_files_exist():
    assert (APP_ROOT / MANIFEST["backend"]["entryPoint"]).is_file()
    assert (APP_ROOT / MANIFEST["iconPath"]).is_file()
    # ui.entry is relative to ui/, as in the scaffold and the installed file-explorer app.
    assert MANIFEST["ui"]["entry"] == "dist/index.mjs"
    assert (APP_ROOT / "ui" / MANIFEST["ui"]["entry"]).is_file(), "run `npm run build` in crew-app/ui"


def test_bundle_imports_only_host_modules():
    src = (APP_ROOT / "ui" / MANIFEST["ui"]["entry"]).read_text(encoding="utf-8")
    imported = set(re.findall(r'^import [^;]*? from "([^"]+)"', src, flags=re.M))
    imported |= set(re.findall(r'^import "([^"]+)"', src, flags=re.M))
    assert imported and imported <= HOST_MODULES, imported - HOST_MODULES


def test_no_ai_calls_and_network_only_in_the_outbox():
    for p in (APP_ROOT / "backend").rglob("*.py"):
        text = p.read_text(encoding="utf-8")
        for banned in ("openai", "anthropic", "requests.", "http.client"):
            assert banned not in text, f"{banned} in {p.name}"
        if p.name != "outbox.py":
            assert "urllib.request" not in text, f"outbound HTTP outside outbox.py: {p.name}"
