# dokiman-desk (Kiro Crew app)
Status: stub (Step 1). Not scaffolded yet; Step 3 runs `kirocrew app init dokiman-desk --backend --ui` and follows the generated contract.

The issuer desk inside Kiro Crew. A school or civil registry signs records on its own machine, so the private key never leaves it.

- `app.json` (planned): app manifest.
- `backend/server.py` (planned): Python standard library HTTP server plus `cryptography` for Ed25519. Encrypted local keystore. If `cryptography` is missing, `/health` says so and signing is refused.
- `ui/` (planned): the desk page in the Kiro Crew dashboard.
- `tests/` (planned): pytest, including the shared vectors from `packages/core/test-vectors/`, so desk records verify byte-for-byte in `@dokiman/core`.

Checked on 2026-12-02: Kiro Crew 0.13.1 is installed here and its bundled Python 3.12.16 can import `cryptography` Ed25519.
