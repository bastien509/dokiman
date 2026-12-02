# DOKIMAN: requirements
Format: EARS. Ubiquitous ("THE SYSTEM SHALL ..."), event ("WHEN ... THE SYSTEM SHALL ..."), state ("WHILE ..."), unwanted behaviour ("IF ... THEN ..."), optional feature ("WHERE ..."). Each requirement has an ID used by `tasks.md` and by tests. Facts about Haiti and country processes cite `docs/research.md` (R-sections) once that file exists.

Glossary:
- **Record**: a signed statement about a holder (diploma, transcript, birth certificate).
- **Card**: the signed, compact part of a record that fits in a QR code.
- **Body**: the optional detail of a record (grades, evidence list, witnesses), bound to the card by its SHA-256 digest.
- **Issuer**: a school or civil registry with keys in the registry.
- **Holder**: the person the record is about, who keeps it in the wallet.
- **Verifier**: anyone who checks a record.
- **Operator**: Dokiman, which runs the registry and signs its entries.
- **Head**: the latest sequence number and hash of a log.

## 1. Records and signing (`packages/core`)
- **REC-1** THE SYSTEM SHALL support the record types `DIPLOMA`, `TRANSCRIPT` and `BIRTH_CERTIFICATE`, each with a zod schema that rejects unknown keys and caps every string length.
- **REC-2** Every record SHALL carry exactly one trust level from `ISSUED`, `RECONSTRUCTED`, `DECLARED`, inside the signed card.
- **REC-3** THE SYSTEM SHALL encode a card as canonical JSON (sorted ASCII keys, no insignificant whitespace, strings in Unicode NFC, integers only, no floats, no nulls) and SHALL reject input that is not already in that form when verifying.
- **REC-4** THE SYSTEM SHALL sign the bytes `"dokiman/record/v1" || 0x00 || canonicalCard` with Ed25519 and SHALL identify the key by the first 8 bytes of SHA-256 of the public key.
- **REC-5** WHEN a record has a body THE SYSTEM SHALL put the SHA-256 of the canonical body into the card as `bodyDigest`.
- **REC-6** THE SYSTEM SHALL give each record a random 128-bit ID supplied by the caller's random source.
- **REC-7** WHERE a record is created with a DEMO key THE SYSTEM SHALL set `demo: true` in the card, and SHALL refuse to sign a card with `demo: false` using a DEMO key.
- **REC-8** WHEN the trust level is `RECONSTRUCTED` THE SYSTEM SHALL require a non-empty evidence note in the card and an evidence list (description, kind, SHA-256 of each file) in the body. Evidence files themselves SHALL NOT be embedded.
- **REC-9** WHEN the trust level is `DECLARED` THE SYSTEM SHALL require the card to be signed by the holder's wallet key, SHALL carry the holder public key in the card, and SHALL require two witness attestations in the body, each signed by a different witness key over the digest of the card without `bodyDigest`.
- **REC-10** IF a card names an institution AND the trust level is `DECLARED` THEN THE SYSTEM SHALL store it as `declaredInstitution`, never as `issuerId`.
- **REC-11** `packages/core` SHALL do no network or file I/O and SHALL take time and randomness as parameters.

