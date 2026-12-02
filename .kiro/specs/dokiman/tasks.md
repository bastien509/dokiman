# DOKIMAN: tasks
Today is Wed 2 Dec 2026. Assumed deadline: Fri 4 Dec 2026, 2:00 pm PT (to confirm). Target: submitted Thu 3 Dec evening. Facturastein shares the same window, so every task has a tier: **P0** needed for the demo, **P1** expected, **P2** cut first. `[ ]` open, `[~]` partly done, `[x]` done. Requirement IDs in brackets. Each step ends with `npm test` passing (from Step 2 on) and a journal entry.

## Step 1: steering, spec, structure (Wed 2 Dec)
- [x] T1.1 Steering: `product.md`, `tech.md`, `structure.md`, `honesty.md`, all `inclusion: always`.
- [x] T1.2 Spec: `requirements.md` (EARS), `design.md`, this file.
- [x] T1.3 Folder structure with README stubs; root `README.md`; `.gitignore` that never lists `.kiro`. [HON-1]
- [x] T1.4 First journal entry.
- [x] T1.5 User approval (design.md section 15, answered 2026-12-02), `LICENSE` (MIT, Petiht), `git init` and first commit.

## Step 1b: research (Wed 2 Dec) P0. Done by Claude Code (not Kiro), committed at the founder's request.
- [x] T1b.1 `docs/research.md`: sources for the problem statement (school and archive destruction, document loss, intermediaries), each with URL and access date. Claims without a source are dropped from the README. [honesty]
- [x] T1b.2 Per country (DO, CL, BR, CA, US): 1 to 3 processes a Haitian student or graduate is likely to face (study, work, status, credential recognition), required documents, official URL, access date, and whether the process is uncertain or litigated. Allowlisted official domains per country. [CHK-1, CHK-2, CHK-6]

## Step 2: core engine and property tests (Thu 3 Dec morning) P0
Exit: `npm test` passes; a script prints a demo record URL, verifies it, then verifies a tampered copy as `ALTERED`.
- [x] T2.1 Monorepo scaffold: root `package.json` (workspaces), `tsconfig.base.json`, Vitest, `packages/core` skeleton, pinned versions, `npm audit` clean. [structure]
- [x] T2.2 KDF: WebCrypto PBKDF2-SHA256, 600,000 iterations (founder decision; phone spike skipped). Header records KDF and parameters; unlock refuses unknown KDFs and weaker parameters. Argon2id later. [VLT-1]
- [x] T2.3 Canonical JSON (restricted JCS) + NFC checks; property 2 (TS part). Strict base64url (one text form per byte string). [REC-3]
- [x] T2.4 Record schemas (zod) for 3 types and 3 trust levels, caps, DEMO rule, `DECLARED` and `RECONSTRUCTED` rules. [REC-1, REC-2, REC-5..10]
- [x] T2.5 Envelope, Ed25519 sign/verify (strict RFC 8032, `zip215: false`), key IDs; property 1 plus an exhaustive single-bit sweep. [REC-4, QR-1, QR-3]
- [x] T2.6 Generic hash-chained log, registry ops, revocation ops, head, fork detection; property 4. [REG-1..5, RVK-1]
- [x] T2.7 `verify()` with precedence, offline flag, reasons; `describeResult()` presentation model; properties 5, 6, 7. [VER-1..7, VER-12..14 in core]
- [x] T2.8 Vault format: KDF, HKDF, wrap, AES-GCM with AAD, passphrase change; property 3. [VLT-1..6]
- [~] T2.9 (property 8 and the CARD_TOO_LARGE guard done 2026-12-02 in core and desk; a scan with a real phone camera is still open) QR size: property 8 over max-size cards; **spike** generate QR images and scan them with a phone camera; set the final limit. [QR-2]
- [x] T2.10 Shared test vectors in `packages/core/test-vectors/` (cards, envelopes, signatures, log entries, with fixed DEMO seed keys). [DSK-3]
- [x] T2.11 Checklist model + matching function + allowlist test (runs on whatever data exists). [CHK-3, CHK-4] P1 Done by Claude Code: `core/src/checklists.ts`, `test/checklists/allowlist.test.ts` (9 tests), data in `data/checklists/*.json`.
- [~] T2.12 (both hooks created with createHook 2026-12-02; firing NOT observed yet, needs a new session and a real save) Hooks with `createHook`: on save of `packages/core/src/**` run core tests (`FC_RUNS=50`); on save of `data/checklists/**` run the allowlist test. Record in the journal whether each fired, or "not observed". P1
- [ ] T2.13 `scripts/check-honesty.mjs` and `scripts/scan-secrets.mjs`. [HON-1..3, SEC-4] P1
- [x] T2.14 Journal entry. Commit. (T2.9 and T2.11 to T2.13 were not in this round and stay open.)

