# Kiro dev journal
Real entries only. If something did not happen, it says "not observed". Dates are the machine date (UTC).

## 2026-12-02: Step 1, steering + spec + structure
**Kiro features actually used**
- **Kiro IDE agent session** with its shell and file tools. Read `docs/brief.md`, then read the sibling Facturastein repo (`../factura`: steering, spec, journal, `package.json`, `.gitignore`) to reuse its conventions.
- **Steering**: wrote `.kiro/steering/product.md`, `tech.md`, `structure.md` and `honesty.md`, all with `inclusion: always`. Observed: after the files were written, the session received their content back as injected workspace rules ("Included Rules"): `product` first, then `tech` and `structure` together, then `honesty`. I take that as evidence the steering is loaded; I did not test it by changing behavior.
- **Specs**: wrote `requirements.md` (EARS, with IDs), `design.md` and `tasks.md` by hand into `.kiro/specs/dokiman/`. I did **not** use the IDE's spec workflow UI. Not observed: the IDE recognizing this folder as a spec.
- **Kiro Crew (read-only inspection)**: `kirocrew --version` through PowerShell printed `kirocrew 0.13.1`. Read the `app.json` of two installed apps (`md-notebook`, `file-explorer`) and the top of `file-explorer/backend/server.py` to learn the app shape (Python `backend.entryPoint`, `port: "auto"`, `healthCheck`, `ui.entry`, `ui.pages`, gateway proxy at `/apps/<name>/api`). Ran the bundled Python (`C:\Program Files\KiroCrew\resources\backend-dist\kirocrew-backend\python.exe`): 3.12.16, `cryptography` importable, Ed25519 import OK, `nacl` absent. Did **not** scaffold, install or run a crew app.
- **Not used yet / not observed**: hooks (`createHook`), MCP servers, custom agents in `.kiro/agents/`, powers, Kiro CLI, property tests (no code exists yet).

**Created**
- `.kiro/steering/` (4 files), `.kiro/specs/dokiman/` (3 files).
- README stubs in `packages/core`, `apps/web`, `crew-app`, `data/checklists`, `data/demo`, `deploy`, `scripts`; root `README.md`; `.gitignore` (never lists `.kiro`; ignores `.secrets/`, `var/`, `.env*`, keys).
- No `package.json`, no source code, no UI. No git repository: `git status` reported "not a git repository", and I did not run `git init`.

**Decisions** (details in `design.md` section 13; items 1 and 2 need approval)
1. Verdicts: added `UNKNOWN_ISSUER` (correct signature, key not in the registry) and `UNREADABLE` (input does not parse) to the brief's Valid / Altered / Revoked.
2. `DECLARED` records: signed by the holder's wallet key; the two witnesses sign the card digest with their own keys; witness signatures are in the record body, not in the QR.
3. One signature per record over a compact card that fits in a QR; detail (grades, evidence list, witnesses) in a body bound by SHA-256.
4. Canonical JSON restricted to ASCII keys, NFC strings and integers, so the Python desk and the TS core produce identical bytes, enforced by shared test vectors.
5. Registry and revocation list are two streams of one hash-chained log module. Verifiers download whole logs, so the server does not learn which record is being checked.
6. Vault: Argon2id (to spike) → HKDF → wrapped random data key → AES-256-GCM per item with AAD. Share links carry the key in the URL fragment.
7. `crew-app` signs with Python `cryptography`, based on the import check above.
8. Tasks are tiered P0/P1/P2 because the assumed deadline (Fri 4 Dec 2026, 2:00 pm PT, taken from the Facturastein steering) is shared with Facturastein.

**What went wrong or surprised me**
- `kirocrew-bin/` holds only a `kirocrew.cmd` shim, so my first search for a Python interpreter there found nothing; following the shim led to the bundled Python under `C:\Program Files\KiroCrew`.
- Nothing else failed in this step.

**Open items for the user**
1. Confirm the deadline and choose the Kiroween category.
2. Approve the two extra verdicts and the `DECLARED` signing model.
3. Licence and copyright holder.
4. Who reviews the Kreyòl, French and Spanish strings.
5. Status of DNS and the VPS for `dokiman.amah.ai` (Node 20+ installed?).
6. Supply the visual design before Step 4 (UI).

**Approval (founder, 2026-12-02, relayed by the user):** deadline Fri 4 Dec 2026, 2:00 pm PT confirmed; category Resurrection; `UNKNOWN_ISSUER`, `UNREADABLE` and the `DECLARED` model approved; licence MIT, copyright Petiht, commits by `bastien509`; translations reviewed by the founder later (`needsReview: true` until then); DNS, nginx, Let's Encrypt TLS and the proxy to `127.0.0.1:4095` set up by the founder, Node 22 on the VPS (I have not checked any of that from here); visual design "A · Archive paper" added to `docs/brief.md`. KDF changed by the founder: PBKDF2-SHA256 600,000 now, Argon2id later, phone spike skipped. Steering and spec updated to match, `LICENSE` copied from Facturastein.
