# DOKIMAN: design
Status: draft for approval, 2026-12-02. Requirement IDs refer to `requirements.md`. Anything marked **(spike)** is a choice to confirm by running code before it is built on.

## Overview
Dokiman is a verifiable document wallet for Haitians (`.kiro/steering/product.md`). An issuer (school or civil registry) signs records with Ed25519; the holder keeps them in a wallet encrypted in the browser; anyone verifies a record from its QR link, offline against a cached copy of the public registry, or online against the latest copy. There is no AI in the product.

Parts: `packages/core` (TypeScript: every rule, used by the web app, the API and the tests), `apps/web` (Hono API + React PWA), `crew-app` (Dokiman Desk, a Kiro Crew app in Python that signs the same bytes as the core), and `data/checklists`. Requirement IDs refer to `requirements.md`; tasks are in `tasks.md`.

How to read this file: the sections follow the Kiro spec layout. Subsection numbers 1 to 15 are kept from the first version of this design, so references such as "design.md section 10" in `tasks.md`, `data/checklists/README.md` and the journal still point to the right text.

## Architecture

### 1. Architecture and data flow
```
 Issuer (browser /issuer, or crew-app dokiman-desk)
   │  private key stays here; signs card (+ body digest)
   ▼
 record = envelope(card, signatures) + optional body ──► QR / printout / .dokiman.json
   │                                                        │
   │ revocation entry (issuer-signed)                       ▼
   ▼                                                  Holder wallet (PWA)
 Hono API ── registry log (JSONL) ◄── operator signs     encrypts in browser,
          ── revocation log (JSONL)                      uploads ciphertext only
          ── vault blobs (ciphertext)  ◄─────────────────┘
          ── share blobs (ciphertext, expiring)
   ▲
   │ GET whole logs (no record ID sent)
 Verifier (PWA /v) ── decodes QR fragment locally ── verify() in @dokiman/core
```
- `@dokiman/core` holds every rule. The SPA, the API and the tests call the same functions. `crew-app` mirrors only canonical encoding, signing and log-entry signing in Python, held equal by shared vectors (DSK-3).
- The API is deliberately thin: it stores and serves logs and ciphertext, verifies signatures on append, and countersigns log entries with the operator key. It never decrypts anything.

## Components and Interfaces

### 3. Verification algorithm (VER-1..7)
```
verify(input, { registry, revocations, body?, now, online }) -> Result
  parse envelope + schema + canonical form      else UNREADABLE
  if trust == DECLARED:
      verify holder signature with card.holderKey      else ALTERED
      if body: verify bodyDigest and both witness sigs else ALTERED
      (no registry lookup; never "institution-confirmed")
  else:
      key = registry.key(issuerId, keyId)
      verify signature                                 else ALTERED (if key known)
      if !key or !activeOn(key, card.issued)           -> UNKNOWN_ISSUER
      if body and digest mismatch                      -> ALTERED
  if revocations.has(id) or key.revoked == COMPROMISED -> REVOKED
  -> VALID
Result = { verdict, trust, card?, reasons[], offline, snapshotAt }
```
- Unknown key: the signature cannot be checked without the public key, so the result is `UNKNOWN_ISSUER` with reason `KEY_NOT_FOUND`.
- `activeOn`: `validFrom <= issued` and (no retirement, or `issued < retiredOn`). The issue date is claimed by the signer, so a stolen key could backdate. That is why compromise revokes all of a key's records (VER-5) while a planned rotation keeps old ones (VER-6). The issuer is told to re-sign records after a compromise.
- `verify()` catches everything and maps it to a verdict (property 7). Display strings come from message keys, not from the card, so a card cannot inject UI text other than its own fields, which are rendered as text.

