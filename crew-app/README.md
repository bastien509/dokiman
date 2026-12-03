# dokiman-desk (Kiro Crew app)

> Published on its own, with screenshots and a screen recording of it running in Kiro Crew: **https://github.com/bastien509/dokiman-desk**. This folder is the source of truth.

Status: T3.3 built. pytest passes (47 tests). Installed in Kiro Crew 0.13.1 on the dev machine but **not enabled**: Kiro Crew's execution policy blocks third-party app backends until the owner trusts the app from the dashboard's App Store.

The Dokiman issuer desk inside Kiro Crew. A school or civil registry signs records on its own computer, so the private key never leaves it. Every key and record in this build is DEMO data.

Scaffolded with `kirocrew app init dokiman-desk --backend --ui` (Kiro Crew 0.13.1). The sample agent and skill from the scaffold were removed; the desk has no AI in it.

## What it does
- Keeps issuer keys in an encrypted keystore: `data/keys/keystore.json` in the app's data folder, sealed with scrypt (N=2^17, r=8, p=1) and AES-256-GCM. The `keys/` folder is declared in `credentialMasks`, so Kiro Crew hides it from every other sandboxed process. It locks itself after 15 minutes without use.
- Generates a DEMO key, or imports a DEMO seed (for example from the demo seed script).
- Signs `ISSUED` and `RECONSTRUCTED` diplomas, transcripts and birth certificates. It refuses `DECLARED` records, which only holders make in the wallet (ISS-6).
- Hashes evidence files in the browser (WebCrypto SHA-256). Only descriptions and hashes go into the record; the files are never uploaded, not even to the local backend.
- Exports the verification link, a QR code (SVG) and a `.dokiman.json` file.
- Signs revocation requests (`RECORD_REVOKE`) for `POST https://dokiman.amah.ai/api/revocations/entries`. Sending them and the offline queue (DSK-5) are not built yet.
- Page in English, Kreyòl, French and Spanish. The non-English text was drafted by Kiro and is marked `needsReview: true`; notices then show the English text too.

## Layout
| path | what |
|---|---|
| `app.json` | manifest: Python backend on an automatic port, health check, UI page, `credentialMasks: ["keys/"]` |
| `backend/server.py` | stdlib HTTP server. Every route except `/health` requires the gateway's `X-KiroCrew-Proxy` HMAC (and its replay-proof v2 header when present), checked with Kiro Crew's own `verify_proxy_request` |
| `backend/desk/canonical.py` | restricted canonical JSON and strict base64url, byte-identical to `packages/core` |
| `backend/desk/records.py` | card and body rules, mirroring `packages/core/src/record.ts` |
| `backend/desk/signing.py` | Ed25519 with `cryptography`, envelope v1, issuer signatures for log entries |
| `backend/desk/keystore.py` | the encrypted keystore |
| `ui/` | the page (React, bundled to `ui/dist/index.mjs`, committed). Host modules stay external |
| `tests/` | pytest: shared vectors, records, keystore, HTTP server with gateway-style signatures, manifest, i18n |
| `tools/smoke_run.py` | starts the real backend process and runs the demo flow end to end |

## Same bytes as the core
`tests/test_vectors.py` reads `packages/core/test-vectors/dokiman-v1.json`. Python reproduces every canonical text, key ID, envelope (the deterministic Ed25519 signature included), log hash, operator and issuer signature, and signed head. A record signed by the desk therefore verifies in the TypeScript verifier.

## Run the tests
```bash
python -m venv crew-app/.venv
crew-app/.venv/Scripts/python -m pip install cryptography==47.0.0 pytest
crew-app/.venv/Scripts/python -m pytest crew-app/tests
```
Kiro Crew runs the backend on its own bundled Python (3.12.16 with `cryptography` 47.0.0 on the dev machine). It has no pytest, so `tools/smoke_run.py` runs the real backend on that interpreter instead:
```bash
"C:\Program Files\KiroCrew\resources\backend-dist\kirocrew-backend\python.exe" crew-app/tools/smoke_run.py
```

## Build and install
```bash
cd crew-app/ui && npm install --no-workspaces && npm run build
kirocrew app install <path to>/crew-app
```
Then trust and enable it from the Kiro Crew dashboard's App Store (the CLI's `kirocrew app enable` is refused by the default execution policy for third-party apps).