## 2. Verification (`packages/core` + verifier UI)
- **VER-1** THE SYSTEM SHALL return exactly one verdict for any input: `VALID`, `ALTERED`, `REVOKED`, `UNKNOWN_ISSUER` or `UNREADABLE`, plus the trust level when the card parses.
- **VER-2** IF the input does not decode or does not match the schema or version THEN the verdict SHALL be `UNREADABLE`.
- **VER-3** IF any signature in the card does not verify, OR a supplied body does not match `bodyDigest` THEN the verdict SHALL be `ALTERED`.
- **VER-4** IF the trust level is `ISSUED` or `RECONSTRUCTED` AND the key is not in the registry for that issuer, or was not active on the card's issue date THEN the verdict SHALL be `UNKNOWN_ISSUER`.
- **VER-5** IF the record ID is in the revocation log, OR the signing key is revoked as compromised THEN the verdict SHALL be `REVOKED`, with the reason and date.
- **VER-6** WHEN a key was retired by rotation THE SYSTEM SHALL keep records issued while it was active `VALID`.
- **VER-7** Precedence SHALL be `UNREADABLE`, then `ALTERED`, then `UNKNOWN_ISSUER`, then `REVOKED`, then `VALID`.
- **VER-8** WHILE the device is offline THE SYSTEM SHALL verify against the cached registry and revocation logs and SHALL show "offline" and the snapshot date with every verdict.
- **VER-9** WHEN the device is online THE SYSTEM SHALL fetch new log entries, verify the hash chain from the cached head, and then verify the record.
- **VER-10** THE SYSTEM SHALL download whole logs (or the entries since the cached head) so the server does not learn which record is being checked.
- **VER-11** THE SYSTEM SHALL accept a record by QR camera scan, by pasted link, and by opening a record file.
- **VER-12** WHEN the trust level is `DECLARED` THE SYSTEM SHALL show "Declared by the holder with 2 witnesses. Not confirmed by any institution." and SHALL NOT show any institution name as issuer. WHEN only the card is available THE SYSTEM SHALL say that the witness signatures are in the full record and were not checked.
- **VER-13** WHEN the trust level is `RECONSTRUCTED` THE SYSTEM SHALL show the evidence note and "Rebuilt from surviving evidence and confirmed by the institution."
- **VER-14** WHERE the card has `demo: true` THE SYSTEM SHALL show a "DEMO, not a real document" banner.

## 3. QR card
- **QR-1** THE SYSTEM SHALL encode a record as an envelope (version byte, signature blocks, canonical card) in base64url, inside the URL fragment of `https://dokiman.amah.ai/v#...`.
- **QR-2** Every card within the schema caps SHALL produce a URL of at most 900 bytes (limit to be confirmed by the scan test in T2.9).
- **QR-3** Decoding an encoded card SHALL return the identical card bytes.

## 4. Issuer registry (`packages/core` + API)
- **REG-1** THE SYSTEM SHALL keep an append-only log with operations `ISSUER_ADD`, `KEY_ADD`, `KEY_ROTATE`, `KEY_REVOKE`.
- **REG-2** Each entry SHALL contain its sequence number, the SHA-256 of the previous entry (zeros for the first), a UTC timestamp, and the operator's Ed25519 signature over `"dokiman/log/v1" || 0x00 || canonicalEntry`.
- **REG-3** A `KEY_ROTATE` entry SHALL also carry a signature by the issuer's previous active key over the new key. A `KEY_REVOKE` entry SHALL state the reason `ROTATED` or `COMPROMISED` and the effective date.
- **REG-4** THE SYSTEM SHALL verify a whole log, or the entries after a cached head, and report the first failing sequence number and why.
- **REG-5** IF new entries do not extend the cached head THEN THE SYSTEM SHALL report a fork and SHALL NOT replace the cached log.
- **REG-6** THE API SHALL expose the head and the entries since a given sequence number, read-only and public.
- **REG-7** THE API SHALL never edit or delete an entry. Storage SHALL be append-only at the code level (no update or delete method on the store).
- **REG-8** THE SYSTEM SHALL show a public registry page listing issuers, their keys with status and dates, and every change in order.
- **REG-9** Every demo issuer SHALL be fictional and have `DEMO` in its name and ID.

## 5. Revocation list
- **RVK-1** THE SYSTEM SHALL keep a second append-only hash-chained log of `RECORD_REVOKE` entries (issuer ID, record ID, reason, date), using the same log code as the registry.
- **RVK-2** WHEN an issuer revokes a record THE SYSTEM SHALL require the entry to be signed by a key active for that issuer, and the operator SHALL countersign on append.
- **RVK-3** IF the issuer signature is missing or the key is not active THEN THE API SHALL reject the entry with a reason code.