### 4. Logs: registry and revocations (REG, RVK)
One generic module `log.ts`, two streams.
```
Entry = { v:1, seq, prev, at, op, ...opFields, sigs: { operator, issuer? } }
hash(entry) = SHA-256(canonical(entry))           // includes sigs
signed bytes = "dokiman/log/v1" || 0x00 || canonical(entry without sigs)
Head = { stream, seq, hash, at, sig(operator) }
```
- Registry ops: `ISSUER_ADD { issuerId, name, kind: SCHOOL|CIVIL_REGISTRY, country, demo }`, `KEY_ADD { issuerId, keyId, publicKey, validFrom, label }`, `KEY_ROTATE { issuerId, oldKeyId, newKeyId, publicKey, validFrom, sigs.issuer = old key over new key }`, `KEY_REVOKE { issuerId, keyId, reason: ROTATED|COMPROMISED, effective }`.
- Revocation ops: `RECORD_REVOKE { issuerId, recordId, reason: SUPERSEDED|ERROR|FRAUD, at, sigs.issuer }`.
- Clients cache the log and the head in IndexedDB. Update = fetch entries after `cached.seq`, check `entries[0].prev == cached.hash`, check every link and signature; mismatch is a fork (REG-5): keep the old log, show a warning, and verify against the old one.
- The operator public key is built into the app and printed in the README and on the registry page. Operator key rotation is out of scope for the hackathon (listed as a risk).
- What this gives, stated plainly (honesty.md): anyone who keeps an old head detects rewritten history. It does not stop the operator from showing different logs to different people; comparing heads (for example, printing the head on the registry page and in the README at submission) is the mitigation. A Merkle tree with inclusion proofs (Certificate Transparency style) was considered and rejected for the hackathon: whole-log download is small at demo scale and simpler to verify.
- Storage: `var/registry.jsonl`, `var/revocations.jsonl`, written with append and `fsync`, one writer (single PM2 instance), a mutex around append. The `Store` interface has no update or delete (REG-7).

### 5. Vault (VLT)
```
salt(16), params -> PBKDF2-SHA256(passphrase, 600,000) -> master (32 bytes)
HKDF-SHA256(master, salt = vaultId, info "dokiman/vault/wrap/v1") -> wrapKey (AES-256-GCM)
HKDF-SHA256(master, salt = vaultId, info "dokiman/vault/auth/v1") -> authKey; server stores SHA-256(authKey)
dataKey = random(32), wrapped by wrapKey, aad = "dokiman/vault/wrap/v1" || 0x00 || vaultId
item: AES-256-GCM(dataKey, iv=random(12), aad = "dokiman/vault/item/v1" || 0x00 || vaultId || itemId)
passphrase is NFC-normalized before PBKDF2, so the same words typed on different keyboards unlock
```
- **KDF decision (founder, 2026-12-02):** WebCrypto PBKDF2-SHA256 with 600,000 iterations (the OWASP figure for PBKDF2-HMAC-SHA256), no extra dependency, available in Node and every target browser. The phone timing spike was skipped on purpose. PBKDF2 is not memory-hard, so a stolen ciphertext is cheaper to brute-force with GPUs than with Argon2id; that is stated in the security page. **Argon2id is a planned upgrade**: the header stores `{ kdf: "PBKDF2-SHA256", iterations, salt }`, so a new `kdf` value can be added without breaking old vaults. Unlocking refuses unknown KDFs and iteration counts below 600,000 (a hostile server could otherwise serve a weak header).
- Server sees: vault ID, header (salt, KDF params), wrapped data key, item IDs, sizes, IVs, ciphertext, timestamps, and the auth key hash. Writes require the auth key. The auth key hash allows an offline guessing attack at the same Argon2id cost as the ciphertext does; no new weakness, stated in the security page.
- Passphrase change (VLT-5): new salt, new master, re-wrap `dataKey`, new auth hash, items untouched.
- Sync (VLT-11): each item has a version counter; the server rejects a write whose base version is stale; the client then keeps both copies and asks.
- Holder key for `DECLARED` records: Ed25519 key generated in the wallet and stored as a vault item.
- ID photos: drawn to a canvas and re-encoded as JPEG to drop EXIF and GPS (VLT-9), then encrypted.

### 6. Share links (SHR)
`shareKey = random(32)`, bundle = selected records (+ ticked ID scans), AES-256-GCM. Upload `{ id, iv, ciphertext, expiresAt }`, get a delete token stored in the vault. Link: `/s/<id>#<shareKey>`. The verifier page fetches the ciphertext, decrypts locally, and runs `verify()` on each record. A daily job deletes expired blobs. The server learns that a link was opened, when, and from which IP; it does not learn the contents.

