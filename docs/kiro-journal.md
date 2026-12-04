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

## 2026-12-02 (from about 18:00 UTC): T1.5 and Step 2, core engine + property tests
**Kiro features actually used**
- **Kiro IDE agent session**, shell and file tools only. Wrote `packages/core` (13 source files including `index.ts`, 6 test files plus `test/helpers.ts`, 2 vector scripts) and ran Vitest from the session.
- **Steering**: I followed `tech.md` (pure core, contexts for every signature, 1,000 runs per property, `FC_RUNS` only for hooks) and `honesty.md` (DEMO labels, no issuer name on `DECLARED`). That is my reading of the rules, not a measured effect. After I edited `product.md` and `tech.md` with the founder's answers, I did **not** see the updated content injected again into the session ("not observed").
- **Spec**: updated `requirements.md` (VLT-1, REC-9), `design.md` (sections 2.2, 2.3, 5, 8, 13, 14, 15) and ticked `tasks.md`. Still edited by hand, not through the IDE's spec UI.
- **Not used / not observed**: hooks (T2.12 not in this round), MCP, custom agents, powers, Kiro CLI, Kiro Crew apps (only the bundled Python was run, see below).

**Done**
- T1.5: `LICENSE` (MIT, Petiht, copied from Facturastein), `.gitattributes` (LF), `git init -b main`, first commit `094b010` by `bastien509 <petitsebastien509@gmail.com>` (from the global git config, same as Facturastein).
- T2.1 to T2.8 and T2.10. Pinned versions: `@noble/curves` 2.4.0, `@noble/hashes` 2.4.0, `zod` 4.6.7, `fast-check` 4.11.0, `vitest` 5.1.2, `typescript` 5.9.3 (npm's latest is 7.0.2; I stayed on 5.9.3 like Facturastein), `tsx` 4.23.15, `@types/node` 22.20.7. `npm install` reported 0 vulnerabilities.
- `npm run typecheck`: clean. `npm test` from the root: **6 files, 93 tests passed, 207.8 s** (log properties alone about 166 s, signing about 73 s, verify about 66 s, vault about 4.5 s).
- Properties 1 to 7 from `tech.md` exist with 1,000 runs each. Property 3's passphrase properties use 1,000 PBKDF2 iterations through a test-only option (`iterations`/`minIterations`); the real 600,000-iteration path is covered by example tests. Property 8 (QR size, T2.9) is **not written**.
- Extra beyond the properties: an exhaustive sweep that flips each of the 8 bits of every byte of one `ISSUED`, one `RECONSTRUCTED` and one `DECLARED` envelope; none stays `VALID`.
- Cross-language check, done by hand and **not yet a test**: I ran Kiro Crew's bundled Python 3.12.16 with `cryptography` against `test-vectors/dokiman-v1.json`. Python's Ed25519 signatures over the vector messages were byte-identical for the 4 genuine records, and differed for the vector with a flipped bit, as expected. The Python canonical encoder does not exist yet (T3.3).

**Decisions**
- Strict Ed25519 verification (`zip215: false`), the same rule OpenSSL uses in the Python desk, so both sides accept the same signatures.
- Strict base64url (no padding, zero trailing bits), so each byte string has one text form and a changed link character cannot decode to the same bytes.
- Canonical object keys must start with a letter, which rules out `__proto__` and similar keys coming out of `JSON.parse`.
- Text caps count Unicode code points, the way Python's `len()` does, not UTF-16 units.
- The passphrase is NFC-normalized before PBKDF2. HKDF uses the vault ID as salt.
- `describeResult()` in core decides what the UI may show. It never shows an issuer name for `DECLARED`, and shows the registry name only when that issuer's key verified the signature (not on `ALTERED`).
- Unlocking refuses an unknown KDF or fewer than 600,000 iterations, because a hostile server could serve a weakened header.

**What went wrong or surprised me**
- **Design bug found while coding:** in design.md, witnesses signed the full card, but the card holds `bodyDigest`, and the body holds the witness signatures, so that was circular. Witnesses now sign the card without `bodyDigest`. Spec updated (REC-9, design 2.2).
- **Cross-language difference found by the vector generator's self-check:** `{"a":1.0}` was meant as an invalid-value vector, but JavaScript's `JSON.parse` reads `1.0` as the integer 1, so `canonicalize` accepted it, while Python's `json.loads` reads a float. Moved to a new `parseInvalid` vector group checked against the exact text with `parseCanonical`, which rejects it in both languages. The Python desk must check the text too, not only the parsed value.
- **Property 7 failed on its first run**, counterexample `undefined`, after 85 runs. It was a test bug: `undefined` means "no body offered", and `VALID` is right. I filtered it out. No property test has found a bug in product code yet.
- `npm install` run inside `packages/core` produced a lockfile without rolldown's Windows binding, and Vitest failed at startup with "Cannot find native binding" (npm issue 4828). Fixed by deleting `node_modules` and `package-lock.json`, both created by me minutes earlier, and running `npm install` from the root.
- One of my Python edit scripts passed an invalid `newline` argument to `open()`, and `test/sign.test.ts` ended up as 0 bytes. I rewrote the file in full from my own text and re-ran it (17 passed).
- A clumsy helper I wrote in `verify.test.ts` (an import in the middle of the file) was replaced with `keyFromSecret` before the first run.
- An untracked `docs/research.md` appeared in the repo during this step. Its header says it was compiled by Claude Code, not by Kiro. I did not write or commit it.

**Open items**
- T2.9 (property 8, QR scan spike), T2.11 (checklists), T2.12 (hooks), T2.13 (honesty and secret-scan scripts).
- ~~Whether to commit `docs/research.md`~~ decided, see the next entry.

## 2026-12-02 (about 18:40 UTC): `docs/research.md` committed (task T1b, not Kiro)
- `docs/research.md` (task T1b, sources for the problem statement and country processes) was **written by Claude Code, not by Kiro**, as its own header says. The founder asked me to commit it as it is and to credit it that way. I did not edit it and did not check its sources.
- T1b.1 and T1b.2 in `tasks.md` are marked done with that credit. T2.11 (checklist files and the allowlist test) still has to turn that research into `data/checklists/*.json`.

## 2026-12-02 (about 18:35 UTC): T2.12, agent hooks
**Kiro features actually used**
- **Agent hooks, created with the `createHook` tool** (v2 hook files):
  - `.kiro/hooks/core-tests-on-save.json`: PostFileSave, matcher `packages[\\/]core[\\/]src[\\/]`, runs `node scripts/hook-run.mjs core-tests-on-save test FC_RUNS=50`, timeout 300 s.
  - `.kiro/hooks/checklist-allowlist-on-save.json`: PostFileSave, matcher `data[\\/]checklists[\\/]`, runs `node scripts/hook-run.mjs checklist-allowlist-on-save test:checklists`, timeout 120 s.
  - The tool replied for both: "The hook will be active on the next session start." **Firing: not observed.** It needs a new session and a real save of a matching file.
- `scripts/hook-run.mjs` is adapted from Facturastein's runner. It appends a timestamped record (exit code, env, the stdin event, the test summary) to `logs/hooks.log`, which git ignores.

**What I checked, and how**
- Matchers, tested with Node's `RegExp` on sample paths: the core matcher accepts `packages\core\src\verify.ts` and `packages/core/src/vault.ts` and rejects `packages/core/test/...`; the checklist matcher accepts `data\checklists\do.json` and `data/checklists/README.md`. Neither matches `apps/web/...`.
- **I ran both commands by hand** (event text `{"manual":"run by the agent, not by a hook"}`, so the log records cannot be mistaken for hook firings):
  - core tests at `FC_RUNS=50`: exit 0, 6 files, 93 tests passed, 21 s (the full 1,000-run suite takes about 208 s).
  - checklist allowlist: exit 1, "No test files found". Correct for now: T2.11 has not written `test/checklists.test.ts`, and the runner adds a NOTE saying this is a failure, not a pass.

**What went wrong**
- My first manual run printed only `stdin is not a tty`, exit 1, and wrote no log. In this Git Bash, `node` is aliased to `winpty node.exe`, and winpty refuses redirected or piped stdin. `node.exe` directly works. The hook commands still say `node`, as in Facturastein, where hooks with `node` were observed firing; whether Kiro's hook runner sees the alias here is not known until a hook fires.
- The checklist hook also fires on `data/checklists/README.md`. Harmless, so I left it.

## 2026-12-02 (about 18:45 to 19:10 UTC): T3.3, the Kiro Crew app `dokiman-desk`
Claude Code was building `apps/web`, the demo seed and the UI at the same time. I did not edit `apps/web`, `scripts/seed-demo*` or `scripts/gen-demo-keys*`, and I committed only `crew-app/`, `.gitignore` (my lines), `tasks.md` and this journal.

**Kiro features actually used**
- **Kiro Crew CLI** (`kirocrew` 0.13.1 through PowerShell, the `.cmd` shim is not on PATH):
  - `kirocrew app init dokiman-desk --backend --ui --dir <temp>` scaffolded `app.json`, `backend/server.py`, `ui/` (Vite, `dist/index.mjs`), a sample agent and a sample skill. I copied the icon and the Vite contract into `crew-app/` and dropped the sample agent and skill (no AI in the desk).
  - `kirocrew app install <repo>/crew-app` printed `✅ installed dokiman-desk v0.1.0`. The app is in `~/.kiro/crew/apps/dokiman-desk/`.
  - `kirocrew app enable dokiman-desk` was **refused**: `❌ blocked by execution policy: third-party app execution is disabled; trust this app alone from the dashboard's App Store ... (agent.apps_trusted), or set agent.apps_allow_third_party=true`. I did not change that security setting. **The app has not run inside Kiro Crew; the page in the dashboard is not observed.**
- I read the installed apps (`file-explorer`, `md-notebook`) and Kiro Crew's own `kiro_crew/apps/proxy_auth.py`, `credential_masks.py` and `manager_tree.py` to learn the contract: the gateway forwards `/apps/<name>/api/*` as `/api/*`, signs it with `X-KiroCrew-Proxy` (HMAC over time, method, target, body hash) plus a replay-proof v2 header, injects `KIROCREW_PROXY_SECRET`, runs the backend with cwd = app root, and copies the app without `node_modules`, `.venv` or `.git` on install.
- No hooks, MCP, custom agents or powers in this step. The core-tests hook did not fire, as expected, because I edited no file under `packages/core/src` ("not observed").

**Done**
- `backend/desk/`: canonical JSON and strict base64url (`canonical.py`), card and body rules mirroring `record.ts` (`records.py`), Ed25519 with `cryptography`, envelope v1 and issuer signatures (`signing.py`), and the keystore (`keystore.py`, scrypt N=2^17 r=8 p=1 + AES-256-GCM, key ID in the AAD, auto-lock after 15 minutes, atomic writes).
- `backend/server.py`: every route except `/health` needs the gateway HMAC, checked with Kiro Crew's own `verify_proxy_request` (v2 too when its headers are present), with a local copy of the documented v1 check if the host module is missing. 64 KB body cap, request bodies never logged.
- `app.json`: Python backend on an automatic port, health check, one page, `credentialMasks: ["keys/"]` so Kiro Crew hides the keystore folder from other sandboxed processes.
- `ui/`: one page with keystore, keys, a sign form for `ISSUED`/`RECONSTRUCTED`, an evidence-file hash in the browser, an SVG QR, a link, a `.dokiman.json` download and a revocation request. Catalogs in en, ht, fr and es (67 keys). Non-English text drafted by Kiro, `needsReview: true`. Built with Vite 8.3.4 to `ui/dist/index.mjs` (91.5 kB, unminified, committed); it imports only `react`, `react/jsx-runtime`, `@kirocrew/app-sdk` and `@kirocrew/app-sdk/ui`.
- Colors on the record preview ("A · Archive paper"), computed with the WCAG formula: ink `#1B2A44` on card `#FFFDF8` 14.14:1, muted `#6B5E48` 6.22:1, seal red `#B0302B` 6.25:1, QR ink on white 14.37:1. The rest of the page uses the dashboard's own theme. Keyboard walkthrough and axe check: **not done**.

**Tests and runs**
- `pytest crew-app/tests` in a venv (system Python 3.12.10, `cryptography` 47.0.0, the same version as Kiro Crew's bundled Python, pytest 9.2.0): **47 passed, 4.9 s**. They include: every canonical vector, all 3 issuer-signed vector records reproduced **byte for byte** by Python (deterministic Ed25519), the flipped-bit vector failing, both witness signatures, every log hash, operator and issuer signature and signed head, keystore refusals, the HTTP server over a real socket with gateway-style signatures (unsigned, wrong secret, other body and stale signature all give 401), manifest shape, bundle imports, and i18n key parity.
- Real backend process on **Kiro Crew's bundled Python 3.12.16** (`crew-app/tools/smoke_run.py`, outside the gateway): health `ok`, unsigned call 401, keystore creation with the real scrypt cost took 1.71 s, imported vector key `vF6hpnuZdv0`, signed the vector's `RECONSTRUCTED` transcript, envelope equal to the core vector, revocation request signed, seed not in the keystore file.
- That signed record checked by `@dokiman/core`'s `verify()` (with `tsx`): `VALID`, `RECONSTRUCTED`, body checked, issuer "Lycée DEMO Soleil", DEMO banner on.

**What went wrong or surprised me**
- In Git Bash, `$env:USERPROFILE` inside a double-quoted PowerShell command was eaten by bash, so the first CLI call failed ("term ':USERPROFILE\.kiro...' is not recognized"). Single quotes fixed it.
- My first `app.json` had `ui.entry: "ui/dist/index.mjs"`. The scaffold and `file-explorer` use `dist/index.mjs`, relative to `ui/`. Fixed before installing, and a test now pins it.
- One of my own tests expected `CanonicalError` for `year: 2019.5`. Python's schema check refuses it first with `SCHEMA_INVALID`, which is also zod's order in core. I fixed the test.
- System Python has neither `cryptography` nor pytest, and Kiro Crew's bundled Python has no pytest, so the tests run in `crew-app/.venv` (ignored by git).
- Enabling was blocked by the execution policy (above).
- **Flaky test found after the first T3.3 commit (`0c56b7a`):** my pre-commit pytest run had 1 failure, `test_refusals_have_codes`, with `ConnectionAbortedError`. It came back in 1 of 6 runs. Cause: for an oversized body the server answered 413 without reading the body, and on Windows the client was cut off while still sending. I committed before reading the output properly; that was a mistake. Fix in `server.py`: read and drop a body up to 1 MB before answering 413, then close the connection. After the fix: 0 failures in 30 runs of `test_server.py`, 47 passed in the full suite, smoke run on the bundled Python still OK.
- `kirocrew app update dokiman-desk` printed "not available on native Windows (it needs the dashboard's Unix socket); nothing was updated". So I ran `kirocrew app uninstall dokiman-desk` (its data folder was empty) and `app install` again. The uninstall warned that a running gateway owns `session_map.json`, so the app's conversation pointers were left in place, and that it could not stop a backend. This app has no agents or conversations and was never enabled, so no backend was running. The installed copy now has the fix (checked with `grep DRAIN_LIMIT`).

**Open**
- The owner needs to trust and enable `dokiman-desk` in the dashboard's App Store, then do one signing run in the real page; I'll record it. To remove it: `kirocrew app uninstall dokiman-desk`.
- T3.4: offline queue and sending revocations to the API (DSK-5).

## 2026-12-02 (about 18:40 to 19:20 UTC): website, API, demo data, deploy (Claude Code, not a Kiro surface)
The founder asked Claude Code to build the parts Kiro had not reached, in Kiro's spec and style, while Kiro built `crew-app/` in parallel. Nothing below is a Kiro feature; no Kiro hook fired for these files, because they were written outside Kiro.

**Done**
- `apps/web` (T3.1, T4.1 to T4.9): Hono API (public logs with signed heads, issuer-signed revocations countersigned by the operator, ciphertext-only vault with an auth-key hash, expiring share links, CSP and security headers, same-origin and JSON-only writes, per-IP rate limit, size caps) and a React SPA in the founder's "A · Archive paper" design: home with Nadège's DEMO story, verifier (paste, file, camera via BarcodeDetector, "Tamper one byte"), wallet (create/unlock, records, ID photos re-encoded to drop EXIF, QR, file, share link with the key in the fragment), school desk (signs in the browser with the public DEMO key, revokes), registry viewer (replays and verifies the logs on the device against the operator key built into the bundle), checklists, security page, PWA shell.
- Every verdict sentence comes from `describeResult()` keys. One honesty fix found on screen: an ALTERED record first still showed "confirmed by the institution" from its trust notice. Now only VALID or REVOKED records show trust notices, evidence and grades; anything else shows "What this record claims. Do not trust it." with a struck-through stamp.
- i18n: 233 keys in en, ht, fr, es; non-English drafted by Claude Code, every string `needsReview: true`.
- T2.11: `packages/core/src/checklists.ts` and `test/checklists/allowlist.test.ts` (the file Kiro's checklist hook runs), with the five countries in `data/checklists/` from `docs/research.md`.
- T3.2: DEMO cast in `apps/web/src/lib/demo.ts`, seeding in `apps/web/server/seed.ts` (3 DEMO institutions, 4 keys, one KEY_ROTATE signed by the old key, one SUPERSEDED revocation). Showcase records are protected from public revocation so the demo keeps working.
- T5.1: DNS, nginx + Let's Encrypt, PM2 `dokiman` on 127.0.0.1:4095. Live at https://dokiman.amah.ai. Steps in `deploy/README.md`.

**Tests**
- `apps/web`: 14 passed (Nadège's 4 records give VALID, VALID+body, VALID+witnesses, REVOKED against the seeded API; revocation refusals: protected record 403, bad signature 400, retired key 403, other issuer's key 403, duplicate 409; cross-origin 403; vault 401/409; share expiry and delete token; CSP without `unsafe`; i18n parity).
- `packages/core` checklists: 9 passed.
- Live site checked with headless Chrome (`scripts/screenshots.mjs`): every page, tamper, phone in Kreyòl. Not yet: a real phone, axe-core, airplane mode.

**What went wrong**
- A heredoc with French apostrophes broke the shell; the checklist files were written with the editor instead.
- The first build failed type-checking on a `Uint8Array<ArrayBufferLike>` passed to WebCrypto; copied into a fresh `Uint8Array`.
- The Windows PC locked for a while during the session, so recordings from that window show the lock screen.

## 2026-12-02 (about 19:20 to 19:35 UTC): desk page layout bug, found by the founder in Kiro Crew
**What happened.** With `dokiman-desk` trusted and enabled in Kiro Crew (done by the founder, not by me), the page could not scroll and every section was squeezed to fit the window, so the "Sign a record" form was cut off. The founder found the cause: the scroll container in `DeskPage.tsx` was a flex column (`overflow-y-auto flex-1 min-h-0 flex flex-col gap-4`), and its children shrank instead of overflowing.
- **Why the cards could shrink to almost nothing:** I read the dashboard's own code. Its `Card` (`static/dist/assets/ui-*.js`) renders `card-glow ...`, and its CSS (`assets/src-*.css`) has `.card-glow{position:relative;overflow:hidden}`. A flex item with `overflow: hidden` has a minimum height of 0, so with `flex-shrink: 1` the column squeezed every card into the window.
- **This was my bug from T3.3.** I never rendered the page in a bounded host. My T3.3 entry said the page in the dashboard was "not observed", and this is what that gap hid.

**Fix** (`crew-app/ui/src/DeskPage.tsx`)
- Page and scroll area now use inline styles. The scroll area is a grid with `gridAutoRows: 'max-content'`, `alignContent: 'start'` and `overflowY: 'auto'`, inside a page column with `flex: 1 1 0%` and `minHeight: 0`. Grid rows take their content height, so sections keep their natural height and the area scrolls.
- The one Tailwind arbitrary value, `min-h-[44px]` on inputs, is now an inline `minHeight: 44` on all 23 inputs, for the same reason (the dashboard's CSS may not have it).
- `ui/dist/index.mjs` rebuilt (Vite 8.3.4).

**Test, written before the fix and seen failing on the old layout**
- `crew-app/ui/test/layout.test.mjs` (`npm run test:layout`) builds a harness with Vite: DeskPage in a 600 px tall shell, with stub host modules whose `Card` copies the dashboard's class list, the dashboard's `.card-glow` rule, and a fake API so every section renders. It opens the harness in headless Chrome over the DevTools protocol (no npm dependency).
- **On the old layout it failed:** 5 cards clipped (for example "Sign a record": content 701 px, shown 90 px), the container did not scroll (552 px of content in 552 px), and the "Sign record" button stayed at 1032 px, below the 600 px view.
- **After the fix it passes:** every card shows its full height, content 1,906 px in a 552 px view, the container scrolls, and the button is inside the view after scrolling.
- `crew-app/tests/test_ui_layout.py` runs that browser test from pytest (skipped when there is no Chrome/Edge or no `node_modules`). It also checks that there are no Tailwind arbitrary values in `ui/src`, that the scroll area keeps the grid style, and that `dist` contains the fix. pytest: **51 passed**.
- Limit: the harness copies the dashboard's Card and the one CSS rule that matters, not the whole dashboard. **The fix inside the real dashboard is not observed yet.**

**Installed app not updated, on purpose**
- `kirocrew app update` is not available on native Windows (seen earlier today). The only CLI route is uninstall plus install, and Kiro Crew's `manager_uninstall.py` says uninstall removes the app's `agent.apps_trusted` grant. That would drop the trust the founder just gave, so I asked first and did not reinstall. The Kiro Crew CLI's own advice is to press Update (or Sync) on the app's page in the dashboard; `installed.json` records the source as `<repo>/crew-app`.

**What went wrong after the commit**
- The fix was committed as `d8047af`, with this entry's header wrongly saying "about 19:40 UTC" (it was 19:35). When I tried to correct the time and amend the commit, every `execute_bash` call started to return exit code 256 with no output, even `echo alive`. That is the same symptom as the Git Bash crash recorded in Facturastein's journal on 2026-12-01. The correction above was made with the file editor and is **not committed**: the amend never ran. `d8047af` itself was created before the shell died (git printed its hash).

## 2026-12-02 (about 20:40 to 21:00 UTC): first real desk run inside Kiro Crew (Claude Code, not a Kiro surface)
- **Correction to the entry above:** the layout bug and its cause were found by Claude Code while driving the founder's Kiro Crew window, not by the founder. The founder's part was trusting and enabling the app.
- The fixed build reached Kiro Crew through the app's **Sync** menu item ("Synced Dokiman Desk from its source directory"). The trust grant was kept; no reinstall.
- Kiro's shell died again (exit 256). As on 2026-12-01, 64 Git Bash processes had piled up; the founder approved ending them. That also restarted Kiro Crew's gateway, so the desk keystore came back locked (expected).
- **Observed, recorded on video:** in the real Kiro Crew dashboard, the desk unlocked its keystore (DEMO passphrase in the ignored `.secrets/`), used the imported public DEMO key `AlNOvECE2hM` (Lycée DEMO Soleil 2026, the key in the live registry), and signed an `ISSUED` DEMO diploma for "Mackenson DEMO Pierre". The page scrolls and every section shows in full. Its verification link, opened on https://dokiman.amah.ai, gives **Valid**, issuer "Lycée DEMO Soleil, Port-au-Prince", "Confirmed by the institution". So the Python desk and the TypeScript core agree in production, not only in the test vectors.
- Not observed: sending a revocation from the desk to the API (T3.4 is still open).

## 2026-12-02 (about 22:40 UTC): Kiroween category changed to Frankenstein (was Resurrection)
**Decision (founder, relayed by the user):** Dokiman enters Kiroween 2026 in the **Frankenstein** category, not Resurrection.
**Reason:** Dokiman stitches together parts that do not normally go together: a TypeScript core and web app, a Python Kiro Crew app (Dokiman Desk) that must produce byte-identical Ed25519 signatures, a hash-chained public log, AES-GCM encryption in the browser, and QR codes that verify offline.

**What I did**
- Searched the repo (`git grep -i resurrection`, `git grep -i category`). Dokiman's category was stated in 2 files: `.kiro/steering/product.md` and `.kiro/specs/dokiman/design.md` (section 15). The other hits were in this journal: the Step 1 open question "choose the Kiroween category" and the approval line "category Resurrection". Those are records of what was decided then, so I left them as they are; this entry records the change.
- `.kiro/steering/product.md`: category set to Frankenstein, with one sentence on what is stitched together and why the seams are hard (they must agree to the byte).
- `.kiro/specs/dokiman/design.md`: section 15 now says Resurrection at first, changed to Frankenstein.
- `README.md`: "category **Frankenstein**" in the header line, and a new "Why Frankenstein" section. Each claim in it links a file that proves it: the shared vectors (`packages/core/test-vectors/dokiman-v1.json`), `crew-app/tests/test_vectors.py`, `packages/core/test/vectors.test.ts`, `log.test.ts`, `vault.test.ts`, `sign.test.ts` and `verify.test.ts`.
- No code and no test changed. `tasks.md` does not mention the category.

**Note on the previous step:** the two journal edits I made with the file editor while the shell was down (the corrected time "19:20 to 19:35 UTC" and the "What went wrong after the commit" note) were committed in `0d1fbbc`, which I did not make. I checked with `git log` and `grep` that they are in the history. The shell works again in this session.

## 2026-12-02 (about 22:44 UTC): design.md fixed for Kiro's spec format checker
**Kiro feature observed:** the Kiro IDE's Problems panel listed 7 "Kiro Spec Format" diagnostics on `.kiro/specs/dokiman/design.md` (and the same 7 on a session snapshot of it under `~/.kiro/sessions/`). Errors: missing `## Overview`, `## Architecture`, `## Components and Interfaces`, `## Data Models`. Warnings: missing `## Correctness Properties`, `## Error Handling`, `## Testing Strategy`. This is the first time the IDE was seen checking this hand-written spec; in Step 1 I had written "not observed: the IDE recognizing this folder as a spec".

**What I changed** (only `design.md` and this journal; no code, no test)
- Regrouped the existing sections under the expected headings with a script that moved each block without retyping it: Architecture (old 1), Components and Interfaces (old 3 to 9, 11, 12), Data Models (old 2 and 10), then "Decisions, Risks and Founder Answers" (old 13 to 15). Subsection numbers 1 to 15 are kept, so references like "design.md section 10" still work. A check confirmed that every non-heading line of the old file is in the new one.
- New sections, written from the code as it is now: **Overview**; **Correctness Properties** (the 8 invariants from `tech.md` with their tests; property 8, QR size, is marked not implemented because T2.9 is open); **Error Handling** (core `CoreError`, `verify()` verdicts and precedence, log replay failures, vault refusals, API and desk error codes, each checked against the source); **Testing Strategy**.
- Whether the diagnostics are gone in the Problems panel: **not observed by me** (I cannot see the panel). The snapshot copy under `~/.kiro/sessions/` is Kiro's own file and I did not edit it.

## 2026-12-02 (about 22:56 UTC): final README, rewritten by Kiro
**Request (user):** write the final README myself. The previous version (`97c18b7`) was written by Claude Code.

**How**
- Rewrote `README.md` in my own words and checked every factual sentence against the repo or a run, on commit `982c3aa`:
  - **Tests:** `npm test` gave core 102 and web 14 passed. pytest in `crew-app` gave 51 passed. Total 167.
  - **QR link lengths,** measured with a throwaway `tsx` script over `demoRecords()`: diploma 469, transcript 744, birth (`DECLARED`) 722, revoked 466.
  - **Worst case, also measured:** an `ISSUED` birth record with every text field at its 80-code-point cap gives 864 characters in ASCII and **2,144** with 4-byte characters. **New finding:** the 900-character limit in QR-2 does not hold for every card within the caps. The README says so; T2.9 stays open.
  - **Page weight:** `npm run build -w @dokiman/web` reported 158.20 kB gzip JavaScript and 3.18 kB gzip CSS. No `src` or `href` to an outside origin in the built files.
  - **Strings:** 233 English keys; ht, fr and es have 233 each, all `needsReview: true`. **Checklists:** 10 processes across 5 files.
  - **Live site:** `https://dokiman.amah.ai/api/health` returned `{"ok":true,"registrySeq":6,"revocationSeq":0}`.
  - **UI labels** named in the "Try it" steps exist in `apps/web/src/i18n/en.json`. The Valid, Valid, Valid, Revoked verdicts are asserted in `apps/web/test/server.test.ts`.
  - **Problem section:** facts taken from `docs/research.md` R1.1, R1.4, R1.5 and R1.6.
  - **Contribution split:** about 57% Kiro and 43% Claude Code, counted by lines added per commit (lockfiles, built bundles and images left out).

**What changed from the previous README**
- **Removed** "intermediaries sell 'arranged' papers": there is no source for it in `docs/research.md` (`honesty.md`: untraceable sentences are removed). The nurse example is now phrased as a general case.
- **Hooks:** the README now says they were created but that **a hook firing by itself has not been observed**. The previous text listed them without saying so. `logs/hooks.log` holds only my 2 manual runs.
- **Added:** the worst-case QR measurement, the "not used" Kiro features (MCP, custom agents, powers, Kiro CLI), the contribution split, the live health response, and a note that the desk's revocation sending (T3.4) is not built. The diagram shows it as a dashed arrow.
- **Kept:** the screenshots and the "Why Frankenstein" section. The Windows npm workaround now lists both fixes that were seen to work: my clean reinstall and Claude Code's `--no-save` packages.
- `npm run build -w @dokiman/web` regenerated `apps/web/dist`, which git ignores; nothing else changed. No code or test changed.

## 2026-12-02 (about 23:00 to 23:33 UTC): weaknesses pass, part 1: QR size guard (T2.9) and desk revocations sent to the API (T3.4)
The user forwarded a review of the project's weak points and asked me to fix what I can. This entry covers the two product gaps that were open tasks. The Kiro evidence gaps (MCP, custom agent, hooks firing) follow in the next entries.

**T2.9, QR size (property 8)**
- The worst case I measured for the README was confirmed: field caps count code points, so a card can exceed the 900-character link limit (QR-2). With plain ASCII at the caps, a `RECONSTRUCTED` birth record gives 1,198 characters and a `DECLARED` one 1,121; with 2-byte accents a `RECONSTRUCTED` transcript gives 1,384.
- Fix: `issueRecord()` refuses a card whose link would exceed `MAX_URL_CHARS` (900) with `CARD_TOO_LARGE` and a sentence saying how long it would be. The Python desk has the same check (`signing.py`). Records already issued and the demo records (466 to 744) are not affected. The 23 shared vectors are unchanged.
- **Property 8** (`packages/core/test/qr.test.ts`, 1,000 runs): every record `issueRecord()` accepts has a link of at most 900 characters that decodes to the same envelope and verifies `VALID`, and a refusal happens only when the unguarded link would be longer. The test also checks that the generator reached both sides of the limit. Python test: the 4-byte card is refused with the same message ("2144 characters (limit 900)").
- Still open in T2.9: scanning the printed QR codes with a real phone camera.

**T3.4, the desk sends revocations**
- New `crew-app/backend/desk/outbox.py`: a signed `RECORD_REVOKE` is saved to `data/outbox.json`, then posted to `<registry>/api/log/revocations/entries` as `{data, issuerSig}`. That is the body `apps/web/server/app.ts` expects; I read the route, not a guess. Outcomes: `sent` (201, with the log seq), `already` (409), `rejected` (other 4xx, kept with the code), `queued` (network error, timeout, 5xx; retried on the next flush). The registry URL must be https, or http to loopback only.
- Server routes: `POST /api/revocations` now signs, queues and tries to send; new `GET /api/outbox` and `POST /api/outbox/flush`. The desk page lists each revocation with its status and has a "send waiting revocations" button (strings in four languages, `needsReview`).
- `app.json` now declares `permissions.network: true`; Kiro Crew's install summary shows that as "outbound HTTP access". I changed `test_manifest.py`: it used to ban `urllib.request` in the whole backend; now only `outbox.py` may use it.
- **End to end, run here:** the real web server (`apps/web/server/index.ts`) on 127.0.0.1:4096 with temp data folders, then `crew-app/tools/revoke_e2e.py`. The desk imported the public DEMO seed of Lycée DEMO Soleil's 2026 key (`AlNOvECE2hM`), signed a revocation for a fresh record ID and sent it. Result: `status: sent`, `seq: 1`, and the entry appears in `GET /api/log/revocations/entries` with the operator's countersignature. A second send of the same request gave `already` (409). The server was stopped afterwards. **Not done:** a revocation from the desk to the live site. That appends to the public log, so I'm leaving it for the founder to decide.
- **Not observed yet:** the new outbox inside the real Kiro Crew dashboard. The installed copy needs the dashboard's Sync, and `network: true` may ask for approval again.

**Tests:** core 105 (was 102; +3 in `qr.test.ts`), web 14, desk 58 (was 51; +6 outbox, +1 size guard). Typecheck clean. Desk UI rebuilt (`ui/dist/index.mjs`, 94.7 kB).

## 2026-12-03 (about 23:40 on 12-02 to 00:34 UTC): weaknesses pass, part 2: MCP server, custom agent, hooks observed, honesty fixes
**1. MCP: `packages/mcp-registry` (Kiro feature: MCP)**
- A new stdio MCP server, `dokiman-registry` (`@modelcontextprotocol/sdk` 1.32.2), with three read-only tools:
  - `decode_record`: the card and the link length against the 900 limit, offline.
  - `verify_record`: downloads both logs, replays every hash link and operator signature against a **pinned** operator key (`DOKIMAN_OPERATOR_PUB` or `.secrets/operator.pub`), then runs core `verify()` and `describeResult()`.
  - `registry_status`: issuers, keys with rotation and compromise, the revocation count and both heads.
  - No tool writes or signs anything, and none sends a record ID.
- Tests (9, `InMemoryTransport` with a real MCP client): every shared-vector record gets its expected verdict; a forged registry entry or a different operator key gives an error, not a verdict; a pretty-printed body still verifies; a changed grade is `ALTERED` (`BODY_DIGEST`).
- **Live run over stdio** (`packages/mcp-registry/test/stdio-live.mjs`, a separate client process launching the server as Kiro would): against https://dokiman.amah.ai the registry replayed with the operator key pinned (registry seq 6, revocation seq 0, 3 DEMO issuers). `verify_record` gave diploma VALID ISSUED, transcript VALID RECONSTRUCTED (body checked), birth VALID DECLARED (body checked), revoked REVOKED.
- **Found by that live run:** my first version passed the body to `verify()` as text, which must be canonical, and the site serves bodies as JSON objects. The transcript and birth records came back `UNREADABLE` (`BODY_FORMAT`). Fixed: the tool parses any JSON spelling and `verify()` recomputes the digest from the canonical form. A test now covers it.
- **Not done:** registering the server for Kiro. Writing `.kiro/settings/mcp.json` was **blocked by Kiro's permission rules** ("deny fs_write matching ... .kiro/settings/"), so the server is not in Kiro's tool list and **Kiro calling it is not observed**. The founder can create the file with this content:
```json
{ "mcpServers": { "dokiman-registry": { "command": "node", "args": ["--import", "tsx", "packages/mcp-registry/src/main.ts"], "env": { "DOKIMAN_REGISTRY_URL": "https://dokiman.amah.ai" }, "disabled": false, "autoApprove": [] } } }
```

**2. Custom agent: `.kiro/agents/dokiman-honesty-reviewer.json` (Kiro feature: custom agents)**
- A read-only reviewer (tools `fs_read`, `grep`, `glob`) whose prompt checks README, UI catalogs, checklists and research against `honesty.md`. `kirocrew agent validate` printed "Checked 1 agent spec(s): 0 problem(s)."
- `kirocrew spawn run --agent dokiman-honesty-reviewer` from the repo first said "agent ... not found": Kiro Crew only reads `~/.kiro/agents/`. I copied the spec there (`C:\Users\admin\.kiro\agents\dokiman-honesty-reviewer.json`, still there; delete it to undo). The second run was queued: "not started yet: low memory: 1.1 GB available, need 3.0 GB". After 30 minutes `kirocrew spawn list` showed "failed: never started: waiting for memory". **The agent never ran in Kiro Crew.**
- So Kiro ran the same instructions, word for word from the spec, in a clean sub-agent (`general-task-execution`, read-only). Its report had **18 findings** (2 high, 7 medium, 9 low). What I changed:
  - **High:** the checklist page marked any wallet record, even an altered or revoked one, as "In your wallet" under requirements that say "apostilled or legalized", and it hid those notes. Now a record counts only if `verify()` says VALID now, its trust level is shown on the chip, a record that does not verify is listed as "not Valid now", the notes are shown, and the label says the office may still ask for the original, an apostille or a legalization.
  - **High:** `security.lead` claimed a server takeover "does not expose your papers", which contradicts the served-code caveat. Reworded.
  - **Medium:** "a wallet only they can open" and "We cannot open your wallet" were reworded to the sanctioned "we do not have your passphrase or your key". Unsourced lines in `home.lead` and the README problem section now use `research.md` wording.
  - **Medium:** university and UNHCR pages are now labelled as not government (new `sourceKind`, "Source page"). Document lists with no source were removed: TPS, both Brazil processes and Canada's Haiti measures now link to the source only. The transcript was removed from Canada's study permit. The DGM medical exam was added to the Dominican student permit.
  - **Medium:** "État civil, Jacmel" became "État civil DEMO, Jacmel". The out-of-date README lines were updated.
  - **Low:** the exact `DECLARED` sentence; "The original archive is gone" removed from the `RECONSTRUCTED` notice; a "what Valid means" line under every Valid verdict and in the desk; the offline notice now names the snapshot time; "this wallet is lost. We cannot recover it."; Chile marked `uncertain`; the UNPHU host added to the `research.md` allowlist; the unsupported "already familiar" clause cut from `research.md`.
- **Not changed:** finding F18 (the README "Not used" line) is answered by this entry and the README update.

**3. Hooks: OBSERVED FIRING (Kiro feature: agent hooks)**
- After my `str_replace` on `packages/core/src/checklists.ts` (a doc comment), `logs/hooks.log` got: `=== core-tests-on-save | start 2026-12-03T00:25:58.131Z | end 2026-12-03T00:26:34.576Z | exit 0 | env {"FC_RUNS":"50"}`. The event was `{"session_id":"sess_89f213f5-...","hook_event_name":"PostFileSave",...,"file_path":"...packages\\core\\src\\checklists.ts"}`, with result 8 files, 105 passed.
- After my `str_replace` on `data/checklists/br.json` (a status-note wording): `=== checklist-allowlist-on-save | start 2026-12-03T00:27:34.482Z | end 2026-12-03T00:27:37.201Z | exit 0`, `PostFileSave` on `br.json`, 9 passed.
- So the hooks were active in this session even though `createHook` had said "active on the next session start", and the `node` command worked from Kiro's hook runner (the winpty alias is only in Git Bash). Edits made by my Python scripts did **not** fire a hook: only Kiro's own file tools raise `PostFileSave`.

**Results:** core 105, MCP 9, web 14, desk 58, all passed; typecheck clean; web build 159.49 kB gzip JS; desk UI rebuilt.
**Not fixable by me, left as they are:** real institutions (all data is DEMO by design), native review of Kreyòl, French and Spanish, a real-phone pass, and recovery of a lost passphrase. That last one is a design choice of the encrypted wallet; a recovery code is possible but not built.

## 2026-12-03 (about 01:50 UTC): desk issue date was the UTC date (fix made outside Kiro)
**Found in a full check of the project** (tests, the local site in a browser, the desk inside Kiro Crew): at 9:44 pm on 2 Dec in the Dominican Republic (UTC-4), Dokiman Desk filled in the issue date **2026-12-03**, and the signed record said so. `DeskPage.tsx` used `new Date().toISOString().slice(0, 10)`, which is the UTC date; in Haiti and the DR every record signed in the evening got tomorrow's date. The web school desk already used the local date.
- **Fix:** `today()` in `crew-app/ui/src/DeskPage.tsx` now builds the local calendar date (`getFullYear`, `getMonth() + 1`, `getDate`). `ui/dist/index.mjs` rebuilt.
- **Test:** `crew-app/tests/test_ui_dates.py` (3 tests): no `toISOString().slice(0, 10)` in the source or the bundle, and Node with `TZ=America/Santo_Domingo` at 9:44 pm on 2 Dec gives `2026-12-02` from the desk's rule while the UTC date is `2026-12-03`. The bundle test failed before the rebuild and passes after.
- **Results:** desk 61 passed (was 58); core 105, MCP 9, web 14 unchanged. README count updated to 189.
- Same check, no code change needed: the record the desk signed in Kiro Crew is **Valid** on the local site and on dokiman.amah.ai; every web flow (wallet create, save, reopen, wrong passphrase, share link, Canada checklist, sign then revoke) works with no console errors.

## 2026-12-03 (about 19:31 UTC): docs/KIRO.md, the write-up for the judges
- The user asked to score as high as possible on "Technological Implementation". Nobody can promise a score, so I made the evidence complete and checkable instead: [docs/KIRO.md](KIRO.md) answers each Kiro question from the rules (IDE/CLI/Web/Crew, spec, steering, hooks, MCP, custom agents, PBT, powers), plus the strategy and what we learned about Kiro itself. Every claim links a file or a journal entry. Linked from the README.
- Numbers re-measured for it: 88 EARS requirements, 41 tasks (28 done, 6 partly), 202 lines of steering. Tests: core 105, MCP 9, web 14, desk 61, all passed.
- Corrected in my own draft before committing: "every commit authored in Kiro sessions" (false: some are Claude Code's), and the count of honesty findings in parts built outside Kiro (14 of 18 by file, not 13).
- Still not observed: Kiro calling the MCP server (needs `.kiro/settings/mcp.json`, which the agent may not write) and the custom agent running inside Kiro Crew (free memory stayed under its 3 GB threshold).

## 2026-12-04 20:14 UTC: MCP server called from inside Kiro (OBSERVED)
**Kiro feature used: MCP.** The founder created `.kiro/settings/mcp.json` (the agent is not allowed to write that folder) and reloaded the window; `dokiman-registry` showed Connected with 3 tools. The tools appeared in my tool catalogue as `tool::dokiman-registry::*`. I loaded `verify_record` and called it from Kiro. Each call made the server download and replay the live registry with the operator key pinned (`operatorPinned: true`, registry seq 6, revocation seq 0). Links and bodies came from `https://dokiman.amah.ai/api/demo/records`. Raw results, shortened:
- Reconstructed transcript (Université DEMO Lumière) with its body: `verdict: VALID`, `trust: RECONSTRUCTED`, `bodyChecked: true`, key `_KPDHH-2jIY` (DEMO 2010, not retired), `institutionConfirmed: true`, evidence note "Rebuilt from 3 report-card photos and a professor's grade sheet after the faculty archive burned", `checkedAt 2026-12-04T20:13:41Z`.
- Revoked diploma (Lycée DEMO Soleil): `verdict: REVOKED`, `reasons: [RECORD_REVOKED]`, revocation `SUPERSEDED` at seq 0, key `7zHNOUEiJoU` (DEMO 2015, retired 2026-01-01), `institutionConfirmed: false`.
- The same transcript with one grade changed in the body (Pharmacologie 13/20 to 19/20): `verdict: ALTERED`, `reasons: [BODY_DIGEST]`, `institutionConfirmed: false`.
All three are what the website shows for the same input. Kiro approved each MCP call once; I did not set `autoApprove`.
**Changed:** README and `docs/KIRO.md` now say this was observed, and `.kiro/settings/mcp.json` (the founder's file, unchanged) is committed so judges can see the registration. No code changed.
## 2026-12-04 20:26 UTC: the custom agent ran inside Kiro Crew (OBSERVED)
**Kiro features used: custom agents and Kiro Crew.** Free memory was **4.6 GB** (measured; the user's message said "X GB"), above Kiro Crew's 3.0 GB threshold. The spec in `~/.kiro/agents/` was checked to be identical to the repo's (same SHA-256).
- `kirocrew spawn run --async --agent dokiman-honesty-reviewer "Review the repository ... Read-only ..."` at 20:23:01 UTC: "Spawned subagent 9e9cb62a503b4f67" (no memory queue this time).
- `spawn list` showed **waiting for spawn approval** at 20:23:20; it was approved in the Kiro Crew dashboard (not by me), then ran, and showed done at 20:25:52.
- `state.json`: agent `dokiman-honesty-reviewer`, 15 turns, last tool "Grep Search", session `sess_904117a5-...`, workspace `C:\Users\admin\workplace\kirocrew-workspace\subagent_9e9cb62a503b4f67`. `tombstone.json`: cause "delivered", elapsed 148.9 s, credits 2.60. Report: `result.txt`, 16,236 bytes.
- **The agent's report** (on the repo after the first review's fixes): **20 findings, 1 high, 7 medium, 12 low.**
  - High: README "Inspiration" says a university can "check that they are real", which is exactly what Valid does not mean.
  - Medium: the founder's Inspiration sentences have no source; `research.md` R2.US.1 cites a Supreme Court 6-3 ruling and a 5 Aug 2026 date that its listed sources (USCIS page, a PBS headline) do not show; R2.DO.2 mentions a "consulate note" with no link; Chile's checklist requires a passport that R2.CL.1 does not name; the TPS and Brazil status notes lack a source and date (Brazil's rules end 31 Dec 2026 per R2.BR.1); `verify.declaredAt` "Declared institution" reads like an issuer.
  - Low: the Valid definition leaves out "not revoked, as of the time shown" in `verdict.VALID.sub`, the README honesty statement and the desk's `result.meaning`; "verify records" in the one-sentence pitch; the opening line reads as real use; "official requirements" in the layout; the "Kreyòl for document" line has no source; the 57/43 split, page weight and `registrySeq` have no cited file; `registry.lead` lacks "tamper-evident"; the desk's holder-name field has no DEMO hint; `data/checklists/README.md` is still a stub; checklist translations carry no `needsReview` flag.
  - It said it could not see line numbers (Kiro Crew runs it in its own workspace, outside the repo) and did not open the code, the journal or the live site.
- **Comparison with the first review:** the earlier sub-agent run found 18 problems, now fixed; this run, on the fixed repo, repeated none of them as still open. Its findings are new.
- **Not done yet:** fixing these 20 findings. Only the README, `docs/KIRO.md` and this journal changed in this step.
## 2026-12-04 20:39 UTC: the 20 findings from the Kiro Crew honesty review, fixed
All 20 findings of subagent `9e9cb62a503b4f67` are addressed. Where a claim could be checked, I checked it before choosing between "add the source" and "cut it".
- **High (1):** README Inspiration said a university can "check that they are real". Now: "check ... that a record has not been changed since the school signed it". The Inspiration section is the founder's own text; I changed only that phrase and added a link to `research.md` R1 after "destroyed by the insecurity" (finding 2). I left "Students were complaining" as it is: it is clearly the founder's own account of what he saw on TV.
- **Research, checked on the web (findings 3, 4):**
  - **TPS Haiti:** I opened USCIS's "Update on Termination of TPS for Haiti (29 Jul 2026)". It says the designation is **terminated, effective 27 July 2026**, after the Supreme Court's 25 June 2026 decision in *Mullin v. Doe*. The old row's "stay no longer in effect as of 5 Aug 2026" was wrong, and the PBS link only covered the earlier stay. R2.US.1 is rewritten with the USCIS sources and the check date. The "6-3" vote count is dropped: it appeared only in search snippets, and the DOJ page I opened did not show it.
  - **R2.DO.2:** "and a consulate note" is removed; it had no source.
- **Checklists (findings 5 to 7, 19, 20):**
  - Chile: the unsourced passport line is removed.
  - TPS note: now dated, sourced ("As of 4 Dec 2026, USCIS says TPS for Haiti ended on 27 July 2026 ... R2.US.1"), with `us.json` `lastChecked` 2026-12-04.
  - Brazil note: now has the 31 Dec 2026 end date and R2.BR.1.
  - `data/checklists/README.md`: the stale "stub" text is replaced, and it now says the checklist translations are unreviewed AI drafts. The site already shows its "not reviewed" notice in those languages.
- **UI wording (findings 8, 9, 16, 17):** in all four languages:
  - `verify.declaredAt` is now "Declared: studied at".
  - `verdict.VALID.sub` and the desk's `result.meaning` now include "not revoked, as of the time shown".
  - `registry.lead` now says "append-only, hash-chained, tamper-evident".
- **Desk (finding 18):** the label now says the holder's name must contain DEMO, and the sign button stays disabled until it does. This is a UI rule only; the Python backend does not check the name. New test `crew-app/tests/test_ui_demo_name.py` (2 tests: the label in 4 languages; the rule in the source and the built bundle). Desk UI rebuilt.
- **README (findings 10 to 15):**
  - The honesty statement's Valid definition now includes revocation and "as of the time shown".
  - The pitch says "check that a record is unchanged" instead of "verify", and the opening says "demo institutions only, so far".
  - The repository layout says "official government and institution pages (university and UNHCR labelled)".
  - The "Kreyòl for document" line now cites a dictionary (new `research.md` R4: Glosbe, Wiktionary).
  - Page weight, `registrySeq` and the 57/43 split now say how and when they were measured.
- **Results:** typecheck clean; core 105, MCP 9, web 14, desk 63 (+2), all passed; web build OK (159.99 kB gzip JS). README test count 191. No broken local links. No forbidden words in README, checklists or the English catalogs.
- **Not done:** deploying. The live site still shows the old checklist notes and wording until it is redeployed (`deploy/README.md`), and the installed desk needs Kiro Crew's Sync.
## 2026-12-04 21:31 UTC: judges' demo test guide and test kit
- **New `docs/DEMO-TEST.md`**, every function step by step with its expected result:
  - Part 1, the website: the five verdicts, Nadège's story, the web school desk with sign and revoke, the wallet (create, wrong passphrase, photo, share link), checklists, registry, security, languages, and offline, labelled "not yet tested by us" because the airplane-mode test (T4.9) is still open.
  - Part 2, Dokiman Desk in Kiro Crew: 13 steps, from creating the keystore to Unknown issuer with a generated key.
  - Part 3, the Kiro features: MCP, hooks, custom agent.
  - Part 4, running the automated tests.
- **New README section "Demo test"**, with a website table and a Kiro Crew table, linking the guide.
- **New test kit `docs/demo-test/`**, generated by the new `scripts/gen-demo-test.ts`: 8 records (Valid ISSUED, RECONSTRUCTED with body, DECLARED with witnesses; Revoked; Altered link; Altered grade in the file; Unknown issuer from an unregistered DEMO key; Unreadable), each as a link, a `.dokiman.json` file and an SVG QR code. Before writing, the script checks each case exactly (verdict, trust level, body checked, witnesses checked) against the **live** registry with the operator key pinned. All 8 matched (registry seq 6, revocation seq 0).
- **Bug found while writing the guide:** the desk's "Download .dokiman.json" wrote `{format: "dokiman/record-file/v1", envelope, card, bodyText}`, but the website's "Open a record file" only reads `{format: "dokiman-record", v: 1, url, body}`. A file signed in Kiro Crew could not be opened on the site. Fixed in `DeskPage.tsx`, UI rebuilt. New test `crew-app/tests/test_ui_record_file.py` reads the site's own parser when it is present.
- **Standalone repo `bastien509/dokiman-desk`** was behind `crew-app/`. Copied in today's desk changes: DEMO holder rule, file format, catalogs, bundle and both new tests. Its `conftest.py`, which works in both repos, now replaces `crew-app`'s. Added a link to the guide in its README. Desk tests: 64 passed in each repo.
- Checked: the live site already serves the latest web build (its bundle contains "Declared: studied at", "Source page", "tamper-evident"), so the guide matches what judges see.
- Seed for the guide, computed here: SHA-256 of `dokiman demo key: lycee-demo-soleil 2026` = `8dafc301...0368141`, which gives key `AlNOvECE2hM`.