## 6. Wallet vault (`packages/core` + web)
- **VLT-1** THE SYSTEM SHALL derive a master key from the passphrase with PBKDF2-SHA256 (WebCrypto, 600,000 iterations) using a random 16-byte salt, and SHALL store the KDF name and parameters in the vault header. IF the header names an unknown KDF or parameters below the minimum THEN THE SYSTEM SHALL refuse to unlock with a reason code. (Argon2id: later upgrade.)
- **VLT-2** THE SYSTEM SHALL derive a wrapping key and a server auth key from the master key with HKDF-SHA256 and distinct context strings, and SHALL encrypt items with a random 256-bit data key wrapped by the wrapping key.
- **VLT-3** THE SYSTEM SHALL encrypt each item with AES-256-GCM, a fresh random 96-bit IV, and AAD made of vault ID, item ID and format version.
- **VLT-4** THE SERVER SHALL receive only the header, wrapped data key, ciphertexts, IVs and the SHA-256 of the auth key. It SHALL NOT receive the passphrase, master key, data key or any plaintext.
- **VLT-5** WHEN the holder changes the passphrase THE SYSTEM SHALL re-wrap the data key and replace the auth key hash without re-encrypting items.
- **VLT-6** IF decryption fails for any item THEN THE SYSTEM SHALL show an error for that item and SHALL NOT show partial plaintext.
- **VLT-7** THE SYSTEM SHALL require a passphrase of at least 12 characters, offer a generated passphrase, and show that a lost passphrase cannot be recovered.
- **VLT-8** THE SYSTEM SHALL show the vault code (128-bit ID, grouped base32) and offer a printable recovery sheet with the code only (never the passphrase).
- **VLT-9** WHEN the holder adds an ID photo THE SYSTEM SHALL strip metadata by re-encoding the image before encryption.
- **VLT-10** THE SYSTEM SHALL cap items at 5 MB and a vault at 50 MB for the hackathon, and say so in the UI.
- **VLT-11** WHILE offline THE SYSTEM SHALL keep the encrypted vault in IndexedDB and allow reading it, and SHALL sync when back online. IF the server copy changed meanwhile THEN THE SYSTEM SHALL keep both versions and ask, never overwrite silently.
- **VLT-12** WHEN the holder opens the wallet on a new device THE SYSTEM SHALL restore it from vault code plus passphrase.

## 7. Share links
- **SHR-1** WHEN the holder shares records THE SYSTEM SHALL encrypt the chosen records with a random 256-bit key in the browser, upload the ciphertext, and build `https://dokiman.amah.ai/s/<id>#<key>`.
- **SHR-2** Share links SHALL expire (default 7 days, maximum 30) and the holder SHALL be able to delete one at any time. The server SHALL delete expired ciphertext.
- **SHR-3** THE SYSTEM SHALL list exactly which records a link contains before it is created. ID scans SHALL be excluded unless the holder ticks them one by one.