### 7. API (Hono, `apps/web/server`)
| route | purpose | notes |
|---|---|---|
| `GET /api/registry/head`, `GET /api/registry/entries?after=n` | public log read | cacheable |
| `GET /api/revocations/head`, `GET /api/revocations/entries?after=n` | public log read | |
| `POST /api/registry/entries` | issuer-signed `KEY_ROTATE` | operator countersigns; `ISSUER_ADD`/`KEY_ADD` only via `scripts/seed-demo` |
| `POST /api/revocations/entries` | issuer-signed `RECORD_REVOKE` | RVK-2, RVK-3 |
| `GET/PUT /api/vault/:id`, `GET /api/vault/:id/header` | ciphertext store | PUT needs `Authorization: authKey` |
| `POST /api/share`, `GET /api/share/:id`, `DELETE /api/share/:id` | share blobs | delete token |
| `GET /api/health` | health | |
Every body: zod, size cap (vault item 5 MB, others 16 KB), per-IP rate limit, same-origin. The operator private key is read from a file path in an env variable, outside the repo. In the demo, operator countersigning is automatic; a real deployment needs a human approval step for `ISSUER_ADD` and `KEY_ADD`, which is how a real institution would be vetted (out of scope).

### 8. Web app (`apps/web/src`), UI not built in Step 1
Routes: `/` (choose role), `/wallet`, `/v` (verify, also `/v#...`), `/s/:id` (share), `/issuer` (demo issuer portal), `/registry`, `/checklists/:cc`, `/security` (what the server can and cannot see). PWA with a hand-written service worker (app shell cache + log cache), no Workbox, to keep dependencies few. QR generation and scanning libraries **(spike, T2.9)**: candidates `qrcode` for generation and `jsQR` or the `BarcodeDetector` API (with `jsQR` fallback) for scanning. Visual design: "A · Archive paper" (founder, 2026-12-02), described in `docs/brief.md` and summarized in `tech.md`. The trust level is a round, rotated stamp in seal red. `DECLARED` must still look different from `ISSUED` beyond the stamp text (honesty.md); the exact treatment is decided in Step 4 with contrast numbers.

### 9. Issuer desk (`crew-app`, DSK)
- Scaffold with `kirocrew app init dokiman-desk --backend --ui` and follow the generated contract. The installed Kiro Crew 0.13.1 apps show the shape: `app.json` with `backend.entryPoint` (a Python file), `port: "auto"`, `healthCheck: "/health"`, `permissions.api`, and `ui.entry` plus `ui.pages`; the gateway proxies `/apps/<name>/api/*` to the backend. Exact details are taken from the scaffold, not guessed.
- Backend endpoints: `/health` (reports `cryptography` presence), `/keys` (create DEMO key, list), `/records` (validate, canonicalize, sign, export), `/evidence/hash`, `/revocations` (sign, queue, submit).
- Keystore: one file in the app data directory, private keys encrypted with a passphrase-derived key (scrypt from the Python standard library `hashlib.scrypt` + AES-GCM from `cryptography`).
- The desk talks to `https://dokiman.amah.ai/api` only to read the registry and to submit revocations and rotations.

### 11. i18n
Catalogs `apps/web/src/i18n/{en,ht,fr,es}.json`. English is `{ key: "text" }`; others are `{ key: { text, needsReview } }`. A key-parity test (I18N-2) and a check that unreviewed legal and security notices render with the English text (I18N-3). Kreyòl review needs a native speaker; Kiro does not count as one.

### 12. Deploy (OPS)
nginx: TLS, static `dist/` with long cache for hashed assets and no cache for `index.html` and `sw.js`, CSP and security headers, reverse proxy `/api` to `127.0.0.1:<port>`. PM2: one instance (single log writer). `var/` outside the web root, backed up by copying (append-only files make this safe). Details in `deploy/README.md` at Step 5. TLS and DNS for `dokiman.amah.ai` are assumed to be under the user's control; not checked yet.

## Data Models

