---
inclusion: always
---
# DOKIMAN: product
Hackathon: Kiroween 2026 (Devpost), project 3 of this workspace. Deadline: **Friday 4 December 2026, 2:00 pm PT** (confirmed by the founder, 2026-12-02). Category: **Frankenstein** (changed from Resurrection by the founder, 2026-12-02). Dokiman stitches together a TypeScript core and web app, a Python Kiro Crew app (Dokiman Desk) that must produce byte-identical Ed25519 signatures, a hash-chained public log, AES-GCM encryption in the browser and QR codes that verify offline; the hard part is that the seams must agree to the byte, so a record signed in Python verifies in TypeScript, held together by shared test vectors that both test suites run. Everything is built from scratch inside this repo. Licence: MIT, copyright Petiht. Commits are authored by `bastien509`.

"Dokiman" is Haitian Creole (Kreyòl) for "document".

## One sentence
Dokiman lets a Haitian school or civil registry sign digital records, lets the holder keep them in an encrypted phone wallet, and lets anyone check a QR code to see whether a record is valid, altered or revoked, and how much trust stands behind it.

## Problem
Gangs burned schools and archives in Haiti, so students and families lost diplomas, transcripts and birth records. Migrants cannot prove who they are or what they studied, so they cannot get legal status, a job or a university place abroad, and they pay intermediaries ("buscones") who often cheat them.
Every factual claim about Haiti, migration rules or country processes that appears in the README, Devpost text or UI must cite a source in `docs/research.md`. Until that file has the source, the claim stays in the brief only.

## Audience
- **Holders**: Haitian students, graduates and families, at home or abroad (Dominican Republic, Chile, Brazil, Canada, United States). Cheap Android phones, unstable data, shared devices.
- **Issuers**: school directors and civil-registry clerks. Little IT staff, intermittent power and internet.
- **Verifiers**: university admissions, employers, migration and NGO case workers.

UI languages: **English (default)**, Kreyòl (`ht`), French (`fr`), Spanish (`es`). Hackathon docs: English.

## Personas (fictional, for the demo only)
- **Nadège**, 22, holder. Finished secondary school at the fictional *Lycée DEMO Soleil* in Port-au-Prince; the school archive burned. Now in Santiago de los Caballeros, Dominican Republic, applying to a university.
- **Mr. Joseph**, director of *Lycée DEMO Soleil*, issuer. Rebuilds Nadège's transcript from a photo of her report card and a teacher's grade sheet, then signs it as `RECONSTRUCTED`.
- **Ms. Peña**, admissions officer at the fictional *Universidad DEMO del Cibao*, verifier. Scans the QR on her phone.
No real people, schools, registries or universities appear in demo data.

## What the product does (no AI inside the product, only deterministic code)
1. **Issuer portal.** A school or civil registry signs digital records (diploma, transcript, birth certificate) with Ed25519. Every record carries one trust level, always shown:
   - `ISSUED`: issued by the institution from its own records.
   - `RECONSTRUCTED`: rebuilt from surviving evidence (photos of report cards, a professor's grade sheet) and confirmed by the institution.
   - `DECLARED`: self-declared by the holder with 2 witnesses; never presented as institution-confirmed.
2. **Wallet (phone PWA).** The holder keeps records and ID scans in a vault encrypted in the browser (AES-GCM, key derived from a passphrase). The server stores only ciphertext.
3. **Verifier.** Scan a QR and see the verdict (Valid, Altered, Revoked, plus Unknown issuer and Unreadable, approved by the founder 2026-12-02, see `design.md`), offline from the signed payload and a cached registry, plus an online check against the issuer registry and the revocation list.
4. **Issuer registry.** An append-only, hash-chained log of institution public keys (add, rotate, revoke), so a key change is visible to everyone.
5. **Country checklists** (Dominican Republic, Chile, Brazil, Canada, United States): which documents each process needs and which ones the holder already has. Official links only. Never legal advice.
6. **Issuer desk in Kiro Crew** (`crew-app/`): the same issuing function as a Kiro Crew app, so the signing key stays on the institution's own machine.

## Business model
- Migrants: a small monthly plan (vault, checklists, unlimited verification links).
- Schools and registries: pay per student to digitize records and keep a copy safe outside Haiti.
- Verifiers (universities, employers, agencies): pay per verification.
Prices are not defined in this repo; do not invent them. No payments, accounts billing or metering are built for the hackathon.

## Demo story (draft, under 3 minutes)
1. The archive of Lycée DEMO Soleil is gone. Nadège has a phone photo of an old report card.
2. Mr. Joseph opens the issuer desk, attaches the evidence, and signs a `RECONSTRUCTED` transcript and an `ISSUED` diploma.
3. Nadège imports both into her wallet, which is locked with a passphrase. The server view shows only ciphertext.
4. The Dominican Republic checklist shows what she has and what is missing.
5. Ms. Peña scans the QR: Valid, `RECONSTRUCTED`, with the evidence summary. Airplane mode on: still Valid (offline, registry snapshot date shown).
6. A copy with one changed grade shows **Altered**. The school revokes an old record: **Revoked**. A key rotation appears in the registry log for everyone.

## Out of scope for the hackathon
Real institutions or real onboarding of issuers, government integration, payments and plans, the school archive backup service, OCR or any AI in the product, native apps, push notifications, account recovery without the passphrase.

## Do NOT
- use real people, real IDs, real school or registry names, or real document scans;
- present Dokiman as recognized, approved or accepted by any government, ministry, university or employer;
- give legal or immigration advice;
- add any AI or model call to the product code paths.
The full rule set is in `honesty.md`.
