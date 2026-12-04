# Demo test: everything a judge needs to try Dokiman

Two parts: the **website** (wallet, verifier, school desk, registry, checklists), no install, about 10 minutes; and the **Kiro Crew app** Dokiman Desk, which needs Kiro Crew, about 10 minutes. Every person, school, key and record is synthetic and marked **DEMO**.

Ready-made test records, one per verdict, each as a link, a `.dokiman.json` file and a QR code: [**docs/demo-test/**](demo-test/README.md). They were checked against the live registry by [`scripts/gen-demo-test.ts`](../scripts/gen-demo-test.ts).

What a verdict means: **Valid** = the record is unchanged since it was signed, by a key the registry lists for that issuer, and not revoked as of the time shown. It does **not** mean the facts are true or that anyone must accept the record.

---

## Part 1: the website, https://dokiman.amah.ai

No login. Works on a phone or a computer. The phone is best for scanning the QR codes.

### 1. The five verdicts (Verify page)

Open each link from the [test kit](demo-test/README.md). You can also scan its QR from your screen with a phone camera, or paste the link in **Verify → Paste a Dokiman link → Check**.

| # | Record | Expected result |
|---|---|---|
| 01 | Diploma, ISSUED | **Valid**, trust stamp ISSUED, issuer "Lycée DEMO Soleil, Port-au-Prince", DEMO chip |
| 02 | Transcript, RECONSTRUCTED | **Valid**, stamp RECONSTRUCTED, the evidence note. From the link alone the page says grades and evidence were not checked; open the **file** (Verify → *Open a record file*) to see the grades and evidence list |
| 03 | Birth record, DECLARED | **Valid**, stamp DECLARED, "Declared by the holder with 2 witnesses. Not confirmed by any institution.", no issuer name. Open the **file** to check the two witness signatures |
| 04 | Old diploma | **Revoked** (superseded by the school) |
| 05 | Diploma link with one character changed | **Altered**; the content is shown only as what the record *claims* |
| 06 | Transcript **file** with one grade changed | **Altered** (the grade no longer matches the signature) |
| 07 | Diploma signed by a key not in the registry | **Unknown issuer**, never Valid, even though the signature itself is correct |
| 08 | Not a Dokiman record | **Unreadable** |

Also try on any Valid record: press **Tamper one byte**. The page changes one digit of the signed issue date and checks again: **Altered**.

### 2. Nadège's story (Home page)

Scroll to **Meet Nadège (DEMO)**. Her four records show Valid, Valid, Valid and Revoked. Open each one to see what a verifier sees.

### 3. The school desk on the web (School desk page)

1. **Sign as** *Lycée DEMO Soleil*, **Document** Diploma, **Trust level** ISSUED.
2. **Holder's name** must contain DEMO (try without it: refused). Fill the date of birth, title and year.
3. Press **Sign the record**. You get a QR, a link and a `.dokiman.json` download, and the page checks the new record: **Valid**.
4. Scan the QR with your phone: **Valid** there too.
5. Press **Revoke this record**, then check the same QR or link again: **Revoked**. The revocation is now in the public registry.
6. Optional: sign a **RECONSTRUCTED** transcript. You must say what surviving evidence was used, and verifiers see it.

The web desk uses **public** DEMO keys so anyone can try it. A real school signs with Dokiman Desk (Part 2), where the key never leaves its computer.

### 4. The encrypted wallet (Wallet page)

1. **New wallet**: type a passphrase of at least 12 characters, twice, then **Create my wallet**. Note the **Wallet code**.
2. **Add Nadège's DEMO records**, then **Add a record file** with a file from the test kit. Each record shows its verdict and trust level.
3. **Add an ID photo** (any picture): the page says location and camera data were removed before encryption.
4. **Lock**, then **Open my wallet** with a wrong passphrase: refused ("Wrong passphrase or wallet code."). With the right one: everything is back.
5. **Share for 7 days**: open the share link in a private window. The records are decrypted there and each one is checked. The key is after the `#`, which browsers never send to the server.
6. Optional: open the wallet on another device with the wallet code and passphrase.

The server stores only encrypted data. See the **Security** page for what it can and cannot see.

### 5. What do I need? (Checklists page)

1. With your wallet open, pick a country (for example **Canada**).
2. Each process shows the documents its source names: **In your wallet** (with the trust level), **Still needed**, **Sometimes needed**. A record counts only if it is Valid now.
3. Each process has a **Checked on** date, its source link, and, where rules are uncertain, a dated note. University and UNHCR sources are labelled as not government pages.
4. Every page carries the notice that this is general information, not legal advice.

### 6. Public registry and Security pages

- **Registry**: the head hash, the operator key, every DEMO institution with its keys (including a rotated key), and the revocations. Anyone who saves the head hash can later detect a rewritten history.
- **Security**: what the server can see, what it cannot, and the honest limits.

### 7. Languages

Switch the **Language** menu to **Kreyòl**, **Français** or **Español**. The site says those translations are not yet reviewed by a native speaker.

### 8. Offline (not yet tested by us)

After one visit, the app shell and the last verified registry are saved on the device. In airplane mode, the verifier should still check a link against that copy and say it is offline, with the snapshot date. We have not done this airplane-mode test ourselves yet (task T4.9).

---

## Part 2: the Kiro Crew app, Dokiman Desk

Needs **Kiro Crew 0.13.1** or later. The desk's UI bundle is committed, so there is nothing to build.

### Install

```bash
git clone https://github.com/bastien509/dokiman-desk
kirocrew app install ./dokiman-desk
```
(or `kirocrew app install <this repo>/crew-app`; same app). Then, in the Kiro Crew dashboard, **trust** and **enable** "Dokiman Desk". Third-party backends stay off until trusted. Open it from the Library; its page is `/apps/dokiman-desk`. To update after a change, press **Sync** on its card. On native Windows, `kirocrew app update` is not available.

### Test steps

| # | Do | Expected |
|---|---|---|
| 1 | Open the page | A DEMO notice, "Private keys are stored encrypted on this computer…", and the keystore section |
| 2 | **Create keystore** with a passphrase of 12+ characters | Unlocked (it locks itself after 15 minutes without use) |
| 3 | **Lock**, then **Unlock** with a wrong passphrase | Refused (`WRONG_PASSPHRASE`); the right one unlocks |
| 4 | **Import a DEMO key**: label `DEMO lycee-demo-soleil 2026`, issuer ID `lycee-demo-soleil`, seed `8dafc301b9858b9b69d3975bcbb6e89f413fd347d0793ecd2eff15a1e0368141` | Key `AlNOvECE2hM` listed. The seed is public on purpose: it is SHA-256 of `dokiman demo key: lycee-demo-soleil 2026`, the key the live registry lists for Lycée DEMO Soleil since 2026 |
| 5 | **Sign a record**: Diploma, ISSUED; holder's name **with DEMO** (the button stays disabled without it), date of birth, title, year; **Sign record** | QR, verification link, ISSUED stamp, and the sentence on what Valid does and does not mean |
| 6 | Scan the QR with a phone, or open the link | **Valid** on dokiman.amah.ai, issuer "Lycée DEMO Soleil, Port-au-Prince" |
| 7 | **Download .dokiman.json**, then on the site: Verify → **Open a record file** | **Valid** |
| 8 | Back in the desk, **Sign and send revocation** (reason: any) | The revocation list shows the record as **in the public registry (#n)** |
| 9 | Check the same link again on the site | **Revoked** |
| 10 | Press **Sign and send revocation** again for the same record | Nothing new is sent: the list still has one line for that record. Offline, it would show **waiting** and **Send waiting revocations now** would retry |
| 11 | **Generate a new DEMO key**, sign a diploma with it, check the link | **Unknown issuer**: a key the registry does not list never gives Valid (the desk says so under Signing keys) |
| 12 | Try a RECONSTRUCTED record: write the evidence note, attach any file as evidence | The file is hashed in the browser and never uploaded; the verifier shows the evidence note |
| 13 | Switch the desk's language | Kreyòl, Français, Español, with English shown beside unreviewed notices |

The desk refuses DECLARED records (only holders make those), and every request to its backend is checked with Kiro Crew's gateway signature.

---

## Part 3: the Kiro features, for judges with the repo open in Kiro

| Feature | How to see it work |
|---|---|
| **MCP** (`dokiman-registry`) | Registered in [`.kiro/settings/mcp.json`](../.kiro/settings/mcp.json). After `npm ci` and a window reload it shows 3 tools. Ask Kiro to call `verify_record` with any link from the [test kit](demo-test/README.md): the verdict matches the table above |
| **Agent hooks** | Save any file in `packages/core/src`: the core tests run (50 runs per property). Save a file in `data/checklists`: the allowlist test runs. Each firing is a line in `logs/hooks.log` |
| **Custom agent** | `kirocrew spawn run --agent dokiman-honesty-reviewer "Review the repository…"`. It needs 3 GB of free memory and the spec copied to `~/.kiro/agents/`. Its last real report is in the [journal](kiro-journal.md) |
| **Spec and steering** | [`.kiro/specs/dokiman/`](../.kiro/specs/dokiman) and [`.kiro/steering/`](../.kiro/steering) |

## Part 4: the automated tests

```bash
npm ci
npm test                                   # core 105, MCP 9, web 14 (Vitest, 8 properties x 1,000 runs)
python -m venv crew-app/.venv
crew-app/.venv/Scripts/python -m pip install cryptography==47.0.0 pytest
crew-app/.venv/Scripts/python -m pytest crew-app/tests     # the desk, 64 tests
npx tsx scripts/gen-demo-test.ts           # regenerate the test kit and re-check it against the live registry
```
The core suite takes about 4 minutes because of the 1,000-run properties.