### 2. Record format
#### 2.1 Card (signed, fits in a QR)
Canonical JSON (REC-3), all keys ASCII, strings NFC, integers only. Fields (caps in the zod schema):
| field | type | notes |
|---|---|---|
| `v` | 1 | format version |
| `id` | base64url, 16 bytes | REC-6 |
| `type` | `DIPLOMA` \| `TRANSCRIPT` \| `BIRTH_CERTIFICATE` | |
| `trust` | `ISSUED` \| `RECONSTRUCTED` \| `DECLARED` | REC-2 |
| `issuerId` | string ≤ 48 | absent for `DECLARED` (REC-10) |
| `declaredInstitution` | string ≤ 80 | `DECLARED` only |
| `holderKey` | base64url, 32 bytes | `DECLARED` only (REC-9) |
| `issued` | `YYYY-MM-DD` | issue date, used for key activity |
| `holder` | `{ name ≤ 80, born YYYY-MM-DD }` | |
| `subject` | per type, ≤ 3 short fields | diploma title + year; transcript level + years; birth place + parents' names ≤ 80 each |
| `evidence` | string ≤ 140 | `RECONSTRUCTED` only (REC-8) |
| `bodyDigest` | base64url, 32 bytes | optional (REC-5) |
| `demo` | boolean | REC-7 |
Grades and other numbers are integers or strings (for example `"14/20"`), never floats, so TS and Python canonicalize identically.

#### 2.2 Body (optional, not in the QR)
Canonical JSON with transcript lines, the evidence list (`{ kind, description, sha256 }`, REC-8, ISS-3), and for `DECLARED` the two witness attestations (`{ name, relation, contact, key, sig }`, each signing `"dokiman/witness/v1" || 0x00 || SHA-256(canonical card without bodyDigest)`). The card without `bodyDigest` is used because the body holds the witness signatures, so signing the full card would be circular (found while writing `issue.ts`, Step 2). The body travels in the `.dokiman.json` file, the wallet and share links.

#### 2.3 Envelope and QR
`envelope = 0x01 (version) || n (1 byte) || n × (keyId 8 bytes || sig 64 bytes) || canonicalCard`, with exactly one signature in v1, base64url-encoded into `https://dokiman.amah.ai/v#<envelope>`. The fragment never reaches the server, so opening the link verifies locally and sends nothing about the record. A phone camera opens the URL directly.
Size: a typical card is about 300 to 400 bytes of JSON plus 2 header bytes and 72 bytes per signature; base64url adds a third. The limit in QR-2 (900 bytes of URL) is a working number; T2.9 measures real scans on a low-end phone and the limit is lowered if scans fail. CBOR was considered to shrink the card; rejected for now because JSON keeps the Python mirror trivial.

#### 2.4 Signing
- Message: `"dokiman/record/v1" || 0x00 || canonicalCard` (REC-4). Ed25519 via `@noble/curves` in TS and `cryptography` in Python. Signatures are deterministic, so vectors can pin exact signature bytes.
- `keyId = SHA-256(publicKey)[0..8]`. Lookup is by `(issuerId, keyId)`; the registry holds the full public key. A collision would make verification fail (`ALTERED`), never a false `VALID`.

### 10. Country checklists (CHK)
```
data/checklists/<cc>.json = {
  country: "do", lastChecked: "YYYY-MM-DD", allowedHosts: ["*.gob.do", ...],
  processes: [{ id, title: {en,ht,fr,es}, officialUrl, researchRef: "R7.2",
                status: "current"|"uncertain", statusNote?,
                requires: [{ doc: "DIPLOMA_SECONDARY"|"TRANSCRIPT"|"BIRTH_CERTIFICATE"|"PASSPORT"|"NATIONAL_ID"|..., when: "always"|"depends", note? }] }]
}
```
- Content comes from Step 1b research on official sites, with the access date. No process is added without an official URL.
- Matching (CHK-4) is a pure function in `core` over the decrypted wallet index, run on the device.
- Several of these processes change often (for example, US programmes for Haitians have been subject to court cases); `status: "uncertain"` exists for that, and research decides each case with sources.

## Correctness Properties
These are the invariants from `.kiro/steering/tech.md`. Each is a fast-check property with 1,000 runs in `npm test` (`FC_RUNS` may lower it for the on-save hook only).

