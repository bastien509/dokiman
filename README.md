# Dokiman

**Records that survive the fire.** A Haitian school or civil registry signs a digital record, the holder keeps it in a wallet encrypted on their phone, and anyone can scan a QR code to check whether it is valid, altered or revoked, and which trust level stands behind it.

**Live demo, no login:** https://dokiman.amah.ai · Kiroween 2026, category **Frankenstein** · Built with **Kiro** (IDE) and **Kiro Crew** · "Dokiman" is Haitian Creole for "document".

> **Honesty statement.** Every institution, person, key and record here is synthetic and marked **DEMO**. A *Valid* check means a record is unchanged since it was signed, by a key that the public registry lists for that issuer. It does **not** mean the facts are true or that any government, university or employer recognizes the record. The country checklists are general information with official links, not legal advice. Rules: [`.kiro/steering/honesty.md`](.kiro/steering/honesty.md).

![Dokiman home page: "Records that survive the fire", Nadège's DEMO records with their trust stamps](docs/img/home.png)

## The problem

Armed groups have burned and looted schools, universities and libraries in Port-au-Prince: UNICEF counted 284 schools destroyed in 2024 and 47 more in January 2025, and more than 1,600 schools closed in and around the capital in October 2025. Haiti's National Library was ransacked in April 2024. Civil-status extracts come from the National Archives in Port-au-Prince and are hard or impossible to obtain for many people. ([sources](docs/research.md))

So a nurse who graduated in 2024, whose faculty archive burned, cannot prove what she studied when she applies to work or study in the Dominican Republic, Chile, Brazil, Canada or the United States. Paper copies are easy to fake, so the real ones are doubted too, and intermediaries sell "arranged" papers.

## What Dokiman does

| | |
|---|---|
| **School desk** | A school or registry signs records with Ed25519. Its private key stays on its own machine: the **Dokiman Desk** app runs inside Kiro Crew. |
| **Three honest trust levels** | `ISSUED` (from the institution's own records), `RECONSTRUCTED` (rebuilt from surviving evidence such as report-card photos, and confirmed by the institution, with the evidence listed), `DECLARED` (declared by the holder with two witnesses who sign, never shown as institution-confirmed). The level is printed on every screen, stamp and QR card. |
| **Wallet** | Records and ID photos encrypted in the browser (PBKDF2-SHA256 600,000 + AES-256-GCM) before anything is saved. The server stores ciphertext only. ID photos are re-encoded to drop location data. |
| **Verifier** | Scan the QR or paste the link: the check runs on the device. Five verdicts: Valid, Altered, Revoked, Unknown issuer, Unreadable. It works offline against the last registry copy and says so. |
| **Public registry** | An append-only, hash-chained, tamper-evident log of institutions, keys and revocations, signed by the operator and replayed on every device. |
| **What do I need?** | Official requirements for 10 processes in 5 countries, matched against the wallet on the device. Official links only, enforced by a test. |

No AI runs in the product. Every verdict comes from signatures anyone can check.

## Try it in one minute

1. Open https://dokiman.amah.ai and scroll to **Meet Nadège (DEMO)**. Her four records show Valid, Valid, Valid and Revoked.
2. Click **Check** on her reconstructed transcript: the grades, the evidence list and the "rebuilt from surviving evidence" notice appear.
3. Press **Tamper one byte**. One digit of the signed date changes and the verdict turns **Altered**; the page now shows only what the record *claims*.
4. Open **School desk**, sign a record as *Lycée DEMO Soleil*, scan its QR with your phone, then press **Revoke this record**: the same QR now says **Revoked**.
5. Open **Wallet**, create one with a passphrase, add Nadège's records, then **What do I need?** shows which Canadian documents she already has.
6. Switch the language to **Kreyòl**, **Français** or **Español**.

| Valid, rebuilt from evidence | One byte changed | Phone, in Kreyòl |
|---|---|---|
| ![A reconstructed transcript checked as Valid, with grades and the evidence used](docs/img/verify-transcript.png) | ![The same record after changing one byte: Altered](docs/img/verify-tampered.png) | ![The verifier on a phone in Haitian Creole: Valab](docs/img/phone-ht-verify.png) |

| Declared with two witnesses | Revoked by the school | Public registry |
|---|---|---|
| ![A declared birth record: not confirmed by any institution](docs/img/verify-declared.png) | ![An old diploma revoked as superseded](docs/img/verify-revoked.png) | ![The registry page: head hash, operator key, institutions and keys](docs/img/registry.png) |

## The Kiro Crew app: Dokiman Desk

`crew-app/` is **dokiman-desk**, a Kiro Crew app: Python backend (`cryptography` Ed25519), passphrase-encrypted keystore (scrypt + AES-256-GCM) in the app's data folder, and a page inside the Kiro Crew dashboard. A school signs `ISSUED` and `RECONSTRUCTED` records there and gets a QR, a link and a `.dokiman.json` file. Every call from the dashboard is checked with Kiro Crew's gateway signature.

![Dokiman Desk inside Kiro Crew: a signed DEMO diploma with its QR code and ISSUED stamp](docs/img/desk-in-kiro-crew.png)

It was scaffolded with `kirocrew app init`, installed with `kirocrew app install`, trusted and enabled in the dashboard, and used for real on 2 Dec 2026: the record above, signed in Kiro Crew, checks **Valid** on the live site. The Python signer reproduces the TypeScript core's test vectors byte for byte. Install it yourself:

```bash
kirocrew app install ./crew-app      # then trust and enable "Dokiman Desk" in Library
```

## How it works

```mermaid
flowchart LR
  subgraph Issuer["Issuer (key stays here)"]
    D["Dokiman Desk<br/>Kiro Crew app, Python"]
    P["Web school desk<br/>(DEMO keys only)"]
  end
  D -->|"Ed25519 signature<br/>card + body digest"| R["Record<br/>QR link · .dokiman.json"]
  P --> R
  R --> W["Holder wallet<br/>encrypted in the browser"]
  W -->|"ciphertext only"| S[("API<br/>vault blobs · share links")]
  R --> V["Verifier on any phone<br/>verify() runs locally"]
  REG[("Append-only log<br/>issuers · keys · revocations<br/>signed by the operator")] -->|"whole log, no record ID sent"| V
  P -->|"issuer-signed revocation"| REG
  V --> X{"Valid · Altered · Revoked<br/>Unknown issuer · Unreadable"}
```

- **One core, two languages.** `packages/core` (TypeScript) holds every rule: canonical JSON, the record schemas, trust-level rules, signing, the log, `verify()`, the vault. The desk re-implements only signing in Python and is held to the core by shared test vectors.
- **The QR is the record.** `https://dokiman.amah.ai/v#<envelope>`: the signed card sits in the URL fragment, which browsers never send to the server, so checking a record tells the server nothing about it.
- **Rotation keeps old records valid; compromise does not.** A school can rotate its key (signed by the old key); records issued before stay Valid. A key reported stolen revokes everything it signed.

## Why Frankenstein

Dokiman is stitched together from parts that do not usually meet, and each seam is tested:

- **TypeScript and Python sign the same bytes.** The core (`packages/core`, TypeScript) and Dokiman Desk (`crew-app`, Python in Kiro Crew) both read the same [shared test vectors](packages/core/test-vectors/dokiman-v1.json). The desk reproduces every signed vector record byte for byte ([`crew-app/tests/test_vectors.py`](crew-app/tests/test_vectors.py)), and the core fails if the vector file drifts from its code ([`packages/core/test/vectors.test.ts`](packages/core/test/vectors.test.ts)). Getting there took a restricted canonical JSON that both languages encode the same way.
- **A hash-chained public log.** Editing, removing, inserting or reordering any entry breaks verification at that entry, and a rewritten history is reported as a fork ([`packages/core/test/log.test.ts`](packages/core/test/log.test.ts)).
- **AES-GCM encryption in the browser.** The wallet round-trips any item, and a changed byte, a wrong passphrase or an item moved to another slot fails ([`packages/core/test/vault.test.ts`](packages/core/test/vault.test.ts)).
- **QR codes that verify offline.** The QR link carries the whole signed record, and `verify()` runs on the device against a saved copy of the registry and says it is offline ([`packages/core/test/sign.test.ts`](packages/core/test/sign.test.ts), [`packages/core/test/verify.test.ts`](packages/core/test/verify.test.ts)).

## Measured results

All numbers come from this repo's own runs on 2026-12-02.

| What | Result |
|---|---|
| Automated tests | **167 passing**: core 102 (TypeScript), web API and i18n 14, Dokiman Desk 51 (pytest) |
| Property-based tests (fast-check, 1,000 runs each) | sign then verify is always Valid and any changed byte is never Valid; canonical encoding is stable; vault round trip and tamper detection; log edits, removals and reorders are detected; a Declared record is never shown as institution-confirmed; revocation wins; `verify()` never throws on any input |
| TypeScript and Python agree | the desk reproduces all signed vector records **byte for byte** (deterministic Ed25519) |
| QR size | 466 to 744 characters per link (design limit: 900) |
| Desk layout bug caught in real use | found when the desk first ran inside Kiro Crew; a headless-browser test now fails on the old layout and passes on the fix |
| Page weight | 157 KB gzip JavaScript (React, zod, noble crypto, QR), 10 KB CSS, no third-party requests |
| Languages | 233 interface strings in English, Kreyòl, French and Spanish (non-English drafted with AI, marked for native review) |

## Security and privacy

- **The server cannot see:** your passphrase, your wallet's contents, which record you check, or what a share link contains (its key stays after the `#`).
- **The server can see:** that a wallet exists, its size and when it changes; IP addresses; when a share link is opened. The registry is public.
- **Honest limits:** the server sends the app's code, so a compromised server could send code that steals a passphrase (mitigated by a strict CSP with no inline script and no third-party code). A forgotten passphrase cannot be recovered. The operator could show different registries to different people; the head hash on the registry page lets people compare. The demo issuer keys are public on purpose so judges can sign; real issuers keep theirs in the desk.
- API: same-origin and JSON-only writes, per-IP rate limits, size caps, signatures checked on every log append, showcase records protected from public revocation.

## Built with Kiro

- **Kiro IDE** wrote the steering (product, tech, structure, honesty), the spec (`.kiro/specs/dokiman`: EARS requirements, design, tasks), the core engine with its property tests and shared vectors, two **agent hooks** (core tests on save; the checklist allowlist test on save), and the whole Kiro Crew app.
- **Kiro Crew** CLI scaffolded and installed the desk; the dashboard runs it.
- **Claude Code** (not a Kiro surface) built `apps/web`, the checklists and research, and the deploy, following Kiro's spec and style.
- What worked, what broke (Kiro's shell died twice from piled-up Git Bash processes; a flaky test; the layout bug) and what was not observed is in the day-by-day [**Kiro journal**](docs/kiro-journal.md).

## Run it yourself

Requires Node 20+ (and Python 3.12 with `cryptography` for the desk).

```bash
npm ci
npm test                          # core + web
npm run start -w @dokiman/web     # http://127.0.0.1:4095, seeds the DEMO registry, creates .secrets/operator.key
npm run build -w @dokiman/web     # builds the SPA with the operator key built in; restart the server after
cd crew-app && python -m pytest   # the desk's 51 tests (in a venv with cryptography + pytest)
```

On Windows, npm sometimes drops native optional packages ([npm/cli#4828](https://github.com/npm/cli/issues/4828)); if Vite says "Cannot find native binding", run `npm install --no-save @rolldown/binding-win32-x64-msvc lightningcss-win32-x64-msvc`. Deploy notes: [deploy/README.md](deploy/README.md).

## Repository layout

```
packages/core     records, trust levels, signing, verify(), hash-chained log, vault, checklists
apps/web          Hono API + React SPA (dokiman.amah.ai)
crew-app          Dokiman Desk, the Kiro Crew app (Python backend + dashboard page)
data/checklists   official requirements for DO, CL, BR, CA, US (sources in docs/research.md)
.kiro/            steering, spec, hooks
docs/             brief, research, Kiro journal, screenshots
deploy/           nginx site, PM2 file, deploy steps
scripts/          screenshots, hook runner
```

## Limits and next steps

- **Not deployed with any real institution.** Next: a pilot with one Haitian school or university that still holds its records, and a reviewed onboarding step for real issuer keys (the demo registry adds them automatically).
- Kreyòl, French and Spanish need a native speaker's review.
- Not done yet: sending revocations from the desk to the API, conflict handling when two devices edit one wallet, Argon2id instead of PBKDF2, a real-phone and accessibility pass.

## License

MIT, copyright (c) 2026 Petiht. See [LICENSE](LICENSE).