## Step 3: API, demo data, issuer desk (Thu 3 Dec midday)
- [x] T3.1 Hono API: log read/append, revocation append with issuer signature check, operator countersign, vault and share blob routes, limits, CSP headers; tests with in-memory store. [REG-6, REG-7, RVK-2, RVK-3, VLT-4, SHR-1, SHR-2, SEC-1..3] P0 Done by Claude Code: `apps/web/server/app.ts`; 12 API tests with the in-memory store. Registry appends (KEY_ROTATE) over the API are not exposed: only the seed writes them.
- [~] T3.2 `scripts/gen-demo-keys` into `.secrets/`, `scripts/seed-demo`: DEMO operator, Lycée DEMO Soleil, a DEMO civil registry, records for Nadège (ISSUED diploma, RECONSTRUCTED transcript, DECLARED birth record with 2 DEMO witnesses), one revoked record, one key rotation. [REG-9, HON-3] P0 Claude Code: seeding is `apps/web/server/seed.ts` (runs on server start when the log is empty), DEMO cast in `apps/web/src/lib/demo.ts`; no separate scripts. Demo issuer keys come from public seed strings so the web portal can sign (stated in the UI).
- [x] T3.3 (done 2026-12-02: 47 pytest tests; installed in Kiro Crew but NOT enabled, the execution policy needs the owner to trust it in the App Store; the real signing run used the backend process on Kiro Crew's bundled Python, outside the gateway) `crew-app`: `kirocrew app init dokiman-desk --backend --ui`, Python canonical + signing, keystore, pytest on shared vectors, `kirocrew app install` and a real signing run, recorded in the journal. [DSK-1..4] P1
- [x] T3.4 Desk offline queue for revocations (outbox.py: queue file, send, retry; checked end to end against the real API code on a local server). [DSK-5] P2
- [ ] T3.5 Checkpoint: decide the cut between web issuer portal and desk (design 13.5). Journal entry. Commit.

## Step 4: UI (Thu 3 Dec afternoon to evening). Visual design "A · Archive paper" supplied in `docs/brief.md`.
- [x] T4.1 SPA shell, router, i18n catalogs (en, ht, fr, es) with key-parity test, language switcher. [I18N-1..3] P0 Claude Code.
- [x] T4.2 Verifier `/v`: fragment decode, verdict + trust level + offline/snapshot text, DEMO banner, paste link, open file, camera scan. [VER-8..14, VER-11] P0 Claude Code. Camera scan uses BarcodeDetector where present; no jsQR fallback (paste and file always work).
- [~] T4.3 Wallet: create/unlock, vault code, import record file or link, list with trust levels, encrypted sync, ID photo with metadata strip. [VLT-7..12] P0 (VLT-11 conflict handling P2) Claude Code. VLT-11 conflict handling not done: a stale write is refused (409) and the device keeps its copy.
- [x] T4.4 Registry page with head printed. [REG-8] P0 Claude Code.
- [x] T4.5 Demo issuer portal `/issuer`: form, preview, sign, export QR and file, revoke. [ISS-1..6] P1 Claude Code.
- [x] T4.6 Checklists page with matching and notices. [CHK-4, CHK-5] P1 Claude Code.
- [x] T4.7 Share links. [SHR-1..3] P1 Claude Code.
- [x] T4.8 `/security` page with the honest list of what the server sees. [honesty] P1 Claude Code.
- [~] T4.9 PWA: manifest, service worker, offline test in airplane mode. [OPS-2] P1 Claude Code: manifest + hand-written `sw.js`. Airplane-mode test not done.
- [ ] T4.10 Accessibility: axe-core in tests, keyboard walkthrough, contrast check, results in the journal. [A11Y-1, A11Y-2] P1

## Step 5: deploy, docs, video (Fri 4 Dec morning)
- [~] T5.1 Deploy to `dokiman.amah.ai`: nginx config, PM2 ecosystem, `var/`, smoke test of the demo story on a phone. [OPS-1] P0 Claude Code, 2026-12-02: live at https://dokiman.amah.ai, see `deploy/README.md`. Smoke test only in headless Chrome with phone emulation; not yet on a real phone.
- [ ] T5.2 README (what it is, what it does not claim, security notes, how to run), LICENSE. [HON-5] P0
- [ ] T5.3 `docs/KIRO.md`, `docs/DEVPOST.md`, `docs/demo-script.md`; `check-honesty` passes on all of them. P0
- [ ] T5.4 Record the under-3-minute video and submit. P0
- [ ] T5.5 Optional: custom agents in `.kiro/agents/` (crypto reviewer, honesty reviewer) and a review run recorded in the journal. P2