| # | Property | Requirements | Test | Status |
|---|---|---|---|---|
| 1 | Sign then verify is `VALID`; any changed byte of envelope, link or body is never `VALID` | REC-4, VER-3 | `packages/core/test/sign.test.ts` (plus an exhaustive single-bit sweep) | implemented |
| 2 | Canonical encoding is stable; key order and whitespace never change the bytes; TS and Python agree | REC-3, DSK-3 | `packages/core/test/canonical.test.ts`, `packages/core/test/vectors.test.ts`, `crew-app/tests/test_vectors.py` | implemented |
| 3 | Vault round trip; wrong passphrase, flipped byte or moved item fails; no shared IVs | VLT-1..6 | `packages/core/test/vault.test.ts` | implemented |
| 4 | The log is tamper-evident; edits, removals, inserts and reorders fail at that entry; a rewritten history is a fork | REG-1..5 | `packages/core/test/log.test.ts` | implemented |
| 5 | A trust level cannot be upgraded; `DECLARED` is never institution-confirmed | REC-9, REC-10, VER-4, VER-12 | `packages/core/test/verify.test.ts` | implemented |
| 6 | Revocation wins; rotation keeps earlier records `VALID` | VER-5, VER-6 | `packages/core/test/verify.test.ts` | implemented |
| 7 | `verify()` is total: one verdict for any input, never throws | VER-1, VER-2 | `packages/core/test/verify.test.ts` | implemented |
| 8 | Every card within the caps fits the QR size limit and decodes to the same bytes | QR-2, QR-3 | none yet | **not implemented** (task T2.9 open) |

## Error Handling
- **Core (`packages/core`).** One error type, `CoreError`, with a machine-readable `code` and an i18n `messageKey` (`errors.ts`). Callers show the message key, never the raw error text.
- **Verification never throws.** `verify()` maps every failure to a verdict and `reasons[]` codes, with the precedence of section 3: `UNREADABLE`, `ALTERED`, `UNKNOWN_ISSUER`, `REVOKED`, `VALID`. A key the registry does not know gives `UNKNOWN_ISSUER`, never `VALID`.
- **Logs.** `replay()` returns `{ ok: false, seq, failure, detail }` with `failure` one of `SCHEMA`, `STREAM`, `FORK`, `SEQ_GAP`, `PREV_HASH`, `TIME_ORDER`, `OPERATOR_SIG`, `RULE`. The cached head and state are never modified on failure; a fork keeps the old log and shows a warning (REG-5).
- **Vault.** Decryption is all or nothing (AES-GCM checks the tag first, VLT-6). Unlocking refuses an unknown KDF or fewer than 600,000 iterations (`VAULT_UNSUPPORTED_KDF`, `VAULT_WEAK_KDF`), so a hostile server cannot serve a weakened header.
- **API (`apps/web/server/app.ts`).** Errors are JSON `{ error: CODE }` with status 400 (`BAD_JSON`, `BAD_REQUEST`), 401, 403, 404, 409, 413 (`TOO_LARGE`) or 429 (`RATE_LIMITED`). Anything unexpected is a 500 `SERVER_ERROR`; only the message is logged, never request bodies.
- **Desk (`crew-app/backend/server.py`).** Errors are JSON `{ error, code }`: 401 without a valid gateway signature, 403 wrong passphrase, 404, 409 already exists, 413 body over 64 KB, 423 keystore locked, 503 when `cryptography` is missing (signing refused, DSK-2). An unexpected error is a 500 with no exception text.
- **UI.** Errors are announced with `aria-live` and say what to do next (`tech.md`). Unreviewed translations of legal and security notices show the English text beside them (I18N-3).