## 8. Issuer portal (web, demo) and issuer desk (`crew-app`)
- **ISS-1** THE SYSTEM SHALL let an issuer fill a form per record type and trust level, preview the card exactly as a verifier will see it, and sign.
- **ISS-2** THE SYSTEM SHALL keep issuer private keys only in the issuer's browser (encrypted with the vault format) or in the `crew-app` keystore. No API route SHALL accept a private key.
- **ISS-3** WHEN the issuer attaches evidence for a `RECONSTRUCTED` record THE SYSTEM SHALL hash the files locally and record only descriptions and hashes.
- **ISS-4** THE SYSTEM SHALL export each record as a QR image, a printable page and a `.dokiman.json` file.
- **ISS-5** THE SYSTEM SHALL let an issuer revoke a record it issued, with a reason, and submit the signed entry to the API.
- **ISS-6** THE SYSTEM SHALL refuse to sign a `DECLARED` record with an issuer key.
- **DSK-1** `crew-app` SHALL be a Kiro Crew app named `dokiman-desk` with `app.json`, a Python backend and a UI page, installable with `kirocrew app install`.
- **DSK-2** THE backend SHALL sign with Python `cryptography` Ed25519, and IF that module is missing THEN `/health` SHALL report it and signing SHALL be refused.
- **DSK-3** The Python canonical encoding and signing SHALL produce byte-identical output to `packages/core` for every vector in `packages/core/test-vectors/` (pytest and Vitest both run them).
- **DSK-4** THE backend SHALL store keys in an encrypted keystore in the app's data directory and SHALL never log key material.
- **DSK-5** WHILE offline THE desk SHALL sign and export records and queue revocations, and SHALL submit the queue when the API is reachable.

## 9. Country checklists
- **CHK-1** THE SYSTEM SHALL ship one checklist file per country: Dominican Republic, Chile, Brazil, Canada, United States.
- **CHK-2** Each process SHALL list required document types, an official URL, a `lastChecked` date and a reference to `docs/research.md`.
- **CHK-3** A test SHALL fail IF any URL's host is not in that country's allowlist of official domains.
- **CHK-4** WHEN the holder opens a checklist THE SYSTEM SHALL mark each required document as "in your wallet" (with its trust level) or "not in your wallet", computed on the device from the decrypted vault.
- **CHK-5** THE SYSTEM SHALL show the not-legal-advice notice on every checklist screen and SHALL NOT state that the holder qualifies for any process.
- **CHK-6** WHERE a process is uncertain or under legal challenge THE SYSTEM SHALL mark it as such with source and date.

## 10. Languages and accessibility
- **I18N-1** THE SYSTEM SHALL offer English (default), Kreyòl, French and Spanish, switchable on every screen, and remember the choice on the device.
- **I18N-2** A test SHALL fail IF any catalog has a missing or extra key compared with English.
- **I18N-3** Non-English strings drafted by Kiro SHALL carry `needsReview: true`. WHEN a legal or security notice is unreviewed THE SYSTEM SHALL show the English text beside it.
- **A11Y-1** THE UI SHALL meet WCAG 2.2 AA, checked with axe-core in tests and by a keyboard-only walkthrough recorded in the journal.
- **A11Y-2** Verdicts and trust levels SHALL be conveyed by text and icon, not by color alone, and announced through `aria-live`.

## 11. Security and operations
- **SEC-1** THE API SHALL validate every body with zod, cap body sizes, rate-limit per IP, and allow same-origin requests only.
- **SEC-2** THE web app SHALL send a CSP with no inline script and no third-party origins, and SHALL load no analytics or CDN code.
- **SEC-3** Logs SHALL NOT contain passphrases, keys, auth keys, ciphertext or record contents.
- **SEC-4** A secret-scan script SHALL run before every commit and fail on private keys or `.env` content.
- **OPS-1** THE app SHALL deploy to https://dokiman.amah.ai behind nginx with TLS, with the API under PM2 and server data in a `var/` directory outside the web root.
- **OPS-2** THE PWA SHALL install on Android Chrome and open the wallet and verifier offline after one online visit.

## 12. Honesty and hackathon compliance
- **HON-1** `.kiro/` SHALL be committed and never listed in `.gitignore`.
- **HON-2** A `check-honesty` script SHALL fail on forbidden claims from `honesty.md` (for example "certified", "legally valid", "government-approved", "immutable", "unhackable") in UI catalogs and docs, and on any model or AI API call in product code.
- **HON-3** All demo data SHALL be synthetic and marked DEMO; the script SHALL fail on a demo record without `demo: true`.
- **HON-4** `docs/kiro-journal.md` SHALL have a dated, factual entry for each step.
- **HON-5** The repo SHALL have an open-source licence file before submission.
