# Dokiman

**Records that survive the fire.** A Haitian school or civil registry can sign a digital record (demo institutions only, so far). The holder keeps it in a wallet encrypted on their phone. Anyone can scan its QR code and see whether it is valid, altered or revoked, and which trust level stands behind it.

| | |
|---|---|
| 🌐 **Live demo** (no login) | https://dokiman.amah.ai |
| ▶️ **Demo video** | https://www.youtube.com/watch?v=TScVk4OhNr4 |
| 💻 **Source code** | https://github.com/bastien509/dokiman |
| 🖋️ **Kiro Crew app** (Dokiman Desk) | https://github.com/bastien509/dokiman-desk (standalone repo) · source in [`crew-app/`](crew-app) |
| 📓 **Kiro journal** (every step, what worked and what broke) | [`docs/kiro-journal.md`](docs/kiro-journal.md) |
| 🧭 **Kiro spec and steering** | [`.kiro/`](.kiro) |
| ✅ **Registry health** | https://dokiman.amah.ai/api/health |

Kiroween 2026, category **Frankenstein** · Built with **Kiro** (IDE and Kiro Crew) · "Dokiman" is Haitian Creole for "document" ([dictionary](docs/research.md#r4-other-facts-used-in-the-readme)).

[![Watch the Dokiman demo video on YouTube](https://img.youtube.com/vi/TScVk4OhNr4/maxresdefault.jpg)](https://www.youtube.com/watch?v=TScVk4OhNr4)

> **Honesty statement.** Every institution, person, key and record here is synthetic and marked **DEMO**. *Valid* means a record has not changed since it was signed, by a key the public registry lists for that issuer, and neither the record nor the key is revoked, as of the time shown. It does **not** mean the facts in it are true, or that any government, university or employer accepts it. The country checklists are general information with official links, not legal advice. The rules the project follows: [`.kiro/steering/honesty.md`](.kiro/steering/honesty.md).

![Dokiman home page: "Records that survive the fire", Nadège's DEMO records with their trust stamps](docs/img/home.png)

## Inspiration

I was watching the news on TV, and I saw how public and private schools in Haiti were destroyed by the insecurity (the reports are in [`docs/research.md`](docs/research.md), section R1). Students were complaining because they had lost their academic records. It made me sad, because I know they spent years studying and working hard to earn those diplomas, and now they have nothing to show for it.

As a Haitian living overseas, I felt this was my problem too. So I decided to build a platform for Haitian schools: a place where they can safely keep their academic records and sign them digitally, so every student can keep their documents in an encrypted wallet, and any university or employer can check, from anywhere in the world, that a record has not been changed since the school signed it.

## What it does, in one sentence

Dokiman helps schools in Haiti preserve and protect academic and civil records, and lets anyone check that a record is unchanged since it was signed, even when the institution that first issued them can no longer give access to them.

## The problem

Armed groups have burned and looted schools, universities and libraries in Port-au-Prince. UNICEF counted 284 schools destroyed in 2024 and 47 more in January 2025, and in October 2025 more than 1,600 schools in and around the capital were closed. Haiti's National Library was ransacked in April 2024. Civil-status extracts come from the National Archives in Port-au-Prince, and many people find them hard or impossible to obtain. Sources: [`docs/research.md`](docs/research.md), section R1.

When a school's archive is gone, a graduate may have no record to show, while the study and degree-recognition processes listed in [`docs/research.md`](docs/research.md) (section R2) ask for diplomas and transcripts.

## What Dokiman does

| | |
|---|---|
| **School desk** | A school or registry signs records with Ed25519. With **Dokiman Desk**, a Kiro Crew app, the private key stays on the school's own computer. |
| **Three trust levels, always shown** | `ISSUED`: from the institution's own records. `RECONSTRUCTED`: rebuilt from surviving evidence (for example a photo of a report card) and confirmed by the institution, with the evidence listed. `DECLARED`: declared by the holder and signed by two witnesses, never shown as confirmed by an institution. |
| **Wallet** | Records and ID photos are encrypted in the browser (PBKDF2-SHA256 with 600,000 iterations, then AES-256-GCM) before they are saved. The server stores ciphertext only. ID photos are re-encoded to drop location data. |
| **Verifier** | Scan the QR or paste the link; the check runs on the device. Five verdicts: Valid, Altered, Revoked, Unknown issuer, Unreadable. Offline, it uses the last saved copy of the registry and says so. |
| **Public registry** | An append-only, hash-chained, tamper-evident log of institutions, keys and revocations, signed by the operator and checked again on every device. |
| **What do I need?** | 10 processes in 5 countries, with the documents each source names, matched on the device against wallet records that verify as Valid (with their trust level). Links are on an allowlist enforced by a test; university and UNHCR pages are labelled as not government. |

There is no AI in the product. Every verdict comes from signatures that anyone can check.

## Try it in one minute

1. Open https://dokiman.amah.ai and go to **Meet Nadège (DEMO)**. Her four records check as Valid, Valid, Valid and Revoked.
2. Open her reconstructed transcript: the grades, the evidence list and the "rebuilt from surviving evidence" notice appear.
3. Press **Tamper one byte**. The verdict turns **Altered**, and the page shows the content only as what the record *claims*.
4. Open **School desk**, sign a record as *Lycée DEMO Soleil*, scan its QR with your phone, then press **Revoke this record**. The same QR now says **Revoked**.
5. Open **Wallet**, create one with a passphrase, add Nadège's records, then open **What do I need?** to see which documents she already has for a process.
6. Switch the language to **Kreyòl**, **Français** or **Español**.

| Valid, rebuilt from evidence | One byte changed | Phone, in Kreyòl |
|---|---|---|
| ![A reconstructed transcript checked as Valid, with grades and the evidence used](docs/img/verify-transcript.png) | ![The same record after changing one byte: Altered](docs/img/verify-tampered.png) | ![The verifier on a phone in Haitian Creole: Valab](docs/img/phone-ht-verify.png) |

| Declared with two witnesses | Revoked by the school | Public registry |
|---|---|---|
| ![A declared birth record: not confirmed by any institution](docs/img/verify-declared.png) | ![An old diploma revoked as superseded](docs/img/verify-revoked.png) | ![The registry page: head hash, operator key, institutions and keys](docs/img/registry.png) |

## Demo test

Everything a judge needs to test every function is in [**docs/DEMO-TEST.md**](docs/DEMO-TEST.md), step by step with the expected result of each step. The test kit in [**docs/demo-test/**](docs/demo-test/README.md) has one record per verdict, each as a link, a `.dokiman.json` file and a QR code. [`scripts/gen-demo-test.ts`](scripts/gen-demo-test.ts) checked every expected verdict against the live registry before writing them.

### The website (no install, about 10 minutes)

| Test | Where | Expected |
|---|---|---|
| The five verdicts | open the 8 links in the [test kit](docs/demo-test/README.md), or scan their QR codes | Valid (ISSUED, RECONSTRUCTED, DECLARED), Revoked, Altered (changed link, changed grade), Unknown issuer, Unreadable |
| Grades, evidence and witnesses | Verify → **Open a record file** with kit files 02 and 03 | Valid, with the body and both witness signatures checked |
| Tampering | **Tamper one byte** on any Valid record | Altered |
| Sign, then revoke | **School desk**: sign a DEMO diploma, scan it, **Revoke this record**, scan again | Valid, then Revoked |
| Encrypted wallet | **Wallet**: create, add Nadège's records and a kit file, lock, wrong passphrase, unlock, **Share for 7 days** | wrong passphrase refused; the share link decrypts and checks each record in another browser |
| Checklists | **What do I need?** with the wallet open | each country's documents marked as in your wallet (Valid records only, with trust level), still needed or sometimes needed; dated sources; not-legal-advice notice |
| Registry and security | **Registry**, **Security** | head hash, operator key, issuers, keys and revocations; what the server can and cannot see |
| Languages | **Language** menu | Kreyòl, Français, Español |

### The Kiro Crew app, Dokiman Desk (about 10 minutes)

```bash
git clone https://github.com/bastien509/dokiman-desk
kirocrew app install ./dokiman-desk     # then trust and enable "Dokiman Desk" in the Kiro Crew dashboard
```

| Test | Expected |
|---|---|
| Create the keystore, lock, unlock with a wrong passphrase | wrong passphrase refused (`WRONG_PASSPHRASE`) |
| Import the public DEMO key: label `DEMO lycee-demo-soleil 2026`, issuer `lycee-demo-soleil`, seed `8dafc301b9858b9b69d3975bcbb6e89f413fd347d0793ecd2eff15a1e0368141` | key `AlNOvECE2hM`, the one the live registry lists for Lycée DEMO Soleil |
| Sign a DEMO diploma, scan its QR or open its `.dokiman.json` on the site | **Valid** on dokiman.amah.ai |
| **Sign and send revocation**, check the record again | in the public registry, then **Revoked** on the site |
| **Generate a new DEMO key** and sign with it | **Unknown issuer**: an unregistered key never gives Valid |

The Kiro features (MCP server, hooks, custom agent) can be tested too: see part 3 of [docs/DEMO-TEST.md](docs/DEMO-TEST.md).

## Why Frankenstein

Dokiman is stitched together from parts that do not usually meet, and each seam is tested:

- **TypeScript and Python sign the same bytes.** The core (`packages/core`, TypeScript) and Dokiman Desk (`crew-app`, Python in Kiro Crew) both read the same [shared test vectors](packages/core/test-vectors/dokiman-v1.json). The desk reproduces every signed vector record byte for byte ([`crew-app/tests/test_vectors.py`](crew-app/tests/test_vectors.py)), and the core test fails if the vector file drifts from its code ([`packages/core/test/vectors.test.ts`](packages/core/test/vectors.test.ts)). To get there, both languages use a restricted canonical JSON that encodes the same way in each.
- **A hash-chained public log.** Editing, removing, inserting or reordering any entry breaks verification at that entry, and a rewritten history is reported as a fork ([`packages/core/test/log.test.ts`](packages/core/test/log.test.ts)).
- **AES-GCM encryption in the browser.** The wallet round-trips any item, and a changed byte, a wrong passphrase or an item moved to another slot fails ([`packages/core/test/vault.test.ts`](packages/core/test/vault.test.ts)).
- **QR codes that verify offline.** The QR link carries the whole signed record, and `verify()` runs on the device against a saved copy of the registry and says it is offline ([`packages/core/test/sign.test.ts`](packages/core/test/sign.test.ts), [`packages/core/test/verify.test.ts`](packages/core/test/verify.test.ts)).

## How it works

```mermaid
flowchart LR
  D["Dokiman Desk<br/>Kiro Crew app, Python<br/>key stays on the school's computer"] -->|"Ed25519 signature"| R["Record<br/>QR link · .dokiman.json"]
  P["Web school desk<br/>public DEMO keys"] --> R
  R --> W["Wallet<br/>encrypted in the browser"]
  W -->|"ciphertext only"| S[("API<br/>vault and share-link blobs")]
  R --> V["Verifier on any phone<br/>verify() runs on the device"]
  L[("Append-only log<br/>issuers · keys · revocations<br/>signed by the operator")] -->|"whole log, no record ID sent"| V
  D -->|"issuer-signed revocation<br/>(queued when offline)"| L
  P -->|"issuer-signed revocation"| L
```

- **One core.** `packages/core` (TypeScript) holds every rule: canonical JSON, record schemas, trust-level rules, signing, the log, `verify()` and the vault. The web app and the API call the same functions. The desk re-implements only canonical encoding and signing in Python, held to the core by the shared vectors. The desk keeps signed revocations in an outbox and sends them to the registry API, retrying when it was offline.
- **The QR is the record.** The link is `https://dokiman.amah.ai/v#<envelope>`. The signed record sits in the URL fragment, which browsers never send to the server, so checking a record tells the server nothing about it.
- **Rotation versus compromise.** A school can rotate its key (the new key is signed by the old one); records issued before the rotation stay Valid. A key reported stolen revokes everything it signed, because the signer chooses the issue date and a thief could backdate.

Full design: [`.kiro/specs/dokiman/design.md`](.kiro/specs/dokiman/design.md). Requirements in EARS form: [`requirements.md`](.kiro/specs/dokiman/requirements.md).

## Dokiman Desk, the Kiro Crew app

`crew-app/` is **dokiman-desk**. It has a Python backend that signs with Ed25519 (`cryptography`), a keystore encrypted with a passphrase (scrypt, then AES-256-GCM) in the app's data folder, and a page inside the Kiro Crew dashboard. A school signs `ISSUED` and `RECONSTRUCTED` records there and gets a QR code, a link and a `.dokiman.json` file. Evidence files are hashed in the browser and never uploaded. Revocations go into an outbox and are sent to the registry API; when the school is offline they wait and are sent later ([`outbox.py`](crew-app/backend/desk/outbox.py), checked end to end against the API code on a local server). Every request except the health check must carry Kiro Crew's gateway signature, and the backend checks it with Kiro Crew's own function. The keystore folder is declared in `credentialMasks`, so Kiro Crew hides it from other sandboxed processes.

![Dokiman Desk inside Kiro Crew: a signed DEMO diploma with its QR code and ISSUED stamp](docs/img/desk-in-kiro-crew.png)

The desk was scaffolded with `kirocrew app init`, installed with `kirocrew app install`, trusted and enabled in the dashboard, and used on 2 Dec 2026. A DEMO diploma signed in the real dashboard checks **Valid** on the live site, so the Python desk and the TypeScript verifier agree in production, not only in tests ([journal](docs/kiro-journal.md)).

```bash
kirocrew app install ./crew-app      # then trust and enable "Dokiman Desk" in the dashboard
```

## Measured results

I ran everything below on 2 and 3 Dec 2026.

| What | Result |
|---|---|
| Automated tests | **192 passing**: core 105, MCP server 9 and web 14 (`npm test`, Vitest), desk 64 (pytest) |
| Property-based tests | 8 fast-check properties, 1,000 runs each: sign then verify is always Valid and a changed byte never is; canonical encoding is stable; the vault round-trips and detects tampering; log edits, removals, inserts and reorders are detected; `DECLARED` is never shown as institution-confirmed; revocation wins; `verify()` never throws; every issued record's QR link fits the 900-character limit and decodes to the same bytes |
| TypeScript and Python agree | the desk reproduces all 3 issuer-signed vector records byte for byte, signatures included (Ed25519 is deterministic) |
| QR link length, demo records | 466 to 744 characters (`ISSUED` 466 and 469, `DECLARED` 722, `RECONSTRUCTED` 744). The design limit is 900 |
| QR link length, worst case | the field caps count characters, so a card full of long text could reach **2,144** characters (emoji) or 1,198 (plain letters, `RECONSTRUCTED` birth record). The issuer now refuses any card whose link would pass 900 (`CARD_TOO_LARGE`), in TypeScript and Python, and property 8 checks it |
| Page weight | 159 kB gzip JavaScript and 3.2 kB gzip CSS (Vite's build report from `npm run build -w @dokiman/web`, 3 Dec 2026); no `src` or `href` to an outside origin in the built files |
| Languages | 240 interface strings in English, Kreyòl, French and Spanish. All 720 non-English strings were drafted by AI and are marked `needsReview` |
| Live site | `https://dokiman.amah.ai/api/health` answered `{"ok":true,"registrySeq":6,"revocationSeq":0}` on 4 Dec 2026 (the sequence numbers grow as records are revoked) |

## Security and privacy

- **The server cannot see** your passphrase, what your wallet contains, which record you check, or what a share link contains (the link's key stays after the `#`).
- **The server can see** that a wallet exists, its size and when it changes, IP addresses, and when a share link is opened. The registry is public.
- **Limits, stated plainly.** The server delivers the app's code, so a compromised server could deliver code that steals a passphrase; a strict CSP with no inline script and no third-party code reduces that risk. A forgotten passphrase cannot be recovered. The operator could show different registries to different people; the head hash on the registry page lets people compare. PBKDF2 is not memory-hard; Argon2id is a planned upgrade. The demo issuer keys are public on purpose so anyone can try signing; real issuers keep their keys in the desk.
- **API:** same-origin, JSON-only writes, per-IP rate limits, size caps, and signatures checked on every log append.

## How I built it

I am a 100% vibecoder. I don't know how to write code, but I found tools like Kiro that can do the job. Before I send a prompt to Kiro, I use my own mobile app, **Petiht**, to improve the prompt. Then Kiro builds, and I wait for the right time to give it the next prompt. At first Kiro asked me to approve almost everything. Once I switched to **Approve for me**, things got much easier.

I also used **Claude Code**. Even with the same Opus 5.5 model inside Kiro, I had trouble finishing and testing the Kiro Crew app, so I used Claude Code, with that same model, to help me. It also built the website and put it online, following the spec and steering Kiro wrote. I explain more below in the challenges.

Counted on 2 Dec 2026 by lines added per commit (`git log --numstat`, lockfiles, built bundles and images left out, each commit credited to the tool named in its message and the journal), about 57% of the repo was Kiro's work and 43% Claude Code's. Later commits are not in that count.

### What Kiro did, in detail

The full write-up for the judges, one section per Kiro feature with the evidence for each, is in [**docs/KIRO.md**](docs/KIRO.md).

**Kiro (IDE agent sessions and Kiro Crew)**
- **Steering:** four always-included files: product, tech, structure and honesty. After each one was written, the session received it back as injected rules.
- **Spec:** `.kiro/specs/dokiman/` with EARS requirements, a design and a task list. The IDE's spec checker later flagged missing sections in `design.md`, and it was restructured to fix them.
- **Core and tests:** the core engine with its property-based tests, plus the shared test vectors.
- **Dokiman Desk:** the whole Kiro Crew app and its tests. The Kiro Crew CLI scaffolded and installed it, and the dashboard runs it.
- **Agent hooks:** two, created with `createHook`, both **observed firing** on 3 Dec 2026 when Kiro saved a matching file: core tests on save of `packages/core/src` (105 passed in 36 s at 50 runs per property) and the checklist allowlist test on save of `data/checklists` (9 passed). Each firing is a line in the ignored `logs/hooks.log`, with Kiro's `PostFileSave` event.
- **MCP:** `packages/mcp-registry`, an MCP server (stdio) with three read-only tools: `decode_record`, `verify_record` and `registry_status`. It replays the live registry against the pinned operator key, then answers with the same `verify()` the site uses. Tested with a real MCP client over stdio against https://dokiman.amah.ai: all four demo records got their expected verdicts. **Observed from inside Kiro on 4 Dec 2026:** registered in [`.kiro/settings/mcp.json`](.kiro/settings/mcp.json), Kiro called `verify_record` on live records: the reconstructed transcript came back VALID with its body checked, the revoked diploma REVOKED (superseded), and the same transcript with one grade changed ALTERED (`BODY_DIGEST`) ([journal](docs/kiro-journal.md)).
- **Custom agent:** [`.kiro/agents/dokiman-honesty-reviewer.json`](.kiro/agents/dokiman-honesty-reviewer.json), a read-only reviewer for the honesty rules; `kirocrew agent validate` found 0 problems. It was used twice. First, while Kiro Crew could not start it (it needs 3 GB of free memory and the machine had 1.1 to 2.9 GB), Kiro ran the same instructions in a clean sub-agent: 18 findings, among them a checklist that showed a record that did not verify as covering a requirement for an apostille, and a security-page line claiming more than the rules allow; they are fixed. Then, on 4 Dec 2026 with 4.6 GB free, **it ran inside Kiro Crew** (`kirocrew spawn run --agent dokiman-honesty-reviewer`, 15 turns, 2 min 29 s, 2.60 credits) and reported 20 new findings on the fixed repo (1 high, 7 medium, 12 low), listed in the [journal](docs/kiro-journal.md).
- **Not used:** powers, Kiro CLI.

**Claude Code** (not a Kiro surface) built `apps/web` (API and site), the demo data, the checklists, `docs/research.md` and the deployment, following Kiro's spec and steering.

The [Kiro journal](docs/kiro-journal.md) records each step, day by day: what worked, what broke and what was not observed. What broke includes Kiro's shell dying twice, a flaky test, a design bug and a layout bug found in real use.

## Challenges I ran into

- **Too many approvals.** Kiro stopped to ask me before most commands: installing packages, writing configs, creating hooks. Vibecoding like that was uncomfortable. I approved them one by one, and sometimes I clicked "Always allow", which was fine.
- **Credits.** I knew the free Kiro plan would not be enough for a project this big. I tried many times to pay for the $100 plan, but my card was declined every time. Maybe Kiro doesn't accept prepaid cards. So I used a smart strategy to finish on the free plan: I used other AI tools, like Claude and Grok, to do the research and build small pieces of the project, and kept Kiro for the core work.
- **A frozen Kiro Crew.** When I ran the app, a strange error (`exit 256`) froze Kiro Crew. When I looked into it, the cause was 64 stuck Git Bash processes (then 43 more) and only about 1 GB of free memory. I ended those processes, and it worked again.
- **Not enough memory.** Kiro Crew needs 3 GB of free RAM to run an agent, and my PC often had less than 2 GB free. I struggled a lot with this until I closed every other app and kept only Kiro IDE and Kiro Crew running.
- **The desk app went out of date.** The app I installed in Kiro Crew fell behind my code twice. Updating it from the command line never worked on my Windows PC, so I used the **Sync** button in Kiro Crew's library, which updates it and keeps it trusted.

## Accomplishments I'm proud of

I'm proud that I built something useful that can solve a real problem in my community. I'm also proud because this is the first product I've built with no AI chat that answers questions, decides or takes actions for you. Every answer in Dokiman comes from signatures anyone can check. This hackathon pushed me to try a new way to build useful products.

## What I learned

I learned a lot. I learned how to push to GitHub myself, without an AI doing it for me. I learned Kiro: this is the first time I used it this much. I learned how to build a secure app for Kiro Crew, where a school's signing key never leaves its own computer, and I discovered Kiro Crew's agents and artifacts.

## Run it yourself

Requires Node 20+. The desk also needs Python 3.12 with `cryptography`.

```bash
npm ci
npm test                          # core + web
npm run start -w @dokiman/web     # http://127.0.0.1:4095; seeds the DEMO registry and creates .secrets/operator.key
npm run build -w @dokiman/web     # builds the site with the operator's public key; restart the server after
python -m venv crew-app/.venv && crew-app/.venv/Scripts/python -m pip install cryptography==47.0.0 pytest
crew-app/.venv/Scripts/python -m pytest crew-app/tests     # the desk's 61 tests
```

On Windows, npm sometimes skips native optional packages ([npm/cli#4828](https://github.com/npm/cli/issues/4828)). If Vite says "Cannot find native binding", delete `node_modules` and `package-lock.json` and run `npm install` again from the repo root, or add the missing packages with `npm install --no-save @rolldown/binding-win32-x64-msvc lightningcss-win32-x64-msvc`. Deployment: [`deploy/README.md`](deploy/README.md).

## Repository layout

```
packages/core     records, trust levels, signing, verify(), hash-chained log, vault, checklists
packages/mcp-registry  MCP server for Kiro: decode and verify records against the live registry
apps/web          Hono API + React site (dokiman.amah.ai)
crew-app          Dokiman Desk, the Kiro Crew app (Python backend + dashboard page)
data/checklists   requirements for DO, CL, BR, CA, US from official government and institution pages (university and UNHCR sources labelled; sources in docs/research.md)
.kiro/            steering, spec, hooks, custom agent
docs/             brief, research, Kiro journal, screenshots
deploy/           nginx site, PM2 file, deployment steps
scripts/          screenshots, hook runner
```

## What's next for Dokiman

Today Dokiman only has demo schools, so judges can test it and understand the project. After the hackathon results, I will put it live on its own domain (dokiman.com, if it is still available).

Before any real school can sign, Dokiman needs a real way to vet issuers: a reviewed step that proves a school is who it says it is, before its key enters the public registry. (Right now the demo registry adds keys automatically.) Then I will start working with the Haitian schools and universities most affected by this problem, beginning with one that still holds its records.

After that: stronger security (Argon2id for the wallet), a review of the Kreyòl, French and Spanish by native speakers, and a lot more.

Still open, stated honestly: a scan test with a real phone camera (T2.9), the honesty and secret-scan scripts (T2.13), handling two devices that edit one wallet, Argon2id, and an accessibility pass on a real phone. Not observed yet: the desk's outbox inside the real Kiro Crew dashboard.

## License

MIT, copyright (c) 2026 Petit Sebastien. See [LICENSE](LICENSE).