## Testing Strategy
- **Property-based tests** (fast-check, 1,000 runs each) for the invariants in Correctness Properties. A failing seed is kept as a regression example.
- **Shared test vectors** (`packages/core/test-vectors/dokiman-v1.json`, generated by `packages/core/scripts/gen-vectors.ts`): the core test fails if the file drifts from the code, and the Python desk must reproduce every canonical text, envelope, signature, log hash and signed head byte for byte (`crew-app/tests/test_vectors.py`).
- **Example tests** for rules that are clearer as cases: issuing rules, verdict precedence, registry rules, real 600,000-iteration vault path, keystore refusals.
- **API tests** (`apps/web/test/server.test.ts`): seeded DEMO verdicts, revocation rules, ciphertext-only vault, share links, security headers. **i18n tests** check key parity across en, ht, fr, es (I18N-2).
- **Desk tests** (`crew-app/tests/`, pytest): vectors, records, keystore, the HTTP server over a real socket with gateway-style signatures, manifest shape, i18n, and a headless-browser layout test (`crew-app/ui/test/layout.test.mjs`).
- **Checklist allowlist test** (`packages/core/test/checklists/allowlist.test.ts`): every official link's host is in its country's allowlist (CHK-3).
- **Agent hooks** (`.kiro/hooks/`): core tests on save of `packages/core/src` (with `FC_RUNS=50`), and the allowlist test on save of `data/checklists`.
- **Not automated yet:** QR scan size (T2.9), the honesty and secret-scan scripts (T2.13), a keyboard and screen-reader pass on a real phone.

## Decisions, Risks and Founder Answers

### 13. Decisions that differ from, or add to, the brief
1. **Two more verdicts.** The brief lists Valid / Altered / Revoked. A correct signature from a key not in the registry must not read as Valid, and garbage input must not read as Altered, so `UNKNOWN_ISSUER` and `UNREADABLE` are added. **Approved by the founder, 2026-12-02.**
2. **`DECLARED` signing model.** The holder signs with a wallet key; each of the two witnesses signs the card digest with their own key, and the witness signatures sit in the body, not the QR. A QR-only check therefore says the witnesses were not checked. Alternative considered: a registered "declaration desk" records the declaration; rejected because it looks like institution confirmation, which the brief forbids. **Approved by the founder, 2026-12-02.**
3. **Compromise revokes everything.** Because issue dates are self-claimed, a key revoked as compromised invalidates all its records; the issuer must re-sign. An issuance log with provable timestamps would avoid that; out of scope.
4. **Zero-knowledge caveats** are stated in the product (metadata, served code, no recovery), per `honesty.md`.
5. **Two issuing surfaces** (web demo portal and crew-app). Both are in the brief; the web portal is the demo path, the desk is the "key stays on the school's machine" path. If time runs short, the web issuer portal is cut to a minimum and the desk is kept, or the reverse; decided at the Step 3 checkpoint.

### 14. Risks
| risk | effect | mitigation |
|---|---|---|
| Deadline is in about 1.5 working days, shared with Facturastein | features unfinished | P0/P1/P2 tiers in `tasks.md`; cut P2 first |
| PBKDF2 600,000 slow on cheap phones, and not memory-hard | unlock takes seconds; GPU guessing cheaper than Argon2id | measure unlock time in Step 4; Argon2id upgrade path in the header; passphrase minimum 12 characters |
| QR too dense to scan | verifier demo fails | measure in T2.9, shrink caps or move fields to body |
| TS/Python canonical drift | desk records fail to verify | shared vectors run in both test suites |
| Single operator key, no rotation | compromise breaks the registry | out of scope; documented |
| Country rules change or are litigated | wrong guidance | official links, `lastChecked`, `uncertain` status, not-legal-advice notice |
| Unreviewed Kreyòl text | confusing or wrong notices | `needsReview`, English beside legal text |
| A compromised server serves malicious JS | vault passphrase theft | CSP, no third-party code, stated openly |

### 15. Answers from the founder (2026-12-02)
1. Deadline confirmed: Fri 4 Dec 2026, 2:00 pm PT. Category: Resurrection at first; changed by the founder to **Frankenstein** later on 2026-12-02 (see `.kiro/steering/product.md`).
2. Extra verdicts (13.1) and the `DECLARED` model (13.2) approved.
3. Licence MIT, copyright Petiht. Commits authored by `bastien509`.
4. The founder reviews Kreyòl, French and Spanish later; strings keep `needsReview: true` until then.
5. Done by the founder: DNS `dokiman.amah.ai` points to the VPS, nginx site with Let's Encrypt TLS, proxy to `127.0.0.1:4095`. Node 22 on the VPS. The API therefore listens on port 4095 by default (`PORT` env overrides). Not verified from this machine.
6. KDF: PBKDF2-SHA256 600,000 now, Argon2id later (section 5).
